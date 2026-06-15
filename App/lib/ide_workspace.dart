import 'dart:async';
import 'dart:convert';
import 'dart:io';

import 'package:code_text_field/code_text_field.dart';
import 'package:file_picker/file_picker.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:highlight/highlight_core.dart' as highlight;
import 'package:highlight/languages/cpp.dart';
import 'package:highlight/languages/cs.dart';
import 'package:highlight/languages/css.dart';
import 'package:highlight/languages/dart.dart';
import 'package:highlight/languages/go.dart';
import 'package:highlight/languages/java.dart';
import 'package:highlight/languages/javascript.dart';
import 'package:highlight/languages/json.dart';
import 'package:highlight/languages/kotlin.dart';
import 'package:highlight/languages/php.dart';
import 'package:highlight/languages/python.dart';
import 'package:highlight/languages/ruby.dart';
import 'package:highlight/languages/rust.dart';
import 'package:highlight/languages/sql.dart';
import 'package:highlight/languages/swift.dart';
import 'package:highlight/languages/typescript.dart';
import 'package:highlight/languages/verilog.dart';
import 'package:highlight/languages/vhdl.dart';
import 'package:highlight/languages/xml.dart';
import 'package:highlight/languages/yaml.dart';
import 'package:http/http.dart' as http;
import 'package:shared_preferences/shared_preferences.dart';
import 'package:url_launcher/url_launcher.dart';

class IdeWorkspaceTab extends StatefulWidget {
  const IdeWorkspaceTab({
    super.key,
    this.apiBaseUrl,
    this.token,
    this.traineeId,
    this.currentUserRole,
    this.partnerName,
    this.onAssistantContextChanged,
  });

  final String? apiBaseUrl;
  final String? token;
  final int? traineeId;
  final String? currentUserRole;
  final String? partnerName;
  final ValueChanged<Map<String, dynamic>>? onAssistantContextChanged;

  @override
  State<IdeWorkspaceTab> createState() => _IdeWorkspaceTabState();
}

class _IdeWorkspaceTabState extends State<IdeWorkspaceTab>
    with AutomaticKeepAliveClientMixin<IdeWorkspaceTab> {
  static const String _terminalHistoryStorageKey = 'ide_terminal_history_v1';
  String? _workspacePath;
  List<IdeNode> _nodes = [];
  List<OpenEditorFile> _openFiles = [];
  String? _activeFilePath;
  String? _explorerSelectionPath;
  final _projectSearchController = TextEditingController();
  final _projectSearchFocusNode = FocusNode();
  final _contentSearchController = TextEditingController();
  bool _loadingTree = false;
  bool _searchingFileContents = false;
  String _activePanel = 'explorer';
  bool _showWorkbenchPanel = true;
  bool _showTerminal = true;
  double _workbenchWidth = 250;
  double _terminalHeight = 220;
  double _lastTerminalHeight = 220;
  bool _terminalExpanded = false;
  int _terminalSeed = 1;
  List<TerminalSession> _terminals = [];
  int? _activeTerminalId;
  List<String> _savedTerminalHistory = [];
  List<ProjectSearchResult> _contentSearchResults = [];
  final Set<String> _installedExtensions = {
    'git-tools',
    'javascript-pack',
    'python-pack',
    'live-server',
  };
  Map<String, dynamic>? _sharedProject;
  List<dynamic> _recentProjects = [];
  bool _loadingRecentProjects = false;
  bool _syncingSharedProject = false;
  bool _autoOpeningRecentProject = false;
  bool _shareWithCompanyTrainers = false;
  String? _sharedProjectNotice;
  final Map<String, Timer> _serverSyncTimers = {};
  Timer? _assistantContextTimer;
  HttpServer? _previewServer;
  StreamSubscription<FileSystemEvent>? _previewWatcher;
  String? _previewBaseUrl;
  String? _previewFilePath;
  int _previewVersion = 0;

  static const int _maxSharedProjectFiles = 250;
  static const int _maxSharedFileBytes = 300 * 1024;

  OpenEditorFile? get _activeFile {
    if (_activeFilePath == null) return null;
    for (final file in _openFiles) {
      if (file.path == _activeFilePath) return file;
    }
    return null;
  }

  List<IdeNode> get _searchMatches {
    final query = _projectSearchController.text.trim().toLowerCase();
    if (query.isEmpty) return const [];
    return _flattenFiles(_nodes)
        .where((item) => item.name.toLowerCase().contains(query))
        .toList();
  }

  TerminalSession? get _activeTerminal {
    if (_activeTerminalId == null) return null;
    for (final session in _terminals) {
      if (session.id == _activeTerminalId) return session;
    }
    return null;
  }

  bool get _hasSharedProjectContext =>
      (widget.apiBaseUrl?.trim().isNotEmpty ?? false) &&
      (widget.token?.trim().isNotEmpty ?? false) &&
      widget.traineeId != null;

  bool get _liveServerEnabled => _installedExtensions.contains('live-server');

  bool get _isDark => Theme.of(context).brightness == Brightness.dark;

  Color get _codeHeaderBackground =>
      _isDark ? const Color(0xFF1F2937) : const Color(0xFFF8FAFC);
  Color get _codeHeaderBorder =>
      _isDark ? const Color(0xFF243244) : const Color(0xFFD8E1EE);
  Color get _codeToolbarButtonBackground =>
      _isDark ? const Color(0xFF2B3547) : const Color(0xFFFFFFFF);
  Color get _codeToolbarButtonBorder =>
      _isDark ? const Color(0xFF3A475D) : const Color(0xFFD1DBEA);
  Color get _codeToolbarButtonText =>
      _isDark ? const Color(0xFFE5EEF9) : const Color(0xFF233044);
  Color get _activityRailBackground =>
      _isDark ? const Color(0xFF111827) : const Color(0xFFF1F5F9);
  Color get _panelBackground =>
      _isDark ? const Color(0xFF0F172A) : const Color(0xFFFFFFFF);
  Color get _panelBorder =>
      _isDark ? const Color(0xFF243244) : const Color(0xFFD8E1EE);
  Color get _tabStripBackground =>
      _isDark ? const Color(0xFF111827) : const Color(0xFFF3F6FB);
  Color get _editorShellBackground =>
      _isDark ? const Color(0xFF0F172A) : const Color(0xFFFCFDFE);
  Color get _editorBackground =>
      _isDark ? const Color(0xFF0B1220) : const Color(0xFFFFFFFF);
  Color get _lineNumberBackground =>
      _isDark ? const Color(0xFF111827) : const Color(0xFFF5F7FB);
  Color get _terminalBackground =>
      _isDark ? const Color(0xFF020617) : const Color(0xFFF8FAFC);
  Color get _terminalHeaderBackground =>
      _isDark ? const Color(0xFF2B313B) : const Color(0xFFFFFFFF);
  Color get _terminalChipBackground =>
      _isDark ? const Color(0xFF253041) : const Color(0xFFE9EEF7);
  Color get _textPrimary =>
      _isDark ? const Color(0xFFE5EEF9) : const Color(0xFF1E293B);
  Color get _textMuted =>
      _isDark ? const Color(0xFF94A3B8) : const Color(0xFF64748B);
  Color get _accent =>
      _isDark ? const Color(0xFF60A5FA) : const Color(0xFF3B82F6);
  Color get _accentStrong =>
      _isDark ? const Color(0xFF1D4ED8) : const Color(0xFFDCEAFE);
  Color get _cursorColor =>
      _isDark ? const Color(0xFF93C5FD) : const Color(0xFF2563EB);
  Color get _selectionColor =>
      _isDark ? const Color(0x663B82F6) : const Color(0x334F8CFF);
  Color get _selectionHandleColor =>
      _isDark ? const Color(0xFF60A5FA) : const Color(0xFF3B82F6);

  Map<String, TextStyle> get _editorTheme =>
      _isDark ? _darkEditorTheme : _lightEditorTheme;

  void _setExplorerSelection(String? path) {
    final normalized = path == null ? null : _normalizeTerminalPath(path);
    setState(() {
      _explorerSelectionPath = normalized;
    });
  }

  bool _isSelectedExplorerPath(String path) {
    if (_explorerSelectionPath == null) return false;
    return _normalizeTerminalPath(path) == _explorerSelectionPath;
  }

  String _defaultRelativeCreationPrefix() {
    final workspacePath = _workspacePath;
    if (workspacePath == null || _explorerSelectionPath == null) {
      return '';
    }

    final selectedPath = _explorerSelectionPath!;
    final entityType = FileSystemEntity.typeSync(selectedPath);
    String? targetDirectory;
    if (entityType == FileSystemEntityType.directory) {
      targetDirectory = selectedPath;
    } else if (entityType == FileSystemEntityType.file) {
      targetDirectory = File(selectedPath).parent.path;
    }

    if (targetDirectory == null) return '';
    final rootPath = _normalizeTerminalPath(workspacePath);
    final normalizedTarget = _normalizeTerminalPath(targetDirectory);
    if (!normalizedTarget.startsWith(rootPath)) return '';

    final relativePath = _relativeSharedPath(rootPath, normalizedTarget);
    if (relativePath.isEmpty) return '';
    return '$relativePath/';
  }

  int? get _activeServerProjectId {
    final raw = _sharedProject?['id'];
    return raw is int ? raw : int.tryParse('$raw');
  }

  String _clipAssistantContextText(String text, {int maxLength = 24000}) {
    if (text.length <= maxLength) {
      return text;
    }
    return text.substring(0, maxLength);
  }

  Map<String, dynamic> _buildAssistantContextPayload() {
    final activeFile = _activeFile;
    final workspacePath = _workspacePath;
    final normalizedWorkspace =
        workspacePath == null ? null : _normalizeTerminalPath(workspacePath);
    final activeRelativePath = activeFile == null || normalizedWorkspace == null
        ? null
        : _relativeSharedPath(normalizedWorkspace, activeFile.path);
    final workspaceFiles = normalizedWorkspace == null
        ? const <String>[]
        : _flattenFiles(_nodes)
            .take(200)
            .map((node) => _relativeSharedPath(normalizedWorkspace, node.path))
            .where((path) => path.isNotEmpty)
            .toList();

    return {
      'workspacePath': workspacePath,
      'projectName':
          '${_sharedProject?['name'] ?? (workspacePath == null ? '' : workspacePath.split(Platform.pathSeparator).last)}'
              .trim(),
      'serverProjectId': _activeServerProjectId,
      'activeFilePath': activeFile?.path,
      'activeRelativePath': activeRelativePath,
      'activeFileName': activeFile?.name,
      'activeLanguage':
          activeFile == null ? null : _languageIdForPath(activeFile.path),
      'activeContent': activeFile == null
          ? null
          : _clipAssistantContextText(activeFile.controller.text),
      'openFiles': _openFiles
          .take(12)
          .map((file) => {
                'path': file.path,
                'name': file.name,
                'language': _languageIdForPath(file.path),
              })
          .toList(),
      'workspaceFiles': workspaceFiles,
    };
  }

  void _emitAssistantContextNow() {
    final callback = widget.onAssistantContextChanged;
    if (callback == null) {
      return;
    }
    callback(_buildAssistantContextPayload());
  }

  void _scheduleAssistantContextEmit() {
    _assistantContextTimer?.cancel();
    _assistantContextTimer = Timer(const Duration(milliseconds: 180), () {
      if (!mounted) {
        return;
      }
      _emitAssistantContextNow();
    });
  }

  static const List<String> _terminalCommands = [
    'cd',
    'clear',
    'cls',
    'code',
    'copy',
    'del',
    'dir',
    'dart',
    'echo',
    'explorer',
    'flutter',
    'git',
    'ls',
    'mkdir',
    'move',
    'node',
    'npm',
    'npx',
    'pip',
    'pnpm',
    'powershell',
    'pwd',
    'python',
    'rename',
    'rm',
    'rmdir',
    'start',
    'type',
  ];

  static const Set<String> _pathAwareCommands = {
    'cd',
    'cat',
    'code',
    'copy',
    'del',
    'dir',
    'explorer',
    'git',
    'ls',
    'mkdir',
    'move',
    'rename',
    'rm',
    'rmdir',
    'start',
    'type',
  };

  void _scrollTerminalToBottom([TerminalSession? session]) {
    final target = session ?? _activeTerminal;
    if (target == null) return;
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (!mounted || !target.scrollController.hasClients) return;
      target.scrollController
          .jumpTo(target.scrollController.position.maxScrollExtent);
    });
  }

  void _clearTerminalSuggestions(TerminalSession session) {
    session.suggestions = const [];
    session.highlightedSuggestionIndex = 0;
  }

  void _updateTerminalSuggestions(TerminalSession session, [String? rawText]) {
    if (!session.focusNode.hasFocus) {
      setState(() => _clearTerminalSuggestions(session));
      return;
    }
    final text = rawText ?? session.commandController.text;
    final suggestions = _buildTerminalSuggestions(session, text);
    setState(() {
      session.suggestions = suggestions;
      session.highlightedSuggestionIndex = suggestions.isEmpty
          ? 0
          : (session.lastCompletionText == text &&
                  session.suggestions.isNotEmpty
              ? session.highlightedSuggestionIndex
                  .clamp(0, suggestions.length - 1)
              : suggestions.length - 1);
      session.lastCompletionText = text;
    });
  }

  void _moveTerminalHistory(TerminalSession session, int delta) {
    if (session.commandHistory.isEmpty) return;

    if (session.historyIndex == null) {
      session.historyDraft = session.commandController.text;
      session.historyIndex = session.commandHistory.length;
    }

    final nextIndex =
        (session.historyIndex! + delta).clamp(0, session.commandHistory.length);
    final nextText = nextIndex == session.commandHistory.length
        ? session.historyDraft
        : session.commandHistory[nextIndex];

    session.historyIndex = nextIndex;
    session.commandController.value = TextEditingValue(
      text: nextText,
      selection: TextSelection.collapsed(offset: nextText.length),
    );
    _clearTerminalSuggestions(session);
    session.focusNode.requestFocus();
  }

  Future<void> _showTerminalHistoryDialog(TerminalSession session) async {
    if (session.commandHistory.isEmpty) return;

    final selected = await showDialog<String>(
      context: context,
      builder: (context) => Dialog(
        backgroundColor: const Color(0xFF1F2937),
        child: ConstrainedBox(
          constraints: const BoxConstraints(maxWidth: 640, maxHeight: 420),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              Container(
                width: double.infinity,
                padding:
                    const EdgeInsets.symmetric(horizontal: 14, vertical: 12),
                decoration: const BoxDecoration(
                  border: Border(bottom: BorderSide(color: Color(0xFF334155))),
                ),
                child: const Text(
                  'Command History',
                  style: TextStyle(
                    color: Color(0xFFE5EEF9),
                    fontWeight: FontWeight.w700,
                  ),
                ),
              ),
              Expanded(
                child: ListView.builder(
                  itemCount: session.commandHistory.length,
                  itemBuilder: (context, index) {
                    final command = session.commandHistory[
                        session.commandHistory.length - 1 - index];
                    return ListTile(
                      dense: true,
                      title: Text(
                        command,
                        style: const TextStyle(
                          color: Color(0xFFE5EEF9),
                          fontFamily: 'Consolas',
                        ),
                      ),
                      onTap: () => Navigator.of(context).pop(command),
                    );
                  },
                ),
              ),
            ],
          ),
        ),
      ),
    );

    if (!mounted || selected == null) return;
    session.commandController.value = TextEditingValue(
      text: selected,
      selection: TextSelection.collapsed(offset: selected.length),
    );
    _clearTerminalSuggestions(session);
    session.historyIndex = null;
    session.historyDraft = '';
    session.focusNode.requestFocus();
  }

  void _applySuggestion(
      TerminalSession session, TerminalSuggestion suggestion) {
    final value = session.commandController.value;
    final nextText = value.text.replaceRange(
      suggestion.replaceStart,
      suggestion.replaceEnd,
      suggestion.insertText,
    );
    session.commandController.value = TextEditingValue(
      text: nextText,
      selection: TextSelection.collapsed(
        offset: suggestion.replaceStart + suggestion.insertText.length,
      ),
    );
    _clearTerminalSuggestions(session);
    session.focusNode.requestFocus();
    _scrollTerminalToBottom(session);
  }

  void _handleTerminalTab(TerminalSession session) {
    final suggestions =
        _buildTerminalSuggestions(session, session.commandController.text);
    if (suggestions.isEmpty) return;

    final currentText = session.commandController.text;
    final currentToken = suggestions.first.currentToken;
    final common = _longestCommonPrefix(
      suggestions.map((item) => item.insertText).toList(),
    );

    if (suggestions.length > 1 && common.length > currentToken.length) {
      _applySuggestion(
        session,
        suggestions.first.copyWith(insertText: common),
      );
      return;
    }

    final nextIndex = session.lastCompletionText == currentText &&
            session.suggestions.isNotEmpty
        ? (session.highlightedSuggestionIndex - 1 + suggestions.length) %
            suggestions.length
        : suggestions.length - 1;

    setState(() {
      session.suggestions = suggestions;
      session.highlightedSuggestionIndex = nextIndex;
      session.lastCompletionText = currentText;
    });
    _applySuggestion(session, suggestions[nextIndex]);
  }

  List<TerminalSuggestion> _buildTerminalSuggestions(
      TerminalSession session, String input) {
    final selection = session.commandController.selection;
    final cursor = selection.isValid ? selection.baseOffset : input.length;
    final context = _terminalInputContext(input, cursor);
    if (context == null) return const [];

    if (context.beforeToken.trim().isEmpty) {
      return _buildCommandSuggestions(context);
    }

    final command = context.command.toLowerCase();
    if (_pathAwareCommands.contains(command) || context.looksLikePath) {
      final pathSuggestions = _buildPathSuggestions(session, context);
      if (pathSuggestions.isNotEmpty) return pathSuggestions;
    }

    if (context.beforeToken.trim().isEmpty || !input.trim().contains(' ')) {
      return _buildCommandSuggestions(context);
    }
    return const [];
  }

  List<TerminalSuggestion> _buildCommandSuggestions(
      _TerminalInputContext context) {
    final query = context.currentToken.toLowerCase();
    return _terminalCommands
        .where((command) => command.startsWith(query))
        .take(8)
        .map(
          (command) => TerminalSuggestion(
            label: command,
            detail: 'command',
            insertText: command,
            replaceStart: context.tokenStart,
            replaceEnd: context.tokenEnd,
            currentToken: context.currentToken,
          ),
        )
        .toList();
  }

  List<TerminalSuggestion> _buildPathSuggestions(
    TerminalSession session,
    _TerminalInputContext context,
  ) {
    final rawToken = context.currentToken;
    final hasQuote = rawToken.startsWith('"');
    final normalizedToken = rawToken.replaceAll('"', '');
    final preferredSeparator =
        rawToken.contains('/') ? '/' : Platform.pathSeparator;
    final lastSlash = normalizedToken.lastIndexOf('/');
    final lastBackslash = normalizedToken.lastIndexOf('\\');
    final splitIndex = lastSlash > lastBackslash ? lastSlash : lastBackslash;
    final typedParent =
        splitIndex >= 0 ? normalizedToken.substring(0, splitIndex + 1) : '';
    final typedFragment = splitIndex >= 0
        ? normalizedToken.substring(splitIndex + 1)
        : normalizedToken;

    final baseDirectory = _resolveTerminalPath(
      session.lastCwd,
      typedParent.isEmpty ? '.' : typedParent,
    );
    final directory = Directory(baseDirectory);
    if (!directory.existsSync()) return const [];

    final entries = directory.listSync(followLinks: false).where((entity) {
      final name = entity.uri.pathSegments.isNotEmpty
          ? entity.uri.pathSegments.lastWhere((segment) => segment.isNotEmpty)
          : entity.path.split(Platform.pathSeparator).last;
      return name.toLowerCase().startsWith(typedFragment.toLowerCase());
    }).toList()
      ..sort((a, b) {
        final aDir = a is Directory ? 0 : 1;
        final bDir = b is Directory ? 0 : 1;
        final typeCompare = aDir.compareTo(bDir);
        if (typeCompare != 0) return typeCompare;
        return a.path.toLowerCase().compareTo(b.path.toLowerCase());
      });

    return entries.take(8).map((entity) {
      final name = entity.uri.pathSegments.isNotEmpty
          ? entity.uri.pathSegments.lastWhere((segment) => segment.isNotEmpty)
          : entity.path.split(Platform.pathSeparator).last;
      final isDirectory = entity is Directory;
      final replacementCore =
          '$typedParent$name${isDirectory ? preferredSeparator : ''}';
      final insertText = hasQuote || !replacementCore.contains(' ')
          ? '${hasQuote ? '"' : ''}$replacementCore'
          : '"$replacementCore"';

      return TerminalSuggestion(
        label: name,
        detail: isDirectory ? 'folder' : 'file',
        insertText: insertText,
        replaceStart: context.tokenStart,
        replaceEnd: context.tokenEnd,
        currentToken: context.currentToken,
      );
    }).toList();
  }

  _TerminalInputContext? _terminalInputContext(String input, int cursor) {
    final safeCursor = cursor.clamp(0, input.length);
    var start = safeCursor;
    while (start > 0 && !_isTerminalWhitespace(input.codeUnitAt(start - 1))) {
      start--;
    }
    var end = safeCursor;
    while (
        end < input.length && !_isTerminalWhitespace(input.codeUnitAt(end))) {
      end++;
    }

    final token = input.substring(start, end);
    final beforeToken = input.substring(0, start);
    final trimmedBefore = beforeToken.trim();
    final command =
        trimmedBefore.isEmpty ? '' : trimmedBefore.split(RegExp(r'\s+')).first;
    final looksLikePath = token.contains('\\') ||
        token.contains('/') ||
        token.startsWith('.') ||
        token.startsWith('"');

    return _TerminalInputContext(
      command: command,
      beforeToken: beforeToken,
      currentToken: token,
      tokenStart: start,
      tokenEnd: end,
      looksLikePath: looksLikePath,
    );
  }

  bool _isTerminalWhitespace(int codeUnit) =>
      codeUnit == 0x20 ||
      codeUnit == 0x09 ||
      codeUnit == 0x0A ||
      codeUnit == 0x0D;

  String _resolveTerminalPath(String currentDirectory, String candidate) {
    final normalizedCandidate =
        candidate.replaceAll('/', Platform.pathSeparator);
    final isAbsolute = RegExp(r'^[a-zA-Z]:').hasMatch(normalizedCandidate) ||
        normalizedCandidate.startsWith(Platform.pathSeparator);
    final combined = isAbsolute
        ? normalizedCandidate
        : '$currentDirectory${Platform.pathSeparator}$normalizedCandidate';
    return _normalizeTerminalPath(combined);
  }

  String _normalizeTerminalPath(String path) {
    final source = path.replaceAll('/', Platform.pathSeparator);
    final separator = Platform.pathSeparator;
    String prefix = '';
    String remainder = source;

    if (RegExp(r'^[a-zA-Z]:').hasMatch(source)) {
      prefix = source.substring(0, 2);
      remainder = source.substring(2);
      if (remainder.startsWith(separator)) {
        prefix += separator;
        remainder = remainder.substring(1);
      }
    } else if (source.startsWith(separator)) {
      prefix = separator;
      remainder = source.substring(1);
    }

    final parts = remainder
        .split(RegExp(r'[\\\/]+'))
        .where((part) => part.isNotEmpty && part != '.')
        .toList();
    final normalized = <String>[];
    for (final part in parts) {
      if (part == '..') {
        if (normalized.isNotEmpty && normalized.last != '..') {
          normalized.removeLast();
        } else if (prefix.isEmpty) {
          normalized.add(part);
        }
      } else {
        normalized.add(part);
      }
    }

    final joined = normalized.join(separator);
    if (prefix.isEmpty) {
      return joined.isEmpty ? '.' : joined;
    }
    if (joined.isEmpty) {
      return prefix;
    }
    return prefix.endsWith(separator)
        ? '$prefix$joined'
        : '$prefix$separator$joined';
  }

  String _longestCommonPrefix(List<String> values) {
    if (values.isEmpty) return '';
    var prefix = values.first;
    for (final value in values.skip(1)) {
      var index = 0;
      final maxLength =
          prefix.length < value.length ? prefix.length : value.length;
      while (index < maxLength && prefix[index] == value[index]) {
        index++;
      }
      prefix = prefix.substring(0, index);
      if (prefix.isEmpty) break;
    }
    return prefix;
  }

  Future<void> _pickWorkspace() async {
    final selected = await FilePicker.platform.getDirectoryPath();
    if (selected == null || selected.isEmpty) {
      return;
    }
    await _openWorkspace(selected, uploadToServer: true);
  }

  @override
  void initState() {
    super.initState();
    _loadTerminalHistory();
    _createTerminalSession(name: 'powershell');
    _loadRecentProjects(autoOpenLatest: true);
  }

  @override
  void didUpdateWidget(covariant IdeWorkspaceTab oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.traineeId != widget.traineeId ||
        oldWidget.token != widget.token ||
        oldWidget.apiBaseUrl != widget.apiBaseUrl) {
      setState(() {
        _clearLocalWorkspace();
        _sharedProject = null;
        _sharedProjectNotice = null;
        _recentProjects = [];
      });
      _loadRecentProjects(autoOpenLatest: true);
    }
  }

  void _clearLocalWorkspace() {
    unawaited(_stopPreviewServer());
    for (final timer in _serverSyncTimers.values) {
      timer.cancel();
    }
    _serverSyncTimers.clear();
    for (final file in _openFiles) {
      file.controller.dispose();
    }
    _openFiles = [];
    _activeFilePath = null;
    _explorerSelectionPath = null;
    _workspacePath = null;
    _nodes = [];
  }

  Future<void> _loadTerminalHistory() async {
    final prefs = await SharedPreferences.getInstance();
    final stored = List<String>.from(
      prefs.getStringList(_terminalHistoryStorageKey) ?? const <String>[],
    );
    if (!mounted) return;
    setState(() {
      _savedTerminalHistory = stored;
      for (final session in _terminals) {
        if (session.commandHistory.isEmpty) {
          session.commandHistory.addAll(stored);
        }
      }
    });
  }

  Future<void> _persistTerminalHistory() async {
    final prefs = await SharedPreferences.getInstance();
    await prefs.setStringList(
        _terminalHistoryStorageKey, _savedTerminalHistory);
  }

  Uri _trainingUri(String path) {
    final base = widget.apiBaseUrl!.replaceFirst(RegExp(r'/+$'), '');
    return Uri.parse('$base$path');
  }

  Map<String, String> get _sharedProjectHeaders => {
        'Content-Type': 'application/json',
        'Authorization': 'Bearer ${widget.token}',
      };

  Map<String, dynamic> _decodeSharedProjectResponse(http.Response response) {
    final body = response.body.isEmpty
        ? <String, dynamic>{}
        : jsonDecode(response.body) as Map<String, dynamic>;
    if (response.statusCode < 200 || response.statusCode >= 300) {
      throw Exception(
          body['message']?.toString() ?? 'Shared project request failed.');
    }
    return body;
  }

  bool _truthy(dynamic value) => value == true || value == 1 || value == '1';

  Future<void> _loadRecentProjects({bool autoOpenLatest = false}) async {
    if (!(widget.apiBaseUrl?.trim().isNotEmpty ?? false) ||
        !(widget.token?.trim().isNotEmpty ?? false)) {
      if (!mounted) return;
      setState(() {
        _recentProjects = [];
        _loadingRecentProjects = false;
      });
      return;
    }

    setState(() => _loadingRecentProjects = true);
    try {
      final response = await http
          .get(_trainingUri('/training/projects/recent'),
              headers: _sharedProjectHeaders)
          .timeout(const Duration(seconds: 15));
      final body = _decodeSharedProjectResponse(response);
      final projects = body['projects'] as List<dynamic>? ?? [];
      if (!mounted) return;
      setState(() {
        _recentProjects = projects;
        _loadingRecentProjects = false;
      });

      if (autoOpenLatest &&
          projects.isNotEmpty &&
          !_autoOpeningRecentProject &&
          !_syncingSharedProject) {
        final latest = projects.first;
        final latestId = latest is Map<String, dynamic>
            ? (latest['id'] is int
                ? latest['id'] as int
                : int.tryParse('${latest['id']}'))
            : null;
        if (latestId != null && latestId != _activeServerProjectId) {
          _autoOpeningRecentProject = true;
          try {
            await _openServerProject(latestId, autoOpened: true);
          } finally {
            _autoOpeningRecentProject = false;
          }
        }
      }
    } catch (error) {
      if (!mounted) return;
      setState(() {
        _loadingRecentProjects = false;
        _sharedProjectNotice = error.toString();
      });
    }
  }

  Future<void> _publishSharedProject(
      {bool silent = false, bool createNew = false}) async {
    if (!_hasSharedProjectContext) {
      if (!silent) {
        setState(() => _sharedProjectNotice =
            'Select a trainee before sharing project files.');
      }
      return;
    }
    if (_workspacePath == null) {
      if (!silent) {
        setState(
            () => _sharedProjectNotice = 'Open a local project folder first.');
      }
      return;
    }

    if (_syncingSharedProject) return;
    setState(() {
      _syncingSharedProject = true;
      if (!silent) _sharedProjectNotice = null;
    });

    try {
      final files =
          await _collectSharedProjectFiles(Directory(_workspacePath!));
      final projectName = _workspacePath!.split(Platform.pathSeparator).last;
      final projectId = createNew ? null : _activeServerProjectId;
      final response = projectId == null
          ? await http
              .post(
                _trainingUri('/training/projects'),
                headers: _sharedProjectHeaders,
                body: jsonEncode({
                  'traineeId': widget.traineeId,
                  'name': projectName.isEmpty ? 'Shared project' : projectName,
                  'description': 'Desktop code workspace.',
                  'shareWithCompanyTrainers': _shareWithCompanyTrainers,
                  'files': files,
                }),
              )
              .timeout(const Duration(seconds: 30))
          : await http
              .put(
                _trainingUri('/training/projects/$projectId/snapshot'),
                headers: _sharedProjectHeaders,
                body: jsonEncode({'files': files}),
              )
              .timeout(const Duration(seconds: 30));
      final body = _decodeSharedProjectResponse(response);
      if (!mounted) return;
      setState(() {
        _sharedProject = body['project'] as Map<String, dynamic>?;
        _shareWithCompanyTrainers =
            _truthy(_sharedProject?['share_with_company_trainers']);
        _syncingSharedProject = false;
        _sharedProjectNotice = silent
            ? 'Saved and synced shared project.'
            : 'Uploaded ${files.length} files to server.';
      });
      _scheduleAssistantContextEmit();
      await _loadRecentProjects();
    } catch (error) {
      if (!mounted) return;
      setState(() {
        _syncingSharedProject = false;
        if (!silent) {
          _sharedProjectNotice = error.toString();
        }
      });
    }
  }

  Future<void> _openServerProject(int projectId,
      {bool autoOpened = false}) async {
    if (!(widget.apiBaseUrl?.trim().isNotEmpty ?? false) ||
        !(widget.token?.trim().isNotEmpty ?? false)) {
      setState(() =>
          _sharedProjectNotice = 'Sign in before opening recent projects.');
      return;
    }

    setState(() {
      _syncingSharedProject = true;
      _sharedProjectNotice = null;
    });

    try {
      final response = await http
          .get(_trainingUri('/training/projects/$projectId'),
              headers: _sharedProjectHeaders)
          .timeout(const Duration(seconds: 30));
      final body = _decodeSharedProjectResponse(response);
      final project = body['project'] as Map<String, dynamic>?;
      if (project == null) {
        throw Exception('Project not found.');
      }
      await _materializeServerProject(project);
      if (!mounted) return;
      setState(() {
        _sharedProject = project;
        _shareWithCompanyTrainers =
            _truthy(project['share_with_company_trainers']);
        _syncingSharedProject = false;
        _sharedProjectNotice = autoOpened
            ? 'Loaded latest server project: ${project['name'] ?? 'project'}.'
            : 'Opened ${project['name'] ?? 'project'} from server.';
      });
      _scheduleAssistantContextEmit();
    } catch (error) {
      if (!mounted) return;
      setState(() {
        _syncingSharedProject = false;
        _sharedProjectNotice = error.toString();
      });
    }
  }

  Future<void> _materializeServerProject(Map<String, dynamic> project) async {
    final files = project['files'] as List<dynamic>? ?? const [];
    if (files.isEmpty) {
      setState(() =>
          _sharedProjectNotice = 'No project files have been uploaded yet.');
      return;
    }

    final projectName =
        _safeLocalProjectName('${project['name'] ?? 'shared-project'}');
    final projectId = project['id'];
    final targetRoot =
        '${_localProjectsRoot()}${Platform.pathSeparator}${projectId}_$projectName';
    if (await Directory(targetRoot).exists()) {
      await Directory(targetRoot).delete(recursive: true);
    }
    await Directory(targetRoot).create(recursive: true);

    try {
      for (final entry in files) {
        final relativePath =
            _safeRelativeSharedPath('${entry['relative_path'] ?? ''}');
        if (relativePath == null) continue;
        final targetPath =
            '$targetRoot${Platform.pathSeparator}${relativePath.replaceAll('/', Platform.pathSeparator)}';
        final file = File(targetPath);
        await file.parent.create(recursive: true);
        final content = '${entry['content'] ?? ''}';
        final encoding = '${entry['encoding'] ?? 'utf8'}';
        if (encoding == 'base64') {
          await file.writeAsBytes(base64Decode(content));
        } else {
          await file.writeAsString(content);
        }

        if (encoding != 'base64') {
          for (final openFile in _openFiles) {
            if (openFile.path == targetPath) {
              openFile.controller.text = content;
              openFile.isDirty = false;
            }
          }
        }
      }

      await _openWorkspace(targetRoot, uploadToServer: false);
    } catch (error) {
      if (!mounted) return;
      setState(() {
        _syncingSharedProject = false;
        _sharedProjectNotice = error.toString();
      });
    }
  }

  Future<List<Map<String, dynamic>>> _collectSharedProjectFiles(
      Directory root) async {
    final rootPath = _normalizeTerminalPath(root.path);
    final files = <Map<String, dynamic>>[];
    final queue = <FileSystemEntity>[root];

    while (queue.isNotEmpty && files.length < _maxSharedProjectFiles) {
      final entity = queue.removeAt(0);
      if (entity is Directory) {
        final entries = await entity.list(followLinks: false).toList();
        entries.sort(
            (a, b) => a.path.toLowerCase().compareTo(b.path.toLowerCase()));
        for (final entry in entries) {
          final name = entry.uri.pathSegments.isNotEmpty
              ? entry.uri.pathSegments
                  .lastWhere((segment) => segment.isNotEmpty)
              : entry.path.split(Platform.pathSeparator).last;
          if (_shouldIgnore(name)) continue;
          queue.add(entry);
        }
      } else if (entity is File) {
        if (_shouldSkipSharedFile(entity.path)) continue;
        final length = await entity.length();
        if (length > _maxSharedFileBytes) continue;
        final bytes = await entity.readAsBytes();
        final relativePath = _relativeSharedPath(rootPath, entity.path);
        if (_looksBinaryFile(entity.path)) {
          files.add({
            'relativePath': relativePath,
            'content': base64Encode(bytes),
            'encoding': 'base64',
          });
        } else {
          String content;
          try {
            content = utf8.decode(bytes, allowMalformed: false);
          } catch (_) {
            continue;
          }
          files.add({
            'relativePath': relativePath,
            'content': content,
            'encoding': 'utf8',
            'language': _languageIdForPath(entity.path),
          });
        }
      }
    }

    return files;
  }

  String _relativeSharedPath(String rootPath, String filePath) {
    final normalizedFile = _normalizeTerminalPath(filePath);
    var relative = normalizedFile.startsWith(rootPath)
        ? normalizedFile.substring(rootPath.length)
        : normalizedFile;
    relative = relative.replaceFirst(RegExp(r'^[\\\/]+'), '');
    return relative.replaceAll('\\', '/');
  }

  String? _safeRelativeSharedPath(String value) {
    final normalized =
        value.replaceAll('\\', '/').replaceFirst(RegExp(r'^/+'), '');
    final parts =
        normalized.split('/').where((part) => part.isNotEmpty).toList();
    if (parts.isEmpty) return null;
    if (parts
        .any((part) => part == '.' || part == '..' || part.contains(':'))) {
      return null;
    }
    return parts.join('/');
  }

  String _safeLocalProjectName(String value) {
    final cleaned = value.replaceAll(RegExp(r'[<>:"/\\|?*]+'), '-').trim();
    return cleaned.isEmpty ? 'shared-project' : cleaned;
  }

  String _localProjectsRoot() {
    final home = Platform.environment['USERPROFILE'] ??
        Platform.environment['HOME'] ??
        Directory.systemTemp.path;
    final root = '$home${Platform.pathSeparator}InternovaProjects';
    Directory(root).createSync(recursive: true);
    return root;
  }

  bool _shouldSkipSharedFile(String path) {
    final lower = path.toLowerCase();
    const skippedExtensions = {
      '.pdf',
      '.zip',
      '.rar',
      '.7z',
      '.tar',
      '.gz',
      '.exe',
      '.dll',
      '.so',
      '.dylib',
      '.mp4',
      '.mov',
      '.mp3',
      '.wav',
    };
    return skippedExtensions.any(lower.endsWith);
  }

  bool _looksBinaryFile(String path) {
    final lower = path.toLowerCase();
    const binaryExtensions = {
      '.png',
      '.jpg',
      '.jpeg',
      '.gif',
      '.webp',
      '.ico',
      '.ttf',
      '.otf',
      '.woff',
      '.woff2',
    };
    return binaryExtensions.any(lower.endsWith);
  }

  String? _languageIdForPath(String path) {
    final extension = path.split('.').last.toLowerCase();
    return switch (extension) {
      'dart' => 'dart',
      'js' || 'jsx' => 'javascript',
      'ts' || 'tsx' => 'typescript',
      'json' => 'json',
      'html' => 'html',
      'css' => 'css',
      'v' || 'vh' || 'sv' || 'svh' => 'verilog',
      'vhd' || 'vhdl' => 'vhdl',
      'py' => 'python',
      'java' => 'java',
      'kt' => 'kotlin',
      'cs' => 'csharp',
      'cpp' || 'cc' || 'cxx' || 'h' || 'hpp' => 'cpp',
      'go' => 'go',
      'php' => 'php',
      'rb' => 'ruby',
      'rs' => 'rust',
      'sql' => 'sql',
      'swift' => 'swift',
      'xml' => 'xml',
      'yaml' || 'yml' => 'yaml',
      _ => null,
    };
  }

  Future<void> _openWorkspace(String path,
      {bool uploadToServer = false}) async {
    setState(() => _loadingTree = true);
    try {
      final nodes = await _scanNodes(Directory(path), depth: 0);
      if (!mounted) return;
      final normalizedPath = _normalizeTerminalPath(path);
      final switchingWorkspace = _workspacePath != normalizedPath;
      if (switchingWorkspace) {
        await _stopPreviewServer();
      }
      setState(() {
        if (switchingWorkspace) {
          for (final timer in _serverSyncTimers.values) {
            timer.cancel();
          }
          _serverSyncTimers.clear();
          for (final file in _openFiles) {
            file.controller.dispose();
          }
          _openFiles = [];
          _activeFilePath = null;
          _explorerSelectionPath = null;
          _sharedProject = null;
        }
        _workspacePath = normalizedPath;
        _nodes = nodes;
        for (final terminal in _terminals) {
          if (!terminal.hasUserNavigated || terminal.lastCwd.trim().isEmpty) {
            terminal.lastCwd = normalizedPath;
          }
        }
      });
      _scheduleAssistantContextEmit();
      if (uploadToServer) {
        await _publishSharedProject(createNew: true);
      }
    } finally {
      if (mounted) {
        setState(() => _loadingTree = false);
      }
    }
  }

  Future<List<IdeNode>> _scanNodes(Directory directory,
      {required int depth}) async {
    final entities = await directory.list().toList();
    entities.sort((a, b) {
      final aDir = a is Directory ? 0 : 1;
      final bDir = b is Directory ? 0 : 1;
      final typeCompare = aDir.compareTo(bDir);
      if (typeCompare != 0) return typeCompare;
      return a.path.toLowerCase().compareTo(b.path.toLowerCase());
    });

    final nodes = <IdeNode>[];
    for (final entity in entities) {
      final name = entity.uri.pathSegments.isNotEmpty
          ? entity.uri.pathSegments.lastWhere((segment) => segment.isNotEmpty)
          : entity.path.split(Platform.pathSeparator).last;
      if (_shouldIgnore(name)) continue;

      if (entity is Directory) {
        final children = depth >= 2
            ? <IdeNode>[]
            : await _scanNodes(entity, depth: depth + 1);
        nodes.add(IdeNode.directory(entity.path, name, children));
      } else if (entity is File) {
        nodes.add(IdeNode.file(entity.path, name));
      }
    }
    return nodes;
  }

  List<IdeNode> _flattenFiles(List<IdeNode> nodes) {
    final files = <IdeNode>[];
    for (final node in nodes) {
      if (node.isDirectory) {
        files.addAll(_flattenFiles(node.children));
      } else {
        files.add(node);
      }
    }
    return files;
  }

  bool _shouldIgnore(String name) {
    const ignored = {
      '.dart_tool',
      'build',
      '.git',
      'node_modules',
      '.idea',
      '.vscode',
    };
    return ignored.contains(name);
  }

  Future<void> _openFile(String path) async {
    final existing = _openFiles.where((file) => file.path == path).firstOrNull;
    if (existing != null) {
      setState(() => _activeFilePath = path);
      _scheduleAssistantContextEmit();
      return;
    }

    final content = await File(path).readAsString();
    final controller = CodeController(
      text: content,
      language: _detectLanguage(path),
    );
    controller.addListener(() {
      if (!mounted) return;
      final file = _openFiles.where((item) => item.path == path).firstOrNull;
      if (file != null && !file.isDirty) {
        setState(() => file.isDirty = true);
      }
      if (file != null) {
        _scheduleServerFileSync(file);
        if (_activeFilePath == file.path) {
          _scheduleAssistantContextEmit();
        }
      }
    });
    if (!mounted) return;
    setState(() {
      _openFiles = [
        ..._openFiles,
        OpenEditorFile(
          path: path,
          name: path.split(Platform.pathSeparator).last,
          controller: controller,
        ),
      ];
      _activeFilePath = path;
    });
    _scheduleAssistantContextEmit();
  }

  Future<void> _saveActiveFile() async {
    final file = _activeFile;
    if (file == null) return;
    await _saveOpenFile(file);
  }

  Future<void> _saveOpenFile(OpenEditorFile file) async {
    await File(file.path).writeAsString(file.controller.text);
    _previewVersion++;
    if (!mounted) return;
    setState(() => file.isDirty = false);
    final terminal = _activeTerminal;
    if (terminal != null) {
      _appendTerminal(terminal, 'Saved ${file.path}\n');
    }
    await _refreshTree();
    await _syncEditorFileToServer(file);
    _scheduleAssistantContextEmit();
  }

  void _closeOpenFile(OpenEditorFile file) {
    _serverSyncTimers.remove(file.path)?.cancel();
    setState(() {
      _openFiles.remove(file);
      if (_activeFilePath == file.path) {
        _activeFilePath = _openFiles.isEmpty ? null : _openFiles.last.path;
      }
    });
    file.controller.dispose();
    _scheduleAssistantContextEmit();
  }

  void _closeAllFiles() {
    for (final timer in _serverSyncTimers.values) {
      timer.cancel();
    }
    _serverSyncTimers.clear();
    final closing = List<OpenEditorFile>.from(_openFiles);
    setState(() {
      _openFiles = [];
      _activeFilePath = null;
    });
    for (final file in closing) {
      file.controller.dispose();
    }
    _scheduleAssistantContextEmit();
  }

  void _closeOtherFiles(OpenEditorFile keepFile) {
    final closing =
        _openFiles.where((file) => file.path != keepFile.path).toList();
    for (final file in closing) {
      _serverSyncTimers.remove(file.path)?.cancel();
    }
    setState(() {
      _openFiles = [keepFile];
      _activeFilePath = keepFile.path;
    });
    for (final file in closing) {
      file.controller.dispose();
    }
    _scheduleAssistantContextEmit();
  }

  void _closeFilesToSide(OpenEditorFile pivot, {required bool closeRight}) {
    final pivotIndex = _openFiles.indexOf(pivot);
    if (pivotIndex < 0) return;
    final closing = closeRight
        ? _openFiles.sublist(pivotIndex + 1)
        : _openFiles.sublist(0, pivotIndex);
    if (closing.isEmpty) return;
    final closingPaths = closing.map((file) => file.path).toSet();
    for (final file in closing) {
      _serverSyncTimers.remove(file.path)?.cancel();
    }
    setState(() {
      _openFiles = _openFiles
          .where((file) => !closingPaths.contains(file.path))
          .toList();
      if (_activeFilePath != null && closingPaths.contains(_activeFilePath)) {
        _activeFilePath = pivot.path;
      }
    });
    for (final file in closing) {
      file.controller.dispose();
    }
    _scheduleAssistantContextEmit();
  }

  void _closeSavedFiles() {
    final closing = _openFiles.where((file) => !file.isDirty).toList();
    if (closing.isEmpty) return;
    final closingPaths = closing.map((file) => file.path).toSet();
    for (final file in closing) {
      _serverSyncTimers.remove(file.path)?.cancel();
    }
    setState(() {
      _openFiles = _openFiles
          .where((file) => !closingPaths.contains(file.path))
          .toList();
      if (_activeFilePath != null && closingPaths.contains(_activeFilePath)) {
        _activeFilePath = _openFiles.isEmpty ? null : _openFiles.last.path;
      }
    });
    for (final file in closing) {
      file.controller.dispose();
    }
    _scheduleAssistantContextEmit();
  }

  PopupMenuItem<String> _menuItem(
    String value,
    String label, {
    String? shortcut,
    IconData? icon,
    bool enabled = true,
  }) {
    final itemTextColor = enabled
        ? (_isDark ? const Color(0xFFE5EEF9) : const Color(0xFF1E293B))
        : (_isDark ? const Color(0xFF64748B) : const Color(0xFF94A3B8));
    final itemIconColor = enabled
        ? (_isDark ? const Color(0xFFD8E1F0) : const Color(0xFF475569))
        : (_isDark ? const Color(0xFF64748B) : const Color(0xFF94A3B8));
    final shortcutColor =
        _isDark ? const Color(0xFF94A3B8) : const Color(0xFF64748B);

    return PopupMenuItem<String>(
      value: value,
      enabled: enabled,
      child: Row(
        children: [
          if (icon != null) ...[
            Icon(icon, size: 16, color: itemIconColor),
            const SizedBox(width: 10),
          ],
          Expanded(
            child: Text(
              label,
              style: TextStyle(color: itemTextColor),
            ),
          ),
          if (shortcut != null)
            Text(
              shortcut,
              style: TextStyle(color: shortcutColor, fontSize: 12),
            ),
        ],
      ),
    );
  }

  Future<void> _handleTopMenuAction(String action) async {
    switch (action) {
      case 'file_open_folder':
        await _pickWorkspace();
        break;
      case 'file_open_recent':
        if (_loadingRecentProjects) {
          return;
        }
        _showRecentProjectsDialog();
        break;
      case 'file_save':
        if (_activeFile == null) {
          return;
        }
        await _saveActiveFile();
        break;
      case 'file_new_project':
        await _createProject();
        break;
      case 'file_new_file':
        await _createFile();
        break;
      case 'file_new_folder':
        await _createFolder();
        break;
      case 'project_refresh':
        if (_workspacePath == null) {
          return;
        }
        await _refreshTree();
        break;
      case 'project_preview':
        final file = _activeFile;
        if (!_liveServerEnabled ||
            file == null ||
            !_isHtmlFilePath(file.path)) {
          return;
        }
        _previewActiveHtmlFile();
        break;
      case 'git_status':
        if (_workspacePath == null) {
          return;
        }
        await _runCommand(
          command: 'git status',
          workingDirectory: _workspacePath!,
        );
        break;
      case 'git_pull':
        if (_workspacePath == null) {
          return;
        }
        await _runCommand(
          command: 'git pull',
          workingDirectory: _workspacePath!,
        );
        break;
      case 'git_commit':
        if (_workspacePath == null) {
          return;
        }
        await _runCommand(
          command: 'git add .; git commit -m "training update"',
          workingDirectory: _workspacePath!,
        );
        break;
      case 'view_toggle_side':
        _toggleSidePanelVisibility();
        break;
      case 'view_toggle_terminal':
        _toggleTerminalVisibility();
        break;
    }
  }

  Future<void> _revealFileInExplorer(OpenEditorFile file) async {
    if (Platform.isWindows) {
      await Process.start('explorer', ['/select,', file.path]);
      return;
    }
    await Process.start(
      Platform.isMacOS ? 'open' : 'xdg-open',
      [File(file.path).parent.path],
    );
  }

  Future<void> _revealPathInExplorer(String path) async {
    if (Platform.isWindows) {
      final type = FileSystemEntity.typeSync(path);
      if (type == FileSystemEntityType.file) {
        await Process.start('explorer', ['/select,', path]);
      } else {
        await Process.start('explorer', [path]);
      }
      return;
    }
    final type = FileSystemEntity.typeSync(path);
    final target =
        type == FileSystemEntityType.file ? File(path).parent.path : path;
    await Process.start(Platform.isMacOS ? 'open' : 'xdg-open', [target]);
  }

  Future<void> _renameNode(IdeNode node) async {
    final controller = TextEditingController(text: node.name);
    controller.selection = TextSelection(
      baseOffset: 0,
      extentOffset: controller.text.length,
    );
    final nextName = await showDialog<String>(
      context: context,
      builder: (context) => AlertDialog(
        title: Text(node.isDirectory ? 'Rename Folder' : 'Rename File'),
        content: TextField(
          controller: controller,
          decoration: const InputDecoration(labelText: 'New name'),
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(context),
            child: const Text('Cancel'),
          ),
          FilledButton(
            onPressed: () => Navigator.pop(context, controller.text.trim()),
            child: const Text('Rename'),
          ),
        ],
      ),
    );

    if (nextName == null || nextName.isEmpty || nextName == node.name) return;
    if (nextName.contains('/') || nextName.contains('\\')) {
      setState(() {
        _sharedProjectNotice = 'Use a single file or folder name only.';
      });
      return;
    }

    final parentPath = node.isDirectory
        ? Directory(node.path).parent.path
        : File(node.path).parent.path;
    final targetPath = '$parentPath${Platform.pathSeparator}$nextName';
    if (await FileSystemEntity.type(targetPath) !=
        FileSystemEntityType.notFound) {
      setState(() {
        _sharedProjectNotice =
            'A file or folder with that name already exists.';
      });
      return;
    }

    if (node.isDirectory) {
      await Directory(node.path).rename(targetPath);
      final normalizedOld = _normalizeTerminalPath(node.path);
      final normalizedNew = _normalizeTerminalPath(targetPath);
      setState(() {
        for (final file in _openFiles) {
          final normalizedFile = _normalizeTerminalPath(file.path);
          if (normalizedFile == normalizedOld ||
              normalizedFile
                  .startsWith('$normalizedOld${Platform.pathSeparator}')) {
            final suffix = normalizedFile.substring(normalizedOld.length);
            file.path = '$normalizedNew$suffix';
            file.name = File(file.path).uri.pathSegments.last;
          }
        }
        if (_activeFilePath != null) {
          final normalizedActive = _normalizeTerminalPath(_activeFilePath!);
          if (normalizedActive == normalizedOld ||
              normalizedActive
                  .startsWith('$normalizedOld${Platform.pathSeparator}')) {
            final suffix = normalizedActive.substring(normalizedOld.length);
            _activeFilePath = '$normalizedNew$suffix';
          }
        }
        _explorerSelectionPath = normalizedNew;
      });
    } else {
      await File(node.path).rename(targetPath);
      final normalizedOld = _normalizeTerminalPath(node.path);
      final normalizedNew = _normalizeTerminalPath(targetPath);
      setState(() {
        for (final file in _openFiles) {
          if (_normalizeTerminalPath(file.path) == normalizedOld) {
            file.path = normalizedNew;
            file.name = nextName;
          }
        }
        if (_activeFilePath != null &&
            _normalizeTerminalPath(_activeFilePath!) == normalizedOld) {
          _activeFilePath = normalizedNew;
        }
        _explorerSelectionPath = normalizedNew;
      });
    }

    await _refreshTree();
    await _publishSharedProject(silent: true);
  }

  Future<void> _deleteNode(IdeNode node) async {
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (context) => AlertDialog(
        title: Text(node.isDirectory ? 'Delete Folder' : 'Delete File'),
        content: Text(
          node.isDirectory
              ? 'Delete "${node.name}" and everything inside it?'
              : 'Delete "${node.name}"?',
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(context, false),
            child: const Text('Cancel'),
          ),
          FilledButton(
            onPressed: () => Navigator.pop(context, true),
            child: const Text('Delete'),
          ),
        ],
      ),
    );

    if (confirmed != true) return;

    final normalizedTarget = _normalizeTerminalPath(node.path);
    final filesToClose = _openFiles.where((file) {
      final normalizedFile = _normalizeTerminalPath(file.path);
      return normalizedFile == normalizedTarget ||
          normalizedFile
              .startsWith('$normalizedTarget${Platform.pathSeparator}');
    }).toList();
    for (final file in filesToClose) {
      _closeOpenFile(file);
    }

    if (node.isDirectory) {
      await Directory(node.path).delete(recursive: true);
    } else {
      await File(node.path).delete();
    }

    if (_explorerSelectionPath != null &&
        (_explorerSelectionPath == normalizedTarget ||
            _explorerSelectionPath!
                .startsWith('$normalizedTarget${Platform.pathSeparator}'))) {
      _explorerSelectionPath = null;
    }

    await _refreshTree();
    await _publishSharedProject(silent: true);
  }

  Future<void> _showExplorerNodeMenu(IdeNode node, Offset position) async {
    _setExplorerSelection(node.path);
    final selected = await showMenu<String>(
      context: context,
      color: _panelBackground,
      position: RelativeRect.fromLTRB(
        position.dx,
        position.dy,
        position.dx,
        position.dy,
      ),
      items: node.isDirectory
          ? [
              _menuItem('new_file', 'New File', icon: Icons.note_add_outlined),
              _menuItem('new_folder', 'New Folder',
                  icon: Icons.create_new_folder_outlined),
              const PopupMenuDivider(),
              _menuItem('rename', 'Rename',
                  icon: Icons.drive_file_rename_outline),
              _menuItem('reveal', 'Reveal In Explorer',
                  icon: Icons.folder_open_outlined),
              _menuItem('delete', 'Delete', icon: Icons.delete_outline),
            ]
          : [
              _menuItem('rename', 'Rename',
                  icon: Icons.drive_file_rename_outline),
              _menuItem('reveal', 'Reveal In Explorer',
                  icon: Icons.folder_open_outlined),
              _menuItem('delete', 'Delete', icon: Icons.delete_outline),
            ],
    );

    switch (selected) {
      case 'new_file':
        await _createFile();
        break;
      case 'new_folder':
        await _createFolder();
        break;
      case 'rename':
        await _renameNode(node);
        break;
      case 'reveal':
        await _revealPathInExplorer(node.path);
        break;
      case 'delete':
        await _deleteNode(node);
        break;
    }
  }

  bool _isHtmlFilePath(String path) {
    final extension = path.split('.').last.toLowerCase();
    return extension == 'html' || extension == 'htm';
  }

  String _previewContentType(String path) {
    final extension = path.split('.').last.toLowerCase();
    return switch (extension) {
      'html' || 'htm' => 'text/html; charset=utf-8',
      'css' => 'text/css; charset=utf-8',
      'js' || 'mjs' => 'application/javascript; charset=utf-8',
      'json' => 'application/json; charset=utf-8',
      'svg' => 'image/svg+xml; charset=utf-8',
      'png' => 'image/png',
      'jpg' || 'jpeg' => 'image/jpeg',
      'gif' => 'image/gif',
      'webp' => 'image/webp',
      'ico' => 'image/x-icon',
      'txt' => 'text/plain; charset=utf-8',
      _ => 'application/octet-stream',
    };
  }

  String _injectLiveReloadScript(String html) {
    const script = '''
<script>
(() => {
  let last = '';
  async function poll() {
    try {
      const response = await fetch('/__internova_live_version?ts=' + Date.now(), { cache: 'no-store' });
      const next = await response.text();
      if (last && next !== last) window.location.reload();
      last = next;
    } catch (_) {}
    setTimeout(poll, 800);
  }
  poll();
})();
</script>
''';

    final bodyClose = RegExp('</body>', caseSensitive: false);
    if (bodyClose.hasMatch(html)) {
      return html.replaceFirst(bodyClose, '$script</body>');
    }
    return '$html\n$script';
  }

  String? _previewTargetPathFromRequest(Uri uri) {
    if (_workspacePath == null) return null;
    var requestPath = Uri.decodeComponent(uri.path);
    if (requestPath == '/' || requestPath.trim().isEmpty) {
      if (_previewFilePath != null) return _previewFilePath;
      final indexPath = '${_workspacePath!}${Platform.pathSeparator}index.html';
      return File(indexPath).existsSync() ? indexPath : null;
    }

    requestPath = requestPath.replaceFirst(RegExp(r'^/+'), '');
    final parts = requestPath.split('/').where((part) => part.isNotEmpty);
    if (parts
        .any((part) => part == '.' || part == '..' || part.contains(':'))) {
      return null;
    }

    final targetPath =
        '${_workspacePath!}${Platform.pathSeparator}${parts.join(Platform.pathSeparator)}';
    final root = _normalizeTerminalPath(_workspacePath!);
    final normalizedTarget = _normalizeTerminalPath(targetPath);
    if (!normalizedTarget.startsWith(root)) return null;
    return normalizedTarget;
  }

  OpenEditorFile? _openFileForPath(String path) {
    final normalized = _normalizeTerminalPath(path);
    return _openFiles
        .where((file) => _normalizeTerminalPath(file.path) == normalized)
        .firstOrNull;
  }

  Future<void> _handlePreviewRequest(HttpRequest request) async {
    try {
      if (request.uri.path == '/__internova_live_version') {
        request.response
          ..headers.contentType = ContentType.text
          ..write('$_previewVersion');
        await request.response.close();
        return;
      }

      final targetPath = _previewTargetPathFromRequest(request.uri);
      if (targetPath == null || !await File(targetPath).exists()) {
        request.response.statusCode = HttpStatus.notFound;
        request.response.write('Not found');
        await request.response.close();
        return;
      }

      final contentType = _previewContentType(targetPath);
      request.response.headers.set(HttpHeaders.contentTypeHeader, contentType);

      if (_isHtmlFilePath(targetPath)) {
        final openFile = _openFileForPath(targetPath);
        final html =
            openFile?.controller.text ?? await File(targetPath).readAsString();
        request.response.write(_injectLiveReloadScript(html));
        await request.response.close();
        return;
      }

      await File(targetPath).openRead().pipe(request.response);
    } catch (error) {
      request.response.statusCode = HttpStatus.internalServerError;
      request.response.write('$error');
      await request.response.close();
    }
  }

  Future<void> _startPreviewServer() async {
    if (_workspacePath == null) {
      setState(() => _sharedProjectNotice = 'Open a workspace before preview.');
      return;
    }
    if (_previewServer != null) return;

    final server = await HttpServer.bind(InternetAddress.loopbackIPv4, 0);
    _previewServer = server;
    _previewBaseUrl = 'http://${server.address.host}:${server.port}';
    server.listen(_handlePreviewRequest);

    _previewWatcher = Directory(_workspacePath!)
        .watch(recursive: true)
        .listen((_) => _previewVersion++);
  }

  Future<void> _stopPreviewServer() async {
    await _previewWatcher?.cancel();
    _previewWatcher = null;
    final server = _previewServer;
    _previewServer = null;
    _previewBaseUrl = null;
    _previewFilePath = null;
    if (server != null) {
      await server.close(force: true);
    }
  }

  Future<void> _previewActiveHtmlFile() async {
    final file = _activeFile;
    if (!_liveServerEnabled) {
      setState(() =>
          _sharedProjectNotice = 'Enable Live Server from Extensions first.');
      return;
    }
    if (file == null || !_isHtmlFilePath(file.path)) {
      setState(() => _sharedProjectNotice = 'Open an HTML file to preview.');
      return;
    }

    if (file.isDirty) {
      await _saveOpenFile(file);
    }
    await _startPreviewServer();
    if (_previewBaseUrl == null || _workspacePath == null) return;

    _previewFilePath = file.path;
    final root = _normalizeTerminalPath(_workspacePath!);
    final relativePath = _relativeSharedPath(root, file.path);
    final url = Uri.parse(_previewBaseUrl!).replace(
      pathSegments:
          relativePath.split('/').where((segment) => segment.isNotEmpty),
    );
    final opened = await launchUrl(url, mode: LaunchMode.externalApplication);
    if (!mounted) return;
    setState(() {
      _sharedProjectNotice = opened
          ? 'Live preview running at $url'
          : 'Could not open preview browser.';
    });
  }

  Future<void> _showOpenFileMenu(
    OpenEditorFile file,
    Offset position,
  ) async {
    final selected = await showMenu<String>(
      context: context,
      color: const Color(0xFF1F2937),
      position: RelativeRect.fromLTRB(
        position.dx,
        position.dy,
        position.dx,
        position.dy,
      ),
      items: [
        const PopupMenuItem(
          value: 'save',
          child: Text('Save', style: TextStyle(color: Color(0xFFE5EEF9))),
        ),
        if (_isHtmlFilePath(file.path))
          const PopupMenuItem(
            value: 'preview',
            child: Text('Preview HTML',
                style: TextStyle(color: Color(0xFFE5EEF9))),
          ),
        const PopupMenuDivider(),
        const PopupMenuItem(
          value: 'close',
          child: Text('Close', style: TextStyle(color: Color(0xFFE5EEF9))),
        ),
        const PopupMenuItem(
          value: 'close_others',
          child:
              Text('Close Others', style: TextStyle(color: Color(0xFFE5EEF9))),
        ),
        const PopupMenuItem(
          value: 'close_all',
          child: Text('Close All', style: TextStyle(color: Color(0xFFE5EEF9))),
        ),
        const PopupMenuItem(
          value: 'close_saved',
          child:
              Text('Close Saved', style: TextStyle(color: Color(0xFFE5EEF9))),
        ),
        const PopupMenuDivider(),
        const PopupMenuItem(
          value: 'close_left',
          child:
              Text('Close To Left', style: TextStyle(color: Color(0xFFE5EEF9))),
        ),
        const PopupMenuItem(
          value: 'close_right',
          child: Text('Close To Right',
              style: TextStyle(color: Color(0xFFE5EEF9))),
        ),
        const PopupMenuDivider(),
        const PopupMenuItem(
          value: 'copy_path',
          child: Text('Copy Path', style: TextStyle(color: Color(0xFFE5EEF9))),
        ),
        const PopupMenuItem(
          value: 'reveal',
          child: Text('Reveal In Explorer',
              style: TextStyle(color: Color(0xFFE5EEF9))),
        ),
      ],
    );

    if (!mounted || selected == null) return;
    switch (selected) {
      case 'save':
        await _saveOpenFile(file);
        break;
      case 'preview':
        setState(() => _activeFilePath = file.path);
        await _previewActiveHtmlFile();
        break;
      case 'close':
        _closeOpenFile(file);
        break;
      case 'close_others':
        _closeOtherFiles(file);
        break;
      case 'close_all':
        _closeAllFiles();
        break;
      case 'close_saved':
        _closeSavedFiles();
        break;
      case 'close_left':
        _closeFilesToSide(file, closeRight: false);
        break;
      case 'close_right':
        _closeFilesToSide(file, closeRight: true);
        break;
      case 'copy_path':
        await Clipboard.setData(ClipboardData(text: file.path));
        break;
      case 'reveal':
        await _revealFileInExplorer(file);
        break;
    }
  }

  void _scheduleServerFileSync(OpenEditorFile file) {
    if (_activeServerProjectId == null || _workspacePath == null) return;
    _serverSyncTimers[file.path]?.cancel();
    _serverSyncTimers[file.path] = Timer(const Duration(milliseconds: 900), () {
      _syncEditorFileToServer(file, silent: true);
    });
  }

  Future<void> _syncEditorFileToServer(OpenEditorFile file,
      {bool silent = false}) async {
    final projectId = _activeServerProjectId;
    if (projectId == null || _workspacePath == null) return;
    final rootPath = _normalizeTerminalPath(_workspacePath!);
    final filePath = _normalizeTerminalPath(file.path);
    if (!filePath.startsWith(rootPath)) return;
    final relativePath = _relativeSharedPath(rootPath, filePath);
    if (relativePath.isEmpty) return;

    try {
      final response = await http
          .put(
            _trainingUri('/training/projects/$projectId/files'),
            headers: _sharedProjectHeaders,
            body: jsonEncode({
              'relativePath': relativePath,
              'content': file.controller.text,
              'encoding': 'utf8',
              'language': _languageIdForPath(file.path),
            }),
          )
          .timeout(const Duration(seconds: 15));
      final body = _decodeSharedProjectResponse(response);
      if (!mounted) return;
      setState(() {
        _sharedProject =
            body['project'] as Map<String, dynamic>? ?? _sharedProject;
        if (!silent) {
          _sharedProjectNotice = 'Synced ${file.name} to server.';
        }
      });
    } catch (error) {
      if (!mounted || silent) return;
      setState(() => _sharedProjectNotice = error.toString());
    }
  }

  Future<void> _createFile() async {
    if (_workspacePath == null) {
      final terminal = _activeTerminal;
      if (terminal != null) {
        _appendTerminal(terminal, 'Choose a workspace first.\n');
      }
      return;
    }

    final controller =
        TextEditingController(text: _defaultRelativeCreationPrefix());
    controller.selection =
        TextSelection.collapsed(offset: controller.text.length);
    final path = await showDialog<String>(
      context: context,
      builder: (context) => AlertDialog(
        title: const Text('New File'),
        content: TextField(
          controller: controller,
          decoration: const InputDecoration(
            labelText: 'Relative path',
            hintText: 'src/components/NewCard.jsx',
          ),
        ),
        actions: [
          TextButton(
              onPressed: () => Navigator.pop(context),
              child: const Text('Cancel')),
          FilledButton(
            onPressed: () => Navigator.pop(context, controller.text.trim()),
            child: const Text('Create'),
          ),
        ],
      ),
    );

    if (path == null || path.isEmpty) return;
    final relativePath = _safeRelativeSharedPath(path);
    if (relativePath == null) {
      setState(() {
        _sharedProjectNotice =
            'Use a valid relative file path inside the current project.';
      });
      return;
    }
    final fullPath =
        '${_workspacePath!}${Platform.pathSeparator}${relativePath.replaceAll('/', Platform.pathSeparator)}';
    final file = File(fullPath);
    await file.parent.create(recursive: true);
    if (!await file.exists()) {
      await file.writeAsString('');
    }
    _setExplorerSelection(fullPath);
    await _refreshTree();
    await _openFile(fullPath);
    final opened =
        _openFiles.where((item) => item.path == fullPath).firstOrNull;
    if (opened != null) {
      await _syncEditorFileToServer(opened);
    } else {
      await _publishSharedProject(silent: true);
    }
  }

  Future<void> _createFolder() async {
    if (_workspacePath == null) {
      final terminal = _activeTerminal;
      if (terminal != null) {
        _appendTerminal(terminal, 'Choose a workspace first.\n');
      }
      return;
    }

    final controller =
        TextEditingController(text: _defaultRelativeCreationPrefix());
    controller.selection =
        TextSelection.collapsed(offset: controller.text.length);
    final path = await showDialog<String>(
      context: context,
      builder: (context) => AlertDialog(
        title: const Text('New Folder'),
        content: TextField(
          controller: controller,
          decoration: const InputDecoration(
            labelText: 'Relative path',
            hintText: 'src/features/dashboard',
          ),
        ),
        actions: [
          TextButton(
              onPressed: () => Navigator.pop(context),
              child: const Text('Cancel')),
          FilledButton(
            onPressed: () => Navigator.pop(context, controller.text.trim()),
            child: const Text('Create'),
          ),
        ],
      ),
    );

    if (path == null || path.isEmpty) return;
    final relativePath = _safeRelativeSharedPath(path);
    if (relativePath == null) {
      setState(() {
        _sharedProjectNotice =
            'Use a valid relative folder path inside the current project.';
      });
      return;
    }
    final fullPath =
        '${_workspacePath!}${Platform.pathSeparator}${relativePath.replaceAll('/', Platform.pathSeparator)}';
    await Directory(fullPath).create(recursive: true);
    _setExplorerSelection(fullPath);
    await _refreshTree();
    await _publishSharedProject(silent: true);
    final terminal = _activeTerminal;
    if (terminal != null) {
      _appendTerminal(terminal, 'Created folder $fullPath\n');
    }
  }

  Future<void> _createProject() async {
    if (_workspacePath == null) {
      final terminal = _activeTerminal;
      if (terminal != null) {
        _appendTerminal(
            terminal, 'Choose a workspace folder before creating a project.\n');
      }
      return;
    }

    final controller = TextEditingController(text: 'new-project');
    String selectedTemplate = 'react-vite';
    final result = await showDialog<Map<String, String>>(
      context: context,
      builder: (context) => AlertDialog(
        title: const Text('Create Project'),
        content: StatefulBuilder(
          builder: (context, setLocalState) => Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              TextField(
                controller: controller,
                decoration: const InputDecoration(labelText: 'Project name'),
              ),
              const SizedBox(height: 12),
              DropdownButtonFormField<String>(
                value: selectedTemplate,
                decoration: const InputDecoration(labelText: 'Template'),
                items: const [
                  DropdownMenuItem(value: 'empty', child: Text('Empty Folder')),
                  DropdownMenuItem(
                      value: 'react-vite', child: Text('React + Vite')),
                  DropdownMenuItem(
                      value: 'node-cli', child: Text('Node CLI App')),
                  DropdownMenuItem(
                      value: 'python-basic', child: Text('Python Starter')),
                  DropdownMenuItem(
                      value: 'html-static', child: Text('HTML/CSS/JS Starter')),
                ],
                onChanged: (value) => setLocalState(
                    () => selectedTemplate = value ?? 'react-vite'),
              ),
            ],
          ),
        ),
        actions: [
          TextButton(
              onPressed: () => Navigator.pop(context),
              child: const Text('Cancel')),
          FilledButton(
            onPressed: () => Navigator.pop(context, {
              'name': controller.text.trim(),
              'template': selectedTemplate,
            }),
            child: const Text('Create'),
          ),
        ],
      ),
    );

    final projectName = result?['name']?.trim() ?? '';
    final template = result?['template']?.trim() ?? '';
    if (projectName.isEmpty || template.isEmpty) return;

    if (template == 'empty') {
      final projectPath =
          '${_workspacePath!}${Platform.pathSeparator}$projectName';
      await Directory(projectPath).create(recursive: true);
      await _openWorkspace(projectPath, uploadToServer: true);
      final terminal = _activeTerminal;
      if (terminal != null) {
        _appendTerminal(terminal, 'Created empty folder at $projectPath\n');
      }
      return;
    }

    final command = switch (template) {
      'react-vite' => 'npm create vite@latest $projectName -- --template react',
      'node-cli' =>
        'mkdir $projectName && cd $projectName && npm init -y && echo console.log("Hello from Node");> index.js',
      'python-basic' =>
        'mkdir $projectName && cd $projectName && echo print("Hello from Python")> main.py',
      'html-static' =>
        'mkdir $projectName && cd $projectName && echo ^<!doctype html^>^<html^>^<head^>^<title^>Starter^</title^>^</head^>^<body^>^<h1^>Starter^</h1^>^<script src="app.js"^>^</script^>^</body^>^</html^>> index.html && echo console.log("ready");> app.js && echo body { font-family: sans-serif; } > styles.css',
      _ => '',
    };

    await _runCommand(
      command: command,
      workingDirectory: _workspacePath!,
      afterComplete: () async {
        final projectPath =
            '${_workspacePath!}${Platform.pathSeparator}$projectName';
        if (await Directory(projectPath).exists()) {
          await _openWorkspace(projectPath, uploadToServer: true);
        } else {
          await _refreshTree();
        }
      },
    );
  }

  Future<void> _runCommand({
    required String command,
    required String workingDirectory,
    TerminalSession? session,
    Future<void> Function()? afterComplete,
  }) async {
    final target = session ?? _activeTerminal;
    if (target == null) {
      return;
    }

    if (target.isRunning) {
      _appendTerminal(
          target, 'Another command is still running in this terminal.\n');
      return;
    }

    final trimmedCommand = command.trim();
    _clearTerminalSuggestions(target);
    final prompt = '${target.shellLabel} ${target.lastCwd}>';

    if (trimmedCommand.toLowerCase() == 'clear' ||
        trimmedCommand.toLowerCase() == 'cls') {
      setState(() {
        target.records.clear();
        target.records.add(TerminalRecord(
            prompt: prompt, command: trimmedCommand, output: ''));
      });
      _scrollTerminalToBottom(target);
      return;
    }

    final cdMatch = RegExp(r'^\s*cd\s+(.+)\s*$', caseSensitive: false)
        .firstMatch(trimmedCommand);
    if (cdMatch != null) {
      final rawPath = cdMatch.group(1)!.trim().replaceAll('"', '');
      final nextPath = _resolveTerminalPath(target.lastCwd, rawPath);
      final nextDirectory = Directory(nextPath);
      if (await nextDirectory.exists()) {
        setState(() {
          target.lastCwd = _normalizeTerminalPath(nextDirectory.path);
          target.hasUserNavigated = true;
          target.records.add(TerminalRecord(
              prompt: prompt, command: trimmedCommand, output: ''));
        });
        _scrollTerminalToBottom(target);
      } else {
        setState(() {
          target.records.add(
            TerminalRecord(
              prompt: prompt,
              command: trimmedCommand,
              output: 'Directory not found: $rawPath',
            ),
          );
        });
        _scrollTerminalToBottom(target);
      }
      return;
    }

    setState(() => target.isRunning = true);

    try {
      final outputBuffer = StringBuffer();
      final process = await Process.start(
        'powershell',
        ['-NoLogo', '-NoProfile', '-Command', command],
        workingDirectory: workingDirectory,
        runInShell: true,
      );
      target.activeProcess = process;
      target.lastCwd = workingDirectory;

      final stdoutSub =
          process.stdout.transform(utf8.decoder).listen(outputBuffer.write);
      final stderrSub =
          process.stderr.transform(utf8.decoder).listen(outputBuffer.write);

      final exitCode = await process.exitCode;
      await stdoutSub.cancel();
      await stderrSub.cancel();
      final output = outputBuffer.toString().trimRight();
      setState(() {
        target.records.add(
          TerminalRecord(
            prompt: prompt,
            command: trimmedCommand,
            output: output.isEmpty && exitCode != 0
                ? '[process exited with code $exitCode]'
                : output,
          ),
        );
      });
      _scrollTerminalToBottom(target);
      if (afterComplete != null) {
        await afterComplete();
      }
    } catch (error) {
      setState(() {
        target.records.add(
          TerminalRecord(
            prompt: prompt,
            command: trimmedCommand,
            output: '$error',
          ),
        );
      });
      _scrollTerminalToBottom(target);
    } finally {
      target.activeProcess = null;
      if (mounted) {
        setState(() => target.isRunning = false);
        _scrollTerminalToBottom(target);
      }
    }
  }

  Future<void> _runTerminalCommand() async {
    if (_workspacePath == null) {
      final target = _activeTerminal;
      if (target != null) {
        _appendTerminal(target, 'Choose a workspace folder first.\n');
      }
      return;
    }
    final target = _activeTerminal;
    if (target == null) return;
    final command = target.commandController.text.trim();
    if (command.isEmpty) return;
    var historyChanged = false;
    if (target.commandHistory.isEmpty ||
        target.commandHistory.last != command) {
      target.commandHistory.add(command);
      historyChanged = true;
    }
    if (_savedTerminalHistory.isEmpty ||
        _savedTerminalHistory.last != command) {
      _savedTerminalHistory.add(command);
      if (_savedTerminalHistory.length > 300) {
        _savedTerminalHistory = List<String>.from(
          _savedTerminalHistory.sublist(_savedTerminalHistory.length - 300),
        );
      }
      historyChanged = true;
    }
    if (historyChanged) {
      unawaited(_persistTerminalHistory());
    }
    target.historyIndex = null;
    target.historyDraft = '';
    target.commandController.clear();
    _clearTerminalSuggestions(target);
    await _runCommand(
        command: command, workingDirectory: target.lastCwd, session: target);
  }

  Future<void> _refreshTree() async {
    if (_workspacePath == null) return;
    await _openWorkspace(_workspacePath!);
  }

  highlight.Mode? _detectLanguage(String path) {
    final extension = path.split('.').last.toLowerCase();
    return switch (extension) {
      'js' || 'mjs' || 'cjs' => javascript,
      'ts' || 'tsx' => typescript,
      'jsx' => javascript,
      'dart' => dart,
      'py' => python,
      'java' => java,
      'cs' => cs,
      'cpp' || 'cxx' || 'cc' || 'c' || 'h' || 'hpp' => cpp,
      'go' => go,
      'rs' => rust,
      'php' => php,
      'rb' => ruby,
      'swift' => swift,
      'kt' => kotlin,
      'html' || 'htm' => xml,
      'xml' || 'svg' => xml,
      'css' || 'scss' => css,
      'v' || 'vh' || 'sv' || 'svh' => verilog,
      'vhd' || 'vhdl' => vhdl,
      'json' => json,
      'yml' || 'yaml' => yaml,
      'sql' => sql,
      _ => null,
    };
  }

  Future<void> _stopCommand() async {
    final process = _activeTerminal?.activeProcess;
    if (process == null) return;
    process.kill();
    final target = _activeTerminal;
    if (target != null) {
      _appendTerminal(target, '[process stopped]\n');
    }
  }

  void _toggleTerminalExpand() {
    setState(() {
      if (_terminalExpanded) {
        _terminalHeight = _lastTerminalHeight.clamp(160, 420);
        _terminalExpanded = false;
      } else {
        _lastTerminalHeight = _terminalHeight;
        _terminalHeight = 420;
        _terminalExpanded = true;
      }
    });
  }

  void _hideTerminal() {
    setState(() => _showTerminal = false);
  }

  void _toggleTerminalVisibility() {
    setState(() {
      _showTerminal = !_showTerminal;
      if (_showTerminal && _terminalHeight < 120) {
        _terminalHeight = _lastTerminalHeight.clamp(160, 420);
      }
    });
  }

  void _toggleSidePanelVisibility() {
    setState(() => _showWorkbenchPanel = !_showWorkbenchPanel);
  }

  void _showPanel(String panel) {
    setState(() {
      _activePanel = panel;
      _showWorkbenchPanel = true;
    });
  }

  void _focusProjectSearch() {
    _showPanel('explorer');
    _projectSearchFocusNode.requestFocus();
  }

  Future<void> _runContentSearch() async {
    final query = _contentSearchController.text.trim();
    if (query.isEmpty || _workspacePath == null) {
      setState(() => _contentSearchResults = []);
      return;
    }

    setState(() => _searchingFileContents = true);
    try {
      final results = <ProjectSearchResult>[];
      final lowerQuery = query.toLowerCase();
      for (final node in _flattenFiles(_nodes)) {
        if (results.length >= 100 || _looksBinaryFile(node.path)) continue;
        final file = File(node.path);
        if (!await file.exists()) continue;
        final size = await file.length();
        if (size > _maxSharedFileBytes) continue;
        final lines = await file.readAsLines();
        for (var i = 0; i < lines.length; i++) {
          final line = lines[i];
          if (line.toLowerCase().contains(lowerQuery)) {
            results.add(ProjectSearchResult(
              filePath: node.path,
              fileName: node.name,
              lineNumber: i + 1,
              preview: line.trim(),
            ));
            if (results.length >= 100) break;
          }
        }
      }
      if (!mounted) return;
      setState(() => _contentSearchResults = results);
    } finally {
      if (mounted) {
        setState(() => _searchingFileContents = false);
      }
    }
  }

  void _appendTerminal(TerminalSession session, String text) {
    if (!mounted) return;
    setState(() {
      session.records.add(
        TerminalRecord(
          prompt: '${session.shellLabel} ${session.lastCwd}>',
          command: '',
          output: text.trimRight(),
        ),
      );
    });
    _scrollTerminalToBottom(session);
  }

  void _createTerminalSession({String? name}) {
    final id = _terminalSeed++;
    final session = TerminalSession(
      id: id,
      title: name ?? 'terminal-$id',
      shellLabel: 'PS',
      lastCwd: _normalizeTerminalPath(_workspacePath ?? Directory.current.path),
    );
    session.commandHistory.addAll(_savedTerminalHistory);
    session.focusNode.addListener(() {
      if (!mounted) return;
      if (!session.focusNode.hasFocus && session.suggestions.isNotEmpty) {
        setState(() => _clearTerminalSuggestions(session));
      }
    });
    setState(() {
      _terminals = [..._terminals, session];
      _activeTerminalId = session.id;
      _showTerminal = true;
    });
    _scrollTerminalToBottom(session);
  }

  void _closeTerminalSession(int id) {
    final session = _terminals.firstWhere((item) => item.id == id);
    session.activeProcess?.kill();
    session.commandController.dispose();
    session.scrollController.dispose();
    session.focusNode.dispose();
    final remaining = _terminals.where((item) => item.id != id).toList();
    setState(() {
      _terminals = remaining;
      _activeTerminalId = remaining.isEmpty ? null : remaining.last.id;
    });
    if (_terminals.isEmpty) {
      _createTerminalSession(name: 'powershell');
    }
  }

  void _handleActivityTap(String panel) {
    setState(() {
      if (_showWorkbenchPanel && _activePanel == panel) {
        _showWorkbenchPanel = false;
      } else {
        _activePanel = panel;
        _showWorkbenchPanel = true;
      }
    });
  }

  void _toggleExtension(String id) {
    setState(() {
      if (_installedExtensions.contains(id)) {
        _installedExtensions.remove(id);
      } else {
        _installedExtensions.add(id);
      }
    });
  }

  @override
  void dispose() {
    _assistantContextTimer?.cancel();
    _projectSearchController.dispose();
    _projectSearchFocusNode.dispose();
    _contentSearchController.dispose();
    _autoOpeningRecentProject = false;
    unawaited(_stopPreviewServer());
    for (final timer in _serverSyncTimers.values) {
      timer.cancel();
    }
    for (final file in _openFiles) {
      file.controller.dispose();
    }
    for (final session in _terminals) {
      session.activeProcess?.kill();
      session.commandController.dispose();
      session.scrollController.dispose();
      session.focusNode.dispose();
    }
    super.dispose();
  }

  Widget _buildSharedProjectBar() {
    final project = _sharedProject;
    final projectName = '${project?['name'] ?? 'No server project'}';
    final fileCount = project?['file_count'] ??
        (project?['files'] as List<dynamic>? ?? const []).length;
    final updatedBy = '${project?['updated_by_name'] ?? ''}'.trim();
    final updatedAt = '${project?['updated_at'] ?? ''}'.trim();
    final title = _hasSharedProjectContext
        ? '$projectName${project == null ? '' : ' - $fileCount files'}'
        : 'Server project needs a selected trainee';
    final subtitle = project == null
        ? 'Open Folder creates the server copy. Open Recent downloads an existing copy.'
        : 'Last update${updatedBy.isEmpty ? '' : ' by $updatedBy'}${updatedAt.isEmpty ? '' : ' at $updatedAt'}';

    return Container(
      width: double.infinity,
      padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 10),
      decoration: BoxDecoration(
        color: _panelBackground,
        borderRadius: BorderRadius.circular(8),
        border: Border.all(color: _panelBorder),
      ),
      child: Row(
        children: [
          Icon(
            _syncingSharedProject
                ? Icons.sync_rounded
                : Icons.cloud_sync_outlined,
            color:
                _syncingSharedProject ? const Color(0xFF86EFAC) : _cursorColor,
            size: 18,
          ),
          const SizedBox(width: 10),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  title,
                  overflow: TextOverflow.ellipsis,
                  style: TextStyle(
                    color: _textPrimary,
                    fontSize: 12.5,
                    fontWeight: FontWeight.w700,
                  ),
                ),
                const SizedBox(height: 2),
                Text(
                  _sharedProjectNotice ?? subtitle,
                  overflow: TextOverflow.ellipsis,
                  style: TextStyle(
                    color: _textMuted,
                    fontSize: 11.5,
                  ),
                ),
              ],
            ),
          ),
          const SizedBox(width: 10),
          if (_syncingSharedProject)
            const SizedBox(
              width: 18,
              height: 18,
              child: CircularProgressIndicator(strokeWidth: 2),
            )
          else if (widget.currentUserRole == 'trainer' &&
              _activeServerProjectId != null)
            Row(
              mainAxisSize: MainAxisSize.min,
              children: [
                const Text(
                  'Company trainers',
                  style: TextStyle(color: Color(0xFFCBD5E1), fontSize: 12),
                ),
                Switch(
                  value: _shareWithCompanyTrainers,
                  onChanged: _updateCompanySharing,
                ),
              ],
            ),
        ],
      ),
    );
  }

  Future<void> _showRecentProjectsDialog() async {
    await _loadRecentProjects();
    if (!mounted) return;

    final selected = await showDialog<int>(
      context: context,
      builder: (context) => Dialog(
        backgroundColor: const Color(0xFF1F2937),
        child: ConstrainedBox(
          constraints: const BoxConstraints(maxWidth: 720, maxHeight: 520),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              Container(
                width: double.infinity,
                padding:
                    const EdgeInsets.symmetric(horizontal: 16, vertical: 12),
                decoration: const BoxDecoration(
                  border: Border(bottom: BorderSide(color: Color(0xFF334155))),
                ),
                child: const Text(
                  'Open Recent',
                  style: TextStyle(
                    color: Color(0xFFE5EEF9),
                    fontWeight: FontWeight.w800,
                  ),
                ),
              ),
              Expanded(
                child: _recentProjects.isEmpty
                    ? const Center(
                        child: Text(
                          'No server projects yet.',
                          style: TextStyle(color: Color(0xFF94A3B8)),
                        ),
                      )
                    : ListView.builder(
                        padding: const EdgeInsets.all(12),
                        itemCount: _recentProjects.length,
                        itemBuilder: (context, index) {
                          final project =
                              _recentProjects[index] as Map<String, dynamic>;
                          final projectId = project['id'] is int
                              ? project['id'] as int
                              : int.tryParse('${project['id']}');
                          return Card(
                            color: const Color(0xFF111827),
                            child: ListTile(
                              leading: const Icon(Icons.folder_copy_outlined,
                                  color: Color(0xFF93C5FD)),
                              title: Text(
                                '${project['name'] ?? 'Project'}',
                                style:
                                    const TextStyle(color: Color(0xFFE5EEF9)),
                              ),
                              subtitle: Text(
                                '${project['trainee_name'] ?? 'Trainee'} - ${project['file_count'] ?? 0} files - ${project['updated_at'] ?? ''}',
                                maxLines: 2,
                                overflow: TextOverflow.ellipsis,
                                style:
                                    const TextStyle(color: Color(0xFF94A3B8)),
                              ),
                              trailing: _truthy(
                                      project['share_with_company_trainers'])
                                  ? const Icon(Icons.groups_2_outlined,
                                      color: Color(0xFF86EFAC))
                                  : null,
                              onTap: projectId == null
                                  ? null
                                  : () => Navigator.of(context).pop(projectId),
                            ),
                          );
                        },
                      ),
              ),
            ],
          ),
        ),
      ),
    );

    if (selected != null) {
      await _openServerProject(selected);
    }
  }

  Future<void> _updateCompanySharing(bool value) async {
    final projectId = _activeServerProjectId;
    if (projectId == null) return;
    setState(() {
      _shareWithCompanyTrainers = value;
      _syncingSharedProject = true;
    });

    try {
      final response = await http
          .patch(
            _trainingUri('/training/projects/$projectId/share'),
            headers: _sharedProjectHeaders,
            body: jsonEncode({'shareWithCompanyTrainers': value}),
          )
          .timeout(const Duration(seconds: 15));
      final body = _decodeSharedProjectResponse(response);
      if (!mounted) return;
      setState(() {
        _sharedProject =
            body['project'] as Map<String, dynamic>? ?? _sharedProject;
        _shareWithCompanyTrainers =
            _truthy(_sharedProject?['share_with_company_trainers']);
        _syncingSharedProject = false;
        _sharedProjectNotice = value
            ? 'Shared with company trainers.'
            : 'Company trainer sharing is off.';
      });
      await _loadRecentProjects();
    } catch (error) {
      if (!mounted) return;
      setState(() {
        _shareWithCompanyTrainers = !value;
        _syncingSharedProject = false;
        _sharedProjectNotice = error.toString();
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    super.build(context);
    final activeFile = _activeFile;
    final activeTerminal = _activeTerminal;

    return Shortcuts(
      shortcuts: const <ShortcutActivator, Intent>{
        SingleActivator(LogicalKeyboardKey.keyS, control: true):
            _SaveActiveFileIntent(),
        SingleActivator(LogicalKeyboardKey.keyS, meta: true):
            _SaveActiveFileIntent(),
        SingleActivator(LogicalKeyboardKey.keyJ, control: true):
            _ToggleTerminalIntent(),
        SingleActivator(LogicalKeyboardKey.keyJ, meta: true):
            _ToggleTerminalIntent(),
        SingleActivator(LogicalKeyboardKey.backquote, control: true):
            _ToggleTerminalIntent(),
        SingleActivator(LogicalKeyboardKey.backquote, meta: true):
            _ToggleTerminalIntent(),
        SingleActivator(LogicalKeyboardKey.keyB, control: true):
            _ToggleSidePanelIntent(),
        SingleActivator(LogicalKeyboardKey.keyB, meta: true):
            _ToggleSidePanelIntent(),
        SingleActivator(LogicalKeyboardKey.keyE, control: true, shift: true):
            _ShowExplorerIntent(),
        SingleActivator(LogicalKeyboardKey.keyE, meta: true, shift: true):
            _ShowExplorerIntent(),
        SingleActivator(LogicalKeyboardKey.keyX, control: true, shift: true):
            _ShowExtensionsIntent(),
        SingleActivator(LogicalKeyboardKey.keyX, meta: true, shift: true):
            _ShowExtensionsIntent(),
        SingleActivator(LogicalKeyboardKey.keyD, control: true, shift: true):
            _ShowRunPanelIntent(),
        SingleActivator(LogicalKeyboardKey.keyD, meta: true, shift: true):
            _ShowRunPanelIntent(),
        SingleActivator(LogicalKeyboardKey.keyP, control: true):
            _FocusProjectSearchIntent(),
        SingleActivator(LogicalKeyboardKey.keyP, meta: true):
            _FocusProjectSearchIntent(),
        SingleActivator(LogicalKeyboardKey.keyF, control: true):
            _FocusProjectSearchIntent(),
        SingleActivator(LogicalKeyboardKey.keyF, meta: true):
            _FocusProjectSearchIntent(),
        SingleActivator(LogicalKeyboardKey.keyO, control: true):
            _OpenFolderIntent(),
        SingleActivator(LogicalKeyboardKey.keyO, meta: true):
            _OpenFolderIntent(),
        SingleActivator(LogicalKeyboardKey.keyN, control: true, shift: true):
            _NewProjectIntent(),
        SingleActivator(LogicalKeyboardKey.keyN, meta: true, shift: true):
            _NewProjectIntent(),
        SingleActivator(LogicalKeyboardKey.keyN, control: true):
            _NewFileIntent(),
        SingleActivator(LogicalKeyboardKey.keyN, meta: true): _NewFileIntent(),
        SingleActivator(LogicalKeyboardKey.keyW, control: true):
            _CloseActiveFileIntent(),
        SingleActivator(LogicalKeyboardKey.keyW, meta: true):
            _CloseActiveFileIntent(),
        SingleActivator(LogicalKeyboardKey.keyW, control: true, shift: true):
            _CloseAllFilesIntent(),
        SingleActivator(LogicalKeyboardKey.keyW, meta: true, shift: true):
            _CloseAllFilesIntent(),
      },
      child: Actions(
        actions: <Type, Action<Intent>>{
          _SaveActiveFileIntent: CallbackAction<_SaveActiveFileIntent>(
            onInvoke: (_) {
              unawaited(_saveActiveFile());
              return null;
            },
          ),
          _ToggleTerminalIntent: CallbackAction<_ToggleTerminalIntent>(
            onInvoke: (_) {
              _toggleTerminalVisibility();
              return null;
            },
          ),
          _ToggleSidePanelIntent: CallbackAction<_ToggleSidePanelIntent>(
            onInvoke: (_) {
              _toggleSidePanelVisibility();
              return null;
            },
          ),
          _ShowExplorerIntent: CallbackAction<_ShowExplorerIntent>(
            onInvoke: (_) {
              _showPanel('explorer');
              return null;
            },
          ),
          _ShowExtensionsIntent: CallbackAction<_ShowExtensionsIntent>(
            onInvoke: (_) {
              _showPanel('extensions');
              return null;
            },
          ),
          _ShowRunPanelIntent: CallbackAction<_ShowRunPanelIntent>(
            onInvoke: (_) {
              _showPanel('run');
              return null;
            },
          ),
          _FocusProjectSearchIntent: CallbackAction<_FocusProjectSearchIntent>(
            onInvoke: (_) {
              _focusProjectSearch();
              return null;
            },
          ),
          _OpenFolderIntent: CallbackAction<_OpenFolderIntent>(
            onInvoke: (_) {
              unawaited(_pickWorkspace());
              return null;
            },
          ),
          _NewProjectIntent: CallbackAction<_NewProjectIntent>(
            onInvoke: (_) {
              unawaited(_createProject());
              return null;
            },
          ),
          _NewFileIntent: CallbackAction<_NewFileIntent>(
            onInvoke: (_) {
              unawaited(_createFile());
              return null;
            },
          ),
          _CloseActiveFileIntent: CallbackAction<_CloseActiveFileIntent>(
            onInvoke: (_) {
              final file = _activeFile;
              if (file != null) {
                _closeOpenFile(file);
              }
              return null;
            },
          ),
          _CloseAllFilesIntent: CallbackAction<_CloseAllFilesIntent>(
            onInvoke: (_) {
              _closeAllFiles();
              return null;
            },
          ),
        },
        child: Column(
          children: [
            Container(
              padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 12),
              decoration: BoxDecoration(
                color: _codeHeaderBackground,
                border: Border(bottom: BorderSide(color: _codeHeaderBorder)),
              ),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Row(
                    children: [
                      const Icon(Icons.code_rounded,
                          color: Color(0xFF38BDF8), size: 22),
                      const SizedBox(width: 10),
                      Expanded(
                        child: SizedBox(
                          height: 36,
                          child: TextField(
                            controller: _projectSearchController,
                            focusNode: _projectSearchFocusNode,
                            onChanged: (_) => setState(() {}),
                            style: TextStyle(color: _textPrimary),
                            decoration: InputDecoration(
                              hintText: 'Search files in project',
                              prefixIcon:
                                  const Icon(Icons.search_rounded, size: 18),
                              suffixIcon: _projectSearchController.text.isEmpty
                                  ? null
                                  : IconButton(
                                      onPressed: () {
                                        _projectSearchController.clear();
                                        setState(() {});
                                      },
                                      icon: const Icon(Icons.close_rounded,
                                          size: 16),
                                    ),
                            ),
                          ),
                        ),
                      ),
                      const SizedBox(width: 12),
                      SingleChildScrollView(
                        scrollDirection: Axis.horizontal,
                        child: Row(
                          children: [
                            PopupMenuButton<String>(
                              tooltip: 'File',
                              color: _panelBackground,
                              onSelected: (value) =>
                                  unawaited(_handleTopMenuAction(value)),
                              itemBuilder: (_) => [
                                _menuItem(
                                  'file_new_project',
                                  'New Project',
                                  shortcut: 'Ctrl+Shift+N',
                                  icon: Icons.dashboard_customize_outlined,
                                ),
                                _menuItem(
                                  'file_new_file',
                                  'New File',
                                  shortcut: 'Ctrl+N',
                                  icon: Icons.note_add_outlined,
                                ),
                                _menuItem(
                                  'file_new_folder',
                                  'New Folder',
                                  icon: Icons.create_new_folder_outlined,
                                ),
                                const PopupMenuDivider(),
                                _menuItem(
                                  'file_open_folder',
                                  'Open Folder',
                                  shortcut: 'Ctrl+O',
                                  icon: Icons.folder_open_outlined,
                                ),
                                _menuItem(
                                  'file_open_recent',
                                  'Open Recent',
                                  icon: Icons.history_rounded,
                                  enabled: !_loadingRecentProjects,
                                ),
                                const PopupMenuDivider(),
                                _menuItem(
                                  'file_save',
                                  'Save',
                                  shortcut: 'Ctrl+S',
                                  icon: Icons.save_outlined,
                                  enabled: activeFile != null,
                                ),
                              ],
                              child: Container(
                                padding: const EdgeInsets.symmetric(
                                    horizontal: 14, vertical: 8),
                                decoration: BoxDecoration(
                                  color: _codeToolbarButtonBackground,
                                  borderRadius: BorderRadius.circular(8),
                                  border: Border.all(
                                      color: _codeToolbarButtonBorder),
                                ),
                                child: Text(
                                  'File',
                                  style: TextStyle(
                                    color: _codeToolbarButtonText,
                                    fontWeight: FontWeight.w600,
                                  ),
                                ),
                              ),
                            ),
                            const SizedBox(width: 8),
                            PopupMenuButton<String>(
                              tooltip: 'Project',
                              color: _panelBackground,
                              onSelected: (value) =>
                                  unawaited(_handleTopMenuAction(value)),
                              itemBuilder: (_) => [
                                _menuItem(
                                  'project_refresh',
                                  'Refresh',
                                  icon: Icons.refresh_rounded,
                                  enabled: _workspacePath != null,
                                ),
                                _menuItem(
                                  'project_preview',
                                  'Preview Active HTML',
                                  icon: Icons.visibility_outlined,
                                  enabled: _liveServerEnabled &&
                                      activeFile != null &&
                                      _isHtmlFilePath(activeFile.path),
                                ),
                              ],
                              child: Container(
                                padding: const EdgeInsets.symmetric(
                                    horizontal: 14, vertical: 8),
                                decoration: BoxDecoration(
                                  color: _codeToolbarButtonBackground,
                                  borderRadius: BorderRadius.circular(8),
                                  border: Border.all(
                                      color: _codeToolbarButtonBorder),
                                ),
                                child: Text(
                                  'Project',
                                  style: TextStyle(
                                    color: _codeToolbarButtonText,
                                    fontWeight: FontWeight.w600,
                                  ),
                                ),
                              ),
                            ),
                            const SizedBox(width: 8),
                            PopupMenuButton<String>(
                              tooltip: 'Git',
                              color: _panelBackground,
                              onSelected: (value) =>
                                  unawaited(_handleTopMenuAction(value)),
                              itemBuilder: (_) => [
                                _menuItem(
                                  'git_status',
                                  'Status',
                                  icon: Icons.call_split_outlined,
                                  enabled: _workspacePath != null,
                                ),
                                _menuItem(
                                  'git_pull',
                                  'Pull',
                                  icon: Icons.download_outlined,
                                  enabled: _workspacePath != null,
                                ),
                                _menuItem(
                                  'git_commit',
                                  'Commit',
                                  icon: Icons.upload_file_outlined,
                                  enabled: _workspacePath != null,
                                ),
                              ],
                              child: Container(
                                padding: const EdgeInsets.symmetric(
                                    horizontal: 14, vertical: 8),
                                decoration: BoxDecoration(
                                  color: _codeToolbarButtonBackground,
                                  borderRadius: BorderRadius.circular(8),
                                  border: Border.all(
                                      color: _codeToolbarButtonBorder),
                                ),
                                child: Text(
                                  'Git',
                                  style: TextStyle(
                                    color: _codeToolbarButtonText,
                                    fontWeight: FontWeight.w600,
                                  ),
                                ),
                              ),
                            ),
                            const SizedBox(width: 8),
                            PopupMenuButton<String>(
                              tooltip: 'View',
                              color: _panelBackground,
                              onSelected: (value) =>
                                  unawaited(_handleTopMenuAction(value)),
                              itemBuilder: (_) => [
                                _menuItem(
                                  'view_toggle_side',
                                  _showWorkbenchPanel
                                      ? 'Hide Side Panel'
                                      : 'Show Side Panel',
                                  icon: _showWorkbenchPanel
                                      ? Icons.menu_open_rounded
                                      : Icons.menu_rounded,
                                ),
                                _menuItem(
                                  'view_toggle_terminal',
                                  _showTerminal
                                      ? 'Hide Terminal'
                                      : 'Show Terminal',
                                  icon: _showTerminal
                                      ? Icons.terminal_rounded
                                      : Icons.terminal_outlined,
                                ),
                              ],
                              child: Container(
                                padding: const EdgeInsets.symmetric(
                                    horizontal: 14, vertical: 8),
                                decoration: BoxDecoration(
                                  color: _codeToolbarButtonBackground,
                                  borderRadius: BorderRadius.circular(8),
                                  border: Border.all(
                                      color: _codeToolbarButtonBorder),
                                ),
                                child: Text(
                                  'View',
                                  style: TextStyle(
                                    color: _codeToolbarButtonText,
                                    fontWeight: FontWeight.w600,
                                  ),
                                ),
                              ),
                            ),
                            const SizedBox(width: 8),
                            IconButton(
                              tooltip: _showWorkbenchPanel
                                  ? 'Hide side panel'
                                  : 'Show side panel',
                              onPressed: _toggleSidePanelVisibility,
                              icon: Icon(_showWorkbenchPanel
                                  ? Icons.menu_open_rounded
                                  : Icons.menu_rounded),
                            ),
                            IconButton(
                              tooltip: _showTerminal
                                  ? 'Hide terminal'
                                  : 'Show terminal',
                              onPressed: _toggleTerminalVisibility,
                              icon: Icon(_showTerminal
                                  ? Icons.terminal_rounded
                                  : Icons.terminal_outlined),
                            ),
                          ],
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 10),
                  _buildSharedProjectBar(),
                ],
              ),
            ),
            Expanded(
              child: LayoutBuilder(
                builder: (context, constraints) {
                  final clampedWorkbenchWidth = _workbenchWidth
                      .clamp(180.0, constraints.maxWidth * 0.45)
                      .toDouble();
                  return Row(
                    children: [
                      Container(
                        width: 58,
                        color: _activityRailBackground,
                        child: Column(
                          children: [
                            const SizedBox(height: 12),
                            _ActivityIcon(
                              icon: Icons.folder_copy_outlined,
                              selected: _showWorkbenchPanel &&
                                  _activePanel == 'explorer',
                              tooltip: 'Explorer',
                              onTap: () => _handleActivityTap('explorer'),
                            ),
                            _ActivityIcon(
                              icon: Icons.play_circle_outline_rounded,
                              selected:
                                  _showWorkbenchPanel && _activePanel == 'run',
                              tooltip: 'Run & Build',
                              onTap: () => _handleActivityTap('run'),
                            ),
                            _ActivityIcon(
                              icon: Icons.manage_search_outlined,
                              selected: _showWorkbenchPanel &&
                                  _activePanel == 'search',
                              tooltip: 'Search in files',
                              onTap: () => _handleActivityTap('search'),
                            ),
                            _ActivityIcon(
                              icon: Icons.extension_outlined,
                              selected: _showWorkbenchPanel &&
                                  _activePanel == 'extensions',
                              tooltip: 'Extensions',
                              onTap: () => _handleActivityTap('extensions'),
                            ),
                          ],
                        ),
                      ),
                      if (_showWorkbenchPanel)
                        SizedBox(
                          width: clampedWorkbenchWidth,
                          child: Row(
                            children: [
                              Expanded(
                                child: Container(
                                  decoration: BoxDecoration(
                                    color: _panelBackground,
                                    border: Border(
                                        right: BorderSide(color: _panelBorder)),
                                  ),
                                  child: _loadingTree
                                      ? const Center(
                                          child: CircularProgressIndicator())
                                      : _buildSidePanel(context),
                                ),
                              ),
                              _VerticalResizeHandle(
                                onDrag: (delta) => setState(() {
                                  _workbenchWidth = (_workbenchWidth + delta)
                                      .clamp(180, constraints.maxWidth * 0.45);
                                }),
                              ),
                            ],
                          ),
                        ),
                      Expanded(
                        child: Column(
                          children: [
                            Container(
                              height: 52,
                              color: _tabStripBackground,
                              child: ListView(
                                scrollDirection: Axis.horizontal,
                                padding: const EdgeInsets.symmetric(
                                    horizontal: 8, vertical: 8),
                                children: [
                                  for (final file in _openFiles)
                                    Padding(
                                      padding: const EdgeInsets.only(right: 8),
                                      child: GestureDetector(
                                        behavior: HitTestBehavior.opaque,
                                        onSecondaryTapDown: (details) {
                                          setState(() =>
                                              _activeFilePath = file.path);
                                          _scheduleAssistantContextEmit();
                                          _showOpenFileMenu(
                                              file, details.globalPosition);
                                        },
                                        child: InputChip(
                                          selected:
                                              file.path == _activeFilePath,
                                          label: Text(file.isDirty
                                              ? '${file.name} *'
                                              : file.name),
                                          selectedColor: _accentStrong,
                                          backgroundColor:
                                              _terminalChipBackground,
                                          labelStyle:
                                              TextStyle(color: _textPrimary),
                                          onPressed: () {
                                            setState(() =>
                                                _activeFilePath = file.path);
                                            _scheduleAssistantContextEmit();
                                          },
                                          onDeleted: () => _closeOpenFile(file),
                                        ),
                                      ),
                                    ),
                                ],
                              ),
                            ),
                            Expanded(
                              child: activeFile == null
                                  ? const Center(
                                      child: Text(
                                          'Open a file from Explorer or create a new project.'),
                                    )
                                  : Container(
                                      color: _editorShellBackground,
                                      padding: const EdgeInsets.all(14),
                                      child: CodeTheme(
                                        data:
                                            CodeThemeData(styles: _editorTheme),
                                        child: Theme(
                                          data: Theme.of(context).copyWith(
                                            inputDecorationTheme:
                                                const InputDecorationTheme(
                                              filled: false,
                                              fillColor: Colors.transparent,
                                              border: InputBorder.none,
                                              enabledBorder: InputBorder.none,
                                              disabledBorder: InputBorder.none,
                                              focusedBorder: InputBorder.none,
                                              contentPadding: EdgeInsets.zero,
                                            ),
                                            textSelectionTheme:
                                                TextSelectionThemeData(
                                              cursorColor: _cursorColor,
                                              selectionColor: _selectionColor,
                                              selectionHandleColor:
                                                  _selectionHandleColor,
                                            ),
                                          ),
                                          child: CodeField(
                                            controller: activeFile.controller,
                                            cursorColor: _cursorColor,
                                            textStyle: TextStyle(
                                              color: _textPrimary,
                                              fontFamily: 'Consolas',
                                              fontSize: 14,
                                              height: 1.55,
                                            ),
                                            lineNumberStyle: LineNumberStyle(
                                              width: 54,
                                              margin: 12,
                                              background: _lineNumberBackground,
                                              textStyle: TextStyle(
                                                color: _textMuted,
                                                fontFamily: 'Consolas',
                                                fontSize: 12,
                                                height: 1.55,
                                              ),
                                            ),
                                            expands: true,
                                            wrap: false,
                                            background: _editorBackground,
                                          ),
                                        ),
                                      ),
                                    ),
                            ),
                          ],
                        ),
                      ),
                    ],
                  );
                },
              ),
            ),
            if (_showTerminal)
              Column(
                children: [
                  _HorizontalResizeHandle(
                    onDrag: (delta) => setState(() {
                      _terminalHeight =
                          (_terminalHeight - delta).clamp(160, 420);
                      _terminalExpanded = false;
                    }),
                  ),
                  SizedBox(
                    height: _terminalHeight,
                    child: Container(
                      decoration: BoxDecoration(
                        color: _terminalBackground,
                        border: Border(top: BorderSide(color: _panelBorder)),
                      ),
                      child: Row(
                        children: [
                          Expanded(
                            child: Column(
                              children: [
                                Container(
                                  padding: const EdgeInsets.symmetric(
                                      horizontal: 12, vertical: 8),
                                  decoration: BoxDecoration(
                                    color: _terminalHeaderBackground,
                                    border: Border(
                                        bottom:
                                            BorderSide(color: _panelBorder)),
                                  ),
                                  child: Row(
                                    children: [
                                      Container(
                                        padding: const EdgeInsets.symmetric(
                                            horizontal: 10, vertical: 6),
                                        decoration: BoxDecoration(
                                          border: Border(
                                            bottom: BorderSide(
                                              color: _accent,
                                              width: 2,
                                            ),
                                          ),
                                        ),
                                        child: Row(
                                          mainAxisSize: MainAxisSize.min,
                                          children: [
                                            Icon(Icons.terminal_rounded,
                                                color: _textPrimary, size: 16),
                                            const SizedBox(width: 8),
                                            Text(
                                              'TERMINAL',
                                              style: Theme.of(context)
                                                  .textTheme
                                                  .labelLarge
                                                  ?.copyWith(
                                                    color: _textPrimary,
                                                    fontWeight: FontWeight.w700,
                                                    letterSpacing: 0.8,
                                                  ),
                                            ),
                                          ],
                                        ),
                                      ),
                                      const SizedBox(width: 12),
                                      Expanded(
                                        child: SizedBox(
                                          height: 36,
                                          child: ListView(
                                            scrollDirection: Axis.horizontal,
                                            children: [
                                              for (final terminal in _terminals)
                                                Padding(
                                                  padding:
                                                      const EdgeInsets.only(
                                                          right: 8),
                                                  child: InputChip(
                                                    selected: terminal.id ==
                                                        _activeTerminalId,
                                                    showCheckmark: false,
                                                    selectedColor:
                                                        _accentStrong,
                                                    backgroundColor:
                                                        _terminalChipBackground,
                                                    side: BorderSide(
                                                      color: terminal.id ==
                                                              _activeTerminalId
                                                          ? _accent
                                                          : _panelBorder,
                                                    ),
                                                    avatar: Icon(
                                                      Icons.terminal_rounded,
                                                      size: 16,
                                                      color: terminal.isRunning
                                                          ? const Color(
                                                              0xFF86EFAC)
                                                          : _textPrimary,
                                                    ),
                                                    label: Text(
                                                      terminal.isRunning
                                                          ? 'PS • running'
                                                          : 'PS',
                                                      style: TextStyle(
                                                          color: _textPrimary),
                                                    ),
                                                    onPressed: () => setState(
                                                        () =>
                                                            _activeTerminalId =
                                                                terminal.id),
                                                    onDeleted: _terminals
                                                                .length >
                                                            1
                                                        ? () =>
                                                            _closeTerminalSession(
                                                                terminal.id)
                                                        : null,
                                                  ),
                                                ),
                                            ],
                                          ),
                                        ),
                                      ),
                                      if (activeTerminal != null)
                                        Padding(
                                          padding:
                                              const EdgeInsets.only(left: 12),
                                          child: ConstrainedBox(
                                            constraints: const BoxConstraints(
                                                maxWidth: 320),
                                            child: Text(
                                              activeTerminal.lastCwd,
                                              overflow: TextOverflow.ellipsis,
                                              style: TextStyle(
                                                color: _textMuted,
                                                fontSize: 12,
                                              ),
                                            ),
                                          ),
                                        ),
                                      IconButton(
                                        onPressed: () => _createTerminalSession(
                                            name: 'powershell'),
                                        icon: const Icon(Icons.add_rounded),
                                        tooltip: 'New terminal',
                                      ),
                                      PopupMenuButton<String>(
                                        tooltip: 'Terminal actions',
                                        icon: const Icon(
                                            Icons.more_horiz_rounded,
                                            color: Color(0xFFCBD5E1),
                                            size: 18),
                                        color: const Color(0xFF1F2937),
                                        onSelected: (value) {
                                          final terminal = activeTerminal;
                                          if (terminal == null) return;
                                          switch (value) {
                                            case 'clear':
                                              setState(() =>
                                                  terminal.records.clear());
                                              break;
                                            case 'copy_path':
                                              Clipboard.setData(ClipboardData(
                                                  text: terminal.lastCwd));
                                              break;
                                            case 'stop':
                                              _stopCommand();
                                              break;
                                          }
                                        },
                                        itemBuilder: (context) => [
                                          const PopupMenuItem<String>(
                                            value: 'clear',
                                            child: Text('Clear terminal',
                                                style: TextStyle(
                                                    color: Color(0xFFE5EEF9))),
                                          ),
                                          const PopupMenuItem<String>(
                                            value: 'copy_path',
                                            child: Text('Copy path',
                                                style: TextStyle(
                                                    color: Color(0xFFE5EEF9))),
                                          ),
                                          if (activeTerminal?.isRunning == true)
                                            const PopupMenuItem<String>(
                                              value: 'stop',
                                              child: Text('Stop command',
                                                  style: TextStyle(
                                                      color:
                                                          Color(0xFFE5EEF9))),
                                            ),
                                        ],
                                      ),
                                      IconButton(
                                        onPressed: _toggleTerminalExpand,
                                        tooltip: _terminalExpanded
                                            ? 'Restore terminal'
                                            : 'Maximize terminal',
                                        icon: Icon(
                                          _terminalExpanded
                                              ? Icons.fullscreen_exit_rounded
                                              : Icons.crop_free_rounded,
                                          color: const Color(0xFFCBD5E1),
                                          size: 18,
                                        ),
                                      ),
                                      IconButton(
                                        onPressed: _hideTerminal,
                                        tooltip: 'Hide terminal',
                                        icon: const Icon(Icons.close_rounded,
                                            color: Color(0xFFCBD5E1), size: 18),
                                      ),
                                      if (activeTerminal?.isRunning == true)
                                        TextButton(
                                          onPressed: _stopCommand,
                                          child: const Text('Stop'),
                                        ),
                                    ],
                                  ),
                                ),
                                Expanded(
                                  child: Container(
                                    color: const Color(0xFF2B313B),
                                    child: Padding(
                                      padding: const EdgeInsets.all(14),
                                      child: SingleChildScrollView(
                                        controller:
                                            activeTerminal?.scrollController,
                                        child: Column(
                                          crossAxisAlignment:
                                              CrossAxisAlignment.start,
                                          children: [
                                            for (final record
                                                in activeTerminal?.records ??
                                                    <TerminalRecord>[]) ...[
                                              _TerminalPromptLine(
                                                prompt: record.prompt,
                                                command: record.command,
                                              ),
                                              if (record.output
                                                  .trim()
                                                  .isNotEmpty) ...[
                                                const SizedBox(height: 6),
                                                SelectableText(
                                                  record.output,
                                                  style: const TextStyle(
                                                    color: Color(0xFFD6DEEB),
                                                    fontFamily: 'Consolas',
                                                    fontSize: 13,
                                                    height: 1.5,
                                                  ),
                                                ),
                                              ],
                                              const SizedBox(height: 12),
                                            ],
                                            _LiveTerminalInput(
                                              prompt:
                                                  '${activeTerminal?.shellLabel ?? 'PS'} ${activeTerminal?.lastCwd ?? (_workspacePath ?? '')}>',
                                              controller: activeTerminal
                                                  ?.commandController,
                                              focusNode:
                                                  activeTerminal?.focusNode,
                                              enabled:
                                                  activeTerminal?.isRunning !=
                                                      true,
                                              suggestions:
                                                  activeTerminal?.suggestions ??
                                                      const [],
                                              highlightedSuggestionIndex:
                                                  activeTerminal
                                                          ?.highlightedSuggestionIndex ??
                                                      0,
                                              onChanged: (value) {
                                                if (activeTerminal == null) {
                                                  return;
                                                }
                                                _updateTerminalSuggestions(
                                                    activeTerminal, value);
                                              },
                                              onTabComplete: () {
                                                if (activeTerminal == null) {
                                                  return;
                                                }
                                                _handleTerminalTab(
                                                    activeTerminal);
                                              },
                                              onSuggestionSelected:
                                                  (suggestion) {
                                                if (activeTerminal == null) {
                                                  return;
                                                }
                                                _applySuggestion(
                                                    activeTerminal, suggestion);
                                              },
                                              onHighlightNext: () {
                                                if (activeTerminal == null) {
                                                  return;
                                                }
                                                _moveTerminalHistory(
                                                    activeTerminal, 1);
                                              },
                                              onHighlightPrevious: () {
                                                if (activeTerminal == null) {
                                                  return;
                                                }
                                                _moveTerminalHistory(
                                                    activeTerminal, -1);
                                              },
                                              onDismissSuggestions: () {
                                                if (activeTerminal == null) {
                                                  return;
                                                }
                                                setState(() =>
                                                    _clearTerminalSuggestions(
                                                        activeTerminal));
                                              },
                                              onShowHistory: () {
                                                if (activeTerminal == null) {
                                                  return;
                                                }
                                                _showTerminalHistoryDialog(
                                                    activeTerminal);
                                              },
                                              onSubmitted: (_) =>
                                                  _runTerminalCommand(),
                                            ),
                                          ],
                                        ),
                                      ),
                                    ),
                                  ),
                                ),
                              ],
                            ),
                          ),
                        ],
                      ),
                    ),
                  ),
                ],
              ),
            if (!_showTerminal)
              InkWell(
                onTap: _toggleTerminalVisibility,
                child: Container(
                  height: 36,
                  padding: const EdgeInsets.symmetric(horizontal: 14),
                  decoration: const BoxDecoration(
                    color: Color(0xFF111827),
                    border: Border(top: BorderSide(color: Color(0xFF1E293B))),
                  ),
                  child: const Row(
                    children: [
                      Icon(Icons.terminal_rounded,
                          size: 16, color: Color(0xFFCBD5E1)),
                      SizedBox(width: 8),
                      Text(
                        'Terminal hidden - Ctrl+J',
                        style:
                            TextStyle(color: Color(0xFFCBD5E1), fontSize: 12),
                      ),
                      Spacer(),
                      Icon(Icons.keyboard_arrow_up_rounded,
                          size: 18, color: Color(0xFF94A3B8)),
                    ],
                  ),
                ),
              ),
          ],
        ),
      ),
    );
  }

  @override
  bool get wantKeepAlive => true;

  Widget _buildSidePanel(BuildContext context) {
    final searchTextColor =
        _isDark ? const Color(0xFFE5EEF9) : const Color(0xFF1E293B);

    if (_activePanel == 'extensions') {
      return ListView(
        padding: const EdgeInsets.all(12),
        children: [
          Text('Extensions', style: Theme.of(context).textTheme.titleMedium),
          const SizedBox(height: 6),
          const Text(
            'Enable small IDE features like browser preview and language helpers.',
            style: TextStyle(color: Color(0xFF94A3B8), fontSize: 12),
          ),
          const SizedBox(height: 10),
          ..._extensionSpecs.map((extension) {
            final installed = _installedExtensions.contains(extension.id);
            return Card(
              child: ListTile(
                title: Text(extension.title),
                subtitle: Text(extension.description),
                trailing: Switch(
                  value: installed,
                  onChanged: (_) => _toggleExtension(extension.id),
                ),
              ),
            );
          }),
        ],
      );
    }

    if (_activePanel == 'run') {
      return ListView(
        padding: const EdgeInsets.all(12),
        children: [
          Text('Run & Build', style: Theme.of(context).textTheme.titleMedium),
          const SizedBox(height: 10),
          for (final action in _runBuildActions)
            _ActionTile(
              title: action.title,
              subtitle: action.subtitle,
              onTap: _workspacePath == null
                  ? null
                  : () => _runCommand(
                      command: action.command,
                      workingDirectory: _workspacePath!),
            ),
        ],
      );
    }

    if (_activePanel == 'search') {
      return ListView(
        padding: const EdgeInsets.all(12),
        children: [
          Text('Search In Files',
              style: Theme.of(context).textTheme.titleMedium),
          const SizedBox(height: 10),
          TextField(
            controller: _contentSearchController,
            style: TextStyle(color: searchTextColor),
            decoration: const InputDecoration(
              hintText: 'Search project content',
              prefixIcon: Icon(Icons.manage_search_outlined),
            ),
            onSubmitted: (_) => _runContentSearch(),
          ),
          const SizedBox(height: 10),
          FilledButton.icon(
            onPressed: _workspacePath == null || _searchingFileContents
                ? null
                : _runContentSearch,
            icon: _searchingFileContents
                ? const SizedBox(
                    width: 16,
                    height: 16,
                    child: CircularProgressIndicator(strokeWidth: 2),
                  )
                : const Icon(Icons.search_rounded),
            label: const Text('Search'),
          ),
          const SizedBox(height: 12),
          if (_workspacePath == null)
            const Text('Open a workspace folder first.')
          else if (_contentSearchResults.isEmpty)
            const Text('No content search results yet.')
          else
            for (final result in _contentSearchResults)
              ListTile(
                dense: true,
                contentPadding: EdgeInsets.zero,
                leading: const Icon(Icons.find_in_page_outlined,
                    color: Color(0xFF38BDF8), size: 18),
                title: Text(
                  '${result.fileName}:${result.lineNumber}',
                  overflow: TextOverflow.ellipsis,
                ),
                subtitle: Text(
                  result.preview,
                  overflow: TextOverflow.ellipsis,
                ),
                textColor: searchTextColor,
                selected: _isSelectedExplorerPath(result.filePath),
                onTap: () {
                  _setExplorerSelection(result.filePath);
                  _openFile(result.filePath);
                },
              ),
        ],
      );
    }

    return ListView(
      padding: const EdgeInsets.all(12),
      children: [
        Text('Explorer', style: Theme.of(context).textTheme.titleMedium),
        const SizedBox(height: 10),
        if (_projectSearchController.text.trim().isNotEmpty)
          ..._searchMatches.map(
            (item) => ListTile(
              dense: true,
              contentPadding: const EdgeInsets.only(left: 4),
              leading: const Icon(Icons.search_rounded,
                  size: 18, color: Color(0xFF38BDF8)),
              title: Text(item.name, overflow: TextOverflow.ellipsis),
              subtitle: Text(
                item.path.replaceFirst(
                    '${_workspacePath ?? ''}${Platform.pathSeparator}', ''),
                overflow: TextOverflow.ellipsis,
              ),
              textColor: searchTextColor,
              selected: _isSelectedExplorerPath(item.path),
              onTap: () {
                _setExplorerSelection(item.path);
                _openFile(item.path);
              },
              onLongPress: () => _setExplorerSelection(item.path),
            ),
          )
        else if (_workspacePath == null)
          const Text('Open a local folder to start.')
        else if (_nodes.isEmpty)
          const Text('This folder is empty.')
        else
          ..._nodes.map(_buildNodeTile),
      ],
    );
  }

  Widget _buildNodeTile(IdeNode node) {
    final textColor =
        _isDark ? const Color(0xFFE5EEF9) : const Color(0xFF1E293B);
    final mutedColor =
        _isDark ? const Color(0xFF94A3B8) : const Color(0xFF64748B);
    final folderColor =
        _isDark ? const Color(0xFF60A5FA) : const Color(0xFF3B82F6);

    if (!node.isDirectory) {
      return GestureDetector(
        behavior: HitTestBehavior.opaque,
        onSecondaryTapDown: (details) =>
            unawaited(_showExplorerNodeMenu(node, details.globalPosition)),
        child: ListTile(
          dense: true,
          contentPadding: const EdgeInsets.only(left: 4),
          leading: Icon(Icons.insert_drive_file_outlined,
              size: 18, color: mutedColor),
          title: Text(node.name, overflow: TextOverflow.ellipsis),
          textColor: textColor,
          selected: _isSelectedExplorerPath(node.path),
          selectedTileColor:
              _isDark ? const Color(0xFF172033) : const Color(0xFFEAF2FF),
          onTap: () {
            _setExplorerSelection(node.path);
            _openFile(node.path);
          },
        ),
      );
    }

    return GestureDetector(
      behavior: HitTestBehavior.opaque,
      onSecondaryTapDown: (details) =>
          unawaited(_showExplorerNodeMenu(node, details.globalPosition)),
      child: ExpansionTile(
        tilePadding: const EdgeInsets.only(left: 4, right: 4),
        leading: Icon(Icons.folder_open_outlined, size: 18, color: folderColor),
        title: Text(node.name, overflow: TextOverflow.ellipsis),
        textColor: textColor,
        collapsedTextColor: textColor,
        iconColor: mutedColor,
        collapsedIconColor: mutedColor,
        backgroundColor: _isSelectedExplorerPath(node.path)
            ? (_isDark ? const Color(0xFF172033) : const Color(0xFFEAF2FF))
            : Colors.transparent,
        collapsedBackgroundColor: _isSelectedExplorerPath(node.path)
            ? (_isDark ? const Color(0xFF172033) : const Color(0xFFEAF2FF))
            : Colors.transparent,
        onExpansionChanged: (_) => _setExplorerSelection(node.path),
        children: node.children.isEmpty
            ? [
                ListTile(
                  dense: true,
                  title: Text('Empty', style: TextStyle(color: mutedColor)),
                ),
              ]
            : node.children.map(_buildNodeTile).toList(),
      ),
    );
  }
}

class IdeNode {
  IdeNode.file(this.path, this.name)
      : isDirectory = false,
        children = const [];

  IdeNode.directory(this.path, this.name, this.children) : isDirectory = true;

  final String path;
  final String name;
  final bool isDirectory;
  final List<IdeNode> children;
}

class OpenEditorFile {
  OpenEditorFile({
    required this.path,
    required this.name,
    required this.controller,
    this.isDirty = false,
  });

  String path;
  String name;
  final CodeController controller;
  bool isDirty;
}

class ProjectSearchResult {
  const ProjectSearchResult({
    required this.filePath,
    required this.fileName,
    required this.lineNumber,
    required this.preview,
  });

  final String filePath;
  final String fileName;
  final int lineNumber;
  final String preview;
}

class TerminalSession {
  TerminalSession({
    required this.id,
    required this.title,
    required this.shellLabel,
    required this.lastCwd,
  });

  final int id;
  final String title;
  final String shellLabel;
  final List<TerminalRecord> records = [];
  final TextEditingController commandController = TextEditingController();
  final ScrollController scrollController = ScrollController();
  final FocusNode focusNode = FocusNode();
  String lastCwd;
  bool hasUserNavigated = false;
  List<TerminalSuggestion> suggestions = const [];
  int highlightedSuggestionIndex = 0;
  String lastCompletionText = '';
  final List<String> commandHistory = [];
  int? historyIndex;
  String historyDraft = '';
  Process? activeProcess;
  bool isRunning = false;
}

class TerminalRecord {
  TerminalRecord({
    required this.prompt,
    required this.command,
    required this.output,
  });

  final String prompt;
  final String command;
  final String output;
}

class TerminalSuggestion {
  const TerminalSuggestion({
    required this.label,
    required this.detail,
    required this.insertText,
    required this.replaceStart,
    required this.replaceEnd,
    required this.currentToken,
  });

  final String label;
  final String detail;
  final String insertText;
  final int replaceStart;
  final int replaceEnd;
  final String currentToken;

  TerminalSuggestion copyWith({
    String? label,
    String? detail,
    String? insertText,
    int? replaceStart,
    int? replaceEnd,
    String? currentToken,
  }) {
    return TerminalSuggestion(
      label: label ?? this.label,
      detail: detail ?? this.detail,
      insertText: insertText ?? this.insertText,
      replaceStart: replaceStart ?? this.replaceStart,
      replaceEnd: replaceEnd ?? this.replaceEnd,
      currentToken: currentToken ?? this.currentToken,
    );
  }
}

class _TerminalInputContext {
  const _TerminalInputContext({
    required this.command,
    required this.beforeToken,
    required this.currentToken,
    required this.tokenStart,
    required this.tokenEnd,
    required this.looksLikePath,
  });

  final String command;
  final String beforeToken;
  final String currentToken;
  final int tokenStart;
  final int tokenEnd;
  final bool looksLikePath;
}

class _SaveActiveFileIntent extends Intent {
  const _SaveActiveFileIntent();
}

class _ToggleTerminalIntent extends Intent {
  const _ToggleTerminalIntent();
}

class _ToggleSidePanelIntent extends Intent {
  const _ToggleSidePanelIntent();
}

class _ShowExplorerIntent extends Intent {
  const _ShowExplorerIntent();
}

class _ShowExtensionsIntent extends Intent {
  const _ShowExtensionsIntent();
}

class _ShowRunPanelIntent extends Intent {
  const _ShowRunPanelIntent();
}

class _FocusProjectSearchIntent extends Intent {
  const _FocusProjectSearchIntent();
}

class _OpenFolderIntent extends Intent {
  const _OpenFolderIntent();
}

class _NewProjectIntent extends Intent {
  const _NewProjectIntent();
}

class _NewFileIntent extends Intent {
  const _NewFileIntent();
}

class _CloseActiveFileIntent extends Intent {
  const _CloseActiveFileIntent();
}

class _CloseAllFilesIntent extends Intent {
  const _CloseAllFilesIntent();
}

class _TerminalTabIntent extends Intent {
  const _TerminalTabIntent();
}

class _TerminalHistoryUpIntent extends Intent {
  const _TerminalHistoryUpIntent();
}

class _TerminalHistoryDownIntent extends Intent {
  const _TerminalHistoryDownIntent();
}

class _TerminalDismissSuggestionsIntent extends Intent {
  const _TerminalDismissSuggestionsIntent();
}

class _TerminalShowHistoryIntent extends Intent {
  const _TerminalShowHistoryIntent();
}

class IdeExtensionSpec {
  const IdeExtensionSpec({
    required this.id,
    required this.title,
    required this.description,
  });

  final String id;
  final String title;
  final String description;
}

class RunBuildAction {
  const RunBuildAction({
    required this.title,
    required this.subtitle,
    required this.command,
  });

  final String title;
  final String subtitle;
  final String command;
}

class _ActionTile extends StatelessWidget {
  const _ActionTile({
    required this.title,
    required this.subtitle,
    this.onTap,
  });

  final String title;
  final String subtitle;
  final VoidCallback? onTap;

  @override
  Widget build(BuildContext context) {
    final isDark = Theme.of(context).brightness == Brightness.dark;
    return Card(
      color: isDark ? const Color(0xFF111827) : Colors.white,
      child: ListTile(
        title: Text(title),
        subtitle: Text(subtitle),
        textColor: isDark ? const Color(0xFFE5EEF9) : const Color(0xFF1E293B),
        iconColor: isDark ? const Color(0xFF94A3B8) : const Color(0xFF64748B),
        trailing: Icon(Icons.chevron_right_rounded,
            color: isDark ? const Color(0xFF94A3B8) : const Color(0xFF64748B)),
        onTap: onTap,
      ),
    );
  }
}

class _TerminalPromptLine extends StatelessWidget {
  const _TerminalPromptLine({
    required this.prompt,
    required this.command,
  });

  final String prompt;
  final String command;

  @override
  Widget build(BuildContext context) {
    return RichText(
      text: TextSpan(
        children: [
          const WidgetSpan(
            alignment: PlaceholderAlignment.middle,
            child: Padding(
              padding: EdgeInsets.only(right: 8),
              child: Icon(Icons.circle, size: 10, color: Color(0xFF38BDF8)),
            ),
          ),
          TextSpan(
            text: prompt,
            style: const TextStyle(
              color: Color(0xFFD6DEEB),
              fontFamily: 'Consolas',
              fontSize: 13,
            ),
          ),
          if (command.isNotEmpty)
            TextSpan(
              text: ' $command',
              style: const TextStyle(
                color: Color(0xFFFFA657),
                fontFamily: 'Consolas',
                fontSize: 13,
                fontWeight: FontWeight.w600,
              ),
            ),
        ],
      ),
    );
  }
}

class _LiveTerminalInput extends StatelessWidget {
  const _LiveTerminalInput({
    required this.prompt,
    required this.controller,
    required this.focusNode,
    required this.enabled,
    required this.suggestions,
    required this.highlightedSuggestionIndex,
    required this.onChanged,
    required this.onTabComplete,
    required this.onSuggestionSelected,
    required this.onHighlightNext,
    required this.onHighlightPrevious,
    required this.onDismissSuggestions,
    required this.onShowHistory,
    required this.onSubmitted,
  });

  final String prompt;
  final TextEditingController? controller;
  final FocusNode? focusNode;
  final bool enabled;
  final List<TerminalSuggestion> suggestions;
  final int highlightedSuggestionIndex;
  final ValueChanged<String> onChanged;
  final VoidCallback onTabComplete;
  final ValueChanged<TerminalSuggestion> onSuggestionSelected;
  final VoidCallback onHighlightNext;
  final VoidCallback onHighlightPrevious;
  final VoidCallback onDismissSuggestions;
  final VoidCallback onShowHistory;
  final ValueChanged<String> onSubmitted;

  @override
  Widget build(BuildContext context) {
    return Shortcuts(
      shortcuts: const <ShortcutActivator, Intent>{
        SingleActivator(LogicalKeyboardKey.tab): _TerminalTabIntent(),
        SingleActivator(LogicalKeyboardKey.arrowDown):
            _TerminalHistoryDownIntent(),
        SingleActivator(LogicalKeyboardKey.arrowUp): _TerminalHistoryUpIntent(),
        SingleActivator(LogicalKeyboardKey.escape):
            _TerminalDismissSuggestionsIntent(),
        SingleActivator(LogicalKeyboardKey.f7): _TerminalShowHistoryIntent(),
      },
      child: Actions(
        actions: <Type, Action<Intent>>{
          _TerminalTabIntent: CallbackAction<_TerminalTabIntent>(
            onInvoke: (_) {
              onTabComplete();
              return null;
            },
          ),
          _TerminalHistoryDownIntent:
              CallbackAction<_TerminalHistoryDownIntent>(
            onInvoke: (_) {
              onHighlightNext();
              return null;
            },
          ),
          _TerminalHistoryUpIntent: CallbackAction<_TerminalHistoryUpIntent>(
            onInvoke: (_) {
              onHighlightPrevious();
              return null;
            },
          ),
          _TerminalDismissSuggestionsIntent:
              CallbackAction<_TerminalDismissSuggestionsIntent>(
            onInvoke: (_) {
              if (suggestions.isNotEmpty) {
                onDismissSuggestions();
              }
              return null;
            },
          ),
          _TerminalShowHistoryIntent:
              CallbackAction<_TerminalShowHistoryIntent>(
            onInvoke: (_) {
              onShowHistory();
              return null;
            },
          ),
        },
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            if ((focusNode?.hasFocus ?? false) && suggestions.isNotEmpty) ...[
              Container(
                constraints: const BoxConstraints(maxWidth: 520),
                decoration: BoxDecoration(
                  color: const Color(0xFF1F2937),
                  border: Border.all(color: const Color(0xFF334155)),
                  borderRadius: BorderRadius.circular(8),
                ),
                child: Column(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    for (var index = 0; index < suggestions.length; index++)
                      InkWell(
                        onTap: () => onSuggestionSelected(suggestions[index]),
                        child: Container(
                          width: double.infinity,
                          padding: const EdgeInsets.symmetric(
                              horizontal: 10, vertical: 8),
                          color: index == highlightedSuggestionIndex
                              ? const Color(0xFF0F3A5D)
                              : Colors.transparent,
                          child: Row(
                            children: [
                              Icon(
                                suggestions[index].detail == 'folder'
                                    ? Icons.folder_outlined
                                    : suggestions[index].detail == 'command'
                                        ? Icons.terminal_rounded
                                        : Icons.insert_drive_file_outlined,
                                size: 15,
                                color: const Color(0xFF93C5FD),
                              ),
                              const SizedBox(width: 8),
                              Expanded(
                                child: Text(
                                  suggestions[index].label,
                                  overflow: TextOverflow.ellipsis,
                                  style: const TextStyle(
                                    color: Color(0xFFE5EEF9),
                                    fontFamily: 'Consolas',
                                    fontSize: 12.5,
                                  ),
                                ),
                              ),
                              const SizedBox(width: 12),
                              Text(
                                suggestions[index].detail,
                                style: const TextStyle(
                                  color: Color(0xFF94A3B8),
                                  fontSize: 11.5,
                                ),
                              ),
                            ],
                          ),
                        ),
                      ),
                  ],
                ),
              ),
              const SizedBox(height: 8),
            ],
            Row(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  prompt,
                  style: const TextStyle(
                    color: Color(0xFFD6DEEB),
                    fontFamily: 'Consolas',
                    fontSize: 13,
                  ),
                ),
                const SizedBox(width: 8),
                Expanded(
                  child: Theme(
                    data: Theme.of(context).copyWith(
                      splashColor: Colors.transparent,
                      highlightColor: Colors.transparent,
                      textSelectionTheme: const TextSelectionThemeData(
                        cursorColor: Color(0xFFE5EEF9),
                        selectionColor: Color(0x334A90E2),
                        selectionHandleColor: Color(0xFFE5EEF9),
                      ),
                    ),
                    child: TextField(
                      controller: controller,
                      focusNode: focusNode,
                      enabled: enabled,
                      autofocus: true,
                      style: const TextStyle(
                        color: Color(0xFFFFA657),
                        fontFamily: 'Consolas',
                        fontSize: 13,
                        fontWeight: FontWeight.w600,
                      ),
                      cursorColor: const Color(0xFFE5EEF9),
                      decoration: const InputDecoration(
                        isCollapsed: true,
                        contentPadding: EdgeInsets.zero,
                        border: InputBorder.none,
                        enabledBorder: InputBorder.none,
                        disabledBorder: InputBorder.none,
                        focusedBorder: InputBorder.none,
                        errorBorder: InputBorder.none,
                        focusedErrorBorder: InputBorder.none,
                        filled: false,
                        fillColor: Colors.transparent,
                      ),
                      onChanged: onChanged,
                      onSubmitted: onSubmitted,
                    ),
                  ),
                ),
              ],
            ),
          ],
        ),
      ),
    );
  }
}

class _VerticalResizeHandle extends StatelessWidget {
  const _VerticalResizeHandle({required this.onDrag});

  final ValueChanged<double> onDrag;

  @override
  Widget build(BuildContext context) {
    final isDark = Theme.of(context).brightness == Brightness.dark;
    return MouseRegion(
      cursor: SystemMouseCursors.resizeColumn,
      child: GestureDetector(
        behavior: HitTestBehavior.opaque,
        onHorizontalDragUpdate: (details) => onDrag(details.delta.dx),
        child: Container(
          width: 8,
          color: isDark ? const Color(0xFF111827) : const Color(0xFFF1F5F9),
          child: Center(
            child: SizedBox(
              width: 2,
              height: 48,
              child: DecoratedBox(
                decoration: BoxDecoration(
                  color: isDark
                      ? const Color(0xFF334155)
                      : const Color(0xFFD1DBEA),
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }
}

class _HorizontalResizeHandle extends StatelessWidget {
  const _HorizontalResizeHandle({required this.onDrag});

  final ValueChanged<double> onDrag;

  @override
  Widget build(BuildContext context) {
    final isDark = Theme.of(context).brightness == Brightness.dark;
    return MouseRegion(
      cursor: SystemMouseCursors.resizeRow,
      child: GestureDetector(
        behavior: HitTestBehavior.opaque,
        onVerticalDragUpdate: (details) => onDrag(details.delta.dy),
        child: Container(
          height: 8,
          color: isDark ? const Color(0xFF111827) : const Color(0xFFF1F5F9),
          child: Center(
            child: SizedBox(
              width: 64,
              height: 2,
              child: DecoratedBox(
                decoration: BoxDecoration(
                  color: isDark
                      ? const Color(0xFF334155)
                      : const Color(0xFFD1DBEA),
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }
}

class _ActivityIcon extends StatelessWidget {
  const _ActivityIcon({
    required this.icon,
    required this.selected,
    required this.tooltip,
    required this.onTap,
  });

  final IconData icon;
  final bool selected;
  final String tooltip;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final isDark = Theme.of(context).brightness == Brightness.dark;
    return Tooltip(
      message: tooltip,
      child: InkWell(
        onTap: onTap,
        child: Container(
          width: 58,
          height: 54,
          decoration: BoxDecoration(
            border: Border(
              left: BorderSide(
                color: selected
                    ? (isDark
                        ? const Color(0xFF60A5FA)
                        : const Color(0xFF3B82F6))
                    : Colors.transparent,
                width: 3,
              ),
            ),
          ),
          child: Icon(
            icon,
            color: selected
                ? (isDark ? Colors.white : const Color(0xFF1E293B))
                : (isDark ? const Color(0xFF94A3B8) : const Color(0xFF64748B)),
          ),
        ),
      ),
    );
  }
}

const List<IdeExtensionSpec> _extensionSpecs = [
  IdeExtensionSpec(
    id: 'live-server',
    title: 'Live Server Preview',
    description: 'Preview HTML files in the browser with reload on save.',
  ),
  IdeExtensionSpec(
    id: 'git-tools',
    title: 'Git Tools',
    description: 'Adds git-oriented quick commands and workspace helpers.',
  ),
  IdeExtensionSpec(
    id: 'javascript-pack',
    title: 'JavaScript Pack',
    description: 'Snippets for JavaScript, React, and web development.',
  ),
  IdeExtensionSpec(
    id: 'python-pack',
    title: 'Python Pack',
    description: 'Starter snippets and commands for Python projects.',
  ),
];

const List<RunBuildAction> _runBuildActions = [
  RunBuildAction(
      title: 'Node: npm install',
      subtitle: 'Install package dependencies',
      command: 'npm install'),
  RunBuildAction(
      title: 'Node: npm run dev',
      subtitle: 'Run development server',
      command: 'npm run dev'),
  RunBuildAction(
      title: 'Node: npm run build',
      subtitle: 'Build production output',
      command: 'npm run build'),
  RunBuildAction(
      title: 'Node: npm test',
      subtitle: 'Run project tests',
      command: 'npm test'),
  RunBuildAction(
      title: 'React: vite dev',
      subtitle: 'Start Vite React dev server',
      command: 'npm run dev'),
  RunBuildAction(
      title: 'Next.js', subtitle: 'Run Next.js app', command: 'npm run dev'),
  RunBuildAction(title: 'Vue', subtitle: 'Run Vue app', command: 'npm run dev'),
  RunBuildAction(
      title: 'Angular', subtitle: 'Run Angular app', command: 'ng serve'),
  RunBuildAction(
      title: 'Python',
      subtitle: 'Run Python entry file',
      command: 'python main.py'),
  RunBuildAction(
      title: 'Django',
      subtitle: 'Run Django dev server',
      command: 'python manage.py runserver'),
  RunBuildAction(
      title: 'Flask', subtitle: 'Run Flask app', command: 'flask run'),
  RunBuildAction(
      title: 'PHP',
      subtitle: 'Run local PHP server',
      command: 'php -S localhost:8000'),
  RunBuildAction(
      title: 'Laravel',
      subtitle: 'Run Laravel artisan server',
      command: 'php artisan serve'),
  RunBuildAction(
      title: 'Java',
      subtitle: 'Run Maven Spring Boot app',
      command: 'mvn spring-boot:run'),
  RunBuildAction(
      title: 'Gradle',
      subtitle: 'Run Gradle bootRun',
      command: '.\\gradlew bootRun'),
  RunBuildAction(
      title: 'Go', subtitle: 'Run Go entry point', command: 'go run .'),
  RunBuildAction(
      title: 'Rust', subtitle: 'Run cargo project', command: 'cargo run'),
  RunBuildAction(
      title: 'C#', subtitle: 'Run dotnet project', command: 'dotnet run'),
  RunBuildAction(
      title: 'Flutter',
      subtitle: 'Analyze Flutter project',
      command: 'flutter analyze'),
  RunBuildAction(
      title: 'Git',
      subtitle: 'Check workspace git status',
      command: 'git status'),
];

final Map<String, TextStyle> _darkEditorTheme = {
  'root': const TextStyle(
    color: Color(0xFFE5EEF9),
    backgroundColor: Color(0xFF0B1220),
  ),
  'keyword':
      const TextStyle(color: Color(0xFF93C5FD), fontWeight: FontWeight.w700),
  'selector-tag': const TextStyle(color: Color(0xFF60A5FA)),
  'literal': const TextStyle(color: Color(0xFFFFCB6B)),
  'built_in': const TextStyle(color: Color(0xFF22D3EE)),
  'type': const TextStyle(color: Color(0xFFFBBF24)),
  'string': const TextStyle(color: Color(0xFFA7F3D0)),
  'number': const TextStyle(color: Color(0xFFFCA5A5)),
  'comment':
      const TextStyle(color: Color(0xFF64748B), fontStyle: FontStyle.italic),
  'title': const TextStyle(color: Color(0xFF67E8F9)),
  'section': const TextStyle(color: Color(0xFF67E8F9)),
  'attr': const TextStyle(color: Color(0xFFFFCB6B)),
  'attribute': const TextStyle(color: Color(0xFFFFCB6B)),
  'meta': const TextStyle(color: Color(0xFF38BDF8)),
  'meta-keyword': const TextStyle(color: Color(0xFF38BDF8)),
  'meta-string': const TextStyle(color: Color(0xFFA7F3D0)),
  'doctag': const TextStyle(color: Color(0xFFF472B6)),
  'subst': const TextStyle(color: Color(0xFFE5EEF9)),
  'tag': const TextStyle(color: Color(0xFFF87171)),
  'name': const TextStyle(color: Color(0xFFF87171)),
  'variable': const TextStyle(color: Color(0xFFF472B6)),
  'symbol': const TextStyle(color: Color(0xFFC4B5FD)),
  'params': const TextStyle(color: Color(0xFFE5EEF9)),
};

final Map<String, TextStyle> _lightEditorTheme = {
  'root': const TextStyle(
    color: Color(0xFF1E293B),
    backgroundColor: Color(0xFFFFFFFF),
  ),
  'keyword':
      const TextStyle(color: Color(0xFF2563EB), fontWeight: FontWeight.w700),
  'selector-tag': const TextStyle(color: Color(0xFF1D4ED8)),
  'literal': const TextStyle(color: Color(0xFFB45309)),
  'built_in': const TextStyle(color: Color(0xFF0891B2)),
  'type': const TextStyle(color: Color(0xFFCA8A04)),
  'string': const TextStyle(color: Color(0xFF047857)),
  'number': const TextStyle(color: Color(0xFFDC2626)),
  'comment':
      const TextStyle(color: Color(0xFF64748B), fontStyle: FontStyle.italic),
  'title': const TextStyle(color: Color(0xFF0F766E)),
  'section': const TextStyle(color: Color(0xFF0F766E)),
  'attr': const TextStyle(color: Color(0xFFB45309)),
  'attribute': const TextStyle(color: Color(0xFFB45309)),
  'meta': const TextStyle(color: Color(0xFF0284C7)),
  'meta-keyword': const TextStyle(color: Color(0xFF0284C7)),
  'meta-string': const TextStyle(color: Color(0xFF047857)),
  'doctag': const TextStyle(color: Color(0xFFBE185D)),
  'subst': const TextStyle(color: Color(0xFF1E293B)),
  'tag': const TextStyle(color: Color(0xFFDC2626)),
  'name': const TextStyle(color: Color(0xFFDC2626)),
  'variable': const TextStyle(color: Color(0xFFBE185D)),
  'symbol': const TextStyle(color: Color(0xFF7C3AED)),
  'params': const TextStyle(color: Color(0xFF1E293B)),
};

extension _FirstOrNullExtension<E> on Iterable<E> {
  E? get firstOrNull => isEmpty ? null : first;
}
