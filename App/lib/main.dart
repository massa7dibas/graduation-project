import 'dart:async';
import 'dart:convert';
import 'dart:io';
import 'dart:math';
import 'dart:ui';

import 'package:cross_file/cross_file.dart';
import 'package:desktop_drop/desktop_drop.dart';
import 'package:file_picker/file_picker.dart';
import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart';
import 'package:flutter/services.dart';
import 'package:flutter_webrtc/flutter_webrtc.dart';
import 'package:http/http.dart' as http;
import 'package:media_kit/media_kit.dart';
import 'package:media_kit_video/media_kit_video.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:socket_io_client/socket_io_client.dart' as io;
import 'package:url_launcher/url_launcher.dart';
import 'package:internova_ai/ide_workspace.dart';
import 'package:internova_ai/widgets/screen_share_toolbar.dart';

const String apiBaseUrl = String.fromEnvironment(
  'API_BASE_URL',
  defaultValue: 'http://127.0.0.1:4000/api',
);

const MethodChannel _desktopAudioChannel = MethodChannel('internova_ai/audio');
const MethodChannel _screenShareOverlayChannel =
    MethodChannel('internova_ai/screen_share_overlay');

void main() {
  WidgetsFlutterBinding.ensureInitialized();
  MediaKit.ensureInitialized();
  runApp(const InternovaApp());
}

@pragma('vm:entry-point')
void screenShareOverlayMain() {
  runApp(const ScreenShareToolbarOverlayApp());
}

class InternovaApp extends StatefulWidget {
  const InternovaApp({super.key});

  static _InternovaAppState? of(BuildContext context) {
    return context.findAncestorStateOfType<_InternovaAppState>();
  }

  @override
  State<InternovaApp> createState() => _InternovaAppState();
}

class _InternovaAppState extends State<InternovaApp> {
  ThemeMode _themeMode = ThemeMode.light;

  @override
  void initState() {
    super.initState();
    _loadThemeMode();
  }

  Future<void> _loadThemeMode() async {
    try {
      final prefs = await SharedPreferences.getInstance();
      final mode = prefs.getString('theme_mode');
      if (!mounted) return;
      setState(() {
        if (mode == 'dark') {
          _themeMode = ThemeMode.dark;
        } else if (mode == 'light') {
          _themeMode = ThemeMode.light;
        } else {
          _themeMode = ThemeMode.system;
        }
      });
    } catch (e) {
      debugPrint('WebRTC windows error: ' + e.toString());
    }
  }

  Future<void> toggleThemeMode() async {
    final newMode =
        _themeMode == ThemeMode.light ? ThemeMode.dark : ThemeMode.light;
    setState(() {
      _themeMode = newMode;
    });
    try {
      final prefs = await SharedPreferences.getInstance();
      await prefs.setString(
          'theme_mode', newMode == ThemeMode.dark ? 'dark' : 'light');
    } catch (e) {
      debugPrint('WebRTC windows error: ' + e.toString());
    }
  }

  bool get isDarkMode {
    if (_themeMode == ThemeMode.system) {
      return WidgetsBinding.instance.platformDispatcher.platformBrightness ==
          Brightness.dark;
    }
    return _themeMode == ThemeMode.dark;
  }

  @override
  Widget build(BuildContext context) {
    return MaterialApp(
      debugShowCheckedModeBanner: false,
      title: 'Internova',
      themeMode: _themeMode,
      theme: ThemeData(
        useMaterial3: true,
        brightness: Brightness.light,
        colorScheme: const ColorScheme.light(
          primary: Color(0xFF6264A7),
          secondary: Color(0xFF7B83EB),
          surface: Color(0xFFFFFFFF),
          onPrimary: Colors.white,
          onSurface: Color(0xFF1F2937),
        ),
        scaffoldBackgroundColor: const Color(0xFFF5F3FB),
        canvasColor: const Color(0xFFFFFFFF),
        appBarTheme: const AppBarTheme(
          backgroundColor: Color(0xFFFFFFFF),
          foregroundColor: Color(0xFF1F2937),
          elevation: 0,
        ),
        cardTheme: CardTheme(
          color: const Color(0xFFFFFFFF),
          elevation: 0,
          shape: RoundedRectangleBorder(
            borderRadius: BorderRadius.circular(22),
            side: const BorderSide(color: Color(0xFFE3DEF6)),
          ),
        ),
        tabBarTheme: const TabBarTheme(
          labelColor: Color(0xFF4C4F8F),
          unselectedLabelColor: Color(0xFF7E86A8),
          indicatorColor: Color(0xFF6264A7),
          dividerColor: Color(0xFFE3DEF6),
        ),
        inputDecorationTheme: InputDecorationTheme(
          filled: true,
          fillColor: const Color(0xFFF8F7FD),
          border: OutlineInputBorder(
            borderRadius: BorderRadius.circular(16),
            borderSide: const BorderSide(color: Color(0xFFD9D2F3)),
          ),
          enabledBorder: OutlineInputBorder(
            borderRadius: BorderRadius.circular(16),
            borderSide: const BorderSide(color: Color(0xFFD9D2F3)),
          ),
          focusedBorder: OutlineInputBorder(
            borderRadius: BorderRadius.circular(16),
            borderSide: const BorderSide(color: Color(0xFF6264A7), width: 1.5),
          ),
          labelStyle: const TextStyle(color: Color(0xFF6C6F8F)),
          hintStyle: const TextStyle(color: Color(0xFF8F96B2)),
        ),
      ),
      darkTheme: ThemeData(
        useMaterial3: true,
        brightness: Brightness.dark,
        colorScheme: const ColorScheme.dark(
          primary: Color(0xFF8B5CF6),
          secondary: Color(0xFF6366F1),
          surface: Color(0xFF1E293B),
          onPrimary: Colors.white,
          onSurface: Color(0xFFF1F5F9),
        ),
        scaffoldBackgroundColor: const Color(0xFF0F172A),
        canvasColor: const Color(0xFF1E293B),
        appBarTheme: const AppBarTheme(
          backgroundColor: Color(0xFF1E293B),
          foregroundColor: Color(0xFFF1F5F9),
          elevation: 0,
        ),
        cardTheme: CardTheme(
          color: const Color(0xFF1E293B),
          elevation: 0,
          shape: RoundedRectangleBorder(
            borderRadius: BorderRadius.circular(22),
            side: const BorderSide(color: Color(0xFF334155)),
          ),
        ),
        tabBarTheme: const TabBarTheme(
          labelColor: Color(0xFFC084FC),
          unselectedLabelColor: Color(0xFF94A3B8),
          indicatorColor: Color(0xFF8B5CF6),
          dividerColor: Color(0xFF334155),
        ),
        inputDecorationTheme: InputDecorationTheme(
          filled: true,
          fillColor: const Color(0xFF0F172A),
          border: OutlineInputBorder(
            borderRadius: BorderRadius.circular(16),
            borderSide: const BorderSide(color: Color(0xFF334155)),
          ),
          enabledBorder: OutlineInputBorder(
            borderRadius: BorderRadius.circular(16),
            borderSide: const BorderSide(color: Color(0xFF334155)),
          ),
          focusedBorder: OutlineInputBorder(
            borderRadius: BorderRadius.circular(16),
            borderSide: const BorderSide(color: Color(0xFF8B5CF6), width: 1.5),
          ),
          labelStyle: const TextStyle(color: Color(0xFF94A3B8)),
          hintStyle: const TextStyle(color: Color(0xFF64748B)),
        ),
      ),
      home: AppShell(api: ApiClient()),
    );
  }
}

class ScreenShareToolbarOverlayApp extends StatelessWidget {
  const ScreenShareToolbarOverlayApp({super.key});

  @override
  Widget build(BuildContext context) {
    return const MaterialApp(
      debugShowCheckedModeBanner: false,
      home: ScreenShareToolbarOverlayPage(),
    );
  }
}

class AppShell extends StatefulWidget {
  const AppShell({super.key, required this.api});

  final ApiClient api;

  @override
  State<AppShell> createState() => _AppShellState();
}

class _AppShellState extends State<AppShell> {
  Session? _session;
  bool _restoring = true;

  @override
  void initState() {
    super.initState();
    _restoreSession();
  }

  Future<void> _restoreSession() async {
    try {
      final session = await SessionStore.restore(widget.api);
      if (!mounted) return;
      setState(() {
        _session = session;
        _restoring = false;
      });
    } catch (_) {
      await SessionStore.clear();
      if (!mounted) return;
      setState(() => _restoring = false);
    }
  }

  Future<void> _handleLogin(Session session) async {
    await SessionStore.save(session);
    if (!mounted) return;
    setState(() => _session = session);
  }

  Future<void> _handleLogout() async {
    final token = _session?.token;
    if (token != null) {
      try {
        await widget.api.deleteJson('/training/presence', token);
      } catch (_) {
        // Local logout should continue even if the server is unreachable.
      }
    }
    await SessionStore.clear();
    if (!mounted) return;
    setState(() => _session = null);
  }

  @override
  Widget build(BuildContext context) {
    if (_restoring) {
      return const Scaffold(
        body: Center(
          child: CircularProgressIndicator(),
        ),
      );
    }

    if (_session == null) {
      return LoginPage(
        api: widget.api,
        onLogin: _handleLogin,
      );
    }

    return WorkspacePage(
      api: widget.api,
      session: _session!,
      onLogout: _handleLogout,
    );
  }
}

class LoginPage extends StatefulWidget {
  const LoginPage({super.key, required this.api, required this.onLogin});

  final ApiClient api;
  final Future<void> Function(Session session) onLogin;

  @override
  State<LoginPage> createState() => _LoginPageState();
}

class _LoginPageState extends State<LoginPage> {
  final _email = TextEditingController();
  final _password = TextEditingController();
  bool _loading = false;
  String? _error;

  Future<void> _submit() async {
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final session =
          await widget.api.login(_email.text.trim(), _password.text);
      if (!mounted) return;
      if (session.user.role != 'trainer' && session.user.role != 'trainee') {
        setState(() {
          _error =
              'This account is not enabled for the Internova desktop workspace yet.';
          _loading = false;
        });
        return;
      }
      await widget.onLogin(session);
    } catch (error) {
      if (!mounted) return;
      setState(() {
        _error = error.toString();
        _loading = false;
      });
    }
  }

  Widget _buildBackgroundDecorations(BuildContext context) {
    final isDark = Theme.of(context).brightness == Brightness.dark;
    return Stack(
      children: [
        Positioned(
          top: -120,
          left: -120,
          child: Container(
            width: 380,
            height: 380,
            decoration: BoxDecoration(
              shape: BoxShape.circle,
              gradient: RadialGradient(
                colors: [
                  (isDark ? const Color(0xFF8B5CF6) : const Color(0xFF7B83EB))
                      .withOpacity(isDark ? 0.25 : 0.4),
                  (isDark ? const Color(0xFF8B5CF6) : const Color(0xFF7B83EB))
                      .withOpacity(0.0),
                ],
              ),
            ),
          ),
        ),
        Positioned(
          bottom: -150,
          right: -100,
          child: Container(
            width: 480,
            height: 480,
            decoration: BoxDecoration(
              shape: BoxShape.circle,
              gradient: RadialGradient(
                colors: [
                  (isDark ? const Color(0xFF6366F1) : const Color(0xFF6264A7))
                      .withOpacity(isDark ? 0.22 : 0.35),
                  (isDark ? const Color(0xFF6366F1) : const Color(0xFF6264A7))
                      .withOpacity(0.0),
                ],
              ),
            ),
          ),
        ),
      ],
    );
  }

  @override
  Widget build(BuildContext context) {
    final isDark = Theme.of(context).brightness == Brightness.dark;
    final primaryColor = Theme.of(context).colorScheme.primary;

    return Scaffold(
      body: Container(
        decoration: BoxDecoration(
          gradient: LinearGradient(
            colors: isDark
                ? [const Color(0xFF0B0F19), const Color(0xFF0F172A)]
                : [const Color(0xFFF1F5F9), const Color(0xFFE2E8F0)],
            begin: Alignment.topLeft,
            end: Alignment.bottomRight,
          ),
        ),
        child: Stack(
          children: [
            _buildBackgroundDecorations(context),
            Center(
              child: SingleChildScrollView(
                child: SizedBox(
                  width: 450,
                  child: ClipRRect(
                    borderRadius: BorderRadius.circular(24),
                    child: BackdropFilter(
                      filter: ImageFilter.blur(sigmaX: 18, sigmaY: 18),
                      child: Container(
                        decoration: BoxDecoration(
                          color: isDark
                              ? const Color(0xFF1E293B).withOpacity(0.6)
                              : Colors.white.withOpacity(0.8),
                          borderRadius: BorderRadius.circular(24),
                          border: Border.all(
                            color: isDark
                                ? Colors.white.withOpacity(0.08)
                                : Colors.white.withOpacity(0.4),
                          ),
                        ),
                        child: Padding(
                          padding: const EdgeInsets.symmetric(
                              horizontal: 32, vertical: 40),
                          child: Column(
                            mainAxisSize: MainAxisSize.min,
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Center(
                                child: Container(
                                  width: 68,
                                  height: 68,
                                  decoration: BoxDecoration(
                                    gradient: LinearGradient(
                                      colors: [
                                        primaryColor,
                                        primaryColor.withOpacity(0.6)
                                      ],
                                      begin: Alignment.topLeft,
                                      end: Alignment.bottomRight,
                                    ),
                                    borderRadius: BorderRadius.circular(20),
                                    boxShadow: [
                                      BoxShadow(
                                        color: primaryColor.withOpacity(0.3),
                                        blurRadius: 10,
                                        offset: const Offset(0, 4),
                                      ),
                                    ],
                                  ),
                                  child: const Icon(
                                      Icons.desktop_windows_rounded,
                                      color: Colors.white,
                                      size: 32),
                                ),
                              ),
                              const SizedBox(height: 24),
                              Center(
                                child: Text(
                                  'Internova',
                                  style: Theme.of(context)
                                      .textTheme
                                      .headlineSmall
                                      ?.copyWith(
                                        fontWeight: FontWeight.w900,
                                        letterSpacing: -0.5,
                                      ),
                                ),
                              ),
                              const SizedBox(height: 8),
                              Center(
                                child: Text(
                                  'Access your training workspace, projects, meetings, reports, and guided support in one place.',
                                  textAlign: TextAlign.center,
                                  style: TextStyle(
                                    color: isDark
                                        ? const Color(0xFF94A3B8)
                                        : const Color(0xFF64748B),
                                    fontSize: 13,
                                  ),
                                ),
                              ),
                              const SizedBox(height: 32),
                              TextField(
                                controller: _email,
                                decoration: const InputDecoration(
                                  labelText: 'Email',
                                  prefixIcon:
                                      Icon(Icons.email_outlined, size: 20),
                                ),
                              ),
                              const SizedBox(height: 16),
                              TextField(
                                controller: _password,
                                obscureText: true,
                                decoration: const InputDecoration(
                                  labelText: 'Password',
                                  prefixIcon: Icon(Icons.lock_outline_rounded,
                                      size: 20),
                                ),
                                onSubmitted: (_) => _submit(),
                              ),
                              if (_error != null) ...[
                                const SizedBox(height: 16),
                                Container(
                                  padding: const EdgeInsets.symmetric(
                                      horizontal: 14, vertical: 10),
                                  decoration: BoxDecoration(
                                    color: Colors.redAccent.withOpacity(0.1),
                                    borderRadius: BorderRadius.circular(12),
                                    border: Border.all(
                                        color:
                                            Colors.redAccent.withOpacity(0.3)),
                                  ),
                                  child: Row(
                                    children: [
                                      const Icon(Icons.error_outline_rounded,
                                          color: Colors.redAccent, size: 18),
                                      const SizedBox(width: 10),
                                      Expanded(
                                        child: Text(
                                          _error!,
                                          style: const TextStyle(
                                            color: Colors.redAccent,
                                            fontSize: 13,
                                            fontWeight: FontWeight.w500,
                                          ),
                                        ),
                                      ),
                                    ],
                                  ),
                                ),
                              ],
                              const SizedBox(height: 28),
                              SizedBox(
                                width: double.infinity,
                                height: 50,
                                child: Opacity(
                                  opacity: _loading ? 0.6 : 1.0,
                                  child: Container(
                                    decoration: BoxDecoration(
                                      gradient: LinearGradient(
                                        colors: isDark
                                            ? [
                                                const Color(0xFF8B5CF6),
                                                const Color(0xFF6366F1)
                                              ]
                                            : [
                                                const Color(0xFF6264A7),
                                                const Color(0xFF7B83EB)
                                              ],
                                        begin: Alignment.topLeft,
                                        end: Alignment.bottomRight,
                                      ),
                                      borderRadius: BorderRadius.circular(16),
                                      boxShadow: [
                                        BoxShadow(
                                          color: (isDark
                                                  ? const Color(0xFF8B5CF6)
                                                  : const Color(0xFF6264A7))
                                              .withOpacity(0.3),
                                          blurRadius: 12,
                                          offset: const Offset(0, 4),
                                        ),
                                      ],
                                    ),
                                    child: ElevatedButton(
                                      style: ElevatedButton.styleFrom(
                                        backgroundColor: Colors.transparent,
                                        shadowColor: Colors.transparent,
                                        shape: RoundedRectangleBorder(
                                          borderRadius:
                                              BorderRadius.circular(16),
                                        ),
                                      ),
                                      onPressed: _loading ? null : _submit,
                                      child: _loading
                                          ? const SizedBox(
                                              width: 18,
                                              height: 18,
                                              child: CircularProgressIndicator(
                                                strokeWidth: 2,
                                                valueColor:
                                                    AlwaysStoppedAnimation<
                                                        Color>(Colors.white),
                                              ),
                                            )
                                          : const Text(
                                              'Sign In',
                                              style: TextStyle(
                                                color: Colors.white,
                                                fontWeight: FontWeight.w700,
                                                fontSize: 16,
                                              ),
                                            ),
                                    ),
                                  ),
                                ),
                              ),
                            ],
                          ),
                        ),
                      ),
                    ),
                  ),
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }
}

class WorkspacePage extends StatefulWidget {
  const WorkspacePage({
    super.key,
    required this.api,
    required this.session,
    required this.onLogout,
  });

  final ApiClient api;
  final Session session;
  final VoidCallback onLogout;

  @override
  State<WorkspacePage> createState() => _WorkspacePageState();
}

class _WorkspacePageState extends State<WorkspacePage> {
  static const Duration _presenceHeartbeatInterval = Duration(seconds: 25);
  static const MethodChannel _activityChannel =
      MethodChannel('internova_ai/activity');

  bool _loading = true;
  String? _error;
  int _activeTabIndex = 0;
  List<dynamic> _trainees = [];
  Map<String, dynamic>? _workspace;
  Map<String, dynamic>? _reportsOverview;
  int? _selectedTraineeId;
  int? _conversationId;
  Map<String, dynamic>? _conversationMeta;
  int? _selectedTaskId;
  int? _selectedTraineeReviewCommentId;
  int? _selectedWeeklyReportId;
  int? _activeMeetingId;
  List<dynamic> _messages = [];
  Map<String, dynamic>? _taskDetails;
  List<LocalUploadFile> _pendingChatFiles = [];
  List<LocalUploadFile> _pendingResourceFiles = [];
  List<LocalUploadFile> _pendingTaskFiles = [];
  List<LocalUploadFile> _pendingSubmissionFiles = [];
  final _message = TextEditingController();
  final _taskTitle = TextEditingController();
  final _taskDescription = TextEditingController();
  final _taskDueAt = TextEditingController();
  final _taskReference = TextEditingController();
  final _submissionNote = TextEditingController();
  final _submissionLink = TextEditingController();
  final _reviewFeedback = TextEditingController();
  final _attendanceDate = TextEditingController(
      text: DateTime.now().toIso8601String().slice(0, 10));
  final _attendanceNotes = TextEditingController();
  final _todayAttendanceHours = TextEditingController();
  final _weeklyReportSummary = TextEditingController();
  final _meetingAt = TextEditingController();
  final _meetingNotes = TextEditingController();
  final _resourceTitle = TextEditingController();
  final _resourceDescription = TextEditingController();
  final _resourceLink = TextEditingController();
  final _announcementTitle = TextEditingController();
  final _announcementBody = TextEditingController();
  final _reviewFilePath = TextEditingController(text: 'lib/main.dart');
  final _reviewLineNumber = TextEditingController(text: '1');
  final _reviewBlockEndLine = TextEditingController(text: '1');
  final _reviewComment = TextEditingController();
  final _aiPrompt = TextEditingController();
  final _noteTitle = TextEditingController();
  final _noteBody = TextEditingController();
  final _gitRepository = TextEditingController();
  final Map<int, TextEditingController> _finalReportAnswerControllers = {};
  final Map<int, String> _messageReactions = {};
  final Set<String> _chatDownloadingUrls = <String>{};
  String _taskKind = 'programming';
  String _taskPriority = 'medium';
  String _resourceType = 'document';
  String _reviewScope = 'line';
  String _reviewType = 'note';
  double _estimatedMinutes = 60;
  double _reviewCleanliness = 3;
  double _reviewPerformance = 3;
  double _reviewArchitecture = 3;
  bool _attended = true;
  Timer? _presenceTimer;
  Timer? _chatRefreshTimer;
  io.Socket? _chatSocket;
  DateTime _lastLocalActivityAt = DateTime.now();
  late List<ScheduleDraft> _scheduleDrafts;
  final List<WorkspaceReviewComment> _reviewComments = [];
  final List<WorkspaceAiMessage> _aiMessages = [];
  final List<WorkspaceSessionEvent> _sessionEvents = [];
  final List<WorkspaceNote> _workspaceNotes = [];
  final List<WorkspaceWhiteboardStroke> _whiteboardStrokes = [];
  WorkspaceWhiteboardStroke? _activeWhiteboardStroke;
  final ValueNotifier<int> _whiteboardRevision = ValueNotifier<int>(0);
  final GlobalKey _whiteboardRepaintKey = GlobalKey();
  Color _whiteboardStrokeColor = const Color(0xFF1E3A8A);
  double _whiteboardStrokeWidth = 3;
  bool _whiteboardShowGrid = true;
  bool _recordingSession = false;
  String _reviewDecision = 'pending';
  String _autoEvaluationStatus = 'Not evaluated yet';
  int _autoEvaluationScore = 0;
  String _selectedQuizAnswer = '';
  int _quizScore = 0;
  String _gitOutput = 'No Git action has run yet.';
  String _debuggerStatus = 'Debugger idle. Add a breakpoint plan first.';
  String _smartNotification = 'No smart alert yet.';
  String _workSection = 'tasks';
  String _reportsSection = 'weekly';
  bool _weeklyReportEditorOpen = false;
  bool _sortTasksByStartTime = false;
  String _mentorSection = 'assistant';
  String _codeSection = 'workspace';
  bool _assistantResponding = false;
  bool _savingTodayAttendance = false;
  bool _submittingWeeklyReport = false;
  bool _submittingFinalReport = false;
  Map<String, dynamic>? _assistantCodeContext;
  bool _recordingVoice = false;
  Duration _voiceRecordingDuration = Duration.zero;
  DateTime? _voiceRecordingStartedAt;
  Timer? _voiceRecordingTimer;
  Timer? _voicePlaybackTimer;
  Timer? _taskProgressTicker;
  String? _voiceRecordingPath;
  String? _voiceStatus;
  String? _playingVoiceUrl;
  String? _incomingCallId;
  int? _incomingCallConversationId;
  String? _incomingCallerName;
  String? _outgoingCallId;
  String? _activeCallId;
  int? _activeCallConversationId;
  final Set<String> _locallyAcceptedCallIds = <String>{};
  DateTime? _activeCallStartedAt;
  Duration _activeCallDuration = Duration.zero;
  Timer? _activeCallTimer;
  bool _callOverlayOpen = false;
  void Function(VoidCallback fn)? _updateCallOverlay;
  String? _incomingRingFilePath;
  String? _outgoingRingFilePath;
  String? _activeRingPath;
  RTCPeerConnection? _peerConnection;
  MediaStream? _localStream;
  MediaStream? _remoteStream;
  MediaStream? _screenStream;
  RTCRtpSender? _screenSender;
  bool _isScreenSharing = false;
  bool _isMicMuted = false;
  bool _isMeetingSession = false;
  MediaRecorder? _meetingRecorder;
  bool _isMeetingRecording = false;
  String? _meetingRecordingPath;
  bool _hasRemoteDescription = false;
  final List<RTCIceCandidate> _pendingIceCandidates = <RTCIceCandidate>[];
  final String _deviceId =
      'windows-${DateTime.now().microsecondsSinceEpoch}-${Random().nextInt(1 << 32)}';
  bool _workspaceRefreshInFlight = false;
  final FocusNode _todayAttendanceHoursFocus = FocusNode();

  bool get _isTrainer => widget.session.user.role == 'trainer';
  bool get _hasTrainerSelection => !_isTrainer || _selectedTraineeId != null;
  int? get _activeTraineeId =>
      _isTrainer ? _selectedTraineeId : widget.session.user.id;
  String? get _assistantConversationStorageKey {
    final traineeId = _activeTraineeId;
    if (traineeId == null) return null;
    return 'mentor_assistant_conversation_${widget.session.user.id}_${widget.session.user.role}_$traineeId';
  }

  String get _selectedTraineeName => _cleanDisplayName(
      '${_workspace?['trainee']?['full_name'] ?? 'Selected trainee'}');
  bool get _isDark => Theme.of(context).brightness == Brightness.dark;

  Color get _accentColor => _isDark
      ? (_isTrainer ? const Color(0xFF8B5CF6) : const Color(0xFF3B82F6))
      : (_isTrainer ? const Color(0xFF6264A7) : const Color(0xFF4F6BED));

  Color get _accentColorDark => _isDark
      ? (_isTrainer ? const Color(0xFF7C3AED) : const Color(0xFF2563EB))
      : (_isTrainer ? const Color(0xFF4C4F8F) : const Color(0xFF2747C7));

  Color get _accentSurface => _isDark
      ? (_isTrainer ? const Color(0xFF2E1065) : const Color(0xFF172554))
      : (_isTrainer ? const Color(0xFFF1EEFF) : const Color(0xFFEFF3FF));

  Color get _softSurface => _isDark
      ? const Color(0xFF1E293B)
      : (_isTrainer ? const Color(0xFFF8F6FF) : const Color(0xFFF7F9FF));

  Color get _borderColor => _isDark
      ? const Color(0xFF334155)
      : (_isTrainer ? const Color(0xFFD9D2F3) : const Color(0xFFD7E3FF));

  void _notifyWhiteboardRepaint() {
    _whiteboardRevision.value++;
  }

  void _showSnack(String message) {
    if (!mounted) return;
    ScaffoldMessenger.of(context).showSnackBar(
      SnackBar(content: Text(message)),
    );
  }

  void _switchToTab(int index) {
    if (mounted) {
      setState(() {
        _activeTabIndex = index;
      });
    } else {
      _activeTabIndex = index;
    }
    unawaited(_refreshWorkspaceForVisiblePage());
  }

  Future<void> _refreshWorkspaceForVisiblePage() async {
    if (_workspaceRefreshInFlight) return;
    _workspaceRefreshInFlight = true;
    try {
      await _load(_selectedTraineeId, false);
    } finally {
      _workspaceRefreshInFlight = false;
    }
  }

  @override
  void initState() {
    super.initState();
    _scheduleDrafts = ScheduleDraft.defaults();
    HardwareKeyboard.instance.addHandler(_handleHardwareKeyEvent);
    _screenShareOverlayChannel
        .setMethodCallHandler(_handleScreenShareOverlayCall);
    _connectChatSocket();
    _load();
    _startPresenceHeartbeat();
    _taskProgressTicker = Timer.periodic(const Duration(seconds: 1), (_) {
      if (!mounted || _workSection != 'tasks') return;
      setState(() {});
    });
  }

  Future<void> _handleScreenShareOverlayCall(MethodCall call) async {
    if (!mounted) return;
    switch (call.method) {
      case 'stopShare':
        await _stopScreenShare();
        return;
      case 'endCall':
        await _endCurrentCall();
        return;
      case 'toggleMic':
        _setMicMuted(!_isMicMuted);
        return;
      case 'toggleRecording':
        await _toggleMeetingRecording();
        return;
      case 'openChat':
        await _openChatFromCallControls();
        return;
      case 'openCode':
        _openCodeFromCallControls();
        return;
      case 'openWhiteboard':
        _openWhiteboardFromCallControls();
        return;
    }
  }

  void _startPresenceHeartbeat() {
    _sendPresencePing();
    _presenceTimer = Timer.periodic(_presenceHeartbeatInterval, (_) async {
      await _sendPresencePing();
      await _refreshSelectedTraineePresence();
    });
    _chatRefreshTimer = Timer.periodic(const Duration(seconds: 3), (_) async {
      await _refreshConversationMessages();
    });
  }

  String get _socketServerUrl {
    final apiUri = Uri.parse(apiBaseUrl);
    return apiUri.replace(path: '', query: '', fragment: '').toString();
  }

  void _connectChatSocket() {
    final token = widget.session.token;
    if (token.isEmpty) return;

    _chatSocket?.dispose();
    _chatSocket = io.io(
      _socketServerUrl,
      io.OptionBuilder()
          .setTransports(['websocket', 'polling'])
          .disableAutoConnect()
          .setAuth({'token': token, 'deviceId': _deviceId})
          .build(),
    );

    _chatSocket!
      ..onConnect((_) {
        final conversationId = _conversationId;
        if (conversationId != null) {
          _chatSocket?.emit('conversation:join', conversationId);
        }
      })
      ..onConnectError((error) {
        if (!mounted) return;
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('Socket connect error: $error')),
        );
      })
      ..onError((error) {
        if (!mounted) return;
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('Socket error: $error')),
        );
      })
      ..on('user:presence', (payload) {
        final body = payload is Map
            ? Map<String, dynamic>.from(payload)
            : <String, dynamic>{};
        final otherUserId = _intFromApi(_conversationMeta?['other_user_id']);
        final changedUserId = _intFromApi(body['userId']);
        if (otherUserId != null &&
            changedUserId != null &&
            otherUserId == changedUserId) {
          _refreshConversationMessages();
        }
      })
      ..on('message:new', (_) => _refreshConversationMessages())
      ..on('message:deleted', (_) => _refreshConversationMessages())
      ..on('message:reaction', (_) => _refreshConversationMessages())
      ..on('call:incoming', _onIncomingCallEvent)
      ..on('call:outgoing', _onOutgoingCallEvent)
      ..on('call:accepted', _onAcceptedCallEvent)
      ..on('call:ended', _onEndedCallEvent)
      ..on('call:offer', _onCallOfferEvent)
      ..on('call:answer', _onCallAnswerEvent)
      ..on('call:ice-candidate', _onCallIceCandidateEvent)
      ..connect();
  }

  void _onIncomingCallEvent(dynamic payload) {
    final body = payload is Map
        ? Map<String, dynamic>.from(payload)
        : <String, dynamic>{};
    final callId = '${body['callId'] ?? ''}'.trim();
    final conversationId = _intFromApi(body['conversationId']);
    final isMeeting = body['isMeeting'] == true;
    final meetingId = _intFromApi(body['meetingId']);
    if (!mounted || callId.isEmpty || conversationId == null) return;
    final fromUserId = _intFromApi(body['fromUserId']);
    if (fromUserId != null && fromUserId == widget.session.user.id) {
      return;
    }
    setState(() {
      _incomingCallId = callId;
      _incomingCallConversationId = conversationId;
      _incomingCallerName =
          '${body['fromUserName'] ?? body['fromUserId'] ?? 'Unknown'}';
      _isMeetingSession = isMeeting;
      if (meetingId != null) {
        _activeMeetingId = meetingId;
      }
    });
    unawaited(_playIncomingCallSound());
    _notifyCallOverlay();
    _openCallOverlay();
  }

  void _onOutgoingCallEvent(dynamic payload) {
    final body = payload is Map
        ? Map<String, dynamic>.from(payload)
        : <String, dynamic>{};
    final callId = '${body['callId'] ?? ''}'.trim();
    final isMeeting = body['isMeeting'] == true;
    final meetingId = _intFromApi(body['meetingId']);
    if (!mounted || callId.isEmpty) return;
    setState(() {
      _outgoingCallId = callId;
      _isMeetingSession = isMeeting;
      if (meetingId != null) {
        _activeMeetingId = meetingId;
      }
    });
    unawaited(_playOutgoingCallSound());
    _notifyCallOverlay();
    _openCallOverlay();
  }

  void _onAcceptedCallEvent(dynamic payload) {
    final body = payload is Map
        ? Map<String, dynamic>.from(payload)
        : <String, dynamic>{};
    final callId = '${body['callId'] ?? ''}'.trim();
    final answeredByUserId = _intFromApi(body['answeredByUserId']);
    final answeredByDeviceId = '${body['answeredByDeviceId'] ?? ''}';
    final conversationId = _intFromApi(body['conversationId']);
    final isMeeting = body['isMeeting'] == true;
    final meetingId = _intFromApi(body['meetingId']);
    if (!mounted || callId.isEmpty) return;
    final outgoingWasPending = _outgoingCallId != null;
    setState(() {
      final sameConversation =
          conversationId != null && conversationId == _conversationId;
      final hasOutgoingPending = _outgoingCallId != null;
      final acceptedHereFromLocalAction =
          _locallyAcceptedCallIds.remove(callId);
      final acceptedHereByDeviceId =
          answeredByUserId == widget.session.user.id &&
              answeredByDeviceId == _deviceId;
      final acceptedHereFromIncomingSameUser = _incomingCallId != null &&
          answeredByUserId == widget.session.user.id &&
          sameConversation;
      final acceptedHere = acceptedHereFromLocalAction ||
          acceptedHereByDeviceId ||
          acceptedHereFromIncomingSameUser;
      final acceptedOnOtherDeviceSameUser =
          answeredByUserId == widget.session.user.id &&
              answeredByDeviceId.isNotEmpty &&
              answeredByDeviceId != _deviceId &&
              !acceptedHere;
      if (acceptedHere && conversationId != null) {
        _activeCallId = callId;
        _activeCallConversationId = conversationId;
        _isMeetingSession = isMeeting;
        if (meetingId != null) {
          _activeMeetingId = meetingId;
        }
        _startActiveCallTimer();
      }
      if (!acceptedOnOtherDeviceSameUser &&
          !acceptedHere &&
          (conversationId != null || hasOutgoingPending) &&
          (sameConversation || hasOutgoingPending)) {
        _activeCallId = callId;
        _activeCallConversationId = conversationId ?? _conversationId;
        _isMeetingSession = isMeeting;
        if (meetingId != null) {
          _activeMeetingId = meetingId;
        }
        _startActiveCallTimer();
      }
      if (_incomingCallId == callId ||
          (sameConversation && _incomingCallId != null)) {
        _incomingCallId = null;
        _incomingCallConversationId = null;
        _incomingCallerName = null;
      }
      if (_outgoingCallId == callId ||
          (sameConversation && _outgoingCallId != null)) {
        _outgoingCallId = null;
      }
      if (acceptedOnOtherDeviceSameUser && _activeCallId == callId) {
        _activeCallId = null;
        _activeCallConversationId = null;
        _stopActiveCallTimer(reset: true);
      }
    });
    _stopCallSound();
    _notifyCallOverlay();
    if (answeredByUserId != widget.session.user.id ||
        answeredByDeviceId != _deviceId) {
      _closeCallOverlayIfIdle();
    }
    if (_activeCallId != null && _activeCallConversationId != null) {
      final shouldCreateOffer = outgoingWasPending;
      if (shouldCreateOffer) {
        unawaited(
            _startWebRtcAsCaller(_activeCallId!, _activeCallConversationId!));
      } else {
        unawaited(
            _ensurePeerConnection(_activeCallId!, _activeCallConversationId!));
      }
    }
  }

  Future<void> _startWebRtcAsCaller(String callId, int conversationId) async {
    try {
      final pc = await _ensurePeerConnection(callId, conversationId);
      if (pc == null) return;
      final offer = await pc.createOffer({'offerToReceiveAudio': 1});
      await pc.setLocalDescription(offer);
      debugPrint('WebRTC windows: emit offer callId=' + callId);
      _chatSocket?.emit('call:offer', {
        'conversationId': conversationId,
        'callId': callId,
        'type': offer.type,
        'sdp': offer.sdp,
      });
    } catch (e) {
      debugPrint('WebRTC windows error: ' + e.toString());
    }
  }

  Future<RTCPeerConnection?> _ensurePeerConnection(
      String callId, int conversationId) async {
    if (_peerConnection != null) return _peerConnection;
    _hasRemoteDescription = false;
    _pendingIceCandidates.clear();
    debugPrint('WebRTC windows: createPeerConnection start callId=' +
        callId +
        ' conv=' +
        conversationId.toString());
    final pc = await createPeerConnection({
      'iceServers': [
        {'urls': 'stun:stun.l.google.com:19302'}
      ]
    });

    debugPrint('WebRTC windows: getUserMedia start');
    final local = await navigator.mediaDevices.getUserMedia({
      'audio': true,
      'video': false,
    });
    _localStream = local;
    debugPrint('WebRTC windows: getUserMedia ok tracks=' +
        local.getAudioTracks().length.toString());
    for (final track in local.getTracks()) {
      await pc.addTrack(track, local);
    }

    pc.onIceCandidate = (candidate) {
      if (candidate.candidate == null || candidate.candidate!.isEmpty) return;
      _chatSocket?.emit('call:ice-candidate', {
        'conversationId': conversationId,
        'callId': callId,
        'candidate': candidate.candidate,
        'sdpMid': candidate.sdpMid,
        'sdpMLineIndex': candidate.sdpMLineIndex,
      });
    };

    pc.onTrack = (event) {
      if (event.streams.isNotEmpty) {
        _remoteStream = event.streams.first;
      }
    };

    _peerConnection = pc;
    return pc;
  }

  Future<void> _onCallOfferEvent(dynamic payload) async {
    final body = payload is Map
        ? Map<String, dynamic>.from(payload)
        : <String, dynamic>{};
    final callId = '${body['callId'] ?? ''}'.trim();
    final conversationId = _intFromApi(body['conversationId']);
    final type = '${body['type'] ?? 'offer'}';
    final sdp = '${body['sdp'] ?? ''}';
    if (!mounted || callId.isEmpty || conversationId == null || sdp.isEmpty)
      return;
    final activeMatchesConversation =
        _activeCallConversationId == conversationId;
    if (_activeCallId != callId &&
        _incomingCallId != callId &&
        _outgoingCallId != callId &&
        !activeMatchesConversation) return;

    final pc = await _ensurePeerConnection(callId, conversationId);
    if (pc == null) return;
    try {
      await pc.setRemoteDescription(RTCSessionDescription(sdp, type));
      _hasRemoteDescription = true;
      await _flushPendingIceCandidates();
    } catch (e) {
      debugPrint('WebRTC windows error: ' + e.toString());
    }
    final answer = await pc.createAnswer({'offerToReceiveAudio': 1});
    await pc.setLocalDescription(answer);
    debugPrint('WebRTC windows: emit answer callId=' + callId);
    _chatSocket?.emit('call:answer', {
      'conversationId': conversationId,
      'callId': callId,
      'type': answer.type,
      'sdp': answer.sdp,
    });
  }

  Future<void> _onCallAnswerEvent(dynamic payload) async {
    final body = payload is Map
        ? Map<String, dynamic>.from(payload)
        : <String, dynamic>{};
    final callId = '${body['callId'] ?? ''}'.trim();
    final type = '${body['type'] ?? 'answer'}';
    final sdp = '${body['sdp'] ?? ''}';
    if (!mounted || callId.isEmpty || sdp.isEmpty) return;
    final answerConversationId = _intFromApi(body['conversationId']);
    final activeMatchesConversation = _activeCallConversationId != null &&
        answerConversationId != null &&
        _activeCallConversationId == answerConversationId;
    if (_activeCallId != callId &&
        _outgoingCallId != callId &&
        !activeMatchesConversation) return;
    final pc = _peerConnection;
    if (pc == null) return;
    try {
      await pc.setRemoteDescription(RTCSessionDescription(sdp, type));
      _hasRemoteDescription = true;
      await _flushPendingIceCandidates();
    } catch (e) {
      debugPrint('WebRTC windows error: ' + e.toString());
    }
  }

  Future<void> _onCallIceCandidateEvent(dynamic payload) async {
    final body = payload is Map
        ? Map<String, dynamic>.from(payload)
        : <String, dynamic>{};
    final callId = '${body['callId'] ?? ''}'.trim();
    final candidate = '${body['candidate'] ?? ''}';
    if (!mounted || callId.isEmpty || candidate.isEmpty) return;
    final iceConversationId = _intFromApi(body['conversationId']);
    final activeMatchesConversation = _activeCallConversationId != null &&
        iceConversationId != null &&
        _activeCallConversationId == iceConversationId;
    if (_activeCallId != callId &&
        _incomingCallId != callId &&
        _outgoingCallId != callId &&
        !activeMatchesConversation) return;
    final pc = _peerConnection;
    if (pc == null) return;
    final sdpMid = body['sdpMid']?.toString();
    final sdpMLineIndex = _intFromApi(body['sdpMLineIndex']);
    final ice = RTCIceCandidate(candidate, sdpMid, sdpMLineIndex);
    if (!_hasRemoteDescription) {
      _pendingIceCandidates.add(ice);
      return;
    }
    try {
      await pc.addCandidate(ice);
    } catch (e) {
      debugPrint('WebRTC windows error: ' + e.toString());
    }
  }

  void _onEndedCallEvent(dynamic payload) {
    final body = payload is Map
        ? Map<String, dynamic>.from(payload)
        : <String, dynamic>{};
    final callId = '${body['callId'] ?? ''}'.trim();
    if (!mounted || callId.isEmpty) return;
    _locallyAcceptedCallIds.remove(callId);
    setState(() {
      if (_incomingCallId == callId) {
        _incomingCallId = null;
        _incomingCallConversationId = null;
        _incomingCallerName = null;
      }
      if (_outgoingCallId == callId) {
        _outgoingCallId = null;
      }
      if (_activeCallId == callId) {
        _activeCallId = null;
        _activeCallConversationId = null;
        _activeMeetingId = null;
        _stopActiveCallTimer(reset: true);
      }
      if (_incomingCallId == null &&
          _outgoingCallId == null &&
          _activeCallId == null) {
        _isMeetingSession = false;
        _activeMeetingId = null;
      }
    });
    _closeCallOverlayIfIdle();
    _notifyCallOverlay();
    unawaited(_stopScreenShare());
    unawaited(_disposeWebRtc());
  }

  void _startRing({bool asMeeting = false}) {
    final conversationId = _conversationId;
    if (conversationId == null) return;
    final peerUserId = _callPeerUserId;
    if (peerUserId == null || peerUserId == widget.session.user.id) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(
          content:
              Text('Cannot call yourself. Select the correct trainee first.'),
        ),
      );
      return;
    }
    final callId =
        '${widget.session.user.id}-${DateTime.now().millisecondsSinceEpoch}';
    _chatSocket?.emit('call:ring', {
      'conversationId': conversationId,
      'callId': callId,
      'isMeeting': asMeeting,
      'meetingId': _activeMeetingId,
    });
    setState(() {
      _outgoingCallId = callId;
      _isMeetingSession = asMeeting;
    });
    unawaited(_playOutgoingCallSound());
    _notifyCallOverlay();
    _openCallOverlay();
  }

  void _acceptIncomingCall() {
    final callId = _incomingCallId;
    final conversationId = _incomingCallConversationId;
    if (callId == null || conversationId == null) return;
    _chatSocket?.emit('call:accept', {
      'conversationId': conversationId,
      'callId': callId,
      'isMeeting': _isMeetingSession,
      'meetingId': _activeMeetingId,
    });
    _locallyAcceptedCallIds.add(callId);
    setState(() {
      _activeCallId = callId;
      _activeCallConversationId = conversationId;
      _startActiveCallTimer();
    });
    unawaited(_stopCallSound());
    _notifyCallOverlay();
  }

  void _declineIncomingCall() {
    final callId = _incomingCallId;
    final conversationId = _incomingCallConversationId;
    if (callId == null || conversationId == null) return;
    _chatSocket?.emit('call:end', {
      'conversationId': conversationId,
      'callId': callId,
    });
    setState(() {
      if (_incomingCallId == callId) {
        _incomingCallId = null;
        _incomingCallConversationId = null;
        _incomingCallerName = null;
      }
    });
    unawaited(_stopCallSound());
    _notifyCallOverlay();
    unawaited(_disposeWebRtc());
  }

  void _startActiveCallTimer() {
    _activeCallStartedAt = DateTime.now();
    _activeCallDuration = Duration.zero;
    _activeCallTimer?.cancel();
    _activeCallTimer = Timer.periodic(const Duration(seconds: 1), (_) {
      if (!mounted || _activeCallStartedAt == null || _activeCallId == null)
        return;
      setState(() {
        _activeCallDuration = DateTime.now().difference(_activeCallStartedAt!);
      });
      _notifyCallOverlay();
    });
  }

  void _stopActiveCallTimer({required bool reset}) {
    _activeCallTimer?.cancel();
    _activeCallTimer = null;
    if (reset) {
      _activeCallStartedAt = null;
      _activeCallDuration = Duration.zero;
    }
  }

  String _fmtCallDuration(Duration value) {
    final total = value.inSeconds;
    final mm = (total ~/ 60).toString().padLeft(2, '0');
    final ss = (total % 60).toString().padLeft(2, '0');
    return '$mm:$ss';
  }

  bool get _hasActiveCallUi =>
      _incomingCallId != null ||
      _outgoingCallId != null ||
      _activeCallId != null;

  String get _callDisplayName {
    if ((_incomingCallerName ?? '').trim().isNotEmpty) {
      return _cleanDisplayName(_incomingCallerName!);
    }
    return _isTrainer ? _selectedTraineeName : 'Trainer';
  }

  int? get _callPeerUserId {
    if (_isTrainer) {
      return _intFromApi(_workspace?['trainee']?['id']);
    }
    return _intFromApi(_workspace?['assignment']?['trainer_id']);
  }

  bool get _canStopScreenShare =>
      _isScreenSharing || _screenStream != null || _screenSender != null;

  bool get _canStartScreenShare =>
      _isMeetingSession &&
      _activeCallId != null &&
      _activeCallConversationId != null &&
      !_canStopScreenShare;

  bool get _hasConversationCallStatus {
    if (!Platform.isWindows) {
      return false;
    }
    return _incomingCallId != null ||
        _activeCallId != null ||
        _outgoingCallId != null;
  }

  String get _conversationCallStatusLabel {
    final conversationId = _conversationId;
    if (_incomingCallId != null) {
      if (conversationId != null &&
          _incomingCallConversationId == conversationId) {
        return 'Incoming call in this chat';
      }
      return 'Incoming call';
    }
    if (_activeCallId != null) {
      if (conversationId != null &&
          _activeCallConversationId == conversationId) {
        return 'Currently in call';
      }
      return 'Call is active now';
    }
    if (_outgoingCallId != null) {
      return 'Calling now';
    }
    return 'Call active';
  }

  DateTime? _meetingDateTime(dynamic item) {
    final raw =
        '${item['scheduled_at'] ?? item['meeting_time'] ?? item['start_at'] ?? item['date'] ?? ''}'
            .trim();
    if (raw.isEmpty) return null;
    return DateTime.tryParse(raw);
  }

  String _formatMeetingDateTime(dynamic item) {
    final scheduledAt = _meetingDateTime(item);
    if (scheduledAt == null) {
      return '${item['scheduled_at'] ?? '-'}';
    }
    final local = scheduledAt.toLocal();
    final localizations = MaterialLocalizations.of(context);
    final date = localizations.formatMediumDate(local);
    final time = localizations.formatTimeOfDay(
      TimeOfDay.fromDateTime(local),
      alwaysUse24HourFormat: true,
    );
    return '$date • $time';
  }

  String _meetingStatusLabel(dynamic item) {
    final explicit = '${item['status'] ?? item['recording_status'] ?? ''}'
        .trim()
        .toLowerCase();
    if (explicit == 'cancelled' || explicit == 'canceled') {
      return 'Cancelled';
    }
    if (explicit == 'in_progress' ||
        explicit == 'ongoing' ||
        explicit == 'started' ||
        explicit == 'live') {
      return 'In Progress';
    }
    if (explicit == 'done' ||
        explicit == 'completed' ||
        explicit == 'recorded') {
      return 'Done';
    }
    final scheduledAt = _meetingDateTime(item);
    if (scheduledAt != null && scheduledAt.isBefore(DateTime.now())) {
      return 'Done';
    }
    return 'Pending';
  }

  Color _meetingStatusColor(String label) {
    switch (label) {
      case 'Done':
        return const Color(0xFF166534);
      case 'Cancelled':
        return const Color(0xFFB91C1C);
      default:
        return const Color(0xFF915C00);
    }
  }

  Color _meetingStatusBackground(String label) {
    switch (label) {
      case 'Done':
        return const Color(0xFFDFF4E4);
      case 'Cancelled':
        return const Color(0xFFFFE4E6);
      default:
        return const Color(0xFFFFF4D6);
    }
  }

  List<Map<String, dynamic>> _meetingRecordings(dynamic item) {
    final list = item is Map<String, dynamic>
        ? item['recordings'] as List<dynamic>? ?? const []
        : const <dynamic>[];
    return list.whereType<Map<String, dynamic>>().toList();
  }

  bool _meetingHasRecordings(dynamic item) =>
      _meetingRecordings(item).isNotEmpty;

  Future<void> _showMeetingRecordings(dynamic item) async {
    final recordings = _meetingRecordings(item);
    final meetingId = int.tryParse('${item['id'] ?? ''}');
    if (recordings.isEmpty) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(
            content: Text('No recordings found for this meeting yet.')),
      );
      return;
    }
    await showDialog<void>(
      context: context,
      builder: (dialogContext) => _MeetingRecordingViewerDialog(
        meetingId: meetingId,
        recordings: recordings
            .map((item) => Map<String, dynamic>.from(item as Map))
            .toList(),
        softSurface: _softSurface,
        borderColor: _borderColor,
        authToken: widget.session.token,
        refreshRecordings: meetingId == null
            ? null
            : () => _refreshMeetingRecordings(meetingId),
      ),
    );
  }

  Future<List<Map<String, dynamic>>> _refreshMeetingRecordings(
      int meetingId) async {
    await _load(_selectedTraineeId, false);
    final meetings = (_workspace?['meetings'] as List<dynamic>? ?? []);
    for (final meeting in meetings) {
      if (int.tryParse('${meeting['id'] ?? ''}') == meetingId) {
        return _meetingRecordings(meeting)
            .map((item) => Map<String, dynamic>.from(item))
            .toList();
      }
    }
    return const [];
  }

  Future<void> _joinMeetingInApp(dynamic item) async {
    final peerUserId = _callPeerUserId;
    if (peerUserId == null) {
      if (!mounted) return;
      final message = _isTrainer
          ? 'Choose a trainee first, then start the meeting.'
          : 'No trainer conversation is available for this meeting yet.';
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text(message)),
      );
      return;
    }

    try {
      if (mounted) {
        setState(() {
          _isMeetingSession = true;
          _activeMeetingId = _intFromApi(item['id']);
        });
      } else {
        _isMeetingSession = true;
        _activeMeetingId = _intFromApi(item['id']);
      }
      _switchToTab(1);
      await _openChatFor(peerUserId);
      if (!mounted) return;

      if (_incomingCallId != null ||
          _outgoingCallId != null ||
          _activeCallId != null) {
        _openCallOverlay();
        return;
      }

      if (_conversationId == null) {
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(
            content: Text('No conversation is available for this meeting.'),
          ),
        );
        return;
      }

      _startRing(asMeeting: true);
    } catch (e) {
      if (!mounted) return;
      final title = '${item['title'] ?? item['subject'] ?? 'meeting'}'.trim();
      final label = title.isEmpty ? 'meeting' : title;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text('Could not start $label in app: $e')),
      );
    }
  }

  Future<void> _cancelMeeting(dynamic item) async {
    final meetingId = int.tryParse('${item['id'] ?? ''}');
    if (meetingId == null) return;
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (dialogContext) => AlertDialog(
        title: const Text('Cancel meeting'),
        content: const Text('Cancel this meeting for trainer and trainee?'),
        actions: [
          TextButton(
            onPressed: () => Navigator.of(dialogContext).pop(false),
            child: const Text('Keep'),
          ),
          FilledButton(
            onPressed: () => Navigator.of(dialogContext).pop(true),
            child: const Text('Cancel Meeting'),
          ),
        ],
      ),
    );
    if (confirmed != true) return;
    try {
      await widget.api
          .deleteJson('/training/meetings/$meetingId', widget.session.token);
      await _load(_selectedTraineeId);
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Meeting cancelled.')),
      );
    } catch (e) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text('Could not cancel meeting: $e')),
      );
    }
  }

  Future<void> _endCurrentCall() async {
    if (_incomingCallId != null) {
      _declineIncomingCall();
      return;
    }

    if (_activeCallId != null && _activeCallConversationId != null) {
      final activeConversationId = _activeCallConversationId;
      final activeCallId = _activeCallId;
      _chatSocket?.emit('call:end', {
        'conversationId': activeConversationId,
        'callId': activeCallId,
      });
      if (mounted) {
        setState(() {
          _activeCallId = null;
          _activeCallConversationId = null;
          _isMeetingSession = false;
          _activeMeetingId = null;
          _stopActiveCallTimer(reset: true);
        });
      } else {
        _activeCallId = null;
        _activeCallConversationId = null;
        _isMeetingSession = false;
        _activeMeetingId = null;
        _stopActiveCallTimer(reset: true);
      }
      _notifyCallOverlay();
      _closeCallOverlayIfIdle();
      await _disposeWebRtc();
      return;
    }

    if (_outgoingCallId != null && _conversationId != null) {
      _chatSocket?.emit('call:end', {
        'conversationId': _conversationId,
        'callId': _outgoingCallId,
      });
      if (mounted) {
        setState(() {
          _outgoingCallId = null;
          _isMeetingSession = false;
          _activeMeetingId = null;
        });
      } else {
        _outgoingCallId = null;
        _isMeetingSession = false;
        _activeMeetingId = null;
      }
      unawaited(_stopCallSound());
      _notifyCallOverlay();
      _closeCallOverlayIfIdle();
    }
  }

  Future<void> _openChatFromCallControls() async {
    if (_callOverlayOpen && mounted) {
      Navigator.of(context, rootNavigator: true).maybePop();
    }
    final peerUserId = _callPeerUserId;
    if (peerUserId != null) {
      await _openChatFor(peerUserId);
    }
    if (!mounted) return;
    _switchToTab(1);
  }

  void _openCodeFromCallControls() {
    if (_callOverlayOpen && mounted) {
      Navigator.of(context, rootNavigator: true).maybePop();
    }
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (!mounted) return;
      _switchToTab(4);
    });
  }

  void _openWhiteboardFromCallControls() {
    if (_callOverlayOpen && mounted) {
      Navigator.of(context, rootNavigator: true).maybePop();
    }
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (!mounted) return;
      setState(() {
        _mentorSection = 'whiteboard';
      });
      _switchToTab(4);
    });
  }

  void _openCallOverlay() {
    if (!mounted || _callOverlayOpen || !_hasActiveCallUi) return;
    _callOverlayOpen = true;
    unawaited(showGeneralDialog<void>(
      context: context,
      barrierDismissible: false,
      barrierLabel: 'Incoming call',
      barrierColor: Colors.black.withOpacity(0.58),
      pageBuilder: (context, _, __) {
        return StatefulBuilder(
          builder: (context, setOverlayState) {
            _updateCallOverlay = setOverlayState;
            return Scaffold(
              backgroundColor: const Color(0xFF0B1020),
              body: SafeArea(
                child: Center(
                  child: Container(
                    constraints: const BoxConstraints(maxWidth: 420),
                    margin: const EdgeInsets.all(24),
                    padding: const EdgeInsets.all(24),
                    decoration: BoxDecoration(
                      borderRadius: BorderRadius.circular(28),
                      gradient: const LinearGradient(
                        begin: Alignment.topLeft,
                        end: Alignment.bottomRight,
                        colors: [Color(0xFF1E293B), Color(0xFF0F172A)],
                      ),
                      border: Border.all(color: const Color(0xFF334155)),
                    ),
                    child: Column(
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        Text(
                          _incomingCallId != null
                              ? (_isMeetingSession
                                  ? 'Incoming meeting'
                                  : 'Incoming call')
                              : _activeCallId != null
                                  ? (_isMeetingSession
                                      ? 'In meeting - ${_fmtCallDuration(_activeCallDuration)}'
                                      : 'In call - ${_fmtCallDuration(_activeCallDuration)}')
                                  : (_isMeetingSession
                                      ? 'Calling meeting...'
                                      : 'Calling...'),
                          style: const TextStyle(color: Colors.white70),
                        ),
                        const SizedBox(height: 12),
                        Text(
                          _callDisplayName,
                          style: const TextStyle(
                            fontSize: 26,
                            fontWeight: FontWeight.w700,
                            color: Colors.white,
                          ),
                        ),
                        const SizedBox(height: 18),
                        CircleAvatar(
                          radius: 56,
                          backgroundColor: const Color(0xFF7C83FD),
                          child: Text(
                            _callDisplayName.isEmpty
                                ? '?'
                                : _callDisplayName[0].toUpperCase(),
                            style: const TextStyle(
                              color: Colors.white,
                              fontSize: 40,
                              fontWeight: FontWeight.w700,
                            ),
                          ),
                        ),
                        const SizedBox(height: 26),
                        Wrap(
                          alignment: WrapAlignment.center,
                          spacing: 18,
                          runSpacing: 18,
                          children: [
                            if (_incomingCallId != null)
                              _callActionButton(
                                icon: Icons.call_rounded,
                                color: const Color(0xFF6366F1),
                                onTap: () {
                                  _acceptIncomingCall();
                                  setOverlayState(() {});
                                },
                              ),
                            _callActionButton(
                              icon: Icons.call_end_rounded,
                              color: const Color(0xFFE11D48),
                              onTap: () {
                                unawaited(_endCurrentCall());
                              },
                            ),
                            if (_activeCallId != null &&
                                _activeCallConversationId != null)
                              _callActionButton(
                                icon: _isMicMuted
                                    ? Icons.mic_off_rounded
                                    : Icons.mic_rounded,
                                color: _isMicMuted
                                    ? const Color(0xFFF59E0B)
                                    : const Color(0xFF22C55E),
                                onTap: () {
                                  _setMicMuted(!_isMicMuted);
                                  setOverlayState(() {});
                                },
                              ),
                            if (_activeCallId != null &&
                                _activeCallConversationId != null)
                              if (_canStartScreenShare)
                                _callActionButton(
                                  icon: Icons.screen_share_rounded,
                                  color: const Color(0xFF0EA5E9),
                                  onTap: () {
                                    unawaited(_startScreenShare());
                                    setOverlayState(() {});
                                  },
                                ),
                            if (_activeCallId != null &&
                                _activeCallConversationId != null)
                              if (_canStopScreenShare)
                                _callActionButton(
                                  icon: Icons.stop_screen_share_rounded,
                                  color: const Color(0xFFDC2626),
                                  onTap: () {
                                    unawaited(_stopScreenShare());
                                    setOverlayState(() {});
                                  },
                                ),
                            if (_activeCallId != null &&
                                _activeCallConversationId != null)
                              _callActionButton(
                                icon: Icons.draw_outlined,
                                color: const Color(0xFF6366F1),
                                onTap: () {
                                  _openWhiteboardFromCallControls();
                                },
                              ),
                          ],
                        ),
                        if (_activeCallId != null &&
                            _activeCallConversationId != null) ...[
                          const SizedBox(height: 14),
                          Wrap(
                            alignment: WrapAlignment.center,
                            spacing: 10,
                            children: [
                              OutlinedButton.icon(
                                onPressed: () {
                                  unawaited(_openChatFromCallControls());
                                },
                                icon: const Icon(
                                    Icons.chat_bubble_outline_rounded),
                                label: const Text('Chat'),
                              ),
                              OutlinedButton.icon(
                                onPressed: () {
                                  _openCodeFromCallControls();
                                },
                                icon: const Icon(Icons.code_rounded),
                                label: const Text('Code'),
                              ),
                            ],
                          ),
                        ],
                      ],
                    ),
                  ),
                ),
              ),
            );
          },
        );
      },
    ).whenComplete(() {
      _callOverlayOpen = false;
      _updateCallOverlay = null;
    }));
  }

  void _closeCallOverlayIfIdle() {
    if (!_callOverlayOpen || _hasActiveCallUi || !mounted) return;
    Navigator.of(context, rootNavigator: true).maybePop();
  }

  void _notifyCallOverlay() {
    if (!_callOverlayOpen) return;
    final updater = _updateCallOverlay;
    if (updater == null) return;
    try {
      updater(() {});
    } catch (_) {
      _updateCallOverlay = null;
    }
  }

  Future<void> _playIncomingCallSound() async {
    await _playCallSound('assets/sounds/incoming_ring.wav');
  }

  Future<void> _playOutgoingCallSound() async {
    await _playCallSound('assets/sounds/outgoing_ring.wav');
  }

  Future<void> _playCallSound(String assetPath) async {
    try {
      final path = await _ensureRingFile(assetPath);
      if (path == null || path == _activeRingPath) return;
      _activeRingPath = path;
      await _desktopAudioChannel.invokeMethod<bool>('playFile', {'path': path});
    } catch (e) {
      debugPrint('WebRTC windows error: ' + e.toString());
    }
  }

  Future<void> _stopCallSound() async {
    _activeRingPath = null;
    try {
      await _desktopAudioChannel.invokeMethod<bool>('stopPlayback');
    } catch (e) {
      debugPrint('WebRTC windows error: ' + e.toString());
    }
  }

  Future<void> _disposeWebRtc() async {
    await _stopMeetingRecording(notify: false);
    await _stopScreenShare();
    try {
      await _peerConnection?.close();
    } catch (e) {
      debugPrint('WebRTC windows error: ' + e.toString());
    }
    _peerConnection = null;
    _hasRemoteDescription = false;
    _pendingIceCandidates.clear();
    try {
      await _localStream?.dispose();
    } catch (e) {
      debugPrint('WebRTC windows error: ' + e.toString());
    }
    try {
      await _remoteStream?.dispose();
    } catch (e) {
      debugPrint('WebRTC windows error: ' + e.toString());
    }
    _localStream = null;
    _remoteStream = null;
    _isMicMuted = false;
  }

  Future<void> _toggleMeetingRecording() async {
    if (_isMeetingRecording) {
      await _stopMeetingRecording();
    } else {
      await _startMeetingRecording();
    }
  }

  Future<void> _syncScreenShareToolbarState() async {
    if (!Platform.isWindows) return;
    try {
      await _screenShareOverlayChannel.invokeMethod<bool>('setToolbarState', {
        'micMuted': _isMicMuted,
        'recording': _isMeetingRecording,
      });
    } catch (_) {}
  }

  Future<void> _startMeetingRecording() async {
    if (_isMeetingRecording || _activeCallId == null) return;
    try {
      final path = await _nextMeetingRecordingPath();
      if (Platform.isWindows) {
        await _desktopAudioChannel.invokeMethod<bool>(
          'startMeetingRecording',
          {'path': path},
        );
      } else {
        final recorder = MediaRecorder();
        final videoTrack = _screenStream?.getVideoTracks().isNotEmpty == true
            ? _screenStream!.getVideoTracks().first
            : null;
        await recorder.start(
          path,
          videoTrack: videoTrack,
          audioChannel: RecorderAudioChannel.OUTPUT,
        );
        _meetingRecorder = recorder;
      }
      if (!mounted) return;
      setState(() {
        _meetingRecordingPath = path;
        _isMeetingRecording = true;
      });
      await _syncScreenShareToolbarState();
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text('Screen and microphone recording started.')),
      );
    } catch (e) {
      _meetingRecorder = null;
      _isMeetingRecording = false;
      _meetingRecordingPath = null;
      await _syncScreenShareToolbarState();
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text('Could not start recording: $e')),
      );
    }
  }

  Future<void> _stopMeetingRecording({bool notify = true}) async {
    final recorder = _meetingRecorder;
    String? path = _meetingRecordingPath;
    String? wavPath;
    if (recorder == null && !_isMeetingRecording) return;
    try {
      if (Platform.isWindows) {
        path = await _desktopAudioChannel.invokeMethod<String>(
              'stopMeetingRecording',
            ) ??
            path;
        if (path != null) {
          wavPath = _wavPathForMeetingVideo(path);
          await _desktopAudioChannel.invokeMethod<bool>(
            'extractMeetingAudioWav',
            {'videoPath': path, 'wavPath': wavPath},
          );
        }
      } else {
        await recorder?.stop();
      }
    } catch (e) {
      if (notify && mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('Could not stop recording: $e')),
        );
      }
    } finally {
      if (mounted) {
        setState(() {
          _meetingRecorder = null;
          _isMeetingRecording = false;
          _meetingRecordingPath = null;
        });
      } else {
        _meetingRecorder = null;
        _isMeetingRecording = false;
        _meetingRecordingPath = null;
      }
      await _syncScreenShareToolbarState();
    }
    if (path != null && _activeMeetingId != null) {
      await _uploadMeetingRecordingFiles(
        meetingId: _activeMeetingId!,
        videoPath: path,
        wavPath: wavPath,
      );
    }
    if (notify && mounted && path != null) {
      final message = wavPath != null
          ? 'Saved video: $path\nSaved audio: $wavPath'
          : 'Recording saved: $path';
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text(message)),
      );
    }
  }

  Future<String> _nextMeetingRecordingPath() async {
    Directory baseDir;
    if (Platform.isWindows) {
      final userProfile = Platform.environment['USERPROFILE'];
      if (userProfile != null && userProfile.isNotEmpty) {
        baseDir = Directory('$userProfile\\Videos\\Internova Meetings');
      } else {
        baseDir = Directory('${Directory.systemTemp.path}\\internova_meetings');
      }
    } else {
      baseDir = Directory('${Directory.systemTemp.path}\\internova_meetings');
    }
    if (!await baseDir.exists()) {
      await baseDir.create(recursive: true);
    }
    final now = DateTime.now();
    String two(int value) => value.toString().padLeft(2, '0');
    final stamp =
        '${now.year}${two(now.month)}${two(now.day)}_${two(now.hour)}${two(now.minute)}${two(now.second)}';
    final ext = 'mp4';
    return '${baseDir.path}\\meeting_$stamp.$ext';
  }

  String _wavPathForMeetingVideo(String videoPath) {
    final lower = videoPath.toLowerCase();
    if (lower.endsWith('.mp4')) {
      return '${videoPath.substring(0, videoPath.length - 4)}.wav';
    }
    return '$videoPath.wav';
  }

  Future<void> _uploadMeetingRecordingFiles({
    required int meetingId,
    required String videoPath,
    String? wavPath,
  }) async {
    if (!Platform.isWindows) return;
    try {
      final files = <LocalUploadFile>[];
      final videoFile = File(videoPath);
      if (await videoFile.exists()) {
        files.add(
          LocalUploadFile(
            path: videoPath,
            name: videoFile.uri.pathSegments.isEmpty
                ? 'meeting.mp4'
                : videoFile.uri.pathSegments.last,
            size: await videoFile.length(),
          ),
        );
      }
      if (wavPath != null && wavPath.isNotEmpty) {
        final wavFile = File(wavPath);
        if (await wavFile.exists()) {
          files.add(
            LocalUploadFile(
              path: wavPath,
              name: wavFile.uri.pathSegments.isEmpty
                  ? 'meeting.wav'
                  : wavFile.uri.pathSegments.last,
              size: await wavFile.length(),
            ),
          );
        }
      }
      if (files.isEmpty) return;

      await widget.api.postMultipart(
        '/training/meetings/$meetingId/recordings',
        widget.session.token,
        fields: {
          'recordingKey': DateTime.now().millisecondsSinceEpoch.toString(),
        },
        files: files,
        fileField: 'files',
      );
      await _load(_selectedTraineeId);
    } catch (e) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text('Could not upload meeting recording: $e')),
      );
    }
  }

  void _setMicMuted(bool muted) {
    final stream = _localStream;
    if (stream == null) return;
    for (final track in stream.getAudioTracks()) {
      track.enabled = !muted;
    }
    setState(() => _isMicMuted = muted);
    unawaited(_syncScreenShareToolbarState());
    _notifyCallOverlay();
  }

  Future<void> _renegotiatePeerConnection(
      String callId, int conversationId) async {
    final pc = _peerConnection;
    if (pc == null) return;
    try {
      final offer = await pc
          .createOffer({'offerToReceiveAudio': 1, 'offerToReceiveVideo': 1});
      await pc.setLocalDescription(offer);
      _chatSocket?.emit('call:offer', {
        'conversationId': conversationId,
        'callId': callId,
        'type': offer.type,
        'sdp': offer.sdp,
      });
    } catch (e) {
      debugPrint('WebRTC windows error: ' + e.toString());
    }
  }

  Future<void> _startScreenShare() async {
    final callId = _activeCallId;
    final conversationId = _activeCallConversationId;
    final pc = _peerConnection;
    if (callId == null ||
        conversationId == null ||
        pc == null ||
        _isScreenSharing) return;
    try {
      MediaStream stream;
      try {
        stream = await navigator.mediaDevices.getDisplayMedia({
          'video': true,
          'audio': false,
        });
      } catch (_) {
        final sources = await desktopCapturer.getSources(
          types: [SourceType.Screen, SourceType.Window],
        );
        if (sources.isEmpty) {
          debugPrint(
              'WebRTC windows error: no desktop capture sources available');
          return;
        }
        final preferred = sources.firstWhere(
          (source) => source.type == SourceType.Screen,
          orElse: () => sources.first,
        );
        stream = await navigator.mediaDevices.getDisplayMedia({
          'audio': false,
          'video': {
            'deviceId': {'exact': preferred.id},
            'mandatory': {'frameRate': 15.0}
          }
        });
      }
      try {
        await _desktopAudioChannel.invokeMethod<bool>('startCaptureBorder');
      } catch (e) {
        debugPrint('WebRTC windows error: ' + e.toString());
      }
      final tracks = stream.getVideoTracks();
      if (tracks.isEmpty) {
        await stream.dispose();
        return;
      }
      final videoTrack = tracks.first;
      videoTrack.onEnded = () => unawaited(_stopScreenShare());
      final sender = await pc.addTrack(videoTrack, stream);
      setState(() {
        _screenStream = stream;
        _screenSender = sender;
        _isScreenSharing = true;
      });
      _notifyCallOverlay();
      await _renegotiatePeerConnection(callId, conversationId);
    } catch (e) {
      debugPrint('WebRTC windows error: ' + e.toString());
    }
  }

  Future<void> _stopScreenShare() async {
    final callId = _activeCallId;
    final conversationId = _activeCallConversationId;
    final pc = _peerConnection;
    final sender = _screenSender;
    final stream = _screenStream;

    if (mounted) {
      setState(() {
        _screenSender = null;
        _screenStream = null;
        _isScreenSharing = false;
      });
    } else {
      _screenSender = null;
      _screenStream = null;
      _isScreenSharing = false;
    }
    _notifyCallOverlay();
    try {
      await _desktopAudioChannel.invokeMethod<bool>('stopCaptureBorder');
    } catch (e) {
      debugPrint('WebRTC windows error: ' + e.toString());
    }
    if (conversationId != null && callId != null) {
      try {
        _chatSocket?.emit('call:screen-share-ended', {
          'conversationId': conversationId,
          'callId': callId,
        });
      } catch (_) {}
    }

    try {
      if (pc != null && sender != null) {
        try {
          await sender.replaceTrack(null);
        } catch (_) {}
        await pc.removeTrack(sender);
      }
      if (pc != null) {
        try {
          final senders = await pc.getSenders();
          for (final item in senders) {
            final track = item.track;
            if (track != null && track.kind == 'video') {
              try {
                await item.replaceTrack(null);
              } catch (_) {}
              try {
                await pc.removeTrack(item);
              } catch (_) {}
            }
          }
        } catch (_) {}
      }
      for (final track in stream?.getTracks() ?? const <MediaStreamTrack>[]) {
        try {
          track.stop();
        } catch (_) {}
      }
      await stream?.dispose();
    } catch (e) {
      debugPrint('WebRTC windows error: ' + e.toString());
    }
    if (pc != null && callId != null && conversationId != null) {
      await _renegotiatePeerConnection(callId, conversationId);
    }
    if (mounted &&
        _activeCallId != null &&
        _activeCallConversationId != null &&
        !_callOverlayOpen) {
      _openCallOverlay();
    }
  }

  Future<void> _flushPendingIceCandidates() async {
    if (_peerConnection == null || !_hasRemoteDescription) return;
    if (_pendingIceCandidates.isEmpty) return;
    final copy = List<RTCIceCandidate>.from(_pendingIceCandidates);
    _pendingIceCandidates.clear();
    for (final candidate in copy) {
      try {
        await _peerConnection!.addCandidate(candidate);
      } catch (e) {
        debugPrint('WebRTC windows error: ' + e.toString());
      }
    }
  }

  Future<String?> _ensureRingFile(String assetPath) async {
    if (assetPath.endsWith('incoming_ring.wav') &&
        _incomingRingFilePath != null) {
      return _incomingRingFilePath;
    }
    if (assetPath.endsWith('outgoing_ring.wav') &&
        _outgoingRingFilePath != null) {
      return _outgoingRingFilePath;
    }
    try {
      final bytes = await rootBundle.load(assetPath);
      final outPath = await _writeTempWav(assetPath, bytes);
      if (assetPath.endsWith('incoming_ring.wav')) {
        _incomingRingFilePath = outPath;
      } else if (assetPath.endsWith('outgoing_ring.wav')) {
        _outgoingRingFilePath = outPath;
      }
      return outPath;
    } catch (_) {
      return null;
    }
  }

  Future<String> _writeTempWav(String assetPath, ByteData data) async {
    final baseDir = Directory('${Directory.systemTemp.path}\\internova_rings');
    if (!await baseDir.exists()) {
      await baseDir.create(recursive: true);
    }
    final fileName = assetPath.split('/').last;
    final outFile = File('${baseDir.path}\\$fileName');
    await outFile.writeAsBytes(data.buffer.asUint8List(), flush: true);
    return outFile.path;
  }

  Widget _callActionButton({
    required IconData icon,
    required Color color,
    required VoidCallback onTap,
  }) {
    return InkWell(
      borderRadius: BorderRadius.circular(40),
      onTap: onTap,
      child: Container(
        width: 68,
        height: 68,
        decoration: BoxDecoration(
          color: color,
          shape: BoxShape.circle,
        ),
        child: Icon(icon, color: Colors.white, size: 34),
      ),
    );
  }

  void _recordLocalActivity() {
    _lastLocalActivityAt = DateTime.now();
  }

  bool _handleHardwareKeyEvent(KeyEvent event) {
    _recordLocalActivity();
    return false;
  }

  int _sanitizeIdleMilliseconds(num value) {
    if (!value.isFinite) return 0;
    final rounded = value.round();
    return rounded < 0 ? 0 : rounded;
  }

  Future<int> _currentIdleMilliseconds() async {
    if (Platform.isWindows) {
      try {
        final idleMilliseconds =
            await _activityChannel.invokeMethod<num>('getIdleMilliseconds');
        if (idleMilliseconds != null) {
          return _sanitizeIdleMilliseconds(idleMilliseconds);
        }
      } catch (_) {
        // Fall back to in-app activity when the native channel is unavailable.
      }
    }

    return _sanitizeIdleMilliseconds(
      DateTime.now().difference(_lastLocalActivityAt).inMilliseconds,
    );
  }

  Future<void> _sendPresencePing() async {
    try {
      final idleMilliseconds = await _currentIdleMilliseconds();
      await widget.api.postJson(
        '/training/presence',
        widget.session.token,
        {'idleMilliseconds': idleMilliseconds},
      );
    } catch (_) {
      // Presence should never block the workspace.
    }
  }

  Future<void> _refreshSelectedTraineePresence() async {
    if (!_isTrainer || _selectedTraineeId == null) return;
    try {
      final response = await widget.api.getJson(
        '/training/trainees/$_selectedTraineeId/presence',
        widget.session.token,
      );
      final trainee = response['trainee'] as Map<String, dynamic>?;
      if (!mounted || trainee == null) return;
      setState(() {
        final existing = Map<String, dynamic>.from(
          (_workspace?['trainee'] as Map<String, dynamic>?) ?? {},
        );
        _workspace = {
          ...?_workspace,
          'trainee': {
            ...existing,
            ...trainee,
          },
        };
        _trainees = _trainees
            .map((item) => item['trainee_id'] == _selectedTraineeId
                ? {
                    ...item,
                    'desktop_last_seen_at': trainee['desktop_last_seen_at'],
                    'is_desktop_online': trainee['is_desktop_online'],
                  }
                : item)
            .toList();
      });
    } catch (_) {
      // The next full refresh will recover the presence badge.
    }
  }

  @override
  void dispose() {
    _presenceTimer?.cancel();
    _chatRefreshTimer?.cancel();
    _taskProgressTicker?.cancel();
    _screenShareOverlayChannel.setMethodCallHandler(null);
    _stopActiveCallTimer(reset: true);
    _updateCallOverlay = null;
    _callOverlayOpen = false;
    unawaited(_stopCallSound());
    unawaited(_disposeWebRtc());
    _chatSocket?.dispose();
    HardwareKeyboard.instance.removeHandler(_handleHardwareKeyEvent);
    _message.dispose();
    _taskTitle.dispose();
    _taskDescription.dispose();
    _taskDueAt.dispose();
    _taskReference.dispose();
    _submissionNote.dispose();
    _submissionLink.dispose();
    _reviewFeedback.dispose();
    _attendanceDate.dispose();
    _attendanceNotes.dispose();
    _todayAttendanceHours.dispose();
    _weeklyReportSummary.dispose();
    _todayAttendanceHoursFocus.dispose();
    _meetingAt.dispose();
    _meetingNotes.dispose();
    _resourceTitle.dispose();
    _resourceDescription.dispose();
    _resourceLink.dispose();
    _announcementTitle.dispose();
    _announcementBody.dispose();
    _reviewFilePath.dispose();
    _reviewLineNumber.dispose();
    _reviewBlockEndLine.dispose();
    _reviewComment.dispose();
    _aiPrompt.dispose();
    _noteTitle.dispose();
    _noteBody.dispose();
    _gitRepository.dispose();
    for (final controller in _finalReportAnswerControllers.values) {
      controller.dispose();
    }
    _whiteboardRevision.dispose();
    _voiceRecordingTimer?.cancel();
    _voicePlaybackTimer?.cancel();
    unawaited(_desktopAudioChannel
        .invokeMethod<void>('stopPlayback')
        .then((_) {}, onError: (_) {}));
    if (_recordingVoice) {
      unawaited(_desktopAudioChannel
          .invokeMethod<String>('stopRecording')
          .then((_) {}, onError: (_) {}));
    }
    super.dispose();
  }

  Future<void> _load([int? traineeId, bool showLoading = true]) async {
    if (showLoading) {
      setState(() {
        _loading = true;
        _error = null;
      });
    } else if (mounted && _error != null) {
      setState(() => _error = null);
    } else {
      _error = null;
    }
    try {
      if (_isTrainer) {
        final overview = await widget.api
            .getJson('/training/workspace', widget.session.token);
        _trainees = (overview['trainees'] as List<dynamic>? ?? []);
        _selectedTraineeId = traineeId ??
            _selectedTraineeId ??
            _trainees.firstOrNull?['trainee_id'] as int?;
        if (_selectedTraineeId != null) {
          _workspace = await widget.api.getJson(
            '/training/trainees/$_selectedTraineeId',
            widget.session.token,
          );
          _scheduleDrafts = ScheduleDraft.fromApi(
              _workspace?['schedule'] as List<dynamic>? ?? []);
          await _openChatFor(_workspace?['trainee']?['id'] as int?);
          await _syncSelectedTask();
          await _loadStudioData(_selectedTraineeId);
          await _loadReportsOverview(_selectedTraineeId);
          await _loadPersistedAiMessages();
        } else {
          _workspace = {
            'trainee': null,
            'tasks': const [],
            'resources': const [],
            'announcements': const [],
            'meetings': const [],
            'attendance': const [],
            'schedule': const [],
            'hoursSummary': const {
              'totalHours': 0,
              'attendedDays': 0,
              'markedDays': 0,
            },
          };
          _selectedTaskId = null;
          _taskDetails = null;
          _reviewComments.clear();
          _workspaceNotes.clear();
          _sessionEvents.clear();
          _reviewDecision = 'pending';
          _aiMessages.clear();
          _reportsOverview = null;
        }
      } else {
        _workspace = await widget.api
            .getJson('/training/workspace', widget.session.token);
        _selectedTraineeId = widget.session.user.id;
        _scheduleDrafts = ScheduleDraft.fromApi(
            _workspace?['schedule'] as List<dynamic>? ?? []);
        await _openChatFor(_workspace?['assignment']?['trainer_id'] as int?);
        await _syncSelectedTask();
        await _loadStudioData(_selectedTraineeId);
        await _loadReportsOverview(_selectedTraineeId);
        await _loadPersistedAiMessages();
      }
    } catch (error) {
      if (showLoading || _workspace == null) {
        _error = error.toString();
      } else {
        debugPrint('Could not refresh workspace: $error');
      }
    } finally {
      if (mounted) {
        setState(() {
          if (showLoading) {
            _loading = false;
          }
        });
      } else if (showLoading) {
        _loading = false;
      }
    }
  }

  Future<void> _openChatFor(int? otherUserId) async {
    final previousConversationId = _conversationId;
    if (otherUserId == null) {
      if (previousConversationId != null) {
        _chatSocket?.emit('conversation:leave', previousConversationId);
      }
      _conversationId = null;
      _conversationMeta = null;
      _messages = [];
      return;
    }
    final conversation = await widget.api.postJson(
      '/messages/conversations/direct',
      widget.session.token,
      {'otherUserId': otherUserId},
    );
    _conversationId = conversation['conversation']?['id'] as int?;
    _conversationMeta = conversation['conversation'] as Map<String, dynamic>?;
    if (previousConversationId != null &&
        previousConversationId != _conversationId) {
      _chatSocket?.emit('conversation:leave', previousConversationId);
    }
    if (_conversationId != null) {
      _chatSocket?.emit('conversation:join', _conversationId);
    }
    await _refreshConversationMessages();
  }

  Future<void> _refreshConversationMessages() async {
    final conversationId = _conversationId;
    if (conversationId == null) return;
    try {
      final thread = await widget.api.getJson(
        '/messages/conversations/$conversationId/messages',
        widget.session.token,
      );
      if (!mounted) return;
      final messages = thread['messages'] as List<dynamic>? ?? [];
      setState(() {
        _conversationMeta = thread['conversation'] as Map<String, dynamic>?;
        _messages = messages;
        _messageReactions
          ..clear()
          ..addEntries(_messages
              .whereType<Map<String, dynamic>>()
              .map((message) =>
                  MapEntry(_intFromApi(message['id']), message['my_reaction']))
              .where((entry) =>
                  entry.key != null &&
                  entry.value != null &&
                  '${entry.value}'.trim().isNotEmpty)
              .map((entry) => MapEntry(entry.key!, '${entry.value}')));
      });
    } catch (_) {
      // Keep existing chat view until next refresh attempt succeeds.
    }
  }

  Future<void> _pickFilesFor(
      void Function(List<LocalUploadFile>) onPicked) async {
    final result = await FilePicker.platform.pickFiles(allowMultiple: true);
    if (result == null) {
      return;
    }

    final files = <LocalUploadFile>[];
    for (final file in result.files) {
      if (file.path == null || file.path!.isEmpty) {
        continue;
      }
      files.add(
        LocalUploadFile(
          path: file.path!,
          name: file.name,
          size: file.size,
        ),
      );
    }

    onPicked(files);
  }

  Future<List<LocalUploadFile>> _convertDroppedFiles(List<XFile> files) async {
    final converted = <LocalUploadFile>[];
    for (final file in files) {
      if (file.path.isEmpty) {
        continue;
      }
      final local = File(file.path);
      final size = await local.exists() ? await local.length() : 0;
      converted.add(
        LocalUploadFile(
          path: file.path,
          name: file.name,
          size: size,
        ),
      );
    }
    return converted;
  }

  Future<void> _syncSelectedTask() async {
    final tasks = _workspace?['tasks'] as List<dynamic>? ?? [];
    if (tasks.isEmpty) {
      _selectedTaskId = null;
      _taskDetails = null;
      return;
    }

    final targetTaskId = tasks.any((item) => item['id'] == _selectedTaskId)
        ? _selectedTaskId
        : tasks.first['id'] as int?;

    if (targetTaskId != null) {
      final details = await widget.api.getJson(
        '/training/tasks/$targetTaskId/details',
        widget.session.token,
      );
      _selectedTaskId = targetTaskId;
      _taskDetails = details;
    }
  }

  Future<void> _loadStudioData(int? traineeId) async {
    if (traineeId == null) return;
    final response = await widget.api.getJson(
      '/training/studio?traineeId=$traineeId',
      widget.session.token,
    );
    final studio = response['studio'] as Map<String, dynamic>? ?? {};
    final comments = studio['reviewComments'] as List<dynamic>? ?? [];
    final notes = studio['notes'] as List<dynamic>? ?? [];
    final events = studio['sessionEvents'] as List<dynamic>? ?? [];
    final decision = studio['reviewDecision'] as Map<String, dynamic>?;

    _reviewComments
      ..clear()
      ..addAll(comments
          .whereType<Map<String, dynamic>>()
          .map(WorkspaceReviewComment.fromMap));
    _workspaceNotes
      ..clear()
      ..addAll(
          notes.whereType<Map<String, dynamic>>().map(WorkspaceNote.fromMap));
    _sessionEvents
      ..clear()
      ..addAll(events
          .whereType<Map<String, dynamic>>()
          .map(WorkspaceSessionEvent.fromMap));
    _reviewDecision = '${decision?['decision'] ?? 'pending'}';
    _reviewCleanliness =
        (_intFromApi(decision?['cleanliness_rating']) ?? 3).toDouble();
    _reviewPerformance =
        (_intFromApi(decision?['performance_rating']) ?? 3).toDouble();
    _reviewArchitecture =
        (_intFromApi(decision?['architecture_rating']) ?? 3).toDouble();
  }

  Future<void> _loadReportsOverview([int? traineeId]) async {
    final effectiveTraineeId = traineeId ?? _activeTraineeId;
    if (_isTrainer && effectiveTraineeId == null) {
      _reportsOverview = null;
      return;
    }

    final path = _isTrainer
        ? '/training/reports/overview?traineeId=$effectiveTraineeId'
        : '/training/reports/overview';
    try {
      final response = await widget.api.getJson(path, widget.session.token);
      _reportsOverview = response;

      final currentWeekly =
          response['currentWeeklyReport'] as Map<String, dynamic>?;
      final currentWeeklyStatus =
          '${currentWeekly?['status'] ?? ''}'.trim().toLowerCase();
      final existingSummary = '${currentWeekly?['summary'] ?? ''}';
      _weeklyReportSummary.value = TextEditingValue(
        text: existingSummary,
        selection: TextSelection.collapsed(offset: existingSummary.length),
      );
      _weeklyReportEditorOpen = currentWeekly == null;
      if (currentWeeklyStatus == 'needs_revision') {
        _weeklyReportEditorOpen = false;
      }

      final questions =
          (response['finalReportQuestions'] as List<dynamic>? ?? [])
              .whereType<Map<String, dynamic>>()
              .toList();
      final finalReport = response['finalReport'] as Map<String, dynamic>?;
      final answers = (finalReport?['answers'] as List<dynamic>? ?? [])
          .whereType<Map<String, dynamic>>()
          .toList();
      final answerMap = <int, String>{};
      for (final item in answers) {
        final questionId = _intFromApi(item['question_id']);
        if (questionId != null) {
          answerMap[questionId] = '${item['answer_text'] ?? ''}';
        }
      }

      final staleIds = _finalReportAnswerControllers.keys
          .where(
              (id) => questions.every((item) => _intFromApi(item['id']) != id))
          .toList();
      for (final id in staleIds) {
        _finalReportAnswerControllers.remove(id)?.dispose();
      }
      for (final question in questions) {
        final questionId = _intFromApi(question['id']);
        if (questionId == null) continue;
        final value = answerMap[questionId] ?? '';
        final controller = _finalReportAnswerControllers.putIfAbsent(
          questionId,
          () => TextEditingController(text: value),
        );
        if (controller.text != value) {
          controller.value = TextEditingValue(
            text: value,
            selection: TextSelection.collapsed(offset: value.length),
          );
        }
      }
    } catch (error) {
      final message = error.toString();
      if (message.contains('Trainee report context not found')) {
        _reportsOverview = null;
        return;
      }
      rethrow;
    }
  }

  Future<void> _selectTask(int taskId) async {
    final details = await widget.api.getJson(
      '/training/tasks/$taskId/details',
      widget.session.token,
    );
    if (!mounted) return;
    setState(() {
      _selectedTaskId = taskId;
      _taskDetails = details;
    });
  }

  Future<void> _sendMessage() async {
    if (_conversationId == null) return;
    if (_message.text.trim().isEmpty && _pendingChatFiles.isEmpty) return;
    await widget.api.sendMessage(
      conversationId: _conversationId!,
      token: widget.session.token,
      textContent: _message.text.trim(),
      files: _pendingChatFiles,
    );
    _message.clear();
    _pendingChatFiles = [];
    await _openChatFor(_isTrainer
        ? _workspace?['trainee']?['id'] as int?
        : _workspace?['assignment']?['trainer_id'] as int?);
    setState(() {});
  }

  Future<void> _reactToMessage(dynamic item, String reaction) async {
    final id = _intFromApi(item['id']);
    final conversationId = _conversationId;
    if (id == null || conversationId == null) return;
    try {
      await widget.api.setMessageReaction(
        conversationId: conversationId,
        messageId: id,
        token: widget.session.token,
        reaction: reaction,
      );
      await _refreshConversationMessages();
    } catch (error) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text('$error')),
      );
      return;
    }
    _addSessionEvent(
      'Chat reaction',
      '${widget.session.user.fullName} reacted with $reaction',
      eventType: 'chat',
    );
  }

  Future<void> _clearReaction(dynamic item) async {
    final id = _intFromApi(item['id']);
    final conversationId = _conversationId;
    if (id == null || conversationId == null) return;
    try {
      await widget.api.clearMessageReaction(
        conversationId: conversationId,
        messageId: id,
        token: widget.session.token,
      );
      await _refreshConversationMessages();
    } catch (error) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text('$error')),
      );
    }
  }

  String _cleanDisplayName(String raw) {
    final trimmed = raw.trim();
    if (trimmed.isEmpty) return trimmed;
    return trimmed.replaceFirst(
      RegExp(r'^\s*formal\s+(trainer|trainee)\s+', caseSensitive: false),
      '',
    );
  }

  String _normalizeReactionVisual(String value) {
    const map = {
      'like': '??',
      'heart': '??',
      'fire': '??',
      'laugh': '??',
      'wow': '??',
      'check': '?',
      'cross': '?',
      'ðŸ‘': '??',
      'â¤ï¸': '??',
      'ðŸ”¥': '??',
      'ðŸ˜‚': '??',
      'ðŸ˜®': '??',
      'âœ…': '?',
      'âŒ': '?',
    };
    return map[value] ?? value;
  }

  String _localFileName(String path) {
    final normalized = path.replaceAll('\\', '/');
    final parts = normalized.split('/').where((part) => part.isNotEmpty);
    return parts.isEmpty ? 'voice-message.wav' : parts.last;
  }

  String _formatDuration(Duration duration) {
    final minutes = duration.inMinutes.remainder(60).toString().padLeft(2, '0');
    final seconds = duration.inSeconds.remainder(60).toString().padLeft(2, '0');
    return '$minutes:$seconds';
  }

  bool _isAudioAttachment(dynamic attachment) {
    final kind = '${attachment['attachment_kind'] ?? ''}'.toLowerCase();
    final mime = '${attachment['mime_type'] ?? ''}'.toLowerCase();
    final name = '${attachment['original_name'] ?? ''}'.toLowerCase();
    return kind == 'audio' ||
        mime.startsWith('audio/') ||
        name.endsWith('.wav') ||
        name.endsWith('.m4a') ||
        name.endsWith('.aac') ||
        name.endsWith('.mp3') ||
        name.endsWith('.ogg') ||
        name.endsWith('.opus');
  }

  bool _isImageAttachment(dynamic attachment) {
    final kind = '${attachment['attachment_kind'] ?? ''}'.toLowerCase();
    final mime = '${attachment['mime_type'] ?? ''}'.toLowerCase();
    final name = '${attachment['original_name'] ?? ''}'.toLowerCase();
    return kind == 'image' ||
        mime.startsWith('image/') ||
        name.endsWith('.png') ||
        name.endsWith('.jpg') ||
        name.endsWith('.jpeg') ||
        name.endsWith('.gif') ||
        name.endsWith('.webp');
  }

  String _audioExtensionFromUrl(String url) {
    final lower = Uri.tryParse(url)?.path.toLowerCase() ?? url.toLowerCase();
    for (final extension in const ['wav', 'm4a', 'aac', 'mp3', 'ogg', 'opus']) {
      if (lower.endsWith('.$extension')) {
        return extension;
      }
    }
    return 'wav';
  }

  Future<String> _downloadVoiceForPlayback(String url) async {
    final uri = Uri.parse(url);
    if (uri.scheme != 'http' && uri.scheme != 'https') {
      return url;
    }

    final response = await http.get(uri);
    if (response.statusCode < 200 || response.statusCode >= 300) {
      throw Exception('Audio download failed with ${response.statusCode}');
    }

    final extension = _audioExtensionFromUrl(url);
    final path =
        '${Directory.systemTemp.path}${Platform.pathSeparator}internova_voice_play_${DateTime.now().millisecondsSinceEpoch}.$extension';
    final file = File(path);
    await file.writeAsBytes(response.bodyBytes, flush: true);
    return file.path;
  }

  Future<Duration?> _wavDuration(String path) async {
    try {
      final file = File(path);
      final size = await file.length();
      if (size <= 44) return null;
      const bytesPerSecond = 44100 * 2;
      return Duration(
          milliseconds: ((size - 44) * 1000 / bytesPerSecond).round());
    } catch (_) {
      return null;
    }
  }

  Future<void> _startVoiceMessage() async {
    if (_conversationId == null || _recordingVoice) return;
    if (!Platform.isWindows) {
      setState(() => _voiceStatus = 'Voice messages are available on Windows.');
      return;
    }

    setState(() {
      _voiceStatus = null;
    });
    try {
      final path =
          '${Directory.systemTemp.path}${Platform.pathSeparator}internova_voice_${DateTime.now().millisecondsSinceEpoch}.wav';
      final started = await _desktopAudioChannel.invokeMethod<bool>(
            'startRecording',
            {'path': path},
          ) ??
          false;
      if (!started) {
        setState(() => _voiceStatus = 'Could not start microphone recording.');
        return;
      }

      _voiceRecordingTimer?.cancel();
      _voiceRecordingStartedAt = DateTime.now();
      _voiceRecordingTimer = Timer.periodic(const Duration(seconds: 1), (_) {
        final started = _voiceRecordingStartedAt;
        if (!mounted || started == null) return;
        setState(() {
          _voiceRecordingDuration = DateTime.now().difference(started);
        });
      });
      setState(() {
        _recordingVoice = true;
        _voiceRecordingDuration = Duration.zero;
        _voiceRecordingPath = path;
        _voiceStatus = 'Recording voice message...';
      });
    } on PlatformException catch (error) {
      setState(() => _voiceStatus =
          'Could not start recording: ${error.message ?? error.code}');
    } catch (error) {
      setState(() => _voiceStatus = 'Could not start recording: $error');
    }
  }

  Future<void> _stopVoiceMessage({bool send = true}) async {
    if (!_recordingVoice) return;
    _voiceRecordingTimer?.cancel();
    _voiceRecordingTimer = null;
    final startedAt = _voiceRecordingStartedAt;
    final duration = startedAt == null
        ? _voiceRecordingDuration
        : DateTime.now().difference(startedAt);
    String? path = _voiceRecordingPath;
    try {
      final stoppedPath =
          await _desktopAudioChannel.invokeMethod<String>('stopRecording');
      if (stoppedPath != null && stoppedPath.isNotEmpty) {
        path = stoppedPath;
      }
    } on PlatformException catch (error) {
      setState(() => _voiceStatus =
          'Could not stop recording: ${error.message ?? error.code}');
      setState(() {
        _recordingVoice = false;
        _voiceRecordingStartedAt = null;
        _voiceRecordingPath = null;
      });
      return;
    } catch (error) {
      setState(() => _voiceStatus = 'Could not stop recording: $error');
      setState(() {
        _recordingVoice = false;
        _voiceRecordingStartedAt = null;
        _voiceRecordingPath = null;
      });
      return;
    }

    setState(() {
      _recordingVoice = false;
      _voiceRecordingStartedAt = null;
      _voiceRecordingPath = null;
    });

    if (!send || path == null || path.isEmpty) {
      if (path != null && path.isNotEmpty) {
        final cancelPath = path;
        unawaited(File(cancelPath).delete().then((_) {}, onError: (_) {}));
      }
      setState(() => _voiceStatus = 'Voice recording cancelled.');
      return;
    }

    final recordedPath = path;
    final file = File(recordedPath);
    if (!await file.exists()) {
      setState(() => _voiceStatus = 'Voice recording file was not created.');
      return;
    }

    final size = await file.length();
    if (size <= 44 || duration.inMilliseconds < 500) {
      unawaited(file.delete().then((_) {}, onError: (_) {}));
      setState(() => _voiceStatus = 'Voice message is too short.');
      return;
    }

    setState(() => _voiceStatus = 'Sending voice message...');
    try {
      await widget.api.sendMessage(
        conversationId: _conversationId!,
        token: widget.session.token,
        textContent: 'Voice message ${_formatDuration(duration)}',
        files: [
          LocalUploadFile(
            path: recordedPath,
            name: _localFileName(recordedPath),
            size: size,
          ),
        ],
      );
      await _openChatFor(_isTrainer
          ? _workspace?['trainee']?['id'] as int?
          : _workspace?['assignment']?['trainer_id'] as int?);
      if (!mounted) return;
      setState(() {
        _voiceStatus = 'Voice message sent.';
        _voiceRecordingDuration = Duration.zero;
      });
    } catch (error) {
      setState(() => _voiceStatus = 'Could not send voice message: $error');
    }
  }

  Future<void> _toggleVoicePlayback(String url) async {
    if (!Platform.isWindows) {
      await _openExternal(url);
      return;
    }

    try {
      if (_playingVoiceUrl == url) {
        _voicePlaybackTimer?.cancel();
        await _desktopAudioChannel.invokeMethod<void>('stopPlayback');
        if (mounted) {
          setState(() => _playingVoiceUrl = null);
        }
        return;
      }

      final extension = _audioExtensionFromUrl(url);
      if (extension != 'wav') {
        await _openExternal(url);
        if (mounted) {
          setState(() => _voiceStatus = 'Opened audio externally.');
        }
        return;
      }

      final localPath = await _downloadVoiceForPlayback(url);
      await _desktopAudioChannel.invokeMethod<void>('stopPlayback');
      await _desktopAudioChannel.invokeMethod<void>(
        'playFile',
        {'path': localPath},
      );
      if (mounted) {
        setState(() => _playingVoiceUrl = url);
      }

      _voicePlaybackTimer?.cancel();
      final duration = await _wavDuration(localPath);
      _voicePlaybackTimer = Timer(
          (duration ?? const Duration(minutes: 3)) +
              const Duration(milliseconds: 300), () {
        if (mounted && _playingVoiceUrl == url) {
          setState(() => _playingVoiceUrl = null);
        }
      });
    } on PlatformException catch (error) {
      setState(() => _voiceStatus =
          'Could not play voice message: ${error.message ?? error.code}');
    } catch (error) {
      setState(() => _voiceStatus = 'Could not play voice message: $error');
    }
  }

  Future<void> _createTask() async {
    final response =
        await widget.api.postJson('/training/tasks', widget.session.token, {
      'traineeId': _activeTraineeId,
      'title': _taskTitle.text.trim(),
      'description': _taskDescription.text.trim(),
      'taskKind': _taskKind,
      'priority': _taskPriority,
      'estimatedMinutes': _estimatedMinutes.round(),
      'resourceLink': _taskReference.text.trim(),
      'dueAt': _taskDueAt.text.trim(),
    });
    final taskId = response['task']?['id'] as int?;
    if (taskId != null && _pendingTaskFiles.isNotEmpty) {
      await widget.api.postMultipart(
        '/training/tasks/$taskId/attachments',
        widget.session.token,
        files: _pendingTaskFiles,
        fileField: 'attachments',
      );
    }
    _taskTitle.clear();
    _taskDescription.clear();
    _taskReference.clear();
    _taskDueAt.clear();
    _pendingTaskFiles = [];
    await _load(_selectedTraineeId);
  }

  String _formatTaskDueAt(DateTime dateTime) {
    String two(int value) => value.toString().padLeft(2, '0');
    return '${dateTime.year}-${two(dateTime.month)}-${two(dateTime.day)} '
        '${two(dateTime.hour)}:${two(dateTime.minute)}:00';
  }

  Future<void> _pickTaskDueAt() async {
    final now = DateTime.now();
    final initial =
        _parseDueAt(_taskDueAt.text.trim()) ?? now.add(const Duration(days: 2));
    final pickedDate = await showDatePicker(
      context: context,
      initialDate: initial,
      firstDate: DateTime(now.year - 1),
      lastDate: DateTime(now.year + 5),
    );
    if (pickedDate == null || !mounted) return;

    final pickedTime = await showTimePicker(
      context: context,
      initialTime: TimeOfDay.fromDateTime(initial),
    );
    if (pickedTime == null || !mounted) return;

    final dueAt = DateTime(
      pickedDate.year,
      pickedDate.month,
      pickedDate.day,
      pickedTime.hour,
      pickedTime.minute,
    );
    setState(() {
      _taskDueAt.text = _formatTaskDueAt(dueAt);
    });
  }

  Future<void> _createResource() async {
    if (!_isTrainer || _activeTraineeId == null) return;
    final link = _resourceLink.text.trim();
    final hasFiles = _pendingResourceFiles.isNotEmpty;
    if (link.isEmpty && !hasFiles) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(
            content: Text('Add a resource link or attach at least one file.'),
          ),
        );
      }
      return;
    }

    await widget.api.postMultipart(
      '/training/resources',
      widget.session.token,
      fields: {
        'traineeId': '${_activeTraineeId!}',
        'title': _resourceTitle.text.trim(),
        'description': _resourceDescription.text.trim(),
        'resourceType': _resourceType,
        'resourceLink': link,
      },
      files: _pendingResourceFiles,
      fileField: 'files',
    );

    _resourceTitle.clear();
    _resourceDescription.clear();
    _resourceLink.clear();
    _pendingResourceFiles = [];
    await _load(_selectedTraineeId);
  }

  Future<void> _createAnnouncement() async {
    if (!_isTrainer || _activeTraineeId == null) return;

    await widget.api.postJson('/training/announcements', widget.session.token, {
      'traineeId': _activeTraineeId,
      'title': _announcementTitle.text.trim(),
      'body': _announcementBody.text.trim(),
    });

    _announcementTitle.clear();
    _announcementBody.clear();
    await _load(_selectedTraineeId);
  }

  Future<void> _updateTaskStatus(int taskId, String status) async {
    await widget.api.patchJson(
      '/training/tasks/$taskId/status',
      widget.session.token,
      {'status': status},
    );
    await _load(_selectedTraineeId);
  }

  Future<void> _submitTaskWork() async {
    if (_isTrainer) return;
    if (_selectedTaskId == null) return;

    await widget.api.postMultipart(
      '/training/tasks/$_selectedTaskId/submissions',
      widget.session.token,
      fields: {
        'submissionNote': _submissionNote.text.trim(),
        'submissionLink': _submissionLink.text.trim(),
      },
      files: _pendingSubmissionFiles,
      fileField: 'attachments',
    );

    _submissionNote.clear();
    _submissionLink.clear();
    _pendingSubmissionFiles = [];
    await _load(_selectedTraineeId);
  }

  Future<void> _updateTaskDeadline(int taskId, DateTime dueAt) async {
    await widget.api.patchJson(
      '/training/tasks/$taskId/deadline',
      widget.session.token,
      {'dueAt': dueAt.toIso8601String()},
    );
    await _load(_selectedTraineeId);
  }

  Future<void> _deleteTask(int taskId) async {
    await widget.api
        .deleteJson('/training/tasks/$taskId', widget.session.token);
    await _load(_selectedTraineeId);
  }

  Future<void> _addTaskComment(int taskId, String body) async {
    final value = body.trim();
    if (value.isEmpty) return;
    await widget.api.postJson(
      '/training/tasks/$taskId/comments',
      widget.session.token,
      {'body': value},
    );
    await _load(_selectedTraineeId);
  }

  Future<void> _reviewSubmission(int submissionId, String decision) async {
    if (_selectedTaskId == null) return;

    await widget.api.postJson(
      '/training/tasks/$_selectedTaskId/submissions/$submissionId/review',
      widget.session.token,
      {
        'decision': decision,
        'trainerFeedback': _reviewFeedback.text.trim(),
      },
    );

    _reviewFeedback.clear();
    await _load(_selectedTraineeId);
  }

  Future<void> _saveSchedule() async {
    await widget.api.putJson(
      '/training/trainees/$_selectedTraineeId/schedule',
      widget.session.token,
      {
        'days': _scheduleDrafts
            .where((item) => item.active)
            .map((item) => item.toJson())
            .toList(),
      },
    );
    await _load(_selectedTraineeId);
  }

  Future<void> _saveAttendance() async {
    await widget.api.postJson('/training/attendance', widget.session.token, {
      'traineeId': _selectedTraineeId,
      'attendanceDate': _attendanceDate.text.trim(),
      'attended': _attended,
      'notes': _attendanceNotes.text.trim(),
    });
    _attendanceNotes.clear();
    await _load(_selectedTraineeId);
  }

  String _todayAttendanceDate() {
    final now = DateTime.now();
    final month = now.month.toString().padLeft(2, '0');
    final day = now.day.toString().padLeft(2, '0');
    return '${now.year}-$month-$day';
  }

  String _normalizeAttendanceDate(dynamic value) {
    final raw = '${value ?? ''}'.trim();
    if (raw.isEmpty) return '';
    if (raw.length >= 10 && raw[4] == '-' && raw[7] == '-') {
      return raw.substring(0, 10);
    }
    final parsed = DateTime.tryParse(raw.replaceFirst(' ', 'T'));
    if (parsed == null) return raw;
    final month = parsed.month.toString().padLeft(2, '0');
    final day = parsed.day.toString().padLeft(2, '0');
    return '${parsed.year}-$month-$day';
  }

  String _formatWorkedHours(dynamic workedMinutes) {
    final minutes = _intFromApi(workedMinutes) ?? 0;
    if (minutes <= 0) return '0 h';
    final hours = minutes / 60;
    if ((minutes % 60) == 0) {
      return '${hours.toStringAsFixed(0)} h';
    }
    return '${hours.toStringAsFixed(1)} h';
  }

  String _hoursInputFromWorkedMinutes(dynamic workedMinutes) {
    final minutes = _intFromApi(workedMinutes) ?? 0;
    if (minutes <= 0) return '';
    final hours = minutes / 60;
    if ((minutes % 60) == 0) {
      return hours.toStringAsFixed(0);
    }
    return hours.toStringAsFixed(1);
  }

  Color _todayAttendanceStatusColor({
    required bool todayMarked,
    required bool todayPresent,
  }) {
    if (!todayMarked) {
      return _isDark ? const Color(0xFF94A3B8) : const Color(0xFF64748B);
    }
    return todayPresent ? const Color(0xFF16A34A) : const Color(0xFFDC2626);
  }

  Future<void> _markTodayAttendanceQuick(bool attended) async {
    if (_selectedTraineeId == null || _savingTodayAttendance) return;
    setState(() => _savingTodayAttendance = true);
    try {
      await widget.api.postJson('/training/attendance', widget.session.token, {
        'traineeId': _selectedTraineeId,
        'attendanceDate': _todayAttendanceDate(),
        'attended': attended,
        'workedHours': _todayAttendanceHours.text.trim(),
        'notes': '',
      });
      await _load(_selectedTraineeId, false);
    } catch (error) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text('Could not save today attendance: $error')),
      );
    } finally {
      if (mounted) {
        setState(() => _savingTodayAttendance = false);
      } else {
        _savingTodayAttendance = false;
      }
    }
  }

  Future<void> _clearTodayAttendanceQuick() async {
    if (_selectedTraineeId == null || _savingTodayAttendance) return;
    setState(() => _savingTodayAttendance = true);
    try {
      await widget.api
          .deleteJson('/training/attendance', widget.session.token, {
        'traineeId': _selectedTraineeId,
        'attendanceDate': _todayAttendanceDate(),
      });
      _todayAttendanceHours.clear();
      await _load(_selectedTraineeId, false);
    } catch (error) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text('Could not clear today attendance: $error')),
      );
    } finally {
      if (mounted) {
        setState(() => _savingTodayAttendance = false);
      } else {
        _savingTodayAttendance = false;
      }
    }
  }

  Future<void> _createMeeting() async {
    await widget.api.postJson('/training/meetings', widget.session.token, {
      'traineeId': _selectedTraineeId,
      'scheduledAt': _meetingAt.text.trim(),
      'durationMinutes': 60,
      'notes': _meetingNotes.text.trim(),
    });
    _meetingAt.clear();
    _meetingNotes.clear();
    await _load(_selectedTraineeId);
  }

  DateTime? _parseDueAt(dynamic dueAt) {
    final raw = '${dueAt ?? ''}'.trim();
    if (raw.isEmpty) return null;
    return DateTime.tryParse(raw.replaceFirst(' ', 'T'));
  }

  String _timeLeftLabel(dynamic dueAt) {
    final date = _parseDueAt(dueAt);
    if (date == null) return 'No due date';
    final now = DateTime.now();
    final delta = date.difference(now);
    if (delta.isNegative) {
      final overdue = now.difference(date);
      if (overdue.inDays >= 1) return 'Overdue by ${overdue.inDays}d';
      if (overdue.inHours >= 1) return 'Overdue by ${overdue.inHours}h';
      return 'Overdue';
    }
    if (delta.inDays >= 1) return '${delta.inDays}d left';
    if (delta.inHours >= 1) return '${delta.inHours}h left';
    if (delta.inMinutes >= 1) return '${delta.inMinutes}m left';
    return 'Due soon';
  }

  String _prettyDueAt(dynamic dueAt) {
    final date = _parseDueAt(dueAt);
    if (date == null) return 'No deadline';
    final y = date.year.toString().padLeft(4, '0');
    final m = date.month.toString().padLeft(2, '0');
    final d = date.day.toString().padLeft(2, '0');
    final hh = date.hour.toString().padLeft(2, '0');
    final mm = date.minute.toString().padLeft(2, '0');
    return '$y-$m-$d $hh:$mm';
  }

  String _formatReportDateTime(dynamic value) {
    if (value == null) return '-';
    final raw = '$value'.trim();
    if (raw.isEmpty) return '-';
    final normalized = raw.contains('T') ? raw : raw.replaceFirst(' ', 'T');
    final parsed = DateTime.tryParse(normalized);
    if (parsed == null) return raw;
    final local = parsed.toLocal();
    final month = local.month.toString().padLeft(2, '0');
    final day = local.day.toString().padLeft(2, '0');
    final hour = local.hour.toString().padLeft(2, '0');
    final minute = local.minute.toString().padLeft(2, '0');
    return '${local.year}-$month-$day $hour:$minute';
  }

  String _taskInProgressElapsedLabel(Map<String, dynamic> task) {
    final status = '${task['status'] ?? ''}'.trim().toLowerCase();
    if (status != 'in_progress') return '';
    final startedRaw =
        '${task['started_at'] ?? task['updated_at'] ?? ''}'.trim();
    final started = DateTime.tryParse(startedRaw.replaceFirst(' ', 'T'));
    if (started == null) return '';
    final diff = DateTime.now().difference(started);
    if (diff.isNegative) return '';
    final h = diff.inHours.toString().padLeft(2, '0');
    final m = (diff.inMinutes % 60).toString().padLeft(2, '0');
    final s = (diff.inSeconds % 60).toString().padLeft(2, '0');
    return 'Started • $h:$m:$s';
  }

  int _compareTasksByOrder(Map<String, dynamic> a, Map<String, dynamic> b) {
    DateTime parseAny(Map<String, dynamic> item, List<String> keys) {
      for (final key in keys) {
        final raw = '${item[key] ?? ''}'.trim();
        if (raw.isEmpty) continue;
        final dt = DateTime.tryParse(raw.replaceFirst(' ', 'T'));
        if (dt != null) return dt;
      }
      return DateTime.fromMillisecondsSinceEpoch(0);
    }

    if (_sortTasksByStartTime) {
      int rank(Map<String, dynamic> item) {
        final status = '${item['status'] ?? ''}'.trim().toLowerCase();
        return status == 'in_progress' ? 0 : 1;
      }

      final rankA = rank(a);
      final rankB = rank(b);
      if (rankA != rankB) return rankA.compareTo(rankB);

      final aStart = parseAny(a, ['started_at', 'updated_at', 'created_at']);
      final bStart = parseAny(b, ['started_at', 'updated_at', 'created_at']);
      // Older start first: 12h in progress appears above 11h in progress.
      return aStart.compareTo(bStart);
    }

    final aKey = parseAny(a, ['created_at', 'updated_at']);
    final bKey = parseAny(b, ['created_at', 'updated_at']);
    return bKey.compareTo(aKey);
  }

  String _taskSnapshot(List<dynamic> tasks) {
    if (tasks.isEmpty) return 'No tasks assigned yet.';
    final done =
        tasks.where((item) => '${item['status'] ?? ''}' == 'done').length;
    final active = tasks
        .where((item) => '${item['status'] ?? ''}' == 'in_progress')
        .length;
    return '$done completed â€¢ $active in progress â€¢ ${tasks.length - done} remaining';
  }

  bool _truthy(dynamic value) => value == true || value == 1 || value == '1';

  String _lastSeenLabel(dynamic value) {
    final raw = '${value ?? ''}'.trim();
    if (raw.isEmpty || raw == 'null') return 'No desktop activity yet';
    final date = DateTime.tryParse(raw.replaceFirst(' ', 'T'));
    if (date == null) return 'Last seen recently';
    final diff = DateTime.now().difference(date);
    if (diff.inSeconds < 60) return 'Last seen now';
    if (diff.inMinutes < 60) return 'Last seen ${diff.inMinutes}m ago';
    if (diff.inHours < 24) return 'Last seen ${diff.inHours}h ago';
    return 'Last seen ${diff.inDays}d ago';
  }

  void _addSessionEvent(String title, String detail,
      {String eventType = 'workspace'}) {
    final event = WorkspaceSessionEvent(
      title: title,
      detail: detail,
      createdAt: DateTime.now(),
      eventType: eventType,
      actor: widget.session.user.fullName,
    );
    setState(() {
      _sessionEvents.insert(0, event);
    });
    unawaited(_persistSessionEvent(event));
  }

  Future<void> _saveWhiteboardSnapshot() async {
    if (_whiteboardStrokes.isEmpty) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(
            content: Text('Whiteboard is empty. Draw something first.')),
      );
      return;
    }

    final now = DateTime.now();
    final fileName =
        'whiteboard_${now.year}${now.month.toString().padLeft(2, '0')}${now.day.toString().padLeft(2, '0')}_${now.hour.toString().padLeft(2, '0')}${now.minute.toString().padLeft(2, '0')}${now.second.toString().padLeft(2, '0')}.png';
    final outputPath = await FilePicker.platform.saveFile(
      dialogTitle: 'Choose where to save whiteboard snapshot',
      fileName: fileName,
      type: FileType.custom,
      allowedExtensions: ['png'],
    );

    if (outputPath == null || outputPath.trim().isEmpty) {
      return;
    }

    try {
      final boundary = _whiteboardRepaintKey.currentContext?.findRenderObject()
          as RenderRepaintBoundary?;
      if (boundary == null) {
        throw StateError('Whiteboard render boundary unavailable.');
      }

      final image = await boundary.toImage(pixelRatio: 2.0);
      final byteData = await image.toByteData(format: ImageByteFormat.png);
      if (byteData == null) {
        throw StateError('Unable to encode snapshot.');
      }
      final bytes = byteData.buffer.asUint8List();
      await File(outputPath).writeAsBytes(bytes, flush: true);

      _addSessionEvent('Whiteboard snapshot', 'Saved to: $outputPath');
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text('Snapshot saved to: $outputPath')),
      );
    } catch (_) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Failed to save snapshot. Try again.')),
      );
    }
  }

  Future<void> _persistSessionEvent(WorkspaceSessionEvent event) async {
    final traineeId = _activeTraineeId;
    if (traineeId == null) return;
    try {
      await widget.api
          .postJson('/training/studio/session-events', widget.session.token, {
        'traineeId': traineeId,
        'eventType': event.eventType,
        'title': event.title,
        'detail': event.detail,
      });
    } catch (_) {
      // Studio events stay visible locally if the server is unavailable.
    }
  }

  Future<void> _persistReviewComment(
      WorkspaceReviewComment localComment) async {
    final traineeId = _activeTraineeId;
    if (traineeId == null) return;
    try {
      final response = await widget.api.postJson(
        '/training/studio/review-comments',
        widget.session.token,
        {
          'traineeId': traineeId,
          'taskId': _selectedTaskId,
          'filePath': localComment.filePath,
          'lineNumber': localComment.lineNumber,
          'blockEndLine': localComment.blockEndLine,
          'commentScope': localComment.scope,
          'commentType': localComment.commentType,
          'body': localComment.body,
        },
      );
      final saved = response['comment'] as Map<String, dynamic>?;
      if (!mounted || saved == null) return;
      setState(() {
        final index = _reviewComments.indexOf(localComment);
        if (index >= 0) {
          _reviewComments[index] = WorkspaceReviewComment.fromMap(saved);
        }
      });
    } catch (_) {
      // Keep the optimistic local comment. A refresh will reconcile it later.
    }
  }

  Future<void> _persistReviewDecision(String decision) async {
    final traineeId = _activeTraineeId;
    if (traineeId == null || !_isTrainer) return;
    try {
      await widget.api.postJson(
        '/training/studio/review-decisions',
        widget.session.token,
        {
          'traineeId': traineeId,
          'taskId': _selectedTaskId,
          'decision': decision,
          'cleanlinessRating': _reviewCleanliness.round(),
          'performanceRating': _reviewPerformance.round(),
          'architectureRating': _reviewArchitecture.round(),
        },
      );
    } catch (_) {
      // The UI keeps the decision locally until the next successful save.
    }
  }

  Future<void> _persistWorkspaceNote(WorkspaceNote localNote) async {
    final traineeId = _activeTraineeId;
    if (traineeId == null) return;
    try {
      final response = await widget.api.postJson(
        '/training/studio/notes',
        widget.session.token,
        {
          'traineeId': traineeId,
          'taskId': _selectedTaskId,
          'title': localNote.title,
          'body': localNote.body,
        },
      );
      final saved = response['note'] as Map<String, dynamic>?;
      if (!mounted || saved == null) return;
      setState(() {
        final index = _workspaceNotes.indexOf(localNote);
        if (index >= 0) {
          _workspaceNotes[index] = WorkspaceNote.fromMap(saved);
        }
      });
    } catch (_) {
      // Keep the optimistic local note. A refresh will reconcile it later.
    }
  }

  void _addReviewComment() {
    final comment = _reviewComment.text.trim();
    if (comment.isEmpty) return;
    final line = int.tryParse(_reviewLineNumber.text.trim()) ?? 1;
    final blockEndLine = int.tryParse(_reviewBlockEndLine.text.trim()) ?? line;
    final localComment = WorkspaceReviewComment(
      filePath: _reviewFilePath.text.trim().isEmpty
          ? 'current-file'
          : _reviewFilePath.text.trim(),
      lineNumber: line < 1 ? 1 : line,
      blockEndLine: blockEndLine < line ? line : blockEndLine,
      scope: _reviewScope,
      commentType: _reviewType,
      body: comment,
      author: widget.session.user.fullName,
      status: 'open',
      createdAt: DateTime.now(),
      taskTitle: '${_taskDetails?['task']?['title'] ?? 'Workspace'}',
    );
    setState(() {
      _reviewComments.insert(0, localComment);
      _reviewComment.clear();
    });
    unawaited(_persistReviewComment(localComment));
    _addSessionEvent(
      'Code review comment',
      '${widget.session.user.fullName} commented on ${localComment.filePath}:${localComment.lineNumber}',
      eventType: 'code_review',
    );
  }

  void _resolveReviewComment(WorkspaceReviewComment comment) {
    setState(() => comment.status = 'resolved');
    if (comment.id != null) {
      unawaited(_patchReviewCommentStatus(comment));
    }
    _addSessionEvent(
      'Review comment resolved',
      '${comment.filePath}:${comment.lineNumber} marked as resolved.',
      eventType: 'code_review',
    );
  }

  void _markReviewCommentStillWorking(WorkspaceReviewComment comment) {
    setState(() => comment.status = 'still_working');
    if (comment.id != null) {
      unawaited(_patchReviewCommentStatus(comment));
    }
    _addSessionEvent(
      'Review comment still working',
      '${comment.filePath}:${comment.lineNumber} marked as still working.',
      eventType: 'code_review',
    );
  }

  Future<void> _patchReviewCommentStatus(WorkspaceReviewComment comment) async {
    try {
      final response = await widget.api.patchJson(
        '/training/studio/review-comments/${comment.id}',
        widget.session.token,
        {'status': comment.status},
      );
      final saved = response['comment'] as Map<String, dynamic>?;
      if (!mounted || saved == null) return;
      setState(() {
        final index = _reviewComments.indexOf(comment);
        if (index >= 0) {
          _reviewComments[index] = WorkspaceReviewComment.fromMap(saved);
        }
      });
    } catch (_) {
      // Leave the local resolved state visible.
    }
  }

  void _setReviewDecision(String decision) {
    setState(() => _reviewDecision = decision);
    unawaited(_persistReviewDecision(decision));
    _addSessionEvent(
      'Code review decision',
      decision.replaceAll('_', ' '),
      eventType: 'code_review',
    );
  }

  bool _containsArabic(String text) =>
      RegExp(r'[\u0600-\u06FF]').hasMatch(text);

  void _handleAssistantCodeContextChanged(Map<String, dynamic> context) {
    _assistantCodeContext = context;
  }

  Future<String> _buildAiAnswer(String prompt) async {
    final response = await widget.api.postJson(
      '/training/studio/assistant',
      widget.session.token,
      {
        'prompt': prompt,
        if (_activeTraineeId != null) 'traineeId': _activeTraineeId,
        if (_taskDetails?['task']?['id'] != null)
          'taskId': _taskDetails?['task']?['id'],
        if (_assistantCodeContext != null)
          'assistantContext': _assistantCodeContext,
      },
    );
    return '${response['answer'] ?? ''}'.trim();
  }

  Future<void> _loadPersistedAiMessages() async {
    final key = _assistantConversationStorageKey;
    if (key == null) {
      _aiMessages.clear();
      return;
    }
    try {
      final prefs = await SharedPreferences.getInstance();
      final raw = prefs.getString(key);
      final decoded = raw == null || raw.trim().isEmpty
          ? const <dynamic>[]
          : (jsonDecode(raw) as List<dynamic>);
      final restored = decoded
          .whereType<Map<String, dynamic>>()
          .map(WorkspaceAiMessage.fromMap)
          .toList();
      if (!mounted) {
        _aiMessages
          ..clear()
          ..addAll(restored);
        return;
      }
      setState(() {
        _aiMessages
          ..clear()
          ..addAll(restored);
      });
    } catch (_) {
      _aiMessages.clear();
    }
  }

  Future<void> _persistAiMessages() async {
    final key = _assistantConversationStorageKey;
    if (key == null) return;
    try {
      final prefs = await SharedPreferences.getInstance();
      final payload =
          _aiMessages.take(100).map((message) => message.toMap()).toList();
      await prefs.setString(key, jsonEncode(payload));
    } catch (_) {}
  }

  Future<void> _sendAiPrompt() async {
    final prompt = _aiPrompt.text.trim();
    if (prompt.isEmpty || _assistantResponding) return;
    final placeholderTime = DateTime.now();
    setState(() {
      _assistantResponding = true;
      _aiMessages.insert(
        0,
        WorkspaceAiMessage(
          role: 'assistant',
          text: _containsArabic(prompt)
              ? 'جاري تجهيز الإجابة...'
              : 'Building the answer...',
          createdAt: placeholderTime,
        ),
      );
      _aiMessages.insert(
        0,
        WorkspaceAiMessage(
          role: 'trainee',
          text: prompt,
          createdAt: DateTime.now(),
        ),
      );
      _aiPrompt.clear();
    });
    unawaited(_persistAiMessages());
    _addSessionEvent('Workspace assistant used', prompt);

    try {
      final answer = await _buildAiAnswer(prompt);
      if (!mounted) return;
      setState(() {
        final index = _aiMessages.indexWhere((message) =>
            message.role == 'assistant' &&
            message.createdAt == placeholderTime);
        if (index >= 0) {
          _aiMessages[index] = _aiMessages[index].copyWith(text: answer);
        } else {
          _aiMessages.insert(
            0,
            WorkspaceAiMessage(
              role: 'assistant',
              text: answer,
              createdAt: DateTime.now(),
            ),
          );
        }
        _assistantResponding = false;
      });
      unawaited(_persistAiMessages());
    } catch (_) {
      if (!mounted) return;
      setState(() {
        final index = _aiMessages.indexWhere((message) =>
            message.role == 'assistant' &&
            message.createdAt == placeholderTime);
        final fallback = _containsArabic(prompt)
            ? 'تعذر الحصول على إجابة من السيرفر. أعد المحاولة أو أرسل السؤال مع الكود أو رسالة الخطأ.'
            : 'Could not get an answer from the server. Try again or include the code and exact error.';
        if (index >= 0) {
          _aiMessages[index] = _aiMessages[index].copyWith(text: fallback);
        }
        _assistantResponding = false;
      });
      unawaited(_persistAiMessages());
    }
  }

  void _toggleSessionRecording() {
    setState(() => _recordingSession = !_recordingSession);
    _addSessionEvent(
      _recordingSession
          ? 'Session recording started'
          : 'Session recording stopped',
      _recordingSession
          ? 'Chat, code actions, terminal events, and review moments are being tracked in the timeline.'
          : 'Session timeline is ready for replay review.',
    );
  }

  void _runAutoEvaluation() {
    final tasks = _workspace?['tasks'] as List<dynamic>? ?? [];
    final submissions =
        _taskDetails?['submissions'] as List<dynamic>? ?? const [];
    final openReviews =
        _reviewComments.where((item) => item.status != 'resolved').length;
    final base = 60 + (submissions.isNotEmpty ? 18 : 0) + (tasks.length * 2);
    final score = (base - openReviews * 7).clamp(0, 100).toInt();
    setState(() {
      _autoEvaluationScore = score;
      _autoEvaluationStatus = score >= 85
          ? 'Strong submission'
          : score >= 65
              ? 'Needs trainer review'
              : 'Needs changes before approval';
    });
    _addSessionEvent(
        'Auto evaluation', 'Score $score - $_autoEvaluationStatus');
  }

  void _answerQuiz(String answer) {
    setState(() {
      _selectedQuizAnswer = answer;
      _quizScore =
          answer == 'Use controller, model, route, and validation' ? 100 : 40;
    });
    _addSessionEvent('Quiz answered', '$answer ($_quizScore%)');
  }

  void _saveWorkspaceNote() {
    final title = _noteTitle.text.trim();
    final body = _noteBody.text.trim();
    if (title.isEmpty && body.isEmpty) return;
    final note = WorkspaceNote(
      title: title.isEmpty ? 'Untitled note' : title,
      body: body,
      createdAt: DateTime.now(),
      linkedTaskTitle: '${_taskDetails?['task']?['title'] ?? 'Workspace'}',
      author: widget.session.user.fullName,
    );
    setState(() {
      _workspaceNotes.insert(0, note);
      _noteTitle.clear();
      _noteBody.clear();
    });
    unawaited(_persistWorkspaceNote(note));
    _addSessionEvent(
      'Workspace note saved',
      title.isEmpty ? 'Untitled note' : title,
      eventType: 'note',
    );
  }

  void _runGitAction(String action) {
    final repo = _gitRepository.text.trim();
    setState(() {
      _gitOutput = switch (action) {
        'clone' => repo.isEmpty
            ? 'Paste a repository URL first.'
            : 'Prepared clone command: git clone $repo',
        'status' => 'Run in Code Terminal: git status',
        'commit' =>
          'Run in Code Terminal: git add . && git commit -m "training update"',
        'pull' => 'Run in Code Terminal: git pull',
        'push' => 'Run in Code Terminal: git push',
        'branch' => 'Run in Code Terminal: git checkout -b trainee-work',
        _ => 'Unknown Git action',
      };
    });
    _addSessionEvent('Git action', _gitOutput);
  }

  void _runDebuggerPlan() {
    setState(() {
      _debuggerStatus =
          'Debugger plan ready: add breakpoint near failing function, run tests, inspect variables, then step over async/API boundaries.';
    });
    _addSessionEvent('Debugger plan generated', _debuggerStatus);
  }

  void _generateSmartNotification() {
    final tasks = _workspace?['tasks'] as List<dynamic>? ?? [];
    final overdue = tasks.where((item) {
      final due = _parseDueAt(item['due_at']);
      return due != null &&
          due.isBefore(DateTime.now()) &&
          item['status'] != 'done';
    }).length;
    final openReviews =
        _reviewComments.where((item) => item.status != 'resolved').length;
    setState(() {
      if (overdue > 0) {
        _smartNotification =
            'Ù‡Ù†Ø§Ùƒ $overdue ØªØ³Ù„ÙŠÙ… Ù…ØªØ£Ø®Ø± ÙŠØ­ØªØ§Ø¬ Ù…ØªØ§Ø¨Ø¹Ø©.';
      } else if (openReviews > 0) {
        _smartNotification =
            'ÙŠÙˆØ¬Ø¯ $openReviews ØªØ¹Ù„ÙŠÙ‚ Review Ù…ÙØªÙˆØ­ Ø¹Ù„Ù‰ Ø§Ù„ÙƒÙˆØ¯.';
      } else {
        _smartNotification =
            'Ø§Ù„Ù…ØªØ¯Ø±Ø¨ Ø¶Ù…Ù† Ø§Ù„Ù…Ø³Ø§Ø±. Ø±Ø§Ù‚Ø¨ Ø§Ù„Ù†Ø´Ø§Ø· Ø¥Ø°Ø§ Ø¨Ù‚ÙŠ Offline Ø®Ù„Ø§Ù„ ÙˆÙ‚Øª Ø§Ù„ØªØ¯Ø±ÙŠØ¨.';
      }
    });
    _addSessionEvent('Smart notification', _smartNotification);
  }

  Map<String, dynamic>? get _selectedTraineePresence {
    final trainee = _workspace?['trainee'];
    if (trainee is Map<String, dynamic>) return trainee;
    return null;
  }

  Widget _buildWorkspaceTitle() {
    final title = _isTrainer ? 'Trainer Workspace' : 'Trainee Workspace';
    final trainee = _selectedTraineePresence;
    final showPresence =
        _isTrainer && trainee != null && _selectedTraineeId != null;

    return Row(
      children: [
        Flexible(child: Text(title, overflow: TextOverflow.ellipsis)),
        if (showPresence) ...[
          const SizedBox(width: 12),
          _PresenceBadge(
            online: _truthy(trainee['is_desktop_online']),
            label: _truthy(trainee['is_desktop_online'])
                ? 'Trainee online'
                : 'Trainee offline',
            detail: _lastSeenLabel(trainee['desktop_last_seen_at']),
          ),
        ],
      ],
    );
  }

  Widget _buildNoTrainerSelectionState({
    required String title,
    required String subtitle,
    required IconData icon,
  }) {
    return ListView(
      padding: const EdgeInsets.all(24),
      children: [
        _SectionHeaderCard(
          title: title,
          subtitle: subtitle,
          icon: icon,
          startColor: _accentColor,
          endColor: _accentColorDark,
        ),
        const SizedBox(height: 16),
        Card(
          child: Padding(
            padding: const EdgeInsets.all(18),
            child: Text(
              'This trainer account does not currently have any trainee assigned in the desktop workspace.',
              style: Theme.of(context).textTheme.bodyLarge,
            ),
          ),
        ),
      ],
    );
  }

  Widget _buildTaskMiniList(List<dynamic> tasks) {
    final ordered = [...tasks]..sort((a, b) {
        final aDue = _parseDueAt(a['due_at']);
        final bDue = _parseDueAt(b['due_at']);
        if (aDue == null && bDue == null) return 0;
        if (aDue == null) return 1;
        if (bDue == null) return -1;
        return aDue.compareTo(bDue);
      });

    return Card(
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text('Task timeline',
                style: Theme.of(context).textTheme.titleMedium),
            const SizedBox(height: 8),
            if (ordered.isEmpty)
              const Text('No tasks yet.')
            else
              for (final item in ordered.take(5))
                ListTile(
                  contentPadding: EdgeInsets.zero,
                  leading: CircleAvatar(
                    backgroundColor: _accentSurface,
                    foregroundColor: _accentColorDark,
                    child: const Icon(Icons.assignment_turned_in_outlined,
                        size: 18),
                  ),
                  title: Text('${item['title']}'),
                  subtitle: Text(_timeLeftLabel(item['due_at'])),
                  trailing: _StatusBadge(label: '${item['status'] ?? 'todo'}'),
                ),
          ],
        ),
      ),
    );
  }

  Widget _buildDesktopSidebar(List<(String, IconData, int)> navigationItems) {
    final isDark = _isDark;
    final primaryColor = Theme.of(context).colorScheme.primary;
    final textTheme = Theme.of(context).textTheme;

    return Container(
      width: 270,
      decoration: BoxDecoration(
        color: isDark ? const Color(0xFF0F172A) : const Color(0xFFFFFFFF),
        border: Border(
          right: BorderSide(
            color: isDark ? const Color(0xFF1E293B) : const Color(0xFFE2E8F0),
            width: 1,
          ),
        ),
      ),
      child: Column(
        children: [
          // Branding Header
          Container(
            padding: const EdgeInsets.symmetric(horizontal: 24, vertical: 28),
            child: Row(
              children: [
                Container(
                  padding: const EdgeInsets.all(8),
                  decoration: BoxDecoration(
                    gradient: LinearGradient(
                      colors: [primaryColor, primaryColor.withOpacity(0.6)],
                      begin: Alignment.topLeft,
                      end: Alignment.bottomRight,
                    ),
                    borderRadius: BorderRadius.circular(12),
                  ),
                  child: const Icon(
                    Icons.bubble_chart_rounded,
                    color: Colors.white,
                    size: 24,
                  ),
                ),
                const SizedBox(width: 14),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        'INTERNOVA',
                        style: textTheme.titleMedium?.copyWith(
                          fontWeight: FontWeight.w900,
                          letterSpacing: 1.2,
                          color:
                              isDark ? Colors.white : const Color(0xFF1F2937),
                        ),
                      ),
                      Text(
                        'DESKTOP PLATFORM',
                        style: textTheme.bodySmall?.copyWith(
                          fontSize: 9,
                          fontWeight: FontWeight.w700,
                          color: isDark
                              ? const Color(0xFF64748B)
                              : const Color(0xFF94A3B8),
                          letterSpacing: 0.5,
                        ),
                      ),
                    ],
                  ),
                ),
              ],
            ),
          ),

          // Trainee Switcher Dropdown (If Trainer)
          if (_isTrainer) ...[
            Padding(
              padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 8),
              child: _buildSidebarTraineeSelector(),
            ),
            const SizedBox(height: 12),
          ],

          // Navigation Links
          Expanded(
            child: ListView.builder(
              itemCount: navigationItems.length,
              padding: const EdgeInsets.symmetric(horizontal: 12),
              itemBuilder: (context, index) {
                final item = navigationItems[index];
                final isSelected = _activeTabIndex == item.$3;

                return Padding(
                  padding: const EdgeInsets.symmetric(vertical: 2),
                  child: InkWell(
                    onTap: () {
                      _switchToTab(item.$3);
                    },
                    borderRadius: BorderRadius.circular(12),
                    child: AnimatedContainer(
                      duration: const Duration(milliseconds: 150),
                      padding: const EdgeInsets.symmetric(
                          horizontal: 16, vertical: 12),
                      decoration: BoxDecoration(
                        color: isSelected
                            ? primaryColor.withOpacity(isDark ? 0.15 : 0.08)
                            : Colors.transparent,
                        borderRadius: BorderRadius.circular(12),
                      ),
                      child: Row(
                        children: [
                          Icon(
                            item.$2,
                            color: isSelected
                                ? primaryColor
                                : (isDark
                                    ? const Color(0xFF94A3B8)
                                    : const Color(0xFF64748B)),
                            size: 20,
                          ),
                          const SizedBox(width: 16),
                          Expanded(
                            child: Text(
                              item.$1,
                              style: TextStyle(
                                color: isSelected
                                    ? (isDark ? Colors.white : primaryColor)
                                    : (isDark
                                        ? const Color(0xFFCBD5E1)
                                        : const Color(0xFF334155)),
                                fontWeight: isSelected
                                    ? FontWeight.w700
                                    : FontWeight.w500,
                                fontSize: 14,
                              ),
                            ),
                          ),
                          if (isSelected)
                            Container(
                              width: 6,
                              height: 6,
                              decoration: BoxDecoration(
                                shape: BoxShape.circle,
                                color: primaryColor,
                              ),
                            ),
                        ],
                      ),
                    ),
                  ),
                );
              },
            ),
          ),

          // Theme Selector & Profile Section at the Bottom
          Container(
            padding: const EdgeInsets.all(16),
            decoration: BoxDecoration(
              border: Border(
                top: BorderSide(
                  color: isDark
                      ? const Color(0xFF1E293B)
                      : const Color(0xFFE2E8F0),
                  width: 1,
                ),
              ),
            ),
            child: Column(
              children: [
                // Theme Toggle and Refresh Buttons row
                Row(
                  mainAxisAlignment: MainAxisAlignment.spaceBetween,
                  children: [
                    IconButton(
                      tooltip: 'Toggle Theme',
                      icon: Icon(
                        isDark
                            ? Icons.light_mode_rounded
                            : Icons.dark_mode_rounded,
                        color: isDark
                            ? const Color(0xFFFFB74D)
                            : const Color(0xFF475569),
                      ),
                      onPressed: () {
                        InternovaApp.of(context)?.toggleThemeMode();
                      },
                    ),
                    IconButton(
                      tooltip: 'Refresh Data',
                      icon: Icon(
                        Icons.refresh_rounded,
                        color: isDark
                            ? const Color(0xFF94A3B8)
                            : const Color(0xFF475569),
                      ),
                      onPressed:
                          _loading ? null : () => _load(_selectedTraineeId),
                    ),
                  ],
                ),
                const SizedBox(height: 12),

                // Profile & Logout Card
                Container(
                  padding: const EdgeInsets.all(12),
                  decoration: BoxDecoration(
                    color: isDark
                        ? const Color(0xFF1E293B)
                        : const Color(0xFFF8FAFC),
                    borderRadius: BorderRadius.circular(16),
                    border: Border.all(
                      color: isDark
                          ? const Color(0xFF334155)
                          : const Color(0xFFE2E8F0),
                    ),
                  ),
                  child: Row(
                    children: [
                      CircleAvatar(
                        radius: 18,
                        backgroundColor: primaryColor,
                        child: Text(
                          widget.session.user.fullName.isNotEmpty
                              ? widget.session.user.fullName
                                  .substring(0, 1)
                                  .toUpperCase()
                              : 'U',
                          style: const TextStyle(
                            color: Colors.white,
                            fontWeight: FontWeight.bold,
                            fontSize: 14,
                          ),
                        ),
                      ),
                      const SizedBox(width: 10),
                      Expanded(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text(
                              _cleanDisplayName(widget.session.user.fullName),
                              maxLines: 1,
                              overflow: TextOverflow.ellipsis,
                              style: TextStyle(
                                fontWeight: FontWeight.bold,
                                fontSize: 12,
                                color: isDark
                                    ? Colors.white
                                    : const Color(0xFF1F2937),
                              ),
                            ),
                            Text(
                              _isTrainer ? 'Trainer' : 'Trainee',
                              style: TextStyle(
                                fontSize: 9,
                                fontWeight: FontWeight.w800,
                                color: primaryColor,
                              ),
                            ),
                          ],
                        ),
                      ),
                      const SizedBox(width: 4),
                      IconButton(
                        padding: EdgeInsets.zero,
                        constraints: const BoxConstraints(),
                        icon: const Icon(Icons.logout_rounded,
                            size: 18, color: Colors.redAccent),
                        onPressed: widget.onLogout,
                        tooltip: 'Logout',
                      ),
                    ],
                  ),
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildSidebarTraineeSelector() {
    final isDark = _isDark;
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 4),
      decoration: BoxDecoration(
        color: isDark ? const Color(0xFF1E293B) : const Color(0xFFF1F5F9),
        borderRadius: BorderRadius.circular(12),
        border: Border.all(
          color: isDark ? const Color(0xFF334155) : const Color(0xFFE2E8F0),
        ),
      ),
      child: DropdownButtonHideUnderline(
        child: DropdownButton<int>(
          value: _selectedTraineeId,
          isExpanded: true,
          dropdownColor:
              isDark ? const Color(0xFF1E293B) : const Color(0xFFFFFFFF),
          icon: const Icon(Icons.keyboard_arrow_down_rounded, size: 20),
          style: TextStyle(
            color: isDark ? Colors.white : const Color(0xFF1F2937),
            fontWeight: FontWeight.w600,
            fontSize: 13,
          ),
          items: [
            for (final trainee in _trainees)
              DropdownMenuItem<int>(
                value: trainee['trainee_id'] as int?,
                child: Text(
                  _cleanDisplayName('${trainee['trainee_name'] ?? 'Trainee'}'),
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                ),
              ),
          ],
          onChanged: (id) {
            if (id != null) {
              setState(() {
                _selectedTraineeId = id;
              });
              _load(id);
            }
          },
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final isCodeTab = _activeTabIndex == 4;
    final tabs = <Tab>[
      const Tab(text: 'Overview'),
      const Tab(text: 'Chat'),
      const Tab(text: 'Work'),
      const Tab(text: 'Reports'),
      const Tab(text: 'Code'),
      const Tab(text: 'Mentor'),
    ];
    final tabViews = <Widget>[
      _buildOverview(),
      _buildChat(),
      _buildWorkPage(),
      _buildReportsPage(),
      _buildCodeHubPage(),
      _buildMentorPage(),
    ];

    final bool isDesktop = MediaQuery.of(context).size.width >= 960;

    final navigationItems = <(String, IconData, int)>[
      ('Overview', Icons.dashboard_outlined, 0),
      ('Chat', Icons.chat_bubble_outline_rounded, 1),
      ('Work', Icons.assignment_outlined, 2),
      ('Reports', Icons.description_outlined, 3),
      ('Code', Icons.code_rounded, 4),
      ('Mentor', Icons.psychology_outlined, 5),
    ];

    Widget bodyView;
    if (_loading) {
      bodyView = const Center(child: CircularProgressIndicator());
    } else if (_error != null) {
      bodyView = Center(child: Text(_error!));
    } else {
      bodyView = tabViews[_activeTabIndex];
    }

    final mainScaffold = isDesktop
        ? Scaffold(
            body: Row(
              children: [
                _buildDesktopSidebar(navigationItems),
                Expanded(
                  child: AnimatedSwitcher(
                    duration: const Duration(milliseconds: 200),
                    child: KeyedSubtree(
                      key: ValueKey<int>(_activeTabIndex),
                      child: bodyView,
                    ),
                  ),
                ),
              ],
            ),
          )
        : DefaultTabController(
            length: tabs.length,
            initialIndex: _activeTabIndex,
            child: Scaffold(
              appBar: AppBar(
                toolbarHeight: isCodeTab ? 0 : kToolbarHeight,
                title: isCodeTab ? null : _buildWorkspaceTitle(),
                actions: isCodeTab
                    ? const []
                    : [
                        if (_isTrainer && _trainees.isNotEmpty)
                          PopupMenuButton<int>(
                            icon: const Icon(Icons.people_alt_outlined),
                            tooltip: 'Switch Trainee',
                            onSelected: (id) {
                              setState(() {
                                _selectedTraineeId = id;
                              });
                              _load(id);
                            },
                            itemBuilder: (context) => [
                              for (final trainee in _trainees)
                                PopupMenuItem<int>(
                                  value: trainee['trainee_id'] as int?,
                                  child: Text(_cleanDisplayName(
                                      '${trainee['trainee_name'] ?? 'Trainee'}')),
                                ),
                            ],
                          ),
                        IconButton(
                          icon: const Icon(Icons.refresh_rounded),
                          tooltip: 'Refresh',
                          onPressed:
                              _loading ? null : () => _load(_selectedTraineeId),
                        ),
                        IconButton(
                          icon: const Icon(Icons.logout_rounded),
                          tooltip: 'Logout',
                          onPressed: widget.onLogout,
                        ),
                      ],
                bottom: TabBar(
                  isScrollable: true,
                  onTap: _switchToTab,
                  tabs: tabs,
                ),
              ),
              body: _loading
                  ? const Center(child: CircularProgressIndicator())
                  : _error != null
                      ? Center(child: Text(_error!))
                      : TabBarView(
                          children: tabViews,
                        ),
            ),
          );

    return MouseRegion(
      onHover: (_) => _recordLocalActivity(),
      child: Listener(
        behavior: HitTestBehavior.translucent,
        onPointerDown: (_) => _recordLocalActivity(),
        onPointerMove: (_) => _recordLocalActivity(),
        onPointerSignal: (_) => _recordLocalActivity(),
        child: Stack(
          children: [
            Positioned.fill(child: mainScaffold),
          ],
        ),
      ),
    );
  }

  Widget _buildOverview() {
    if (_isTrainer && !_hasTrainerSelection) {
      return _buildNoTrainerSelectionState(
        title: 'Trainer Workspace',
        subtitle:
            'Assign a trainee first, then tasks, attendance, schedule, and meetings will appear here.',
        icon: Icons.groups_2_outlined,
      );
    }
    final meetings = (_workspace?['meetings'] as List<dynamic>? ?? []);
    final attendance = (_workspace?['attendance'] as List<dynamic>? ?? []);
    final resources = (_workspace?['resources'] as List<dynamic>? ?? []);
    final announcements =
        (_workspace?['announcements'] as List<dynamic>? ?? []);
    final tasks = (_workspace?['tasks'] as List<dynamic>? ?? []);
    final hoursSummary =
        _workspace?['hoursSummary'] as Map<String, dynamic>? ?? const {};
    final hours = hoursSummary['totalHours'] ?? 0;
    final totalMinutes = _intFromApi(hoursSummary['totalMinutes']) ?? 0;
    final attendedDays = _intFromApi(hoursSummary['attendedDays']) ?? 0;
    final markedDays = _intFromApi(hoursSummary['markedDays']) ?? 0;
    final todayAttendance = _workspace?['todayAttendance'];
    final todayMarked = todayAttendance != null;
    final todayPresent =
        todayAttendance != null && todayAttendance['attended'] == 1;
    final todayWorkedHours = todayAttendance == null
        ? '0 h'
        : _formatWorkedHours(todayAttendance['worked_minutes']);
    final todayStatusLabel = !todayMarked
        ? 'Not marked yet'
        : (todayPresent ? 'Marked today' : 'Marked as absent');
    final todayStatusColor = _todayAttendanceStatusColor(
      todayMarked: todayMarked,
      todayPresent: todayPresent,
    );
    if (!_todayAttendanceHoursFocus.hasFocus) {
      final suggestedHours = _hoursInputFromWorkedMinutes(
        todayAttendance?['worked_minutes'],
      );
      if (_todayAttendanceHours.text != suggestedHours) {
        _todayAttendanceHours.text = suggestedHours;
      }
    }
    final partnerName = _isTrainer
        ? _workspace?['trainee']?['full_name']
        : _workspace?['assignment']?['trainer_name'];
    final partnerDisplayName = _cleanDisplayName('${partnerName ?? ''}');
    final partnerOnline = _truthy(_workspace?['trainee']?['is_desktop_online']);
    final partnerLastSeen = _workspace?['trainee']?['desktop_last_seen_at'];
    final activeMeetings = meetings
        .where((item) {
          final status = _meetingStatusLabel(item);
          return status == 'Pending' || status == 'In Progress';
        })
        .take(5)
        .toList();
    final recordedMeetings =
        meetings.where((item) => _meetingHasRecordings(item)).take(5).toList();
    return ListView(
      padding: const EdgeInsets.all(24),
      children: [
        if (_isTrainer)
          _SectionHeaderCard(
            title: _selectedTraineeName,
            subtitle:
                'Everything in this workspace is now for this trainee only: tasks, weekly time, break hours, attendance, and meetings.',
            icon: Icons.person_pin_circle_outlined,
            startColor: _accentColor,
            endColor: _accentColorDark,
          ),
        if (_isTrainer) const SizedBox(height: 16),
        Wrap(
          spacing: 12,
          runSpacing: 12,
          children: [
            _StatCard(_isTrainer ? 'Trainee' : 'Trainer', partnerDisplayName),
            if (_isTrainer)
              _StatCard(
                'Status',
                partnerOnline ? 'Online' : 'Offline',
                subtitle: _lastSeenLabel(partnerLastSeen),
              ),
            _StatCard('Tasks',
                '${(_workspace?['tasks'] as List<dynamic>? ?? []).length}'),
            _StatCard('Resources', '${resources.length}'),
            _StatCard('Feed', '${announcements.length}'),
            _StatCard('Meetings', '${meetings.length}'),
            _StatCard('Hours', '$hours'),
          ],
        ),
        const SizedBox(height: 16),
        Card(
          child: Padding(
            padding: const EdgeInsets.all(16),
            child: Wrap(
              spacing: 16,
              runSpacing: 16,
              crossAxisAlignment: WrapCrossAlignment.center,
              children: [
                SizedBox(
                  width: 420,
                  child: _isTrainer
                      ? Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text(
                              'Today Attendance',
                              style: Theme.of(context).textTheme.titleMedium,
                            ),
                            const SizedBox(height: 6),
                            Text(
                              todayMarked && todayPresent
                                  ? 'Attendance added successfully for today.'
                                  : todayMarked
                                      ? 'Attendance was saved for today.'
                                      : 'Add hours, then press Present Today.',
                              style: TextStyle(
                                color: _isDark
                                    ? const Color(0xFF94A3B8)
                                    : const Color(0xFF64748B),
                              ),
                            ),
                            const SizedBox(height: 10),
                            Container(
                              width: double.infinity,
                              padding: const EdgeInsets.all(14),
                              decoration: BoxDecoration(
                                color: _softSurface,
                                borderRadius: BorderRadius.circular(16),
                                border: Border.all(color: _borderColor),
                              ),
                              child: Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                                  Text(
                                    todayStatusLabel,
                                    style: Theme.of(context)
                                        .textTheme
                                        .titleMedium
                                        ?.copyWith(
                                          fontWeight: FontWeight.w800,
                                          color: todayStatusColor,
                                        ),
                                  ),
                                  const SizedBox(height: 4),
                                  Text(
                                    todayMarked && todayPresent
                                        ? 'Added hours: $todayWorkedHours'
                                        : 'Today hours: $todayWorkedHours',
                                  ),
                                  const SizedBox(height: 12),
                                  SizedBox(
                                    width: 180,
                                    child: TextField(
                                      controller: _todayAttendanceHours,
                                      focusNode: _todayAttendanceHoursFocus,
                                      keyboardType:
                                          const TextInputType.numberWithOptions(
                                        decimal: true,
                                      ),
                                      decoration: const InputDecoration(
                                        labelText: 'Hours today',
                                        hintText: 'e.g. 5 or 5.5',
                                        isDense: true,
                                      ),
                                    ),
                                  ),
                                  const SizedBox(height: 12),
                                  Wrap(
                                    spacing: 10,
                                    runSpacing: 10,
                                    children: [
                                      if (!todayMarked || !todayPresent) ...[
                                        FilledButton.icon(
                                          onPressed: _savingTodayAttendance
                                              ? null
                                              : () => _markTodayAttendanceQuick(
                                                  true),
                                          icon: const Icon(
                                              Icons.check_circle_outline),
                                          label: const Text('Present Today'),
                                        ),
                                      ] else ...[
                                        FilledButton.icon(
                                          onPressed: _savingTodayAttendance
                                              ? null
                                              : () => _markTodayAttendanceQuick(
                                                  true),
                                          icon: const Icon(Icons.edit_outlined),
                                          label: const Text('Update Today'),
                                        ),
                                        OutlinedButton.icon(
                                          onPressed: _savingTodayAttendance
                                              ? null
                                              : _clearTodayAttendanceQuick,
                                          icon:
                                              const Icon(Icons.delete_outline),
                                          label: const Text('Delete Mark'),
                                        ),
                                      ],
                                      if (_savingTodayAttendance)
                                        const SizedBox(
                                          width: 18,
                                          height: 18,
                                          child: CircularProgressIndicator(
                                            strokeWidth: 2,
                                          ),
                                        ),
                                    ],
                                  ),
                                ],
                              ),
                            ),
                          ],
                        )
                      : const SizedBox.shrink(),
                ),
                if (_isTrainer)
                  Container(
                    constraints: const BoxConstraints(minWidth: 280),
                    padding: const EdgeInsets.all(16),
                    decoration: BoxDecoration(
                      color: _accentSurface,
                      borderRadius: BorderRadius.circular(18),
                      border: Border.all(color: _borderColor),
                    ),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          'Training Hours Completed',
                          style:
                              Theme.of(context).textTheme.titleMedium?.copyWith(
                                    fontWeight: FontWeight.w800,
                                  ),
                        ),
                        const SizedBox(height: 8),
                        Text(
                          '$hours',
                          style: Theme.of(context)
                              .textTheme
                              .headlineMedium
                              ?.copyWith(
                                fontWeight: FontWeight.w900,
                                color: _accentColorDark,
                              ),
                        ),
                        const SizedBox(height: 8),
                        Text(
                          'Total minutes: $totalMinutes',
                          style: TextStyle(
                            color: _isDark
                                ? const Color(0xFFCBD5E1)
                                : const Color(0xFF475569),
                          ),
                        ),
                        const SizedBox(height: 4),
                        Text(
                          'Attendance records: $markedDays',
                          style: TextStyle(
                            color: _isDark
                                ? const Color(0xFFCBD5E1)
                                : const Color(0xFF475569),
                          ),
                        ),
                        const SizedBox(height: 4),
                        Text(
                          'Present days: $attendedDays',
                          style: TextStyle(
                            color: _isDark
                                ? const Color(0xFFCBD5E1)
                                : const Color(0xFF475569),
                          ),
                        ),
                      ],
                    ),
                  ),
              ],
            ),
          ),
        ),
        const SizedBox(height: 16),
        _buildTaskMiniList(tasks),
        const SizedBox(height: 16),
        Card(
          child: Padding(
            padding: const EdgeInsets.all(16),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text('Upcoming Meetings',
                    style: Theme.of(context).textTheme.titleMedium),
                const SizedBox(height: 12),
                if (activeMeetings.isEmpty)
                  Text(
                    'No pending meetings right now.',
                    style: TextStyle(
                      color: _isDark
                          ? const Color(0xFF94A3B8)
                          : const Color(0xFF64748B),
                    ),
                  ),
                for (final item in activeMeetings)
                  Padding(
                    padding: const EdgeInsets.only(bottom: 10),
                    child: Material(
                      color: Colors.transparent,
                      child: InkWell(
                        borderRadius: BorderRadius.circular(18),
                        onTap: () => _joinMeetingInApp(item),
                        child: Ink(
                          padding: const EdgeInsets.all(14),
                          decoration: BoxDecoration(
                            color: _softSurface,
                            borderRadius: BorderRadius.circular(18),
                            border: Border.all(color: _borderColor),
                          ),
                          child: Column(
                            children: [
                              Row(
                                children: [
                                  Container(
                                    width: 44,
                                    height: 44,
                                    decoration: BoxDecoration(
                                      color: _accentSurface,
                                      borderRadius: BorderRadius.circular(14),
                                    ),
                                    child: Icon(
                                      Icons.videocam_outlined,
                                      color: _accentColorDark,
                                    ),
                                  ),
                                  const SizedBox(width: 12),
                                  Expanded(
                                    child: Column(
                                      crossAxisAlignment:
                                          CrossAxisAlignment.start,
                                      children: [
                                        Text(
                                          '${item['title'] ?? item['subject'] ?? 'Meeting'}',
                                          style: const TextStyle(
                                            fontWeight: FontWeight.w700,
                                          ),
                                        ),
                                        const SizedBox(height: 4),
                                        Text(
                                          _formatMeetingDateTime(item),
                                          style: TextStyle(
                                            color: _isDark
                                                ? const Color(0xFF94A3B8)
                                                : const Color(0xFF64748B),
                                          ),
                                        ),
                                        const SizedBox(height: 2),
                                        Text(
                                          'Duration ${item['duration_minutes'] ?? 30} minutes',
                                          style: TextStyle(
                                            color: _isDark
                                                ? const Color(0xFF94A3B8)
                                                : const Color(0xFF64748B),
                                          ),
                                        ),
                                      ],
                                    ),
                                  ),
                                  const SizedBox(width: 12),
                                  _MeetingStatusChip(
                                    label: _meetingStatusLabel(item),
                                    color: _meetingStatusColor(
                                        _meetingStatusLabel(item)),
                                    background: _meetingStatusBackground(
                                      _meetingStatusLabel(item),
                                    ),
                                  ),
                                ],
                              ),
                              if (_meetingStatusLabel(item) == 'Done' &&
                                  _meetingHasRecordings(item)) ...[
                                const SizedBox(height: 10),
                                Align(
                                  alignment: Alignment.centerRight,
                                  child: OutlinedButton.icon(
                                    onPressed: () =>
                                        _showMeetingRecordings(item),
                                    icon: const Icon(
                                        Icons.video_library_outlined),
                                    label: Text(
                                      'Recordings ${_meetingRecordings(item).length}',
                                    ),
                                  ),
                                ),
                              ],
                            ],
                          ),
                        ),
                      ),
                    ),
                  ),
                if (recordedMeetings.isNotEmpty) ...[
                  const SizedBox(height: 18),
                  Text('Meeting Recordings',
                      style: Theme.of(context).textTheme.titleMedium),
                  const SizedBox(height: 12),
                  for (final item in recordedMeetings)
                    Padding(
                      padding: const EdgeInsets.only(bottom: 10),
                      child: Container(
                        padding: const EdgeInsets.all(14),
                        decoration: BoxDecoration(
                          color: _softSurface,
                          borderRadius: BorderRadius.circular(18),
                          border: Border.all(color: _borderColor),
                        ),
                        child: Row(
                          children: [
                            Container(
                              width: 44,
                              height: 44,
                              decoration: BoxDecoration(
                                color: _accentSurface,
                                borderRadius: BorderRadius.circular(14),
                              ),
                              child: Icon(
                                Icons.video_library_outlined,
                                color: _accentColorDark,
                              ),
                            ),
                            const SizedBox(width: 12),
                            Expanded(
                              child: Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                                  Text(
                                    '${item['title'] ?? item['subject'] ?? 'Meeting'}',
                                    style: const TextStyle(
                                      fontWeight: FontWeight.w700,
                                    ),
                                  ),
                                  const SizedBox(height: 4),
                                  Text(
                                    _formatMeetingDateTime(item),
                                    style: TextStyle(
                                      color: _isDark
                                          ? const Color(0xFF94A3B8)
                                          : const Color(0xFF64748B),
                                    ),
                                  ),
                                  const SizedBox(height: 2),
                                  Text(
                                    'Recordings ${_meetingRecordings(item).length}',
                                    style: TextStyle(
                                      color: _isDark
                                          ? const Color(0xFF94A3B8)
                                          : const Color(0xFF64748B),
                                    ),
                                  ),
                                ],
                              ),
                            ),
                            const SizedBox(width: 12),
                            OutlinedButton.icon(
                              onPressed: () => _showMeetingRecordings(item),
                              icon: const Icon(Icons.play_circle_outline),
                              label: const Text('Open'),
                            ),
                          ],
                        ),
                      ),
                    ),
                ],
              ],
            ),
          ),
        ),
        const SizedBox(height: 16),
        Card(
          child: Padding(
            padding: const EdgeInsets.all(16),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text('Recent Attendance',
                    style: Theme.of(context).textTheme.titleMedium),
                const SizedBox(height: 12),
                for (final item in attendance.take(7))
                  ListTile(
                    contentPadding: EdgeInsets.zero,
                    title: Text(
                      _normalizeAttendanceDate(item['attendance_date']),
                    ),
                    subtitle:
                        Text(item['attended'] == 1 ? 'Present' : 'Absent'),
                    trailing: Text('${(item['worked_minutes'] ?? 0) / 60} h'),
                  ),
              ],
            ),
          ),
        ),
      ],
    );
  }

  Widget _buildChat() {
    if (_isTrainer && !_hasTrainerSelection) {
      return _buildNoTrainerSelectionState(
        title: 'Trainer Chat',
        subtitle:
            'Direct trainer-to-trainee chat appears here after assigning a trainee.',
        icon: Icons.chat_bubble_outline_rounded,
      );
    }
    return Padding(
      padding: const EdgeInsets.all(24),
      child: Column(
        children: [
          if (_conversationMeta != null)
            Padding(
              padding: const EdgeInsets.only(bottom: 12),
              child: _SectionHeaderCard(
                title: _chatPartnerName,
                subtitle: _conversationPresenceLabel.isEmpty
                    ? 'Direct chat'
                    : _conversationPresenceLabel,
                icon: _truthy(_conversationMeta?['is_online'])
                    ? Icons.circle_rounded
                    : Icons.schedule_rounded,
                startColor: _accentColor,
                endColor: _accentColorDark,
              ),
            ),
          Align(
            alignment: Alignment.centerLeft,
            child: FilledButton.icon(
              onPressed: _conversationId == null ? null : _startRing,
              icon: const Icon(Icons.call_rounded),
              label: const Text('Start Call'),
            ),
          ),
          const SizedBox(height: 10),
          if (_hasConversationCallStatus)
            Padding(
              padding: const EdgeInsets.only(bottom: 12),
              child: Material(
                color: Colors.transparent,
                child: InkWell(
                  borderRadius: BorderRadius.circular(18),
                  onTap: _openCallOverlay,
                  child: Ink(
                    padding: const EdgeInsets.symmetric(
                      horizontal: 16,
                      vertical: 14,
                    ),
                    decoration: BoxDecoration(
                      color: _accentSurface,
                      borderRadius: BorderRadius.circular(18),
                      border: Border.all(color: _borderColor),
                    ),
                    child: Row(
                      children: [
                        Container(
                          width: 42,
                          height: 42,
                          decoration: BoxDecoration(
                            color: _accentColor.withOpacity(0.14),
                            borderRadius: BorderRadius.circular(14),
                          ),
                          child: Icon(
                            Icons.call_rounded,
                            color: _accentColorDark,
                          ),
                        ),
                        const SizedBox(width: 12),
                        Expanded(
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            mainAxisSize: MainAxisSize.min,
                            children: [
                              Text(
                                _conversationCallStatusLabel,
                                style: const TextStyle(
                                  fontWeight: FontWeight.w700,
                                ),
                              ),
                              const SizedBox(height: 2),
                              Text(
                                'Tap to open the current call screen',
                                style: TextStyle(
                                  color: _isDark
                                      ? const Color(0xFF94A3B8)
                                      : const Color(0xFF64748B),
                                  fontSize: 12,
                                ),
                              ),
                            ],
                          ),
                        ),
                        Icon(
                          Icons.open_in_new_rounded,
                          size: 18,
                          color: _accentColorDark,
                        ),
                      ],
                    ),
                  ),
                ),
              ),
            ),
          Expanded(
            child: Card(
              child: ListView(
                padding: const EdgeInsets.all(16),
                children: [
                  for (final item in _messages)
                    Align(
                      alignment:
                          item['sender_user_id'] == widget.session.user.id
                              ? Alignment.centerRight
                              : Alignment.centerLeft,
                      child: Container(
                        margin: const EdgeInsets.only(bottom: 10),
                        constraints: const BoxConstraints(maxWidth: 520),
                        child: Column(
                          crossAxisAlignment:
                              item['sender_user_id'] == widget.session.user.id
                                  ? CrossAxisAlignment.end
                                  : CrossAxisAlignment.start,
                          children: [
                            GestureDetector(
                              onLongPress: () =>
                                  _showReactionPicker(context, item),
                              child: Container(
                                padding: const EdgeInsets.all(12),
                                decoration: BoxDecoration(
                                  color: item['sender_user_id'] ==
                                          widget.session.user.id
                                      ? _accentSurface
                                      : _softSurface,
                                  borderRadius: BorderRadius.circular(16),
                                  border: Border.all(color: _borderColor),
                                ),
                                child: Column(
                                  crossAxisAlignment: CrossAxisAlignment.start,
                                  children: [
                                    Text(
                                        _cleanDisplayName(
                                            '${item['sender_name'] ?? ''}'),
                                        style: const TextStyle(
                                            fontWeight: FontWeight.bold)),
                                    const SizedBox(height: 6),
                                    Text('${item['text_content'] ?? ''}'),
                                    if ((item['attachments']
                                                as List<dynamic>? ??
                                            [])
                                        .isNotEmpty) ...[
                                      const SizedBox(height: 10),
                                      Wrap(
                                        spacing: 8,
                                        runSpacing: 8,
                                        children: (item['attachments']
                                                as List<dynamic>)
                                            .map(_buildChatAttachmentButton)
                                            .toList(),
                                      ),
                                    ],
                                  ],
                                ),
                              ),
                            ),
                            // Show reaction badge ONLY if one was chosen
                            _buildChatReactions(item),
                          ],
                        ),
                      ),
                    ),
                ],
              ),
            ),
          ),
          const SizedBox(height: 12),
          _UploadDropZone(
            title: 'Chat attachments',
            subtitle: 'Drop image, file, or video here or pick files manually.',
            files: _pendingChatFiles,
            onPick: () => _pickFilesFor((files) {
              setState(
                  () => _pendingChatFiles = [..._pendingChatFiles, ...files]);
            }),
            onDrop: (files) async {
              final dropped = await _convertDroppedFiles(files);
              setState(
                  () => _pendingChatFiles = [..._pendingChatFiles, ...dropped]);
            },
            onRemove: (file) => setState(() => _pendingChatFiles.remove(file)),
          ),
          const SizedBox(height: 12),
          Container(
            width: double.infinity,
            padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 10),
            decoration: BoxDecoration(
              color: _recordingVoice ? const Color(0xFFFFF1F2) : _softSurface,
              borderRadius: BorderRadius.circular(16),
              border: Border.all(
                color: _recordingVoice ? const Color(0xFFFB7185) : _borderColor,
              ),
            ),
            child: Row(
              children: [
                Icon(
                  _recordingVoice
                      ? Icons.fiber_manual_record
                      : Icons.mic_none_rounded,
                  color: _recordingVoice
                      ? const Color(0xFFE11D48)
                      : _accentColorDark,
                ),
                const SizedBox(width: 10),
                Expanded(
                  child: Text(
                    _recordingVoice
                        ? 'Recording ${_formatDuration(_voiceRecordingDuration)}'
                        : (_voiceStatus ?? 'Record and send a voice message'),
                    overflow: TextOverflow.ellipsis,
                  ),
                ),
                if (_recordingVoice) ...[
                  TextButton(
                    onPressed: () => _stopVoiceMessage(send: false),
                    child: const Text('Cancel'),
                  ),
                  const SizedBox(width: 8),
                  FilledButton.icon(
                    onPressed: () => _stopVoiceMessage(),
                    icon: const Icon(Icons.stop_rounded),
                    label: const Text('Send Voice'),
                  ),
                ] else
                  FilledButton.icon(
                    onPressed:
                        _conversationId == null ? null : _startVoiceMessage,
                    icon: const Icon(Icons.mic_rounded),
                    label: const Text('Record'),
                  ),
              ],
            ),
          ),
          const SizedBox(height: 12),
          Row(
            children: [
              Expanded(
                child: TextField(
                  controller: _message,
                  decoration: const InputDecoration(
                      hintText: 'Type message or send files only'),
                  onSubmitted: (_) => _sendMessage(),
                ),
              ),
              const SizedBox(width: 8),
              FilledButton(onPressed: _sendMessage, child: const Text('Send')),
            ],
          ),
        ],
      ),
    );
  }

  String get _chatPartnerName {
    final fallback = _isTrainer ? _selectedTraineeName : 'Trainer';
    return _cleanDisplayName(
      '${_conversationMeta?['other_user_name'] ?? fallback}',
    );
  }

  String get _conversationPresenceLabel {
    if (!_isTrainer) {
      return '';
    }
    if (_truthy(_conversationMeta?['is_online'])) {
      return 'Online now on Windows or Android';
    }
    return _lastSeenLabel(_conversationMeta?['last_seen_at']);
  }

  /// Shows a floating emoji picker anchored near the long-pressed message.
  void _showReactionPicker(BuildContext context, dynamic item) {
    const reactions = [
      '\u{1F44D}', // ??
      '\u{2764}\u{FE0F}', // ??
      '\u{1F525}', // ??
      '\u{1F602}', // ??
      '\u{1F62E}', // ??
      '\u{2705}', // ?
      '\u{274C}', // ?
    ];
    final id = _intFromApi(item['id']);
    if (id == null) return;
    final selectedReaction = _messageReactions[id];

    showDialog<void>(
      context: context,
      barrierColor: Colors.transparent,
      builder: (ctx) {
        return Stack(
          children: [
            // Dismiss on tap outside
            GestureDetector(
              onTap: () => Navigator.of(ctx).pop(),
              child: Container(color: Colors.transparent),
            ),
            Center(
              child: Material(
                elevation: 8,
                borderRadius: BorderRadius.circular(24),
                color: _isDark ? const Color(0xFF1E293B) : Colors.white,
                child: Container(
                  padding:
                      const EdgeInsets.symmetric(horizontal: 16, vertical: 12),
                  decoration: BoxDecoration(
                    borderRadius: BorderRadius.circular(24),
                    border: Border.all(
                      color: _isDark
                          ? const Color(0xFF334155)
                          : const Color(0xFFE2E8F0),
                    ),
                  ),
                  child: Column(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      Text(
                        'React to message',
                        style: TextStyle(
                          fontWeight: FontWeight.w700,
                          fontSize: 12,
                          color: _isDark
                              ? const Color(0xFF94A3B8)
                              : const Color(0xFF64748B),
                        ),
                      ),
                      const SizedBox(height: 12),
                      Row(
                        mainAxisSize: MainAxisSize.min,
                        children: [
                          for (final reaction in reactions)
                            Padding(
                              padding:
                                  const EdgeInsets.symmetric(horizontal: 4),
                              child: InkWell(
                                onTap: () async {
                                  Navigator.of(ctx).pop();
                                  // Toggle off if same reaction picked
                                  if (_messageReactions[id] == reaction) {
                                    await _clearReaction(item);
                                  } else {
                                    await _reactToMessage(item, reaction);
                                  }
                                },
                                borderRadius: BorderRadius.circular(12),
                                child: AnimatedContainer(
                                  duration: const Duration(milliseconds: 120),
                                  padding: const EdgeInsets.all(8),
                                  decoration: BoxDecoration(
                                    color: _messageReactions[id] == reaction
                                        ? _accentColor.withOpacity(0.15)
                                        : Colors.transparent,
                                    borderRadius: BorderRadius.circular(12),
                                  ),
                                  child: Text(
                                    reaction,
                                    style: const TextStyle(fontSize: 24),
                                  ),
                                ),
                              ),
                            ),
                        ],
                      ),
                      if (selectedReaction != null) ...[
                        const SizedBox(height: 10),
                        TextButton.icon(
                          onPressed: () async {
                            Navigator.of(ctx).pop();
                            await _clearReaction(item);
                          },
                          icon: const Icon(Icons.delete_outline_rounded),
                          label: const Text('Remove reaction'),
                        ),
                      ],
                    ],
                  ),
                ),
              ),
            ),
          ],
        );
      },
    );
  }

  Widget _buildChatAttachmentButton(dynamic attachment) {
    final url = resolveAssetUrl('${attachment['file_path'] ?? ''}');
    final name = '${attachment['original_name'] ?? 'Attachment'}';
    if (_isImageAttachment(attachment)) {
      return InkWell(
        onTap: url.isEmpty ? null : () => _openExternal(url),
        borderRadius: BorderRadius.circular(12),
        child: ClipRRect(
          borderRadius: BorderRadius.circular(12),
          child: Image.network(
            url,
            width: 180,
            height: 120,
            fit: BoxFit.cover,
            errorBuilder: (_, __, ___) => Container(
              width: 180,
              height: 120,
              alignment: Alignment.center,
              decoration: BoxDecoration(
                color: _softSurface,
                borderRadius: BorderRadius.circular(12),
                border: Border.all(color: _borderColor),
              ),
              child: const Icon(Icons.broken_image_outlined),
            ),
          ),
        ),
      );
    }

    if (_isAudioAttachment(attachment)) {
      final playing = _playingVoiceUrl == url;
      return InkWell(
        onTap: url.isEmpty ? null : () => _toggleVoicePlayback(url),
        borderRadius: BorderRadius.circular(14),
        child: Container(
          padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 10),
          decoration: BoxDecoration(
            color: _softSurface,
            borderRadius: BorderRadius.circular(14),
            border: Border.all(color: _borderColor),
          ),
          child: Row(
            mainAxisSize: MainAxisSize.min,
            children: [
              Icon(
                playing ? Icons.stop_rounded : Icons.play_arrow_rounded,
                size: 20,
                color: _accentColor,
              ),
              const SizedBox(width: 10),
              ...List.generate(
                20,
                (index) => Container(
                  width: 3,
                  height: 6 + (index % 5) * 2.0,
                  margin: const EdgeInsets.symmetric(horizontal: 1),
                  decoration: BoxDecoration(
                    color: _accentColor.withOpacity(playing ? 0.9 : 0.55),
                    borderRadius: BorderRadius.circular(2),
                  ),
                ),
              ),
            ],
          ),
        ),
      );
    }

    final isDownloading = _chatDownloadingUrls.contains(url);
    return OutlinedButton.icon(
      onPressed: isDownloading || url.isEmpty
          ? null
          : () async {
              setState(() => _chatDownloadingUrls.add(url));
              try {
                await _openExternal(url);
              } finally {
                if (mounted) {
                  setState(() => _chatDownloadingUrls.remove(url));
                }
              }
            },
      icon: isDownloading
          ? const SizedBox(
              width: 16,
              height: 16,
              child: CircularProgressIndicator(strokeWidth: 2),
            )
          : const Icon(Icons.download_rounded, size: 18),
      label: Text(isDownloading ? 'Downloading...' : name),
    );
  }

  Widget _buildChatReactions(dynamic item) {
    final id = _intFromApi(item['id']);
    final selected = id == null ? null : _messageReactions[id];
    final reactionRows = (item['reactions'] as List<dynamic>? ?? [])
        .whereType<Map<String, dynamic>>()
        .toList();
    final fallbackReaction = reactionRows.isEmpty
        ? null
        : '${reactionRows.first['reaction'] ?? ''}'.trim();
    final totalReactions = reactionRows.fold<int>(
      0,
      (sum, row) => sum + (_intFromApi(row['total']) ?? 0),
    );
    final shownReaction = (selected != null && selected.trim().isNotEmpty)
        ? selected
        : fallbackReaction;
    if (shownReaction == null || shownReaction.isEmpty) {
      return const SizedBox.shrink();
    }
    final normalized = _normalizeReactionVisual(shownReaction);

    return Padding(
      padding: const EdgeInsets.only(top: 4),
      child: Container(
        padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
        decoration: BoxDecoration(
          color: _accentSurface,
          borderRadius: BorderRadius.circular(12),
          border: Border.all(color: _accentColor),
        ),
        child: Text(
          totalReactions > 1 ? '$normalized $totalReactions' : normalized,
        ),
      ),
    );
  }

  Widget _buildTasks() => _buildTrainingFlow();

  // ignore: unused_element
  Widget _buildTasksLegacy() {
    final tasks = _workspace?['tasks'] as List<dynamic>? ?? [];
    return ListView(
      padding: const EdgeInsets.all(24),
      children: [
        if (_isTrainer)
          _SectionHeaderCard(
            title: 'Tasks For $_selectedTraineeName',
            subtitle:
                'Any task created here is assigned only to the trainee selected in the left panel.',
            icon: Icons.assignment_outlined,
          ),
        if (_isTrainer) const SizedBox(height: 16),
        if (_isTrainer)
          Card(
            child: Padding(
              padding: const EdgeInsets.all(16),
              child: Column(
                children: [
                  TextField(
                      controller: _taskTitle,
                      decoration:
                          const InputDecoration(labelText: 'Task title')),
                  const SizedBox(height: 8),
                  Row(
                    children: [
                      Expanded(
                        child: DropdownButtonFormField<String>(
                          value: _taskKind,
                          decoration:
                              const InputDecoration(labelText: 'Task kind'),
                          items: const [
                            DropdownMenuItem(
                                value: 'programming',
                                child: Text('Programming')),
                            DropdownMenuItem(
                                value: 'reading', child: Text('Reading')),
                            DropdownMenuItem(
                                value: 'video', child: Text('Video')),
                            DropdownMenuItem(
                                value: 'research', child: Text('Research')),
                            DropdownMenuItem(
                                value: 'practice', child: Text('Practice')),
                            DropdownMenuItem(
                                value: 'documentation',
                                child: Text('Documentation')),
                            DropdownMenuItem(
                                value: 'meeting', child: Text('Meeting')),
                          ],
                          onChanged: (value) => setState(
                              () => _taskKind = value ?? 'programming'),
                        ),
                      ),
                      const SizedBox(width: 8),
                      Expanded(
                        child: DropdownButtonFormField<String>(
                          value: _taskPriority,
                          decoration:
                              const InputDecoration(labelText: 'Priority'),
                          items: const [
                            DropdownMenuItem(value: 'low', child: Text('Low')),
                            DropdownMenuItem(
                                value: 'medium', child: Text('Medium')),
                            DropdownMenuItem(
                                value: 'high', child: Text('High')),
                            DropdownMenuItem(
                                value: 'urgent', child: Text('Urgent')),
                          ],
                          onChanged: (value) =>
                              setState(() => _taskPriority = value ?? 'medium'),
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 8),
                  TextField(
                    controller: _taskDueAt,
                    readOnly: true,
                    onTap: _pickTaskDueAt,
                    decoration: const InputDecoration(
                      labelText: 'Due at',
                      hintText: 'Pick date and time',
                      suffixIcon: Icon(Icons.event_rounded),
                    ),
                  ),
                  const SizedBox(height: 8),
                  Row(
                    children: [
                      Expanded(
                        child: TextField(
                          controller: _taskReference,
                          decoration: const InputDecoration(
                              labelText: 'Reference link'),
                        ),
                      ),
                      const SizedBox(width: 8),
                      Expanded(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text('Estimated: ${_estimatedMinutes.round()} min'),
                            Slider(
                              value: _estimatedMinutes,
                              min: 15,
                              max: 300,
                              divisions: 19,
                              label: '${_estimatedMinutes.round()} min',
                              onChanged: (value) =>
                                  setState(() => _estimatedMinutes = value),
                            ),
                          ],
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 8),
                  TextField(
                      controller: _taskDescription,
                      decoration:
                          const InputDecoration(labelText: 'Description')),
                  const SizedBox(height: 12),
                  Align(
                    alignment: Alignment.centerRight,
                    child: FilledButton(
                        onPressed: _createTask,
                        child: const Text('Create Task')),
                  ),
                ],
              ),
            ),
          ),
        if (_isTrainer) const SizedBox(height: 16),
        for (final item in tasks)
          Card(
            child: ListTile(
              title: Text('${item['title']}'),
              subtitle: Text(
                '${item['task_kind'] ?? 'general'} â€¢ ${item['priority'] ?? 'medium'} â€¢ ${item['estimated_minutes'] ?? 0} min\n'
                '${item['description'] ?? ''}\nDeadline: ${_prettyDueAt(item['due_at'])}',
              ),
              isThreeLine: true,
              trailing: TextButton(
                onPressed: () => _updateTaskStatus(
                  item['id'] as int,
                  item['status'] == 'completed' ? 'pending' : 'completed',
                ),
                child: Text(item['status'] == 'completed' ? 'Reopen' : 'Done'),
              ),
            ),
          ),
      ],
    );
  }

  Widget _buildTrainingFlow() {
    if (_isTrainer && !_hasTrainerSelection) {
      return _buildNoTrainerSelectionState(
        title: 'Trainer Tasks',
        subtitle:
            'Choose a trainee assignment first so this trainer can create and review tasks.',
        icon: Icons.assignment_outlined,
      );
    }
    final tasks = _workspace?['tasks'] as List<dynamic>? ?? [];
    final sortedTasks = tasks.map((e) => e as Map<String, dynamic>).toList()
      ..sort(_compareTasksByOrder);
    final task = _taskDetails?['task'] as Map<String, dynamic>?;
    final taskAttachments =
        _taskDetails?['attachments'] as List<dynamic>? ?? [];
    final comments = _taskDetails?['comments'] as List<dynamic>? ?? [];
    final submissions = _taskDetails?['submissions'] as List<dynamic>? ?? [];
    final latestSubmission = submissions.isNotEmpty
        ? submissions.first as Map<String, dynamic>
        : null;

    return ListView(
      padding: const EdgeInsets.all(24),
      children: [
        _SectionHeaderCard(
          title: _isTrainer
              ? 'Task Review For $_selectedTraineeName'
              : 'My Tasks And Submissions',
          subtitle: _isTrainer
              ? 'Assign concrete work, attach starter files, then review the trainee submission from here.'
              : 'Read the task, upload your work, and check trainer feedback from the same place.',
          icon: Icons.assignment_outlined,
          startColor: _accentColor,
          endColor: _accentColorDark,
        ),
        const SizedBox(height: 16),
        if (!_isTrainer)
          Padding(
            padding: const EdgeInsets.only(bottom: 16),
            child: Card(
              child: Padding(
                padding: const EdgeInsets.all(16),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text('My task list',
                        style: Theme.of(context).textTheme.titleMedium),
                    const SizedBox(height: 6),
                    Text(_taskSnapshot(sortedTasks)),
                    const SizedBox(height: 10),
                    for (final item in sortedTasks.take(6))
                      ListTile(
                        contentPadding: EdgeInsets.zero,
                        title: Text('${item['title']}'),
                        subtitle: Text(_timeLeftLabel(item['due_at'])),
                        trailing:
                            _StatusBadge(label: '${item['status'] ?? 'todo'}'),
                      ),
                  ],
                ),
              ),
            ),
          ),
        if (_isTrainer) _buildTaskComposer(),
        if (_isTrainer) const SizedBox(height: 16),
        if (_isTrainer)
          SwitchListTile(
            contentPadding: EdgeInsets.zero,
            title: const Text('Sort by start time'),
            subtitle: const Text('When off: newest task first'),
            value: _sortTasksByStartTime,
            onChanged: (value) => setState(() => _sortTasksByStartTime = value),
          ),
        if (_isTrainer) const SizedBox(height: 8),
        if (tasks.isEmpty)
          const Card(
            child: Padding(
              padding: EdgeInsets.all(16),
              child: Text('No tasks yet for this trainee.'),
            ),
          )
        else
          Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              SizedBox(
                width: 360,
                child: Card(
                  child: Padding(
                    padding: const EdgeInsets.all(12),
                    child: Column(
                      children: [
                        for (final item in sortedTasks)
                          Padding(
                            padding: const EdgeInsets.only(bottom: 10),
                            child: InkWell(
                              borderRadius: BorderRadius.circular(18),
                              onTap: () => _selectTask(item['id'] as int),
                              child: Container(
                                padding: const EdgeInsets.all(14),
                                decoration: BoxDecoration(
                                  color: _selectedTaskId == item['id']
                                      ? _accentSurface
                                      : _softSurface,
                                  borderRadius: BorderRadius.circular(18),
                                  border: Border.all(
                                    color: _selectedTaskId == item['id']
                                        ? _accentColor
                                        : _borderColor,
                                  ),
                                ),
                                child: Column(
                                  crossAxisAlignment: CrossAxisAlignment.start,
                                  children: [
                                    Row(
                                      children: [
                                        Expanded(
                                          child: Text(
                                            '${item['title']}',
                                            style: const TextStyle(
                                                fontWeight: FontWeight.w700),
                                          ),
                                        ),
                                        _StatusBadge(
                                            label:
                                                '${item['status'] ?? 'todo'}'),
                                      ],
                                    ),
                                    const SizedBox(height: 8),
                                    Text(
                                      '${item['task_kind'] ?? 'general'} | ${item['priority'] ?? 'medium'} | ${item['estimated_minutes'] ?? 0} min',
                                    ),
                                    const SizedBox(height: 6),
                                    Text(
                                        'Deadline: ${_prettyDueAt(item['due_at'])}'),
                                    const SizedBox(height: 4),
                                    Text(
                                      _timeLeftLabel(item['due_at']),
                                      style: TextStyle(
                                        color: _accentColorDark,
                                        fontWeight: FontWeight.w600,
                                      ),
                                    ),
                                    if (_taskInProgressElapsedLabel(
                                            item as Map<String, dynamic>)
                                        .isNotEmpty) ...[
                                      const SizedBox(height: 4),
                                      Text(
                                        _taskInProgressElapsedLabel(
                                            item as Map<String, dynamic>),
                                        style: TextStyle(
                                          color: _accentColorDark,
                                          fontWeight: FontWeight.w600,
                                        ),
                                      ),
                                    ],
                                  ],
                                ),
                              ),
                            ),
                          ),
                      ],
                    ),
                  ),
                ),
              ),
              const SizedBox(width: 16),
              Expanded(
                child: task == null
                    ? const Card(
                        child: Padding(
                          padding: EdgeInsets.all(16),
                          child: Text(
                              'Select a task to view instructions and submissions.'),
                        ),
                      )
                    : Card(
                        child: Padding(
                          padding: const EdgeInsets.all(18),
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Row(
                                children: [
                                  Expanded(
                                    child: Text(
                                      '${task['title']}',
                                      style: Theme.of(context)
                                          .textTheme
                                          .titleLarge
                                          ?.copyWith(
                                            fontWeight: FontWeight.w800,
                                          ),
                                    ),
                                  ),
                                  _StatusBadge(
                                      label: '${task['status'] ?? 'todo'}'),
                                ],
                              ),
                              const SizedBox(height: 8),
                              Text(
                                '${task['task_kind'] ?? 'general'} | ${task['priority'] ?? 'medium'} | ${task['estimated_minutes'] ?? 0} min',
                              ),
                              const SizedBox(height: 6),
                              Text('Deadline: ${_prettyDueAt(task['due_at'])}'),
                              const SizedBox(height: 4),
                              Text(
                                _timeLeftLabel(task['due_at']),
                                style: TextStyle(
                                  color: _accentColorDark,
                                  fontWeight: FontWeight.w600,
                                ),
                              ),
                              if (_taskInProgressElapsedLabel(task)
                                  .isNotEmpty) ...[
                                const SizedBox(height: 4),
                                Text(
                                  _taskInProgressElapsedLabel(task),
                                  style: TextStyle(
                                    color: _accentColorDark,
                                    fontWeight: FontWeight.w600,
                                  ),
                                ),
                              ],
                              if ('${task['description'] ?? ''}'
                                  .trim()
                                  .isNotEmpty) ...[
                                const SizedBox(height: 12),
                                Text('${task['description']}'),
                              ],
                              if ('${task['resource_link'] ?? ''}'
                                  .trim()
                                  .isNotEmpty) ...[
                                const SizedBox(height: 12),
                                OutlinedButton.icon(
                                  onPressed: () =>
                                      _openExternal('${task['resource_link']}'),
                                  icon: const Icon(Icons.link_outlined),
                                  label: const Text('Open Reference Link'),
                                ),
                              ],
                              if (taskAttachments.isNotEmpty) ...[
                                const SizedBox(height: 14),
                                Text('Task files',
                                    style: Theme.of(context)
                                        .textTheme
                                        .titleMedium),
                                const SizedBox(height: 8),
                                Wrap(
                                  spacing: 8,
                                  runSpacing: 8,
                                  children: taskAttachments
                                      .map(
                                        (attachment) => OutlinedButton.icon(
                                          onPressed: () => _openExternal(
                                            resolveAssetUrl(
                                                '${attachment['file_path'] ?? ''}'),
                                          ),
                                          icon: const Icon(
                                              Icons.attach_file_rounded,
                                              size: 18),
                                          label: Text(
                                              '${attachment['original_name']}'),
                                        ),
                                      )
                                      .toList(),
                                ),
                              ],
                              const SizedBox(height: 18),
                              if (!_isTrainer)
                                _buildTraineeSubmissionArea(task),
                              if (_isTrainer) ...[
                                _buildTrainerTaskStatusActions(
                                  task: task,
                                ),
                                const SizedBox(height: 16),
                              ],
                              if (_isTrainer && latestSubmission != null) ...[
                                Text('Latest submission',
                                    style: Theme.of(context)
                                        .textTheme
                                        .titleMedium),
                                const SizedBox(height: 8),
                                _SubmissionCard(
                                  submission: latestSubmission,
                                  allowReview: false,
                                  reviewFeedbackController: _reviewFeedback,
                                ),
                                const SizedBox(height: 16),
                              ],
                              if (submissions.isNotEmpty) ...[
                                Text('Submission history',
                                    style: Theme.of(context)
                                        .textTheme
                                        .titleMedium),
                                const SizedBox(height: 10),
                                for (final submission in submissions)
                                  Padding(
                                    padding: const EdgeInsets.only(bottom: 12),
                                    child: _SubmissionCard(
                                        submission:
                                            submission as Map<String, dynamic>),
                                  ),
                              ] else
                                const Text('No submission yet.'),
                              const SizedBox(height: 14),
                              Text('Comments',
                                  style:
                                      Theme.of(context).textTheme.titleMedium),
                              const SizedBox(height: 8),
                              if (comments.isEmpty)
                                const Text('No comments yet.')
                              else
                                for (final item in comments)
                                  Padding(
                                    padding: const EdgeInsets.only(bottom: 8),
                                    child: Card(
                                      child: ListTile(
                                        dense: true,
                                        leading:
                                            const Icon(Icons.comment_outlined),
                                        title: Text(
                                            '${item['author_name'] ?? 'Comment'}'),
                                        subtitle: Text('${item['body'] ?? ''}'),
                                      ),
                                    ),
                                  ),
                            ],
                          ),
                        ),
                      ),
              ),
            ],
          ),
      ],
    );
  }

  Widget _buildTaskComposer() {
    return Card(
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(
          children: [
            TextField(
                controller: _taskTitle,
                decoration: const InputDecoration(labelText: 'Task title')),
            const SizedBox(height: 8),
            Row(
              children: [
                Expanded(
                  child: DropdownButtonFormField<String>(
                    value: _taskKind,
                    decoration: const InputDecoration(labelText: 'Task kind'),
                    items: const [
                      DropdownMenuItem(
                          value: 'programming', child: Text('Programming')),
                      DropdownMenuItem(
                          value: 'reading', child: Text('Reading')),
                      DropdownMenuItem(value: 'video', child: Text('Video')),
                      DropdownMenuItem(
                          value: 'research', child: Text('Research')),
                      DropdownMenuItem(
                          value: 'practice', child: Text('Practice')),
                      DropdownMenuItem(
                          value: 'documentation', child: Text('Documentation')),
                      DropdownMenuItem(
                          value: 'meeting', child: Text('Meeting')),
                    ],
                    onChanged: (value) =>
                        setState(() => _taskKind = value ?? 'programming'),
                  ),
                ),
                const SizedBox(width: 8),
                Expanded(
                  child: DropdownButtonFormField<String>(
                    value: _taskPriority,
                    decoration: const InputDecoration(labelText: 'Priority'),
                    items: const [
                      DropdownMenuItem(value: 'low', child: Text('Low')),
                      DropdownMenuItem(value: 'medium', child: Text('Medium')),
                      DropdownMenuItem(value: 'high', child: Text('High')),
                      DropdownMenuItem(value: 'urgent', child: Text('Urgent')),
                    ],
                    onChanged: (value) =>
                        setState(() => _taskPriority = value ?? 'medium'),
                  ),
                ),
              ],
            ),
            const SizedBox(height: 8),
            TextField(
              controller: _taskDueAt,
              readOnly: true,
              onTap: _pickTaskDueAt,
              decoration: const InputDecoration(
                labelText: 'Due at',
                hintText: 'Pick date and time',
                suffixIcon: Icon(Icons.event_rounded),
              ),
            ),
            const SizedBox(height: 8),
            Row(
              children: [
                Expanded(
                  child: TextField(
                    controller: _taskReference,
                    decoration:
                        const InputDecoration(labelText: 'Reference link'),
                  ),
                ),
                const SizedBox(width: 8),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text('Estimated: ${_estimatedMinutes.round()} min'),
                      Slider(
                        value: _estimatedMinutes,
                        min: 15,
                        max: 300,
                        divisions: 19,
                        label: '${_estimatedMinutes.round()} min',
                        onChanged: (value) =>
                            setState(() => _estimatedMinutes = value),
                      ),
                    ],
                  ),
                ),
              ],
            ),
            const SizedBox(height: 8),
            TextField(
              controller: _taskDescription,
              decoration: const InputDecoration(
                  labelText: 'Description and acceptance criteria'),
              maxLines: 3,
            ),
            const SizedBox(height: 12),
            _UploadDropZone(
              title: 'Task references',
              subtitle:
                  'Attach starter files, screenshots, PDF instructions, or expected output examples.',
              files: _pendingTaskFiles,
              onPick: () => _pickFilesFor((files) {
                setState(
                    () => _pendingTaskFiles = [..._pendingTaskFiles, ...files]);
              }),
              onDrop: (files) async {
                final dropped = await _convertDroppedFiles(files);
                setState(() =>
                    _pendingTaskFiles = [..._pendingTaskFiles, ...dropped]);
              },
              onRemove: (file) =>
                  setState(() => _pendingTaskFiles.remove(file)),
            ),
            const SizedBox(height: 12),
            Align(
              alignment: Alignment.centerRight,
              child: FilledButton(
                  onPressed: _createTask, child: const Text('Assign Task')),
            ),
          ],
        ),
      ),
    );
  }

  Widget _buildTraineeSubmissionArea(Map<String, dynamic> task) {
    final status = '${task['status'] ?? 'todo'}';
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Row(
          children: [
            if (status == 'todo')
              FilledButton(
                onPressed: () =>
                    _updateTaskStatus(task['id'] as int, 'in_progress'),
                child: const Text('Start Work'),
              ),
            if (status == 'needs_revision')
              FilledButton(
                onPressed: () =>
                    _updateTaskStatus(task['id'] as int, 'in_progress'),
                child: const Text('Continue Fixes'),
              ),
            if (status == 'submitted')
              const Text('Waiting for trainer review.'),
            if (status == 'done') const Text('This task was approved.'),
          ],
        ),
        const SizedBox(height: 16),
        Text('Submit work', style: Theme.of(context).textTheme.titleMedium),
        const SizedBox(height: 8),
        TextField(
          controller: _submissionNote,
          decoration:
              const InputDecoration(labelText: 'What did you complete?'),
          maxLines: 3,
        ),
        const SizedBox(height: 8),
        TextField(
          controller: _submissionLink,
          decoration: const InputDecoration(
              labelText: 'Optional GitHub, Drive, or demo link'),
        ),
        const SizedBox(height: 12),
        _UploadDropZone(
          title: 'Submission files',
          subtitle:
              'Drop code, screenshots, exports, PDF, or short demo video.',
          files: _pendingSubmissionFiles,
          onPick: () => _pickFilesFor((files) {
            setState(() => _pendingSubmissionFiles = [
                  ..._pendingSubmissionFiles,
                  ...files
                ]);
          }),
          onDrop: (files) async {
            final dropped = await _convertDroppedFiles(files);
            setState(() => _pendingSubmissionFiles = [
                  ..._pendingSubmissionFiles,
                  ...dropped
                ]);
          },
          onRemove: (file) =>
              setState(() => _pendingSubmissionFiles.remove(file)),
        ),
        const SizedBox(height: 12),
        Align(
          alignment: Alignment.centerRight,
          child: FilledButton(
            onPressed: status == 'submitted' || status == 'done'
                ? null
                : _submitTaskWork,
            child: const Text('Submit For Review'),
          ),
        ),
        const SizedBox(height: 18),
      ],
    );
  }

  Widget _buildTrainerTaskStatusActions({
    required Map<String, dynamic> task,
  }) {
    final status = '${task['status'] ?? 'todo'}'.trim().toLowerCase();
    final taskId = task['id'] as int?;
    if (taskId == null) return const SizedBox.shrink();

    if (status == 'todo') {
      return Wrap(
        spacing: 8,
        runSpacing: 8,
        children: [
          FilledButton.icon(
            onPressed: () => _updateTaskStatus(taskId, 'in_progress'),
            icon: const Icon(Icons.play_arrow_rounded),
            label: const Text('Start'),
          ),
          OutlinedButton.icon(
            onPressed: () async {
              final now = DateTime.now();
              final date = await showDatePicker(
                context: context,
                initialDate: now.add(const Duration(days: 1)),
                firstDate: now.subtract(const Duration(days: 1)),
                lastDate: now.add(const Duration(days: 365 * 3)),
              );
              if (date == null || !mounted) return;
              final time = await showTimePicker(
                context: context,
                initialTime: const TimeOfDay(hour: 12, minute: 0),
              );
              if (time == null || !mounted) return;
              final dueAt = DateTime(
                date.year,
                date.month,
                date.day,
                time.hour,
                time.minute,
              );
              await _updateTaskDeadline(taskId, dueAt);
            },
            icon: const Icon(Icons.event_rounded),
            label: const Text('Edit Deadline'),
          ),
          OutlinedButton.icon(
            onPressed: () async {
              final ok = await showDialog<bool>(
                context: context,
                builder: (dialogContext) => AlertDialog(
                  title: const Text('Delete task'),
                  content:
                      const Text('Are you sure you want to delete this task?'),
                  actions: [
                    TextButton(
                      onPressed: () => Navigator.of(dialogContext).pop(false),
                      child: const Text('Cancel'),
                    ),
                    FilledButton(
                      onPressed: () => Navigator.of(dialogContext).pop(true),
                      child: const Text('Delete'),
                    ),
                  ],
                ),
              );
              if (ok == true) {
                await _deleteTask(taskId);
              }
            },
            icon: const Icon(Icons.delete_outline_rounded),
            label: const Text('Delete'),
          ),
        ],
      );
    }

    if (status == 'in_progress') {
      return Wrap(
        spacing: 8,
        runSpacing: 8,
        children: [
          OutlinedButton.icon(
            onPressed: () async {
              final commentCtrl = TextEditingController();
              final confirmed = await showDialog<bool>(
                context: context,
                builder: (dialogContext) => AlertDialog(
                  title: const Text('Add Comment'),
                  content: TextField(
                    controller: commentCtrl,
                    minLines: 2,
                    maxLines: 5,
                    decoration: const InputDecoration(labelText: 'Comment'),
                  ),
                  actions: [
                    TextButton(
                      onPressed: () => Navigator.of(dialogContext).pop(false),
                      child: const Text('Cancel'),
                    ),
                    FilledButton(
                      onPressed: () => Navigator.of(dialogContext).pop(true),
                      child: const Text('Send'),
                    ),
                  ],
                ),
              );
              final text = commentCtrl.text.trim();
              commentCtrl.dispose();
              if (confirmed != true || text.isEmpty) return;
              await _addTaskComment(taskId, text);
              if (!mounted) return;
              ScaffoldMessenger.of(context).showSnackBar(
                const SnackBar(content: Text('Comment added.')),
              );
            },
            icon: const Icon(Icons.comment_outlined),
            label: const Text('Comment'),
          ),
          OutlinedButton.icon(
            onPressed: () async {
              final now = DateTime.now();
              final date = await showDatePicker(
                context: context,
                initialDate: now.add(const Duration(days: 1)),
                firstDate: now.subtract(const Duration(days: 1)),
                lastDate: now.add(const Duration(days: 365 * 3)),
              );
              if (date == null || !mounted) return;
              final time = await showTimePicker(
                context: context,
                initialTime: const TimeOfDay(hour: 12, minute: 0),
              );
              if (time == null || !mounted) return;
              final dueAt = DateTime(
                date.year,
                date.month,
                date.day,
                time.hour,
                time.minute,
              );
              await _updateTaskDeadline(taskId, dueAt);
            },
            icon: const Icon(Icons.event_rounded),
            label: const Text('Edit Deadline'),
          ),
          OutlinedButton.icon(
            onPressed: () async {
              final ok = await showDialog<bool>(
                context: context,
                builder: (dialogContext) => AlertDialog(
                  title: const Text('Delete task'),
                  content:
                      const Text('Are you sure you want to delete this task?'),
                  actions: [
                    TextButton(
                      onPressed: () => Navigator.of(dialogContext).pop(false),
                      child: const Text('Cancel'),
                    ),
                    FilledButton(
                      onPressed: () => Navigator.of(dialogContext).pop(true),
                      child: const Text('Delete'),
                    ),
                  ],
                ),
              );
              if (ok == true) {
                await _deleteTask(taskId);
              }
            },
            icon: const Icon(Icons.delete_outline_rounded),
            label: const Text('Delete'),
          ),
        ],
      );
    }

    if (status == 'submitted') {
      return Wrap(
        spacing: 8,
        runSpacing: 8,
        children: [
          OutlinedButton.icon(
            onPressed: () {
              ScaffoldMessenger.of(context).showSnackBar(
                const SnackBar(content: Text('Submission is shown below.')),
              );
            },
            icon: const Icon(Icons.assignment_turned_in_outlined),
            label: const Text('View Submission'),
          ),
          OutlinedButton.icon(
            onPressed: () async {
              final recommendationCtrl = TextEditingController();
              final confirmed = await showDialog<bool>(
                context: context,
                builder: (dialogContext) => AlertDialog(
                  title: const Text('Recommendation'),
                  content: TextField(
                    controller: recommendationCtrl,
                    minLines: 2,
                    maxLines: 6,
                    decoration: const InputDecoration(
                      labelText: 'Why not ready + recommendation',
                    ),
                  ),
                  actions: [
                    TextButton(
                      onPressed: () => Navigator.of(dialogContext).pop(false),
                      child: const Text('Cancel'),
                    ),
                    FilledButton(
                      onPressed: () => Navigator.of(dialogContext).pop(true),
                      child: const Text('Send'),
                    ),
                  ],
                ),
              );
              final recommendation = recommendationCtrl.text.trim();
              recommendationCtrl.dispose();
              if (confirmed != true || recommendation.isEmpty) return;
              await _addTaskComment(
                taskId,
                'Trainer recommendation: $recommendation',
              );
              await _updateTaskStatus(taskId, 'in_progress');
            },
            icon: const Icon(Icons.replay_rounded),
            label: const Text('Request Continue'),
          ),
          FilledButton.icon(
            onPressed: () => _updateTaskStatus(taskId, 'done'),
            icon: const Icon(Icons.check_rounded),
            label: const Text('Mark Done'),
          ),
        ],
      );
    }

    return const SizedBox.shrink();
  }

  Widget _buildResources() {
    if (_isTrainer && !_hasTrainerSelection) {
      return _buildNoTrainerSelectionState(
        title: 'Trainer Resources',
        subtitle:
            'Shared files and links will appear here after assigning a trainee.',
        icon: Icons.library_books_outlined,
      );
    }
    final resources = _workspace?['resources'] as List<dynamic>? ?? [];
    return ListView(
      padding: const EdgeInsets.all(24),
      children: [
        _SectionHeaderCard(
          title: _isTrainer
              ? 'Training Resources For $_selectedTraineeName'
              : 'My Training Resources',
          subtitle:
              'Share docs, article links, images, repositories, and video materials.',
          icon: Icons.library_books_outlined,
          startColor: _accentColor,
          endColor: _accentColorDark,
        ),
        const SizedBox(height: 16),
        if (_isTrainer)
          Card(
            child: Padding(
              padding: const EdgeInsets.all(16),
              child: Column(
                children: [
                  TextField(
                    controller: _resourceTitle,
                    decoration:
                        const InputDecoration(labelText: 'Resource title'),
                  ),
                  const SizedBox(height: 8),
                  DropdownButtonFormField<String>(
                    value: _resourceType,
                    decoration:
                        const InputDecoration(labelText: 'Resource type'),
                    items: const [
                      DropdownMenuItem(
                          value: 'document', child: Text('Document')),
                      DropdownMenuItem(
                          value: 'article', child: Text('Article')),
                      DropdownMenuItem(value: 'video', child: Text('Video')),
                      DropdownMenuItem(
                          value: 'repository', child: Text('Repository')),
                      DropdownMenuItem(value: 'image', child: Text('Image')),
                      DropdownMenuItem(
                          value: 'checklist', child: Text('Checklist')),
                      DropdownMenuItem(
                          value: 'template', child: Text('Template')),
                      DropdownMenuItem(value: 'other', child: Text('Other')),
                    ],
                    onChanged: (value) =>
                        setState(() => _resourceType = value ?? 'document'),
                  ),
                  const SizedBox(height: 8),
                  TextField(
                    controller: _resourceLink,
                    decoration: const InputDecoration(
                        labelText: 'Optional external link'),
                  ),
                  const SizedBox(height: 8),
                  TextField(
                    controller: _resourceDescription,
                    decoration: const InputDecoration(labelText: 'Description'),
                    maxLines: 2,
                  ),
                  const SizedBox(height: 12),
                  _UploadDropZone(
                    title: 'Resource files',
                    subtitle:
                        'Drop PDF, image, code sample, spreadsheet, or video.',
                    files: _pendingResourceFiles,
                    onPick: () => _pickFilesFor((files) {
                      setState(() => _pendingResourceFiles = [
                            ..._pendingResourceFiles,
                            ...files
                          ]);
                    }),
                    onDrop: (files) async {
                      final dropped = await _convertDroppedFiles(files);
                      setState(() => _pendingResourceFiles = [
                            ..._pendingResourceFiles,
                            ...dropped
                          ]);
                    },
                    onRemove: (file) =>
                        setState(() => _pendingResourceFiles.remove(file)),
                  ),
                  const SizedBox(height: 12),
                  Align(
                    alignment: Alignment.centerRight,
                    child: FilledButton(
                        onPressed: _createResource,
                        child: const Text('Publish Resource')),
                  ),
                ],
              ),
            ),
          ),
        if (_isTrainer) const SizedBox(height: 16),
        if (resources.isEmpty)
          const Card(
            child: Padding(
              padding: EdgeInsets.all(16),
              child: Text('No resources added yet.'),
            ),
          ),
        for (final item in resources)
          Card(
            child: ListTile(
              title: Text('${item['title']}'),
              subtitle: Text(
                  '${item['resource_type'] ?? 'other'}\n${item['description'] ?? ''}'),
              isThreeLine: true,
              trailing: TextButton(
                onPressed: () {
                  final filePath = '${item['file_path'] ?? ''}';
                  final link = '${item['resource_link'] ?? ''}';
                  if (filePath.isNotEmpty) {
                    _openExternal(resolveAssetUrl(filePath));
                  } else if (link.isNotEmpty) {
                    _openExternal(link);
                  }
                },
                child: const Text('Open'),
              ),
            ),
          ),
      ],
    );
  }

  Widget _buildFeed() {
    if (_isTrainer && !_hasTrainerSelection) {
      return _buildNoTrainerSelectionState(
        title: 'Trainer Feed',
        subtitle:
            'Announcements and daily notes need an assigned trainee first.',
        icon: Icons.campaign_outlined,
      );
    }
    final announcements = _workspace?['announcements'] as List<dynamic>? ?? [];
    return ListView(
      padding: const EdgeInsets.all(24),
      children: [
        _SectionHeaderCard(
          title: _isTrainer
              ? 'Training Feed For $_selectedTraineeName'
              : 'Training Feed',
          subtitle:
              'Quick updates, daily focus, reminders, and training notes.',
          icon: Icons.campaign_outlined,
          startColor: _accentColor,
          endColor: _accentColorDark,
        ),
        const SizedBox(height: 16),
        if (_isTrainer)
          Card(
            child: Padding(
              padding: const EdgeInsets.all(16),
              child: Column(
                children: [
                  TextField(
                    controller: _announcementTitle,
                    decoration:
                        const InputDecoration(labelText: 'Announcement title'),
                  ),
                  const SizedBox(height: 8),
                  TextField(
                    controller: _announcementBody,
                    decoration:
                        const InputDecoration(labelText: 'Announcement body'),
                    maxLines: 4,
                  ),
                  const SizedBox(height: 12),
                  Align(
                    alignment: Alignment.centerRight,
                    child: FilledButton(
                      onPressed: _createAnnouncement,
                      child: const Text('Post Announcement'),
                    ),
                  ),
                ],
              ),
            ),
          ),
        if (_isTrainer) const SizedBox(height: 16),
        if (announcements.isEmpty)
          const Card(
            child: Padding(
              padding: EdgeInsets.all(16),
              child: Text('No announcements posted yet.'),
            ),
          ),
        for (final item in announcements)
          Card(
            child: ListTile(
              title: Text('${item['title']}'),
              subtitle: Text(
                  '${item['body'] ?? ''}\n${item['created_by_name'] ?? ''} â€¢ ${item['created_at'] ?? ''}'),
              isThreeLine: true,
            ),
          ),
      ],
    );
  }

  Widget _buildFeaturePage({
    required String title,
    required String subtitle,
    required IconData icon,
    required List<Widget> children,
  }) {
    if (_isTrainer && !_hasTrainerSelection) {
      return _buildNoTrainerSelectionState(
        title: title,
        subtitle: subtitle,
        icon: icon,
      );
    }

    return ListView(
      padding: const EdgeInsets.all(24),
      children: [
        _SectionHeaderCard(
          title: title,
          subtitle: subtitle,
          icon: icon,
          startColor: _accentColor,
          endColor: _accentColorDark,
        ),
        const SizedBox(height: 16),
        ...children,
      ],
    );
  }

  Widget _sectionSelector({
    required String selected,
    required List<(String, String, IconData)> items,
    required ValueChanged<String> onSelected,
  }) {
    return Wrap(
      spacing: 8,
      runSpacing: 8,
      children: [
        for (final item in items)
          ChoiceChip(
            selected: selected == item.$1,
            avatar: Icon(item.$3, size: 18),
            label: Text(item.$2),
            onSelected: (_) => setState(() => onSelected(item.$1)),
          ),
      ],
    );
  }

  Widget _buildWorkPage() {
    return Column(
      children: [
        Container(
          width: double.infinity,
          padding: const EdgeInsets.fromLTRB(20, 12, 20, 8),
          color: Theme.of(context).scaffoldBackgroundColor,
          child: _sectionSelector(
            selected: _workSection,
            items: [
              ('tasks', 'Tasks', Icons.assignment_turned_in_outlined),
              ('resources', 'Resources', Icons.folder_copy_outlined),
              ('feed', 'Feed', Icons.campaign_outlined),
              ('notes', 'Notes', Icons.sticky_note_2_outlined),
              if (_isTrainer) ('schedule', 'Schedule', Icons.schedule_rounded),
            ],
            onSelected: (value) => _workSection = value,
          ),
        ),
        Expanded(
          child: switch (_workSection) {
            'resources' => _buildResources(),
            'feed' => _buildFeed(),
            'notes' => _buildNotesPage(),
            'schedule' when _isTrainer => _buildSchedule(),
            _ => _buildTasks(),
          },
        ),
      ],
    );
  }

  Future<void> _submitWeeklyReport() async {
    final summary = _weeklyReportSummary.text.trim();
    if (summary.isEmpty) {
      _showSnack('Write the weekly report first.');
      return;
    }
    setState(() => _submittingWeeklyReport = true);
    try {
      await widget.api.postJson(
        '/training/reports/weekly',
        widget.session.token,
        {'summary': summary},
      );
      await _loadReportsOverview(_selectedTraineeId);
      if (mounted) {
        setState(() => _weeklyReportEditorOpen = false);
      }
      _showSnack('Weekly report sent successfully.');
    } catch (error) {
      _showSnack('$error');
    } finally {
      if (mounted) {
        setState(() => _submittingWeeklyReport = false);
      }
    }
  }

  Future<void> _markWeeklyReportViewed(int reportId) async {
    try {
      await widget.api.postJson(
        '/training/reports/weekly/$reportId/review',
        widget.session.token,
        {'decision': 'viewed'},
      );
      await _loadReportsOverview(_selectedTraineeId);
      if (mounted) {
        setState(() {});
      }
      _showSnack('Weekly report marked as viewed.');
    } catch (error) {
      _showSnack('$error');
    }
  }

  void _openWeeklyReportEditor([String? summary]) {
    final nextSummary = summary ?? _weeklyReportSummary.text;
    _weeklyReportSummary.value = TextEditingValue(
      text: nextSummary,
      selection: TextSelection.collapsed(offset: nextSummary.length),
    );
    setState(() => _weeklyReportEditorOpen = true);
  }

  void _closeWeeklyReportEditor() {
    setState(() => _weeklyReportEditorOpen = false);
  }

  Future<void> _requestWeeklyReportRevision(int reportId) async {
    final commentController = TextEditingController();
    final comment = await showDialog<String>(
      context: context,
      builder: (dialogContext) => AlertDialog(
        title: const Text('Revision Comment'),
        content: TextField(
          controller: commentController,
          maxLines: 5,
          decoration: const InputDecoration(
            labelText: 'What should the trainee update?',
          ),
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.of(dialogContext).pop(),
            child: const Text('Cancel'),
          ),
          FilledButton(
            onPressed: () =>
                Navigator.of(dialogContext).pop(commentController.text.trim()),
            child: const Text('Send Comment'),
          ),
        ],
      ),
    );
    commentController.dispose();
    if (comment == null || comment.trim().isEmpty) {
      return;
    }

    try {
      await widget.api.postJson(
        '/training/reports/weekly/$reportId/review',
        widget.session.token,
        {
          'decision': 'needs_revision',
          'trainerComment': comment.trim(),
        },
      );
      await _loadReportsOverview(_selectedTraineeId);
      if (mounted) {
        setState(() {});
      }
      _showSnack('Revision comment sent.');
    } catch (error) {
      _showSnack('$error');
    }
  }

  Future<void> _submitFinalReport() async {
    final questions =
        (_reportsOverview?['finalReportQuestions'] as List<dynamic>? ?? [])
            .whereType<Map<String, dynamic>>()
            .toList();
    if (questions.isEmpty) {
      _showSnack('No final report questions are configured yet.');
      return;
    }

    final answers = <Map<String, dynamic>>[];
    for (final question in questions) {
      final questionId = _intFromApi(question['id']);
      if (questionId == null) continue;
      final answer =
          _finalReportAnswerControllers[questionId]?.text.trim() ?? '';
      if (answer.isEmpty) {
        _showSnack('Please answer all final report questions.');
        return;
      }
      answers.add({
        'questionId': questionId,
        'answerText': answer,
      });
    }

    setState(() => _submittingFinalReport = true);
    try {
      await widget.api.postJson(
        '/training/reports/final',
        widget.session.token,
        {'answers': answers},
      );
      await _loadReportsOverview(_selectedTraineeId);
      if (mounted) {
        setState(() {});
      }
      _showSnack('Final report submitted successfully.');
    } catch (error) {
      _showSnack('$error');
    } finally {
      if (mounted) {
        setState(() => _submittingFinalReport = false);
      }
    }
  }

  Widget _buildReportsPage() {
    final overview = _reportsOverview;
    if (_isTrainer && !_hasTrainerSelection) {
      return _buildNoTrainerSelectionState(
        title: 'Reports',
        subtitle:
            'Choose a trainee first to review weekly reports and final report readiness.',
        icon: Icons.description_outlined,
      );
    }
    if (overview == null) {
      if (!_loading) {
        return _featureCard(
          title: 'Reports',
          icon: Icons.description_outlined,
          child: const Text(
            'Reports are not available yet for this trainee context.',
          ),
        );
      }
      return const Center(child: CircularProgressIndicator());
    }

    final weeklyReports = (overview['weeklyReports'] as List<dynamic>? ?? [])
        .whereType<Map<String, dynamic>>()
        .toList();
    final currentWeekly =
        overview['currentWeeklyReport'] as Map<String, dynamic>?;
    Map<String, dynamic>? selectedWeeklyReport;
    if (_selectedWeeklyReportId != null) {
      for (final item in weeklyReports) {
        if (_intFromApi(item['id']) == _selectedWeeklyReportId) {
          selectedWeeklyReport = item;
          break;
        }
      }
    }
    final trainerFocusedReport =
        selectedWeeklyReport ?? currentWeekly ?? weeklyReports.firstOrNull;
    final hasWeeklyReportForCurrentWeek =
        overview['hasWeeklyReportForCurrentWeek'] == true;
    final canCreateWeeklyReport = overview['canCreateWeeklyReport'] == true;
    final canEditCurrentWeeklyReport =
        overview['canEditCurrentWeeklyReport'] == true;
    final finalReport = overview['finalReport'] as Map<String, dynamic>?;
    final finalQuestions =
        (overview['finalReportQuestions'] as List<dynamic>? ?? [])
            .whereType<Map<String, dynamic>>()
            .toList();
    final requiredHours =
        double.tryParse('${overview['requiredTrainingHours'] ?? 0}') ?? 0;
    final completedHours =
        double.tryParse('${overview['completedTrainingHours'] ?? 0}') ?? 0;
    final showFinalPrompt = overview['shouldShowFinalReportPrompt'] == true;
    final canSubmitFinal = overview['canSubmitFinalReport'] == true;

    final selectorItems = <(String, String, IconData)>[
      ('weekly', 'Weekly Report', Icons.event_note_outlined),
      if (!_isTrainer) ('final', 'Final Report', Icons.fact_check_outlined),
    ];

    return Column(
      children: [
        Container(
          width: double.infinity,
          padding: const EdgeInsets.fromLTRB(20, 12, 20, 8),
          color: Theme.of(context).scaffoldBackgroundColor,
          child: _sectionSelector(
            selected: _reportsSection,
            items: [
              for (final item in selectorItems) (item.$1, item.$2, item.$3),
            ],
            onSelected: (value) => setState(() => _reportsSection = value),
          ),
        ),
        Expanded(
          child: ListView(
            padding: const EdgeInsets.all(24),
            children: [
              if (_reportsSection == 'weekly') ...[
                _featureCard(
                  title:
                      _isTrainer ? 'Weekly Reports Review' : 'My Weekly Report',
                  icon: Icons.event_note_outlined,
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        _isTrainer
                            ? 'Review the trainee weekly report and either mark it as viewed or send it back with a comment.'
                            : canCreateWeeklyReport
                                ? 'You can submit one weekly report for this week.'
                                : 'A weekly report already exists for the current week. You cannot create another one this week.',
                      ),
                      const SizedBox(height: 14),
                      if (!_isTrainer) ...[
                        if (canCreateWeeklyReport && currentWeekly == null) ...[
                          TextField(
                            controller: _weeklyReportSummary,
                            minLines: 8,
                            maxLines: 12,
                            decoration: const InputDecoration(
                              labelText: 'Weekly report',
                              alignLabelWithHint: true,
                              hintText: 'Write what you completed this week...',
                            ),
                          ),
                          const SizedBox(height: 12),
                          FilledButton.icon(
                            onPressed: _submittingWeeklyReport
                                ? null
                                : _submitWeeklyReport,
                            icon: const Icon(Icons.send_rounded),
                            label: const Text('Submit Weekly Report'),
                          ),
                        ] else if (currentWeekly != null &&
                            canEditCurrentWeeklyReport) ...[
                          _buildReportStatusCard(currentWeekly),
                          const SizedBox(height: 12),
                          _buildReadOnlyReportBody(currentWeekly),
                          if ('${currentWeekly['trainer_comment'] ?? ''}'
                              .trim()
                              .isNotEmpty) ...[
                            const SizedBox(height: 12),
                            Container(
                              width: double.infinity,
                              padding: const EdgeInsets.all(12),
                              decoration: BoxDecoration(
                                color: _softSurface,
                                borderRadius: BorderRadius.circular(14),
                                border: Border.all(color: _borderColor),
                              ),
                              child: Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                                  Text(
                                    'Trainer Comment',
                                    style: Theme.of(context)
                                        .textTheme
                                        .titleSmall
                                        ?.copyWith(fontWeight: FontWeight.w800),
                                  ),
                                  const SizedBox(height: 6),
                                  Text('${currentWeekly['trainer_comment']}'),
                                ],
                              ),
                            ),
                          ],
                          const SizedBox(height: 12),
                          Wrap(
                            spacing: 10,
                            runSpacing: 10,
                            children: [
                              FilledButton.icon(
                                onPressed: () => _openWeeklyReportEditor(
                                  '${currentWeekly['summary'] ?? ''}',
                                ),
                                icon: const Icon(Icons.edit_outlined),
                                label: const Text('Edit Report'),
                              ),
                              if (_weeklyReportEditorOpen)
                                OutlinedButton.icon(
                                  onPressed: _closeWeeklyReportEditor,
                                  icon: const Icon(Icons.close_rounded),
                                  label: const Text('Cancel'),
                                ),
                            ],
                          ),
                          if (_weeklyReportEditorOpen) ...[
                            const SizedBox(height: 16),
                            Container(
                              width: double.infinity,
                              padding: const EdgeInsets.all(16),
                              decoration: BoxDecoration(
                                color: _softSurface,
                                borderRadius: BorderRadius.circular(18),
                                border: Border.all(color: _borderColor),
                              ),
                              child: Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                                  Text(
                                    'Edit Weekly Report',
                                    style: Theme.of(context)
                                        .textTheme
                                        .titleMedium
                                        ?.copyWith(fontWeight: FontWeight.w800),
                                  ),
                                  const SizedBox(height: 10),
                                  TextField(
                                    controller: _weeklyReportSummary,
                                    minLines: 8,
                                    maxLines: 12,
                                    decoration: const InputDecoration(
                                      labelText: 'Weekly report',
                                      alignLabelWithHint: true,
                                      hintText:
                                          'Update the report based on the trainer comment...',
                                    ),
                                  ),
                                  const SizedBox(height: 12),
                                  FilledButton.icon(
                                    onPressed: _submittingWeeklyReport
                                        ? null
                                        : _submitWeeklyReport,
                                    icon: const Icon(Icons.send_rounded),
                                    label: const Text('Resubmit Weekly Report'),
                                  ),
                                ],
                              ),
                            ),
                          ],
                        ] else ...[
                          if (hasWeeklyReportForCurrentWeek &&
                              currentWeekly != null) ...[
                            _buildReportStatusCard(currentWeekly),
                            const SizedBox(height: 12),
                            _buildReadOnlyReportBody(currentWeekly),
                          ] else
                            Text(
                              'No weekly report is available for the current week yet.',
                              style: TextStyle(
                                color: _isDark
                                    ? const Color(0xFF94A3B8)
                                    : const Color(0xFF64748B),
                              ),
                            ),
                        ],
                      ] else ...[
                        if (trainerFocusedReport == null)
                          Text(
                            'No weekly reports are available for review yet.',
                            style: TextStyle(
                              color: _isDark
                                  ? const Color(0xFF94A3B8)
                                  : const Color(0xFF64748B),
                            ),
                          )
                        else ...[
                          _buildReportStatusCard(trainerFocusedReport),
                          const SizedBox(height: 12),
                          _buildReadOnlyReportBody(trainerFocusedReport),
                          const SizedBox(height: 12),
                          if ('${trainerFocusedReport['status'] ?? ''}' ==
                                  'submitted' ||
                              '${trainerFocusedReport['status'] ?? ''}' ==
                                  'needs_revision')
                            Wrap(
                              spacing: 10,
                              runSpacing: 10,
                              children: [
                                FilledButton.icon(
                                  onPressed: () => _markWeeklyReportViewed(
                                    _intFromApi(trainerFocusedReport['id']) ??
                                        0,
                                  ),
                                  icon: const Icon(Icons.visibility_outlined),
                                  label: const Text('Mark as Viewed'),
                                ),
                                OutlinedButton.icon(
                                  onPressed: () => _requestWeeklyReportRevision(
                                    _intFromApi(trainerFocusedReport['id']) ??
                                        0,
                                  ),
                                  icon: const Icon(Icons.comment_outlined),
                                  label: const Text('Add Comment'),
                                ),
                              ],
                            ),
                        ],
                      ],
                    ],
                  ),
                ),
                const SizedBox(height: 16),
                _featureCard(
                  title: 'Weekly History',
                  icon: Icons.history_rounded,
                  child: weeklyReports.isEmpty
                      ? const Text('No weekly reports yet.')
                      : Column(
                          children: [
                            for (final item in weeklyReports)
                              ListTile(
                                contentPadding: EdgeInsets.zero,
                                selected: _selectedWeeklyReportId ==
                                    _intFromApi(item['id']),
                                onTap: _isTrainer
                                    ? () => setState(() {
                                          _selectedWeeklyReportId =
                                              _intFromApi(item['id']);
                                        })
                                    : null,
                                title: Text(
                                  'Week ${item['week_number']} / ${item['week_year']}',
                                ),
                                subtitle: Text(
                                  '${item['status_label'] ?? ''} | Submitted: ${_formatReportDateTime(item['submitted_at'])}${'${item['trainer_comment'] ?? ''}'.trim().isNotEmpty ? ' | ${item['trainer_comment']}' : ''}',
                                ),
                              ),
                          ],
                        ),
                ),
              ] else ...[
                _featureCard(
                  title: 'Final Report',
                  icon: Icons.fact_check_outlined,
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        'Required company hours: ${requiredHours.toStringAsFixed(requiredHours.truncateToDouble() == requiredHours ? 0 : 1)} | Completed: ${completedHours.toStringAsFixed(completedHours.truncateToDouble() == completedHours ? 0 : 1)}',
                      ),
                      const SizedBox(height: 12),
                      if (!showFinalPrompt)
                        Text(
                          'The final report will appear here after you complete the required company training hours.',
                          style: TextStyle(
                            color: _isDark
                                ? const Color(0xFF94A3B8)
                                : const Color(0xFF64748B),
                          ),
                        )
                      else if (finalReport != null) ...[
                        Text(
                          'Final report status: ${'${finalReport['status'] ?? 'submitted'}' == 'viewed' ? 'Viewed by HR' : 'Submitted'}',
                          style: Theme.of(context).textTheme.titleMedium,
                        ),
                        const SizedBox(height: 12),
                        for (final answer
                            in (finalReport['answers'] as List<dynamic>? ?? [])
                                .whereType<Map<String, dynamic>>())
                          Padding(
                            padding: const EdgeInsets.only(bottom: 12),
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                Text(
                                  '${answer['question_text'] ?? ''}',
                                  style: Theme.of(context)
                                      .textTheme
                                      .titleSmall
                                      ?.copyWith(fontWeight: FontWeight.w800),
                                ),
                                const SizedBox(height: 6),
                                Text('${answer['answer_text'] ?? ''}'),
                              ],
                            ),
                          ),
                      ] else if (canSubmitFinal) ...[
                        for (final question in finalQuestions) ...[
                          Text(
                            '${question['question_text'] ?? ''}',
                            style: Theme.of(context)
                                .textTheme
                                .titleSmall
                                ?.copyWith(fontWeight: FontWeight.w800),
                          ),
                          const SizedBox(height: 6),
                          TextField(
                            controller: _finalReportAnswerControllers[
                                _intFromApi(question['id'])],
                            minLines: 3,
                            maxLines: 6,
                            decoration: const InputDecoration(
                              labelText: 'Your answer',
                              alignLabelWithHint: true,
                            ),
                          ),
                          const SizedBox(height: 12),
                        ],
                        FilledButton.icon(
                          onPressed: _submittingFinalReport
                              ? null
                              : _submitFinalReport,
                          icon: const Icon(Icons.assignment_turned_in_outlined),
                          label: const Text('Submit Final Report'),
                        ),
                      ],
                    ],
                  ),
                ),
              ],
            ],
          ),
        ),
      ],
    );
  }

  Widget _buildReportStatusCard(Map<String, dynamic> report) {
    final status = '${report['status'] ?? ''}';
    final color = status == 'viewed'
        ? const Color(0xFF22C55E)
        : status == 'needs_revision'
            ? const Color(0xFFF59E0B)
            : _accentColorDark;
    return Container(
      width: double.infinity,
      padding: const EdgeInsets.all(12),
      decoration: BoxDecoration(
        color: _softSurface,
        borderRadius: BorderRadius.circular(14),
        border: Border.all(color: _borderColor),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(
            '${report['status_label'] ?? ''}',
            style: Theme.of(context).textTheme.titleMedium?.copyWith(
                  fontWeight: FontWeight.w800,
                  color: color,
                ),
          ),
          const SizedBox(height: 4),
          Text('Week ${report['week_number']} / ${report['week_year']}'),
          const SizedBox(height: 4),
          Text('Submitted: ${_formatReportDateTime(report['submitted_at'])}'),
        ],
      ),
    );
  }

  Widget _buildReadOnlyReportBody(Map<String, dynamic> report) {
    return Container(
      width: double.infinity,
      padding: const EdgeInsets.all(14),
      decoration: BoxDecoration(
        color: _softSurface,
        borderRadius: BorderRadius.circular(14),
        border: Border.all(color: _borderColor),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(
            '${report['summary'] ?? ''}',
            style: Theme.of(context).textTheme.bodyMedium,
          ),
          if ('${report['trainer_comment'] ?? ''}'.trim().isNotEmpty) ...[
            const SizedBox(height: 12),
            Text(
              'Trainer comment',
              style: Theme.of(context)
                  .textTheme
                  .titleSmall
                  ?.copyWith(fontWeight: FontWeight.w800),
            ),
            const SizedBox(height: 6),
            Text('${report['trainer_comment']}'),
          ],
        ],
      ),
    );
  }

  Widget _buildCodeHubPage() {
    return Column(
      children: [
        Container(
          width: double.infinity,
          color: Theme.of(context).scaffoldBackgroundColor,
          padding: const EdgeInsets.fromLTRB(16, 10, 16, 8),
          child: _sectionSelector(
            selected: _codeSection,
            items: const [
              ('workspace', 'Workspace', Icons.code_outlined),
              ('tools', 'Tools', Icons.integration_instructions_outlined),
            ],
            onSelected: (value) => _codeSection = value,
          ),
        ),
        Expanded(
          child: _codeSection == 'tools'
              ? _buildCodeToolsPage()
              : IdeWorkspaceTab(
                  apiBaseUrl: apiBaseUrl,
                  token: widget.session.token,
                  traineeId: _activeTraineeId,
                  currentUserRole: widget.session.user.role,
                  onAssistantContextChanged: _handleAssistantCodeContextChanged,
                  partnerName: _isTrainer
                      ? _selectedTraineeName
                      : _cleanDisplayName(
                          '${_workspace?['assignment']?['trainer_name'] ?? 'Trainer'}'),
                ),
        ),
      ],
    );
  }

  Widget _buildMentorPage() {
    return Column(
      children: [
        Container(
          width: double.infinity,
          padding: const EdgeInsets.fromLTRB(20, 12, 20, 8),
          color: Theme.of(context).scaffoldBackgroundColor,
          child: _sectionSelector(
            selected: _mentorSection,
            items: [
              ('assistant', 'Assistant', Icons.smart_toy_outlined),
              ('whiteboard', 'Whiteboard', Icons.draw_outlined),
            ],
            onSelected: (value) => _mentorSection = value,
          ),
        ),
        Expanded(
          child: switch (_mentorSection) {
            'whiteboard' => _buildWhiteboardPage(),
            _ => _buildAssistantPage(),
          },
        ),
      ],
    );
  }

  Widget _buildTwoColumnFeature(Widget left, Widget right) {
    return LayoutBuilder(
      builder: (context, constraints) {
        if (constraints.maxWidth < 900) {
          return Column(
            children: [
              left,
              const SizedBox(height: 16),
              right,
            ],
          );
        }
        return Row(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Expanded(child: left),
            const SizedBox(width: 16),
            Expanded(child: right),
          ],
        );
      },
    );
  }

  Widget _featureCard({
    required String title,
    required IconData icon,
    required Widget child,
  }) {
    return Card(
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                Icon(icon, color: _accentColorDark),
                const SizedBox(width: 10),
                Expanded(
                  child: Text(
                    title,
                    style: Theme.of(context).textTheme.titleMedium?.copyWith(
                          fontWeight: FontWeight.w800,
                        ),
                  ),
                ),
              ],
            ),
            const SizedBox(height: 12),
            child,
          ],
        ),
      ),
    );
  }

  Widget _buildReviewPage() {
    if (!_isTrainer) {
      return _buildFeaturePage(
        title: 'My Review & Feedback',
        subtitle:
            'See your current task status, latest submission, trainer feedback, and the review comments you still need to fix.',
        icon: Icons.rate_review_outlined,
        children: [
          _buildTwoColumnFeature(
            _featureCard(
              title: 'Selected Task',
              icon: Icons.assignment_turned_in_outlined,
              child: _buildTraineeReviewWorkspace(),
            ),
            _featureCard(
              title: 'Action Items',
              icon: Icons.rule_folder_outlined,
              child: _buildTraineeReviewSummary(),
            ),
          ),
        ],
      );
    }
    return _buildFeaturePage(
      title:
          _isTrainer ? 'Code Review For $_selectedTraineeName' : 'Code Review',
      subtitle:
          'Pull-request style training review: snapshots, line/block/file comments, suggestions, warnings, ratings, and review decisions.',
      icon: Icons.rate_review_outlined,
      children: [
        _buildTwoColumnFeature(
          _featureCard(
            title: 'Review Workspace',
            icon: Icons.account_tree_outlined,
            child: _buildCodeReviewSystem(),
          ),
          _featureCard(
            title: 'Review Summary',
            icon: Icons.analytics_outlined,
            child: _buildReviewSummary(),
          ),
        ),
      ],
    );
  }

  List<WorkspaceReviewComment> _traineeReviewCommentsForSelectedTask() {
    final taskTitle = '${_taskDetails?['task']?['title'] ?? ''}'.trim();
    if (taskTitle.isEmpty) {
      return _reviewComments;
    }
    final filtered = _reviewComments
        .where((item) => item.taskTitle == null || item.taskTitle == taskTitle)
        .toList();
    return filtered.isEmpty ? _reviewComments : filtered;
  }

  WorkspaceReviewComment? _selectedTraineeReviewComment() {
    final comments = _traineeReviewCommentsForSelectedTask();
    if (comments.isEmpty) return null;
    final selectedId = _selectedTraineeReviewCommentId;
    if (selectedId != null) {
      for (final comment in comments) {
        if (comment.id == selectedId) {
          return comment;
        }
      }
    }
    return comments.first;
  }

  void _selectTraineeReviewComment(WorkspaceReviewComment comment) {
    setState(() {
      _selectedTraineeReviewCommentId = comment.id;
    });
  }

  Widget _buildTraineeReviewWorkspace() {
    final task = _taskDetails?['task'] as Map<String, dynamic>?;
    final submissions =
        _taskDetails?['submissions'] as List<dynamic>? ?? const [];
    final latestSubmission = submissions.isNotEmpty
        ? submissions.first as Map<String, dynamic>
        : null;
    final comments = _traineeReviewCommentsForSelectedTask();
    final selectedComment = _selectedTraineeReviewComment();
    final pendingCount =
        comments.where((item) => item.status != 'resolved').length;

    if (task == null) {
      return const Text(
        'Select a task first. This screen will then show your latest submission and the trainer feedback saved for it.',
      );
    }

    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Row(
          children: [
            Expanded(
              child: Text(
                '${task['title'] ?? 'Task'}',
                style: const TextStyle(
                  fontWeight: FontWeight.w700,
                  fontSize: 16,
                ),
              ),
            ),
            _StatusBadge(label: '${task['status'] ?? 'todo'}'),
          ],
        ),
        const SizedBox(height: 8),
        Text('Due: ${_prettyDueAt(task['due_at'])}'),
        const SizedBox(height: 4),
        Text(_timeLeftLabel(task['due_at'])),
        if ('${task['description'] ?? ''}'.trim().isNotEmpty) ...[
          const SizedBox(height: 10),
          Text('${task['description']}'),
        ],
        const SizedBox(height: 16),
        Wrap(
          spacing: 8,
          runSpacing: 8,
          children: [
            _StatusBadge(label: 'Review comments ${comments.length}'),
            _StatusBadge(label: 'Pending $pendingCount'),
            _StatusBadge(label: 'Submissions ${submissions.length}'),
          ],
        ),
        const SizedBox(height: 16),
        Text(
          'Review queue',
          style: Theme.of(context).textTheme.titleMedium,
        ),
        const SizedBox(height: 8),
        if (comments.isEmpty)
          const Text('No review comments are attached to this task yet.')
        else
          for (final comment in comments.take(6))
            Padding(
              padding: const EdgeInsets.only(bottom: 8),
              child: InkWell(
                borderRadius: BorderRadius.circular(16),
                onTap: () => _selectTraineeReviewComment(comment),
                child: Container(
                  padding: const EdgeInsets.all(12),
                  decoration: BoxDecoration(
                    color: identical(selectedComment, comment)
                        ? _accentSurface
                        : _softSurface,
                    borderRadius: BorderRadius.circular(16),
                    border: Border.all(
                      color: identical(selectedComment, comment)
                          ? _accentColor
                          : _borderColor,
                    ),
                  ),
                  child: Row(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Icon(
                        comment.status == 'resolved'
                            ? Icons.check_circle_outline
                            : comment.status == 'still_working'
                                ? Icons.hourglass_bottom_outlined
                                : Icons.comment_outlined,
                        color: comment.status == 'resolved'
                            ? const Color(0xFF16A34A)
                            : comment.status == 'still_working'
                                ? const Color(0xFFF59E0B)
                                : _accentColorDark,
                      ),
                      const SizedBox(width: 10),
                      Expanded(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text(
                              '${comment.filePath}:${comment.lineNumber}',
                              style:
                                  const TextStyle(fontWeight: FontWeight.w700),
                            ),
                            const SizedBox(height: 4),
                            Text(
                              comment.body,
                              maxLines: 2,
                              overflow: TextOverflow.ellipsis,
                            ),
                            const SizedBox(height: 4),
                            Text(
                              '${comment.statusLabel} • ${comment.typeLabel}',
                              style: TextStyle(
                                color: _accentColorDark,
                                fontSize: 12,
                              ),
                            ),
                          ],
                        ),
                      ),
                    ],
                  ),
                ),
              ),
            ),
        if (latestSubmission != null) ...[
          const SizedBox(height: 16),
          Text(
            'Latest submission',
            style: Theme.of(context).textTheme.titleMedium,
          ),
          const SizedBox(height: 8),
          _SubmissionCard(submission: latestSubmission),
        ] else ...[
          const SizedBox(height: 16),
          const Text('You have not submitted this task yet.'),
        ],
      ],
    );
  }

  Widget _buildTraineeReviewSummary() {
    final task = _taskDetails?['task'] as Map<String, dynamic>?;
    final submissions =
        _taskDetails?['submissions'] as List<dynamic>? ?? const [];
    final latestSubmission = submissions.isNotEmpty
        ? submissions.first as Map<String, dynamic>
        : null;
    final comments = _traineeReviewCommentsForSelectedTask();
    final selectedComment = _selectedTraineeReviewComment();
    final openComments = comments.where((item) => item.status == 'open').length;
    final workingComments =
        comments.where((item) => item.status == 'still_working').length;
    final resolvedComments =
        comments.where((item) => item.status == 'resolved').length;
    final latestStatus = '${latestSubmission?['status'] ?? 'not_submitted'}';
    final latestFeedback =
        '${latestSubmission?['trainer_feedback'] ?? ''}'.trim();

    String nextStep;
    if (latestSubmission == null) {
      nextStep =
          'Submit your work for the selected task so the trainer can review it.';
    } else if (latestStatus == 'needs_revision') {
      nextStep =
          'Your trainer requested changes. Fix the points below, then upload a new submission.';
    } else if (latestStatus == 'approved') {
      nextStep =
          'This submission was approved. You can move to the next task or review the feedback one last time.';
    } else if (openComments > 0 || workingComments > 0) {
      nextStep =
          'You still have review comments to handle before this task is fully clean.';
    } else {
      nextStep = 'Your submission is waiting for trainer review.';
    }

    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Wrap(
          spacing: 8,
          runSpacing: 8,
          children: [
            _StatusBadge(label: 'Task ${task?['status'] ?? 'todo'}'),
            _StatusBadge(label: 'Submissions ${submissions.length}'),
            _StatusBadge(label: 'Open comments $openComments'),
            _StatusBadge(label: 'In progress $workingComments'),
            _StatusBadge(label: 'Resolved $resolvedComments'),
          ],
        ),
        const SizedBox(height: 16),
        Text(
          selectedComment == null
              ? 'What you should do now'
              : 'Selected review comment',
          style: Theme.of(context).textTheme.titleMedium,
        ),
        const SizedBox(height: 8),
        if (selectedComment == null)
          Text(nextStep)
        else ...[
          Text(
            '${selectedComment.filePath}:${selectedComment.lineNumber}',
            style: const TextStyle(fontWeight: FontWeight.w700),
          ),
          const SizedBox(height: 6),
          Text(selectedComment.body),
          const SizedBox(height: 8),
          Wrap(
            spacing: 8,
            runSpacing: 8,
            children: [
              _StatusBadge(label: selectedComment.statusLabel),
              _StatusBadge(label: selectedComment.typeLabel),
              _StatusBadge(label: selectedComment.scopeLabel),
            ],
          ),
          const SizedBox(height: 12),
          Row(
            children: [
              FilledButton.icon(
                onPressed: () => _switchToTab(4),
                icon: const Icon(Icons.code_rounded),
                label: const Text('Open Code'),
              ),
              const SizedBox(width: 8),
              OutlinedButton(
                onPressed: selectedComment.status == 'still_working'
                    ? null
                    : () => _markReviewCommentStillWorking(selectedComment),
                child: const Text('Still Working'),
              ),
              const SizedBox(width: 8),
              OutlinedButton(
                onPressed: selectedComment.status == 'resolved'
                    ? null
                    : () => _resolveReviewComment(selectedComment),
                child: const Text('Resolved'),
              ),
            ],
          ),
          const SizedBox(height: 8),
          Text(
            'Comment by ${selectedComment.author}',
            style: TextStyle(
              color:
                  _isDark ? const Color(0xFF94A3B8) : const Color(0xFF64748B),
              fontSize: 12,
            ),
          ),
        ],
        const SizedBox(height: 16),
        Text(
          'Latest trainer feedback',
          style: Theme.of(context).textTheme.titleMedium,
        ),
        const SizedBox(height: 8),
        Text(
          latestFeedback.isEmpty
              ? 'No trainer feedback has been saved on your latest submission yet.'
              : latestFeedback,
        ),
        const SizedBox(height: 16),
        Text(
          'Review decision',
          style: Theme.of(context).textTheme.titleMedium,
        ),
        const SizedBox(height: 8),
        _StatusBadge(label: _reviewDecision.replaceAll('_', ' ')),
      ],
    );
  }

  Widget _buildCodeToolsPage() {
    return _buildFeaturePage(
      title: 'Code Tools',
      subtitle:
          'Git integration, debugger workflow, multi-file search hooks, extension slots, snippets, linters, and project automation around the Code tab.',
      icon: Icons.integration_instructions_outlined,
      children: [
        _featureCard(
          title: 'Git, Debugger, Search, Extensions',
          icon: Icons.terminal_outlined,
          child: _buildCodePowerTools(),
        ),
      ],
    );
  }

  Widget _buildAssistantPage() {
    return _buildFeaturePage(
      title: _isTrainer ? 'Workspace Assistant Monitor' : 'Workspace Assistant',
      subtitle:
          'A focused assistant for project guidance, code understanding, task support, and workspace progress.',
      icon: Icons.psychology_alt_outlined,
      children: [
        _featureCard(
          title: 'Assistant Conversation',
          icon: Icons.smart_toy_outlined,
          child: _buildAiAssistant(),
        ),
      ],
    );
  }

  Widget _buildLearningPage() {
    return _buildFeaturePage(
      title: _isTrainer
          ? 'Learning Path For $_selectedTraineeName'
          : 'Learning Path',
      subtitle: _isTrainer
          ? 'Dynamic trainee progress from tasks, reviews, submissions, evaluations, and achievements.'
          : 'Your learning path, progress, evaluations, quizzes, coding challenges, and achievements.',
      icon: Icons.school_outlined,
      children: [
        _buildTwoColumnFeature(
          _featureCard(
            title: 'Skill Tree',
            icon: Icons.account_tree_outlined,
            child: _buildSkillTree(),
          ),
          _featureCard(
            title: 'Auto Evaluation',
            icon: Icons.fact_check_outlined,
            child: _buildAutoEvaluation(),
          ),
        ),
        const SizedBox(height: 16),
        if (_isTrainer)
          _buildTwoColumnFeature(
            _featureCard(
              title: 'Trainer Learning Controls',
              icon: Icons.tune_outlined,
              child: _buildTrainerLearningControls(),
            ),
            _featureCard(
              title: 'Achievements',
              icon: Icons.workspace_premium_outlined,
              child: _buildAchievements(),
            ),
          )
        else
          _buildTwoColumnFeature(
            _featureCard(
              title: 'Quiz & Coding Challenges',
              icon: Icons.quiz_outlined,
              child: _buildQuizChallenges(),
            ),
            _featureCard(
              title: 'Achievements',
              icon: Icons.workspace_premium_outlined,
              child: _buildAchievements(),
            ),
          ),
      ],
    );
  }

  Widget _buildNotesPage() {
    return _buildFeaturePage(
      title:
          _isTrainer ? 'Training Notes For $_selectedTraineeName' : 'My Notes',
      subtitle:
          'Markdown notes, snippets, linked tasks, trainer feedback, and resources attached to the workspace.',
      icon: Icons.sticky_note_2_outlined,
      children: [
        _featureCard(
          title: 'Notes System',
          icon: Icons.notes_outlined,
          child: _buildNotesSystem(),
        ),
      ],
    );
  }

  Widget _buildWhiteboardPage() {
    return _buildFeaturePage(
      title: 'Whiteboard',
      subtitle:
          'A shared visual space for algorithms, architecture, database design, and quick explanation sketches.',
      icon: Icons.draw_outlined,
      children: [
        _featureCard(
          title: 'Live Board',
          icon: Icons.edit_outlined,
          child: _buildWhiteboard(),
        ),
      ],
    );
  }

  Widget _buildReplayPage() {
    return _buildFeaturePage(
      title: _isTrainer
          ? 'Replay Training For $_selectedTraineeName'
          : 'Replay Training',
      subtitle:
          'Observable learning timeline: chat, review decisions, checkpoints, terminal moments, pauses, and code progress events.',
      icon: Icons.history_toggle_off_outlined,
      children: [
        _buildTwoColumnFeature(
          _featureCard(
            title: 'Session Recording',
            icon: Icons.fiber_manual_record_outlined,
            child: _buildSessionRecording(),
          ),
          _featureCard(
            title: 'Code Timeline Replay',
            icon: Icons.timeline_outlined,
            child: _buildCodeTimelineReplay(),
          ),
        ),
      ],
    );
  }

  Widget _buildMentorshipRoomsPage() {
    return _buildFeaturePage(
      title: 'Mentorship Rooms',
      subtitle:
          'Group training rooms for one trainer and multiple trainees with chat, shared resources, whiteboard, and live session events.',
      icon: Icons.groups_2_outlined,
      children: [
        _buildTwoColumnFeature(
          _featureCard(
            title: 'Rooms',
            icon: Icons.meeting_room_outlined,
            child: _buildMentorshipTools(),
          ),
          _featureCard(
            title: 'Smart Notifications',
            icon: Icons.notifications_active_outlined,
            child: _buildSmartNotifications(),
          ),
        ),
      ],
    );
  }

  Widget _buildCodeReviewSystem() {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Row(
          children: [
            Expanded(
              flex: 3,
              child: TextField(
                controller: _reviewFilePath,
                decoration: const InputDecoration(labelText: 'File path'),
              ),
            ),
            const SizedBox(width: 8),
            Expanded(
              child: TextField(
                controller: _reviewLineNumber,
                decoration: const InputDecoration(labelText: 'Line'),
                keyboardType: TextInputType.number,
              ),
            ),
            if (_reviewScope == 'block') ...[
              const SizedBox(width: 8),
              Expanded(
                child: TextField(
                  controller: _reviewBlockEndLine,
                  decoration: const InputDecoration(labelText: 'End line'),
                  keyboardType: TextInputType.number,
                ),
              ),
            ],
          ],
        ),
        const SizedBox(height: 8),
        Row(
          children: [
            Expanded(
              child: DropdownButtonFormField<String>(
                value: _reviewScope,
                decoration: const InputDecoration(labelText: 'Comment scope'),
                items: const [
                  DropdownMenuItem(value: 'line', child: Text('Line')),
                  DropdownMenuItem(value: 'block', child: Text('Block')),
                  DropdownMenuItem(value: 'file', child: Text('Whole file')),
                ],
                onChanged: (value) =>
                    setState(() => _reviewScope = value ?? 'line'),
              ),
            ),
            const SizedBox(width: 8),
            Expanded(
              child: DropdownButtonFormField<String>(
                value: _reviewType,
                decoration: const InputDecoration(labelText: 'Comment type'),
                items: const [
                  DropdownMenuItem(value: 'note', child: Text('Note')),
                  DropdownMenuItem(
                      value: 'suggestion', child: Text('Suggestion')),
                  DropdownMenuItem(value: 'warning', child: Text('Warning')),
                ],
                onChanged: (value) =>
                    setState(() => _reviewType = value ?? 'note'),
              ),
            ),
          ],
        ),
        const SizedBox(height: 8),
        TextField(
          controller: _reviewComment,
          decoration: const InputDecoration(
            labelText: 'Review note, suggestion, warning, or trainee reply',
          ),
          maxLines: 3,
        ),
        const SizedBox(height: 10),
        Wrap(
          spacing: 8,
          runSpacing: 8,
          children: [
            FilledButton.icon(
              onPressed: _addReviewComment,
              icon: const Icon(Icons.add_comment_outlined),
              label: const Text('Add Comment'),
            ),
            OutlinedButton.icon(
              onPressed: () => _setReviewDecision('approved'),
              icon: const Icon(Icons.verified_outlined),
              label: const Text('Approve'),
            ),
            OutlinedButton.icon(
              onPressed: () => _setReviewDecision('request_changes'),
              icon: const Icon(Icons.rule_folder_outlined),
              label: const Text('Request Changes'),
            ),
            OutlinedButton.icon(
              onPressed: () => _setReviewDecision('needs_discussion'),
              icon: const Icon(Icons.forum_outlined),
              label: const Text('Needs Discussion'),
            ),
          ],
        ),
        const SizedBox(height: 10),
        Text('Decision: ${_reviewDecision.replaceAll('_', ' ')}'),
        const SizedBox(height: 10),
        if (_reviewComments.isEmpty)
          const Text('No review comments yet.')
        else
          for (final comment in _reviewComments.take(4))
            ListTile(
              dense: true,
              contentPadding: EdgeInsets.zero,
              leading: Icon(
                comment.status == 'resolved'
                    ? Icons.check_circle_outline
                    : comment.status == 'still_working'
                        ? Icons.hourglass_bottom_outlined
                        : Icons.comment_outlined,
                color: comment.status == 'resolved'
                    ? const Color(0xFF16A34A)
                    : comment.status == 'still_working'
                        ? const Color(0xFFF59E0B)
                        : _accentColorDark,
              ),
              title: Text('${comment.filePath}:${comment.lineNumber}'),
              subtitle: Text(
                '${comment.scopeLabel} â€¢ ${comment.typeLabel} â€¢ ${comment.statusLabel}\n${comment.body}\n${comment.author}',
              ),
              isThreeLine: true,
              trailing: Wrap(
                spacing: 4,
                children: [
                  TextButton(
                    onPressed: comment.status == 'resolved'
                        ? null
                        : () => _resolveReviewComment(comment),
                    child: Text(
                        comment.status == 'resolved' ? 'Resolved' : 'Resolve'),
                  ),
                  TextButton(
                    onPressed: comment.status == 'still_working'
                        ? null
                        : () => _markReviewCommentStillWorking(comment),
                    child: const Text('Still working'),
                  ),
                ],
              ),
            ),
      ],
    );
  }

  Widget _buildReviewSummary() {
    final open = _reviewComments.where((item) => item.status == 'open').length;
    final working =
        _reviewComments.where((item) => item.status == 'still_working').length;
    final resolved =
        _reviewComments.where((item) => item.status == 'resolved').length;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Wrap(
          spacing: 8,
          runSpacing: 8,
          children: [
            _StatusBadge(label: 'Open $open'),
            _StatusBadge(label: 'Still working $working'),
            _StatusBadge(label: 'Resolved $resolved'),
            _StatusBadge(label: _reviewDecision.replaceAll('_', ' ')),
          ],
        ),
        const SizedBox(height: 16),
        _ratingSlider(
          label: 'Cleanliness',
          value: _reviewCleanliness,
          onChanged: (value) => setState(() => _reviewCleanliness = value),
        ),
        _ratingSlider(
          label: 'Performance',
          value: _reviewPerformance,
          onChanged: (value) => setState(() => _reviewPerformance = value),
        ),
        _ratingSlider(
          label: 'Architecture',
          value: _reviewArchitecture,
          onChanged: (value) => setState(() => _reviewArchitecture = value),
        ),
        const SizedBox(height: 12),
        const Text(
          'Trainer workflow: open a shared snapshot in Code, inspect files, add line/block/file feedback, then approve, request changes, or mark the review for discussion.',
        ),
        const SizedBox(height: 8),
        const Text(
          'Trainee workflow: read comments beside the file/line, reply with a note, mark items as still working or resolved, then upload a new snapshot.',
        ),
      ],
    );
  }

  Widget _ratingSlider({
    required String label,
    required double value,
    required ValueChanged<double> onChanged,
  }) {
    return Row(
      children: [
        SizedBox(width: 110, child: Text(label)),
        Expanded(
          child: Slider(
            min: 1,
            max: 5,
            divisions: 4,
            value: value,
            label: value.round().toString(),
            onChanged: _isTrainer ? onChanged : null,
          ),
        ),
        SizedBox(width: 36, child: Text('${value.round()}/5')),
      ],
    );
  }

  Widget _buildAssistantRules() {
    final tasks = _workspace?['tasks'] as List<dynamic>? ?? [];
    final traineeQuestions =
        _aiMessages.where((item) => item.role == 'trainee').length;
    final openReviews =
        _reviewComments.where((item) => item.status != 'resolved').length;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        if (_isTrainer) ...[
          const Text('Training rules'),
          const SizedBox(height: 8),
          const Wrap(
            spacing: 8,
            runSpacing: 8,
            children: [
              Chip(label: Text('Hints only')),
              Chip(label: Text('Explain first')),
              Chip(label: Text('Do not give full solution')),
              Chip(label: Text('Show tests')),
            ],
          ),
          const SizedBox(height: 12),
          Text('Visible trainee questions: $traineeQuestions'),
        ] else ...[
          const Text(
            'Ask about the current task, project structure, terminal errors, tests, bad practices, API design, or performance. The answer now comes from the server assistant so everyone benefits from the same learned patterns.',
          ),
          const SizedBox(height: 12),
          Wrap(
            spacing: 8,
            runSpacing: 8,
            children: [
              ActionChip(
                label: const Text('Explain this error'),
                onPressed: () {
                  _aiPrompt.text = 'Explain this error and give hints only';
                  _sendAiPrompt();
                },
              ),
              ActionChip(
                label: const Text('Build API'),
                onPressed: () {
                  _aiPrompt.text = 'How do I build an API here?';
                  _sendAiPrompt();
                },
              ),
              ActionChip(
                label: const Text('Unit tests'),
                onPressed: () {
                  _aiPrompt.text = 'Create unit test ideas for this task';
                  _sendAiPrompt();
                },
              ),
            ],
          ),
        ],
        const SizedBox(height: 12),
        Text('Workspace tasks in context: ${tasks.length}'),
        Text('Open review comments in context: $openReviews'),
      ],
    );
  }

  Widget _buildAiAssistant() {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        TextField(
          controller: _aiPrompt,
          readOnly: _assistantResponding,
          decoration: const InputDecoration(
            labelText: 'Ask: explain error, build API, generate tests...',
          ),
          maxLines: 3,
          onSubmitted: (_) => _sendAiPrompt(),
        ),
        const SizedBox(height: 10),
        Align(
          alignment: Alignment.centerRight,
          child: FilledButton.icon(
            onPressed: _assistantResponding ? null : _sendAiPrompt,
            icon: const Icon(Icons.send_outlined),
            label: Text(_assistantResponding ? 'Thinking...' : 'Ask'),
          ),
        ),
        const SizedBox(height: 10),
        if (_assistantResponding)
          const Padding(
            padding: EdgeInsets.only(bottom: 10),
            child: Text(
              'Server assistant is preparing the answer.',
            ),
          ),
        const SizedBox(height: 6),
        if (_aiMessages.isEmpty)
          const Text('Assistant answers will appear here.')
        else
          for (final message in _aiMessages.take(20))
            Padding(
              padding: const EdgeInsets.only(bottom: 8),
              child: Container(
                width: double.infinity,
                padding: const EdgeInsets.all(12),
                decoration: BoxDecoration(
                  color: message.role == 'assistant'
                      ? _softSurface
                      : _accentSurface,
                  borderRadius: BorderRadius.circular(12),
                  border: Border.all(color: _borderColor),
                ),
                child: Text('${message.role}: ${message.text}'),
              ),
            ),
      ],
    );
  }

  Widget _buildSessionRecording() {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        SwitchListTile(
          value: _recordingSession,
          onChanged: (_) => _toggleSessionRecording(),
          title:
              Text(_recordingSession ? 'Recording active' : 'Recording idle'),
          subtitle: const Text(
              'Tracks chat, code review, assistant, terminal, and task moments.'),
          contentPadding: EdgeInsets.zero,
        ),
        OutlinedButton.icon(
          onPressed: () => _addSessionEvent(
            'Manual checkpoint',
            'Trainer marked an important moment for later replay.',
          ),
          icon: const Icon(Icons.bookmark_add_outlined),
          label: const Text('Add Replay Checkpoint'),
        ),
        const SizedBox(height: 10),
        if (_sessionEvents.isEmpty)
          const Text('No session events yet.')
        else
          for (final event in _sessionEvents.take(5))
            ListTile(
              dense: true,
              contentPadding: EdgeInsets.zero,
              leading: const Icon(Icons.timeline_outlined),
              title: Text(event.title),
              subtitle: Text('${event.detail}\n${event.createdAt.toLocal()}'),
              isThreeLine: true,
            ),
      ],
    );
  }

  Widget _buildCodeTimelineReplay() {
    final reviewEvents = _sessionEvents
        .where((event) => event.eventType == 'code_review')
        .length;
    final assistantEvents = _sessionEvents
        .where((event) => event.title.contains('assistant'))
        .length;
    final manualCheckpoints = _sessionEvents
        .where((event) => event.title.contains('checkpoint'))
        .length;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Wrap(
          spacing: 8,
          runSpacing: 8,
          children: [
            _StatusBadge(label: 'Review events $reviewEvents'),
            _StatusBadge(label: 'Assistant events $assistantEvents'),
            _StatusBadge(label: 'Checkpoints $manualCheckpoints'),
          ],
        ),
        const SizedBox(height: 12),
        const Text(
          'Replay tracks how training work moved: comments added, comments resolved, assistant prompts, whiteboard snapshots, smart alerts, task reviews, and manual checkpoints.',
        ),
        const SizedBox(height: 12),
        OutlinedButton.icon(
          onPressed: () => _addSessionEvent(
            'Code timeline checkpoint',
            'Marked a code-writing moment for replay: pause, terminal run, deletion, or important edit.',
            eventType: 'code_timeline',
          ),
          icon: const Icon(Icons.add_road_outlined),
          label: const Text('Add Code Timeline Moment'),
        ),
        const SizedBox(height: 10),
        if (_sessionEvents.isEmpty)
          const Text('No replay events yet.')
        else
          for (final event in _sessionEvents.take(8))
            ListTile(
              dense: true,
              contentPadding: EdgeInsets.zero,
              leading: const Icon(Icons.play_circle_outline),
              title: Text(event.title),
              subtitle: Text('${event.detail}\n${event.createdAt.toLocal()}'),
              isThreeLine: true,
            ),
      ],
    );
  }

  Widget _buildSkillTree() {
    final tasks = _workspace?['tasks'] as List<dynamic>? ?? [];
    final done = tasks.where((item) => '${item['status']}' == 'done').length;
    final submitted =
        tasks.where((item) => '${item['status']}' == 'submitted').length;
    final inProgress =
        tasks.where((item) => '${item['status']}' == 'in_progress').length;
    final programmingTasks = tasks
        .where((item) => '${item['task_kind'] ?? ''}'.contains('program'))
        .length;
    final frontendTasks = tasks
        .where((item) =>
            '${item['title']} ${item['description']} ${item['task_kind']}'
                .toLowerCase()
                .contains(RegExp(r'front|html|css|react|ui')))
        .length;
    final apiTasks = tasks
        .where((item) =>
            '${item['title']} ${item['description']} ${item['task_kind']}'
                .toLowerCase()
                .contains(RegExp(r'api|server|backend|database|sql')))
        .length;
    final total = tasks.isEmpty ? 1 : tasks.length;
    final skills = [
      ('Task discipline', done / total, false),
      ('Active progress', (done + submitted + inProgress) / total, false),
      ('Programming practice', programmingTasks / total, programmingTasks == 0),
      ('Frontend', frontendTasks / total, frontendTasks == 0),
      ('API / Backend', apiTasks / total, apiTasks == 0),
      (
        'Code review',
        _reviewComments.isEmpty ? 0.0 : 0.65,
        _reviewComments.isEmpty
      ),
    ];
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text(
          tasks.isEmpty
              ? 'No assigned tasks yet. Skills will update automatically when tasks, submissions, and reviews exist.'
              : 'Dynamic progress from ${tasks.length} tasks, $submitted submitted, $done done, and ${_reviewComments.length} review comments.',
        ),
        const SizedBox(height: 12),
        for (final skill in skills)
          Padding(
            padding: const EdgeInsets.only(bottom: 10),
            child: Row(
              children: [
                Icon(
                  skill.$3 ? Icons.lock_outline : Icons.check_circle_outline,
                  color: skill.$3 ? const Color(0xFF94A3B8) : _accentColorDark,
                ),
                const SizedBox(width: 10),
                SizedBox(width: 130, child: Text(skill.$1)),
                Expanded(
                  child:
                      LinearProgressIndicator(value: skill.$2.clamp(0.0, 1.0)),
                ),
                const SizedBox(width: 10),
                Text(skill.$3
                    ? 'Locked'
                    : '${(skill.$2.clamp(0.0, 1.0) * 100).round()}%'),
              ],
            ),
          ),
      ],
    );
  }

  Widget _buildAutoEvaluation() {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text(
          _autoEvaluationStatus,
          style: Theme.of(context).textTheme.titleSmall?.copyWith(
                fontWeight: FontWeight.w800,
              ),
        ),
        const SizedBox(height: 8),
        LinearProgressIndicator(value: _autoEvaluationScore / 100),
        const SizedBox(height: 8),
        Text('Score: $_autoEvaluationScore / 100'),
        const SizedBox(height: 10),
        FilledButton.icon(
          onPressed: _runAutoEvaluation,
          icon: const Icon(Icons.play_arrow_outlined),
          label: const Text('Run Auto Evaluation'),
        ),
        const SizedBox(height: 8),
        const Text(
            'Checks: tests, code quality, task fit, open review comments.'),
      ],
    );
  }

  Widget _buildTrainerLearningControls() {
    final tasks = _workspace?['tasks'] as List<dynamic>? ?? [];
    final openReviews =
        _reviewComments.where((item) => item.status != 'resolved').length;
    final submitted =
        tasks.where((item) => '${item['status']}' == 'submitted').length;
    final done = tasks.where((item) => '${item['status']}' == 'done').length;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text('Assigned tasks: ${tasks.length}'),
        Text('Submitted tasks waiting review: $submitted'),
        Text('Completed tasks: $done'),
        Text('Open review comments: $openReviews'),
        const SizedBox(height: 12),
        const Text(
          'Quiz solving is trainee-only. Trainer uses this area to monitor progress, set required tasks, review submissions, and decide when the next skill should unlock.',
        ),
        const SizedBox(height: 12),
        Wrap(
          spacing: 8,
          runSpacing: 8,
          children: [
            OutlinedButton.icon(
              onPressed: _runAutoEvaluation,
              icon: const Icon(Icons.fact_check_outlined),
              label: const Text('Refresh Evaluation'),
            ),
            OutlinedButton.icon(
              onPressed: _generateSmartNotification,
              icon: const Icon(Icons.notifications_active_outlined),
              label: const Text('Check Risk'),
            ),
          ],
        ),
      ],
    );
  }

  Widget _buildQuizChallenges() {
    const answers = [
      'Put all logic in one file',
      'Use controller, model, route, and validation',
      'Skip validation and test later',
    ];
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        const Text('Challenge: What is the cleanest API structure?'),
        const SizedBox(height: 8),
        for (final answer in answers)
          RadioListTile<String>(
            value: answer,
            groupValue: _selectedQuizAnswer,
            onChanged: (value) => value == null ? null : _answerQuiz(value),
            title: Text(answer),
            dense: true,
            contentPadding: EdgeInsets.zero,
          ),
        Text('Auto grading score: $_quizScore%'),
      ],
    );
  }

  Widget _buildNotesSystem() {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        TextField(
          controller: _noteTitle,
          decoration: const InputDecoration(labelText: 'Note title'),
        ),
        const SizedBox(height: 8),
        TextField(
          controller: _noteBody,
          decoration: const InputDecoration(
            labelText: 'Markdown note, code snippet, or linked task idea',
          ),
          maxLines: 4,
        ),
        const SizedBox(height: 10),
        Align(
          alignment: Alignment.centerRight,
          child: FilledButton.icon(
            onPressed: _saveWorkspaceNote,
            icon: const Icon(Icons.save_outlined),
            label: const Text('Save Note'),
          ),
        ),
        const SizedBox(height: 10),
        if (_workspaceNotes.isEmpty)
          const Text('No notes yet.')
        else
          for (final note in _workspaceNotes.take(3))
            ListTile(
              dense: true,
              contentPadding: EdgeInsets.zero,
              leading: const Icon(Icons.notes_outlined),
              title: Text(note.title),
              subtitle: Text('${note.linkedTaskTitle}\n${note.body}'),
              isThreeLine: true,
            ),
      ],
    );
  }

  Widget _buildWhiteboard() {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Wrap(
          spacing: 8,
          runSpacing: 8,
          crossAxisAlignment: WrapCrossAlignment.center,
          children: [
            OutlinedButton.icon(
              onPressed: _openWhiteboardColorPicker,
              icon: Container(
                width: 18,
                height: 18,
                decoration: BoxDecoration(
                  color: _whiteboardStrokeColor,
                  shape: BoxShape.circle,
                  border: Border.all(
                    color: _isDark ? Colors.white24 : Colors.black12,
                  ),
                ),
              ),
              label: const Text('Color Picker'),
            ),
            SizedBox(
              width: 150,
              child: Row(
                children: [
                  const Icon(Icons.line_weight_outlined, size: 18),
                  Expanded(
                    child: Slider(
                      value: _whiteboardStrokeWidth,
                      min: 1.5,
                      max: 8,
                      divisions: 13,
                      label: _whiteboardStrokeWidth.toStringAsFixed(1),
                      onChanged: (value) =>
                          setState(() => _whiteboardStrokeWidth = value),
                    ),
                  ),
                ],
              ),
            ),
            OutlinedButton.icon(
              onPressed: _whiteboardStrokes.isEmpty
                  ? null
                  : () => setState(() {
                        _whiteboardStrokes.removeLast();
                        _notifyWhiteboardRepaint();
                      }),
              icon: const Icon(Icons.undo_rounded),
              label: const Text('Undo'),
            ),
            OutlinedButton.icon(
              onPressed: () =>
                  setState(() => _whiteboardShowGrid = !_whiteboardShowGrid),
              icon: Icon(
                _whiteboardShowGrid
                    ? Icons.grid_on_outlined
                    : Icons.grid_off_outlined,
              ),
              label: Text(_whiteboardShowGrid ? 'Grid On' : 'Grid Off'),
            ),
          ],
        ),
        const SizedBox(height: 10),
        Container(
          height: 420,
          width: double.infinity,
          decoration: BoxDecoration(
            color: _isDark ? const Color(0xFF0B1220) : Colors.white,
            borderRadius: BorderRadius.circular(16),
            border: Border.all(color: _borderColor),
          ),
          child: RepaintBoundary(
            key: _whiteboardRepaintKey,
            child: GestureDetector(
              onPanStart: (details) {
                setState(() {
                  _activeWhiteboardStroke = WorkspaceWhiteboardStroke(
                    color: _whiteboardStrokeColor,
                    strokeWidth: _whiteboardStrokeWidth,
                    points: [details.localPosition],
                  );
                  _whiteboardStrokes.add(_activeWhiteboardStroke!);
                  _notifyWhiteboardRepaint();
                });
              },
              onPanUpdate: (details) {
                _activeWhiteboardStroke?.points.add(details.localPosition);
                _notifyWhiteboardRepaint();
              },
              onPanEnd: (_) {
                _activeWhiteboardStroke = null;
              },
              child: CustomPaint(
                painter: WorkspaceWhiteboardPainter(
                  strokes: _whiteboardStrokes,
                  showGrid: _whiteboardShowGrid,
                  isDark: _isDark,
                  repaint: _whiteboardRevision,
                ),
                child: const SizedBox.expand(),
              ),
            ),
          ),
        ),
        const SizedBox(height: 10),
        Wrap(
          spacing: 8,
          children: [
            OutlinedButton.icon(
              onPressed: () => setState(() {
                _whiteboardStrokes.clear();
                _activeWhiteboardStroke = null;
                _notifyWhiteboardRepaint();
              }),
              icon: const Icon(Icons.delete_outline),
              label: const Text('Clear'),
            ),
            OutlinedButton.icon(
              onPressed: _saveWhiteboardSnapshot,
              icon: const Icon(Icons.save_alt_outlined),
              label: const Text('Save Snapshot'),
            ),
          ],
        ),
      ],
    );
  }

  Future<void> _openWhiteboardColorPicker() async {
    HSVColor draft = HSVColor.fromColor(_whiteboardStrokeColor);
    await showDialog<void>(
      context: context,
      builder: (dialogContext) {
        return StatefulBuilder(
          builder: (context, setDialogState) {
            final previewColor = draft.toColor();
            void updatePalette(Offset localPosition, Size size) {
              final dx = localPosition.dx.clamp(0.0, size.width);
              final dy = localPosition.dy.clamp(0.0, size.height);
              setDialogState(() {
                draft = draft
                    .withSaturation((dx / size.width).clamp(0.0, 1.0))
                    .withValue((1 - (dy / size.height)).clamp(0.0, 1.0));
              });
            }

            void updateHue(Offset localPosition, double height) {
              final dy = localPosition.dy.clamp(0.0, height);
              setDialogState(() {
                draft = draft.withHue(((dy / height) * 360).clamp(0.0, 360.0));
              });
            }

            return AlertDialog(
              backgroundColor: _isDark ? const Color(0xFF111827) : Colors.white,
              shape: RoundedRectangleBorder(
                borderRadius: BorderRadius.circular(24),
              ),
              contentPadding: const EdgeInsets.fromLTRB(24, 24, 24, 16),
              content: SizedBox(
                width: 560,
                child: Column(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    Row(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Expanded(
                          child: LayoutBuilder(
                            builder: (context, constraints) {
                              const paletteHeight = 360.0;
                              final paletteWidth = constraints.maxWidth;
                              final knobLeft =
                                  (draft.saturation * paletteWidth) - 18;
                              final knobTop =
                                  ((1 - draft.value) * paletteHeight) - 18;
                              return GestureDetector(
                                onPanDown: (details) => updatePalette(
                                  details.localPosition,
                                  Size(paletteWidth, paletteHeight),
                                ),
                                onPanUpdate: (details) => updatePalette(
                                  details.localPosition,
                                  Size(paletteWidth, paletteHeight),
                                ),
                                child: Stack(
                                  children: [
                                    Container(
                                      height: paletteHeight,
                                      decoration: BoxDecoration(
                                        borderRadius: BorderRadius.circular(22),
                                        gradient: LinearGradient(
                                          begin: Alignment.topLeft,
                                          end: Alignment.topRight,
                                          colors: [
                                            Colors.white,
                                            HSVColor.fromAHSV(
                                              1,
                                              draft.hue,
                                              1,
                                              1,
                                            ).toColor(),
                                          ],
                                        ),
                                      ),
                                    ),
                                    Container(
                                      height: paletteHeight,
                                      decoration: BoxDecoration(
                                        borderRadius: BorderRadius.circular(22),
                                        gradient: const LinearGradient(
                                          begin: Alignment.topCenter,
                                          end: Alignment.bottomCenter,
                                          colors: [
                                            Colors.transparent,
                                            Colors.black,
                                          ],
                                        ),
                                      ),
                                    ),
                                    Positioned(
                                      left: knobLeft,
                                      top: knobTop,
                                      child: Container(
                                        width: 36,
                                        height: 36,
                                        decoration: BoxDecoration(
                                          shape: BoxShape.circle,
                                          border: Border.all(
                                            color: Colors.white,
                                            width: 8,
                                          ),
                                          color: previewColor,
                                          boxShadow: const [
                                            BoxShadow(
                                              blurRadius: 12,
                                              color: Color(0x33000000),
                                            ),
                                          ],
                                        ),
                                      ),
                                    ),
                                  ],
                                ),
                              );
                            },
                          ),
                        ),
                        const SizedBox(width: 24),
                        SizedBox(
                          width: 54,
                          height: 360,
                          child: LayoutBuilder(
                            builder: (context, constraints) {
                              final knobTop =
                                  ((draft.hue / 360) * constraints.maxHeight) -
                                      18;
                              return GestureDetector(
                                onPanDown: (details) => updateHue(
                                  details.localPosition,
                                  constraints.maxHeight,
                                ),
                                onPanUpdate: (details) => updateHue(
                                  details.localPosition,
                                  constraints.maxHeight,
                                ),
                                child: Stack(
                                  children: [
                                    Container(
                                      decoration: BoxDecoration(
                                        borderRadius: BorderRadius.circular(28),
                                        gradient: const LinearGradient(
                                          begin: Alignment.topCenter,
                                          end: Alignment.bottomCenter,
                                          colors: [
                                            Color(0xFFFF0000),
                                            Color(0xFFFFFF00),
                                            Color(0xFF00FF00),
                                            Color(0xFF00FFFF),
                                            Color(0xFF0000FF),
                                            Color(0xFFFF00FF),
                                            Color(0xFFFF0000),
                                          ],
                                        ),
                                      ),
                                    ),
                                    Positioned(
                                      left: 0,
                                      right: 0,
                                      top: knobTop,
                                      child: Center(
                                        child: Container(
                                          width: 36,
                                          height: 36,
                                          decoration: BoxDecoration(
                                            shape: BoxShape.circle,
                                            border: Border.all(
                                              color: Colors.white,
                                              width: 8,
                                            ),
                                            color: HSVColor.fromAHSV(
                                              1,
                                              draft.hue,
                                              1,
                                              1,
                                            ).toColor(),
                                            boxShadow: const [
                                              BoxShadow(
                                                blurRadius: 12,
                                                color: Color(0x33000000),
                                              ),
                                            ],
                                          ),
                                        ),
                                      ),
                                    ),
                                  ],
                                ),
                              );
                            },
                          ),
                        ),
                      ],
                    ),
                    const SizedBox(height: 18),
                    Row(
                      children: [
                        Expanded(
                          child: Container(
                            height: 44,
                            decoration: BoxDecoration(
                              color: previewColor,
                              borderRadius: BorderRadius.circular(14),
                              border: Border.all(color: _borderColor),
                            ),
                          ),
                        ),
                        const SizedBox(width: 12),
                        Text(
                          '#${previewColor.value.toRadixString(16).substring(2).toUpperCase()}',
                          style: Theme.of(context).textTheme.titleMedium,
                        ),
                      ],
                    ),
                  ],
                ),
              ),
              actions: [
                TextButton(
                  onPressed: () => Navigator.of(dialogContext).pop(),
                  child: const Text('Cancel'),
                ),
                FilledButton(
                  onPressed: () {
                    setState(() => _whiteboardStrokeColor = previewColor);
                    Navigator.of(dialogContext).pop();
                  },
                  child: const Text('Use Color'),
                ),
              ],
            );
          },
        );
      },
    );
  }

  Widget _buildCodePowerTools() {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        TextField(
          controller: _gitRepository,
          decoration: const InputDecoration(labelText: 'Git repository URL'),
        ),
        const SizedBox(height: 10),
        Wrap(
          spacing: 8,
          runSpacing: 8,
          children: [
            for (final action in const [
              'clone',
              'status',
              'commit',
              'pull',
              'push',
              'branch'
            ])
              ActionChip(
                label: Text(action),
                onPressed: () => _runGitAction(action),
              ),
          ],
        ),
        const SizedBox(height: 10),
        Text(_gitOutput),
        const Divider(height: 22),
        Wrap(
          spacing: 8,
          runSpacing: 8,
          children: [
            OutlinedButton.icon(
              onPressed: _runDebuggerPlan,
              icon: const Icon(Icons.bug_report_outlined),
              label: const Text('Integrated Debugger Plan'),
            ),
            OutlinedButton.icon(
              onPressed: () => _addSessionEvent(
                'Multi-file search',
                'Use Code search for files now; content search is queued for project indexing.',
              ),
              icon: const Icon(Icons.manage_search_outlined),
              label: const Text('Multi-file Search'),
            ),
            OutlinedButton.icon(
              onPressed: () => _addSessionEvent(
                'Extension enabled',
                'Theme, linter, AI plugin, and snippet extension slots are ready.',
              ),
              icon: const Icon(Icons.extension_outlined),
              label: const Text('Extensions'),
            ),
          ],
        ),
        const SizedBox(height: 10),
        Text(_debuggerStatus),
      ],
    );
  }

  Widget _buildAchievements() {
    final achievements = [
      (
        'Completed 10 tasks',
        ((_workspace?['tasks'] as List<dynamic>? ?? []).length / 10)
            .clamp(0.0, 1.0)
      ),
      ('7 days streak', 0.57),
      ('Fast learner', _quizScore >= 100 ? 1.0 : 0.35),
      ('Bug hunter', _reviewComments.isNotEmpty ? 0.8 : 0.2),
    ];
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        for (final item in achievements)
          Padding(
            padding: const EdgeInsets.only(bottom: 10),
            child: Row(
              children: [
                const Icon(Icons.workspace_premium_outlined),
                const SizedBox(width: 10),
                SizedBox(width: 150, child: Text(item.$1)),
                Expanded(child: LinearProgressIndicator(value: item.$2)),
              ],
            ),
          ),
      ],
    );
  }

  Widget _buildMentorshipTools() {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        const Wrap(
          spacing: 8,
          runSpacing: 8,
          children: [
            Chip(label: Text('Chat reactions: Like')),
            Chip(label: Text('Chat reactions: Fire')),
            Chip(label: Text('Chat reactions: Laugh')),
            Chip(label: Text('Voice messages slot')),
            Chip(label: Text('Mentorship room')),
          ],
        ),
        const SizedBox(height: 10),
        OutlinedButton.icon(
          onPressed: () => _addSessionEvent(
            'Mentorship room prepared',
            'Trainer room with multiple trainees, shared resources, chat, and whiteboard.',
          ),
          icon: const Icon(Icons.meeting_room_outlined),
          label: const Text('Create Mentorship Room Draft'),
        ),
      ],
    );
  }

  Widget _buildSmartNotifications() {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text(_smartNotification),
        const SizedBox(height: 10),
        FilledButton.icon(
          onPressed: _generateSmartNotification,
          icon: const Icon(Icons.notifications_active_outlined),
          label: const Text('Generate Smart Alert'),
        ),
        const SizedBox(height: 8),
        const Text(
            'Examples: stuck for 40 minutes, task not opened today, overdue submission.'),
      ],
    );
  }

  Widget _buildSchedule() {
    if (_isTrainer && !_hasTrainerSelection) {
      return _buildNoTrainerSelectionState(
        title: 'Trainer Schedule',
        subtitle:
            'Weekly schedule, attendance, and meetings open once a trainee is assigned.',
        icon: Icons.schedule_rounded,
      );
    }
    final attendance = _workspace?['attendance'] as List<dynamic>? ?? [];
    final meetings = _workspace?['meetings'] as List<dynamic>? ?? [];
    return ListView(
      padding: const EdgeInsets.all(24),
      children: [
        Card(
          child: Padding(
            padding: const EdgeInsets.all(16),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                _SectionHeaderCard(
                  title: 'Weekly Schedule For $_selectedTraineeName',
                  subtitle:
                      'The trainer defines this trainee\'s working days, start/end time, and whether each day has a break or not.',
                  icon: Icons.schedule_rounded,
                  startColor: _accentColor,
                  endColor: _accentColorDark,
                ),
                const SizedBox(height: 16),
                Row(
                  mainAxisAlignment: MainAxisAlignment.spaceBetween,
                  children: [
                    Text('Per-Trainee Weekly Schedule',
                        style: Theme.of(context).textTheme.titleMedium),
                    FilledButton(
                        onPressed: _saveSchedule, child: const Text('Save')),
                  ],
                ),
                const SizedBox(height: 12),
                for (var i = 0; i < _scheduleDrafts.length; i++)
                  Padding(
                    padding: const EdgeInsets.only(bottom: 10),
                    child: Container(
                      padding: const EdgeInsets.all(12),
                      decoration: BoxDecoration(
                        color: _softSurface,
                        borderRadius: BorderRadius.circular(18),
                        border: Border.all(color: _borderColor),
                      ),
                      child: Column(
                        children: [
                          Row(
                            children: [
                              SizedBox(
                                width: 150,
                                child: CheckboxListTile(
                                  value: _scheduleDrafts[i].active,
                                  onChanged: (value) => setState(() =>
                                      _scheduleDrafts[i].active =
                                          value ?? false),
                                  title: Text(_scheduleDrafts[i].weekday),
                                  contentPadding: EdgeInsets.zero,
                                  controlAffinity:
                                      ListTileControlAffinity.leading,
                                ),
                              ),
                              const SizedBox(width: 12),
                              Expanded(
                                child: SwitchListTile(
                                  value: _scheduleDrafts[i].hasBreak,
                                  onChanged: (value) => setState(() {
                                    _scheduleDrafts[i].hasBreak = value;
                                    if (!value) {
                                      _scheduleDrafts[i].breakStart = '';
                                      _scheduleDrafts[i].breakEnd = '';
                                    } else {
                                      _scheduleDrafts[i].breakStart =
                                          _scheduleDrafts[i].breakStart.isEmpty
                                              ? '13:00'
                                              : _scheduleDrafts[i].breakStart;
                                      _scheduleDrafts[i].breakEnd =
                                          _scheduleDrafts[i].breakEnd.isEmpty
                                              ? '14:00'
                                              : _scheduleDrafts[i].breakEnd;
                                    }
                                  }),
                                  title: Text(_scheduleDrafts[i].hasBreak
                                      ? 'Has break'
                                      : 'No break'),
                                  contentPadding: EdgeInsets.zero,
                                ),
                              ),
                            ],
                          ),
                          Row(
                            children: [
                              Expanded(
                                  child: _timeField(
                                      _scheduleDrafts[i].startTime,
                                      (v) => _scheduleDrafts[i].startTime = v,
                                      'Start')),
                              const SizedBox(width: 8),
                              Expanded(
                                  child: _timeField(
                                      _scheduleDrafts[i].endTime,
                                      (v) => _scheduleDrafts[i].endTime = v,
                                      'End')),
                              const SizedBox(width: 8),
                              Expanded(
                                child: _timeField(
                                  _scheduleDrafts[i].hasBreak
                                      ? _scheduleDrafts[i].breakStart
                                      : '',
                                  (v) => _scheduleDrafts[i].breakStart = v,
                                  'Break start',
                                  enabled: _scheduleDrafts[i].hasBreak,
                                ),
                              ),
                              const SizedBox(width: 8),
                              Expanded(
                                child: _timeField(
                                  _scheduleDrafts[i].hasBreak
                                      ? _scheduleDrafts[i].breakEnd
                                      : '',
                                  (v) => _scheduleDrafts[i].breakEnd = v,
                                  'Break end',
                                  enabled: _scheduleDrafts[i].hasBreak,
                                ),
                              ),
                            ],
                          ),
                        ],
                      ),
                    ),
                  ),
              ],
            ),
          ),
        ),
        const SizedBox(height: 16),
        Row(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Expanded(
              child: Card(
                child: Padding(
                  padding: const EdgeInsets.all(16),
                  child: Column(
                    children: [
                      TextField(
                          controller: _attendanceDate,
                          decoration: const InputDecoration(
                              labelText: 'Attendance date YYYY-MM-DD')),
                      const SizedBox(height: 8),
                      SwitchListTile(
                        value: _attended,
                        onChanged: (value) => setState(() => _attended = value),
                        title: const Text('Attended'),
                      ),
                      TextField(
                          controller: _attendanceNotes,
                          decoration:
                              const InputDecoration(labelText: 'Notes')),
                      const SizedBox(height: 12),
                      Align(
                        alignment: Alignment.centerRight,
                        child: FilledButton(
                            onPressed: _saveAttendance,
                            child: const Text('Save Attendance For Trainee')),
                      ),
                    ],
                  ),
                ),
              ),
            ),
            const SizedBox(width: 16),
            Expanded(
              child: Card(
                child: Padding(
                  padding: const EdgeInsets.all(16),
                  child: Column(
                    children: [
                      TextField(
                          controller: _meetingAt,
                          decoration: const InputDecoration(
                              labelText: 'Meeting at YYYY-MM-DD HH:MM:SS')),
                      const SizedBox(height: 8),
                      TextField(
                          controller: _meetingNotes,
                          decoration: const InputDecoration(
                              labelText: 'Meeting notes')),
                      const SizedBox(height: 12),
                      Align(
                        alignment: Alignment.centerRight,
                        child: FilledButton(
                            onPressed: _createMeeting,
                            child: const Text('Schedule Meeting For Trainee')),
                      ),
                    ],
                  ),
                ),
              ),
            ),
          ],
        ),
        const SizedBox(height: 16),
        Card(
          child: Padding(
            padding: const EdgeInsets.all(16),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text('Attendance Log',
                    style: Theme.of(context).textTheme.titleMedium),
                for (final item in attendance)
                  ListTile(
                    contentPadding: EdgeInsets.zero,
                    title: Text('${item['attendance_date']}'),
                    subtitle:
                        Text(item['attended'] == 1 ? 'Present' : 'Absent'),
                    trailing: Text('${(item['worked_minutes'] ?? 0) / 60} h'),
                  ),
                const Divider(),
                Text('Meetings',
                    style: Theme.of(context).textTheme.titleMedium),
                for (final item in meetings)
                  Padding(
                    padding: const EdgeInsets.only(bottom: 10),
                    child: Container(
                      padding: const EdgeInsets.all(12),
                      decoration: BoxDecoration(
                        color: _softSurface,
                        borderRadius: BorderRadius.circular(18),
                        border: Border.all(color: _borderColor),
                      ),
                      child: Column(
                        children: [
                          Row(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Expanded(
                                child: Column(
                                  crossAxisAlignment: CrossAxisAlignment.start,
                                  children: [
                                    Text(
                                      _formatMeetingDateTime(item),
                                      style: const TextStyle(
                                        fontWeight: FontWeight.w700,
                                      ),
                                    ),
                                    const SizedBox(height: 4),
                                    Text(
                                      '${item['notes'] ?? 'No meeting notes'}',
                                      style: TextStyle(
                                        color: _isDark
                                            ? const Color(0xFF94A3B8)
                                            : const Color(0xFF64748B),
                                      ),
                                    ),
                                  ],
                                ),
                              ),
                              const SizedBox(width: 10),
                              _MeetingStatusChip(
                                label: _meetingStatusLabel(item),
                                color: _meetingStatusColor(
                                    _meetingStatusLabel(item)),
                                background: _meetingStatusBackground(
                                  _meetingStatusLabel(item),
                                ),
                              ),
                            ],
                          ),
                          const SizedBox(height: 10),
                          Wrap(
                            spacing: 8,
                            runSpacing: 8,
                            children: [
                              OutlinedButton.icon(
                                onPressed: () => _joinMeetingInApp(item),
                                icon: const Icon(Icons.videocam_rounded),
                                label: const Text('Start Meeting'),
                              ),
                              if (_meetingStatusLabel(item) == 'Done' &&
                                  _meetingHasRecordings(item))
                                OutlinedButton.icon(
                                  onPressed: () => _showMeetingRecordings(item),
                                  icon:
                                      const Icon(Icons.video_library_outlined),
                                  label: Text(
                                    'Recordings ${_meetingRecordings(item).length}',
                                  ),
                                ),
                              if (_isTrainer)
                                OutlinedButton.icon(
                                  onPressed: () => _cancelMeeting(item),
                                  icon: const Icon(Icons.cancel_outlined),
                                  label: const Text('Cancel'),
                                ),
                            ],
                          ),
                        ],
                      ),
                    ),
                  ),
              ],
            ),
          ),
        ),
      ],
    );
  }

  Widget _timeField(
    String value,
    ValueChanged<String> onChanged,
    String label, {
    bool enabled = true,
  }) {
    return TextFormField(
      initialValue: value,
      enabled: enabled,
      decoration: InputDecoration(labelText: label, hintText: 'HH:MM'),
      onChanged: onChanged,
    );
  }
}

class _SectionHeaderCard extends StatelessWidget {
  const _SectionHeaderCard({
    required this.title,
    required this.subtitle,
    required this.icon,
    this.startColor = const Color(0xFF123B67),
    this.endColor = const Color(0xFF2A6AA4),
  });

  final String title;
  final String subtitle;
  final IconData icon;
  final Color startColor;
  final Color endColor;

  @override
  Widget build(BuildContext context) {
    return Container(
      width: double.infinity,
      padding: const EdgeInsets.all(18),
      decoration: BoxDecoration(
        gradient: LinearGradient(
          colors: [startColor, endColor],
          begin: Alignment.topLeft,
          end: Alignment.bottomRight,
        ),
        borderRadius: BorderRadius.circular(22),
      ),
      child: Row(
        children: [
          Container(
            width: 52,
            height: 52,
            decoration: BoxDecoration(
              color: Colors.white.withOpacity(0.14),
              borderRadius: BorderRadius.circular(16),
            ),
            child: Icon(icon, color: Colors.white),
          ),
          const SizedBox(width: 14),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(title,
                    style: Theme.of(context).textTheme.titleMedium?.copyWith(
                          color: Colors.white,
                          fontWeight: FontWeight.w800,
                        )),
                const SizedBox(height: 4),
                Text(
                  subtitle,
                  style: Theme.of(context).textTheme.bodyMedium?.copyWith(
                        color: Colors.white.withOpacity(0.92),
                      ),
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }
}

class _StatCard extends StatelessWidget {
  const _StatCard(this.title, this.value, {this.subtitle});

  final String title;
  final String value;
  final String? subtitle;

  @override
  Widget build(BuildContext context) {
    return SizedBox(
      width: 180,
      child: Card(
        child: Padding(
          padding: const EdgeInsets.all(16),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(title),
              const SizedBox(height: 8),
              Text(value, style: Theme.of(context).textTheme.titleLarge),
              if (subtitle != null) ...[
                const SizedBox(height: 4),
                Text(
                  subtitle!,
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: Theme.of(context).textTheme.bodySmall?.copyWith(
                        color: const Color(0xFF6B7280),
                      ),
                ),
              ],
            ],
          ),
        ),
      ),
    );
  }
}

class _PresenceBadge extends StatelessWidget {
  const _PresenceBadge({
    required this.online,
    required this.label,
    required this.detail,
  });

  final bool online;
  final String label;
  final String detail;

  @override
  Widget build(BuildContext context) {
    final isDark = Theme.of(context).brightness == Brightness.dark;
    final color = online ? const Color(0xFF16A34A) : const Color(0xFF94A3B8);
    return Tooltip(
      message: detail,
      child: Container(
        padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
        decoration: BoxDecoration(
          color: color.withOpacity(0.12),
          borderRadius: BorderRadius.circular(999),
          border: Border.all(color: color.withOpacity(0.35)),
        ),
        child: Row(
          mainAxisSize: MainAxisSize.min,
          children: [
            Icon(Icons.circle, size: 9, color: color),
            const SizedBox(width: 7),
            Text(
              label,
              style: TextStyle(
                color: online
                    ? (isDark
                        ? const Color(0xFF4ADE80)
                        : const Color(0xFF166534))
                    : (isDark
                        ? const Color(0xFF94A3B8)
                        : const Color(0xFF475569)),
                fontSize: 12,
                fontWeight: FontWeight.w700,
              ),
            ),
          ],
        ),
      ),
    );
  }
}

class _StatusBadge extends StatelessWidget {
  const _StatusBadge({required this.label});

  final String label;

  @override
  Widget build(BuildContext context) {
    final normalized = label.trim().toLowerCase();
    final isDark = Theme.of(context).brightness == Brightness.dark;

    final background = isDark
        ? switch (normalized) {
            'todo' => const Color(0xFF1E293B),
            'in_progress' => const Color(0xFF78350F),
            'submitted' => const Color(0xFF1E3A8A),
            'needs_revision' => const Color(0xFF881337),
            'done' || 'approved' => const Color(0xFF064E3B),
            _ => const Color(0xFF1E293B),
          }
        : switch (normalized) {
            'todo' => const Color(0xFFE2E8F0),
            'in_progress' => const Color(0xFFFFF4D6),
            'submitted' => const Color(0xFFDFF3FF),
            'needs_revision' => const Color(0xFFFFE1E1),
            'done' || 'approved' => const Color(0xFFDFF4E4),
            _ => const Color(0xFFE2E8F0),
          };

    final foreground = isDark
        ? switch (normalized) {
            'todo' => const Color(0xFF94A3B8),
            'in_progress' => const Color(0xFFFBBF24),
            'submitted' => const Color(0xFF60A5FA),
            'needs_revision' => const Color(0xFFF43F5E),
            'done' || 'approved' => const Color(0xFF34D399),
            _ => const Color(0xFF94A3B8),
          }
        : switch (normalized) {
            'todo' => const Color(0xFF334155),
            'in_progress' => const Color(0xFF915C00),
            'submitted' => const Color(0xFF0F5D99),
            'needs_revision' => const Color(0xFF9F1239),
            'done' || 'approved' => const Color(0xFF166534),
            _ => const Color(0xFF334155),
          };

    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
      decoration: BoxDecoration(
        color: background,
        borderRadius: BorderRadius.circular(999),
      ),
      child: Text(
        label.replaceAll('_', ' '),
        style: TextStyle(
          color: foreground,
          fontWeight: FontWeight.w700,
        ),
      ),
    );
  }
}

class AnimatedCopyLinkAction extends StatefulWidget {
  const AnimatedCopyLinkAction({
    required this.link,
    super.key,
  });

  final String link;

  @override
  State<AnimatedCopyLinkAction> createState() => _AnimatedCopyLinkActionState();
}

class _AnimatedCopyLinkActionState extends State<AnimatedCopyLinkAction> {
  bool _copied = false;
  Timer? _resetTimer;

  @override
  void dispose() {
    _resetTimer?.cancel();
    super.dispose();
  }

  Future<void> _copy() async {
    await Clipboard.setData(ClipboardData(text: widget.link));
    if (!mounted) return;
    setState(() => _copied = true);
    _resetTimer?.cancel();
    _resetTimer = Timer(const Duration(seconds: 3), () {
      if (!mounted) return;
      setState(() => _copied = false);
    });
  }

  @override
  Widget build(BuildContext context) {
    return OutlinedButton.icon(
      onPressed: widget.link.trim().isEmpty ? null : _copy,
      icon: AnimatedSwitcher(
        duration: const Duration(milliseconds: 220),
        transitionBuilder: (child, animation) =>
            ScaleTransition(scale: animation, child: child),
        child: Icon(
          _copied ? Icons.check_rounded : Icons.copy_rounded,
          key: ValueKey<bool>(_copied),
          color: _copied ? Colors.green : null,
        ),
      ),
      label: Text(_copied ? 'Copied' : 'Copy Link'),
    );
  }
}

class _SubmissionCard extends StatelessWidget {
  const _SubmissionCard({
    required this.submission,
    this.allowReview = false,
    this.reviewFeedbackController,
    this.onApprove,
    this.onNeedsRevision,
  });

  final Map<String, dynamic> submission;
  final bool allowReview;
  final TextEditingController? reviewFeedbackController;
  final VoidCallback? onApprove;
  final VoidCallback? onNeedsRevision;

  @override
  Widget build(BuildContext context) {
    final attachments = submission['attachments'] as List<dynamic>? ?? [];
    final colorScheme = Theme.of(context).colorScheme;

    return Container(
      width: double.infinity,
      padding: const EdgeInsets.all(14),
      decoration: BoxDecoration(
        color: colorScheme.surface,
        borderRadius: BorderRadius.circular(18),
        border: Border.all(color: const Color(0xFFE3DEF6)),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Expanded(
                child: Text(
                  '${submission['submitted_by_name'] ?? 'Submission'} - ${submission['created_at'] ?? ''}',
                  style: const TextStyle(fontWeight: FontWeight.w700),
                ),
              ),
              _StatusBadge(label: '${submission['status'] ?? 'submitted'}'),
            ],
          ),
          if ('${submission['submission_note'] ?? ''}'.trim().isNotEmpty) ...[
            const SizedBox(height: 8),
            Text('${submission['submission_note']}'),
          ],
          if ('${submission['submission_link'] ?? ''}'.trim().isNotEmpty) ...[
            const SizedBox(height: 8),
            Wrap(
              spacing: 8,
              runSpacing: 8,
              children: [
                OutlinedButton.icon(
                  onPressed: () =>
                      _openExternal('${submission['submission_link']}'),
                  icon: const Icon(Icons.link_outlined),
                  label: const Text('Open Submission Link'),
                ),
                AnimatedCopyLinkAction(
                  link: '${submission['submission_link']}',
                ),
              ],
            ),
          ],
          if (attachments.isNotEmpty) ...[
            const SizedBox(height: 8),
            Wrap(
              spacing: 8,
              runSpacing: 8,
              children: attachments
                  .map(
                    (attachment) => OutlinedButton.icon(
                      onPressed: () => _openExternal(
                          resolveAssetUrl('${attachment['file_path'] ?? ''}')),
                      icon: const Icon(Icons.attach_file_rounded, size: 18),
                      label: Text('${attachment['original_name']}'),
                    ),
                  )
                  .toList(),
            ),
          ],
          if ('${submission['trainer_feedback'] ?? ''}'.trim().isNotEmpty) ...[
            const SizedBox(height: 8),
            Text(
              'Trainer feedback: ${submission['trainer_feedback']}',
              style: const TextStyle(fontWeight: FontWeight.w600),
            ),
          ],
          if (allowReview &&
              submission['status'] == 'submitted' &&
              reviewFeedbackController != null) ...[
            const SizedBox(height: 12),
            TextField(
              controller: reviewFeedbackController,
              decoration:
                  const InputDecoration(labelText: 'Feedback for trainee'),
              maxLines: 3,
            ),
            const SizedBox(height: 12),
            Row(
              children: [
                FilledButton(
                  onPressed: onApprove,
                  child: const Text('Approve'),
                ),
                const SizedBox(width: 8),
                OutlinedButton(
                  onPressed: onNeedsRevision,
                  child: const Text('Needs Revision'),
                ),
              ],
            ),
          ],
        ],
      ),
    );
  }
}

class _UploadDropZone extends StatefulWidget {
  const _UploadDropZone({
    required this.title,
    required this.subtitle,
    required this.files,
    required this.onPick,
    required this.onDrop,
    required this.onRemove,
  });

  final String title;
  final String subtitle;
  final List<LocalUploadFile> files;
  final VoidCallback onPick;
  final Future<void> Function(List<XFile>) onDrop;
  final ValueChanged<LocalUploadFile> onRemove;

  @override
  State<_UploadDropZone> createState() => _UploadDropZoneState();
}

class _UploadDropZoneState extends State<_UploadDropZone> {
  bool _dragging = false;

  @override
  Widget build(BuildContext context) {
    final colorScheme = Theme.of(context).colorScheme;

    return DropTarget(
      onDragEntered: (_) => setState(() => _dragging = true),
      onDragExited: (_) => setState(() => _dragging = false),
      onDragDone: (details) async {
        setState(() => _dragging = false);
        await widget.onDrop(details.files);
      },
      child: AnimatedContainer(
        duration: const Duration(milliseconds: 150),
        padding: const EdgeInsets.all(14),
        decoration: BoxDecoration(
          color: _dragging ? const Color(0xFFF1EEFF) : const Color(0xFFF8F7FD),
          borderRadius: BorderRadius.circular(18),
          border: Border.all(
            color: _dragging ? colorScheme.primary : const Color(0xFFD9D2F3),
            width: 1.2,
          ),
        ),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                Icon(
                  Icons.file_upload_outlined,
                  color:
                      _dragging ? colorScheme.primary : const Color(0xFF8F96B2),
                ),
                const SizedBox(width: 10),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        widget.title,
                        style: const TextStyle(
                          fontWeight: FontWeight.w700,
                          color: Color(0xFF1F2937),
                        ),
                      ),
                      Text(
                        widget.subtitle,
                        style: const TextStyle(color: Color(0xFF7E86A8)),
                      ),
                    ],
                  ),
                ),
                OutlinedButton.icon(
                  onPressed: widget.onPick,
                  icon: Icon(Icons.folder_open_outlined,
                      color: colorScheme.primary),
                  label: Text('Pick',
                      style: TextStyle(color: colorScheme.primary)),
                  style: OutlinedButton.styleFrom(
                    side: const BorderSide(color: Color(0xFFD9D2F3)),
                    backgroundColor: Colors.white,
                  ),
                ),
              ],
            ),
            if (widget.files.isNotEmpty) ...[
              const SizedBox(height: 10),
              Wrap(
                spacing: 8,
                runSpacing: 8,
                children: widget.files
                    .map(
                      (file) => InputChip(
                        backgroundColor: const Color(0xFFF1EEFF),
                        deleteIconColor: const Color(0xFF6C6F8F),
                        labelStyle: const TextStyle(color: Color(0xFF2E2E48)),
                        label: Text('${file.name} (${formatBytes(file.size)})'),
                        onDeleted: () => widget.onRemove(file),
                      ),
                    )
                    .toList(),
              ),
            ],
          ],
        ),
      ),
    );
  }
}

class WorkspaceReviewComment {
  WorkspaceReviewComment({
    this.id,
    required this.filePath,
    required this.lineNumber,
    required this.blockEndLine,
    required this.scope,
    required this.commentType,
    required this.body,
    required this.author,
    required this.status,
    required this.createdAt,
    this.taskTitle,
  });

  final int? id;
  final String filePath;
  final int lineNumber;
  final int blockEndLine;
  final String scope;
  final String commentType;
  final String body;
  final String author;
  final DateTime createdAt;
  final String? taskTitle;
  String status;

  factory WorkspaceReviewComment.fromMap(Map<String, dynamic> map) {
    return WorkspaceReviewComment(
      id: _intFromApi(map['id']),
      filePath: '${map['file_path'] ?? map['filePath'] ?? 'current-file'}',
      lineNumber: _intFromApi(map['line_number'] ?? map['lineNumber']) ?? 1,
      blockEndLine: _intFromApi(map['block_end_line'] ?? map['blockEndLine']) ??
          (_intFromApi(map['line_number'] ?? map['lineNumber']) ?? 1),
      scope: '${map['comment_scope'] ?? map['scope'] ?? 'line'}',
      commentType: '${map['comment_type'] ?? map['commentType'] ?? 'note'}',
      body: '${map['body'] ?? ''}',
      author: '${map['author_name'] ?? map['author'] ?? 'User'}',
      status: '${map['status'] ?? 'open'}',
      createdAt: _dateTimeFromApi(map['created_at'] ?? map['createdAt']),
      taskTitle: map['task_title'] == null ? null : '${map['task_title']}',
    );
  }

  String get scopeLabel {
    if (scope == 'block') return 'Block $lineNumber-$blockEndLine';
    if (scope == 'file') return 'Whole file';
    return 'Line $lineNumber';
  }

  String get typeLabel {
    if (commentType == 'suggestion') return 'Suggestion';
    if (commentType == 'warning') return 'Warning';
    return 'Note';
  }

  String get statusLabel {
    if (status == 'resolved') return 'Resolved';
    if (status == 'still_working') return 'Still working';
    return 'Open';
  }
}

class WorkspaceAiMessage {
  WorkspaceAiMessage({
    required this.role,
    required this.text,
    required this.createdAt,
  });

  final String role;
  final String text;
  final DateTime createdAt;

  factory WorkspaceAiMessage.fromMap(Map<String, dynamic> map) {
    return WorkspaceAiMessage(
      role: '${map['role'] ?? 'assistant'}',
      text: '${map['text'] ?? ''}',
      createdAt: _dateTimeFromApi(map['createdAt']),
    );
  }

  Map<String, dynamic> toMap() => {
        'role': role,
        'text': text,
        'createdAt': createdAt.toIso8601String(),
      };

  WorkspaceAiMessage copyWith({
    String? role,
    String? text,
    DateTime? createdAt,
  }) {
    return WorkspaceAiMessage(
      role: role ?? this.role,
      text: text ?? this.text,
      createdAt: createdAt ?? this.createdAt,
    );
  }
}

class WorkspaceSessionEvent {
  WorkspaceSessionEvent({
    this.id,
    required this.title,
    required this.detail,
    required this.createdAt,
    this.eventType = 'workspace',
    this.actor,
  });

  final int? id;
  final String title;
  final String detail;
  final DateTime createdAt;
  final String eventType;
  final String? actor;

  factory WorkspaceSessionEvent.fromMap(Map<String, dynamic> map) {
    return WorkspaceSessionEvent(
      id: _intFromApi(map['id']),
      title: '${map['title'] ?? 'Workspace event'}',
      detail: '${map['detail'] ?? ''}',
      createdAt: _dateTimeFromApi(map['created_at'] ?? map['createdAt']),
      eventType: '${map['event_type'] ?? map['eventType'] ?? 'workspace'}',
      actor: map['actor_name'] == null ? null : '${map['actor_name']}',
    );
  }
}

class WorkspaceNote {
  WorkspaceNote({
    this.id,
    required this.title,
    required this.body,
    required this.createdAt,
    required this.linkedTaskTitle,
    this.author,
  });

  final int? id;
  final String title;
  final String body;
  final DateTime createdAt;
  final String linkedTaskTitle;
  final String? author;

  factory WorkspaceNote.fromMap(Map<String, dynamic> map) {
    return WorkspaceNote(
      id: _intFromApi(map['id']),
      title: '${map['title'] ?? 'Untitled note'}',
      body: '${map['body'] ?? ''}',
      createdAt: _dateTimeFromApi(map['created_at'] ?? map['createdAt']),
      linkedTaskTitle:
          '${map['task_title'] ?? map['linkedTaskTitle'] ?? 'Workspace'}',
      author: map['author_name'] == null ? null : '${map['author_name']}',
    );
  }
}

class _MeetingStatusChip extends StatelessWidget {
  const _MeetingStatusChip({
    required this.label,
    required this.color,
    required this.background,
  });

  final String label;
  final Color color;
  final Color background;

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
      decoration: BoxDecoration(
        color: background,
        borderRadius: BorderRadius.circular(999),
      ),
      child: Text(
        label,
        style: TextStyle(
          color: color,
          fontWeight: FontWeight.w700,
          fontSize: 12,
        ),
      ),
    );
  }
}

class WorkspaceWhiteboardPainter extends CustomPainter {
  WorkspaceWhiteboardPainter({
    required this.strokes,
    required this.showGrid,
    required this.isDark,
    required Listenable repaint,
  }) : super(repaint: repaint);

  final List<WorkspaceWhiteboardStroke> strokes;
  final bool showGrid;
  final bool isDark;

  @override
  void paint(Canvas canvas, Size size) {
    if (showGrid) {
      final gridPaint = Paint()
        ..color = isDark
            ? const Color(0xFF1E293B).withOpacity(0.75)
            : const Color(0xFFE2E8F0)
        ..strokeWidth = 1;
      const step = 32.0;
      for (double x = step; x < size.width; x += step) {
        canvas.drawLine(Offset(x, 0), Offset(x, size.height), gridPaint);
      }
      for (double y = step; y < size.height; y += step) {
        canvas.drawLine(Offset(0, y), Offset(size.width, y), gridPaint);
      }
    }

    for (final stroke in strokes) {
      final paint = Paint()
        ..color = stroke.color
        ..strokeWidth = stroke.strokeWidth
        ..style = PaintingStyle.stroke
        ..strokeCap = StrokeCap.round
        ..strokeJoin = StrokeJoin.round;
      for (var i = 0; i < stroke.points.length - 1; i++) {
        final current = stroke.points[i];
        final next = stroke.points[i + 1];
        canvas.drawLine(current, next, paint);
      }
    }
  }

  @override
  bool shouldRepaint(covariant WorkspaceWhiteboardPainter oldDelegate) =>
      oldDelegate.strokes != strokes ||
      oldDelegate.showGrid != showGrid ||
      oldDelegate.isDark != isDark;
}

class WorkspaceWhiteboardStroke {
  WorkspaceWhiteboardStroke({
    required this.color,
    required this.strokeWidth,
    required this.points,
  });

  final Color color;
  final double strokeWidth;
  final List<Offset> points;
}

class LocalUploadFile {
  const LocalUploadFile({
    required this.path,
    required this.name,
    required this.size,
  });

  final String path;
  final String name;
  final int size;
}

class _MeetingRecordingViewerDialog extends StatefulWidget {
  const _MeetingRecordingViewerDialog({
    this.meetingId,
    required this.recordings,
    required this.softSurface,
    required this.borderColor,
    this.refreshRecordings,
    this.authToken,
  });

  final int? meetingId;
  final List<Map<String, dynamic>> recordings;
  final Color softSurface;
  final Color borderColor;
  final Future<List<Map<String, dynamic>>> Function()? refreshRecordings;
  final String? authToken;

  @override
  State<_MeetingRecordingViewerDialog> createState() =>
      _MeetingRecordingViewerDialogState();
}

enum _MeetingRecordingViewMode { transcript, video, audio }

class _MeetingRecordingViewerDialogState
    extends State<_MeetingRecordingViewerDialog> {
  late List<Map<String, dynamic>> _recordings;
  Map<String, dynamic>? _selectedRecording;
  _MeetingRecordingViewMode _viewMode = _MeetingRecordingViewMode.transcript;
  late final Player _mediaPlayer;
  VideoController? _videoController;
  bool _refreshing = false;
  String? _previewError;
  String? _activePreviewTitle;
  String? _activePreviewMediaUrl;
  String? _activePreviewUploadPath;
  bool _activePreviewIsVideo = false;
  bool _videoControllerReady = false;

  @override
  void initState() {
    super.initState();
    _mediaPlayer = Player();
    _recordings = widget.recordings
        .map((item) => Map<String, dynamic>.from(item))
        .toList();
    if (_recordings.isNotEmpty) {
      _selectedRecording = _recordings.firstWhere(
        (recording) =>
            '${recording['transcriptText'] ?? ''}'.trim().isNotEmpty ||
            '${recording['transcriptError'] ?? ''}'.trim().isNotEmpty,
        orElse: () => _recordings.first,
      );
    }
  }

  @override
  void dispose() {
    unawaited(_mediaPlayer.dispose());
    super.dispose();
  }

  Future<void> _showPreview(
    Map<String, dynamic> recording, {
    required bool isVideo,
  }) async {
    await _stopPreview();
    final sourcePath =
        '${recording[isVideo ? 'videoPath' : 'audioPath'] ?? ''}'.trim();
    if (sourcePath.isEmpty) return;
    final mediaUrl = _resolvePreviewMediaUrl(sourcePath);
    final title =
        '${recording[isVideo ? 'videoName' : 'audioName'] ?? ''}'.trim();
    if (isVideo) {
      try {
        await _ensureVideoController();
        await _mediaPlayer.open(Media(mediaUrl));
        if (!mounted) return;
        setState(() {
          _selectedRecording = recording;
          _viewMode = _MeetingRecordingViewMode.video;
          _activePreviewTitle = title.isEmpty ? 'Meeting video' : title;
          _activePreviewMediaUrl = mediaUrl;
          _activePreviewUploadPath = sourcePath;
          _activePreviewIsVideo = true;
          _previewError = null;
        });
      } catch (error) {
        if (!mounted) return;
        setState(() {
          _selectedRecording = recording;
          _viewMode = _MeetingRecordingViewMode.video;
          _activePreviewTitle = title.isEmpty ? 'Meeting video' : title;
          _activePreviewMediaUrl = mediaUrl;
          _activePreviewUploadPath = sourcePath;
          _activePreviewIsVideo = true;
          _previewError =
              'Embedded video preview is not available in the current run. Fully stop the app and run Windows again so the native video plugin can load.\n\n${error.toString().trim()}';
        });
      }
      return;
    }
    try {
      await _mediaPlayer.open(Media(mediaUrl));
      if (!mounted) return;
      setState(() {
        _selectedRecording = recording;
        _viewMode = _MeetingRecordingViewMode.audio;
        _activePreviewTitle = title.isEmpty ? 'Meeting audio' : title;
        _previewError = null;
        _activePreviewMediaUrl = mediaUrl;
        _activePreviewUploadPath = sourcePath;
        _activePreviewIsVideo = false;
      });
    } catch (error) {
      if (!mounted) return;
      setState(() {
        _previewError =
            'Preview could not be loaded. ${error.toString().trim()}';
        _selectedRecording = recording;
        _viewMode = _MeetingRecordingViewMode.audio;
        _activePreviewTitle = title.isEmpty ? 'Meeting audio' : title;
        _activePreviewMediaUrl = mediaUrl;
        _activePreviewUploadPath = sourcePath;
        _activePreviewIsVideo = false;
      });
    }
  }

  Future<void> _ensureVideoController() async {
    if (_videoControllerReady && _videoController != null) {
      return;
    }
    final controller = VideoController(_mediaPlayer);
    _videoController = controller;
    _videoControllerReady = true;
  }

  String _resolvePreviewMediaUrl(String uploadPath) {
    final normalized = uploadPath.trim();
    if (normalized.isEmpty) {
      return '';
    }
    if (_looksLikeServerUploadPath(normalized)) {
      return resolveAssetUrl(normalized);
    }
    final localFile = _tryResolveLocalUploadFile(normalized);
    if (localFile != null) {
      return localFile.uri.toString();
    }
    return resolveAssetUrl(normalized);
  }

  bool _looksLikeServerUploadPath(String path) {
    final normalized = path.trim().replaceAll('\\', '/').toLowerCase();
    return normalized.startsWith('/uploads/') ||
        normalized.startsWith('uploads/');
  }

  Future<void> _openActivePreviewExternally() async {
    final uploadPath = _activePreviewUploadPath?.trim() ?? '';
    final url = _activePreviewMediaUrl?.trim() ?? '';
    if (uploadPath.isEmpty && url.isEmpty) return;
    await _openMediaExternally(uploadPath, fallbackUrl: url);
  }

  Future<void> _openMediaExternally(
    String uploadPath, {
    String? fallbackUrl,
  }) async {
    final localFile =
        uploadPath.isEmpty ? null : _tryResolveLocalUploadFile(uploadPath);
    if (localFile != null) {
      final localUri = localFile.uri;
      if (Platform.isWindows) {
        try {
          await Process.run('cmd', <String>[
            '/c',
            'start',
            '',
            localUri.toFilePath(windows: true),
          ]);
          return;
        } catch (_) {}
      }
      await launchUrl(localUri, mode: LaunchMode.externalApplication);
      return;
    }
    final remote = (fallbackUrl ?? '').trim();
    if (remote.isNotEmpty) {
      await _openExternal(remote);
    }
  }

  Future<void> _stopPreview() async {
    try {
      await _mediaPlayer.stop();
    } catch (_) {}
  }

  String _formatPlaybackDuration(Duration value) {
    final totalSeconds = value.inSeconds;
    final hours = totalSeconds ~/ 3600;
    final minutes = (totalSeconds % 3600) ~/ 60;
    final seconds = totalSeconds % 60;
    if (hours > 0) {
      return '${hours.toString().padLeft(2, '0')}:${minutes.toString().padLeft(2, '0')}:${seconds.toString().padLeft(2, '0')}';
    }
    return '${minutes.toString().padLeft(2, '0')}:${seconds.toString().padLeft(2, '0')}';
  }

  Widget _buildAudioPreview(ThemeData theme) {
    final textTheme = theme.textTheme;
    return Container(
      width: double.infinity,
      decoration: BoxDecoration(
        color: const Color(0xFF0F172A),
        borderRadius: BorderRadius.circular(18),
        border: Border.all(color: const Color(0xFF1E293B)),
      ),
      padding: const EdgeInsets.all(20),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(
            _activePreviewTitle ?? 'Meeting audio',
            style: textTheme.titleMedium?.copyWith(
              color: Colors.white,
              fontWeight: FontWeight.w800,
            ),
          ),
          const SizedBox(height: 8),
          Text(
            'Audio preview',
            style: textTheme.bodySmall?.copyWith(
              color: const Color(0xFF91A1C7),
            ),
          ),
          const SizedBox(height: 18),
          StreamBuilder<bool>(
            stream: _mediaPlayer.stream.playing,
            initialData: _mediaPlayer.state.playing,
            builder: (context, playingSnapshot) {
              final isPlaying = playingSnapshot.data ?? false;
              return Row(
                children: [
                  FilledButton.icon(
                    onPressed: () async {
                      if (isPlaying) {
                        await _mediaPlayer.pause();
                      } else {
                        await _mediaPlayer.play();
                      }
                    },
                    icon: Icon(
                      isPlaying
                          ? Icons.pause_circle_filled_rounded
                          : Icons.play_circle_fill_rounded,
                    ),
                    label: Text(isPlaying ? 'Pause' : 'Play'),
                  ),
                  const SizedBox(width: 12),
                  OutlinedButton.icon(
                    onPressed: () async {
                      await _mediaPlayer.seek(Duration.zero);
                      await _mediaPlayer.play();
                    },
                    icon: const Icon(Icons.replay_rounded),
                    label: const Text('Restart'),
                  ),
                ],
              );
            },
          ),
          const SizedBox(height: 18),
          StreamBuilder<Duration>(
            stream: _mediaPlayer.stream.position,
            initialData: _mediaPlayer.state.position,
            builder: (context, positionSnapshot) {
              return StreamBuilder<Duration>(
                stream: _mediaPlayer.stream.duration,
                initialData: _mediaPlayer.state.duration,
                builder: (context, durationSnapshot) {
                  final duration = durationSnapshot.data ?? Duration.zero;
                  final position = positionSnapshot.data ?? Duration.zero;
                  final maxMs = duration.inMilliseconds <= 0
                      ? 1.0
                      : duration.inMilliseconds.toDouble();
                  final valueMs = position.inMilliseconds
                      .clamp(0, maxMs.toInt())
                      .toDouble();
                  return Column(
                    children: [
                      Slider(
                        min: 0,
                        max: maxMs,
                        value: valueMs,
                        onChanged: duration.inMilliseconds <= 0
                            ? null
                            : (value) => _mediaPlayer.seek(
                                  Duration(milliseconds: value.round()),
                                ),
                      ),
                      Row(
                        children: [
                          Text(
                            _formatPlaybackDuration(position),
                            style: textTheme.bodySmall?.copyWith(
                              color: const Color(0xFFCBD5E1),
                            ),
                          ),
                          const Spacer(),
                          Text(
                            _formatPlaybackDuration(duration),
                            style: textTheme.bodySmall?.copyWith(
                              color: const Color(0xFFCBD5E1),
                            ),
                          ),
                        ],
                      ),
                    ],
                  );
                },
              );
            },
          ),
        ],
      ),
    );
  }

  File? _tryResolveLocalUploadFile(String uploadPath) {
    final relative = uploadPath.replaceAll('/', Platform.pathSeparator);
    final trimmed = relative.startsWith(Platform.pathSeparator)
        ? relative.substring(1)
        : relative;
    final bases = <String>{};

    void collectAncestors(String startPath, int depth) {
      var current = Directory(startPath);
      for (var i = 0; i < depth; i++) {
        bases.add(current.path);
        final parent = current.parent;
        if (parent.path == current.path) break;
        current = parent;
      }
    }

    collectAncestors(Directory.current.path, 8);
    collectAncestors(File(Platform.resolvedExecutable).parent.path, 8);

    for (final base in bases) {
      for (final serverDir in const ['Server', 'server']) {
        final candidate = File(
          '$base${Platform.pathSeparator}$serverDir${Platform.pathSeparator}$trimmed',
        );
        if (candidate.existsSync()) {
          return candidate;
        }
      }
    }
    return null;
  }

  bool _isRecordingSelected(Map<String, dynamic> recording) {
    return '${_selectedRecording?['recordingKey'] ?? ''}' ==
        '${recording['recordingKey'] ?? ''}';
  }

  bool _isModeActive(
    Map<String, dynamic> recording,
    _MeetingRecordingViewMode mode,
  ) {
    return _isRecordingSelected(recording) && _viewMode == mode;
  }

  Future<void> _refreshTranscript() async {
    final refresh = widget.refreshRecordings;
    final selected = _selectedRecording;
    if (refresh == null || selected == null || _refreshing) return;
    setState(() => _refreshing = true);
    try {
      await _triggerTranscriptRetry(selected);
      List<Map<String, dynamic>> refreshed = await refresh();
      if (!mounted) return;
      Map<String, dynamic>? updatedSelection =
          _resolveRecordingByKey(refreshed, selected);
      for (var attempt = 0; attempt < 6; attempt++) {
        final status = '${updatedSelection?['transcriptStatus'] ?? 'pending'}'
            .trim()
            .toLowerCase();
        if (status == 'completed') {
          break;
        }
        await Future<void>.delayed(const Duration(seconds: 2));
        refreshed = await refresh();
        if (!mounted) return;
        updatedSelection = _resolveRecordingByKey(refreshed, selected);
      }
      setState(() {
        _recordings =
            refreshed.map((item) => Map<String, dynamic>.from(item)).toList();
        _selectedRecording = updatedSelection ??
            (_recordings.isNotEmpty ? _recordings.first : null);
      });
    } finally {
      if (mounted) {
        setState(() => _refreshing = false);
      }
    }
  }

  Map<String, dynamic>? _resolveRecordingByKey(
    List<Map<String, dynamic>> refreshed,
    Map<String, dynamic> selected,
  ) {
    final currentKey = '${selected['recordingKey'] ?? ''}';
    for (final item in refreshed) {
      if ('${item['recordingKey'] ?? ''}' == currentKey) {
        return Map<String, dynamic>.from(item);
      }
    }
    return null;
  }

  Future<void> _triggerTranscriptRetry(Map<String, dynamic> recording) async {
    final meetingId = widget.meetingId;
    final token = widget.authToken?.trim() ?? '';
    final recordingKey = '${recording['recordingKey'] ?? ''}'.trim();
    if (meetingId == null || token.isEmpty || recordingKey.isEmpty) return;
    try {
      await http.post(
        Uri.parse(
          '$apiBaseUrl/training/meetings/$meetingId/recordings/$recordingKey/retranscribe',
        ),
        headers: {
          'Authorization': 'Bearer $token',
          'Content-Type': 'application/json',
        },
      );
    } catch (_) {}
  }

  String _transcriptStatusLabel(Map<String, dynamic> recording) {
    final value =
        '${recording['transcriptStatus'] ?? 'pending'}'.trim().toLowerCase();
    switch (value) {
      case 'completed':
        return 'Transcript ready';
      case 'processing':
        return 'Transcript processing';
      case 'failed':
        return 'Transcript failed';
      default:
        return 'Transcript pending';
    }
  }

  String _transcriptBody(Map<String, dynamic> recording) {
    final transcript = '${recording['transcriptText'] ?? ''}'.trim();
    if (transcript.isNotEmpty) {
      return transcript;
    }
    final error = '${recording['transcriptError'] ?? ''}'.trim();
    if (error.isNotEmpty) {
      if (error.contains('ENOENT')) {
        return 'The server could not find the saved audio file for this transcript.';
      }
      return error;
    }
    final status =
        '${recording['transcriptStatus'] ?? 'pending'}'.trim().toLowerCase();
    switch (status) {
      case 'processing':
        return 'The audio is being converted to text now. Reopen this window in a moment to see the transcript.';
      case 'failed':
        return 'The transcript could not be generated for this recording.';
      default:
        return 'No transcript is available yet for this recording.';
    }
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final textTheme = theme.textTheme;
    final selectedRecording = _selectedRecording;
    final showingTranscript = _viewMode == _MeetingRecordingViewMode.transcript;

    return Dialog(
      insetPadding: const EdgeInsets.symmetric(horizontal: 28, vertical: 24),
      child: SizedBox(
        width: 1040,
        height: 720,
        child: LayoutBuilder(
          builder: (context, constraints) => Padding(
            padding: const EdgeInsets.all(18),
            child: Row(
              children: [
                Expanded(
                  flex: 7,
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Row(
                        children: [
                          Text(
                            'Meeting Recordings',
                            style: textTheme.titleLarge
                                ?.copyWith(fontWeight: FontWeight.w800),
                          ),
                          const Spacer(),
                          IconButton(
                            onPressed: () => Navigator.of(context).pop(),
                            icon: const Icon(Icons.close_rounded),
                          ),
                        ],
                      ),
                      const SizedBox(height: 12),
                      Expanded(
                        child: Container(
                          width: double.infinity,
                          decoration: BoxDecoration(
                            color: widget.softSurface,
                            borderRadius: BorderRadius.circular(18),
                            border: Border.all(color: widget.borderColor),
                          ),
                          child: Padding(
                            padding: const EdgeInsets.all(18),
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                Row(
                                  children: [
                                    Text(
                                      showingTranscript
                                          ? 'Meeting Transcript'
                                          : (_activePreviewTitle ??
                                              'Meeting Preview'),
                                      style: textTheme.titleMedium?.copyWith(
                                        fontWeight: FontWeight.w700,
                                      ),
                                    ),
                                    const Spacer(),
                                    if (showingTranscript &&
                                        widget.refreshRecordings != null)
                                      TextButton.icon(
                                        onPressed: _refreshing
                                            ? null
                                            : _refreshTranscript,
                                        icon: _refreshing
                                            ? const SizedBox(
                                                width: 14,
                                                height: 14,
                                                child:
                                                    CircularProgressIndicator(
                                                  strokeWidth: 2,
                                                ),
                                              )
                                            : const Icon(Icons.refresh_rounded),
                                        label: const Text('Refresh'),
                                      ),
                                    if (selectedRecording != null)
                                      _StatusBadge(
                                        label: _transcriptStatusLabel(
                                          selectedRecording,
                                        ),
                                      ),
                                  ],
                                ),
                                const SizedBox(height: 10),
                                if (!showingTranscript) ...[
                                  if ((_activePreviewMediaUrl ?? '').isNotEmpty)
                                    Padding(
                                      padding:
                                          const EdgeInsets.only(bottom: 12),
                                      child: Align(
                                        alignment: Alignment.centerLeft,
                                        child: Wrap(
                                          spacing: 10,
                                          runSpacing: 10,
                                          crossAxisAlignment:
                                              WrapCrossAlignment.center,
                                          children: [
                                            FilledButton.icon(
                                              onPressed:
                                                  _openActivePreviewExternally,
                                              icon: Icon(
                                                _activePreviewIsVideo
                                                    ? Icons.open_in_new_rounded
                                                    : Icons.headphones_rounded,
                                              ),
                                              label: Text(
                                                _activePreviewIsVideo
                                                    ? 'Open video externally'
                                                    : 'Open audio externally',
                                              ),
                                            ),
                                            ConstrainedBox(
                                              constraints: const BoxConstraints(
                                                maxWidth: 360,
                                              ),
                                              child: Text(
                                                _activePreviewTitle ??
                                                    (_activePreviewIsVideo
                                                        ? 'Meeting video'
                                                        : 'Meeting audio'),
                                                style: textTheme.bodySmall
                                                    ?.copyWith(
                                                  color:
                                                      const Color(0xFF91A1C7),
                                                ),
                                                overflow: TextOverflow.ellipsis,
                                              ),
                                            ),
                                          ],
                                        ),
                                      ),
                                    ),
                                  Expanded(
                                    child: _previewError != null
                                        ? Container(
                                            decoration: BoxDecoration(
                                              color: const Color(0xFF0F172A),
                                              borderRadius:
                                                  BorderRadius.circular(16),
                                            ),
                                            child: Center(
                                              child: Padding(
                                                padding:
                                                    const EdgeInsets.all(24),
                                                child: Text(
                                                  _previewError!,
                                                  textAlign: TextAlign.center,
                                                  style: textTheme.bodyLarge,
                                                ),
                                              ),
                                            ),
                                          )
                                        : _activePreviewIsVideo
                                            ? Container(
                                                decoration: BoxDecoration(
                                                  color:
                                                      const Color(0xFF0F172A),
                                                  borderRadius:
                                                      BorderRadius.circular(16),
                                                ),
                                                child: _previewError != null
                                                    ? Center(
                                                        child: Padding(
                                                          padding:
                                                              const EdgeInsets
                                                                  .all(24),
                                                          child: Text(
                                                            _previewError!,
                                                            textAlign: TextAlign
                                                                .center,
                                                            style: textTheme
                                                                .bodyLarge,
                                                          ),
                                                        ),
                                                      )
                                                    : _videoController == null
                                                        ? const Center(
                                                            child:
                                                                CircularProgressIndicator(),
                                                          )
                                                        : ClipRRect(
                                                            borderRadius:
                                                                BorderRadius
                                                                    .circular(
                                                              16,
                                                            ),
                                                            child: Video(
                                                              controller:
                                                                  _videoController!,
                                                              controls:
                                                                  AdaptiveVideoControls,
                                                              filterQuality:
                                                                  FilterQuality
                                                                      .medium,
                                                            ),
                                                          ),
                                              )
                                            : _buildAudioPreview(theme),
                                  ),
                                ] else if (selectedRecording != null) ...[
                                  Text(
                                    '${selectedRecording['createdAt'] ?? 'Recording'}',
                                    style: textTheme.bodySmall?.copyWith(
                                      color: const Color(0xFF91A1C7),
                                    ),
                                  ),
                                  const SizedBox(height: 16),
                                  Expanded(
                                    child: SingleChildScrollView(
                                      child: SelectableText(
                                        _transcriptBody(selectedRecording),
                                        style: textTheme.bodyLarge?.copyWith(
                                          height: 1.55,
                                        ),
                                      ),
                                    ),
                                  ),
                                ] else
                                  Expanded(
                                    child: Center(
                                      child: Text(
                                        'Choose a transcript from Available Files.',
                                        style: textTheme.bodyMedium,
                                        textAlign: TextAlign.center,
                                      ),
                                    ),
                                  ),
                              ],
                            ),
                          ),
                        ),
                      ),
                    ],
                  ),
                ),
                const SizedBox(width: 16),
                Expanded(
                  flex: 4,
                  child: SingleChildScrollView(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          'Available Files',
                          style: textTheme.titleMedium
                              ?.copyWith(fontWeight: FontWeight.w800),
                        ),
                        const SizedBox(height: 10),
                        for (final recording in _recordings)
                          Padding(
                            padding: const EdgeInsets.only(bottom: 12),
                            child: Container(
                              padding: const EdgeInsets.all(14),
                              decoration: BoxDecoration(
                                color: widget.softSurface,
                                borderRadius: BorderRadius.circular(16),
                                border: Border.all(color: widget.borderColor),
                              ),
                              child: Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                                  Text(
                                    '${recording['createdAt'] ?? 'Recording'}',
                                    style: const TextStyle(
                                      fontWeight: FontWeight.w800,
                                    ),
                                  ),
                                  const SizedBox(height: 10),
                                  Wrap(
                                    spacing: 8,
                                    runSpacing: 8,
                                    children: [
                                      if ('${recording['videoPath'] ?? ''}'
                                          .trim()
                                          .isNotEmpty)
                                        (_isModeActive(
                                          recording,
                                          _MeetingRecordingViewMode.video,
                                        )
                                            ? FilledButton.icon
                                            : OutlinedButton.icon)(
                                          onPressed: () => _showPreview(
                                              recording,
                                              isVideo: true),
                                          icon:
                                              const Icon(Icons.ondemand_video),
                                          label: const Text('Watch'),
                                        ),
                                      if ('${recording['audioPath'] ?? ''}'
                                          .trim()
                                          .isNotEmpty)
                                        (_isModeActive(
                                          recording,
                                          _MeetingRecordingViewMode.audio,
                                        )
                                            ? FilledButton.icon
                                            : OutlinedButton.icon)(
                                          onPressed: () => _showPreview(
                                              recording,
                                              isVideo: false),
                                          icon: const Icon(
                                              Icons.audio_file_rounded),
                                          label: const Text('Listen'),
                                        ),
                                      (_isModeActive(
                                        recording,
                                        _MeetingRecordingViewMode.transcript,
                                      )
                                          ? FilledButton.icon
                                          : OutlinedButton.icon)(
                                        onPressed: () async {
                                          await _stopPreview();
                                          if (!mounted) return;
                                          setState(() {
                                            _selectedRecording = recording;
                                            _viewMode =
                                                _MeetingRecordingViewMode
                                                    .transcript;
                                            _activePreviewMediaUrl = null;
                                            _activePreviewUploadPath = null;
                                            _activePreviewTitle = null;
                                          });
                                        },
                                        icon: const Icon(Icons.description),
                                        label: const Text('Transcript'),
                                      ),
                                    ],
                                  ),
                                  const SizedBox(height: 10),
                                  Text(
                                    _transcriptStatusLabel(recording),
                                    style: textTheme.bodySmall,
                                  ),
                                ],
                              ),
                            ),
                          ),
                      ],
                    ),
                  ),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}

class ScheduleDraft {
  ScheduleDraft({
    required this.weekday,
    required this.active,
    required this.hasBreak,
    required this.startTime,
    required this.endTime,
    required this.breakStart,
    required this.breakEnd,
  });

  String weekday;
  bool active;
  bool hasBreak;
  String startTime;
  String endTime;
  String breakStart;
  String breakEnd;

  Map<String, dynamic> toJson() => {
        'weekday': weekday,
        'active': active,
        'startTime': startTime,
        'endTime': endTime,
        'breakStart': hasBreak ? breakStart : null,
        'breakEnd': hasBreak ? breakEnd : null,
      };

  static List<ScheduleDraft> defaults() => [
        for (final day in const [
          'sunday',
          'monday',
          'tuesday',
          'wednesday',
          'thursday',
          'friday',
          'saturday'
        ])
          ScheduleDraft(
            weekday: day,
            active: false,
            hasBreak: true,
            startTime: '09:00',
            endTime: '17:00',
            breakStart: '13:00',
            breakEnd: '14:00',
          ),
      ];

  static List<ScheduleDraft> fromApi(List<dynamic> items) {
    final defaults = ScheduleDraft.defaults();
    for (final entry in items) {
      final index =
          defaults.indexWhere((item) => item.weekday == entry['weekday']);
      if (index >= 0) {
        defaults[index] = ScheduleDraft(
          weekday: entry['weekday'] as String,
          active: entry['active'] == 1 || entry['active'] == true,
          hasBreak: entry['break_start'] != null && entry['break_end'] != null,
          startTime: '${entry['start_time']}'.substring(0, 5),
          endTime: '${entry['end_time']}'.substring(0, 5),
          breakStart: entry['break_start'] == null
              ? ''
              : '${entry['break_start']}'.substring(0, 5),
          breakEnd: entry['break_end'] == null
              ? ''
              : '${entry['break_end']}'.substring(0, 5),
        );
      }
    }
    return defaults;
  }
}

class Session {
  Session({required this.user, required this.token});

  final User user;
  final String token;
}

class User {
  User(
      {required this.id,
      required this.fullName,
      required this.email,
      required this.role});

  final int id;
  final String fullName;
  final String email;
  final String role;

  factory User.fromMap(Map<String, dynamic> user) {
    return User(
      id: user['id'] as int,
      fullName: '${user['full_name'] ?? user['fullName'] ?? ''}',
      email: '${user['email'] ?? ''}',
      role: '${user['role'] ?? ''}',
    );
  }
}

class SessionStore {
  static const _tokenKey = 'desktop_auth_token';

  static Future<void> save(Session session) async {
    final prefs = await SharedPreferences.getInstance();
    await prefs.setString(_tokenKey, session.token);
  }

  static Future<Session?> restore(ApiClient api) async {
    final prefs = await SharedPreferences.getInstance();
    final token = prefs.getString(_tokenKey)?.trim() ?? '';
    if (token.isEmpty) {
      return null;
    }

    try {
      return await api.restoreSession(token);
    } catch (_) {
      await clear();
      return null;
    }
  }

  static Future<void> clear() async {
    final prefs = await SharedPreferences.getInstance();
    await prefs.remove(_tokenKey);
  }
}

class ApiClient {
  final http.Client _client = http.Client();

  Future<Session> login(String email, String password) async {
    final body = await postJson(
        '/auth/login', null, {'email': email, 'password': password});
    return Session(
      token: body['token'] as String,
      user: User.fromMap(body['user'] as Map<String, dynamic>),
    );
  }

  Future<Session> restoreSession(String token) async {
    final body = await getJson('/auth/me', token);
    final user = User.fromMap(body);
    if (user.role != 'trainer' && user.role != 'trainee') {
      throw Exception(
          'This account is not enabled for the Internova desktop workspace yet.');
    }
    return Session(user: user, token: token);
  }

  Future<Map<String, dynamic>> getJson(String path, String? token) async {
    final response = await _client.get(
      Uri.parse('$apiBaseUrl$path'),
      headers: _headers(token),
    );
    return _decode(response);
  }

  Future<Map<String, dynamic>> postJson(
      String path, String? token, Map<String, dynamic> payload) async {
    final response = await _client.post(
      Uri.parse('$apiBaseUrl$path'),
      headers: _headers(token),
      body: jsonEncode(payload),
    );
    return _decode(response);
  }

  Future<Map<String, dynamic>> putJson(
      String path, String token, Map<String, dynamic> payload) async {
    final response = await _client.put(
      Uri.parse('$apiBaseUrl$path'),
      headers: _headers(token),
      body: jsonEncode(payload),
    );
    return _decode(response);
  }

  Future<Map<String, dynamic>> patchJson(
      String path, String token, Map<String, dynamic> payload) async {
    final response = await _client.patch(
      Uri.parse('$apiBaseUrl$path'),
      headers: _headers(token),
      body: jsonEncode(payload),
    );
    return _decode(response);
  }

  Future<Map<String, dynamic>> deleteJson(
    String path,
    String token, [
    Map<String, dynamic>? payload,
  ]) async {
    final response = await _client.delete(
      Uri.parse('$apiBaseUrl$path'),
      headers: _headers(token),
      body: payload == null ? null : jsonEncode(payload),
    );
    return _decode(response);
  }

  Future<void> sendMessage({
    required int conversationId,
    required String token,
    required String textContent,
    required List<LocalUploadFile> files,
  }) async {
    final request = http.MultipartRequest(
      'POST',
      Uri.parse('$apiBaseUrl/messages/conversations/$conversationId/messages'),
    );
    request.headers['Authorization'] = 'Bearer $token';
    request.fields['textContent'] = textContent;
    for (final file in files) {
      request.files.add(
        await http.MultipartFile.fromPath(
          'attachments',
          file.path,
          filename: file.name,
        ),
      );
    }
    final response = await request.send();
    final text = await response.stream.bytesToString();
    if (response.statusCode < 200 || response.statusCode >= 300) {
      throw _errorFromResponse(response.statusCode, text);
    }
  }

  Future<void> setMessageReaction({
    required int conversationId,
    required int messageId,
    required String token,
    required String reaction,
  }) async {
    await postJson(
      '/messages/conversations/$conversationId/messages/$messageId/reaction',
      token,
      {'reaction': reaction},
    );
  }

  Future<void> clearMessageReaction({
    required int conversationId,
    required int messageId,
    required String token,
  }) async {
    await deleteJson(
      '/messages/conversations/$conversationId/messages/$messageId/reaction',
      token,
    );
  }

  Future<Map<String, dynamic>> postMultipart(
    String path,
    String token, {
    Map<String, String> fields = const {},
    List<LocalUploadFile> files = const [],
    String fileField = 'files',
  }) async {
    final request =
        http.MultipartRequest('POST', Uri.parse('$apiBaseUrl$path'));
    request.headers['Authorization'] = 'Bearer $token';
    request.fields.addAll(fields);
    for (final file in files) {
      request.files.add(
        await http.MultipartFile.fromPath(
          fileField,
          file.path,
          filename: file.name,
        ),
      );
    }

    final response = await request.send();
    final text = await response.stream.bytesToString();
    if (response.statusCode < 200 || response.statusCode >= 300) {
      throw _errorFromResponse(response.statusCode, text);
    }

    if (text.isEmpty) {
      return <String, dynamic>{};
    }
    return jsonDecode(text) as Map<String, dynamic>;
  }

  Map<String, String> _headers(String? token) => {
        'Content-Type': 'application/json',
        if (token != null) 'Authorization': 'Bearer $token',
      };

  Map<String, dynamic> _decode(http.Response response) {
    Map<String, dynamic> body;
    if (response.body.isEmpty) {
      body = <String, dynamic>{};
    } else {
      try {
        body = jsonDecode(response.body) as Map<String, dynamic>;
      } catch (_) {
        body = <String, dynamic>{'message': response.body};
      }
    }
    if (response.statusCode < 200 || response.statusCode >= 300) {
      throw Exception(
        _friendlyApiMessage(
          response.statusCode,
          body['message']?.toString(),
        ),
      );
    }
    return body;
  }

  Exception _errorFromResponse(int status, String text) {
    try {
      final body = text.isEmpty ? {} : jsonDecode(text) as Map<String, dynamic>;
      return Exception(
        _friendlyApiMessage(
          status,
          body['message']?.toString(),
        ),
      );
    } catch (_) {
      return Exception(_friendlyApiMessage(status, null));
    }
  }

  String _friendlyApiMessage(int status, String? rawMessage) {
    final message = (rawMessage ?? '').trim();
    final normalized = message.toLowerCase();

    if (normalized.contains('route not found')) {
      return 'The desktop workspace could not reach the required server route. '
          'Please make sure the latest backend is running on '
          'http://127.0.0.1:4000/api.';
    }

    if (normalized.contains('socket hang up') ||
        normalized.contains('connection refused') ||
        normalized.contains('failed host lookup')) {
      return 'The desktop workspace could not connect to the server. '
          'Please make sure the backend is running and reachable.';
    }

    if (message.isNotEmpty) {
      return message;
    }

    if (status >= 500) {
      return 'The server returned an internal error. Please try again in a moment.';
    }

    if (status == 404) {
      return 'The requested desktop workspace resource was not found.';
    }

    return 'Request failed with status $status';
  }
}

extension FirstOrNullExtension<E> on List<E> {
  E? get firstOrNull => isEmpty ? null : first;
}

extension StringSlice on String {
  String slice(int start, [int? end]) => substring(start, end);
}

String resolveAssetUrl(String path) {
  if (path.isEmpty) {
    return '';
  }
  if (path.startsWith('http://') || path.startsWith('https://')) {
    return path;
  }
  final uri = Uri.parse(apiBaseUrl);
  final origin = uri.hasPort
      ? '${uri.scheme}://${uri.host}:${uri.port}'
      : '${uri.scheme}://${uri.host}';
  return '$origin$path';
}

Future<void> _openExternal(String url) async {
  final trimmed = url.trim();
  if (trimmed.isEmpty) return;
  await launchUrl(Uri.parse(trimmed), mode: LaunchMode.externalApplication);
}

String formatBytes(int size) {
  if (size < 1024) return '$size B';
  if (size < 1024 * 1024) return '${(size / 1024).toStringAsFixed(1)} KB';
  return '${(size / (1024 * 1024)).toStringAsFixed(1)} MB';
}

int? _intFromApi(dynamic value) {
  if (value is int) return value;
  return int.tryParse('${value ?? ''}');
}

DateTime _dateTimeFromApi(dynamic value) {
  final raw = '${value ?? ''}'.trim();
  if (raw.isEmpty || raw == 'null') return DateTime.now();
  return DateTime.tryParse(raw.replaceFirst(' ', 'T')) ?? DateTime.now();
}
