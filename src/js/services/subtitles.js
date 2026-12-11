/*
 * Legendas externas: parser SRT/WebVTT e renderização própria sobre o vídeo.
 * Renderizar nós mesmos funciona igual em AVPlay e HTML5 e permite ajustar o atraso.
 */
TL.subs = (function () {
  function toMs(t) {
    var m = t.trim().replace(',', '.').match(/(?:(\d+):)?(\d{1,2}):(\d{2})(?:\.(\d{1,3}))?/);
    if (!m) return 0;
    var ms = m[4] ? parseInt((m[4] + '00').slice(0, 3), 10) : 0;
    return ((parseInt(m[1] || 0, 10) * 60 + parseInt(m[2], 10)) * 60 + parseInt(m[3], 10)) * 1000 + ms;
  }

  function clean(txt) {
    // a legenda vem da internet: escapa tudo e só depois reativa <i>, <b>, <u>
    return TL.util.esc(txt.replace(/\{\\[^}]*\}/g, ''))   // tira tags ASS {\an8}
      .replace(/&lt;(\/?)(i|b|u)&gt;/gi, '<$1$2>');
  }

  function parse(text) {
    var cues = [];
    var blocks = text.replace(/\r/g, '').replace(/^﻿/, '').split(/\n\s*\n/);
    blocks.forEach(function (b) {
      var lines = b.split('\n').filter(function (l) { return l.trim() !== ''; });
      for (var i = 0; i < lines.length; i++) {
        if (lines[i].indexOf('-->') > 0) {
          var p = lines[i].split('-->');
          var body = lines.slice(i + 1).join('\n');
          if (body) cues.push({ start: toMs(p[0]), end: toMs(p[1].trim().split(' ')[0]), text: clean(body) });
          break;
        }
      }
    });
    cues.sort(function (a, b) { return a.start - b.start; });
    return cues;
  }

  // Renderizador: chama update(ms) periodicamente
  function Renderer(container) {
    this.box = container;
    this.cues = [];
    this.offset = 0;
    this.last = -1;
    this.idx = 0;
  }
  Renderer.prototype = {
    load: function (cues) { this.cues = cues || []; this.idx = 0; this.last = -1; this.box.innerHTML = ''; },
    clear: function () { this.load([]); },
    has: function () { return this.cues.length > 0; },
    setSize: function (sz) { this.box.setAttribute('data-size', sz || 'm'); },
    update: function (ms) {
      if (!this.cues.length) return;
      var t = ms - this.offset;
      var cues = this.cues;
      // busca a partir do último índice (rápido em reprodução contínua; reinicia em saltos)
      if (this.idx >= cues.length || (cues[this.idx] && cues[this.idx].start > t + 5000)) this.idx = 0;
      while (this.idx < cues.length - 1 && cues[this.idx].end < t) this.idx++;
      var shown = [];
      for (var i = Math.max(0, this.idx - 2); i < cues.length && cues[i].start <= t; i++) {
        if (cues[i].end >= t) shown.push(i);
      }
      var key = shown.join(',');
      if (key === this.last) return;
      this.last = key;
      this.box.innerHTML = shown.map(function (i) {
        return '<span>' + cues[i].text.replace(/\n/g, '<br>') + '</span>';
      }).join('<br>');
    }
  };

  return { parse: parse, Renderer: Renderer };
})();
