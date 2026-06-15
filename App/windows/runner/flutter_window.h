#ifndef RUNNER_FLUTTER_WINDOW_H_
#define RUNNER_FLUTTER_WINDOW_H_

#include <flutter/dart_project.h>
#include <flutter/encodable_value.h>
#include <flutter/flutter_view_controller.h>
#include <flutter/method_channel.h>

#include <memory>

#include "win32_window.h"

// A window that does nothing but host a Flutter view.
class FlutterWindow : public Win32Window {
 public:
  // Creates a new FlutterWindow hosting a Flutter view running |project|.
  explicit FlutterWindow(const flutter::DartProject& project);
  virtual ~FlutterWindow();
  void HandleShareToolbarAction(int action_id);
  void ResizeShareToolbarContent();
  bool IsToolbarMicMuted() const;
  POINT ToolbarOrigin() const;
  void SetToolbarOrigin(POINT origin);
  bool HasCustomToolbarOrigin() const;
  void SetHasCustomToolbarOrigin(bool has_custom_origin);
  bool IsToolbarRecording() const;
  void SetToolbarRecording(bool recording);

 protected:
  // Win32Window:
  bool OnCreate() override;
  void OnDestroy() override;
  LRESULT MessageHandler(HWND window, UINT const message, WPARAM const wparam,
                         LPARAM const lparam) noexcept override;

 private:
  void StartCaptureBorder();
  void StopCaptureBorder();
  void EnsureCaptureBorderWindow();
  void ResizeCaptureBorderToVirtualScreen();
  void EnsureShareToolbarWindow();
  void PositionShareToolbarWindow();
  void SyncShareToolbarState();

  // The project to run.
  flutter::DartProject project_;

  // The Flutter instance hosted by this window.
  std::unique_ptr<flutter::FlutterViewController> flutter_controller_;

  // Lets Dart read the OS-level idle time so presence follows real device use.
  std::unique_ptr<flutter::MethodChannel<flutter::EncodableValue>>
      activity_channel_;

  // Native Windows microphone recording / WAV playback for chat voice messages.
  std::unique_ptr<flutter::MethodChannel<flutter::EncodableValue>>
      audio_channel_;

  // Native screen-share toolbar callbacks back into Flutter.
  std::unique_ptr<flutter::MethodChannel<flutter::EncodableValue>>
      overlay_channel_;

  // Flutter-hosted screen-share toolbar overlay.
  std::unique_ptr<flutter::FlutterViewController> overlay_flutter_controller_;
  std::unique_ptr<flutter::MethodChannel<flutter::EncodableValue>>
      overlay_view_channel_;

  HWND capture_border_hwnd_ = nullptr;
  HWND share_toolbar_hwnd_ = nullptr;
  bool toolbar_mic_muted_ = false;
  bool toolbar_recording_ = false;
  POINT toolbar_origin_{0, 0};
  bool has_custom_toolbar_origin_ = false;
};

#endif  // RUNNER_FLUTTER_WINDOW_H_
