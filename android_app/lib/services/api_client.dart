import 'dart:convert';
import 'dart:typed_data';

import 'package:http/http.dart' as http;
import 'package:shared_preferences/shared_preferences.dart';

class ApiException implements Exception {
  ApiException(this.message, {this.statusCode});

  final String message;
  final int? statusCode;

  @override
  String toString() => message;
}

class SessionUser {
  const SessionUser({
    required this.id,
    required this.fullName,
    required this.email,
    required this.role,
    this.phoneNumber,
    this.companyId,
    this.companyName,
    this.universityId,
  });

  final int id;
  final String fullName;
  final String email;
  final String role;
  final String? phoneNumber;
  final int? companyId;
  final String? companyName;
  final int? universityId;

  bool get isTrainer => role == 'trainer';
  bool get isTrainee => role == 'trainee';

  factory SessionUser.fromJson(Map<String, dynamic> json) {
    final company = json['company'];
    return SessionUser(
      id: _asInt(json['id']),
      fullName: '${json['full_name'] ?? json['fullName'] ?? 'User'}',
      email: '${json['email'] ?? ''}',
      role: '${json['role'] ?? ''}',
      phoneNumber: _nullableString(json['phone_number']),
      companyId: _nullableInt(json['company_id']),
      companyName: _nullableString(
        json['company_name'] ?? (company is Map ? company['name'] : null),
      ),
      universityId: _nullableInt(json['university_id']),
    );
  }

  Map<String, dynamic> toJson() => {
        'id': id,
        'full_name': fullName,
        'email': email,
        'role': role,
        'phone_number': phoneNumber,
        'company_id': companyId,
        'company_name': companyName,
        'university_id': universityId,
      };
}

class AuthSession {
  const AuthSession({
    required this.token,
    required this.user,
  });

  final String token;
  final SessionUser user;

  Map<String, dynamic> toJson() => {
        'token': token,
        'user': user.toJson(),
      };

  factory AuthSession.fromJson(Map<String, dynamic> json) {
    final userJson = Map<String, dynamic>.from(json['user'] ?? {});
    final company = json['company'];
    if (company is Map && userJson['company_name'] == null) {
      userJson['company_name'] = company['name'];
    }
    return AuthSession(
      token: '${json['token'] ?? ''}',
      user: SessionUser.fromJson(userJson),
    );
  }
}

class ApiUploadFile {
  const ApiUploadFile({
    required this.field,
    required this.name,
    this.path,
    this.bytes,
  });

  final String field;
  final String name;
  final String? path;
  final Uint8List? bytes;
}

class ApiClient {
  ApiClient({
    http.Client? httpClient,
    SharedPreferences? preferences,
  })  : _httpClient = httpClient ?? http.Client(),
        _preferences = preferences;

  static const defaultBaseUrl = String.fromEnvironment(
    'API_BASE_URL',
    defaultValue: 'http://192.168.0.193:4000/api',
  );

  static String get defaultServerUrl {
    final base = defaultBaseUrl.replaceAll(RegExp(r'/api/?$'), '');
    return base.replaceAll(RegExp(r'/+$'), '');
  }

  final http.Client _httpClient;
  SharedPreferences? _preferences;
  AuthSession? _session;

  AuthSession? get session => _session;
  SessionUser? get user => _session?.user;
  bool get isAuthenticated => _session != null;

  Future<void> restoreSession() async {
    final prefs = await _prefs();
    final raw = prefs.getString('auth_session');
    if (raw == null || raw.isEmpty) return;

    try {
      _session = AuthSession.fromJson(jsonDecode(raw) as Map<String, dynamic>);
      await refreshCurrentUser();
    } catch (_) {
      await logout();
    }
  }

  Future<AuthSession> login({
    required String email,
    required String password,
  }) async {
    final payload = await post(
      '/auth/login',
      body: {
        'email': email.trim(),
        'password': password,
      },
      authenticated: false,
    );
    final session = AuthSession.fromJson(payload);
    _ensureMobileRole(session.user);
    _session = session;
    await _persistSession();
    return session;
  }

  Future<void> logout() async {
    _session = null;
    final prefs = await _prefs();
    await prefs.remove('auth_session');
    await prefs.remove('fcm_token');
  }

  Future<SessionUser> refreshCurrentUser() async {
    final current = _session;
    if (current == null) {
      throw ApiException('No authenticated session found');
    }
    final me = await get('/auth/me');
    final refreshedUser = SessionUser.fromJson(Map<String, dynamic>.from(me));
    _ensureMobileRole(refreshedUser);
    _session = AuthSession(token: current.token, user: refreshedUser);
    await _persistSession();
    return refreshedUser;
  }

  Future<Map<String, dynamic>> get(String path) async {
    final response = await _httpClient.get(_uri(path), headers: _headers());
    return _decode(response);
  }

  Future<Map<String, dynamic>> post(
    String path, {
    Map<String, dynamic>? body,
    bool authenticated = true,
  }) async {
    final response = await _httpClient.post(
      _uri(path),
      headers: _headers(authenticated: authenticated),
      body: jsonEncode(body ?? {}),
    );
    return _decode(response);
  }

  Future<Map<String, dynamic>> postMultipart(
    String path, {
    Map<String, String>? fields,
    List<ApiUploadFile> files = const [],
  }) async {
    final request = http.MultipartRequest('POST', _uri(path));
    request.headers.addAll(_headers()..remove('Content-Type'));
    request.fields.addAll(fields ?? {});

    for (final file in files) {
      if (file.path != null && file.path!.isNotEmpty) {
        request.files.add(
          await http.MultipartFile.fromPath(
            file.field,
            file.path!,
            filename: file.name,
          ),
        );
      } else if (file.bytes != null) {
        request.files.add(
          http.MultipartFile.fromBytes(
            file.field,
            file.bytes!,
            filename: file.name,
          ),
        );
      }
    }

    final streamed = await _httpClient.send(request);
    return _decode(await http.Response.fromStream(streamed));
  }

  Future<Map<String, dynamic>> patch(
    String path, {
    Map<String, dynamic>? body,
  }) async {
    final response = await _httpClient.patch(
      _uri(path),
      headers: _headers(),
      body: jsonEncode(body ?? {}),
    );
    return _decode(response);
  }

  Future<Map<String, dynamic>> delete(
    String path, {
    Map<String, dynamic>? body,
  }) async {
    final response = await _httpClient.delete(
      _uri(path),
      headers: _headers(),
      body: body == null ? null : jsonEncode(body),
    );
    return _decode(response);
  }

  Future<void> saveFcmToken(String token) async {
    final prefs = await _prefs();
    await prefs.setString('fcm_token', token);
  }

  Future<String?> getSavedFcmToken() async {
    final prefs = await _prefs();
    return prefs.getString('fcm_token');
  }

  Uri _uri(String path) {
    final cleanBase = defaultBaseUrl.replaceAll(RegExp(r'/+$'), '');
    final cleanPath = path.startsWith('/') ? path : '/$path';
    return Uri.parse('$cleanBase$cleanPath');
  }

  Map<String, String> _headers({bool authenticated = true}) {
    final headers = {
      'Accept': 'application/json',
      'Content-Type': 'application/json',
    };
    final token = _session?.token;
    if (authenticated && token != null && token.isNotEmpty) {
      headers['Authorization'] = 'Bearer $token';
    }
    return headers;
  }

  Map<String, dynamic> _decode(http.Response response) {
    final raw = response.body.trim();
    final decoded = raw.isEmpty ? <String, dynamic>{} : jsonDecode(raw);
    final payload = decoded is Map<String, dynamic>
        ? decoded
        : <String, dynamic>{'data': decoded};

    if (response.statusCode < 200 || response.statusCode >= 300) {
      throw ApiException(
        '${payload['message'] ?? 'Request failed'}',
        statusCode: response.statusCode,
      );
    }
    return payload;
  }

  void _ensureMobileRole(SessionUser user) {
    if (!user.isTrainer && !user.isTrainee) {
      throw ApiException(
        'تطبيق الجوال متاح فقط للمدرب أو المتدرب.',
        statusCode: 403,
      );
    }
  }

  Future<void> _persistSession() async {
    final session = _session;
    if (session == null) return;
    final prefs = await _prefs();
    await prefs.setString('auth_session', jsonEncode(session.toJson()));
  }

  Future<SharedPreferences> _prefs() async {
    _preferences ??= await SharedPreferences.getInstance();
    return _preferences!;
  }
}

int _asInt(dynamic value) => int.tryParse('$value') ?? 0;

int? _nullableInt(dynamic value) {
  if (value == null) return null;
  return int.tryParse('$value');
}

String? _nullableString(dynamic value) {
  if (value == null) return null;
  final text = '$value'.trim();
  return text.isEmpty || text == 'null' ? null : text;
}
