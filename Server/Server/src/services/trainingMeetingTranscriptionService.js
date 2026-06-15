const path = require("path");
const fs = require("fs");
const { WaveFile } = require("wavefile");
const trainingWorkspaceModel = require("../models/trainingWorkspaceModel");
const serverRoot = path.resolve(__dirname, "..", "..");

let transcriberPromise = null;

async function getTranscriber() {
  if (!transcriberPromise) {
    const { pipeline } = await import("@xenova/transformers");
    transcriberPromise = pipeline(
      "automatic-speech-recognition",
      "Xenova/whisper-base"
    );
  }
  return transcriberPromise;
}

function resolveUploadPath(filePath) {
  const normalized = String(filePath || "").trim();
  if (!normalized) return null;
  const isWindowsAbsolute = /^[a-zA-Z]:[\\/]/.test(normalized);
  const isUncPath = normalized.startsWith("\\\\");
  if (isWindowsAbsolute || isUncPath) {
    return normalized;
  }
  return path.join(serverRoot, normalized.replace(/^[/\\]+/, ""));
}

function buildTranscriptPaths(audioFilePath) {
  const normalized = String(audioFilePath || "").trim();
  if (!normalized) {
    return { absolutePath: null, relativePath: null };
  }
  const parsed = path.parse(normalized);
  const relativePath = `${path.posix
    .join(parsed.dir.replace(/\\/g, "/"), parsed.name)}.txt`;
  return {
    absolutePath: resolveUploadPath(relativePath),
    relativePath,
  };
}

function loadWaveform(filePath) {
  const wav = new WaveFile(fs.readFileSync(filePath));
  wav.toBitDepth("32f");
  wav.toSampleRate(16000);

  const channels = Number(wav.fmt.numChannels || 1);
  const interleaved = wav.getSamples(true, Float32Array);

  if (channels <= 1) {
    return { audio: interleaved, sampleRate: Number(wav.fmt.sampleRate || 16000) };
  }

  const mono = new Float32Array(Math.floor(interleaved.length / channels));
  for (let i = 0; i < mono.length; i++) {
    let sum = 0;
    for (let channel = 0; channel < channels; channel++) {
      sum += interleaved[i * channels + channel] || 0;
    }
    mono[i] = sum / channels;
  }

  return { audio: mono, sampleRate: Number(wav.fmt.sampleRate || 16000) };
}

async function transcribeTrainingMeetingRecording({ recordingId, filePath }) {
  const resolvedPath = resolveUploadPath(filePath);
  if (!recordingId || !resolvedPath) return;

  await trainingWorkspaceModel.updateMeetingRecordingTranscript({
    recordingId,
    transcriptText: null,
    transcriptFilePath: null,
    transcriptStatus: "processing",
    transcriptError: null,
  });

  try {
    const transcriber = await getTranscriber();
    const waveform = loadWaveform(resolvedPath);
    const result = await transcriber(waveform.audio, {
      sampling_rate: waveform.sampleRate,
      chunk_length_s: 30,
      stride_length_s: 5,
      return_timestamps: false,
    });
    const transcriptText =
      typeof result?.text === "string" ? result.text.trim() : "";
    const finalTranscript = transcriptText || "(No speech detected)";
    const transcriptPaths = buildTranscriptPaths(filePath);

    if (transcriptPaths.absolutePath) {
      fs.mkdirSync(path.dirname(transcriptPaths.absolutePath), { recursive: true });
      fs.writeFileSync(transcriptPaths.absolutePath, finalTranscript, "utf8");
    }

    await trainingWorkspaceModel.updateMeetingRecordingTranscript({
      recordingId,
      transcriptText: finalTranscript,
      transcriptFilePath: transcriptPaths.relativePath,
      transcriptStatus: "completed",
      transcriptError: null,
    });
  } catch (error) {
    await trainingWorkspaceModel.updateMeetingRecordingTranscript({
      recordingId,
      transcriptText: null,
      transcriptFilePath: null,
      transcriptStatus: "failed",
      transcriptError: String(error?.message || error || "Transcription failed"),
    });
  }
}

async function backfillMeetingRecordingTranscripts(limit = 100) {
  const rows = await trainingWorkspaceModel.listMeetingRecordingsNeedingTranscription(limit);
  for (const row of rows) {
    await transcribeTrainingMeetingRecording({
      recordingId: Number(row.id),
      filePath: row.file_path,
    });
  }
  return rows.length;
}

module.exports = {
  backfillMeetingRecordingTranscripts,
  transcribeTrainingMeetingRecording,
};
