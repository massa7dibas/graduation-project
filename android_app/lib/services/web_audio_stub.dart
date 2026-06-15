import 'dart:async';

class WebAudioPlayer {
  final StreamController<void> _changes = StreamController<void>.broadcast();

  Stream<void> get changes => _changes.stream;
  bool get isPlaying => false;
  Duration get position => Duration.zero;
  Duration get duration => Duration.zero;

  Future<void> toggle(String url) async {}

  void dispose() {
    _changes.close();
  }
}

class WebTonePlayer {
  void startIncoming() {}

  void startOutgoing() {}

  void stop() {}

  void dispose() {}
}
