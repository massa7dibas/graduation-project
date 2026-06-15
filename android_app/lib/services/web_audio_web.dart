// ignore_for_file: avoid_web_libraries_in_flutter
import 'dart:async';
import 'dart:html' as html;

class WebAudioPlayer {
  final StreamController<void> _changes = StreamController<void>.broadcast();
  html.AudioElement? _audio;
  StreamSubscription<html.Event>? _onTimeUpdate;
  StreamSubscription<html.Event>? _onPlay;
  StreamSubscription<html.Event>? _onPause;
  StreamSubscription<html.Event>? _onEnded;

  Stream<void> get changes => _changes.stream;
  bool get isPlaying => _audio != null && !_audio!.paused;
  Duration get position {
    final seconds = _audio?.currentTime ?? 0;
    return Duration(milliseconds: (seconds * 1000).round());
  }

  Duration get duration {
    final seconds = _audio?.duration;
    if (seconds == null || seconds.isNaN || seconds.isInfinite) {
      return Duration.zero;
    }
    return Duration(milliseconds: (seconds * 1000).round());
  }

  Future<void> toggle(String url) async {
    final current = _audio;
    if (current == null || current.src != url) {
      await _replaceAudio(url);
    }
    final audio = _audio;
    if (audio == null) return;

    if (audio.paused) {
      await audio.play();
    } else {
      audio.pause();
    }
    _changes.add(null);
  }

  Future<void> _replaceAudio(String url) async {
    _detachListeners();
    _audio?.pause();
    final audio = html.AudioElement(url)
      ..preload = 'metadata'
      ..autoplay = false;
    _audio = audio;
    _onTimeUpdate = audio.onTimeUpdate.listen((_) => _changes.add(null));
    _onPlay = audio.onPlay.listen((_) => _changes.add(null));
    _onPause = audio.onPause.listen((_) => _changes.add(null));
    _onEnded = audio.onEnded.listen((_) => _changes.add(null));
    _changes.add(null);
  }

  void _detachListeners() {
    _onTimeUpdate?.cancel();
    _onPlay?.cancel();
    _onPause?.cancel();
    _onEnded?.cancel();
    _onTimeUpdate = null;
    _onPlay = null;
    _onPause = null;
    _onEnded = null;
  }

  void dispose() {
    _detachListeners();
    _audio?.pause();
    _audio = null;
    _changes.close();
  }
}

class WebTonePlayer {
  html.AudioElement? _ringAudio;
  int _playAttempt = 0;

  void startIncoming() {
    _startAsset('incoming_ring.wav');
  }

  void startOutgoing() {
    _startAsset('outgoing_ring.wav');
  }

  void _startAsset(String fileName) {
    stop();
    _playAttempt++;
    final attempt = _playAttempt;
    final primary = Uri.base.resolve('assets/sounds/$fileName').toString();
    final fallback = Uri.base.resolve('assets/assets/sounds/$fileName').toString();

    final audio = html.AudioElement(primary)
      ..loop = true
      ..autoplay = false
      ..preload = 'auto'
      ..volume = 0.75;
    _ringAudio = audio;

    audio.onError.first.then((_) {
      if (_ringAudio == null || _playAttempt != attempt) return;
      audio.src = fallback;
      audio.load();
      audio.play().catchError((_) {});
    }).catchError((_) {});

    audio.play().catchError((_) {});
  }

  void stop() {
    _ringAudio?.pause();
    _ringAudio?.currentTime = 0;
    _ringAudio = null;
  }

  void dispose() {
    stop();
  }
}
