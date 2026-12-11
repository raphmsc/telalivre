/*
 * Player com dois motores e a mesma interface:
 *   - AVPlay (Samsung Tizen): decodificação nativa de HLS, MPEG-TS, MKV, AC3 etc.
 *   - HTML5 <video> (LG webOS e navegador): webOS toca HLS nativamente.
 * Interface: open(url, startMs) · play() · pause() · toggle() · stop() · seek(ms) · seekBy(ms)
 *            time() · duration() · isPaused() · audioTracks() · setAudio(i)
 *            textTracks() · setText(i|-1) · on(evento, fn)
 * Eventos: 'state' (loading|playing|paused|ended|error), 'error' (msg)
 */
TL.Player = function () {
  this.engine = TL.platform.hasAVPlay() ? new TL.AVPlayEngine() : new TL.Html5Engine();
  this.handlers = {};
  var self = this;
  this.engine.emit = function (ev, arg) { (self.handlers[ev] || []).forEach(function (fn) { fn(arg); }); };
};
TL.Player.prototype = {
  on: function (ev, fn) { (this.handlers[ev] = this.handlers[ev] || []).push(fn); },
  off: function () { this.handlers = {}; }
};
['open', 'play', 'pause', 'toggle', 'stop', 'seek', 'seekBy', 'time', 'duration', 'isPaused',
  'audioTracks', 'setAudio', 'textTracks', 'setText'].forEach(function (m) {
  TL.Player.prototype[m] = function () { return this.engine[m].apply(this.engine, arguments); };
});

/* ---------------- AVPlay (Samsung) ---------------- */
TL.AVPlayEngine = function () {
  this.obj = document.getElementById('av-player');
  this.paused = false;
  this.state = 'idle';
  this.curTime = 0;
};
TL.AVPlayEngine.prototype = {
  open: function (url, startMs) {
    var self = this, av = webapis.avplay;
    this.stop();
    this.obj.style.display = 'block';
    document.body.classList.add('playing');
    this.emit('state', 'loading');
    try {
      av.open(url);
      av.setDisplayRect(0, 0, 1920, 1080);
      av.setDisplayMethod('PLAYER_DISPLAY_MODE_LETTER_BOX');
      try { av.setStreamingProperty('ADAPTIVE_INFO', 'STARTBITRATE=HIGHEST'); } catch (e) { /* opcional */ }
      av.setListener({
        onbufferingstart: function () { self.emit('state', 'loading'); },
        onbufferingcomplete: function () { self.emit('state', self.paused ? 'paused' : 'playing'); },
        oncurrentplaytime: function (ms) { self.curTime = ms; },
        onstreamcompleted: function () { self.emit('state', 'ended'); },
        onerror: function (e) { self.emit('state', 'error'); self.emit('error', 'Erro do player: ' + e); },
        onevent: function () { },
        onsubtitlechange: function () { }
      });
      av.prepareAsync(function () {
        if (startMs) { try { av.seekTo(startMs); } catch (e) { /* ignora */ } }
        av.play();
        self.paused = false;
        self.emit('state', 'playing');
      }, function (e) {
        self.emit('state', 'error');
        self.emit('error', 'Não foi possível abrir o vídeo (' + e + ')');
      });
    } catch (e) {
      this.emit('state', 'error');
      this.emit('error', 'Falha ao abrir: ' + e.message);
    }
  },
  play: function () { try { webapis.avplay.play(); this.paused = false; this.emit('state', 'playing'); } catch (e) { } },
  pause: function () { try { webapis.avplay.pause(); this.paused = true; this.emit('state', 'paused'); } catch (e) { } },
  toggle: function () { if (this.paused) this.play(); else this.pause(); },
  stop: function () {
    try { var st = webapis.avplay.getState(); if (st !== 'NONE' && st !== 'IDLE') webapis.avplay.stop(); webapis.avplay.close(); } catch (e) { }
    this.curTime = 0;
    this.obj.style.display = 'none';
    document.body.classList.remove('playing');
  },
  seek: function (ms) { try { webapis.avplay.seekTo(Math.max(0, ms)); } catch (e) { } },
  seekBy: function (d) {
    try {
      if (d > 0) webapis.avplay.jumpForward(d); else webapis.avplay.jumpBackward(-d);
    } catch (e) { this.seek(this.time() + d); }
  },
  time: function () { try { return webapis.avplay.getCurrentTime(); } catch (e) { return this.curTime; } },
  duration: function () { try { return webapis.avplay.getDuration(); } catch (e) { return 0; } },
  isPaused: function () { return this.paused; },
  _tracks: function (type) {
    var out = [];
    try {
      webapis.avplay.getTotalTrackInfo().forEach(function (t) {
        if (t.type !== type) return;
        var ex = {};
        try { ex = JSON.parse(t.extra_info); } catch (e) { }
        out.push({ index: t.index, label: (ex.language || ex.track_lang || 'Faixa ' + t.index) + (ex.channels ? ' (' + ex.channels + 'ch)' : '') });
      });
    } catch (e) { }
    return out;
  },
  audioTracks: function () { return this._tracks('AUDIO'); },
  setAudio: function (i) { try { webapis.avplay.setSelectTrack('AUDIO', i); } catch (e) { } },
  textTracks: function () { return this._tracks('TEXT'); },
  setText: function (i) {
    try {
      if (i < 0) webapis.avplay.setSilentSubtitle(true);
      else { webapis.avplay.setSilentSubtitle(false); webapis.avplay.setSelectTrack('TEXT', i); }
    } catch (e) { }
  }
};

/* ---------------- HTML5 (LG webOS / navegador) ---------------- */
TL.Html5Engine = function () {
  var v = this.v = document.getElementById('html5-player');
  var self = this;
  v.addEventListener('waiting', function () { self.emit('state', 'loading'); });
  v.addEventListener('playing', function () { self.emit('state', 'playing'); });
  v.addEventListener('pause', function () { if (!v.ended) self.emit('state', 'paused'); });
  v.addEventListener('ended', function () { self.emit('state', 'ended'); });
  v.addEventListener('error', function () {
    if (!v.getAttribute('src')) return;
    var code = v.error ? v.error.code : '?';
    self.emit('state', 'error');
    self.emit('error', 'Não foi possível reproduzir (código ' + code + '). Tente o formato .ts/.m3u8 nas Configurações.');
  });
};
TL.Html5Engine.prototype = {
  open: function (url, startMs) {
    var v = this.v;
    this.stop();
    v.style.display = 'block';
    document.body.classList.add('playing');
    this.emit('state', 'loading');
    // Navegadores de PC (exceto Safari) não tocam HLS nativamente; se hls.js existir, usa
    if (/\.m3u8(\?|$)/i.test(url) && !v.canPlayType('application/vnd.apple.mpegurl') && window.Hls && Hls.isSupported()) {
      this.hls = new Hls();
      this.hls.loadSource(url);
      this.hls.attachMedia(v);
    } else {
      v.src = url;
    }
    if (startMs) {
      var once = function () { v.currentTime = startMs / 1000; v.removeEventListener('loadedmetadata', once); };
      v.addEventListener('loadedmetadata', once);
    }
    var p = v.play();
    var self = this;
    if (p && p.catch) p.catch(function (e) { if (e && e.name !== 'AbortError') self.emit('error', 'Reprodução bloqueada: ' + e.message); });
  },
  play: function () { this.v.play(); },
  pause: function () { this.v.pause(); },
  toggle: function () { if (this.v.paused) this.v.play(); else this.v.pause(); },
  stop: function () {
    if (this.hls) { this.hls.destroy(); this.hls = null; }
    this.v.pause();
    this.v.removeAttribute('src');
    try { this.v.load(); } catch (e) { }
    this.v.style.display = 'none';
    document.body.classList.remove('playing');
  },
  seek: function (ms) { this.v.currentTime = Math.max(0, ms / 1000); },
  seekBy: function (d) { this.seek(this.time() + d); },
  time: function () { return (this.v.currentTime || 0) * 1000; },
  duration: function () { var d = this.v.duration; return isFinite(d) ? d * 1000 : 0; },
  isPaused: function () { return this.v.paused; },
  audioTracks: function () {
    var at = this.v.audioTracks, out = [];
    if (!at) return out;
    for (var i = 0; i < at.length; i++) out.push({ index: i, label: at[i].label || at[i].language || 'Faixa ' + (i + 1) });
    return out;
  },
  setAudio: function (idx) {
    var at = this.v.audioTracks;
    if (!at) return;
    for (var i = 0; i < at.length; i++) at[i].enabled = (i === idx);
  },
  textTracks: function () {
    var tt = this.v.textTracks, out = [];
    for (var i = 0; i < tt.length; i++) out.push({ index: i, label: tt[i].label || tt[i].language || 'Legenda ' + (i + 1) });
    return out;
  },
  setText: function (idx) {
    var tt = this.v.textTracks;
    for (var i = 0; i < tt.length; i++) tt[i].mode = (i === idx ? 'showing' : 'disabled');
  }
};
