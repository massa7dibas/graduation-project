import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

const MethodChannel overlayChannel =
    MethodChannel('internova_ai/screen_share_overlay');

class ScreenShareToolbarOverlayPage extends StatefulWidget {
  const ScreenShareToolbarOverlayPage({super.key});

  @override
  State<ScreenShareToolbarOverlayPage> createState() =>
      _ScreenShareToolbarOverlayPageState();
}

class _ScreenShareToolbarOverlayPageState
    extends State<ScreenShareToolbarOverlayPage> {
  bool _micMuted = false;
  bool _recording = false;

  @override
  void initState() {
    super.initState();
    overlayChannel.setMethodCallHandler(_handleOverlayCall);
    WidgetsBinding.instance.addPostFrameCallback((_) {
      overlayChannel.invokeMethod('toolbarReady');
    });
  }

  Future<void> _handleOverlayCall(MethodCall call) async {
    if (!mounted) return;
    if (call.method != 'setToolbarState') return;
    final args = call.arguments;
    if (args is! Map) return;
    setState(() {
      final micMuted = args['micMuted'];
      final recording = args['recording'];
      if (micMuted is bool) {
        _micMuted = micMuted;
      }
      if (recording is bool) {
        _recording = recording;
      }
    });
  }

  Future<void> _invoke(String method) async {
    await overlayChannel.invokeMethod(method);
  }

  @override
  Widget build(BuildContext context) {
    return Material(
      color: Colors.transparent,
      child: Center(
        child: ScreenShareToolbar(
          micMuted: _micMuted,
          recording: _recording,
          onMic: () => _invoke('toggleMic'),
          onRecord: () => _invoke('toggleRecording'),
          onChat: () => _invoke('openChat'),
          onCode: () => _invoke('openCode'),
          onWhiteboard: () => _invoke('openWhiteboard'),
          onEndCall: () => _invoke('endCall'),
          onStopShare: () => _invoke('stopShare'),
        ),
      ),
    );
  }
}

class ScreenShareToolbar extends StatelessWidget {
  final bool micMuted;
  final bool recording;
  final VoidCallback onMic;
  final VoidCallback onRecord;
  final VoidCallback onChat;
  final VoidCallback onCode;
  final VoidCallback onWhiteboard;
  final VoidCallback onEndCall;
  final VoidCallback onStopShare;

  const ScreenShareToolbar({
    super.key,
    required this.micMuted,
    required this.recording,
    required this.onMic,
    required this.onRecord,
    required this.onChat,
    required this.onCode,
    required this.onWhiteboard,
    required this.onEndCall,
    required this.onStopShare,
  });

  @override
  Widget build(BuildContext context) {
    return SizedBox(
      width: 760,
      height: 104,
      child: DecoratedBox(
        decoration: BoxDecoration(
          gradient: const LinearGradient(
            begin: Alignment.topLeft,
            end: Alignment.bottomRight,
            colors: [
              Color(0xFF10192C),
              Color(0xFF13203A),
            ],
          ),
          borderRadius: BorderRadius.circular(28),
          border: Border.all(color: const Color(0xFF2A3A5D)),
          boxShadow: const [
            BoxShadow(
              blurRadius: 30,
              offset: Offset(0, 12),
              color: Color(0x59000000),
            ),
          ],
        ),
        child: Padding(
          padding: const EdgeInsets.symmetric(horizontal: 20, vertical: 14),
          child: Row(
            children: [
              const _ToolbarStatus(),
              const SizedBox(width: 16),
              Expanded(
                child: Align(
                  alignment: Alignment.centerRight,
                  child: FittedBox(
                    fit: BoxFit.scaleDown,
                    alignment: Alignment.centerRight,
                    child: Row(
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        _ToolbarButton(
                          icon: micMuted ? Icons.mic_off : Icons.mic_rounded,
                          color: micMuted
                              ? const Color(0xFFFF7373)
                              : const Color(0xFF59F0A1),
                          onTap: onMic,
                        ),
                        _ToolbarButton(
                          icon: recording
                              ? Icons.stop_circle_outlined
                              : Icons.radio_button_checked_rounded,
                          color: recording
                              ? const Color(0xFFFF7A7A)
                              : Colors.white,
                          onTap: onRecord,
                        ),
                        _ToolbarButton(
                          icon: Icons.chat_bubble_outline_rounded,
                          color: const Color(0xFF6BA8FF),
                          onTap: onChat,
                        ),
                        _ToolbarButton(
                          icon: Icons.code_rounded,
                          color: const Color(0xFFC7A6FF),
                          onTap: onCode,
                        ),
                        _ToolbarButton(
                          icon: Icons.draw_outlined,
                          color: const Color(0xFF78E1E5),
                          onTap: onWhiteboard,
                        ),
                        _ToolbarButton(
                          icon: Icons.call_end_rounded,
                          color: Colors.white,
                          background: const Color(0xFFB42318),
                          onTap: onEndCall,
                        ),
                        _ToolbarButton(
                          icon: Icons.stop_screen_share_rounded,
                          color: Colors.white,
                          background: const Color(0xFFE04848),
                          onTap: onStopShare,
                        ),
                      ],
                    ),
                  ),
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

class _ToolbarStatus extends StatelessWidget {
  const _ToolbarStatus();

  @override
  Widget build(BuildContext context) {
    return const Row(
      mainAxisSize: MainAxisSize.min,
      children: [
        _LiveDot(),
        SizedBox(width: 10),
        Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(
              'Live',
              maxLines: 1,
              style: TextStyle(
                color: Colors.white,
                fontSize: 16,
                fontWeight: FontWeight.w700,
                height: 1.0,
              ),
            ),
            SizedBox(height: 4),
            Text(
              'Screen sharing is active',
              maxLines: 1,
              style: TextStyle(
                color: Color(0xFF91A1C7),
                fontSize: 11,
                height: 1.0,
              ),
            ),
          ],
        ),
      ],
    );
  }
}

class _LiveDot extends StatelessWidget {
  const _LiveDot();

  @override
  Widget build(BuildContext context) {
    return Container(
      width: 12,
      height: 12,
      decoration: const BoxDecoration(
        shape: BoxShape.circle,
        color: Color(0xFF3CFF8F),
      ),
    );
  }
}

class _ToolbarButton extends StatelessWidget {
  final IconData icon;
  final Color color;
  final Color? background;
  final VoidCallback onTap;

  const _ToolbarButton({
    required this.icon,
    required this.color,
    required this.onTap,
    this.background,
  });

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.only(left: 10),
      child: InkWell(
        borderRadius: BorderRadius.circular(16),
        onTap: onTap,
        child: Ink(
          width: 52,
          height: 52,
          decoration: BoxDecoration(
            color: background ?? const Color(0xFF172643),
            borderRadius: BorderRadius.circular(16),
          ),
          child: Icon(icon, color: color, size: 23),
        ),
      ),
    );
  }
}
