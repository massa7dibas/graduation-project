import 'package:firebase_core/firebase_core.dart';
import 'package:firebase_messaging/firebase_messaging.dart';
import 'package:flutter_local_notifications/flutter_local_notifications.dart';

import 'api_client.dart';

const AndroidNotificationChannel _incomingCallChannel = AndroidNotificationChannel(
  'incoming_calls',
  'Incoming Calls',
  description: 'Call alerts when app is backgrounded or closed',
  importance: Importance.max,
);

final FlutterLocalNotificationsPlugin _localNotifications =
    FlutterLocalNotificationsPlugin();

@pragma('vm:entry-point')
Future<void> firebaseMessagingBackgroundHandler(RemoteMessage message) async {
  await Firebase.initializeApp();
  await _ensureLocalNotificationsInitialized();
  await _showIncomingCallNotificationIfNeeded(message);
}

class PushNotifications {
  PushNotifications(this._apiClient);

  final ApiClient _apiClient;

  Future<void> initialize() async {
    await Firebase.initializeApp();
    FirebaseMessaging.onBackgroundMessage(firebaseMessagingBackgroundHandler);
    await _ensureLocalNotificationsInitialized();

    final messaging = FirebaseMessaging.instance;
    await messaging.requestPermission();
    final token = await messaging.getToken();
    if (token != null && token.isNotEmpty) {
      await _apiClient.saveFcmToken(token);
    }

    FirebaseMessaging.onMessage.listen(_showIncomingCallNotificationIfNeeded);
    messaging.onTokenRefresh.listen(_apiClient.saveFcmToken);
  }
}

Future<void> _ensureLocalNotificationsInitialized() async {
  const androidInit = AndroidInitializationSettings('@mipmap/ic_launcher');
  const settings = InitializationSettings(android: androidInit);
  await _localNotifications.initialize(settings);
  await _localNotifications
      .resolvePlatformSpecificImplementation<
          AndroidFlutterLocalNotificationsPlugin>()
      ?.createNotificationChannel(_incomingCallChannel);
}

Future<void> _showIncomingCallNotificationIfNeeded(RemoteMessage message) async {
  final data = message.data;
  final event = '${data['event'] ?? data['type'] ?? ''}'.toLowerCase();
  final hasCallId = '${data['callId'] ?? ''}'.trim().isNotEmpty;
  final isIncomingCallEvent = event.contains('call:incoming') ||
      event.contains('incoming_call') ||
      event.contains('call_incoming');

  if (!hasCallId && !isIncomingCallEvent) return;

  const androidDetails = AndroidNotificationDetails(
    'incoming_calls',
    'Incoming Calls',
    channelDescription: 'Call alerts when app is backgrounded or closed',
    importance: Importance.max,
    priority: Priority.high,
    category: AndroidNotificationCategory.call,
    fullScreenIntent: true,
    playSound: true,
    ticker: 'Incoming call',
  );
  const details = NotificationDetails(android: androidDetails);

  final caller = '${data['fromName'] ?? data['callerName'] ?? 'Incoming call'}'.trim();
  await _localNotifications.show(
    DateTime.now().millisecondsSinceEpoch.remainder(100000),
    caller.isEmpty ? 'Incoming call' : caller,
    'Tap to open call screen',
    details,
    payload: '${data['conversationId'] ?? ''}',
  );
}
