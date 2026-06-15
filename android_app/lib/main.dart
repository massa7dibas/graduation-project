import 'dart:async';
import 'dart:convert';
import 'dart:math';

import 'package:file_picker/file_picker.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_webrtc/flutter_webrtc.dart';
import 'package:just_audio/just_audio.dart';
import 'package:path/path.dart' as p;
import 'package:path_provider/path_provider.dart';
import 'package:record/record.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:socket_io_client/socket_io_client.dart' as io;
import 'package:url_launcher/url_launcher.dart';
import 'package:video_player/video_player.dart';

import 'services/api_client.dart';
import 'services/push_notifications.dart';
import 'services/web_audio.dart' as web_audio;

final GlobalKey<NavigatorState> appNavigatorKey = GlobalKey<NavigatorState>();
final GlobalKey<ScaffoldMessengerState> appScaffoldMessengerKey =
    GlobalKey<ScaffoldMessengerState>();

const _themeModePreferenceKey = 'android_app_theme_mode';

Future<void> main() async {
  WidgetsFlutterBinding.ensureInitialized();
  final apiClient = ApiClient();
  try {
    await PushNotifications(apiClient).initialize();
  } catch (_) {
    // Firebase config is platform-specific. The app should still run in tests,
    // previews, or devices before Firebase setup is complete.
  }
  runApp(CompanionApp(apiClient: apiClient));
}

class CompanionApp extends StatefulWidget {
  const CompanionApp({required this.apiClient, super.key});

  final ApiClient apiClient;

  @override
  State<CompanionApp> createState() => _CompanionAppState();
}

class _CompanionAppState extends State<CompanionApp> {
  ThemeMode _themeMode = ThemeMode.dark;

  @override
  void initState() {
    super.initState();
    _loadThemeMode();
  }

  Future<void> _loadThemeMode() async {
    final preferences = await SharedPreferences.getInstance();
    final savedMode = preferences.getString(_themeModePreferenceKey);
    if (!mounted) return;
    setState(() {
      _themeMode = savedMode == 'light' ? ThemeMode.light : ThemeMode.dark;
    });
  }

  Future<void> _setThemeMode(ThemeMode mode) async {
    if (_themeMode == mode) return;
    final preferences = await SharedPreferences.getInstance();
    await preferences.setString(
      _themeModePreferenceKey,
      mode == ThemeMode.light ? 'light' : 'dark',
    );
    if (!mounted) return;
    setState(() => _themeMode = mode);
  }

  ThemeData _buildDarkTheme() {
    const primary = Color(0xFF8B5CF6);
    const secondary = Color(0xFF6366F1);
    const bg = Color(0xFF0F172A);
    const surface = Color(0xFF1E293B);
    const soft = Color(0xFF0B1324);
    const border = Color(0xFF334155);

    return ThemeData(
      useMaterial3: true,
      brightness: Brightness.dark,
      colorScheme: const ColorScheme.dark(
        primary: primary,
        secondary: secondary,
        surface: surface,
        onSurface: Colors.white,
        onPrimary: Colors.white,
      ),
      scaffoldBackgroundColor: bg,
      canvasColor: surface,
      appBarTheme: const AppBarTheme(
        backgroundColor: Colors.transparent,
        foregroundColor: Colors.white,
        elevation: 0,
        centerTitle: false,
      ),
      iconTheme: const IconThemeData(color: Color(0xFFCBD5E1)),
      dividerColor: border,
      textTheme: const TextTheme(
        bodyMedium: TextStyle(color: Color(0xFFE2E8F0)),
        titleMedium:
            TextStyle(color: Colors.white, fontWeight: FontWeight.w600),
      ),
      inputDecorationTheme: InputDecorationTheme(
        filled: true,
        fillColor: soft,
        border: OutlineInputBorder(
          borderRadius: BorderRadius.circular(14),
          borderSide: const BorderSide(color: border),
        ),
        enabledBorder: OutlineInputBorder(
          borderRadius: BorderRadius.circular(14),
          borderSide: const BorderSide(color: border),
        ),
        focusedBorder: OutlineInputBorder(
          borderRadius: BorderRadius.circular(14),
          borderSide: const BorderSide(color: secondary, width: 1.4),
        ),
        hintStyle: const TextStyle(color: Color(0xFF94A3B8)),
      ),
      filledButtonTheme: FilledButtonThemeData(
        style: FilledButton.styleFrom(
          backgroundColor: secondary,
          foregroundColor: Colors.white,
          shape: RoundedRectangleBorder(
            borderRadius: BorderRadius.circular(14),
          ),
        ),
      ),
      outlinedButtonTheme: OutlinedButtonThemeData(
        style: OutlinedButton.styleFrom(
          side: const BorderSide(color: border),
          foregroundColor: const Color(0xFFE2E8F0),
          shape: RoundedRectangleBorder(
            borderRadius: BorderRadius.circular(14),
          ),
        ),
      ),
      cardTheme: CardTheme(
        color: surface,
        elevation: 0,
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(16),
          side: const BorderSide(color: border),
        ),
      ),
    );
  }

  ThemeData _buildLightTheme() {
    const primary = Color(0xFF6D28D9);
    const secondary = Color(0xFF4F46E5);
    const bg = Color(0xFFF8FAFC);
    const surface = Colors.white;
    const soft = Color(0xFFF1F5F9);
    const border = Color(0xFFD7E1EE);

    return ThemeData(
      useMaterial3: true,
      brightness: Brightness.light,
      colorScheme: const ColorScheme.light(
        primary: primary,
        secondary: secondary,
        surface: surface,
        onSurface: Color(0xFF0F172A),
        onPrimary: Colors.white,
      ),
      scaffoldBackgroundColor: bg,
      canvasColor: surface,
      appBarTheme: const AppBarTheme(
        backgroundColor: Colors.transparent,
        foregroundColor: Color(0xFF0F172A),
        elevation: 0,
        centerTitle: false,
      ),
      iconTheme: const IconThemeData(color: Color(0xFF475569)),
      dividerColor: border,
      textTheme: const TextTheme(
        bodyMedium: TextStyle(color: Color(0xFF334155)),
        titleMedium: TextStyle(
          color: Color(0xFF0F172A),
          fontWeight: FontWeight.w600,
        ),
      ),
      inputDecorationTheme: InputDecorationTheme(
        filled: true,
        fillColor: soft,
        border: OutlineInputBorder(
          borderRadius: BorderRadius.circular(14),
          borderSide: const BorderSide(color: border),
        ),
        enabledBorder: OutlineInputBorder(
          borderRadius: BorderRadius.circular(14),
          borderSide: const BorderSide(color: border),
        ),
        focusedBorder: OutlineInputBorder(
          borderRadius: BorderRadius.circular(14),
          borderSide: const BorderSide(color: secondary, width: 1.4),
        ),
        hintStyle: const TextStyle(color: Color(0xFF64748B)),
      ),
      filledButtonTheme: FilledButtonThemeData(
        style: FilledButton.styleFrom(
          backgroundColor: secondary,
          foregroundColor: Colors.white,
          shape: RoundedRectangleBorder(
            borderRadius: BorderRadius.circular(14),
          ),
        ),
      ),
      outlinedButtonTheme: OutlinedButtonThemeData(
        style: OutlinedButton.styleFrom(
          side: const BorderSide(color: border),
          foregroundColor: const Color(0xFF334155),
          shape: RoundedRectangleBorder(
            borderRadius: BorderRadius.circular(14),
          ),
        ),
      ),
      cardTheme: CardTheme(
        color: surface,
        elevation: 0,
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(16),
          side: const BorderSide(color: border),
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    return MaterialApp(
      navigatorKey: appNavigatorKey,
      scaffoldMessengerKey: appScaffoldMessengerKey,
      debugShowCheckedModeBanner: false,
      title: 'Internova Companion',
      theme: _buildLightTheme(),
      darkTheme: _buildDarkTheme(),
      themeMode: _themeMode,
      home: Directionality(
        textDirection: TextDirection.ltr,
        child: AuthGate(
          apiClient: widget.apiClient,
          themeMode: _themeMode,
          onThemeModeChanged: _setThemeMode,
        ),
      ),
    );
  }
}

class AuthGate extends StatefulWidget {
  const AuthGate({
    required this.apiClient,
    required this.themeMode,
    required this.onThemeModeChanged,
    super.key,
  });

  final ApiClient apiClient;
  final ThemeMode themeMode;
  final ValueChanged<ThemeMode> onThemeModeChanged;

  @override
  State<AuthGate> createState() => _AuthGateState();
}

class _AuthGateState extends State<AuthGate> {
  late Future<void> _restore;

  @override
  void initState() {
    super.initState();
    _restore = widget.apiClient.restoreSession();
  }

  @override
  Widget build(BuildContext context) {
    return FutureBuilder<void>(
      future: _restore,
      builder: (context, snapshot) {
        if (snapshot.connectionState != ConnectionState.done) {
          return const LoadingScreen(message: 'Preparing the app...');
        }
        if (widget.apiClient.isAuthenticated) {
          return CompanionShell(
            apiClient: widget.apiClient,
            themeMode: widget.themeMode,
            onThemeModeChanged: widget.onThemeModeChanged,
          );
        }
        return LoginPage(
          apiClient: widget.apiClient,
          onLoggedIn: () => setState(() {}),
        );
      },
    );
  }
}

class LoginPage extends StatefulWidget {
  const LoginPage({
    required this.apiClient,
    required this.onLoggedIn,
    super.key,
  });

  final ApiClient apiClient;
  final VoidCallback onLoggedIn;

  @override
  State<LoginPage> createState() => _LoginPageState();
}

class _LoginPageState extends State<LoginPage> {
  final _formKey = GlobalKey<FormState>();
  final _emailController = TextEditingController();
  final _passwordController = TextEditingController();
  bool _loading = false;
  bool _obscure = true;
  String? _error;

  @override
  void dispose() {
    _emailController.dispose();
    _passwordController.dispose();
    super.dispose();
  }

  Future<void> _login() async {
    if (!_formKey.currentState!.validate()) return;
    setState(() {
      _loading = true;
      _error = null;
    });

    try {
      await widget.apiClient.login(
        email: _emailController.text,
        password: _passwordController.text,
      );
      widget.onLoggedIn();
    } on ApiException catch (error) {
      setState(() => _error = error.message);
    } catch (_) {
      setState(() => _error =
          'Could not connect to server. Make sure the server is running.');
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      body: SafeArea(
        child: Center(
          child: SingleChildScrollView(
            padding: const EdgeInsets.all(20),
            child: ConstrainedBox(
              constraints: const BoxConstraints(maxWidth: 460),
              child: Card(
                child: Padding(
                  padding: const EdgeInsets.all(20),
                  child: Form(
                    key: _formKey,
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.stretch,
                      children: [
                        Icon(
                          Icons.hub_rounded,
                          size: 48,
                          color: Theme.of(context).colorScheme.primary,
                        ),
                        const SizedBox(height: 16),
                        Text(
                          'Internova',
                          textAlign: TextAlign.center,
                          style: Theme.of(context)
                              .textTheme
                              .headlineSmall
                              ?.copyWith(fontWeight: FontWeight.w800),
                        ),
                        const SizedBox(height: 8),
                        const Text(
                          'Trainer/Trainee login only',
                          textAlign: TextAlign.center,
                        ),
                        const SizedBox(height: 24),
                        TextFormField(
                          controller: _emailController,
                          keyboardType: TextInputType.emailAddress,
                          textInputAction: TextInputAction.next,
                          decoration: const InputDecoration(
                            labelText: 'Email',
                            prefixIcon: Icon(Icons.email_outlined),
                          ),
                          validator: (value) {
                            if (value == null || !value.contains('@')) {
                              return 'Enter a valid email';
                            }
                            return null;
                          },
                        ),
                        const SizedBox(height: 12),
                        TextFormField(
                          controller: _passwordController,
                          obscureText: _obscure,
                          onFieldSubmitted: (_) => _login(),
                          decoration: InputDecoration(
                            labelText: 'Password',
                            prefixIcon: const Icon(Icons.lock_outline),
                            suffixIcon: IconButton(
                              tooltip: 'Show password',
                              onPressed: () {
                                setState(() => _obscure = !_obscure);
                              },
                              icon: Icon(
                                _obscure
                                    ? Icons.visibility_outlined
                                    : Icons.visibility_off_outlined,
                              ),
                            ),
                          ),
                          validator: (value) {
                            if (value == null || value.length < 6) {
                              return 'Password is required';
                            }
                            return null;
                          },
                        ),
                        if (_error != null) ...[
                          const SizedBox(height: 12),
                          ErrorBanner(message: _error!),
                        ],
                        const SizedBox(height: 18),
                        FilledButton.icon(
                          onPressed: _loading ? null : _login,
                          icon: _loading
                              ? const SizedBox(
                                  width: 18,
                                  height: 18,
                                  child:
                                      CircularProgressIndicator(strokeWidth: 2),
                                )
                              : const Icon(Icons.login_rounded),
                          label: const Text('Sign In'),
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
    );
  }
}

class CompanionShell extends StatefulWidget {
  const CompanionShell({
    required this.apiClient,
    required this.themeMode,
    required this.onThemeModeChanged,
    super.key,
  });

  final ApiClient apiClient;
  final ThemeMode themeMode;
  final ValueChanged<ThemeMode> onThemeModeChanged;

  @override
  State<CompanionShell> createState() => _CompanionShellState();
}

class _CompanionShellState extends State<CompanionShell> {
  int _selectedIndex = 0;
  io.Socket? _globalCallSocket;
  AudioPlayer? _globalTonePlayer;
  String? _globalIncomingCallId;
  int? _globalIncomingConversationId;
  String? _globalIncomingCallerName;
  Timer? _globalIncomingToneTimeout;
  final String _globalDeviceId =
      'desktop-${DateTime.now().microsecondsSinceEpoch}-${Random().nextInt(0x7fffffff)}';

  @override
  void initState() {
    super.initState();
    if (!kIsWeb) {
      _globalTonePlayer = AudioPlayer();
      _globalTonePlayer!.setLoopMode(LoopMode.one);
    }
    _connectGlobalCallSocket();
  }

  @override
  void dispose() {
    _stopGlobalIncomingTone();
    _globalIncomingToneTimeout?.cancel();
    _globalTonePlayer?.dispose();
    _globalCallSocket?.dispose();
    super.dispose();
  }

  Future<void> _logout() async {
    await widget.apiClient.logout();
    if (mounted) {
      Navigator.of(context).pushAndRemoveUntil(
        MaterialPageRoute(
          builder: (_) => Directionality(
            textDirection: TextDirection.ltr,
            child: AuthGate(
              apiClient: widget.apiClient,
              themeMode: widget.themeMode,
              onThemeModeChanged: widget.onThemeModeChanged,
            ),
          ),
        ),
        (_) => false,
      );
    }
  }

  Future<void> _openProfileSettings() async {
    await Navigator.of(context).push(
      MaterialPageRoute(
        builder: (_) => Directionality(
          textDirection: TextDirection.ltr,
          child: ProfileSettingsPage(
            apiClient: widget.apiClient,
            themeMode: widget.themeMode,
            onThemeModeChanged: widget.onThemeModeChanged,
          ),
        ),
      ),
    );
    if (mounted) {
      setState(() {});
    }
  }

  void _connectGlobalCallSocket() {
    final token = widget.apiClient.session?.token;
    if (token == null || token.isEmpty) return;

    _globalCallSocket = io.io(
      ApiClient.defaultServerUrl,
      io.OptionBuilder()
          .setTransports(['websocket', 'polling'])
          .disableAutoConnect()
          .setAuth({'token': token, 'deviceId': _globalDeviceId})
          .build(),
    );

    _globalCallSocket!
      ..on('call:incoming', _onGlobalIncomingCall)
      ..on('call:accepted', (_) => _clearGlobalIncomingCall())
      ..on('call:ended', (_) => _clearGlobalIncomingCall())
      ..connect();
  }

  void _onGlobalIncomingCall(dynamic payload) {
    final body = payload is Map
        ? Map<String, dynamic>.from(payload)
        : <String, dynamic>{};
    final callId = '${body['callId'] ?? ''}'.trim();
    final conversationId = int.tryParse('${body['conversationId'] ?? ''}');
    final fromUserId = int.tryParse('${body['fromUserId'] ?? ''}');
    if (callId.isEmpty || conversationId == null) return;
    if (fromUserId != null && fromUserId == widget.apiClient.user?.id) {
      return;
    }
    setState(() {
      _globalIncomingCallId = callId;
      _globalIncomingConversationId = conversationId;
      _globalIncomingCallerName =
          '${body['fromName'] ?? body['callerName'] ?? 'Incoming call'}'.trim();
    });
    _playGlobalIncomingTone();
    _globalIncomingToneTimeout?.cancel();
    _globalIncomingToneTimeout = Timer(const Duration(seconds: 45), () {
      if (!mounted) return;
      _clearGlobalIncomingCall();
    });
  }

  void _playGlobalIncomingTone() {
    final player = _globalTonePlayer;
    if (player == null) return;
    unawaited(() async {
      try {
        await player.setAsset('assets/sounds/incoming_ring.wav');
        await player.play();
      } catch (_) {
        // Ignore tone errors to avoid breaking app flow.
      }
    }());
  }

  void _stopGlobalIncomingTone() {
    unawaited(_globalTonePlayer?.stop() ?? Future<void>.value());
  }

  void _clearGlobalIncomingCall() {
    _globalIncomingToneTimeout?.cancel();
    setState(() {
      _globalIncomingCallId = null;
      _globalIncomingConversationId = null;
      _globalIncomingCallerName = null;
    });
    _stopGlobalIncomingTone();
  }

  void _openGlobalIncomingCall() {
    final conversationId = _globalIncomingConversationId;
    _clearGlobalIncomingCall();
    setState(() => _selectedIndex = 1);
    if (conversationId == null) return;
    Navigator.of(context).push(
      MaterialPageRoute(
        builder: (_) => Directionality(
          textDirection: TextDirection.ltr,
          child: ConversationPage(
            apiClient: widget.apiClient,
            conversationId: conversationId,
          ),
        ),
      ),
    );
  }

  Widget _buildGlobalIncomingCallBanner() {
    if (_globalIncomingCallId == null) return const SizedBox.shrink();
    final title =
        _globalIncomingCallerName == null || _globalIncomingCallerName!.isEmpty
            ? 'Incoming call'
            : _globalIncomingCallerName!;
    return Container(
      margin: const EdgeInsets.fromLTRB(12, 8, 12, 8),
      padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 10),
      decoration: BoxDecoration(
        color: const Color(0xFF1E293B),
        borderRadius: BorderRadius.circular(12),
        border: Border.all(color: const Color(0xFF334155)),
      ),
      child: Row(
        children: [
          const Icon(Icons.call_rounded, color: Colors.white70, size: 18),
          const SizedBox(width: 8),
          Expanded(
            child: Text('$title is calling...',
                style: const TextStyle(color: Colors.white)),
          ),
          TextButton(
              onPressed: _clearGlobalIncomingCall,
              child: const Text('Dismiss')),
          FilledButton(
              onPressed: _openGlobalIncomingCall, child: const Text('Open')),
        ],
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final user = widget.apiClient.user!;
    final pages = [
      HomePage(
        apiClient: widget.apiClient,
        onNavigate: (index) => setState(() => _selectedIndex = index),
      ),
      ChatPage(apiClient: widget.apiClient),
      TasksPage(apiClient: widget.apiClient),
      MorePage(apiClient: widget.apiClient),
    ];

    return Scaffold(
      appBar: AppBar(
        title: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            const Text('Internova'),
            Text(
              '${user.fullName} • ${user.role}',
              style: Theme.of(context).textTheme.labelMedium,
            ),
          ],
        ),
        actions: [
          IconButton(
            tooltip: 'Profile and settings',
            onPressed: _openProfileSettings,
            icon: const Icon(Icons.settings_outlined),
          ),
          IconButton(
            tooltip: 'Refresh',
            onPressed: () => setState(() {}),
            icon: const Icon(Icons.refresh_rounded),
          ),
          IconButton(
            tooltip: 'Logout',
            onPressed: _logout,
            icon: const Icon(Icons.logout_rounded),
          ),
        ],
      ),
      body: SafeArea(
        child: Column(
          children: [
            _buildGlobalIncomingCallBanner(),
            Expanded(
                child: IndexedStack(index: _selectedIndex, children: pages)),
          ],
        ),
      ),
      bottomNavigationBar: NavigationBar(
        selectedIndex: _selectedIndex,
        onDestinationSelected: (index) =>
            setState(() => _selectedIndex = index),
        destinations: const [
          NavigationDestination(
            icon: Icon(Icons.space_dashboard_outlined),
            selectedIcon: Icon(Icons.space_dashboard_rounded),
            label: 'Home',
          ),
          NavigationDestination(
            icon: Icon(Icons.chat_bubble_outline_rounded),
            selectedIcon: Icon(Icons.chat_bubble_rounded),
            label: 'Chat',
          ),
          NavigationDestination(
            icon: Icon(Icons.task_alt_outlined),
            selectedIcon: Icon(Icons.task_alt_rounded),
            label: 'Tasks',
          ),
          NavigationDestination(
            icon: Icon(Icons.more_horiz_rounded),
            label: 'More',
          ),
        ],
      ),
    );
  }
}

class ProfileSettingsPage extends StatefulWidget {
  const ProfileSettingsPage({
    required this.apiClient,
    required this.themeMode,
    required this.onThemeModeChanged,
    super.key,
  });

  final ApiClient apiClient;
  final ThemeMode themeMode;
  final ValueChanged<ThemeMode> onThemeModeChanged;

  @override
  State<ProfileSettingsPage> createState() => _ProfileSettingsPageState();
}

class _ProfileSettingsPageState extends State<ProfileSettingsPage> {
  SessionUser? _user;
  bool _loading = true;
  String? _error;
  late ThemeMode _themeMode;

  @override
  void initState() {
    super.initState();
    _user = widget.apiClient.user;
    _themeMode = widget.themeMode;
    _loadProfile();
  }

  Future<void> _loadProfile() async {
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final refreshed = await widget.apiClient.refreshCurrentUser();
      if (!mounted) return;
      setState(() => _user = refreshed);
    } on ApiException catch (error) {
      if (!mounted) return;
      setState(() => _error = error.message);
    } catch (_) {
      if (!mounted) return;
      setState(() => _error = 'Could not load profile right now.');
    } finally {
      if (mounted) {
        setState(() => _loading = false);
      }
    }
  }

  String _roleLabel(String role) {
    switch (role.trim().toLowerCase()) {
      case 'trainer':
        return 'Trainer';
      case 'trainee':
        return 'Trainee';
      default:
        return role.isEmpty ? 'User' : role;
    }
  }

  String _themeLabel(ThemeMode mode) {
    return mode == ThemeMode.light ? 'Light mode' : 'Dark mode';
  }

  Widget _buildInfoTile({
    required IconData icon,
    required String label,
    required String value,
  }) {
    return Card(
      child: ListTile(
        leading: Icon(icon),
        title: Text(label),
        subtitle: Text(value),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final user = _user ?? widget.apiClient.user;
    return Scaffold(
      appBar: AppBar(
        title: const Text('Profile & Settings'),
        actions: [
          IconButton(
            tooltip: 'Refresh profile',
            onPressed: _loading ? null : _loadProfile,
            icon: const Icon(Icons.refresh_rounded),
          ),
        ],
      ),
      body: SafeArea(
        child: ListView(
          padding: const EdgeInsets.all(16),
          children: [
            Card(
              child: Padding(
                padding: const EdgeInsets.all(20),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Row(
                      children: [
                        CircleAvatar(
                          radius: 28,
                          backgroundColor:
                              Theme.of(context).colorScheme.primaryContainer,
                          child: Text(
                            (user?.fullName.isNotEmpty == true
                                    ? user!.fullName[0]
                                    : 'I')
                                .toUpperCase(),
                            style: Theme.of(context)
                                .textTheme
                                .headlineSmall
                                ?.copyWith(fontWeight: FontWeight.w800),
                          ),
                        ),
                        const SizedBox(width: 16),
                        Expanded(
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Text(
                                user?.fullName ?? 'Internova user',
                                style: Theme.of(context)
                                    .textTheme
                                    .headlineSmall
                                    ?.copyWith(fontWeight: FontWeight.w800),
                              ),
                              const SizedBox(height: 6),
                              Text(
                                _roleLabel(user?.role ?? ''),
                                style: Theme.of(context).textTheme.bodyMedium,
                              ),
                            ],
                          ),
                        ),
                      ],
                    ),
                    if (_error != null) ...[
                      const SizedBox(height: 14),
                      Text(
                        _error!,
                        style: TextStyle(
                          color: Theme.of(context).colorScheme.error,
                          fontWeight: FontWeight.w600,
                        ),
                      ),
                    ],
                    if (_loading) ...[
                      const SizedBox(height: 14),
                      const LinearProgressIndicator(),
                    ],
                  ],
                ),
              ),
            ),
            const SizedBox(height: 12),
            Text(
              'Account',
              style: Theme.of(context)
                  .textTheme
                  .titleLarge
                  ?.copyWith(fontWeight: FontWeight.w800),
            ),
            const SizedBox(height: 10),
            _buildInfoTile(
              icon: Icons.badge_outlined,
              label: 'Full name',
              value: user?.fullName ?? 'Not available',
            ),
            _buildInfoTile(
              icon: Icons.mail_outline_rounded,
              label: 'Email',
              value: user?.email ?? 'Not available',
            ),
            _buildInfoTile(
              icon: Icons.business_outlined,
              label: 'Company',
              value: user?.companyName ??
                  (user?.companyId != null
                      ? 'Company ID ${user!.companyId}'
                      : 'No company linked'),
            ),
            _buildInfoTile(
              icon: Icons.phone_outlined,
              label: 'Phone',
              value: user?.phoneNumber ?? 'No phone number',
            ),
            const SizedBox(height: 12),
            Text(
              'Appearance',
              style: Theme.of(context)
                  .textTheme
                  .titleLarge
                  ?.copyWith(fontWeight: FontWeight.w800),
            ),
            const SizedBox(height: 10),
            Card(
              child: Padding(
                padding: const EdgeInsets.all(16),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      'Theme mode',
                      style: Theme.of(context)
                          .textTheme
                          .titleMedium
                          ?.copyWith(fontWeight: FontWeight.w700),
                    ),
                    const SizedBox(height: 6),
                    Text(
                      'Current mode: ${_themeLabel(_themeMode)}',
                      style: Theme.of(context).textTheme.bodyMedium,
                    ),
                    const SizedBox(height: 14),
                    SegmentedButton<ThemeMode>(
                      segments: const [
                        ButtonSegment<ThemeMode>(
                          value: ThemeMode.light,
                          icon: Icon(Icons.light_mode_outlined),
                          label: Text('Light'),
                        ),
                        ButtonSegment<ThemeMode>(
                          value: ThemeMode.dark,
                          icon: Icon(Icons.dark_mode_outlined),
                          label: Text('Dark'),
                        ),
                      ],
                      selected: <ThemeMode>{_themeMode},
                      onSelectionChanged: (selection) {
                        final mode = selection.first;
                        setState(() => _themeMode = mode);
                        widget.onThemeModeChanged(mode);
                      },
                    ),
                  ],
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }
}

class HomePage extends StatelessWidget {
  const HomePage({
    required this.apiClient,
    required this.onNavigate,
    super.key,
  });

  final ApiClient apiClient;
  final ValueChanged<int> onNavigate;

  @override
  Widget build(BuildContext context) {
    return ApiFutureView(
      future: apiClient.get('/training/workspace'),
      builder: (context, data) {
        final isTrainer = apiClient.user?.isTrainer ?? false;
        final tasks = listOfMaps(data['tasks']);
        final trainees = listOfMaps(data['trainees']);
        final meetings = listOfMaps(data['meetings']);
        final announcements = listOfMaps(data['announcements']);
        final hours = mapOf(data['hoursSummary']);

        return AppScrollView(
          children: [
            SummaryCard(
              title: isTrainer ? 'Trainer Summary' : 'Today\'s Summary',
              lines: [
                if (isTrainer) '${trainees.length} trainees under supervision',
                if (!isTrainer) '${tasks.length} active tasks',
                if (!isTrainer)
                  'Training hours: ${hours['totalHours'] ?? '0h'}',
                '${meetings.length} upcoming meetings',
                '${announcements.length} announcements',
              ],
            ),
            const SizedBox(height: 16),
            const SectionTitle('Quick Actions'),
            const SizedBox(height: 8),
            QuickActions(
              isTrainer: isTrainer,
              onNavigate: onNavigate,
            ),
            const SizedBox(height: 16),
            if (isTrainer)
              TrainerTraineesPanel(
                apiClient: apiClient,
                trainees: trainees,
              )
            else
              TraineeActivityPanel(tasks: tasks, meetings: meetings),
            const SizedBox(height: 16),
            const SectionTitle('Announcements'),
            const SizedBox(height: 8),
            if (announcements.isEmpty)
              const EmptyState(
                icon: Icons.campaign_outlined,
                title: 'No announcements yet',
                subtitle: 'Training updates will appear here.',
              )
            else
              ...announcements.take(4).map(
                    (item) => InfoTile(
                      icon: Icons.campaign_rounded,
                      title: textOf(item, ['title', 'subject'], 'Announcement'),
                      subtitle: textOf(item, ['body', 'content'], ''),
                    ),
                  ),
          ],
        );
      },
    );
  }
}

class TrainerTraineesPanel extends StatefulWidget {
  const TrainerTraineesPanel({
    required this.apiClient,
    required this.trainees,
    super.key,
  });

  final ApiClient apiClient;
  final List<Map<String, dynamic>> trainees;

  @override
  State<TrainerTraineesPanel> createState() => _TrainerTraineesPanelState();
}

class _TrainerTraineesPanelState extends State<TrainerTraineesPanel> {
  late List<Map<String, dynamic>> _trainees;
  io.Socket? _socket;

  @override
  void initState() {
    super.initState();
    _trainees =
        widget.trainees.map((item) => Map<String, dynamic>.from(item)).toList();
    _connectPresenceSocket();
  }

  @override
  void didUpdateWidget(covariant TrainerTraineesPanel oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.trainees != widget.trainees) {
      _trainees = widget.trainees
          .map((item) => Map<String, dynamic>.from(item))
          .toList();
    }
  }

  @override
  void dispose() {
    _socket?.dispose();
    super.dispose();
  }

  void _connectPresenceSocket() {
    final token = widget.apiClient.session?.token;
    if (token == null || token.isEmpty) return;

    _socket = io.io(
      ApiClient.defaultServerUrl,
      io.OptionBuilder()
          .setTransports(['websocket', 'polling'])
          .disableAutoConnect()
          .setAuth({'token': token})
          .build(),
    );

    _socket!
      ..on('desktop_presence:update', _handlePresenceUpdate)
      ..connect();
  }

  void _handlePresenceUpdate(dynamic payload) {
    final data = mapOf(payload);
    final user = mapOf(data['user']);
    final userId = int.tryParse('${data['userId'] ?? user['id']}');
    if (userId == null) return;

    setState(() {
      _trainees = _trainees.map((trainee) {
        final traineeId =
            int.tryParse('${trainee['trainee_id'] ?? trainee['id']}');
        if (traineeId != userId) return trainee;
        return {
          ...trainee,
          'trainee_is_desktop_online': user['is_desktop_online'],
          'is_desktop_online': user['is_desktop_online'],
          'desktop_last_seen_at': user['desktop_last_seen_at'],
          'trainee_desktop_last_seen_at': user['desktop_last_seen_at'],
        };
      }).toList();
    });
  }

  @override
  Widget build(BuildContext context) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        const SectionTitle('Trainees'),
        const SizedBox(height: 8),
        if (_trainees.isEmpty)
          const EmptyState(
            icon: Icons.groups_outlined,
            title: 'No linked trainees',
            subtitle:
                'When trainees are linked to your account, they will appear here.',
          )
        else
          ..._trainees.map((trainee) {
            final traineeId =
                int.tryParse('${trainee['trainee_id'] ?? trainee['id']}');
            final online = truthy(
              trainee['trainee_is_desktop_online'] ??
                  trainee['is_desktop_online'],
            );
            return Card(
              child: ListTile(
                leading: PresenceAvatar(
                  name: textOf(trainee, ['full_name', 'trainee_name'], 'T'),
                  online: online,
                ),
                title: Text(
                    textOf(trainee, ['full_name', 'trainee_name'], 'Trainee')),
                subtitle: Text(
                  online ? 'Online now' : 'Offline',
                ),
                trailing: const Icon(Icons.chevron_left_rounded),
                onTap: traineeId == null
                    ? null
                    : () {
                        Navigator.of(context).push(
                          MaterialPageRoute(
                            builder: (_) => Directionality(
                              textDirection: TextDirection.ltr,
                              child: TraineeDetailsPage(
                                apiClient: widget.apiClient,
                                traineeId: traineeId,
                              ),
                            ),
                          ),
                        );
                      },
              ),
            );
          }),
      ],
    );
  }
}

class TraineeDetailsPage extends StatefulWidget {
  const TraineeDetailsPage({
    required this.apiClient,
    required this.traineeId,
    super.key,
  });

  final ApiClient apiClient;
  final int traineeId;

  @override
  State<TraineeDetailsPage> createState() => _TraineeDetailsPageState();
}

class _TraineeDetailsPageState extends State<TraineeDetailsPage> {
  final TextEditingController _hoursController = TextEditingController();
  int _reloadTick = 0;
  bool _savingAttendance = false;

  @override
  void dispose() {
    _hoursController.dispose();
    super.dispose();
  }

  String _todayDate() {
    final now = DateTime.now();
    final month = now.month.toString().padLeft(2, '0');
    final day = now.day.toString().padLeft(2, '0');
    return '${now.year}-$month-$day';
  }

  String _hoursInputFromMinutes(dynamic workedMinutes) {
    final minutes = int.tryParse('$workedMinutes') ?? 0;
    if (minutes <= 0) return '';
    final hours = minutes / 60;
    if (hours == hours.roundToDouble()) {
      return hours.toStringAsFixed(0);
    }
    return hours.toStringAsFixed(1);
  }

  String _formatHours(dynamic workedMinutes) {
    final minutes = int.tryParse('$workedMinutes') ?? 0;
    if (minutes <= 0) return '0 h';
    final hours = minutes / 60;
    if (hours == hours.roundToDouble()) {
      return '${hours.toStringAsFixed(0)} h';
    }
    return '${hours.toStringAsFixed(1)} h';
  }

  Future<void> _saveTodayAttendance() async {
    final raw = _hoursController.text.trim();
    final value = double.tryParse(raw);
    if (value == null || value < 0) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Enter valid hours first.')),
      );
      return;
    }

    setState(() => _savingAttendance = true);
    try {
      await widget.apiClient.post(
        '/training/attendance',
        body: {
          'traineeId': widget.traineeId,
          'attendanceDate': _todayDate(),
          'attended': true,
          'workedHours': raw,
        },
      );
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Today attendance saved.')),
      );
      setState(() => _reloadTick++);
    } on ApiException catch (error) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text(error.message)),
      );
    } catch (error) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text('Could not save attendance: $error')),
      );
    } finally {
      if (mounted) setState(() => _savingAttendance = false);
    }
  }

  Future<void> _deleteTodayAttendance() async {
    setState(() => _savingAttendance = true);
    try {
      await widget.apiClient.delete(
        '/training/attendance',
        body: {
          'traineeId': widget.traineeId,
          'attendanceDate': _todayDate(),
        },
      );
      _hoursController.clear();
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Today attendance deleted.')),
      );
      setState(() => _reloadTick++);
    } on ApiException catch (error) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text(error.message)),
      );
    } catch (error) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text('Could not delete attendance: $error')),
      );
    } finally {
      if (mounted) setState(() => _savingAttendance = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('Trainee Profile')),
      body: ApiFutureView(
        key: ValueKey(_reloadTick),
        future: widget.apiClient.get('/training/trainees/${widget.traineeId}'),
        builder: (context, data) {
          final trainee = mapOf(data['trainee']);
          final tasks = listOfMaps(data['tasks']);
          final meetings = listOfMaps(data['meetings']);
          final hoursSummary = mapOf(data['hoursSummary']);
          final todayAttendance = mapOf(data['todayAttendance']);
          final todayMarked = todayAttendance.isNotEmpty;
          final todayHours = _formatHours(todayAttendance['worked_minutes']);

          final desiredHours = todayMarked
              ? _hoursInputFromMinutes(todayAttendance['worked_minutes'])
              : '';
          if (!_hoursController.text.trim().isNotEmpty ||
              _hoursController.text.trim() != desiredHours) {
            WidgetsBinding.instance.addPostFrameCallback((_) {
              if (!mounted) return;
              if (_hoursController.text.trim() == desiredHours) return;
              _hoursController.value = TextEditingValue(
                text: desiredHours,
                selection: TextSelection.collapsed(offset: desiredHours.length),
              );
            });
          }

          return AppScrollView(
            children: [
              SummaryCard(
                title: textOf(trainee, ['full_name'], 'Trainee'),
                lines: [
                  'Tasks: ${tasks.length}',
                  'Meetings: ${meetings.length}',
                  'Attendance: ${hoursSummary['totalHours'] ?? '0h'}',
                ],
              ),
              const SizedBox(height: 16),
              Card(
                child: Padding(
                  padding: const EdgeInsets.all(16),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        'Today Attendance',
                        style: Theme.of(context)
                            .textTheme
                            .titleMedium
                            ?.copyWith(fontWeight: FontWeight.w800),
                      ),
                      const SizedBox(height: 8),
                      Text(
                        todayMarked
                            ? 'Marked today. You can update the hours or delete this day only.'
                            : 'Add today hours, then press Present Today.',
                        style: TextStyle(
                          color: todayMarked
                              ? const Color(0xFF86EFAC)
                              : const Color(0xFF94A3B8),
                        ),
                      ),
                      const SizedBox(height: 12),
                      Container(
                        width: double.infinity,
                        padding: const EdgeInsets.all(14),
                        decoration: BoxDecoration(
                          color: const Color(0xFF0F172A),
                          borderRadius: BorderRadius.circular(14),
                          border: Border.all(
                            color: todayMarked
                                ? const Color(0xFF22C55E)
                                : const Color(0xFF334155),
                          ),
                        ),
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text(
                              todayMarked ? 'Marked today' : 'Not marked yet',
                              style: Theme.of(context)
                                  .textTheme
                                  .titleMedium
                                  ?.copyWith(
                                    fontWeight: FontWeight.w800,
                                    color: todayMarked
                                        ? const Color(0xFF86EFAC)
                                        : null,
                                  ),
                            ),
                            const SizedBox(height: 6),
                            Text('Today hours: $todayHours'),
                            const SizedBox(height: 12),
                            TextField(
                              controller: _hoursController,
                              keyboardType:
                                  const TextInputType.numberWithOptions(
                                decimal: true,
                              ),
                              decoration: const InputDecoration(
                                labelText: 'Hours today',
                              ),
                            ),
                            const SizedBox(height: 12),
                            Wrap(
                              spacing: 10,
                              runSpacing: 10,
                              children: [
                                FilledButton.icon(
                                  onPressed: _savingAttendance
                                      ? null
                                      : _saveTodayAttendance,
                                  icon: Icon(todayMarked
                                      ? Icons.update_rounded
                                      : Icons.check_circle_rounded),
                                  label: Text(todayMarked
                                      ? 'Update Today'
                                      : 'Present Today'),
                                ),
                                if (todayMarked)
                                  OutlinedButton.icon(
                                    onPressed: _savingAttendance
                                        ? null
                                        : _deleteTodayAttendance,
                                    icon: const Icon(Icons.delete_outline),
                                    label: const Text('Delete Mark'),
                                  ),
                              ],
                            ),
                          ],
                        ),
                      ),
                    ],
                  ),
                ),
              ),
              const SizedBox(height: 16),
              const SectionTitle('Trainee Tasks'),
              const SizedBox(height: 8),
              ...tasks.map(
                  (task) => TaskCard(apiClient: widget.apiClient, task: task)),
            ],
          );
        },
      ),
    );
  }
}

class TraineeActivityPanel extends StatelessWidget {
  const TraineeActivityPanel({
    required this.tasks,
    required this.meetings,
    super.key,
  });

  final List<Map<String, dynamic>> tasks;
  final List<Map<String, dynamic>> meetings;

  DateTime? _meetingDateTime(Map<String, dynamic> item) {
    final raw =
        textOf(item, ['scheduled_at', 'meeting_time', 'start_at', 'date'], '')
            .trim();
    if (raw.isEmpty) return null;
    return DateTime.tryParse(raw.replaceFirst(' ', 'T'));
  }

  String _meetingStatusLabel(Map<String, dynamic> item) {
    final explicit =
        textOf(item, ['status', 'recording_status'], '').trim().toLowerCase();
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

  String _formatMeetingDateTime(
      BuildContext context, Map<String, dynamic> item) {
    final scheduledAt = _meetingDateTime(item);
    if (scheduledAt == null) return 'Time not set';
    final local = scheduledAt.toLocal();
    final localizations = MaterialLocalizations.of(context);
    final date = localizations.formatMediumDate(local);
    final time = localizations.formatTimeOfDay(
      TimeOfDay.fromDateTime(local),
      alwaysUse24HourFormat: true,
    );
    return '$date • $time';
  }

  @override
  Widget build(BuildContext context) {
    final upcomingMeetings = meetings
        .where((meeting) {
          final status = _meetingStatusLabel(meeting);
          return status == 'Pending' || status == 'In Progress';
        })
        .take(3)
        .toList();
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        const SectionTitle('Activity & Attendance'),
        const SizedBox(height: 8),
        GridView.count(
          crossAxisCount: MediaQuery.sizeOf(context).width > 560 ? 4 : 2,
          crossAxisSpacing: 8,
          mainAxisSpacing: 8,
          childAspectRatio: 1.6,
          shrinkWrap: true,
          physics: const NeverScrollableScrollPhysics(),
          children: [
            StatCard(
              icon: Icons.task_rounded,
              label: 'Tasks',
              value: '${tasks.length}',
            ),
            StatCard(
              icon: Icons.schedule_rounded,
              label: 'Meetings',
              value: '${meetings.length}',
            ),
            const StatCard(
              icon: Icons.bolt_rounded,
              label: 'Focus',
              value: '45m',
            ),
            const StatCard(
              icon: Icons.insights_rounded,
              label: 'Performance',
              value: 'Live',
            ),
          ],
        ),
        const SizedBox(height: 14),
        const SectionTitle('Upcoming Meetings'),
        const SizedBox(height: 8),
        if (upcomingMeetings.isEmpty)
          const EmptyState(
            icon: Icons.event_busy_outlined,
            title: 'No upcoming meetings',
            subtitle: 'Your trainer meetings will appear here.',
          )
        else
          ...upcomingMeetings.map(
            (meeting) => InfoTile(
              icon: Icons.video_call_rounded,
              title: textOf(
                meeting,
                ['title', 'subject'],
                _formatMeetingDateTime(context, meeting),
              ),
              subtitle:
                  '${_formatMeetingDateTime(context, meeting)}\n${_meetingStatusLabel(meeting)}',
            ),
          ),
      ],
    );
  }
}

class ChatPage extends StatefulWidget {
  const ChatPage({required this.apiClient, super.key});

  final ApiClient apiClient;

  @override
  State<ChatPage> createState() => _ChatPageState();
}

class _ChatPageState extends State<ChatPage> {
  io.Socket? _socket;
  int _reloadTick = 0;

  @override
  void initState() {
    super.initState();
    _connectPresenceSocket();
  }

  @override
  void dispose() {
    _socket?.dispose();
    super.dispose();
  }

  void _connectPresenceSocket() {
    final token = widget.apiClient.session?.token;
    if (token == null || token.isEmpty) return;

    _socket = io.io(
      ApiClient.defaultServerUrl,
      io.OptionBuilder()
          .setTransports(['websocket', 'polling'])
          .disableAutoConnect()
          .setAuth({'token': token})
          .build(),
    );

    _socket!
      ..on('user:presence', (_) {
        if (!mounted) return;
        setState(() => _reloadTick++);
      })
      ..on('desktop_presence:update', (_) {
        if (!mounted) return;
        setState(() => _reloadTick++);
      })
      ..on('conversation:updated', (_) {
        if (!mounted) return;
        setState(() => _reloadTick++);
      })
      ..connect();
  }

  @override
  Widget build(BuildContext context) {
    return ApiFutureView(
      key: ValueKey(_reloadTick),
      future: widget.apiClient.get('/messages/bootstrap'),
      builder: (context, data) {
        final apiClient = widget.apiClient;
        final isTrainer = apiClient.user?.isTrainer ?? false;
        final conversations = listOfMaps(data['conversations']);
        final contacts = listOfMaps(data['contacts']);
        final directConversationId =
            isTrainer ? null : _pickTraineeDirectConversationId(conversations);

        if (!isTrainer && directConversationId != null) {
          return ConversationPage(
            apiClient: apiClient,
            conversationId: directConversationId,
          );
        }

        return Column(
          children: [
            Padding(
              padding: const EdgeInsets.fromLTRB(16, 12, 16, 8),
              child: SearchBar(
                leading: const Icon(Icons.search_rounded),
                hintText: 'Search messages and files',
                trailing: [
                  IconButton(
                    tooltip: 'New chat',
                    onPressed: contacts.isEmpty
                        ? null
                        : () => _showContacts(context, contacts),
                    icon: const Icon(Icons.add_comment_outlined),
                  ),
                ],
              ),
            ),
            Expanded(
              child: conversations.isEmpty
                  ? const EmptyState(
                      icon: Icons.chat_bubble_outline_rounded,
                      title: 'No conversations',
                      subtitle:
                          'Start a conversation with your linked trainer or trainee.',
                    )
                  : ListView.builder(
                      padding: const EdgeInsets.fromLTRB(16, 0, 16, 96),
                      itemCount: conversations.length,
                      itemBuilder: (context, index) {
                        final conversation = conversations[index];
                        return Card(
                          child: ListTile(
                            leading: CircleAvatar(
                              backgroundColor: truthy(conversation['is_online'])
                                  ? const Color(0xFF14532D)
                                  : null,
                              child: Icon(
                                truthy(conversation['is_online'])
                                    ? Icons.circle_rounded
                                    : Icons.person_rounded,
                                size:
                                    truthy(conversation['is_online']) ? 14 : 22,
                                color: truthy(conversation['is_online'])
                                    ? const Color(0xFF86EFAC)
                                    : null,
                              ),
                            ),
                            title: Text(cleanDisplayName(textOf(
                                conversation,
                                [
                                  'title',
                                  'other_user_name',
                                  'conversation_title'
                                ],
                                'Conversation'))),
                            subtitle: Text(
                              _conversationSubtitle(conversation),
                              maxLines: 1,
                              overflow: TextOverflow.ellipsis,
                            ),
                            trailing: Badge.count(
                              count: int.tryParse(
                                    '${conversation['unread_count'] ?? 0}',
                                  ) ??
                                  0,
                              isLabelVisible:
                                  '${conversation['unread_count'] ?? 0}' != '0',
                            ),
                            onTap: () {
                              final id = int.tryParse('${conversation['id']}');
                              if (id == null) return;
                              Navigator.of(context).push(
                                MaterialPageRoute(
                                  builder: (_) => Directionality(
                                    textDirection: TextDirection.ltr,
                                    child: ConversationPage(
                                      apiClient: apiClient,
                                      conversationId: id,
                                    ),
                                  ),
                                ),
                              );
                            },
                          ),
                        );
                      },
                    ),
            ),
          ],
        );
      },
    );
  }

  int? _pickTraineeDirectConversationId(
    List<Map<String, dynamic>> conversations,
  ) {
    if (conversations.isEmpty) return null;
    for (final conversation in conversations) {
      final role = textOf(
        conversation,
        ['other_user_role', 'peer_role', 'otherRole', 'role'],
        '',
      ).toLowerCase();
      if (role.contains('trainer')) {
        return int.tryParse('${conversation['id']}');
      }
    }
    if (conversations.length == 1) {
      return int.tryParse('${conversations.first['id']}');
    }
    return int.tryParse('${conversations.first['id']}');
  }

  String _conversationSubtitle(Map<String, dynamic> conversation) {
    final lastMessage = textOf(
      conversation,
      ['last_message_text', 'last_message', 'type'],
      '',
    );
    if (!(widget.apiClient.user?.isTrainer ?? false)) {
      return lastMessage.isEmpty ? 'Open chat' : lastMessage;
    }
    final online = truthy(conversation['is_online']);
    final presence =
        online ? 'Online now' : _lastSeenLabel(conversation['last_seen_at']);
    if (lastMessage.isEmpty) {
      return presence;
    }
    return '$presence • $lastMessage';
  }

  void _showContacts(
      BuildContext context, List<Map<String, dynamic>> contacts) {
    showModalBottomSheet<void>(
      context: context,
      showDragHandle: true,
      builder: (context) {
        return Directionality(
          textDirection: TextDirection.ltr,
          child: ListView(
            padding: const EdgeInsets.all(16),
            children: [
              const SectionTitle('Contacts'),
              const SizedBox(height: 8),
              ...contacts.map(
                (contact) => ListTile(
                  leading: CircleAvatar(
                    backgroundColor: truthy(contact['is_online'])
                        ? const Color(0xFF14532D)
                        : null,
                    child: Icon(
                      truthy(contact['is_online'])
                          ? Icons.circle_rounded
                          : Icons.person,
                      size: truthy(contact['is_online']) ? 14 : 22,
                      color: truthy(contact['is_online'])
                          ? const Color(0xFF86EFAC)
                          : null,
                    ),
                  ),
                  title: Text(cleanDisplayName(
                      textOf(contact, ['full_name', 'name'], 'User'))),
                  subtitle: Text(
                    (widget.apiClient.user?.isTrainer ?? false)
                        ? (truthy(contact['is_online'])
                            ? 'Online now'
                            : _lastSeenLabel(contact['last_seen_at']))
                        : textOf(contact, ['role', 'email'], ''),
                  ),
                  onTap: () async {
                    final otherUserId = int.tryParse('${contact['id']}');
                    if (otherUserId == null) return;
                    final response = await widget.apiClient.post(
                      '/messages/conversations/direct',
                      body: {'otherUserId': otherUserId},
                    );
                    final conversation = mapOf(response['conversation']);
                    final conversationId =
                        int.tryParse('${conversation['id']}');
                    if (conversationId == null || !context.mounted) return;
                    Navigator.of(context).pop();
                    Navigator.of(context).push(
                      MaterialPageRoute(
                        builder: (_) => Directionality(
                          textDirection: TextDirection.ltr,
                          child: ConversationPage(
                            apiClient: widget.apiClient,
                            conversationId: conversationId,
                          ),
                        ),
                      ),
                    );
                  },
                ),
              ),
            ],
          ),
        );
      },
    );
  }
}

class ConversationPage extends StatefulWidget {
  const ConversationPage({
    required this.apiClient,
    required this.conversationId,
    this.autoStartCall = false,
    this.autoStartMeeting = false,
    this.autoStartMeetingId,
    super.key,
  });

  final ApiClient apiClient;
  final int conversationId;
  final bool autoStartCall;
  final bool autoStartMeeting;
  final int? autoStartMeetingId;

  @override
  State<ConversationPage> createState() => _ConversationPageState();
}

class _ConversationPageState extends State<ConversationPage> {
  final _controller = TextEditingController();
  final _audioRecorder = AudioRecorder();
  final _tonePlayer = web_audio.WebTonePlayer();
  final List<PendingAttachment> _attachments = [];
  final Map<int, String?> _messageReactionsOverride = {};
  final Set<String> _locallyAcceptedCallIds = <String>{};
  io.Socket? _chatSocket;
  late Future<Map<String, dynamic>> _future;
  bool _sending = false;
  bool _recording = false;
  String? _incomingCallId;
  int? _incomingCallConversationId;
  String? _outgoingCallId;
  String? _activeCallId;
  int? _activeCallConversationId;
  int? _activeMeetingId;
  RTCPeerConnection? _peerConnection;
  MediaStream? _localStream;
  MediaStream? _remoteStream;
  final RTCVideoRenderer _remoteVideoRenderer = RTCVideoRenderer();
  bool _hasRemoteVideo = false;
  bool _isMicMuted = false;
  bool _isMeetingSession = false;
  bool _hasRemoteDescription = false;
  final List<RTCIceCandidate> _pendingIceCandidates = <RTCIceCandidate>[];
  DateTime? _activeCallStartedAt;
  Duration _activeCallDuration = Duration.zero;
  Timer? _activeCallTicker;
  final String _deviceId =
      'android-${DateTime.now().microsecondsSinceEpoch}-${Random().nextInt(0x7fffffff)}';
  AudioPlayer? _nativeTonePlayer;
  String? _nativeToneAsset;
  Map<String, dynamic>? _conversationMeta;

  @override
  void initState() {
    super.initState();
    unawaited(_remoteVideoRenderer.initialize());
    if (!kIsWeb) {
      _nativeTonePlayer = AudioPlayer();
      _nativeTonePlayer!.setLoopMode(LoopMode.one);
    }
    _future = _loadMessages();
    _connectChatSocket();
    if (widget.autoStartCall) {
      WidgetsBinding.instance.addPostFrameCallback((_) {
        Future<void>.delayed(const Duration(milliseconds: 900), () {
          if (!mounted) return;
          _startRing(asMeeting: widget.autoStartMeeting);
        });
      });
    }
  }

  @override
  void dispose() {
    _stopAllTones();
    unawaited(_disposeWebRtc());
    _stopCallDurationTicker();
    _tonePlayer.dispose();
    _nativeTonePlayer?.dispose();
    _chatSocket?.emit('conversation:leave', widget.conversationId);
    _chatSocket?.dispose();
    _controller.dispose();
    _audioRecorder.dispose();
    _remoteVideoRenderer.dispose();
    super.dispose();
  }

  Future<Map<String, dynamic>> _loadMessages() {
    return widget.apiClient
        .get(
      '/messages/conversations/${widget.conversationId}/messages',
    )
        .then((data) {
      final conversation = mapOf(data['conversation']);
      if (mounted) {
        setState(() => _conversationMeta = conversation);
      } else {
        _conversationMeta = conversation;
      }
      return data;
    });
  }

  void _refreshMessages() {
    if (!mounted) return;
    setState(() {
      _messageReactionsOverride.clear();
      _future = _loadMessages();
    });
  }

  void _connectChatSocket() {
    final token = widget.apiClient.session?.token;
    if (token == null || token.isEmpty) return;

    _chatSocket = io.io(
      ApiClient.defaultServerUrl,
      io.OptionBuilder()
          .setTransports(['websocket', 'polling'])
          .disableAutoConnect()
          .setAuth({'token': token, 'deviceId': _deviceId})
          .build(),
    );

    _chatSocket!
      ..onConnect((_) {
        _chatSocket?.emit('conversation:join', widget.conversationId);
      })
      ..onConnectError((error) {
        if (!mounted) return;
        appScaffoldMessengerKey.currentState?.showSnackBar(
          SnackBar(content: Text('Socket connect error: $error')),
        );
      })
      ..onError((error) {
        if (!mounted) return;
        appScaffoldMessengerKey.currentState?.showSnackBar(
          SnackBar(content: Text('Socket error: $error')),
        );
      })
      ..on('conversation:updated', (_) => _refreshMessages())
      ..on('user:presence', (payload) {
        final body = payload is Map
            ? Map<String, dynamic>.from(payload)
            : <String, dynamic>{};
        final otherUserId =
            int.tryParse('${_conversationMeta?['other_user_id'] ?? ''}');
        final changedUserId = int.tryParse('${body['userId'] ?? ''}');
        if (otherUserId != null && changedUserId == otherUserId) {
          _refreshMessages();
        }
      })
      ..on('desktop_presence:update', (_) => _refreshMessages())
      ..on('message:new', (_) => _refreshMessages())
      ..on('message:deleted', (_) => _refreshMessages())
      ..on('message:reaction', (_) => _refreshMessages())
      ..on('call:incoming', _onIncomingCallEvent)
      ..on('call:outgoing', _onOutgoingCallEvent)
      ..on('call:accepted', _onAcceptedCallEvent)
      ..on('call:ended', _onEndedCallEvent)
      ..on('call:screen-share-ended', _onScreenShareEndedEvent)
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
    final conversationId = int.tryParse('${body['conversationId'] ?? ''}');
    final isMeeting = body['isMeeting'] == true;
    final meetingId = int.tryParse('${body['meetingId'] ?? ''}');
    if (!mounted || callId.isEmpty || conversationId == null) return;
    final fromUserId = int.tryParse('${body['fromUserId'] ?? ''}');
    if (fromUserId != null && fromUserId == widget.apiClient.user?.id) {
      return;
    }
    setState(() {
      _incomingCallId = callId;
      _incomingCallConversationId = conversationId;
      _isMeetingSession = isMeeting;
      if (meetingId != null) {
        _activeMeetingId = meetingId;
      }
    });
    _playIncomingTone();
    _openCallOverlay();
  }

  void _onOutgoingCallEvent(dynamic payload) {
    final body = payload is Map
        ? Map<String, dynamic>.from(payload)
        : <String, dynamic>{};
    final callId = '${body['callId'] ?? ''}'.trim();
    final isMeeting = body['isMeeting'] == true;
    final meetingId = int.tryParse('${body['meetingId'] ?? ''}');
    if (!mounted || callId.isEmpty) return;
    setState(() {
      _outgoingCallId = callId;
      _isMeetingSession = isMeeting;
      if (meetingId != null) {
        _activeMeetingId = meetingId;
      }
    });
    _playOutgoingTone();
    _openCallOverlay();
  }

  void _onAcceptedCallEvent(dynamic payload) {
    final body = payload is Map
        ? Map<String, dynamic>.from(payload)
        : <String, dynamic>{};
    final callId = '${body['callId'] ?? ''}'.trim();
    final answeredByUserId = int.tryParse('${body['answeredByUserId'] ?? ''}');
    final answeredByDeviceId = '${body['answeredByDeviceId'] ?? ''}';
    final conversationId = int.tryParse('${body['conversationId'] ?? ''}');
    final isMeeting = body['isMeeting'] == true;
    final meetingId = int.tryParse('${body['meetingId'] ?? ''}');
    if (!mounted || callId.isEmpty) return;
    final outgoingWasPending = _outgoingCallId != null;
    setState(() {
      // If this device initiated a call and got an accepted event, enter active call
      // even when callId/device metadata isn't perfectly consistent.
      final hasOutgoingPending = _outgoingCallId != null;
      if (hasOutgoingPending &&
          (conversationId == null || conversationId == widget.conversationId)) {
        _activeCallId = callId;
        _activeCallConversationId = conversationId ?? widget.conversationId;
        _outgoingCallId = null;
        _incomingCallId = null;
        _incomingCallConversationId = null;
        _isMeetingSession = isMeeting;
        if (meetingId != null) {
          _activeMeetingId = meetingId;
        }
        _startCallDurationNow();
      }

      final sameConversation =
          conversationId != null && conversationId == widget.conversationId;
      final callMatchesKnownId = _incomingCallId == callId ||
          _outgoingCallId == callId ||
          _activeCallId == callId;
      final acceptedHereFromLocalAction =
          _locallyAcceptedCallIds.remove(callId);
      final acceptedHereByDeviceId =
          answeredByUserId == widget.apiClient.user?.id &&
              answeredByDeviceId == _deviceId;
      final acceptedHereFromIncomingSameUser = _incomingCallId != null &&
          answeredByUserId == widget.apiClient.user?.id &&
          sameConversation;
      final acceptedHere = acceptedHereFromLocalAction ||
          acceptedHereByDeviceId ||
          acceptedHereFromIncomingSameUser;
      final acceptedOnOtherDeviceSameUser =
          answeredByUserId == widget.apiClient.user?.id &&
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
        _startCallDurationNow();
      }

      // If server emits a different callId but same conversation, treat it as this call.
      if (!acceptedOnOtherDeviceSameUser &&
          !acceptedHere &&
          (conversationId != null || hasOutgoingPending) &&
          (callMatchesKnownId || sameConversation || hasOutgoingPending)) {
        _activeCallId = callId;
        _activeCallConversationId = conversationId ?? widget.conversationId;
        _isMeetingSession = isMeeting;
        if (meetingId != null) {
          _activeMeetingId = meetingId;
        }
        _startCallDurationNow();
      }
      if (_incomingCallId == callId ||
          (sameConversation && _incomingCallId != null)) {
        _incomingCallId = null;
        _incomingCallConversationId = null;
      }
      if (_outgoingCallId == callId ||
          (sameConversation && _outgoingCallId != null)) {
        _outgoingCallId = null;
      }
      if (acceptedOnOtherDeviceSameUser && _activeCallId == callId) {
        _activeCallId = null;
        _activeCallConversationId = null;
        _resetCallDuration();
      }
    });
    _stopAllTones();
    _playAnswerConfirmedTone();
    if (answeredByUserId != widget.apiClient.user?.id ||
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
      debugPrint('WebRTC android: emit offer callId=' + callId);
      _chatSocket?.emit('call:offer', {
        'conversationId': conversationId,
        'callId': callId,
        'type': offer.type,
        'sdp': offer.sdp,
      });
    } catch (e) {
      debugPrint('WebRTC android error: ' + e.toString());
    }
  }

  Future<RTCPeerConnection?> _ensurePeerConnection(
      String callId, int conversationId) async {
    if (_peerConnection != null) return _peerConnection;
    _hasRemoteDescription = false;
    _pendingIceCandidates.clear();
    debugPrint('WebRTC android: createPeerConnection start callId=' +
        callId +
        ' conv=' +
        conversationId.toString());
    final pc = await createPeerConnection({
      'iceServers': [
        {'urls': 'stun:stun.l.google.com:19302'}
      ]
    });

    debugPrint('WebRTC android: getUserMedia start');
    final local = await navigator.mediaDevices.getUserMedia({
      'audio': true,
      'video': false,
    });
    _localStream = local;
    debugPrint('WebRTC android: getUserMedia ok tracks=' +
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
        final stream = event.streams.first;
        _remoteStream = stream;
        _remoteVideoRenderer.srcObject = stream;
        for (final track in stream.getVideoTracks()) {
          track.onEnded = () {
            _refreshRemoteVideoState();
          };
        }
        _refreshRemoteVideoState();
      }
    };
    pc.onRemoveTrack = (stream, track) {
      _remoteStream = stream;
      _refreshRemoteVideoState();
    };

    _peerConnection = pc;
    return pc;
  }

  Future<void> _onCallOfferEvent(dynamic payload) async {
    final body = payload is Map
        ? Map<String, dynamic>.from(payload)
        : <String, dynamic>{};
    final callId = '${body['callId'] ?? ''}'.trim();
    final conversationId = int.tryParse('${body['conversationId'] ?? ''}');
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
      debugPrint('WebRTC android error: ' + e.toString());
    }
    final answer = await pc.createAnswer({'offerToReceiveAudio': 1});
    await pc.setLocalDescription(answer);
    debugPrint('WebRTC android: emit answer callId=' + callId);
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
    final answerConversationId =
        int.tryParse('${body['conversationId'] ?? ''}');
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
      debugPrint('WebRTC android error: ' + e.toString());
    }
  }

  Future<void> _onCallIceCandidateEvent(dynamic payload) async {
    final body = payload is Map
        ? Map<String, dynamic>.from(payload)
        : <String, dynamic>{};
    final callId = '${body['callId'] ?? ''}'.trim();
    final candidate = '${body['candidate'] ?? ''}';
    if (!mounted || callId.isEmpty || candidate.isEmpty) return;
    final iceConversationId = int.tryParse('${body['conversationId'] ?? ''}');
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
    final sdpMLineIndex = int.tryParse('${body['sdpMLineIndex'] ?? ''}');
    final ice = RTCIceCandidate(candidate, sdpMid, sdpMLineIndex);
    if (!_hasRemoteDescription) {
      _pendingIceCandidates.add(ice);
      return;
    }
    try {
      await pc.addCandidate(ice);
    } catch (e) {
      debugPrint('WebRTC android error: ' + e.toString());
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
      }
      if (_outgoingCallId == callId) {
        _outgoingCallId = null;
      }
      if (_activeCallId == callId) {
        _activeCallId = null;
        _activeCallConversationId = null;
        _resetCallDuration();
      }
      if (_incomingCallId == null &&
          _outgoingCallId == null &&
          _activeCallId == null) {
        _isMeetingSession = false;
        _activeMeetingId = null;
      }
    });
    _stopAllTones();
    unawaited(_disposeWebRtc());
    _closeCallOverlayIfIdle();
  }

  void _onScreenShareEndedEvent(dynamic payload) {
    final body = payload is Map
        ? Map<String, dynamic>.from(payload)
        : <String, dynamic>{};
    final callId = '${body['callId'] ?? ''}'.trim();
    final conversationId = int.tryParse('${body['conversationId'] ?? ''}');
    if (!mounted || callId.isEmpty) return;
    final matchesActiveConversation =
        conversationId != null && _activeCallConversationId == conversationId;
    final matchesKnownCall = _activeCallId == callId ||
        _outgoingCallId == callId ||
        _incomingCallId == callId;
    if (!matchesActiveConversation && !matchesKnownCall) return;
    _remoteVideoRenderer.srcObject = null;
    if (_hasRemoteVideo) {
      setState(() => _hasRemoteVideo = false);
    }
  }

  void _startRing({bool asMeeting = false}) {
    if (_chatSocket == null) {
      _connectChatSocket();
    }
    if (_chatSocket?.connected != true) {
      _chatSocket?.connect();
      appScaffoldMessengerKey.currentState?.showSnackBar(
        const SnackBar(
            content: Text('Connecting... try ring again in a second')),
      );
      return;
    }
    final callId =
        '${widget.apiClient.user?.id ?? 0}-${DateTime.now().millisecondsSinceEpoch}';
    _chatSocket?.emit('call:ring', {
      'conversationId': widget.conversationId,
      'callId': callId,
      'isMeeting': asMeeting,
      'meetingId':
          asMeeting ? _activeMeetingId ?? widget.autoStartMeetingId : null,
    });
    setState(() {
      _outgoingCallId = callId;
      _isMeetingSession = asMeeting;
      if (asMeeting) {
        _activeMeetingId = _activeMeetingId ?? widget.autoStartMeetingId;
      }
    });
    _playOutgoingTone();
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
    _stopAllTones();
    _playAnswerConfirmedTone();
    setState(() {
      _activeCallId = callId;
      _activeCallConversationId = conversationId;
      _startCallDurationNow();
    });
  }

  void _playAnswerConfirmedTone() {
    if (kIsWeb) return;
    unawaited(SystemSound.play(SystemSoundType.click));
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
      }
    });
    _stopAllTones();
    unawaited(_disposeWebRtc());
  }

  Future<void> _disposeWebRtc() async {
    try {
      await _peerConnection?.close();
    } catch (e) {
      debugPrint('WebRTC android error: ' + e.toString());
    }
    _peerConnection = null;
    _hasRemoteDescription = false;
    _pendingIceCandidates.clear();
    try {
      await _localStream?.dispose();
    } catch (e) {
      debugPrint('WebRTC android error: ' + e.toString());
    }
    try {
      await _remoteStream?.dispose();
    } catch (e) {
      debugPrint('WebRTC android error: ' + e.toString());
    }
    _localStream = null;
    _remoteStream = null;
    _isMicMuted = false;
    _remoteVideoRenderer.srcObject = null;
    if (mounted && _hasRemoteVideo) {
      setState(() => _hasRemoteVideo = false);
    } else {
      _hasRemoteVideo = false;
    }
  }

  void _refreshRemoteVideoState() {
    final stream = _remoteStream;
    final hasVideo =
        stream != null && stream.getVideoTracks().any((track) => track.enabled);
    if (!hasVideo) {
      _remoteVideoRenderer.srcObject = null;
    }
    if (!mounted) {
      _hasRemoteVideo = hasVideo;
      return;
    }
    if (_hasRemoteVideo != hasVideo) {
      setState(() => _hasRemoteVideo = hasVideo);
    }
  }

  void _setMicMuted(bool muted) {
    final stream = _localStream;
    if (stream == null) return;
    for (final track in stream.getAudioTracks()) {
      track.enabled = !muted;
    }
    if (!mounted) return;
    setState(() => _isMicMuted = muted);
  }

  void _openRemoteVideoFullscreen() {
    if (!_hasRemoteVideo) return;
    showDialog<void>(
      context: context,
      barrierColor: Colors.black,
      builder: (context) {
        return Scaffold(
          backgroundColor: Colors.black,
          body: SafeArea(
            child: Stack(
              children: [
                Positioned.fill(
                  child: RTCVideoView(
                    _remoteVideoRenderer,
                    objectFit:
                        RTCVideoViewObjectFit.RTCVideoViewObjectFitContain,
                  ),
                ),
                Positioned(
                  top: 12,
                  right: 12,
                  child: IconButton(
                    onPressed: () => Navigator.of(context).pop(),
                    icon: const Icon(Icons.close_rounded, color: Colors.white),
                  ),
                ),
              ],
            ),
          ),
        );
      },
    );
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
        debugPrint('WebRTC android error: ' + e.toString());
      }
    }
  }

  void _startCallDurationNow() {
    _activeCallStartedAt = DateTime.now();
    _activeCallDuration = Duration.zero;
    _activeCallTicker?.cancel();
    _activeCallTicker = Timer.periodic(const Duration(seconds: 1), (_) {
      if (!mounted || _activeCallStartedAt == null) return;
      setState(() {
        _activeCallDuration = DateTime.now().difference(_activeCallStartedAt!);
      });
    });
  }

  void _resetCallDuration() {
    _activeCallStartedAt = null;
    _activeCallDuration = Duration.zero;
    _stopCallDurationTicker();
  }

  void _stopCallDurationTicker() {
    _activeCallTicker?.cancel();
    _activeCallTicker = null;
  }

  String _fmtCallDuration(Duration value) {
    final totalSeconds = value.inSeconds;
    final minutes = (totalSeconds ~/ 60).toString().padLeft(2, '0');
    final seconds = (totalSeconds % 60).toString().padLeft(2, '0');
    return '$minutes:$seconds';
  }

  void _playIncomingTone() {
    if (kIsWeb) {
      _tonePlayer.startIncoming();
      return;
    }
    unawaited(_playNativeToneAsset('incoming_ring.wav'));
  }

  void _playOutgoingTone() {
    if (kIsWeb) {
      _tonePlayer.startOutgoing();
      return;
    }
    unawaited(_playNativeToneAsset('outgoing_ring.wav'));
  }

  void _stopAllTones() {
    _tonePlayer.stop();
    unawaited(_nativeTonePlayer?.stop() ?? Future<void>.value());
  }

  Future<void> _playNativeToneAsset(String fileName) async {
    final player = _nativeTonePlayer;
    if (player == null) return;
    try {
      await player.setVolume(_nativeToneVolume(fileName));
      if (_nativeToneAsset != fileName || player.audioSource == null) {
        await player.setAsset('assets/sounds/$fileName');
        _nativeToneAsset = fileName;
      }
      await player.play();
    } catch (_) {
      // Keep call state flowing even if tone playback fails on a device.
    }
  }

  double _nativeToneVolume(String fileName) {
    if (defaultTargetPlatform == TargetPlatform.windows) {
      if (fileName == 'incoming_ring.wav') return 1.0;
      if (fileName == 'outgoing_ring.wav') return 0.6;
    }
    return 1.0;
  }

  void _openCallOverlay() {
    // Disabled in companion app to avoid Flutter Web disposed-view crashes.
  }

  void _closeCallOverlayIfIdle() {}

  Widget _buildCallStateBar() {
    final incomingForThisConversation = _incomingCallId != null &&
        _incomingCallConversationId == widget.conversationId;
    final inCallForThisConversation = _activeCallId != null &&
        _activeCallConversationId == widget.conversationId;
    if (!incomingForThisConversation &&
        _outgoingCallId == null &&
        !inCallForThisConversation) {
      return const SizedBox.shrink();
    }

    final label = incomingForThisConversation
        ? 'Incoming call...'
        : inCallForThisConversation
            ? 'In call • ${_fmtCallDuration(_activeCallDuration)}'
            : 'Ringing...';

    final scheme = Theme.of(context).colorScheme;
    final isDark = Theme.of(context).brightness == Brightness.dark;

    return Container(
      margin: const EdgeInsets.fromLTRB(12, 0, 12, 8),
      padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 10),
      decoration: BoxDecoration(
        color: isDark ? const Color(0xFF1E293B) : scheme.surfaceContainerHigh,
        borderRadius: BorderRadius.circular(12),
        border: Border.all(color: scheme.outlineVariant),
      ),
      child: Row(
        children: [
          Icon(Icons.call_rounded, color: scheme.onSurfaceVariant, size: 18),
          const SizedBox(width: 8),
          Expanded(
            child: Text(label, style: TextStyle(color: scheme.onSurface)),
          ),
          if (incomingForThisConversation) ...[
            TextButton(
                onPressed: _declineIncomingCall, child: const Text('Decline')),
            FilledButton(
                onPressed: _acceptIncomingCall, child: const Text('Answer')),
          ] else ...[
            if (inCallForThisConversation)
              IconButton(
                tooltip: _isMicMuted ? 'Unmute' : 'Mute',
                onPressed: () => _setMicMuted(!_isMicMuted),
                icon: Icon(
                  _isMicMuted ? Icons.mic_off_rounded : Icons.mic_rounded,
                  color: _isMicMuted
                      ? const Color(0xFFF59E0B)
                      : scheme.onSurfaceVariant,
                ),
              ),
            TextButton(
              onPressed: () {
                if (inCallForThisConversation) {
                  _chatSocket?.emit('call:end', {
                    'conversationId': _activeCallConversationId,
                    'callId': _activeCallId,
                  });
                  setState(() {
                    _activeCallId = null;
                    _activeCallConversationId = null;
                    _isMeetingSession = false;
                    _activeMeetingId = null;
                    _resetCallDuration();
                  });
                  _stopAllTones();
                } else if (_outgoingCallId != null) {
                  _chatSocket?.emit('call:end', {
                    'conversationId': widget.conversationId,
                    'callId': _outgoingCallId,
                  });
                  setState(() {
                    _outgoingCallId = null;
                    _isMeetingSession = false;
                    _activeMeetingId = null;
                  });
                  _stopAllTones();
                }
              },
              child: const Text('End'),
            ),
          ],
        ],
      ),
    );
  }

  Future<void> _send() async {
    final text = _controller.text.trim();
    if (text.isEmpty && _attachments.isEmpty) return;
    setState(() => _sending = true);
    try {
      await widget.apiClient.postMultipart(
        '/messages/conversations/${widget.conversationId}/messages',
        fields: {'textContent': text},
        files: _attachments
            .map(
              (attachment) => ApiUploadFile(
                field: 'attachments',
                name: attachment.name,
                path: attachment.path,
                bytes: attachment.bytes,
              ),
            )
            .toList(),
      );
      _controller.clear();
      _attachments.clear();
      _refreshMessages();
    } catch (error) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text('Send failed: $error')),
      );
    } finally {
      if (mounted) setState(() => _sending = false);
    }
  }

  Future<void> _pickFiles(FileType type) async {
    final result = await FilePicker.platform.pickFiles(
      type: type,
      allowMultiple: true,
      withData: true,
    );
    if (result == null) return;

    setState(() {
      _attachments.addAll(
        result.files.map(
          (file) {
            final path = kIsWeb ? null : file.path;
            return PendingAttachment(
              name: file.name,
              path: path,
              bytes: file.bytes,
              kind: attachmentKindFromName(file.name),
            );
          },
        ).where((file) =>
            (file.path != null && file.path!.isNotEmpty) ||
            (file.bytes != null && file.bytes!.isNotEmpty)),
      );
    });
  }

  Future<void> _pickImage() async {
    await _pickFiles(FileType.image);
  }

  Future<void> _pickVideo() async {
    await _pickFiles(FileType.video);
  }

  Future<void> _toggleRecording() async {
    if (kIsWeb) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(
          content: Text('Voice recording is not supported in web build.'),
        ),
      );
      return;
    }

    if (_recording) {
      final path = await _audioRecorder.stop();
      setState(() => _recording = false);
      if (path == null || path.isEmpty) return;
      setState(() {
        _attachments.add(
          PendingAttachment(
            name: p.basename(path),
            path: path,
            kind: 'audio',
          ),
        );
      });
      return;
    }

    if (!await _audioRecorder.hasPermission()) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Microphone permission is required.')),
      );
      return;
    }

    final dir = await getTemporaryDirectory();
    final path =
        p.join(dir.path, 'voice-${DateTime.now().millisecondsSinceEpoch}.m4a');
    await _audioRecorder.start(const RecordConfig(), path: path);
    if (mounted) setState(() => _recording = true);
  }

  Future<void> _showAttachmentMenu() async {
    final action = await showModalBottomSheet<String>(
      context: context,
      showDragHandle: true,
      builder: (context) => Directionality(
        textDirection: TextDirection.ltr,
        child: SafeArea(
          child: Wrap(
            children: [
              ListTile(
                leading: const Icon(Icons.insert_drive_file_outlined),
                title: const Text('File'),
                onTap: () => Navigator.pop(context, 'file'),
              ),
              ListTile(
                leading: const Icon(Icons.image_outlined),
                title: const Text('Image'),
                onTap: () => Navigator.pop(context, 'image'),
              ),
              ListTile(
                leading: const Icon(Icons.videocam_outlined),
                title: const Text('Video'),
                onTap: () => Navigator.pop(context, 'video'),
              ),
            ],
          ),
        ),
      ),
    );

    if (action == 'file') return _pickFiles(FileType.any);
    if (action == 'image') return _pickImage();
    if (action == 'video') return _pickVideo();
  }

  int? _messageId(Map<String, dynamic> message) {
    return int.tryParse('${message['id']}');
  }

  String? _effectiveReaction(Map<String, dynamic> message) {
    final id = _messageId(message);
    if (id == null) return null;
    if (_messageReactionsOverride.containsKey(id)) {
      return _messageReactionsOverride[id];
    }
    final serverReaction = '${message['my_reaction'] ?? ''}'.trim();
    if (serverReaction.isNotEmpty) return _normalizeReaction(serverReaction);
    final reactionRows = listOfMaps(message['reactions']);
    if (reactionRows.isEmpty) return null;
    final fallbackReaction = '${reactionRows.first['reaction'] ?? ''}'.trim();
    return fallbackReaction.isEmpty
        ? null
        : _normalizeReaction(fallbackReaction);
  }

  String _normalizeReaction(String value) {
    const map = {
      'like': '👍',
      'heart': '❤️',
      'fire': '🔥',
      'laugh': '😂',
      'wow': '😮',
      'check': '✅',
      'cross': '❌',
      'ðŸ‘': '👍',
      'â¤ï¸': '❤️',
      'ðŸ”¥': '🔥',
      'ðŸ˜‚': '😂',
      'ðŸ˜®': '😮',
      'âœ…': '✅',
      'âŒ': '❌',
    };
    final direct = map[value];
    if (direct != null) return direct;
    try {
      final repaired = utf8.decode(latin1.encode(value), allowMalformed: true);
      return map[repaired] ?? repaired;
    } catch (_) {
      return value;
    }
  }

  Future<void> _setReaction(
      Map<String, dynamic> message, String reaction) async {
    final id = _messageId(message);
    if (id == null) return;
    try {
      await widget.apiClient.post(
        '/messages/conversations/${widget.conversationId}/messages/$id/reaction',
        body: {'reaction': reaction},
      );
      if (!mounted) return;
      setState(() {
        _messageReactionsOverride[id] = reaction;
      });
      _refreshMessages();
    } catch (error) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text('$error')),
      );
    }
  }

  Future<void> _clearReaction(Map<String, dynamic> message) async {
    final id = _messageId(message);
    if (id == null) return;
    try {
      await widget.apiClient.delete(
        '/messages/conversations/${widget.conversationId}/messages/$id/reaction',
      );
      if (!mounted) return;
      setState(() {
        _messageReactionsOverride[id] = null;
      });
      _refreshMessages();
    } catch (error) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text('$error')),
      );
    }
  }

  Future<void> _showReactionPicker(Map<String, dynamic> message) async {
    const reactions = [
      '\u{1F44D}',
      '\u{2764}\u{FE0F}',
      '\u{1F525}',
      '\u{1F602}',
      '\u{1F62E}',
      '\u{2705}',
      '\u{274C}',
    ];
    final selectedReaction = _effectiveReaction(message);
    final picked = await showModalBottomSheet<String>(
      context: context,
      showDragHandle: true,
      builder: (context) => SafeArea(
        child: Padding(
          padding: const EdgeInsets.fromLTRB(16, 8, 16, 16),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              Wrap(
                spacing: 10,
                runSpacing: 10,
                children: [
                  for (final reaction in reactions)
                    InkWell(
                      borderRadius: BorderRadius.circular(12),
                      onTap: () => Navigator.pop(context, reaction),
                      child: Container(
                        padding: const EdgeInsets.symmetric(
                          horizontal: 12,
                          vertical: 8,
                        ),
                        decoration: BoxDecoration(
                          color: selectedReaction == reaction
                              ? const Color(0xFF1D4ED8).withOpacity(0.12)
                              : null,
                          borderRadius: BorderRadius.circular(12),
                          border: Border.all(
                            color: selectedReaction == reaction
                                ? const Color(0xFF60A5FA)
                                : const Color(0xFFE2E8F0),
                          ),
                        ),
                        child: ReactionVisual(
                          reaction: _normalizeReaction(reaction),
                          size: 24,
                        ),
                      ),
                    ),
                ],
              ),
              if (selectedReaction != null &&
                  selectedReaction.trim().isNotEmpty)
                Align(
                  alignment: Alignment.centerLeft,
                  child: TextButton.icon(
                    onPressed: () => Navigator.pop(context, '__remove__'),
                    icon: const Icon(Icons.delete_outline_rounded),
                    label: const Text('Remove reaction'),
                  ),
                ),
            ],
          ),
        ),
      ),
    );

    if (picked == null) return;
    if (picked == '__remove__') {
      await _clearReaction(message);
      return;
    }
    if (_effectiveReaction(message) == picked) {
      await _clearReaction(message);
    } else {
      await _setReaction(message, picked);
    }
  }

  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    final isDark = Theme.of(context).brightness == Brightness.dark;
    final pageBackground = Theme.of(context).scaffoldBackgroundColor;
    final cardBackground = isDark ? scheme.surfaceContainerLow : scheme.surface;
    final inputBackground =
        isDark ? scheme.surfaceContainerHighest : scheme.surface;
    final borderColor = scheme.outlineVariant;
    final subduedText =
        isDark ? const Color(0xFFCBD5E1) : scheme.onSurfaceVariant;

    return Scaffold(
      backgroundColor: pageBackground,
      appBar: AppBar(
        title: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(
              cleanDisplayName(
                textOf(
                  _conversationMeta ?? const {},
                  ['other_user_name', 'title', 'conversation_title'],
                  'Internova Chat',
                ),
              ),
            ),
            const SizedBox(height: 2),
            if (_conversationPresenceLabel(_conversationMeta).isNotEmpty)
              Text(
                _conversationPresenceLabel(_conversationMeta),
                style: Theme.of(context).textTheme.bodySmall?.copyWith(
                      color: subduedText,
                    ),
              ),
          ],
        ),
        backgroundColor: Colors.transparent,
        elevation: 0,
        actions: [
          IconButton(
            tooltip: 'Ring',
            onPressed: _startRing,
            icon: const Icon(Icons.call_rounded),
          ),
        ],
      ),
      body: Column(
        children: [
          _buildCallStateBar(),
          if (_hasRemoteVideo)
            GestureDetector(
              onTap: _openRemoteVideoFullscreen,
              child: Container(
                margin: const EdgeInsets.fromLTRB(12, 0, 12, 8),
                height: 220,
                decoration: BoxDecoration(
                  color: Colors.black,
                  borderRadius: BorderRadius.circular(16),
                  border: Border.all(color: borderColor),
                ),
                clipBehavior: Clip.antiAlias,
                child: Stack(
                  children: [
                    Positioned.fill(
                      child: RTCVideoView(
                        _remoteVideoRenderer,
                        objectFit:
                            RTCVideoViewObjectFit.RTCVideoViewObjectFitContain,
                      ),
                    ),
                    const Positioned(
                      right: 8,
                      bottom: 8,
                      child:
                          Icon(Icons.fullscreen_rounded, color: Colors.white70),
                    ),
                  ],
                ),
              ),
            ),
          Expanded(
            child: Container(
              margin: const EdgeInsets.fromLTRB(12, 0, 12, 8),
              decoration: BoxDecoration(
                color: cardBackground,
                borderRadius: BorderRadius.circular(20),
                border: Border.all(color: borderColor),
              ),
              child: ApiFutureView(
                future: _future,
                builder: (context, data) {
                  final messages = listOfMaps(data['messages']);
                  return ListView.builder(
                    reverse: true,
                    padding: const EdgeInsets.all(16),
                    itemCount: messages.length,
                    itemBuilder: (context, index) {
                      final message = messages[messages.length - index - 1];
                      final mine = '${message['sender_user_id']}' ==
                          '${widget.apiClient.user?.id}';
                      return MessageBubble(
                        message: message,
                        mine: mine,
                        reaction: _effectiveReaction(message),
                        onLongPress: () => _showReactionPicker(message),
                      );
                    },
                  );
                },
              ),
            ),
          ),
          Container(
            margin: const EdgeInsets.fromLTRB(12, 0, 12, 12),
            padding: const EdgeInsets.all(12),
            decoration: BoxDecoration(
              color: inputBackground,
              borderRadius: BorderRadius.circular(18),
              border: Border.all(color: borderColor),
            ),
            child: SafeArea(
              top: false,
              child: Column(
                mainAxisSize: MainAxisSize.min,
                children: [
                  if (_attachments.isNotEmpty) ...[
                    SizedBox(
                      height: 78,
                      child: ListView.separated(
                        scrollDirection: Axis.horizontal,
                        itemCount: _attachments.length,
                        separatorBuilder: (_, __) => const SizedBox(width: 8),
                        itemBuilder: (context, index) {
                          final attachment = _attachments[index];
                          return PendingAttachmentChip(
                            attachment: attachment,
                            onRemove: () {
                              setState(() => _attachments.removeAt(index));
                            },
                          );
                        },
                      ),
                    ),
                    const SizedBox(height: 8),
                  ],
                  Row(
                    children: [
                      IconButton(
                        tooltip: 'Attach',
                        onPressed: _sending ? null : _showAttachmentMenu,
                        icon: const Icon(Icons.attach_file_rounded),
                        color: scheme.onSurfaceVariant,
                      ),
                      IconButton(
                        tooltip: _recording ? 'Stop recording' : 'Voice',
                        onPressed: _sending ? null : _toggleRecording,
                        color: _recording
                            ? Theme.of(context).colorScheme.error
                            : scheme.onSurfaceVariant,
                        icon: Icon(
                          _recording ? Icons.stop_circle : Icons.mic_rounded,
                        ),
                      ),
                      Expanded(
                        child: TextField(
                          controller: _controller,
                          minLines: 1,
                          maxLines: 4,
                          style: TextStyle(color: scheme.onSurface),
                          decoration: InputDecoration(
                            hintText: 'Type a message...',
                            hintStyle:
                                TextStyle(color: scheme.onSurfaceVariant),
                            filled: true,
                            fillColor: scheme.surfaceContainerHighest,
                            border: const OutlineInputBorder(
                              borderRadius:
                                  BorderRadius.all(Radius.circular(14)),
                            ),
                            enabledBorder: OutlineInputBorder(
                              borderRadius:
                                  BorderRadius.all(Radius.circular(14)),
                              borderSide:
                                  BorderSide(color: scheme.outlineVariant),
                            ),
                            focusedBorder: OutlineInputBorder(
                              borderRadius:
                                  BorderRadius.all(Radius.circular(14)),
                              borderSide: BorderSide(color: scheme.primary),
                            ),
                          ),
                        ),
                      ),
                      const SizedBox(width: 8),
                      FilledButton(
                        onPressed: _sending ? null : _send,
                        child: _sending
                            ? const SizedBox(
                                width: 18,
                                height: 18,
                                child:
                                    CircularProgressIndicator(strokeWidth: 2),
                              )
                            : const Icon(Icons.send_rounded),
                      ),
                    ],
                  ),
                ],
              ),
            ),
          ),
        ],
      ),
    );
  }

  String _conversationPresenceLabel(Map<String, dynamic>? conversation) {
    if (!(widget.apiClient.user?.isTrainer ?? false)) {
      return '';
    }
    final item = conversation ?? const {};
    if (truthy(item['is_online'])) {
      return 'Online now';
    }
    return _lastSeenLabel(item['last_seen_at']);
  }
}

class PendingAttachment {
  const PendingAttachment({
    required this.name,
    required this.kind,
    this.path,
    this.bytes,
  });

  final String name;
  final String kind;
  final String? path;
  final Uint8List? bytes;
}

class PendingAttachmentChip extends StatelessWidget {
  const PendingAttachmentChip({
    required this.attachment,
    required this.onRemove,
    super.key,
  });

  final PendingAttachment attachment;
  final VoidCallback onRemove;

  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    return Container(
      width: 148,
      padding: const EdgeInsets.all(8),
      decoration: BoxDecoration(
        color: scheme.surfaceContainerHighest,
        borderRadius: BorderRadius.circular(10),
        border: Border.all(color: scheme.outlineVariant),
      ),
      child: Row(
        children: [
          Icon(
            iconForAttachmentKind(attachment.kind),
            color: scheme.onSurfaceVariant,
          ),
          const SizedBox(width: 8),
          Expanded(
            child: Text(
              attachment.name,
              maxLines: 2,
              overflow: TextOverflow.ellipsis,
              textDirection: TextDirection.ltr,
              style: TextStyle(color: scheme.onSurface),
            ),
          ),
          IconButton(
            tooltip: 'Remove',
            onPressed: onRemove,
            icon: Icon(
              Icons.close_rounded,
              size: 18,
              color: scheme.onSurfaceVariant,
            ),
          ),
        ],
      ),
    );
  }
}

class AnimatedCopyLinkButton extends StatefulWidget {
  const AnimatedCopyLinkButton({
    required this.link,
    super.key,
  });

  final String link;

  @override
  State<AnimatedCopyLinkButton> createState() => _AnimatedCopyLinkButtonState();
}

class _AnimatedCopyLinkButtonState extends State<AnimatedCopyLinkButton> {
  Timer? _resetTimer;
  bool _copied = false;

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
    return IconButton(
      tooltip: _copied ? 'Copied' : 'Copy link',
      onPressed: widget.link.trim().isEmpty ? null : _copy,
      icon: AnimatedSwitcher(
        duration: const Duration(milliseconds: 220),
        transitionBuilder: (child, animation) =>
            ScaleTransition(scale: animation, child: child),
        child: Icon(
          _copied ? Icons.check_rounded : Icons.copy_rounded,
          key: ValueKey<bool>(_copied),
          size: 18,
          color: _copied ? Colors.green : null,
        ),
      ),
    );
  }
}

class MessageBubble extends StatelessWidget {
  const MessageBubble({
    required this.message,
    required this.mine,
    this.reaction,
    this.onLongPress,
    super.key,
  });

  final Map<String, dynamic> message;
  final bool mine;
  final String? reaction;
  final VoidCallback? onLongPress;

  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    final isDark = Theme.of(context).brightness == Brightness.dark;
    final bubbleBackground = mine
        ? scheme.primary.withOpacity(isDark ? 0.24 : 0.12)
        : scheme.surface;
    final bubbleBorder =
        mine ? scheme.primary.withOpacity(0.35) : scheme.outlineVariant;
    final text = textOf(message, ['text_content', 'textContent'], '');
    final attachments = listOfMaps(message['attachments']);
    final deleted = message['deleted_at'] != null;

    return Align(
      alignment: mine ? Alignment.centerRight : Alignment.centerLeft,
      child: Column(
        crossAxisAlignment:
            mine ? CrossAxisAlignment.end : CrossAxisAlignment.start,
        children: [
          GestureDetector(
            onLongPress: onLongPress,
            child: Container(
              constraints: const BoxConstraints(maxWidth: 340),
              margin: const EdgeInsets.only(bottom: 4),
              padding: const EdgeInsets.all(12),
              decoration: BoxDecoration(
                color: bubbleBackground,
                borderRadius: BorderRadius.circular(16),
                border: Border.all(color: bubbleBorder),
              ),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                mainAxisSize: MainAxisSize.min,
                children: [
                  if (deleted)
                    Text('Message deleted',
                        style: TextStyle(color: scheme.onSurfaceVariant))
                  else ...[
                    if (text.isNotEmpty)
                      Text(
                        text,
                        style: TextStyle(color: scheme.onSurface),
                      ),
                    if (text.isNotEmpty && attachments.isNotEmpty)
                      const SizedBox(height: 8),
                    ...attachments
                        .map((item) => AttachmentTile(attachment: item)),
                  ],
                ],
              ),
            ),
          ),
          if (reaction != null && reaction!.trim().isNotEmpty)
            Container(
              margin: const EdgeInsets.only(bottom: 8),
              padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
              decoration: BoxDecoration(
                color:
                    isDark ? const Color(0xFF1E293B) : scheme.primaryContainer,
                borderRadius: BorderRadius.circular(12),
                border: Border.all(
                  color: scheme.primary.withOpacity(0.55),
                ),
              ),
              child: ReactionVisual(reaction: reaction!, size: 18),
            )
          else
            const SizedBox(height: 8),
        ],
      ),
    );
  }
}

class AttachmentTile extends StatelessWidget {
  const AttachmentTile({required this.attachment, super.key});

  final Map<String, dynamic> attachment;

  @override
  Widget build(BuildContext context) {
    final kind = textOf(
      attachment,
      ['attachment_kind', 'kind'],
      attachmentKindFromName(textOf(attachment, ['original_name'], '')),
    );
    final name = textOf(attachment, ['original_name', 'name'], 'attachment');
    final url = attachmentUrl(textOf(attachment, ['file_path', 'url'], ''));

    if (kind == 'image') {
      return InkWell(
        onTap: () => showMediaSheet(context,
            child: InteractiveViewer(
              child: Image.network(url, fit: BoxFit.contain),
            )),
        child: ClipRRect(
          borderRadius: BorderRadius.circular(8),
          child: Image.network(
            url,
            height: 190,
            width: double.infinity,
            fit: BoxFit.cover,
          ),
        ),
      );
    }

    if (kind == 'audio') {
      return AudioAttachmentPlayer(url: url, name: name);
    }

    if (kind == 'video') {
      return VideoAttachmentPreview(url: url, name: name);
    }

    return DownloadAttachmentTile(
      url: url,
      name: name,
      sizeLabel: fileSizeLabel(attachment['file_size']),
      icon: iconForAttachmentKind(kind),
    );
  }
}

class AudioAttachmentPlayer extends StatefulWidget {
  const AudioAttachmentPlayer({
    required this.url,
    required this.name,
    super.key,
  });

  final String url;
  final String name;

  @override
  State<AudioAttachmentPlayer> createState() => _AudioAttachmentPlayerState();
}

class _AudioAttachmentPlayerState extends State<AudioAttachmentPlayer> {
  AudioPlayer? _player;
  web_audio.WebAudioPlayer? _webPlayer;
  Duration _duration = Duration.zero;
  Duration _position = Duration.zero;
  bool _loading = false;
  StreamSubscription<void>? _webChanges;

  @override
  void initState() {
    super.initState();
    if (kIsWeb) {
      final webPlayer = web_audio.WebAudioPlayer();
      _webPlayer = webPlayer;
      _webChanges = webPlayer.changes.listen((_) {
        if (!mounted) return;
        setState(() {
          _position = webPlayer.position;
          _duration = webPlayer.duration;
        });
      });
      return;
    }
    final player = AudioPlayer();
    _player = player;
    player.durationStream.listen((value) {
      if (!mounted || value == null) return;
      setState(() => _duration = value);
    });
    player.positionStream.listen((value) {
      if (!mounted) return;
      setState(() => _position = value);
    });
    player.playerStateStream.listen((state) {
      if (!mounted) return;
      if (state.processingState == ProcessingState.completed) {
        player.seek(Duration.zero);
        player.pause();
      }
    });
  }

  @override
  void dispose() {
    _webChanges?.cancel();
    _webPlayer?.dispose();
    _player?.dispose();
    super.dispose();
  }

  Future<void> _togglePlayPause() async {
    final player = _player;
    if (kIsWeb) {
      try {
        await _webPlayer?.toggle(widget.url);
      } catch (_) {
        if (!mounted) return;
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(content: Text('Could not play this voice message.')),
        );
      }
      return;
    }
    if (player == null) return;
    if (player.playing) {
      await player.pause();
      return;
    }
    try {
      if (player.audioSource == null) {
        setState(() => _loading = true);
        await player.setUrl(widget.url);
        if (mounted) setState(() => _loading = false);
      }
      await player.play();
    } catch (_) {
      if (!mounted) return;
      setState(() => _loading = false);
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Could not play this voice message.')),
      );
    }
  }

  String _fmt(Duration value) {
    final minutes = value.inMinutes.remainder(60).toString().padLeft(2, '0');
    final seconds = value.inSeconds.remainder(60).toString().padLeft(2, '0');
    return '$minutes:$seconds';
  }

  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    final player = _player;
    final webPlayer = _webPlayer;
    final isPlaying =
        kIsWeb ? (webPlayer?.isPlaying ?? false) : (player?.playing ?? false);
    final maxMs = _duration.inMilliseconds <= 0 ? 1 : _duration.inMilliseconds;
    final posMs = _position.inMilliseconds.clamp(0, maxMs);
    final progress = posMs / maxMs;
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 10),
      decoration: BoxDecoration(
        color: scheme.surfaceContainerHighest,
        borderRadius: BorderRadius.circular(14),
        border: Border.all(color: scheme.outlineVariant),
      ),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          Row(
            children: [
              IconButton(
                onPressed: _loading ? null : _togglePlayPause,
                icon: _loading
                    ? const SizedBox(
                        width: 20,
                        height: 20,
                        child: CircularProgressIndicator(strokeWidth: 2),
                      )
                    : Icon(
                        isPlaying
                            ? Icons.pause_rounded
                            : Icons.play_arrow_rounded,
                        color: scheme.primary,
                      ),
              ),
              Expanded(
                child: Row(
                  children: List.generate(
                    22,
                    (index) => Container(
                      width: 3,
                      height: 6 + (index % 5) * 2.0,
                      margin: const EdgeInsets.symmetric(horizontal: 1),
                      decoration: BoxDecoration(
                        color: scheme.primary.withOpacity(
                          index / 22 <= progress ? 0.95 : 0.35,
                        ),
                        borderRadius: BorderRadius.circular(2),
                      ),
                    ),
                  ),
                ),
              ),
            ],
          ),
          const SizedBox(height: 4),
          Row(
            children: [
              Text(
                _fmt(_position),
                style: TextStyle(
                  color: scheme.onSurfaceVariant,
                  fontSize: 12,
                ),
              ),
              const Spacer(),
              Text(
                _fmt(_duration),
                style: TextStyle(
                  color: scheme.onSurfaceVariant,
                  fontSize: 12,
                ),
              ),
            ],
          ),
        ],
      ),
    );
  }
}

class DownloadAttachmentTile extends StatefulWidget {
  const DownloadAttachmentTile({
    required this.url,
    required this.name,
    required this.sizeLabel,
    required this.icon,
    super.key,
  });

  final String url;
  final String name;
  final String sizeLabel;
  final IconData icon;

  @override
  State<DownloadAttachmentTile> createState() => _DownloadAttachmentTileState();
}

class _DownloadAttachmentTileState extends State<DownloadAttachmentTile> {
  bool _loading = false;

  Future<void> _download() async {
    if (_loading) return;
    setState(() => _loading = true);
    try {
      await launchUrl(
        Uri.parse(widget.url),
        mode: LaunchMode.externalApplication,
      );
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    return ListTile(
      contentPadding: EdgeInsets.zero,
      leading: Icon(widget.icon, color: scheme.onSurfaceVariant),
      title: Text(
        widget.name,
        maxLines: 1,
        overflow: TextOverflow.ellipsis,
        style: TextStyle(color: scheme.onSurface),
      ),
      subtitle: Text(
        widget.sizeLabel,
        style: TextStyle(color: scheme.onSurfaceVariant),
      ),
      trailing: _loading
          ? const SizedBox(
              width: 18,
              height: 18,
              child: CircularProgressIndicator(strokeWidth: 2),
            )
          : Icon(Icons.download_rounded, color: scheme.onSurfaceVariant),
      onTap: _download,
    );
  }
}

class VideoAttachmentPreview extends StatefulWidget {
  const VideoAttachmentPreview(
      {required this.url, required this.name, super.key});

  final String url;
  final String name;

  @override
  State<VideoAttachmentPreview> createState() => _VideoAttachmentPreviewState();
}

class _VideoAttachmentPreviewState extends State<VideoAttachmentPreview> {
  late final VideoPlayerController _controller;
  late final Future<void> _ready;

  @override
  void initState() {
    super.initState();
    _controller = VideoPlayerController.networkUrl(Uri.parse(widget.url));
    _ready = _controller.initialize();
  }

  @override
  void dispose() {
    _controller.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return FutureBuilder<void>(
      future: _ready,
      builder: (context, snapshot) {
        final ready = snapshot.connectionState == ConnectionState.done;
        return InkWell(
          onTap: () {
            if (!ready) return;
            showMediaSheet(
              context,
              child: VideoPlayerSheet(controller: _controller),
            );
          },
          child: AspectRatio(
            aspectRatio: ready ? _controller.value.aspectRatio : 16 / 9,
            child: Stack(
              alignment: Alignment.center,
              children: [
                Container(color: Colors.black12),
                if (ready) VideoPlayer(_controller),
                const Icon(Icons.play_circle_fill_rounded, size: 56),
              ],
            ),
          ),
        );
      },
    );
  }
}

class VideoPlayerSheet extends StatefulWidget {
  const VideoPlayerSheet({required this.controller, super.key});

  final VideoPlayerController controller;

  @override
  State<VideoPlayerSheet> createState() => _VideoPlayerSheetState();
}

class _VideoPlayerSheetState extends State<VideoPlayerSheet> {
  @override
  void initState() {
    super.initState();
    widget.controller.play();
  }

  @override
  void dispose() {
    widget.controller.pause();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return Center(
      child: AspectRatio(
        aspectRatio: widget.controller.value.aspectRatio,
        child: VideoPlayer(widget.controller),
      ),
    );
  }
}

void showMediaSheet(BuildContext context, {required Widget child}) {
  showModalBottomSheet<void>(
    context: context,
    isScrollControlled: true,
    backgroundColor: Colors.black,
    builder: (_) => SafeArea(
      child: SizedBox(
        height: MediaQuery.sizeOf(context).height * 0.82,
        child: child,
      ),
    ),
  );
}

String attachmentUrl(String path) {
  if (path.startsWith('http://') || path.startsWith('https://')) return path;
  if (path.startsWith('/')) return '${ApiClient.defaultServerUrl}$path';
  return '${ApiClient.defaultServerUrl}/$path';
}

String prettyDueAt(dynamic dueAt) {
  final raw = '${dueAt ?? ''}'.trim();
  if (raw.isEmpty) return 'No deadline';
  final dt = DateTime.tryParse(raw.replaceFirst(' ', 'T'));
  if (dt == null) return raw;
  final y = dt.year.toString().padLeft(4, '0');
  final m = dt.month.toString().padLeft(2, '0');
  final d = dt.day.toString().padLeft(2, '0');
  final hh = dt.hour.toString().padLeft(2, '0');
  final mm = dt.minute.toString().padLeft(2, '0');
  return '$y-$m-$d $hh:$mm';
}

String? _pickResourceUrl(Map<String, dynamic> resource) {
  final direct = textOf(
    resource,
    ['resource_link', 'resourceLink', 'url', 'link'],
    '',
  ).trim();
  if (direct.isNotEmpty) {
    return attachmentUrl(direct);
  }

  final candidates = <Map<String, dynamic>>[];
  candidates.addAll(listOfMaps(resource['files']));
  candidates.addAll(listOfMaps(resource['attachments']));
  candidates.addAll(listOfMaps(resource['resource_files']));

  for (final file in candidates) {
    final raw = textOf(
      file,
      ['file_path', 'path', 'url', 'resource_link', 'resourceLink'],
      '',
    ).trim();
    if (raw.isNotEmpty) {
      return attachmentUrl(raw);
    }
  }
  return null;
}

String reactionToTwemojiUrl(String reaction) {
  final codePoints = reaction.runes
      // Twemoji asset names usually omit variation selector-16 (FE0F).
      .where((r) => r != 0xFE0F)
      .map((r) => r.toRadixString(16))
      .join('-')
      .toLowerCase();
  return 'https://cdn.jsdelivr.net/gh/twitter/twemoji@14.0.2/assets/72x72/$codePoints.png';
}

class ReactionVisual extends StatelessWidget {
  const ReactionVisual({
    required this.reaction,
    this.size = 20,
    super.key,
  });

  final String reaction;
  final double size;

  @override
  Widget build(BuildContext context) {
    return Image.network(
      reactionToTwemojiUrl(reaction),
      width: size,
      height: size,
      fit: BoxFit.contain,
      errorBuilder: (_, __, ___) => Text(
        reaction,
        style: TextStyle(fontSize: size),
      ),
    );
  }
}

String attachmentKindFromName(String name) {
  final ext = p.extension(name).toLowerCase();
  if (['.png', '.jpg', '.jpeg', '.gif', '.webp'].contains(ext)) return 'image';
  if (['.mp4', '.mov', '.avi', '.mkv', '.webm'].contains(ext)) return 'video';
  if (['.wav', '.m4a', '.aac', '.mp3', '.ogg', '.opus'].contains(ext)) {
    return 'audio';
  }
  if ([
    '.pdf',
    '.doc',
    '.docx',
    '.xls',
    '.xlsx',
    '.ppt',
    '.pptx',
    '.txt',
    '.zip',
    '.rar'
  ].contains(ext)) {
    return 'document';
  }
  return 'other';
}

IconData iconForAttachmentKind(String kind) {
  switch (kind) {
    case 'image':
      return Icons.image_outlined;
    case 'video':
      return Icons.videocam_outlined;
    case 'audio':
      return Icons.graphic_eq_rounded;
    case 'document':
      return Icons.description_outlined;
    default:
      return Icons.attach_file_rounded;
  }
}

String fileSizeLabel(dynamic value) {
  final bytes = int.tryParse('$value') ?? 0;
  if (bytes <= 0) return '';
  if (bytes < 1024) return '$bytes B';
  if (bytes < 1024 * 1024) return '${(bytes / 1024).toStringAsFixed(1)} KB';
  return '${(bytes / (1024 * 1024)).toStringAsFixed(1)} MB';
}

class TasksPage extends StatefulWidget {
  const TasksPage({required this.apiClient, super.key});

  final ApiClient apiClient;

  @override
  State<TasksPage> createState() => _TasksPageState();
}

class _TasksPageState extends State<TasksPage> {
  int? _selectedTraineeId;
  int _reloadTick = 0;
  String _statusFilter = 'all';
  bool _sortByStartTime = false;
  final TextEditingController _searchController = TextEditingController();

  @override
  void dispose() {
    _searchController.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final apiClient = widget.apiClient;
    final isTrainer = apiClient.user?.isTrainer ?? false;
    return ApiFutureView(
      key: ValueKey(_reloadTick),
      future: () async {
        final root = await apiClient.get('/training/workspace');
        if (!isTrainer) return {'root': root, 'workspace': root};
        final trainees = listOfMaps(root['trainees']);
        if (trainees.isEmpty)
          return {'root': root, 'workspace': <String, dynamic>{}};
        _selectedTraineeId ??= int.tryParse(
          '${trainees.first['trainee_id'] ?? trainees.first['id']}',
        );
        final selectedId = _selectedTraineeId;
        if (selectedId == null)
          return {'root': root, 'workspace': <String, dynamic>{}};
        final traineeWorkspace =
            await apiClient.get('/training/trainees/$selectedId');
        return {'root': root, 'workspace': traineeWorkspace};
      }(),
      builder: (context, data) {
        final root = mapOf(data['root']);
        final workspace = mapOf(data['workspace']);
        final tasks = listOfMaps(workspace['tasks']);
        final trainees = listOfMaps(root['trainees']);
        final query = _searchController.text.trim().toLowerCase();
        final filteredTasks = tasks.where((task) {
          final status = textOf(task, ['status', 'workflow_status'], 'open')
              .trim()
              .toLowerCase();
          if (_statusFilter != 'all' && status != _statusFilter) return false;
          if (query.isEmpty) return true;
          final title = textOf(task, ['title'], '').toLowerCase();
          final desc = textOf(task, ['description'], '').toLowerCase();
          return title.contains(query) || desc.contains(query);
        }).toList()
          ..sort((a, b) => _compareTasks(a, b, byStartTime: _sortByStartTime));
        final sortedTasks = [...tasks]
          ..sort((a, b) => _compareTasks(a, b, byStartTime: _sortByStartTime));
        final todoCount = tasks
            .where(
              (t) =>
                  textOf(t, ['status', 'workflow_status'], 'open')
                      .toLowerCase() ==
                  'todo',
            )
            .length;
        final progressCount = tasks
            .where(
              (t) =>
                  textOf(t, ['status', 'workflow_status'], 'open')
                      .toLowerCase() ==
                  'in_progress',
            )
            .length;
        final submittedCount = tasks
            .where(
              (t) =>
                  textOf(t, ['status', 'workflow_status'], 'open')
                      .toLowerCase() ==
                  'submitted',
            )
            .length;
        final doneCount = tasks
            .where(
              (t) =>
                  textOf(t, ['status', 'workflow_status'], 'open')
                      .toLowerCase() ==
                  'done',
            )
            .length;

        return AppScrollView(
          children: [
            const SectionTitle('Task Management'),
            const SizedBox(height: 8),
            if (isTrainer && trainees.isNotEmpty) ...[
              DropdownButtonFormField<int>(
                value: _selectedTraineeId,
                decoration: const InputDecoration(labelText: 'Trainee'),
                items: trainees
                    .map(
                      (trainee) => DropdownMenuItem(
                        value: int.tryParse(
                            '${trainee['trainee_id'] ?? trainee['id']}'),
                        child: Text(
                          textOf(trainee, ['full_name', 'trainee_name'],
                              'Trainee'),
                        ),
                      ),
                    )
                    .toList(),
                onChanged: (value) {
                  setState(() => _selectedTraineeId = value);
                },
              ),
              const SizedBox(height: 10),
            ],
            if (isTrainer) ...[
              Wrap(
                spacing: 8,
                runSpacing: 8,
                children: [
                  FilledButton.icon(
                    onPressed: trainees.isEmpty
                        ? null
                        : () => _showCreateTaskSheet(context, trainees),
                    icon: const Icon(Icons.add_task_rounded),
                    label: const Text('Add Task'),
                  ),
                ],
              ),
              const SizedBox(height: 10),
              SwitchListTile(
                contentPadding: EdgeInsets.zero,
                title: const Text('Sort by start time'),
                subtitle: const Text('When off: newest task first'),
                value: _sortByStartTime,
                onChanged: (v) => setState(() => _sortByStartTime = v),
              ),
              const SizedBox(height: 12),
              Row(
                children: [
                  Expanded(
                      child:
                          SummaryStat(label: 'All', value: '${tasks.length}')),
                  const SizedBox(width: 8),
                  Expanded(
                      child: SummaryStat(label: 'To Do', value: '$todoCount')),
                  const SizedBox(width: 8),
                  Expanded(
                      child: SummaryStat(
                          label: 'In Progress', value: '$progressCount')),
                ],
              ),
              const SizedBox(height: 8),
              Row(
                children: [
                  Expanded(
                      child: SummaryStat(
                          label: 'Submitted', value: '$submittedCount')),
                  const SizedBox(width: 8),
                  Expanded(
                      child: SummaryStat(label: 'Done', value: '$doneCount')),
                ],
              ),
              const SizedBox(height: 12),
              TextField(
                controller: _searchController,
                onChanged: (_) => setState(() {}),
                decoration: const InputDecoration(
                  labelText: 'Search tasks',
                  prefixIcon: Icon(Icons.search_rounded),
                ),
              ),
              const SizedBox(height: 10),
              Wrap(
                spacing: 8,
                runSpacing: 8,
                children: [
                  _buildStatusChip('all', 'All'),
                  _buildStatusChip('todo', 'To Do'),
                  _buildStatusChip('in_progress', 'In Progress'),
                  _buildStatusChip('submitted', 'Submitted'),
                  _buildStatusChip('done', 'Done'),
                ],
              ),
              const SizedBox(height: 12),
            ],
            if (isTrainer)
              if (filteredTasks.isEmpty)
                const EmptyState(
                  icon: Icons.task_alt_outlined,
                  title: 'No tasks match filters',
                  subtitle: 'Try changing search text or task status.',
                )
              else
                ...filteredTasks.map(
                  (task) => TaskCard(
                    apiClient: apiClient,
                    task: task,
                    onChanged: () => setState(() => _reloadTick++),
                  ),
                )
            else if (tasks.isEmpty)
              const EmptyState(
                icon: Icons.task_alt_outlined,
                title: 'No tasks',
                subtitle: 'Tasks and submissions will appear here.',
              )
            else
              ...sortedTasks
                  .map((task) => TaskCard(apiClient: apiClient, task: task)),
          ],
        );
      },
    );
  }

  int _compareTasks(
    Map<String, dynamic> a,
    Map<String, dynamic> b, {
    required bool byStartTime,
  }) {
    DateTime parseAny(Map<String, dynamic> item, List<String> keys) {
      for (final k in keys) {
        final raw = '${item[k] ?? ''}'.trim();
        if (raw.isEmpty) continue;
        final dt = DateTime.tryParse(raw.replaceFirst(' ', 'T'));
        if (dt != null) return dt;
      }
      return DateTime.fromMillisecondsSinceEpoch(0);
    }

    if (byStartTime) {
      int rank(Map<String, dynamic> item) {
        final status =
            textOf(item, ['status', 'workflow_status'], '').toLowerCase();
        return status == 'in_progress' ? 0 : 1;
      }

      final rankA = rank(a);
      final rankB = rank(b);
      if (rankA != rankB) return rankA.compareTo(rankB);

      final aStart = parseAny(
        a,
        [
          'started_at',
          'startedAt',
          'updated_at',
          'updatedAt',
          'created_at',
          'createdAt'
        ],
      );
      final bStart = parseAny(
        b,
        [
          'started_at',
          'startedAt',
          'updated_at',
          'updatedAt',
          'created_at',
          'createdAt'
        ],
      );
      // Older start first: 12h in progress appears above 11h in progress.
      return aStart.compareTo(bStart);
    }

    final aKey =
        parseAny(a, ['created_at', 'createdAt', 'updated_at', 'updatedAt']);
    final bKey =
        parseAny(b, ['created_at', 'createdAt', 'updated_at', 'updatedAt']);
    return bKey.compareTo(aKey);
  }

  Widget _buildStatusChip(String value, String label) {
    final selected = _statusFilter == value;
    return FilterChip(
      selected: selected,
      label: Text(label),
      onSelected: (_) => setState(() => _statusFilter = value),
    );
  }

  void _showCreateTaskSheet(
    BuildContext context,
    List<Map<String, dynamic>> trainees,
  ) {
    showModalBottomSheet<void>(
      context: context,
      showDragHandle: true,
      isScrollControlled: true,
      builder: (_) => Directionality(
        textDirection: TextDirection.ltr,
        child: CreateTaskSheet(apiClient: widget.apiClient, trainees: trainees),
      ),
    );
  }
}

class CreateTaskSheet extends StatefulWidget {
  const CreateTaskSheet({
    required this.apiClient,
    required this.trainees,
    super.key,
  });

  final ApiClient apiClient;
  final List<Map<String, dynamic>> trainees;

  @override
  State<CreateTaskSheet> createState() => _CreateTaskSheetState();
}

class _CreateTaskSheetState extends State<CreateTaskSheet> {
  final _title = TextEditingController();
  final _description = TextEditingController();
  int? _traineeId;
  bool _saving = false;
  late DateTime _dueAt;

  @override
  void initState() {
    super.initState();
    _traineeId = int.tryParse(
      '${widget.trainees.first['trainee_id'] ?? widget.trainees.first['id']}',
    );
    _dueAt = DateTime.now().add(const Duration(days: 2));
  }

  @override
  void dispose() {
    _title.dispose();
    _description.dispose();
    super.dispose();
  }

  Future<void> _save() async {
    if (_traineeId == null || _title.text.trim().isEmpty) return;
    setState(() => _saving = true);
    try {
      await widget.apiClient.post(
        '/training/tasks',
        body: {
          'traineeId': _traineeId,
          'title': _title.text.trim(),
          'description': _description.text.trim(),
          'taskKind': 'practice',
          'priority': 'medium',
          'estimatedMinutes': 60,
          'dueAt': _dueAt.toIso8601String(),
        },
      );
      if (mounted) Navigator.of(context).pop();
    } finally {
      if (mounted) setState(() => _saving = false);
    }
  }

  Future<void> _pickDueDate() async {
    final now = DateTime.now();
    final picked = await showDatePicker(
      context: context,
      initialDate: _dueAt.isBefore(now) ? now : _dueAt,
      firstDate: now.subtract(const Duration(days: 1)),
      lastDate: now.add(const Duration(days: 365)),
    );
    if (picked == null || !mounted) return;
    setState(() {
      _dueAt = DateTime(
        picked.year,
        picked.month,
        picked.day,
        _dueAt.hour,
        _dueAt.minute,
      );
    });
  }

  Future<void> _pickDueTime() async {
    final picked = await showTimePicker(
      context: context,
      initialTime: TimeOfDay.fromDateTime(_dueAt),
    );
    if (picked == null || !mounted) return;
    setState(() {
      _dueAt = DateTime(
        _dueAt.year,
        _dueAt.month,
        _dueAt.day,
        picked.hour,
        picked.minute,
      );
    });
  }

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: EdgeInsets.only(
        left: 16,
        right: 16,
        bottom: MediaQuery.viewInsetsOf(context).bottom + 16,
      ),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          const SectionTitle('New Task'),
          const SizedBox(height: 12),
          DropdownButtonFormField<int>(
            value: _traineeId,
            decoration: const InputDecoration(labelText: 'Trainee'),
            items: widget.trainees
                .map(
                  (trainee) => DropdownMenuItem(
                    value: int.tryParse(
                      '${trainee['trainee_id'] ?? trainee['id']}',
                    ),
                    child: Text(
                      textOf(trainee, ['full_name', 'trainee_name'], 'Trainee'),
                    ),
                  ),
                )
                .toList(),
            onChanged: (value) => setState(() => _traineeId = value),
          ),
          const SizedBox(height: 10),
          TextField(
            controller: _title,
            decoration: const InputDecoration(labelText: 'Task Title'),
          ),
          const SizedBox(height: 10),
          TextField(
            controller: _description,
            maxLines: 3,
            decoration: const InputDecoration(labelText: 'Description'),
          ),
          const SizedBox(height: 10),
          Row(
            children: [
              Expanded(
                child: OutlinedButton.icon(
                  onPressed: _saving ? null : _pickDueDate,
                  icon: const Icon(Icons.calendar_today_rounded),
                  label: Text(
                    MaterialLocalizations.of(context).formatCompactDate(_dueAt),
                  ),
                ),
              ),
              const SizedBox(width: 8),
              Expanded(
                child: OutlinedButton.icon(
                  onPressed: _saving ? null : _pickDueTime,
                  icon: const Icon(Icons.access_time_rounded),
                  label: Text(
                    MaterialLocalizations.of(context).formatTimeOfDay(
                      TimeOfDay.fromDateTime(_dueAt),
                      alwaysUse24HourFormat: true,
                    ),
                  ),
                ),
              ),
            ],
          ),
          const SizedBox(height: 14),
          FilledButton.icon(
            onPressed: _saving ? null : _save,
            icon: const Icon(Icons.save_rounded),
            label: const Text('Save Task'),
          ),
        ],
      ),
    );
  }
}

class TaskCard extends StatefulWidget {
  const TaskCard({
    required this.apiClient,
    required this.task,
    this.onChanged,
    super.key,
  });

  final ApiClient apiClient;
  final Map<String, dynamic> task;
  final VoidCallback? onChanged;

  @override
  State<TaskCard> createState() => _TaskCardState();
}

class _TaskCardState extends State<TaskCard> {
  bool _updating = false;
  bool _submitting = false;
  final List<PendingAttachment> _submissionFiles = [];
  final TextEditingController _submissionNote = TextEditingController();
  final TextEditingController _submissionLink = TextEditingController();
  Timer? _elapsedTicker;
  DateTime? _startedAt;

  bool get _isTrainer => widget.apiClient.user?.isTrainer ?? false;

  @override
  void initState() {
    super.initState();
    _syncStartedState();
  }

  @override
  void didUpdateWidget(covariant TaskCard oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.task != widget.task) {
      _syncStartedState();
    }
  }

  @override
  void dispose() {
    _elapsedTicker?.cancel();
    _submissionNote.dispose();
    _submissionLink.dispose();
    super.dispose();
  }

  void _syncStartedState() {
    _elapsedTicker?.cancel();
    _elapsedTicker = null;
    _startedAt = null;
    final status = textOf(widget.task, ['status', 'workflow_status'], 'open')
        .trim()
        .toLowerCase();
    if (status != 'in_progress') return;
    final started = DateTime.tryParse(
      textOf(widget.task,
          ['started_at', 'startedAt', 'updated_at', 'updatedAt'], ''),
    );
    if (started == null) return;
    _startedAt = started;
    _elapsedTicker = Timer.periodic(const Duration(seconds: 1), (_) {
      if (!mounted) return;
      setState(() {});
    });
  }

  String _formatElapsed() {
    final startedAt = _startedAt;
    if (startedAt == null) return '';
    final diff = DateTime.now().difference(startedAt);
    final h = diff.inHours.toString().padLeft(2, '0');
    final m = (diff.inMinutes % 60).toString().padLeft(2, '0');
    final s = (diff.inSeconds % 60).toString().padLeft(2, '0');
    return '$h:$m:$s';
  }

  Future<void> _pickSubmissionFiles() async {
    final result = await FilePicker.platform
        .pickFiles(allowMultiple: true, withData: kIsWeb);
    if (result == null || result.files.isEmpty || !mounted) return;
    setState(() {
      _submissionFiles.addAll(
        result.files.map(
          (file) => PendingAttachment(
            name: file.name,
            kind: _attachmentKindFromName(file.name),
            path: file.path,
            bytes: file.bytes,
          ),
        ),
      );
    });
  }

  String _attachmentKindFromName(String name) {
    final lower = name.toLowerCase();
    if (lower.endsWith('.png') ||
        lower.endsWith('.jpg') ||
        lower.endsWith('.jpeg') ||
        lower.endsWith('.webp')) {
      return 'image';
    }
    if (lower.endsWith('.mp4') ||
        lower.endsWith('.mov') ||
        lower.endsWith('.mkv')) {
      return 'video';
    }
    if (lower.endsWith('.mp3') ||
        lower.endsWith('.wav') ||
        lower.endsWith('.m4a')) {
      return 'audio';
    }
    if (lower.endsWith('.pdf') ||
        lower.endsWith('.doc') ||
        lower.endsWith('.docx') ||
        lower.endsWith('.txt') ||
        lower.endsWith('.md')) {
      return 'document';
    }
    return 'other';
  }

  Future<void> _submitWork() async {
    final taskId = widget.task['id'];
    if (taskId == null) return;
    if (_submissionLink.text.trim().isEmpty && _submissionFiles.isEmpty) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Add link or file before submitting.')),
      );
      return;
    }
    setState(() => _submitting = true);
    try {
      await widget.apiClient.postMultipart(
        '/training/tasks/$taskId/submissions',
        fields: {
          'submissionNote': _submissionNote.text.trim(),
          'submissionLink': _submissionLink.text.trim(),
        },
        files: _submissionFiles
            .map(
              (f) => ApiUploadFile(
                field: 'attachments',
                name: f.name,
                path: f.path,
                bytes: f.bytes,
              ),
            )
            .toList(),
      );
      _submissionNote.clear();
      _submissionLink.clear();
      _submissionFiles.clear();
      widget.onChanged?.call();
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Submitted successfully.')),
      );
      setState(() {});
    } finally {
      if (mounted) setState(() => _submitting = false);
    }
  }

  Future<void> _showSubmissionSheet() async {
    await showModalBottomSheet<void>(
      context: context,
      showDragHandle: true,
      isScrollControlled: true,
      builder: (_) => StatefulBuilder(
        builder: (ctx, setSheetState) => Padding(
          padding: EdgeInsets.only(
            left: 16,
            right: 16,
            bottom: MediaQuery.viewInsetsOf(ctx).bottom + 16,
          ),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              const SectionTitle('Submit Work'),
              const SizedBox(height: 8),
              TextField(
                controller: _submissionNote,
                maxLines: 3,
                decoration: const InputDecoration(labelText: 'Submission note'),
              ),
              const SizedBox(height: 8),
              TextField(
                controller: _submissionLink,
                decoration: const InputDecoration(
                    labelText: 'Link (GitHub/Drive/demo)'),
              ),
              const SizedBox(height: 8),
              Align(
                alignment: Alignment.centerLeft,
                child: OutlinedButton.icon(
                  onPressed: () async {
                    await _pickSubmissionFiles();
                    if (!mounted) return;
                    setSheetState(() {});
                  },
                  icon: const Icon(Icons.attach_file_rounded),
                  label: const Text('Add files'),
                ),
              ),
              if (_submissionFiles.isNotEmpty) ...[
                const SizedBox(height: 6),
                SizedBox(
                  height: 68,
                  child: ListView.separated(
                    scrollDirection: Axis.horizontal,
                    itemCount: _submissionFiles.length,
                    separatorBuilder: (_, __) => const SizedBox(width: 8),
                    itemBuilder: (_, index) {
                      final file = _submissionFiles[index];
                      return PendingAttachmentChip(
                        attachment: file,
                        onRemove: () {
                          setState(() => _submissionFiles.removeAt(index));
                          setSheetState(() {});
                        },
                      );
                    },
                  ),
                ),
              ],
              const SizedBox(height: 12),
              FilledButton.icon(
                onPressed: _submitting
                    ? null
                    : () async {
                        await _submitWork();
                        if (ctx.mounted) Navigator.of(ctx).pop();
                      },
                icon: const Icon(Icons.upload_file_rounded),
                label: const Text('Submit'),
              ),
            ],
          ),
        ),
      ),
    );
  }

  Future<void> _showTaskSubmissionsForTrainer() async {
    final taskId = widget.task['id'];
    if (taskId == null) return;
    final details =
        await widget.apiClient.get('/training/tasks/$taskId/details');
    final submissions = listOfMaps(details['submissions']);
    await showModalBottomSheet<void>(
      context: context,
      showDragHandle: true,
      isScrollControlled: true,
      builder: (_) => Padding(
        padding: const EdgeInsets.all(16),
        child: submissions.isEmpty
            ? const EmptyState(
                icon: Icons.inbox_outlined,
                title: 'No submissions',
                subtitle: 'Trainee did not submit work yet.',
              )
            : ListView.builder(
                shrinkWrap: true,
                itemCount: submissions.length,
                itemBuilder: (_, index) {
                  final sub = submissions[index];
                  final attachments = listOfMaps(sub['attachments']);
                  return Card(
                    margin: const EdgeInsets.only(bottom: 10),
                    child: Padding(
                      padding: const EdgeInsets.all(12),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(
                            textOf(sub, ['submitted_by_name'], 'Submission'),
                            style: const TextStyle(fontWeight: FontWeight.w700),
                          ),
                          if (textOf(sub, ['submission_note'], '')
                              .isNotEmpty) ...[
                            const SizedBox(height: 6),
                            Text(textOf(sub, ['submission_note'], '')),
                          ],
                          if (textOf(sub, ['submission_link'], '')
                              .isNotEmpty) ...[
                            const SizedBox(height: 6),
                            Row(
                              children: [
                                Expanded(
                                  child: InkWell(
                                    onTap: () => launchUrl(
                                      Uri.parse(
                                          textOf(sub, ['submission_link'], '')),
                                      mode: LaunchMode.externalApplication,
                                    ),
                                    child: Text(
                                      textOf(sub, ['submission_link'], ''),
                                      style: const TextStyle(
                                        color: Colors.blueAccent,
                                        decoration: TextDecoration.underline,
                                      ),
                                    ),
                                  ),
                                ),
                                AnimatedCopyLinkButton(
                                  link: textOf(sub, ['submission_link'], ''),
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
                                    (a) => OutlinedButton.icon(
                                      onPressed: () => launchUrl(
                                        Uri.parse(attachmentUrl(
                                            '${a['file_path'] ?? ''}')),
                                        mode: LaunchMode.externalApplication,
                                      ),
                                      icon: const Icon(
                                          Icons.attach_file_rounded,
                                          size: 16),
                                      label: Text(textOf(
                                          a, ['original_name'], 'attachment')),
                                    ),
                                  )
                                  .toList(),
                            ),
                          ],
                        ],
                      ),
                    ),
                  );
                },
              ),
      ),
    );
  }

  Future<void> _addTrainerComment() async {
    final taskId = widget.task['id'];
    if (taskId == null) return;
    String body = '';
    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Add Comment'),
        content: TextField(
          minLines: 2,
          maxLines: 5,
          onChanged: (value) => body = value,
          decoration: const InputDecoration(labelText: 'Comment'),
        ),
        actions: [
          TextButton(
              onPressed: () => Navigator.of(ctx).pop(false),
              child: const Text('Cancel')),
          FilledButton(
              onPressed: () => Navigator.of(ctx).pop(true),
              child: const Text('Send')),
        ],
      ),
    );
    if (ok != true) return;
    body = body.trim();
    if (body.isEmpty) return;
    try {
      await widget.apiClient
          .post('/training/tasks/$taskId/comments', body: {'body': body});
      if (!mounted) return;
      WidgetsBinding.instance.addPostFrameCallback((_) {
        if (mounted) widget.onChanged?.call();
      });
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Comment added.')),
      );
    } catch (e) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text('Failed to add comment: $e')),
      );
    }
  }

  Future<void> _showTaskComments() async {
    final taskId = widget.task['id'];
    if (taskId == null) return;
    final details =
        await widget.apiClient.get('/training/tasks/$taskId/details');
    final comments = listOfMaps(details['comments']);
    await showModalBottomSheet<void>(
      context: context,
      showDragHandle: true,
      isScrollControlled: true,
      builder: (_) => Padding(
        padding: const EdgeInsets.all(16),
        child: comments.isEmpty
            ? const EmptyState(
                icon: Icons.comment_outlined,
                title: 'No comments',
                subtitle: 'No comments yet for this task.',
              )
            : ListView.builder(
                shrinkWrap: true,
                itemCount: comments.length,
                itemBuilder: (_, index) {
                  final c = comments[index];
                  return Card(
                    margin: const EdgeInsets.only(bottom: 8),
                    child: ListTile(
                      leading: const Icon(Icons.comment_rounded),
                      title: Text(textOf(c, ['author_name'], 'Comment')),
                      subtitle: Text(textOf(c, ['body'], '')),
                    ),
                  );
                },
              ),
      ),
    );
  }

  Future<void> _requestTaskContinueWithRecommendation() async {
    final taskId = widget.task['id'];
    if (taskId == null) return;
    String recommendation = '';
    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Recommendation'),
        content: TextField(
          minLines: 2,
          maxLines: 6,
          onChanged: (value) => recommendation = value,
          decoration: const InputDecoration(
              labelText: 'Why it is not ready + recommendation'),
        ),
        actions: [
          TextButton(
              onPressed: () => Navigator.of(ctx).pop(false),
              child: const Text('Cancel')),
          FilledButton(
              onPressed: () => Navigator.of(ctx).pop(true),
              child: const Text('Send')),
        ],
      ),
    );
    if (ok != true) return;
    recommendation = recommendation.trim();
    if (recommendation.isEmpty) return;
    await widget.apiClient.post(
      '/training/tasks/$taskId/comments',
      body: {'body': 'Trainer recommendation: $recommendation'},
    );
    await _status('in_progress');
  }

  Future<void> _editDeadline() async {
    final taskId = widget.task['id'];
    if (taskId == null) return;
    final currentRaw = textOf(widget.task, ['due_at', 'dueAt'], '');
    DateTime dueAt = DateTime.tryParse(currentRaw.replaceFirst(' ', 'T')) ??
        DateTime.now().add(const Duration(days: 1));
    final pickedDate = await showDatePicker(
      context: context,
      initialDate: dueAt,
      firstDate: DateTime.now().subtract(const Duration(days: 1)),
      lastDate: DateTime.now().add(const Duration(days: 365 * 3)),
    );
    if (pickedDate == null || !mounted) return;
    final pickedTime = await showTimePicker(
      context: context,
      initialTime: TimeOfDay.fromDateTime(dueAt),
    );
    if (pickedTime == null || !mounted) return;
    dueAt = DateTime(
      pickedDate.year,
      pickedDate.month,
      pickedDate.day,
      pickedTime.hour,
      pickedTime.minute,
    );
    await widget.apiClient.patch(
      '/training/tasks/$taskId/deadline',
      body: {'dueAt': dueAt.toIso8601String()},
    );
    widget.onChanged?.call();
  }

  Future<void> _deleteTask() async {
    final taskId = widget.task['id'];
    if (taskId == null) return;
    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Delete task'),
        content: const Text('Are you sure you want to delete this task?'),
        actions: [
          TextButton(
            onPressed: () => Navigator.of(ctx).pop(false),
            child: const Text('Cancel'),
          ),
          FilledButton(
            onPressed: () => Navigator.of(ctx).pop(true),
            child: const Text('Delete'),
          ),
        ],
      ),
    );
    if (ok != true) return;
    await widget.apiClient.delete('/training/tasks/$taskId');
    widget.onChanged?.call();
  }

  Future<void> _status(String status) async {
    final id = widget.task['id'];
    if (id == null) return;
    setState(() => _updating = true);
    try {
      await widget.apiClient.patch(
        '/training/tasks/$id/status',
        body: {'status': status},
      );
      _syncStartedState();
      widget.onChanged?.call();
    } finally {
      if (mounted) setState(() => _updating = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final title = textOf(widget.task, ['title'], 'Task');
    final status = textOf(widget.task, ['status', 'workflow_status'], 'open');
    final due = prettyDueAt(textOf(widget.task, ['due_at', 'dueAt'], ''));
    final elapsed = _formatElapsed();
    final normalizedStatus = status.trim().toLowerCase();

    return Card(
      margin: const EdgeInsets.only(bottom: 8),
      child: Padding(
        padding: const EdgeInsets.all(14),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                Expanded(
                  child: Text(
                    title,
                    style: Theme.of(context)
                        .textTheme
                        .titleMedium
                        ?.copyWith(fontWeight: FontWeight.w800),
                  ),
                ),
                Chip(label: Text(status)),
              ],
            ),
            Text('Deadline: $due'),
            if (normalizedStatus == 'in_progress' && elapsed.isNotEmpty)
              Text('Started • $elapsed'),
            const SizedBox(height: 10),
            Wrap(
              spacing: 8,
              runSpacing: 8,
              children: [
                if (_isTrainer && normalizedStatus == 'todo')
                  OutlinedButton.icon(
                    onPressed: _updating ? null : () => _status('in_progress'),
                    icon: const Icon(Icons.play_arrow_rounded),
                    label: const Text('Start'),
                  ),
                if (_isTrainer &&
                    (normalizedStatus == 'todo' ||
                        normalizedStatus == 'in_progress'))
                  OutlinedButton.icon(
                    onPressed: _editDeadline,
                    icon: const Icon(Icons.event_rounded),
                    label: const Text('Edit Deadline'),
                  ),
                if (_isTrainer &&
                    (normalizedStatus == 'todo' ||
                        normalizedStatus == 'in_progress'))
                  OutlinedButton.icon(
                    onPressed: _deleteTask,
                    icon: const Icon(Icons.delete_outline_rounded),
                    label: const Text('Delete'),
                  ),
                if (_isTrainer && normalizedStatus == 'in_progress')
                  OutlinedButton.icon(
                    onPressed: _addTrainerComment,
                    icon: const Icon(Icons.comment_outlined),
                    label: const Text('Comment'),
                  ),
                if (_isTrainer && normalizedStatus == 'in_progress')
                  OutlinedButton.icon(
                    onPressed: _showTaskComments,
                    icon: const Icon(Icons.forum_outlined),
                    label: const Text('View Comments'),
                  ),
                if (_isTrainer && normalizedStatus == 'submitted') ...[
                  OutlinedButton.icon(
                    onPressed: _showTaskSubmissionsForTrainer,
                    icon: const Icon(Icons.assignment_turned_in_outlined),
                    label: const Text('View Submission'),
                  ),
                  OutlinedButton.icon(
                    onPressed: _requestTaskContinueWithRecommendation,
                    icon: const Icon(Icons.replay_rounded),
                    label: const Text('Request Continue'),
                  ),
                  FilledButton.icon(
                    onPressed: _updating ? null : () => _status('done'),
                    icon: const Icon(Icons.check_rounded),
                    label: const Text('Mark Done'),
                  ),
                ],
                if (!_isTrainer && normalizedStatus != 'done') ...[
                  if (normalizedStatus == 'todo' ||
                      normalizedStatus == 'needs_revision')
                    OutlinedButton.icon(
                      onPressed:
                          _updating ? null : () => _status('in_progress'),
                      icon: const Icon(Icons.play_arrow_rounded),
                      label: const Text('Start'),
                    ),
                  if (normalizedStatus != 'submitted')
                    OutlinedButton.icon(
                      onPressed: _submitting ? null : _showSubmissionSheet,
                      icon: const Icon(Icons.upload_file_rounded),
                      label: const Text('Submit Work'),
                    ),
                ],
              ],
            ),
          ],
        ),
      ),
    );
  }
}

class MorePage extends StatefulWidget {
  const MorePage({required this.apiClient, super.key});

  final ApiClient apiClient;

  @override
  State<MorePage> createState() => _MorePageState();
}

class _MorePageState extends State<MorePage> {
  int _reloadTick = 0;
  int? _selectedTraineeId;
  final TextEditingController _searchController = TextEditingController();

  ApiClient get apiClient => widget.apiClient;

  @override
  void dispose() {
    _searchController.dispose();
    super.dispose();
  }

  void _reload() {
    if (!mounted) return;
    setState(() => _reloadTick++);
  }

  int? _idOf(Map<String, dynamic> item) => int.tryParse('${item['id']}');

  bool _matchesSearch(Map<String, dynamic> item, List<String> fields) {
    final query = _searchController.text.trim().toLowerCase();
    if (query.isEmpty) return true;
    for (final field in fields) {
      final value = '${item[field] ?? ''}'.toLowerCase();
      if (value.contains(query)) return true;
    }
    return false;
  }

  DateTime? _meetingDateTime(Map<String, dynamic> item) {
    final raw =
        textOf(item, ['scheduled_at', 'meeting_time', 'start_at', 'date'], '')
            .trim();
    if (raw.isEmpty) return null;
    return DateTime.tryParse(raw.replaceFirst(' ', 'T'));
  }

  String _formatMeetingDateTime(
      BuildContext context, Map<String, dynamic> item) {
    final scheduledAt = _meetingDateTime(item);
    if (scheduledAt == null) return 'Time not set';
    final local = scheduledAt.toLocal();
    final localizations = MaterialLocalizations.of(context);
    final date = localizations.formatMediumDate(local);
    final time = localizations.formatTimeOfDay(
      TimeOfDay.fromDateTime(local),
      alwaysUse24HourFormat: true,
    );
    final duration = int.tryParse('${item['duration_minutes'] ?? ''}');
    final durationLabel =
        duration == null || duration <= 0 ? '' : ' • $duration min';
    return '$date • $time$durationLabel';
  }

  String _meetingStatusLabel(Map<String, dynamic> item) {
    final explicit =
        textOf(item, ['status', 'recording_status'], '').trim().toLowerCase();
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
        return const Color(0xFF86EFAC);
      case 'Cancelled':
        return const Color(0xFFFCA5A5);
      default:
        return const Color(0xFFFCD34D);
    }
  }

  String _meetingDisplayTitle(BuildContext context, Map<String, dynamic> item) {
    final title = textOf(item, ['title', 'subject'], '').trim();
    if (title.isNotEmpty) return title;
    final scheduledAt = _meetingDateTime(item);
    if (scheduledAt == null) return 'Scheduled session';
    final local = scheduledAt.toLocal();
    final localizations = MaterialLocalizations.of(context);
    final date = localizations.formatMediumDate(local);
    final time = localizations.formatTimeOfDay(
      TimeOfDay.fromDateTime(local),
      alwaysUse24HourFormat: true,
    );
    return '$date • $time';
  }

  Future<bool> _confirmDelete(BuildContext context, String label) async {
    final result = await showDialog<bool>(
      context: context,
      builder: (dialogContext) => AlertDialog(
        title: const Text('Confirm delete'),
        content: Text('Delete this $label?'),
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
    return result == true;
  }

  Future<void> _showEditMeetingSheet(Map<String, dynamic> item) async {
    final meetingId = _idOf(item);
    if (meetingId == null) return;
    final notes = TextEditingController(text: textOf(item, ['notes'], ''));
    DateTime scheduledAt = DateTime.tryParse(
          textOf(
              item, ['scheduled_at', 'meeting_time', 'start_at', 'date'], ''),
        ) ??
        DateTime.now().add(const Duration(hours: 1));
    final durationCtrl = TextEditingController(
      text: '${int.tryParse('${item['duration_minutes']}') ?? 30}',
    );

    await showModalBottomSheet<void>(
      context: context,
      showDragHandle: true,
      isScrollControlled: true,
      builder: (sheetContext) => StatefulBuilder(
        builder: (sheetContext, setSheetState) => Padding(
          padding: EdgeInsets.only(
            left: 16,
            right: 16,
            bottom: MediaQuery.viewInsetsOf(sheetContext).bottom + 16,
          ),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              const SectionTitle('Edit Meeting'),
              const SizedBox(height: 10),
              Row(
                children: [
                  Expanded(
                    child: OutlinedButton.icon(
                      onPressed: () async {
                        final picked = await showDatePicker(
                          context: sheetContext,
                          initialDate: scheduledAt,
                          firstDate:
                              DateTime.now().subtract(const Duration(days: 1)),
                          lastDate:
                              DateTime.now().add(const Duration(days: 365)),
                        );
                        if (picked == null) return;
                        setSheetState(() {
                          scheduledAt = DateTime(
                            picked.year,
                            picked.month,
                            picked.day,
                            scheduledAt.hour,
                            scheduledAt.minute,
                          );
                        });
                      },
                      icon: const Icon(Icons.calendar_today_rounded),
                      label: Text(
                        MaterialLocalizations.of(sheetContext)
                            .formatCompactDate(scheduledAt),
                      ),
                    ),
                  ),
                  const SizedBox(width: 8),
                  Expanded(
                    child: OutlinedButton.icon(
                      onPressed: () async {
                        final picked = await showTimePicker(
                          context: sheetContext,
                          initialTime: TimeOfDay.fromDateTime(scheduledAt),
                        );
                        if (picked == null) return;
                        setSheetState(() {
                          scheduledAt = DateTime(
                            scheduledAt.year,
                            scheduledAt.month,
                            scheduledAt.day,
                            picked.hour,
                            picked.minute,
                          );
                        });
                      },
                      icon: const Icon(Icons.access_time_rounded),
                      label: Text(
                        MaterialLocalizations.of(sheetContext).formatTimeOfDay(
                          TimeOfDay.fromDateTime(scheduledAt),
                          alwaysUse24HourFormat: true,
                        ),
                      ),
                    ),
                  ),
                ],
              ),
              const SizedBox(height: 10),
              TextField(
                controller: durationCtrl,
                keyboardType: TextInputType.number,
                decoration:
                    const InputDecoration(labelText: 'Duration (minutes)'),
              ),
              const SizedBox(height: 10),
              TextField(
                controller: notes,
                maxLines: 3,
                decoration: const InputDecoration(labelText: 'Notes'),
              ),
              const SizedBox(height: 14),
              FilledButton.icon(
                onPressed: () async {
                  await apiClient.patch(
                    '/training/meetings/$meetingId',
                    body: {
                      'scheduledAt': scheduledAt.toIso8601String(),
                      'durationMinutes':
                          int.tryParse(durationCtrl.text.trim()) ?? 30,
                      'notes': notes.text.trim(),
                    },
                  );
                  if (sheetContext.mounted) Navigator.of(sheetContext).pop();
                },
                icon: const Icon(Icons.save_rounded),
                label: const Text('Save'),
              ),
            ],
          ),
        ),
      ),
    );
    notes.dispose();
    durationCtrl.dispose();
    _reload();
  }

  Future<void> _showEditResourceSheet(Map<String, dynamic> item) async {
    final resourceId = _idOf(item);
    if (resourceId == null) return;
    final title =
        TextEditingController(text: textOf(item, ['title', 'name'], ''));
    final description =
        TextEditingController(text: textOf(item, ['description'], ''));
    final link = TextEditingController(
      text: textOf(item, ['resource_link', 'resourceLink', 'url', 'link'], ''),
    );
    await showModalBottomSheet<void>(
      context: context,
      showDragHandle: true,
      isScrollControlled: true,
      builder: (sheetContext) => Padding(
        padding: EdgeInsets.only(
          left: 16,
          right: 16,
          bottom: MediaQuery.viewInsetsOf(sheetContext).bottom + 16,
        ),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            const SectionTitle('Edit Resource'),
            const SizedBox(height: 10),
            TextField(
              controller: title,
              decoration: const InputDecoration(labelText: 'Title'),
            ),
            const SizedBox(height: 10),
            TextField(
              controller: description,
              maxLines: 3,
              decoration: const InputDecoration(labelText: 'Description'),
            ),
            const SizedBox(height: 10),
            TextField(
              controller: link,
              decoration: const InputDecoration(labelText: 'Link'),
            ),
            const SizedBox(height: 14),
            FilledButton.icon(
              onPressed: () async {
                await apiClient.patch(
                  '/training/resources/$resourceId',
                  body: {
                    'title': title.text.trim(),
                    'description': description.text.trim(),
                    'resourceLink': link.text.trim(),
                  },
                );
                if (sheetContext.mounted) Navigator.of(sheetContext).pop();
              },
              icon: const Icon(Icons.save_rounded),
              label: const Text('Save'),
            ),
          ],
        ),
      ),
    );
    title.dispose();
    description.dispose();
    link.dispose();
    _reload();
  }

  Future<void> _showEditAnnouncementSheet(Map<String, dynamic> item) async {
    final announcementId = _idOf(item);
    if (announcementId == null) return;
    final title =
        TextEditingController(text: textOf(item, ['title', 'subject'], ''));
    final body =
        TextEditingController(text: textOf(item, ['body', 'description'], ''));
    await showModalBottomSheet<void>(
      context: context,
      showDragHandle: true,
      isScrollControlled: true,
      builder: (sheetContext) => Padding(
        padding: EdgeInsets.only(
          left: 16,
          right: 16,
          bottom: MediaQuery.viewInsetsOf(sheetContext).bottom + 16,
        ),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            const SectionTitle('Edit Announcement'),
            const SizedBox(height: 10),
            TextField(
              controller: title,
              decoration: const InputDecoration(labelText: 'Title'),
            ),
            const SizedBox(height: 10),
            TextField(
              controller: body,
              maxLines: 4,
              decoration: const InputDecoration(labelText: 'Body'),
            ),
            const SizedBox(height: 14),
            FilledButton.icon(
              onPressed: () async {
                await apiClient.patch(
                  '/training/announcements/$announcementId',
                  body: {
                    'title': title.text.trim(),
                    'body': body.text.trim(),
                  },
                );
                if (sheetContext.mounted) Navigator.of(sheetContext).pop();
              },
              icon: const Icon(Icons.save_rounded),
              label: const Text('Save'),
            ),
          ],
        ),
      ),
    );
    title.dispose();
    body.dispose();
    _reload();
  }

  Future<void> _openResource(
    BuildContext context,
    Map<String, dynamic> resource,
  ) async {
    final url = _pickResourceUrl(resource);
    if (url == null || url.isEmpty) {
      if (!context.mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('This resource has no file or link yet.')),
      );
      return;
    }

    try {
      await launchUrl(
        Uri.parse(url),
        mode: LaunchMode.externalApplication,
      );
    } catch (_) {
      if (!context.mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Could not open this resource.')),
      );
    }
  }

  Future<void> _joinMeetingInApp(
    BuildContext context,
    Map<String, dynamic> meeting,
  ) async {
    try {
      final bootstrap = await apiClient.get('/messages/bootstrap');
      final conversations = listOfMaps(bootstrap['conversations']);
      if (conversations.isEmpty) {
        if (!context.mounted) return;
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(
              content: Text('No conversation available for meeting call.')),
        );
        return;
      }

      final isTrainer = apiClient.user?.isTrainer ?? false;
      int? targetConversationId;
      if (isTrainer && _selectedTraineeId != null) {
        for (final c in conversations) {
          final otherUserId = int.tryParse(
            '${c['other_user_id'] ?? c['peer_user_id'] ?? c['otherUserId'] ?? ''}',
          );
          if (otherUserId != null && otherUserId == _selectedTraineeId) {
            targetConversationId = int.tryParse('${c['id']}');
            break;
          }
        }
      } else {
        for (final c in conversations) {
          final role = textOf(
            c,
            ['other_user_role', 'peer_role', 'otherRole', 'role'],
            '',
          ).toLowerCase();
          if (role.contains(isTrainer ? 'trainee' : 'trainer')) {
            targetConversationId = int.tryParse('${c['id']}');
            break;
          }
        }
      }

      targetConversationId ??= int.tryParse('${conversations.first['id']}');
      if (targetConversationId == null || !context.mounted) return;

      await Navigator.of(context).push(
        MaterialPageRoute(
          builder: (_) => Directionality(
            textDirection: TextDirection.ltr,
            child: ConversationPage(
              apiClient: apiClient,
              conversationId: targetConversationId!,
              autoStartCall: true,
              autoStartMeeting: true,
              autoStartMeetingId: _idOf(meeting),
            ),
          ),
        ),
      );
    } catch (e) {
      if (!context.mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text('Could not join meeting in app: $e')),
      );
    }
  }

  @override
  Widget build(BuildContext context) {
    final isTrainer = apiClient.user?.isTrainer ?? false;
    return ApiFutureView(
      key: ValueKey(_reloadTick),
      future: () async {
        final root = await apiClient.get('/training/workspace');
        final token = await apiClient.getSavedFcmToken();
        if (!isTrainer) {
          return {'root': root, 'workspace': root, 'token': token};
        }
        final trainees = listOfMaps(root['trainees']);
        if (trainees.isEmpty) {
          return {
            'root': root,
            'workspace': <String, dynamic>{},
            'token': token
          };
        }
        _selectedTraineeId ??= int.tryParse(
          '${trainees.first['trainee_id'] ?? trainees.first['id']}',
        );
        final selectedId = _selectedTraineeId;
        if (selectedId == null) {
          return {
            'root': root,
            'workspace': <String, dynamic>{},
            'token': token
          };
        }
        final traineeWorkspace =
            await apiClient.get('/training/trainees/$selectedId');
        return {'root': root, 'workspace': traineeWorkspace, 'token': token};
      }(),
      builder: (context, data) {
        final root = mapOf(data['root']);
        final workspace = mapOf(data['workspace']);
        final token = '${data['token'] ?? ''}';
        final trainees = listOfMaps(root['trainees']);
        final meetings = listOfMaps(workspace['meetings']);
        final announcements = listOfMaps(workspace['announcements']);
        final resources = listOfMaps(workspace['resources']);
        final filteredMeetings = meetings.where((meeting) {
          final status = _meetingStatusLabel(meeting);
          final dateTime = _formatMeetingDateTime(context, meeting);
          return _matchesSearch(meeting, [
                'title',
                'subject',
                'description',
                'notes',
                'scheduled_at',
                'meeting_time',
                'start_at',
                'date',
                'status',
                'recording_status',
              ]) ||
              status.toLowerCase().contains(
                    _searchController.text.trim().toLowerCase(),
                  ) ||
              dateTime.toLowerCase().contains(
                    _searchController.text.trim().toLowerCase(),
                  );
        }).toList();
        final filteredAnnouncements = announcements.where((item) {
          return _matchesSearch(item, [
            'title',
            'subject',
            'body',
            'description',
            'created_at',
          ]);
        }).toList();
        final filteredResources = resources.where((item) {
          return _matchesSearch(item, [
            'title',
            'name',
            'description',
            'resource_link',
            'resourceLink',
            'url',
            'link',
            'resource_type',
          ]);
        }).toList();

        return AppScrollView(
          children: [
            const SectionTitle('More'),
            const SizedBox(height: 8),
            if (isTrainer && trainees.isNotEmpty) ...[
              DropdownButtonFormField<int>(
                value: _selectedTraineeId,
                decoration: const InputDecoration(labelText: 'Trainee'),
                items: trainees
                    .map(
                      (trainee) => DropdownMenuItem(
                        value: int.tryParse(
                            '${trainee['trainee_id'] ?? trainee['id']}'),
                        child: Text(
                          textOf(trainee, ['full_name', 'trainee_name'],
                              'Trainee'),
                        ),
                      ),
                    )
                    .toList(),
                onChanged: (value) {
                  setState(() => _selectedTraineeId = value);
                },
              ),
              const SizedBox(height: 12),
            ],
            SearchBar(
              controller: _searchController,
              hintText: 'Search meetings, resources, announcements...',
              leading: const Icon(Icons.search_rounded),
              onChanged: (_) => setState(() {}),
              trailing: [
                if (_searchController.text.trim().isNotEmpty)
                  IconButton(
                    tooltip: 'Clear',
                    onPressed: () {
                      _searchController.clear();
                      setState(() {});
                    },
                    icon: const Icon(Icons.close_rounded),
                  ),
              ],
            ),
            const SizedBox(height: 16),
            if (isTrainer) ...[
              const SectionTitle('Trainer Tools'),
              const SizedBox(height: 8),
              Wrap(
                spacing: 8,
                runSpacing: 8,
                children: [
                  FilledButton.icon(
                    onPressed: trainees.isEmpty
                        ? null
                        : () async {
                            await showModalBottomSheet<void>(
                              context: context,
                              showDragHandle: true,
                              isScrollControlled: true,
                              builder: (_) => Directionality(
                                textDirection: TextDirection.ltr,
                                child: CreateMeetingSheet(
                                  apiClient: apiClient,
                                  trainees: trainees,
                                ),
                              ),
                            );
                            _reload();
                          },
                    icon: const Icon(Icons.event_available_rounded),
                    label: const Text('Add Meeting'),
                  ),
                  FilledButton.icon(
                    onPressed: trainees.isEmpty
                        ? null
                        : () async {
                            await showModalBottomSheet<void>(
                              context: context,
                              showDragHandle: true,
                              isScrollControlled: true,
                              builder: (_) => Directionality(
                                textDirection: TextDirection.ltr,
                                child: CreateResourceSheet(
                                  apiClient: apiClient,
                                  trainees: trainees,
                                ),
                              ),
                            );
                            _reload();
                          },
                    icon: const Icon(Icons.folder_open_rounded),
                    label: const Text('Add Resource'),
                  ),
                  FilledButton.icon(
                    onPressed: trainees.isEmpty
                        ? null
                        : () async {
                            await showModalBottomSheet<void>(
                              context: context,
                              showDragHandle: true,
                              isScrollControlled: true,
                              builder: (_) => Directionality(
                                textDirection: TextDirection.ltr,
                                child: CreateAnnouncementSheet(
                                  apiClient: apiClient,
                                  trainees: trainees,
                                ),
                              ),
                            );
                            _reload();
                          },
                    icon: const Icon(Icons.campaign_rounded),
                    label: const Text('Post Announcement'),
                  ),
                ],
              ),
              const SizedBox(height: 16),
            ],
            const SectionTitle('Meetings'),
            const SizedBox(height: 8),
            if (filteredMeetings.isEmpty)
              const EmptyState(
                icon: Icons.event_busy_outlined,
                title: 'No meetings found',
                subtitle: 'Try another keyword or wait for scheduled meetings.',
              )
            else
              ...filteredMeetings.take(6).map(
                (meeting) {
                  final status = _meetingStatusLabel(meeting);
                  final title = _meetingDisplayTitle(context, meeting);
                  final subtitle = [
                    _formatMeetingDateTime(context, meeting),
                    textOf(meeting, ['description', 'notes'], ''),
                  ].where((part) => part.trim().isNotEmpty).join('\n');
                  return Card(
                    child: ListTile(
                      leading: const Icon(Icons.video_call_rounded),
                      title: Text(title),
                      subtitle: Text(subtitle),
                      isThreeLine: subtitle.contains('\n'),
                      onTap: () => _joinMeetingInApp(context, meeting),
                      trailing: isTrainer
                          ? PopupMenuButton<String>(
                              onSelected: (value) async {
                                if (value == 'edit') {
                                  await _showEditMeetingSheet(meeting);
                                } else if (value == 'delete') {
                                  final ok =
                                      await _confirmDelete(context, 'meeting');
                                  if (!ok) return;
                                  final id = _idOf(meeting);
                                  if (id == null) return;
                                  await apiClient
                                      .delete('/training/meetings/$id');
                                  _reload();
                                }
                              },
                              itemBuilder: (_) => const [
                                PopupMenuItem(
                                    value: 'edit', child: Text('Edit')),
                                PopupMenuItem(
                                    value: 'delete', child: Text('Delete')),
                              ],
                              child: Chip(
                                label: Text(status),
                                labelStyle: TextStyle(
                                  color: _meetingStatusColor(status),
                                  fontWeight: FontWeight.w700,
                                ),
                                side: BorderSide(
                                  color: _meetingStatusColor(status)
                                      .withOpacity(0.35),
                                ),
                                backgroundColor: _meetingStatusColor(status)
                                    .withOpacity(0.12),
                              ),
                            )
                          : Chip(
                              label: Text(status),
                              labelStyle: TextStyle(
                                color: _meetingStatusColor(status),
                                fontWeight: FontWeight.w700,
                              ),
                              side: BorderSide(
                                color: _meetingStatusColor(status).withOpacity(
                                  0.35,
                                ),
                              ),
                              backgroundColor:
                                  _meetingStatusColor(status).withOpacity(
                                0.12,
                              ),
                            ),
                    ),
                  );
                },
              ),
            const SizedBox(height: 16),
            const SectionTitle('Announcements'),
            const SizedBox(height: 8),
            if (filteredAnnouncements.isEmpty)
              const EmptyState(
                icon: Icons.campaign_outlined,
                title: 'No announcements found',
                subtitle: 'Try another keyword or wait for new updates.',
              )
            else
              ...filteredAnnouncements.take(6).map(
                    (item) => InfoTile(
                      icon: Icons.notifications_active_outlined,
                      title: textOf(item, ['title', 'subject'], 'Announcement'),
                      subtitle: textOf(item, ['body', 'description'], ''),
                      trailing: isTrainer
                          ? PopupMenuButton<String>(
                              onSelected: (value) async {
                                if (value == 'edit') {
                                  await _showEditAnnouncementSheet(item);
                                } else if (value == 'delete') {
                                  final ok = await _confirmDelete(
                                      context, 'announcement');
                                  if (!ok) return;
                                  final id = _idOf(item);
                                  if (id == null) return;
                                  await apiClient
                                      .delete('/training/announcements/$id');
                                  _reload();
                                }
                              },
                              itemBuilder: (_) => const [
                                PopupMenuItem(
                                    value: 'edit', child: Text('Edit')),
                                PopupMenuItem(
                                    value: 'delete', child: Text('Delete')),
                              ],
                            )
                          : null,
                    ),
                  ),
            const SizedBox(height: 16),
            const SectionTitle('Resources'),
            const SizedBox(height: 8),
            if (filteredResources.isEmpty)
              const EmptyState(
                icon: Icons.folder_open_outlined,
                title: 'No resources found',
                subtitle: 'Try another keyword or wait for new materials.',
              )
            else
              ...filteredResources.map(
                (item) => InfoTile(
                  icon: Icons.folder_rounded,
                  title: textOf(item, ['title', 'name'], 'Resource'),
                  subtitle: textOf(item, ['description', 'resource_link'], ''),
                  trailing: isTrainer
                      ? PopupMenuButton<String>(
                          onSelected: (value) async {
                            if (value == 'open') {
                              await _openResource(context, item);
                            } else if (value == 'edit') {
                              await _showEditResourceSheet(item);
                            } else if (value == 'delete') {
                              final ok =
                                  await _confirmDelete(context, 'resource');
                              if (!ok) return;
                              final id = _idOf(item);
                              if (id == null) return;
                              await apiClient.delete('/training/resources/$id');
                              _reload();
                            }
                          },
                          itemBuilder: (_) => const [
                            PopupMenuItem(value: 'open', child: Text('Open')),
                            PopupMenuItem(value: 'edit', child: Text('Edit')),
                            PopupMenuItem(
                                value: 'delete', child: Text('Delete')),
                          ],
                        )
                      : const Icon(Icons.download_rounded),
                  onTap: () => _openResource(context, item),
                ),
              ),
            const SizedBox(height: 16),
            const SectionTitle('System'),
            const SizedBox(height: 8),
            FeatureTile(
              icon: Icons.notifications_active_outlined,
              title: 'Push Notifications',
              subtitle: token.isEmpty
                  ? 'FCM token not generated yet on this device.'
                  : 'FCM token is available and ready.',
            ),
          ],
        );
      },
    );
  }
}

class CreateMeetingSheet extends StatefulWidget {
  const CreateMeetingSheet({
    required this.apiClient,
    required this.trainees,
    super.key,
  });

  final ApiClient apiClient;
  final List<Map<String, dynamic>> trainees;

  @override
  State<CreateMeetingSheet> createState() => _CreateMeetingSheetState();
}

class _CreateMeetingSheetState extends State<CreateMeetingSheet> {
  final _title = TextEditingController();
  final _description = TextEditingController();
  int? _traineeId;
  bool _saving = false;
  late DateTime _scheduledAt;

  @override
  void initState() {
    super.initState();
    _traineeId = int.tryParse(
      '${widget.trainees.first['trainee_id'] ?? widget.trainees.first['id']}',
    );
    _scheduledAt = DateTime.now().add(const Duration(days: 1));
  }

  @override
  void dispose() {
    _title.dispose();
    _description.dispose();
    super.dispose();
  }

  Future<void> _pickDate() async {
    final now = DateTime.now();
    final picked = await showDatePicker(
      context: context,
      initialDate: _scheduledAt.isBefore(now) ? now : _scheduledAt,
      firstDate: now,
      lastDate: now.add(const Duration(days: 365)),
    );
    if (picked == null || !mounted) return;
    setState(() {
      _scheduledAt = DateTime(
        picked.year,
        picked.month,
        picked.day,
        _scheduledAt.hour,
        _scheduledAt.minute,
      );
    });
  }

  Future<void> _pickTime() async {
    final picked = await showTimePicker(
      context: context,
      initialTime: TimeOfDay.fromDateTime(_scheduledAt),
    );
    if (picked == null || !mounted) return;
    setState(() {
      _scheduledAt = DateTime(
        _scheduledAt.year,
        _scheduledAt.month,
        _scheduledAt.day,
        picked.hour,
        picked.minute,
      );
    });
  }

  Future<void> _save() async {
    if (_traineeId == null || _title.text.trim().isEmpty) return;
    setState(() => _saving = true);
    try {
      await widget.apiClient.post(
        '/training/meetings',
        body: {
          'traineeId': _traineeId,
          'scheduledAt': _scheduledAt.toIso8601String(),
          'durationMinutes': 30,
          'notes': '${_title.text.trim()} ${_description.text.trim()}'.trim(),
        },
      );
      if (mounted) Navigator.of(context).pop();
    } finally {
      if (mounted) setState(() => _saving = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: EdgeInsets.only(
        left: 16,
        right: 16,
        bottom: MediaQuery.viewInsetsOf(context).bottom + 16,
      ),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          const SectionTitle('New Meeting'),
          const SizedBox(height: 12),
          DropdownButtonFormField<int>(
            value: _traineeId,
            decoration: const InputDecoration(labelText: 'Trainee'),
            items: widget.trainees
                .map(
                  (trainee) => DropdownMenuItem(
                    value: int.tryParse(
                      '${trainee['trainee_id'] ?? trainee['id']}',
                    ),
                    child: Text(
                      textOf(trainee, ['full_name', 'trainee_name'], 'Trainee'),
                    ),
                  ),
                )
                .toList(),
            onChanged: (value) => setState(() => _traineeId = value),
          ),
          const SizedBox(height: 10),
          TextField(
            controller: _title,
            decoration: const InputDecoration(labelText: 'Meeting Title'),
          ),
          const SizedBox(height: 10),
          TextField(
            controller: _description,
            maxLines: 3,
            decoration: const InputDecoration(labelText: 'Description'),
          ),
          const SizedBox(height: 10),
          Row(
            children: [
              Expanded(
                child: OutlinedButton.icon(
                  onPressed: _saving ? null : _pickDate,
                  icon: const Icon(Icons.calendar_today_rounded),
                  label: Text(
                    MaterialLocalizations.of(context)
                        .formatCompactDate(_scheduledAt),
                  ),
                ),
              ),
              const SizedBox(width: 8),
              Expanded(
                child: OutlinedButton.icon(
                  onPressed: _saving ? null : _pickTime,
                  icon: const Icon(Icons.access_time_rounded),
                  label: Text(
                    MaterialLocalizations.of(context).formatTimeOfDay(
                      TimeOfDay.fromDateTime(_scheduledAt),
                      alwaysUse24HourFormat: true,
                    ),
                  ),
                ),
              ),
            ],
          ),
          const SizedBox(height: 14),
          FilledButton.icon(
            onPressed: _saving ? null : _save,
            icon: const Icon(Icons.save_rounded),
            label: const Text('Save Meeting'),
          ),
        ],
      ),
    );
  }
}

class CreateResourceSheet extends StatefulWidget {
  const CreateResourceSheet({
    required this.apiClient,
    required this.trainees,
    super.key,
  });

  final ApiClient apiClient;
  final List<Map<String, dynamic>> trainees;

  @override
  State<CreateResourceSheet> createState() => _CreateResourceSheetState();
}

class _CreateResourceSheetState extends State<CreateResourceSheet> {
  final _title = TextEditingController();
  final _description = TextEditingController();
  final _link = TextEditingController();
  int? _traineeId;
  bool _saving = false;

  @override
  void initState() {
    super.initState();
    _traineeId = int.tryParse(
      '${widget.trainees.first['trainee_id'] ?? widget.trainees.first['id']}',
    );
  }

  @override
  void dispose() {
    _title.dispose();
    _description.dispose();
    _link.dispose();
    super.dispose();
  }

  Future<void> _save() async {
    if (_traineeId == null || _title.text.trim().isEmpty) return;
    setState(() => _saving = true);
    try {
      await widget.apiClient.post(
        '/training/resources',
        body: {
          'traineeId': _traineeId,
          'title': _title.text.trim(),
          'description': _description.text.trim(),
          'resourceLink': _link.text.trim(),
          'resourceType': 'link',
        },
      );
      if (mounted) Navigator.of(context).pop();
    } finally {
      if (mounted) setState(() => _saving = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: EdgeInsets.only(
        left: 16,
        right: 16,
        bottom: MediaQuery.viewInsetsOf(context).bottom + 16,
      ),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          const SectionTitle('New Resource'),
          const SizedBox(height: 12),
          DropdownButtonFormField<int>(
            value: _traineeId,
            decoration: const InputDecoration(labelText: 'Trainee'),
            items: widget.trainees
                .map(
                  (trainee) => DropdownMenuItem(
                    value: int.tryParse(
                      '${trainee['trainee_id'] ?? trainee['id']}',
                    ),
                    child: Text(
                      textOf(trainee, ['full_name', 'trainee_name'], 'Trainee'),
                    ),
                  ),
                )
                .toList(),
            onChanged: (value) => setState(() => _traineeId = value),
          ),
          const SizedBox(height: 10),
          TextField(
            controller: _title,
            decoration: const InputDecoration(labelText: 'Resource Title'),
          ),
          const SizedBox(height: 10),
          TextField(
            controller: _description,
            maxLines: 3,
            decoration: const InputDecoration(labelText: 'Description'),
          ),
          const SizedBox(height: 10),
          TextField(
            controller: _link,
            decoration: const InputDecoration(labelText: 'Link (optional)'),
          ),
          const SizedBox(height: 14),
          FilledButton.icon(
            onPressed: _saving ? null : _save,
            icon: const Icon(Icons.save_rounded),
            label: const Text('Save Resource'),
          ),
        ],
      ),
    );
  }
}

class CreateAnnouncementSheet extends StatefulWidget {
  const CreateAnnouncementSheet({
    required this.apiClient,
    required this.trainees,
    super.key,
  });

  final ApiClient apiClient;
  final List<Map<String, dynamic>> trainees;

  @override
  State<CreateAnnouncementSheet> createState() =>
      _CreateAnnouncementSheetState();
}

class _CreateAnnouncementSheetState extends State<CreateAnnouncementSheet> {
  final _title = TextEditingController();
  final _body = TextEditingController();
  int? _traineeId;
  bool _saving = false;

  @override
  void initState() {
    super.initState();
    _traineeId = int.tryParse(
      '${widget.trainees.first['trainee_id'] ?? widget.trainees.first['id']}',
    );
  }

  @override
  void dispose() {
    _title.dispose();
    _body.dispose();
    super.dispose();
  }

  Future<void> _save() async {
    if (_traineeId == null || _title.text.trim().isEmpty) return;
    setState(() => _saving = true);
    try {
      await widget.apiClient.post(
        '/training/announcements',
        body: {
          'traineeId': _traineeId,
          'title': _title.text.trim(),
          'body': _body.text.trim(),
        },
      );
      if (mounted) Navigator.of(context).pop();
    } finally {
      if (mounted) setState(() => _saving = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: EdgeInsets.only(
        left: 16,
        right: 16,
        bottom: MediaQuery.viewInsetsOf(context).bottom + 16,
      ),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          const SectionTitle('New Announcement'),
          const SizedBox(height: 12),
          DropdownButtonFormField<int>(
            value: _traineeId,
            decoration: const InputDecoration(labelText: 'Trainee'),
            items: widget.trainees
                .map(
                  (trainee) => DropdownMenuItem(
                    value: int.tryParse(
                      '${trainee['trainee_id'] ?? trainee['id']}',
                    ),
                    child: Text(
                      textOf(trainee, ['full_name', 'trainee_name'], 'Trainee'),
                    ),
                  ),
                )
                .toList(),
            onChanged: (value) => setState(() => _traineeId = value),
          ),
          const SizedBox(height: 10),
          TextField(
            controller: _title,
            decoration: const InputDecoration(labelText: 'Title'),
          ),
          const SizedBox(height: 10),
          TextField(
            controller: _body,
            maxLines: 4,
            decoration: const InputDecoration(labelText: 'Body'),
          ),
          const SizedBox(height: 14),
          FilledButton.icon(
            onPressed: _saving ? null : _save,
            icon: const Icon(Icons.send_rounded),
            label: const Text('Post'),
          ),
        ],
      ),
    );
  }
}

class ApiFutureView<T> extends StatelessWidget {
  const ApiFutureView({
    required this.future,
    required this.builder,
    super.key,
  });

  final Future<T> future;
  final Widget Function(BuildContext context, T data) builder;

  @override
  Widget build(BuildContext context) {
    return FutureBuilder<T>(
      future: future,
      builder: (context, snapshot) {
        if (snapshot.connectionState != ConnectionState.done) {
          return const LoadingScreen(message: 'Loading data...');
        }
        if (snapshot.hasError) {
          return AppScrollView(
            children: [
              ErrorBanner(message: '${snapshot.error}'),
              const SizedBox(height: 12),
              const Text(
                  'Ensure the server is running and API_BASE_URL is correct.'),
            ],
          );
        }
        return builder(context, snapshot.data as T);
      },
    );
  }
}

class SummaryCard extends StatelessWidget {
  const SummaryCard({
    required this.title,
    required this.lines,
    super.key,
  });

  final String title;
  final List<String> lines;

  @override
  Widget build(BuildContext context) {
    return Container(
      width: double.infinity,
      padding: const EdgeInsets.all(18),
      decoration: BoxDecoration(
        color: Theme.of(context).colorScheme.primary,
        borderRadius: BorderRadius.circular(12),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(
            title,
            style: Theme.of(context).textTheme.titleLarge?.copyWith(
                  color: Colors.white,
                  fontWeight: FontWeight.w900,
                ),
          ),
          const SizedBox(height: 10),
          ...lines.map(
            (line) => Padding(
              padding: const EdgeInsets.only(top: 6),
              child: Row(
                children: [
                  const Icon(
                    Icons.check_circle_rounded,
                    color: Colors.white,
                    size: 18,
                  ),
                  const SizedBox(width: 8),
                  Expanded(
                    child: Text(
                      line,
                      style: const TextStyle(color: Colors.white),
                    ),
                  ),
                ],
              ),
            ),
          ),
        ],
      ),
    );
  }
}

class SummaryStat extends StatelessWidget {
  const SummaryStat({
    required this.label,
    required this.value,
    super.key,
  });

  final String label;
  final String value;

  @override
  Widget build(BuildContext context) {
    return Card(
      child: Padding(
        padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 10),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(
              value,
              style: Theme.of(context)
                  .textTheme
                  .titleMedium
                  ?.copyWith(fontWeight: FontWeight.w800),
            ),
            const SizedBox(height: 2),
            Text(label),
          ],
        ),
      ),
    );
  }
}

class QuickActions extends StatelessWidget {
  const QuickActions({
    required this.isTrainer,
    required this.onNavigate,
    super.key,
  });

  final bool isTrainer;
  final ValueChanged<int> onNavigate;

  @override
  Widget build(BuildContext context) {
    if (isTrainer) {
      return Wrap(
        spacing: 8,
        runSpacing: 8,
        children: [
          ActionChipButton(
            icon: Icons.add_task_rounded,
            label: 'Assign Task',
            onPressed: () => onNavigate(2),
          ),
          ActionChipButton(
            icon: Icons.chat_rounded,
            label: 'Open Chat',
            onPressed: () => onNavigate(1),
          ),
          ActionChipButton(
            icon: Icons.folder_open_rounded,
            label: 'Resources',
            onPressed: () => onNavigate(3),
          ),
        ],
      );
    }

    return Wrap(
      spacing: 8,
      runSpacing: 8,
      children: [
        ActionChipButton(
          icon: Icons.task_alt_rounded,
          label: 'My Tasks',
          onPressed: () => onNavigate(2),
        ),
        ActionChipButton(
          icon: Icons.chat_rounded,
          label: 'Trainer Chat',
          onPressed: () => onNavigate(1),
        ),
        ActionChipButton(
          icon: Icons.video_call_rounded,
          label: 'Meetings',
          onPressed: () => onNavigate(3),
        ),
        ActionChipButton(
          icon: Icons.menu_book_rounded,
          label: 'Resources',
          onPressed: () => onNavigate(3),
        ),
      ],
    );
  }
}

class ActionChipButton extends StatelessWidget {
  const ActionChipButton({
    required this.icon,
    required this.label,
    required this.onPressed,
    super.key,
  });

  final IconData icon;
  final String label;
  final VoidCallback onPressed;

  @override
  Widget build(BuildContext context) {
    return ActionChip(
      avatar: Icon(icon, size: 18),
      label: Text(label),
      onPressed: onPressed,
    );
  }
}

class StatCard extends StatelessWidget {
  const StatCard({
    required this.icon,
    required this.label,
    required this.value,
    super.key,
  });

  final IconData icon;
  final String label;
  final String value;

  @override
  Widget build(BuildContext context) {
    return Card(
      child: Padding(
        padding: const EdgeInsets.all(12),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          mainAxisAlignment: MainAxisAlignment.spaceBetween,
          children: [
            Icon(icon, color: Theme.of(context).colorScheme.primary),
            Text(
              value,
              style: Theme.of(context)
                  .textTheme
                  .titleLarge
                  ?.copyWith(fontWeight: FontWeight.w900),
            ),
            Text(label, overflow: TextOverflow.ellipsis),
          ],
        ),
      ),
    );
  }
}

class InfoTile extends StatelessWidget {
  const InfoTile({
    required this.icon,
    required this.title,
    required this.subtitle,
    this.trailing,
    this.onTap,
    super.key,
  });

  final IconData icon;
  final String title;
  final String subtitle;
  final Widget? trailing;
  final VoidCallback? onTap;

  @override
  Widget build(BuildContext context) {
    return Card(
      margin: const EdgeInsets.only(bottom: 8),
      child: ListTile(
        leading: Icon(icon, color: Theme.of(context).colorScheme.primary),
        title: Text(title),
        subtitle: subtitle.isEmpty ? null : Text(subtitle),
        trailing: trailing,
        onTap: onTap,
      ),
    );
  }
}

class FeatureTile extends StatelessWidget {
  const FeatureTile({
    required this.icon,
    required this.title,
    required this.subtitle,
    super.key,
  });

  final IconData icon;
  final String title;
  final String subtitle;

  @override
  Widget build(BuildContext context) {
    return Card(
      margin: const EdgeInsets.only(bottom: 8),
      child: ListTile(
        leading: Icon(icon, color: Theme.of(context).colorScheme.primary),
        title: Text(title),
        subtitle: Text(subtitle),
        trailing: const Icon(Icons.chevron_left_rounded),
      ),
    );
  }
}

class PresenceAvatar extends StatelessWidget {
  const PresenceAvatar({
    required this.name,
    required this.online,
    super.key,
  });

  final String name;
  final bool online;

  @override
  Widget build(BuildContext context) {
    return Stack(
      clipBehavior: Clip.none,
      children: [
        CircleAvatar(child: Text(name.isEmpty ? 'U' : name[0])),
        Positioned(
          bottom: 0,
          right: -1,
          child: CircleAvatar(
            radius: 5,
            backgroundColor: online ? Colors.green : Colors.grey,
          ),
        ),
      ],
    );
  }
}

class EmptyState extends StatelessWidget {
  const EmptyState({
    required this.icon,
    required this.title,
    required this.subtitle,
    super.key,
  });

  final IconData icon;
  final String title;
  final String subtitle;

  @override
  Widget build(BuildContext context) {
    return Center(
      child: Padding(
        padding: const EdgeInsets.all(24),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            Icon(icon, size: 44, color: Theme.of(context).colorScheme.primary),
            const SizedBox(height: 10),
            Text(
              title,
              textAlign: TextAlign.center,
              style: Theme.of(context)
                  .textTheme
                  .titleMedium
                  ?.copyWith(fontWeight: FontWeight.w800),
            ),
            const SizedBox(height: 4),
            Text(subtitle, textAlign: TextAlign.center),
          ],
        ),
      ),
    );
  }
}

class ErrorBanner extends StatelessWidget {
  const ErrorBanner({required this.message, super.key});

  final String message;

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.all(12),
      decoration: BoxDecoration(
        color: Theme.of(context).colorScheme.errorContainer,
        borderRadius: BorderRadius.circular(8),
      ),
      child: Text(
        message,
        style: TextStyle(color: Theme.of(context).colorScheme.onErrorContainer),
      ),
    );
  }
}

class SectionTitle extends StatelessWidget {
  const SectionTitle(this.title, {super.key});

  final String title;

  @override
  Widget build(BuildContext context) {
    return Text(
      title,
      style: Theme.of(context)
          .textTheme
          .titleMedium
          ?.copyWith(fontWeight: FontWeight.w900),
    );
  }
}

class LoadingScreen extends StatelessWidget {
  const LoadingScreen({required this.message, super.key});

  final String message;

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      body: Center(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            const CircularProgressIndicator(),
            const SizedBox(height: 12),
            Text(message),
          ],
        ),
      ),
    );
  }
}

class AppScrollView extends StatelessWidget {
  const AppScrollView({required this.children, super.key});

  final List<Widget> children;

  @override
  Widget build(BuildContext context) {
    return ListView(
      padding: const EdgeInsets.fromLTRB(16, 12, 16, 96),
      children: children,
    );
  }
}

List<Map<String, dynamic>> listOfMaps(dynamic value) {
  if (value is List) {
    return value
        .whereType<Map>()
        .map((item) => Map<String, dynamic>.from(item))
        .toList();
  }
  return const [];
}

Map<String, dynamic> mapOf(dynamic value) {
  if (value is Map) return Map<String, dynamic>.from(value);
  return const {};
}

String textOf(
  Map<String, dynamic> item,
  List<String> keys,
  String fallback,
) {
  for (final key in keys) {
    final value = item[key];
    if (value != null && '$value'.trim().isNotEmpty) return '$value';
  }
  return fallback;
}

String cleanDisplayName(String value) {
  final trimmed = value.trim();
  if (trimmed.isEmpty) return trimmed;
  return trimmed.replaceFirst(
    RegExp(r'^\s*formal\s+(trainer|trainee)\s+', caseSensitive: false),
    '',
  );
}

bool truthy(dynamic value) {
  return value == true || value == 1 || '$value'.toLowerCase() == 'true';
}

String _lastSeenLabel(dynamic value) {
  final raw = '$value'.trim();
  if (raw.isEmpty || raw == 'null') return 'Offline';
  final parsed = DateTime.tryParse(raw);
  if (parsed == null) return 'Offline';
  final diff = DateTime.now().difference(parsed.toLocal());
  if (diff.inSeconds < 60) return 'Last seen just now';
  if (diff.inMinutes < 60) return 'Last seen ${diff.inMinutes}m ago';
  if (diff.inHours < 24) return 'Last seen ${diff.inHours}h ago';
  return 'Last seen ${diff.inDays}d ago';
}
