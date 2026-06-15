import 'package:android_app/main.dart';
import 'package:android_app/services/api_client.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';

void main() {
  testWidgets('opens mobile companion login for trainer or trainee only',
      (WidgetTester tester) async {
    SharedPreferences.setMockInitialValues({});

    await tester.pumpWidget(CompanionApp(apiClient: ApiClient()));
    await tester.pumpAndSettle();

    expect(find.text('Internova'), findsOneWidget);
    expect(find.text('تسجيل دخول المدرب أو المتدرب فقط'), findsOneWidget);
    expect(find.text('البريد الإلكتروني'), findsOneWidget);
    expect(find.text('كلمة المرور'), findsOneWidget);
    expect(find.text('تسجيل الدخول'), findsOneWidget);
  });
}
