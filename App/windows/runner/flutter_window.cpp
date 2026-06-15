#include "flutter_window.h"

#include <flutter/standard_method_codec.h>
#include <mmsystem.h>

#include <cstdio>
#include <filesystem>
#include <mutex>
#include <optional>
#include <sstream>
#include <string>
#include <utility>
#include <variant>
#include <vector>

#include "flutter/generated_plugin_registrant.h"

namespace {

constexpr int kVoiceSampleRate = 44100;
constexpr int kVoiceBitsPerSample = 16;
constexpr int kVoiceChannels = 1;
constexpr int kVoiceBufferCount = 4;
constexpr int kVoiceBufferSize = 8192;

int64_t GetIdleMilliseconds() {
  LASTINPUTINFO last_input_info;
  last_input_info.cbSize = sizeof(LASTINPUTINFO);
  if (!::GetLastInputInfo(&last_input_info)) {
    return 0;
  }

  const DWORD now = ::GetTickCount();
  const DWORD idle_ms = now - last_input_info.dwTime;
  return static_cast<int64_t>(idle_ms);
}

std::wstring Utf8ToWide(const std::string& value) {
  if (value.empty()) {
    return L"";
  }

  const int required = ::MultiByteToWideChar(
      CP_UTF8, 0, value.c_str(), -1, nullptr, 0);
  if (required <= 0) {
    return L"";
  }

  std::wstring wide(static_cast<size_t>(required - 1), L'\0');
  ::MultiByteToWideChar(CP_UTF8, 0, value.c_str(), -1, wide.data(), required);
  return wide;
}

std::string WaveErrorText(MMRESULT result) {
  char buffer[MAXERRORLENGTH] = {};
  if (::waveInGetErrorTextA(result, buffer, MAXERRORLENGTH) == MMSYSERR_NOERROR) {
    return buffer;
  }
  return "Windows audio error " + std::to_string(result);
}

std::string WideToUtf8(const std::wstring& value) {
  if (value.empty()) {
    return "";
  }

  const int required =
      ::WideCharToMultiByte(CP_UTF8, 0, value.c_str(), -1, nullptr, 0, nullptr,
                            nullptr);
  if (required <= 0) {
    return "";
  }

  std::string utf8(static_cast<size_t>(required - 1), '\0');
  ::WideCharToMultiByte(CP_UTF8, 0, value.c_str(), -1, utf8.data(), required,
                        nullptr, nullptr);
  return utf8;
}

const std::string* FindStringArgument(
    const flutter::MethodCall<flutter::EncodableValue>& call,
    const char* name) {
  const auto* arguments = std::get_if<flutter::EncodableMap>(call.arguments());
  if (!arguments) {
    return nullptr;
  }
  const auto iterator = arguments->find(flutter::EncodableValue(name));
  if (iterator == arguments->end()) {
    return nullptr;
  }
  return std::get_if<std::string>(&iterator->second);
}

void WriteU16(FILE* file, uint16_t value) {
  std::fwrite(&value, sizeof(value), 1, file);
}

void WriteU32(FILE* file, uint32_t value) {
  std::fwrite(&value, sizeof(value), 1, file);
}

class WavRecorder {
 public:
  bool Start(const std::wstring& path, std::string* error) {
    {
      std::lock_guard<std::mutex> lock(mutex_);
      if (recording_ || wave_in_ != nullptr) {
        *error = "A voice recording is already active.";
        return false;
      }
      if (path.empty()) {
        *error = "Missing recording path.";
        return false;
      }

      path_ = path;
      recorded_.clear();

      format_.wFormatTag = WAVE_FORMAT_PCM;
      format_.nChannels = kVoiceChannels;
      format_.nSamplesPerSec = kVoiceSampleRate;
      format_.wBitsPerSample = kVoiceBitsPerSample;
      format_.nBlockAlign =
          static_cast<WORD>((format_.nChannels * format_.wBitsPerSample) / 8);
      format_.nAvgBytesPerSec = format_.nSamplesPerSec * format_.nBlockAlign;
      format_.cbSize = 0;
    }

    HWAVEIN handle = nullptr;
    const MMRESULT open_result = ::waveInOpen(
        &handle, WAVE_MAPPER, &format_,
        reinterpret_cast<DWORD_PTR>(&WavRecorder::WaveInCallback),
        reinterpret_cast<DWORD_PTR>(this), CALLBACK_FUNCTION);
    if (open_result != MMSYSERR_NOERROR) {
      *error = WaveErrorText(open_result);
      return false;
    }

    {
      std::lock_guard<std::mutex> lock(mutex_);
      wave_in_ = handle;
    }

    buffers_.assign(kVoiceBufferCount, std::vector<char>(kVoiceBufferSize));
    headers_.assign(kVoiceBufferCount, WAVEHDR{});

    for (int index = 0; index < kVoiceBufferCount; ++index) {
      headers_[index].lpData = buffers_[index].data();
      headers_[index].dwBufferLength = kVoiceBufferSize;
      const MMRESULT prepare_result =
          ::waveInPrepareHeader(handle, &headers_[index], sizeof(WAVEHDR));
      if (prepare_result != MMSYSERR_NOERROR) {
        CleanupAfterStartFailure(index);
        *error = WaveErrorText(prepare_result);
        return false;
      }

      const MMRESULT add_result =
          ::waveInAddBuffer(handle, &headers_[index], sizeof(WAVEHDR));
      if (add_result != MMSYSERR_NOERROR) {
        CleanupAfterStartFailure(index + 1);
        *error = WaveErrorText(add_result);
        return false;
      }
    }

    {
      std::lock_guard<std::mutex> lock(mutex_);
      recording_ = true;
    }

    const MMRESULT start_result = ::waveInStart(handle);
    if (start_result != MMSYSERR_NOERROR) {
      {
        std::lock_guard<std::mutex> lock(mutex_);
        recording_ = false;
      }
      CleanupAfterStartFailure(kVoiceBufferCount);
      *error = WaveErrorText(start_result);
      return false;
    }

    return true;
  }

  bool Stop(std::wstring* path, std::string* error) {
    HWAVEIN handle = nullptr;
    {
      std::lock_guard<std::mutex> lock(mutex_);
      handle = wave_in_;
      if (!handle) {
        *error = "No active voice recording.";
        return false;
      }
      recording_ = false;
    }

    ::waveInStop(handle);
    ::waveInReset(handle);

    {
      std::lock_guard<std::mutex> lock(mutex_);
      for (auto& header : headers_) {
        if (header.dwFlags & WHDR_PREPARED) {
          ::waveInUnprepareHeader(handle, &header, sizeof(WAVEHDR));
        }
      }
      ::waveInClose(handle);
      wave_in_ = nullptr;
      buffers_.clear();
      headers_.clear();
      *path = path_;
    }

    return WriteWaveFile(error);
  }

 private:
  static void CALLBACK WaveInCallback(HWAVEIN wave_in, UINT message,
                                      DWORD_PTR instance, DWORD_PTR param1,
                                      DWORD_PTR /*param2*/) {
    if (message != WIM_DATA || instance == 0) {
      return;
    }

    auto* recorder = reinterpret_cast<WavRecorder*>(instance);
    auto* header = reinterpret_cast<WAVEHDR*>(param1);
    recorder->HandleAudioBuffer(wave_in, header);
  }

  void HandleAudioBuffer(HWAVEIN wave_in, WAVEHDR* header) {
    if (!header) {
      return;
    }

    bool should_requeue = false;
    {
      std::lock_guard<std::mutex> lock(mutex_);
      if (header->dwBytesRecorded > 0 && header->lpData != nullptr) {
        const char* begin = header->lpData;
        recorded_.insert(recorded_.end(), begin,
                         begin + header->dwBytesRecorded);
      }
      should_requeue = recording_;
    }

    if (should_requeue) {
      header->dwBytesRecorded = 0;
      ::waveInAddBuffer(wave_in, header, sizeof(WAVEHDR));
    }
  }

  void CleanupAfterStartFailure(int prepared_count) {
    if (wave_in_) {
      recording_ = false;
      ::waveInReset(wave_in_);
      for (int index = 0; index < prepared_count &&
                          index < static_cast<int>(headers_.size());
           ++index) {
        if (headers_[index].dwFlags & WHDR_PREPARED) {
          ::waveInUnprepareHeader(wave_in_, &headers_[index], sizeof(WAVEHDR));
        }
      }
      ::waveInClose(wave_in_);
      wave_in_ = nullptr;
    }
    buffers_.clear();
    headers_.clear();
    recorded_.clear();
  }

  bool WriteWaveFile(std::string* error) {
    FILE* file = nullptr;
    if (_wfopen_s(&file, path_.c_str(), L"wb") != 0 || file == nullptr) {
      *error = "Could not create voice recording file.";
      return false;
    }

    const uint32_t data_size = static_cast<uint32_t>(recorded_.size());
    const uint32_t riff_size = 36 + data_size;
    const uint16_t block_align =
        static_cast<uint16_t>((kVoiceChannels * kVoiceBitsPerSample) / 8);
    const uint32_t byte_rate = kVoiceSampleRate * block_align;

    std::fwrite("RIFF", 1, 4, file);
    WriteU32(file, riff_size);
    std::fwrite("WAVE", 1, 4, file);
    std::fwrite("fmt ", 1, 4, file);
    WriteU32(file, 16);
    WriteU16(file, 1);
    WriteU16(file, kVoiceChannels);
    WriteU32(file, kVoiceSampleRate);
    WriteU32(file, byte_rate);
    WriteU16(file, block_align);
    WriteU16(file, kVoiceBitsPerSample);
    std::fwrite("data", 1, 4, file);
    WriteU32(file, data_size);
    if (!recorded_.empty()) {
      std::fwrite(recorded_.data(), 1, recorded_.size(), file);
    }

    std::fclose(file);
    return true;
  }

  std::mutex mutex_;
  HWAVEIN wave_in_ = nullptr;
  WAVEFORMATEX format_ = {};
  std::vector<std::vector<char>> buffers_;
  std::vector<WAVEHDR> headers_;
  std::vector<char> recorded_;
  std::wstring path_;
  bool recording_ = false;
};

class FfmpegScreenRecorder {
 public:
  bool Start(const std::wstring& output_path, const std::wstring& ffmpeg_path,
             const std::wstring& microphone_name, std::string* error) {
    std::lock_guard<std::mutex> lock(mutex_);
    if (running_) {
      *error = "A meeting recording is already active.";
      return false;
    }
    if (output_path.empty() || ffmpeg_path.empty()) {
      *error = "Missing recording path or ffmpeg path.";
      return false;
    }
    if (!std::filesystem::exists(ffmpeg_path)) {
      *error = "ffmpeg.exe was not found next to the Windows app.";
      return false;
    }
    if (microphone_name.empty()) {
      *error = "No default microphone was found for meeting recording.";
      return false;
    }

    SECURITY_ATTRIBUTES security_attributes = {};
    security_attributes.nLength = sizeof(SECURITY_ATTRIBUTES);
    security_attributes.bInheritHandle = TRUE;

    HANDLE read_pipe = nullptr;
    HANDLE write_pipe = nullptr;
    if (!CreatePipe(&read_pipe, &write_pipe, &security_attributes, 0)) {
      *error = "Could not create ffmpeg control pipe.";
      return false;
    }
    SetHandleInformation(write_pipe, HANDLE_FLAG_INHERIT, 0);

    std::wstring command =
        L"\"" + ffmpeg_path +
        L"\" -y -f gdigrab -framerate 15 -draw_mouse 1 -i desktop -f dshow -i "
        L"audio=\"" +
        microphone_name +
        L"\" -c:v libx264 -preset ultrafast -pix_fmt yuv420p -c:a aac -b:a "
        L"160k -movflags +faststart -loglevel error \"" +
        output_path + L"\"";

    STARTUPINFOW startup_info = {};
    startup_info.cb = sizeof(STARTUPINFOW);
    startup_info.dwFlags = STARTF_USESTDHANDLES;
    startup_info.hStdInput = read_pipe;
    startup_info.hStdOutput = GetStdHandle(STD_OUTPUT_HANDLE);
    startup_info.hStdError = GetStdHandle(STD_ERROR_HANDLE);

    PROCESS_INFORMATION process_info = {};
    std::vector<wchar_t> command_buffer(command.begin(), command.end());
    command_buffer.push_back(L'\0');
    const BOOL started = CreateProcessW(
        nullptr, command_buffer.data(), nullptr, nullptr, TRUE,
        CREATE_NO_WINDOW, nullptr, nullptr, &startup_info, &process_info);

    CloseHandle(read_pipe);
    if (!started) {
      CloseHandle(write_pipe);
      *error = "Could not start ffmpeg screen recorder.";
      return false;
    }

    ffmpeg_process_ = process_info;
    ffmpeg_stdin_ = write_pipe;
    output_path_ = output_path;
    running_ = true;
    return true;
  }

  bool Stop(std::wstring* output_path, std::string* error) {
    std::lock_guard<std::mutex> lock(mutex_);
    if (!running_) {
      *error = "No active meeting recording.";
      return false;
    }

    if (ffmpeg_stdin_ != nullptr) {
      DWORD written = 0;
      const char command[] = "q\n";
      WriteFile(ffmpeg_stdin_, command, sizeof(command) - 1, &written, nullptr);
      CloseHandle(ffmpeg_stdin_);
      ffmpeg_stdin_ = nullptr;
    }

    DWORD wait_result = WaitForSingleObject(ffmpeg_process_.hProcess, 8000);
    if (wait_result == WAIT_TIMEOUT) {
      TerminateProcess(ffmpeg_process_.hProcess, 1);
      WaitForSingleObject(ffmpeg_process_.hProcess, 2000);
    }

    CloseHandle(ffmpeg_process_.hThread);
    CloseHandle(ffmpeg_process_.hProcess);
    ffmpeg_process_ = {};

    *output_path = output_path_;
    output_path_.clear();
    running_ = false;
    return true;
  }

 private:
  std::mutex mutex_;
  PROCESS_INFORMATION ffmpeg_process_ = {};
  HANDLE ffmpeg_stdin_ = nullptr;
  std::wstring output_path_;
  bool running_ = false;
};

class StdinChildProcessRecorder {
 public:
  bool Start(const std::wstring& executable_path, const std::wstring& output_path,
             std::string* error) {
    std::lock_guard<std::mutex> lock(mutex_);
    if (running_) {
      *error = "A system audio recorder is already active.";
      return false;
    }
    if (executable_path.empty() || output_path.empty()) {
      *error = "Missing system audio recorder path.";
      return false;
    }
    if (!std::filesystem::exists(executable_path)) {
      *error = "System audio loopback recorder was not found.";
      return false;
    }

    SECURITY_ATTRIBUTES security_attributes = {};
    security_attributes.nLength = sizeof(SECURITY_ATTRIBUTES);
    security_attributes.bInheritHandle = TRUE;

    HANDLE read_pipe = nullptr;
    HANDLE write_pipe = nullptr;
    if (!CreatePipe(&read_pipe, &write_pipe, &security_attributes, 0)) {
      *error = "Could not create system audio control pipe.";
      return false;
    }
    SetHandleInformation(write_pipe, HANDLE_FLAG_INHERIT, 0);

    std::wstring command =
        L"\"" + executable_path + L"\" \"" + output_path + L"\"";

    STARTUPINFOW startup_info = {};
    startup_info.cb = sizeof(STARTUPINFOW);
    startup_info.dwFlags = STARTF_USESTDHANDLES;
    startup_info.hStdInput = read_pipe;
    startup_info.hStdOutput = GetStdHandle(STD_OUTPUT_HANDLE);
    startup_info.hStdError = GetStdHandle(STD_ERROR_HANDLE);

    PROCESS_INFORMATION process_info = {};
    std::vector<wchar_t> command_buffer(command.begin(), command.end());
    command_buffer.push_back(L'\0');
    const BOOL started = CreateProcessW(
        nullptr, command_buffer.data(), nullptr, nullptr, TRUE,
        CREATE_NO_WINDOW, nullptr, nullptr, &startup_info, &process_info);

    CloseHandle(read_pipe);
    if (!started) {
      CloseHandle(write_pipe);
      *error = "Could not start system audio loopback recorder.";
      return false;
    }

    process_info_ = process_info;
    stdin_write_ = write_pipe;
    output_path_ = output_path;
    running_ = true;
    return true;
  }

  bool Stop(std::wstring* output_path, std::string* error) {
    std::lock_guard<std::mutex> lock(mutex_);
    if (!running_) {
      *error = "No active system audio recorder.";
      return false;
    }

    if (stdin_write_ != nullptr) {
      DWORD written = 0;
      const char command[] = "q\n";
      WriteFile(stdin_write_, command, sizeof(command) - 1, &written, nullptr);
      CloseHandle(stdin_write_);
      stdin_write_ = nullptr;
    }

    DWORD wait_result = WaitForSingleObject(process_info_.hProcess, 8000);
    if (wait_result == WAIT_TIMEOUT) {
      TerminateProcess(process_info_.hProcess, 1);
      WaitForSingleObject(process_info_.hProcess, 2000);
    }

    CloseHandle(process_info_.hThread);
    CloseHandle(process_info_.hProcess);
    process_info_ = {};
    *output_path = output_path_;
    output_path_.clear();
    running_ = false;
    return true;
  }

 private:
  std::mutex mutex_;
  PROCESS_INFORMATION process_info_ = {};
  HANDLE stdin_write_ = nullptr;
  std::wstring output_path_;
  bool running_ = false;
};

WavRecorder g_wav_recorder;
FfmpegScreenRecorder g_ffmpeg_screen_recorder;
StdinChildProcessRecorder g_system_audio_loopback_recorder;
std::wstring g_meeting_final_video_path;
std::wstring g_meeting_raw_video_path;
std::wstring g_meeting_system_audio_path;

std::wstring GetExecutableDir() {
  wchar_t path[MAX_PATH] = {};
  const DWORD length = GetModuleFileNameW(nullptr, path, MAX_PATH);
  if (length == 0 || length == MAX_PATH) {
    return L"";
  }
  std::filesystem::path exe_path(path);
  return exe_path.parent_path().wstring();
}

std::wstring GetBundledFfmpegPath() {
  const std::filesystem::path direct =
      std::filesystem::path(GetExecutableDir()) / L"ffmpeg.exe";
  if (std::filesystem::exists(direct)) {
    return direct.wstring();
  }

  const std::filesystem::path source_relative =
      std::filesystem::path(GetExecutableDir()) / L"data" / L"tools" /
      L"ffmpeg.exe";
  if (std::filesystem::exists(source_relative)) {
    return source_relative.wstring();
  }

  return L"";
}

std::wstring GetBundledSystemAudioLoopbackPath() {
  const std::filesystem::path helper =
      std::filesystem::path(GetExecutableDir()) / L"system_audio_loopback" /
      L"SystemAudioLoopback.exe";
  if (std::filesystem::exists(helper)) {
    return helper.wstring();
  }
  return L"";
}

std::wstring GetDefaultMicrophoneName() {
  WAVEINCAPSW caps = {};
  const MMRESULT result =
      waveInGetDevCapsW(WAVE_MAPPER, &caps, sizeof(WAVEINCAPSW));
  if (result != MMSYSERR_NOERROR) {
    return L"";
  }
  return caps.szPname;
}

std::optional<std::string> RunProcessCaptureOutput(
    const std::wstring& command_line) {
  SECURITY_ATTRIBUTES security_attributes = {};
  security_attributes.nLength = sizeof(SECURITY_ATTRIBUTES);
  security_attributes.bInheritHandle = TRUE;

  HANDLE read_pipe = nullptr;
  HANDLE write_pipe = nullptr;
  if (!CreatePipe(&read_pipe, &write_pipe, &security_attributes, 0)) {
    return std::nullopt;
  }
  SetHandleInformation(read_pipe, HANDLE_FLAG_INHERIT, 0);

  STARTUPINFOW startup_info = {};
  startup_info.cb = sizeof(STARTUPINFOW);
  startup_info.dwFlags = STARTF_USESTDHANDLES;
  startup_info.hStdInput = INVALID_HANDLE_VALUE;
  startup_info.hStdOutput = write_pipe;
  startup_info.hStdError = write_pipe;

  PROCESS_INFORMATION process_info = {};
  std::vector<wchar_t> command(command_line.begin(), command_line.end());
  command.push_back(L'\0');
  const BOOL started = CreateProcessW(
      nullptr, command.data(), nullptr, nullptr, TRUE, CREATE_NO_WINDOW,
      nullptr, nullptr, &startup_info, &process_info);

  CloseHandle(write_pipe);
  if (!started) {
    CloseHandle(read_pipe);
    return std::nullopt;
  }

  std::string output;
  char buffer[4096];
  DWORD bytes_read = 0;
  while (ReadFile(read_pipe, buffer, sizeof(buffer), &bytes_read, nullptr) &&
         bytes_read > 0) {
    output.append(buffer, buffer + bytes_read);
  }

  WaitForSingleObject(process_info.hProcess, 10000);
  CloseHandle(process_info.hThread);
  CloseHandle(process_info.hProcess);
  CloseHandle(read_pipe);
  return output;
}

bool RunProcessAndWait(const std::wstring& command_line, DWORD timeout_ms,
                       std::string* error) {
  STARTUPINFOW startup_info = {};
  startup_info.cb = sizeof(STARTUPINFOW);

  PROCESS_INFORMATION process_info = {};
  std::vector<wchar_t> command(command_line.begin(), command_line.end());
  command.push_back(L'\0');
  const BOOL started = CreateProcessW(
      nullptr, command.data(), nullptr, nullptr, FALSE, CREATE_NO_WINDOW,
      nullptr, nullptr, &startup_info, &process_info);
  if (!started) {
    if (error != nullptr) {
      *error = "Could not start ffmpeg post-processing.";
    }
    return false;
  }

  const DWORD wait_result =
      WaitForSingleObject(process_info.hProcess, timeout_ms);
  if (wait_result == WAIT_TIMEOUT) {
    TerminateProcess(process_info.hProcess, 1);
    CloseHandle(process_info.hThread);
    CloseHandle(process_info.hProcess);
    if (error != nullptr) {
      *error = "Timed out while creating wav audio file.";
    }
    return false;
  }

  DWORD exit_code = 1;
  GetExitCodeProcess(process_info.hProcess, &exit_code);
  CloseHandle(process_info.hThread);
  CloseHandle(process_info.hProcess);
  if (exit_code != 0) {
    if (error != nullptr) {
      *error = "ffmpeg could not extract wav audio from the meeting video.";
    }
    return false;
  }
  return true;
}

std::wstring GetDefaultDshowAudioDeviceName(const std::wstring& ffmpeg_path) {
  if (ffmpeg_path.empty()) {
    return L"";
  }
  const std::wstring command =
      L"\"" + ffmpeg_path + L"\" -hide_banner -list_devices true -f dshow -i dummy";
  const auto output = RunProcessCaptureOutput(command);
  if (!output.has_value()) {
    return L"";
  }

  std::istringstream lines(*output);
  std::string line;
  bool audio_device_seen = false;
  while (std::getline(lines, line)) {
    if (line.find("(audio)") != std::string::npos) {
      audio_device_seen = true;
      continue;
    }
    if (!audio_device_seen) {
      continue;
    }
    const auto marker = line.find("Alternative name \"");
    if (marker == std::string::npos) {
      continue;
    }
    const auto start = marker + std::string("Alternative name \"").size();
    const auto end = line.find('"', start);
    if (end == std::string::npos || end <= start) {
      continue;
    }
    return Utf8ToWide(line.substr(start, end - start));
  }

  return L"";
}

std::wstring ReplaceExtension(const std::wstring& path,
                              const std::wstring& extension) {
  std::filesystem::path file_path(path);
  file_path.replace_extension(extension);
  return file_path.wstring();
}

std::wstring AppendStemSuffix(const std::wstring& path,
                              const std::wstring& suffix) {
  std::filesystem::path file_path(path);
  const std::wstring stem = file_path.stem().wstring();
  const std::wstring extension = file_path.extension().wstring();
  file_path.replace_filename(stem + suffix + extension);
  return file_path.wstring();
}

bool ExtractWavFromMeetingVideo(const std::wstring& ffmpeg_path,
                                const std::wstring& video_path,
                                const std::wstring& wav_path,
                                std::string* error) {
  if (ffmpeg_path.empty() || video_path.empty() || wav_path.empty()) {
    if (error != nullptr) {
      *error = "Missing video or wav path for extraction.";
    }
    return false;
  }
  const std::wstring command =
      L"\"" + ffmpeg_path + L"\" -y -i \"" + video_path +
      L"\" -vn -acodec pcm_s16le -ar 44100 -ac 2 \"" + wav_path + L"\"";
  return RunProcessAndWait(command, 30000, error);
}

bool MergeMeetingVideoWithSystemAudio(const std::wstring& ffmpeg_path,
                                      const std::wstring& raw_video_path,
                                      const std::wstring& system_audio_path,
                                      const std::wstring& output_video_path,
                                      std::string* error) {
  if (ffmpeg_path.empty() || raw_video_path.empty() || system_audio_path.empty() ||
      output_video_path.empty()) {
    if (error != nullptr) {
      *error = "Missing path while merging meeting recording.";
    }
    return false;
  }
  const std::wstring command =
      L"\"" + ffmpeg_path + L"\" -y -i \"" + raw_video_path + L"\" -i \"" +
      system_audio_path +
      L"\" -filter_complex \"[0:a][1:a]amix=inputs=2:duration=longest:normalize=0[a]\" "
      L"-map 0:v -map \"[a]\" -c:v copy -c:a aac -b:a 160k \"" +
      output_video_path + L"\"";
  return RunProcessAndWait(command, 60000, error);
}

constexpr wchar_t kCaptureBorderClassName[] = L"InternovaScreenShareBorderWindow";
constexpr wchar_t kShareToolbarClassName[] = L"InternovaScreenShareToolbarWindow";
constexpr COLORREF kBorderGold = RGB(245, 196, 57);
constexpr int kToolbarWidth = 760;
constexpr int kToolbarHeight = 104;
constexpr int kToolbarTopOffset = 18;

enum ShareToolbarActionId {
  kToolbarToggleMic = 1,
  kToolbarToggleRecording = 2,
  kToolbarOpenChat = 3,
  kToolbarOpenCode = 4,
  kToolbarOpenWhiteboard = 5,
  kToolbarStopShare = 6,
  kToolbarEndCall = 7,
};

RECT MakeRect(int left, int top, int width, int height) {
  return RECT{left, top, left + width, top + height};
}

void FillRoundedRect(HDC hdc, const RECT& rect, COLORREF color, int radius) {
  HBRUSH brush = CreateSolidBrush(color);
  HBRUSH old_brush = static_cast<HBRUSH>(SelectObject(hdc, brush));
  HPEN old_pen = static_cast<HPEN>(SelectObject(hdc, GetStockObject(NULL_PEN)));
  RoundRect(hdc, rect.left, rect.top, rect.right, rect.bottom, radius, radius);
  SelectObject(hdc, old_pen);
  SelectObject(hdc, old_brush);
  DeleteObject(brush);
}


FlutterWindow* GetWindowInstance(HWND hwnd) {
  return reinterpret_cast<FlutterWindow*>(GetWindowLongPtr(hwnd, GWLP_USERDATA));
}

LRESULT CALLBACK CaptureBorderWndProc(HWND hwnd, UINT message, WPARAM wparam,
                                      LPARAM lparam) {
  switch (message) {
    case WM_NCCREATE: {
      auto* cs = reinterpret_cast<CREATESTRUCTW*>(lparam);
      SetWindowLongPtr(hwnd, GWLP_USERDATA,
                       reinterpret_cast<LONG_PTR>(cs->lpCreateParams));
      return TRUE;
    }
    case WM_ERASEBKGND:
      return 1;
    case WM_PAINT: {
      PAINTSTRUCT ps;
      HDC hdc = BeginPaint(hwnd, &ps);
      RECT rect;
      GetClientRect(hwnd, &rect);
      HBRUSH background_brush = CreateSolidBrush(RGB(0, 0, 0));
      FillRect(hdc, &rect, background_brush);
      DeleteObject(background_brush);
      const int thickness = 8;
      HBRUSH border_brush = CreateSolidBrush(RGB(245, 196, 57));
      RECT top = {rect.left, rect.top, rect.right, rect.top + thickness};
      RECT bottom = {rect.left, rect.bottom - thickness, rect.right, rect.bottom};
      RECT left = {rect.left, rect.top, rect.left + thickness, rect.bottom};
      RECT right = {rect.right - thickness, rect.top, rect.right, rect.bottom};
      FillRect(hdc, &top, border_brush);
      FillRect(hdc, &bottom, border_brush);
      FillRect(hdc, &left, border_brush);
      FillRect(hdc, &right, border_brush);
      DeleteObject(border_brush);
      EndPaint(hwnd, &ps);
      return 0;
    }
  }
  return DefWindowProc(hwnd, message, wparam, lparam);
}

LRESULT CALLBACK ShareToolbarWndProc(HWND hwnd, UINT message, WPARAM wparam,
                                     LPARAM lparam) {
  switch (message) {
    case WM_NCCREATE: {
      auto* cs = reinterpret_cast<CREATESTRUCTW*>(lparam);
      SetWindowLongPtr(hwnd, GWLP_USERDATA,
                       reinterpret_cast<LONG_PTR>(cs->lpCreateParams));
      return TRUE;
    }
    case WM_ERASEBKGND:
      return 1;
    case WM_MOUSEACTIVATE:
      return MA_NOACTIVATE;
    case WM_SIZE:
      if (auto* window = GetWindowInstance(hwnd)) {
        window->ResizeShareToolbarContent();
      }
      return 0;
    case WM_EXITSIZEMOVE:
      if (auto* window = GetWindowInstance(hwnd)) {
        RECT rect;
        GetWindowRect(hwnd, &rect);
        window->SetToolbarOrigin(POINT{rect.left, rect.top});
        window->SetHasCustomToolbarOrigin(true);
      }
      return 0;
  }
  return DefWindowProc(hwnd, message, wparam, lparam);
}

}  // namespace

FlutterWindow::FlutterWindow(const flutter::DartProject& project)
    : project_(project) {}

FlutterWindow::~FlutterWindow() {}

bool FlutterWindow::IsToolbarMicMuted() const {
  return toolbar_mic_muted_;
}

bool FlutterWindow::IsToolbarRecording() const {
  return toolbar_recording_;
}

void FlutterWindow::SetToolbarRecording(bool recording) {
  toolbar_recording_ = recording;
}

POINT FlutterWindow::ToolbarOrigin() const {
  return toolbar_origin_;
}

void FlutterWindow::SetToolbarOrigin(POINT origin) {
  toolbar_origin_ = origin;
}

bool FlutterWindow::HasCustomToolbarOrigin() const {
  return has_custom_toolbar_origin_;
}

void FlutterWindow::SetHasCustomToolbarOrigin(bool has_custom_origin) {
  has_custom_toolbar_origin_ = has_custom_origin;
}

bool FlutterWindow::OnCreate() {
  if (!Win32Window::OnCreate()) {
    return false;
  }

  RECT frame = GetClientArea();

  // The size here must match the window dimensions to avoid unnecessary surface
  // creation / destruction in the startup path.
  flutter_controller_ = std::make_unique<flutter::FlutterViewController>(
      frame.right - frame.left, frame.bottom - frame.top, project_);
  // Ensure that basic setup of the controller was successful.
  if (!flutter_controller_->engine() || !flutter_controller_->view()) {
    return false;
  }
  RegisterPlugins(flutter_controller_->engine());
  activity_channel_ =
      std::make_unique<flutter::MethodChannel<flutter::EncodableValue>>(
          flutter_controller_->engine()->messenger(), "internova_ai/activity",
          &flutter::StandardMethodCodec::GetInstance());
  activity_channel_->SetMethodCallHandler(
      [](const flutter::MethodCall<flutter::EncodableValue>& call,
         std::unique_ptr<flutter::MethodResult<flutter::EncodableValue>>
             result) {
        if (call.method_name() == "getIdleMilliseconds") {
          result->Success(flutter::EncodableValue(GetIdleMilliseconds()));
          return;
        }

        result->NotImplemented();
      });

  audio_channel_ =
      std::make_unique<flutter::MethodChannel<flutter::EncodableValue>>(
          flutter_controller_->engine()->messenger(), "internova_ai/audio",
          &flutter::StandardMethodCodec::GetInstance());
  audio_channel_->SetMethodCallHandler(
      [this](const flutter::MethodCall<flutter::EncodableValue>& call,
         std::unique_ptr<flutter::MethodResult<flutter::EncodableValue>>
             result) {
        if (call.method_name() == "startRecording") {
          const std::string* path = FindStringArgument(call, "path");
          if (!path) {
            result->Error("bad_arguments", "Missing path.");
            return;
          }

          std::string error;
          if (!g_wav_recorder.Start(Utf8ToWide(*path), &error)) {
            result->Error("recording_failed", error);
            return;
          }
          result->Success(flutter::EncodableValue(true));
          return;
        }

        if (call.method_name() == "stopRecording") {
          std::wstring path;
          std::string error;
          if (!g_wav_recorder.Stop(&path, &error)) {
            result->Error("recording_failed", error);
            return;
          }
          const int required =
              ::WideCharToMultiByte(CP_UTF8, 0, path.c_str(), -1, nullptr, 0,
                                    nullptr, nullptr);
          std::string utf8_path(static_cast<size_t>(required - 1), '\0');
          ::WideCharToMultiByte(CP_UTF8, 0, path.c_str(), -1, utf8_path.data(),
                                required, nullptr, nullptr);
          result->Success(flutter::EncodableValue(utf8_path));
          return;
        }

        if (call.method_name() == "startMeetingRecording") {
          const std::string* path = FindStringArgument(call, "path");
          if (!path) {
            result->Error("bad_arguments", "Missing path.");
            return;
          }

          g_meeting_final_video_path = Utf8ToWide(*path);
          g_meeting_raw_video_path =
              AppendStemSuffix(g_meeting_final_video_path, L".raw_video");
          g_meeting_system_audio_path =
              AppendStemSuffix(g_meeting_final_video_path, L".system_audio");
          g_meeting_system_audio_path =
              ReplaceExtension(g_meeting_system_audio_path, L".wav");

          std::string error;
          if (!g_system_audio_loopback_recorder.Start(
                  GetBundledSystemAudioLoopbackPath(),
                  g_meeting_system_audio_path, &error)) {
            result->Error("recording_failed", error);
            return;
          }
          if (!g_ffmpeg_screen_recorder.Start(g_meeting_raw_video_path,
                                              GetBundledFfmpegPath(),
                                              GetDefaultDshowAudioDeviceName(
                                                  GetBundledFfmpegPath()),
                                              &error)) {
            std::wstring ignored_path;
            std::string ignored_error;
            g_system_audio_loopback_recorder.Stop(&ignored_path, &ignored_error);
            result->Error("recording_failed", error);
            return;
          }
          result->Success(flutter::EncodableValue(true));
          return;
        }

        if (call.method_name() == "stopMeetingRecording") {
          std::wstring path;
          std::string error;
          if (!g_ffmpeg_screen_recorder.Stop(&path, &error)) {
            result->Error("recording_failed", error);
            return;
          }
          std::wstring system_audio_path;
          if (!g_system_audio_loopback_recorder.Stop(&system_audio_path, &error)) {
            result->Error("recording_failed", error);
            return;
          }

          if (!MergeMeetingVideoWithSystemAudio(GetBundledFfmpegPath(), path,
                                                system_audio_path,
                                                g_meeting_final_video_path,
                                                &error)) {
            result->Error("recording_failed", error);
            return;
          }

          std::string utf8_path = WideToUtf8(g_meeting_final_video_path);
          try {
            std::filesystem::remove(path);
            std::filesystem::remove(system_audio_path);
          } catch (...) {
          }
          g_meeting_final_video_path.clear();
          g_meeting_raw_video_path.clear();
          g_meeting_system_audio_path.clear();
          result->Success(flutter::EncodableValue(utf8_path));
          return;
        }

        if (call.method_name() == "extractMeetingAudioWav") {
          const std::string* video_path = FindStringArgument(call, "videoPath");
          const std::string* wav_path = FindStringArgument(call, "wavPath");
          if (!video_path || !wav_path) {
            result->Error("bad_arguments", "Missing videoPath or wavPath.");
            return;
          }
          std::string error;
          if (!ExtractWavFromMeetingVideo(GetBundledFfmpegPath(),
                                          Utf8ToWide(*video_path),
                                          Utf8ToWide(*wav_path), &error)) {
            result->Error("recording_failed", error);
            return;
          }
          result->Success(flutter::EncodableValue(true));
          return;
        }

        if (call.method_name() == "playFile") {
          const std::string* path = FindStringArgument(call, "path");
          if (!path) {
            result->Error("bad_arguments", "Missing path.");
            return;
          }

          const std::wstring wide_path = Utf8ToWide(*path);
          if (!::PlaySoundW(wide_path.c_str(), nullptr,
                            SND_FILENAME | SND_ASYNC | SND_NODEFAULT)) {
            result->Error("playback_failed", "Could not play WAV file.");
            return;
          }
          result->Success(flutter::EncodableValue(true));
          return;
        }

        if (call.method_name() == "stopPlayback") {
          ::PlaySoundW(nullptr, nullptr, 0);
          result->Success(flutter::EncodableValue(true));
          return;
        }

        if (call.method_name() == "startCaptureBorder") {
          StartCaptureBorder();
          result->Success(flutter::EncodableValue(true));
          return;
        }

        if (call.method_name() == "stopCaptureBorder") {
          StopCaptureBorder();
          result->Success(flutter::EncodableValue(true));
          return;
        }

        result->NotImplemented();
      });

  overlay_channel_ =
      std::make_unique<flutter::MethodChannel<flutter::EncodableValue>>(
          flutter_controller_->engine()->messenger(),
          "internova_ai/screen_share_overlay",
          &flutter::StandardMethodCodec::GetInstance());
  overlay_channel_->SetMethodCallHandler(
      [this](const flutter::MethodCall<flutter::EncodableValue>& call,
             std::unique_ptr<flutter::MethodResult<flutter::EncodableValue>>
                 result) {
        if (call.method_name() == "setToolbarState" ||
            call.method_name() == "setRecordingState") {
          const auto* arguments =
              std::get_if<flutter::EncodableMap>(call.arguments());
          bool recording = toolbar_recording_;
          bool mic_muted = toolbar_mic_muted_;
          if (arguments != nullptr) {
            if (const auto iterator =
                    arguments->find(flutter::EncodableValue("active"));
                iterator != arguments->end()) {
              if (const auto* value = std::get_if<bool>(&iterator->second)) {
                recording = *value;
              }
            }
            if (const auto iterator =
                    arguments->find(flutter::EncodableValue("recording"));
                iterator != arguments->end()) {
              if (const auto* value = std::get_if<bool>(&iterator->second)) {
                recording = *value;
              }
            }
            if (const auto iterator =
                    arguments->find(flutter::EncodableValue("micMuted"));
                iterator != arguments->end()) {
              if (const auto* value = std::get_if<bool>(&iterator->second)) {
                mic_muted = *value;
              }
            }
          }
          toolbar_recording_ = recording;
          toolbar_mic_muted_ = mic_muted;
          SyncShareToolbarState();
          result->Success(flutter::EncodableValue(true));
          return;
        }
        result->NotImplemented();
      });

  SetChildContent(flutter_controller_->view()->GetNativeWindow());

  flutter_controller_->engine()->SetNextFrameCallback([&]() {
    this->Show();
  });

  // Flutter can complete the first frame before the "show window" callback is
  // registered. The following call ensures a frame is pending to ensure the
  // window is shown. It is a no-op if the first frame hasn't completed yet.
  flutter_controller_->ForceRedraw();

  return true;
}

void FlutterWindow::OnDestroy() {
  StopCaptureBorder();
  overlay_view_channel_ = nullptr;
  overlay_flutter_controller_ = nullptr;
  overlay_channel_ = nullptr;
  audio_channel_ = nullptr;
  activity_channel_ = nullptr;

  if (flutter_controller_) {
    flutter_controller_ = nullptr;
  }

  Win32Window::OnDestroy();
}

LRESULT
FlutterWindow::MessageHandler(HWND hwnd, UINT const message,
                              WPARAM const wparam,
                              LPARAM const lparam) noexcept {
  // Give Flutter, including plugins, an opportunity to handle window messages.
  if (flutter_controller_) {
    std::optional<LRESULT> result =
        flutter_controller_->HandleTopLevelWindowProc(hwnd, message, wparam,
                                                      lparam);
    if (result) {
      return *result;
    }
  }

  switch (message) {
    case WM_FONTCHANGE:
      flutter_controller_->engine()->ReloadSystemFonts();
      break;
    case WM_DISPLAYCHANGE:
      ResizeCaptureBorderToVirtualScreen();
      PositionShareToolbarWindow();
      break;
    case WM_ACTIVATEAPP:
      if (capture_border_hwnd_ != nullptr) {
        SetWindowPos(capture_border_hwnd_, HWND_TOPMOST, 0, 0, 0, 0,
                     SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE | SWP_SHOWWINDOW);
      }
      if (share_toolbar_hwnd_ != nullptr) {
        SetWindowPos(share_toolbar_hwnd_, HWND_TOPMOST, 0, 0, 0, 0,
                     SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE | SWP_SHOWWINDOW);
      }
      break;
  }

  return Win32Window::MessageHandler(hwnd, message, wparam, lparam);
}

void FlutterWindow::EnsureCaptureBorderWindow() {
  if (capture_border_hwnd_ != nullptr) {
    return;
  }

  static bool class_registered = false;
  if (!class_registered) {
    WNDCLASSW wc = {};
    wc.lpfnWndProc = CaptureBorderWndProc;
    wc.hInstance = GetModuleHandle(nullptr);
    wc.lpszClassName = kCaptureBorderClassName;
    wc.hCursor = LoadCursor(nullptr, IDC_ARROW);
    RegisterClassW(&wc);
    class_registered = true;
  }

  const DWORD ex_style = WS_EX_TOPMOST | WS_EX_LAYERED | WS_EX_TRANSPARENT |
                         WS_EX_TOOLWINDOW | WS_EX_NOACTIVATE;
  const DWORD style = WS_POPUP;
  capture_border_hwnd_ = CreateWindowExW(
      ex_style, kCaptureBorderClassName, L"", style, 0, 0, 0, 0, nullptr,
      nullptr, GetModuleHandle(nullptr), this);
  if (capture_border_hwnd_ != nullptr) {
    SetLayeredWindowAttributes(capture_border_hwnd_, RGB(0, 0, 0), 0,
                               LWA_COLORKEY);
    ResizeCaptureBorderToVirtualScreen();
  }
}

void FlutterWindow::ResizeCaptureBorderToVirtualScreen() {
  if (capture_border_hwnd_ == nullptr) {
    return;
  }
  const int x = GetSystemMetrics(SM_XVIRTUALSCREEN);
  const int y = GetSystemMetrics(SM_YVIRTUALSCREEN);
  const int w = GetSystemMetrics(SM_CXVIRTUALSCREEN);
  const int h = GetSystemMetrics(SM_CYVIRTUALSCREEN);
  SetWindowPos(capture_border_hwnd_, HWND_TOPMOST, x, y, w, h,
               SWP_NOACTIVATE | SWP_SHOWWINDOW);
  InvalidateRect(capture_border_hwnd_, nullptr, TRUE);
}

void FlutterWindow::EnsureShareToolbarWindow() {
  if (share_toolbar_hwnd_ != nullptr) {
    return;
  }

  static bool class_registered = false;
  if (!class_registered) {
    WNDCLASSW wc = {};
    wc.lpfnWndProc = ShareToolbarWndProc;
    wc.hInstance = GetModuleHandle(nullptr);
    wc.lpszClassName = kShareToolbarClassName;
    wc.hCursor = LoadCursor(nullptr, IDC_ARROW);
    RegisterClassW(&wc);
    class_registered = true;
  }

  const DWORD ex_style =
      WS_EX_TOPMOST | WS_EX_TOOLWINDOW | WS_EX_NOACTIVATE;
  share_toolbar_hwnd_ = CreateWindowExW(
      ex_style, kShareToolbarClassName, L"", WS_POPUP, 0, 0, kToolbarWidth,
      kToolbarHeight, nullptr, nullptr, GetModuleHandle(nullptr), this);
  if (share_toolbar_hwnd_ != nullptr) {
    PositionShareToolbarWindow();
    HRGN region = CreateRoundRectRgn(0, 0, kToolbarWidth + 1,
                                     kToolbarHeight + 1, 34, 34);
    SetWindowRgn(share_toolbar_hwnd_, region, TRUE);
    if (!overlay_flutter_controller_) {
      flutter::DartProject overlay_project = project_;
      overlay_project.set_dart_entrypoint("screenShareOverlayMain");
      overlay_flutter_controller_ =
          std::make_unique<flutter::FlutterViewController>(
              kToolbarWidth, kToolbarHeight, overlay_project);
      if (!overlay_flutter_controller_->engine() ||
          !overlay_flutter_controller_->view()) {
        overlay_flutter_controller_ = nullptr;
        DestroyWindow(share_toolbar_hwnd_);
        share_toolbar_hwnd_ = nullptr;
        return;
      }

      RegisterPlugins(overlay_flutter_controller_->engine());
      overlay_view_channel_ =
          std::make_unique<flutter::MethodChannel<flutter::EncodableValue>>(
              overlay_flutter_controller_->engine()->messenger(),
              "internova_ai/screen_share_overlay",
              &flutter::StandardMethodCodec::GetInstance());
      overlay_view_channel_->SetMethodCallHandler(
          [this](const flutter::MethodCall<flutter::EncodableValue>& call,
                 std::unique_ptr<flutter::MethodResult<flutter::EncodableValue>>
                     result) {
            const std::string& method = call.method_name();
            if (method == "toolbarReady") {
              SyncShareToolbarState();
              result->Success(flutter::EncodableValue(true));
              return;
            }
            if (method == "toggleMic") {
              HandleShareToolbarAction(kToolbarToggleMic);
              result->Success(flutter::EncodableValue(true));
              return;
            }
            if (method == "toggleRecording") {
              HandleShareToolbarAction(kToolbarToggleRecording);
              result->Success(flutter::EncodableValue(true));
              return;
            }
            if (method == "openChat") {
              HandleShareToolbarAction(kToolbarOpenChat);
              result->Success(flutter::EncodableValue(true));
              return;
            }
            if (method == "openCode") {
              HandleShareToolbarAction(kToolbarOpenCode);
              result->Success(flutter::EncodableValue(true));
              return;
            }
            if (method == "openWhiteboard") {
              HandleShareToolbarAction(kToolbarOpenWhiteboard);
              result->Success(flutter::EncodableValue(true));
              return;
            }
            if (method == "stopShare") {
              HandleShareToolbarAction(kToolbarStopShare);
              result->Success(flutter::EncodableValue(true));
              return;
            }
            if (method == "endCall") {
              HandleShareToolbarAction(kToolbarEndCall);
              result->Success(flutter::EncodableValue(true));
              return;
            }
            result->NotImplemented();
          });
    }

    HWND overlay_hwnd = overlay_flutter_controller_->view()->GetNativeWindow();
    SetParent(overlay_hwnd, share_toolbar_hwnd_);
    ResizeShareToolbarContent();
    ShowWindow(overlay_hwnd, SW_SHOWNOACTIVATE);
    overlay_flutter_controller_->ForceRedraw();
    SyncShareToolbarState();
  }
}

void FlutterWindow::PositionShareToolbarWindow() {
  if (share_toolbar_hwnd_ == nullptr) {
    return;
  }
  const int x = GetSystemMetrics(SM_XVIRTUALSCREEN);
  const int y = GetSystemMetrics(SM_YVIRTUALSCREEN);
  const int w = GetSystemMetrics(SM_CXVIRTUALSCREEN);
  int left = x + ((w - kToolbarWidth) / 2);
  int top = y + kToolbarTopOffset;
  if (has_custom_toolbar_origin_) {
    left = toolbar_origin_.x;
    top = toolbar_origin_.y;
  }
  SetWindowPos(share_toolbar_hwnd_, HWND_TOPMOST, left, top, kToolbarWidth,
               kToolbarHeight, SWP_NOACTIVATE | SWP_SHOWWINDOW);
  toolbar_origin_ = POINT{left, top};
  HRGN region =
      CreateRoundRectRgn(0, 0, kToolbarWidth + 1, kToolbarHeight + 1, 34, 34);
  SetWindowRgn(share_toolbar_hwnd_, region, TRUE);
  ResizeShareToolbarContent();
}

void FlutterWindow::HandleShareToolbarAction(int action_id) {
  if (!overlay_channel_) {
    return;
  }

  switch (action_id) {
    case kToolbarToggleMic:
      toolbar_mic_muted_ = !toolbar_mic_muted_;
      overlay_channel_->InvokeMethod("toggleMic", nullptr);
      SyncShareToolbarState();
      return;
    case kToolbarToggleRecording:
      overlay_channel_->InvokeMethod("toggleRecording", nullptr);
      return;
    case kToolbarOpenChat:
      overlay_channel_->InvokeMethod("openChat", nullptr);
      return;
    case kToolbarOpenCode:
      overlay_channel_->InvokeMethod("openCode", nullptr);
      return;
    case kToolbarOpenWhiteboard:
      overlay_channel_->InvokeMethod("openWhiteboard", nullptr);
      return;
    case kToolbarStopShare:
      overlay_channel_->InvokeMethod("stopShare", nullptr);
      return;
    case kToolbarEndCall:
      overlay_channel_->InvokeMethod("endCall", nullptr);
      return;
  }
}

void FlutterWindow::ResizeShareToolbarContent() {
  if (share_toolbar_hwnd_ == nullptr || overlay_flutter_controller_ == nullptr) {
    return;
  }
  RECT rect;
  GetClientRect(share_toolbar_hwnd_, &rect);
  MoveWindow(overlay_flutter_controller_->view()->GetNativeWindow(), rect.left,
             rect.top, rect.right - rect.left, rect.bottom - rect.top, TRUE);
}

void FlutterWindow::SyncShareToolbarState() {
  if (!overlay_view_channel_) {
    return;
  }

  flutter::EncodableMap payload;
  payload[flutter::EncodableValue("micMuted")] =
      flutter::EncodableValue(toolbar_mic_muted_);
  payload[flutter::EncodableValue("recording")] =
      flutter::EncodableValue(toolbar_recording_);
  overlay_view_channel_->InvokeMethod(
      "setToolbarState",
      std::make_unique<flutter::EncodableValue>(std::move(payload)));
}

void FlutterWindow::StartCaptureBorder() {
  EnsureCaptureBorderWindow();
  EnsureShareToolbarWindow();
  ResizeCaptureBorderToVirtualScreen();
  toolbar_mic_muted_ = false;
  toolbar_recording_ = false;
  has_custom_toolbar_origin_ = false;
  PositionShareToolbarWindow();
  SyncShareToolbarState();
  if (capture_border_hwnd_ != nullptr) {
    ShowWindow(capture_border_hwnd_, SW_SHOWNOACTIVATE);
  }
  if (share_toolbar_hwnd_ != nullptr) {
    ShowWindow(share_toolbar_hwnd_, SW_SHOWNOACTIVATE);
  }
}

void FlutterWindow::StopCaptureBorder() {
  toolbar_mic_muted_ = false;
  toolbar_recording_ = false;
  overlay_view_channel_ = nullptr;
  overlay_flutter_controller_ = nullptr;
  if (share_toolbar_hwnd_ != nullptr) {
    DestroyWindow(share_toolbar_hwnd_);
    share_toolbar_hwnd_ = nullptr;
  }
  if (capture_border_hwnd_ != nullptr) {
    DestroyWindow(capture_border_hwnd_);
    capture_border_hwnd_ = nullptr;
  }
}
