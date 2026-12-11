/* Utilitários gerais */
TL.util = (function () {
  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }

  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }

  function pad2(n) { return n < 10 ? '0' + n : '' + n; }

  function fmtTime(ms) {
    if (!isFinite(ms) || ms < 0) ms = 0;
    var s = Math.floor(ms / 1000);
    var h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), ss = s % 60;
    return (h ? h + ':' + pad2(m) : m) + ':' + pad2(ss);
  }

  function fmtClock(date) {
    return pad2(date.getHours()) + ':' + pad2(date.getMinutes());
  }

  // Decodifica base64 com acentuação UTF-8 (EPG do Xtream vem assim)
  function b64(s) {
    if (!s) return '';
    try {
      var bin = atob(s);
      var bytes = new Uint8Array(bin.length);
      for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      return new TextDecoder('utf-8').decode(bytes);
    } catch (e) { return s; }
  }

  // Decodifica texto detectando UTF-8 x Windows-1252 (legendas brasileiras antigas)
  function decodeText(buf) {
    try { return new TextDecoder('utf-8', { fatal: true }).decode(buf); }
    catch (e) {
      try { return new TextDecoder('windows-1252').decode(buf); }
      catch (e2) { return new TextDecoder('utf-8').decode(buf); }
    }
  }

  async function fetchJSON(url, opts, timeoutMs) {
    var ms = timeoutMs || 30000;
    var ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    var timer = null;
    // sem AbortController (Chrome 53 da LG webOS 4) a requisição não é cancelada, mas o app desiste e mostra o erro
    var timeout = new Promise(function (resolve, reject) {
      timer = setTimeout(function () { if (ctrl) ctrl.abort(); reject(new Error('o servidor não respondeu em ' + Math.round(ms / 1000) + ' s')); }, ms);
    });
    try {
      var o = opts || {};
      if (ctrl) o.signal = ctrl.signal;
      return await Promise.race([timeout, fetch(url, o).then(function (res) {
        if (!res.ok) throw new Error('HTTP ' + res.status);
        return res.json();
      })]);
    } finally { clearTimeout(timer); }
  }

  function debounce(fn, ms) {
    var t = null;
    return function () {
      var args = arguments, self = this;
      clearTimeout(t);
      t = setTimeout(function () { fn.apply(self, args); }, ms);
    };
  }

  // Normaliza para busca sem acento
  function norm(s) {
    s = String(s || '').toLowerCase();
    return /[^\x00-\x7f]/.test(s) ? s.normalize('NFD').replace(/[̀-ͯ]/g, '') : s;   // sem acento: pula o normalize (caro em TV fraca)
  }

  // Extrai ano e limpa títulos do tipo "PT | Filme (2020) [4K]"
  function cleanTitle(name) {
    var s = String(name || '');
    var year = null;
    var m = s.match(/\((19|20)\d{2}\)|\b(19|20)\d{2}\b/);
    if (m) year = parseInt(m[0].replace(/[()]/g, ''), 10);
    s = s.replace(/^[A-Z]{2,3}\s*[|:-]\s*/, '')
      .replace(/\[[^\]]*\]/g, '')
      .replace(/\((19|20)\d{2}\)/g, '')
      .replace(/\b(4K|FHD|UHD|HD|SD|H265|HEVC|LEG|DUB|DUAL)\b/gi, '')
      .replace(/\s+-\s*$/, '')
      .replace(/\s{2,}/g, ' ').trim();
    return { title: s, year: year };
  }

  // Categoria adulta (pelo nome da categoria; usado por "Ocultar adultos")
  var ADULT = /adult|adulto|xxx|\+18|18\+|porn/i;
  function isAdultCat(name) { return ADULT.test(name || ''); }

  // Versão de um título pelo nome: "Filme [L] 4K [HDR]" -> Legendado · 4K HDR
  function verInfo(name) {
    var n = String(name || '');
    var lang = /\[L\]|\(L\)|\bLEG(ENDADO)?\b/i.test(n) ? 'Legendado' : 'Dublado';
    var q = /\b(4K|UHD|2160P?)\b/i.test(n) ? '4K' : /\b(FHD|1080P?)\b/i.test(n) ? 'Full HD' : /\bSD\b/.test(n) ? 'SD' : 'HD';
    if (q === '4K' && /HDR|\[DV\]|DOLBY ?VISION/i.test(n)) q = '4K HDR';
    return { lang: lang, q: q, label: lang + ' · ' + q };
  }

  // Junta "Filme", "Filme [L]", "Filme 4K"… num item só, com .versions (a versão mostrada é a
  // que tem progresso mais recente; senão a do idioma/qualidade preferidos do perfil)
  function groupVersions(list) {
    var map = {}, out = [], pref = TL.store.get('verPref', {}), prog = TL.store.get('prog', {});
    list.forEach(function (x) {
      if (x.kind !== 'movie' && x.kind !== 'series') { out.push(x); return; }
      var k = x._gk || (x._gk = x.kind + '|' + norm(x.title || x.name).replace(/[^a-z0-9]/g, '') + '|' + (x.year || ''));   // guardado no item
      if (!map[k]) { map[k] = [x]; out.push(k); } else map[k].push(x);
    });
    return out.map(function (k) {
      if (typeof k !== 'string') return k;
      var vs = map[k];
      if (vs.length === 1) return vs[0];
      return pickVersion(vs, pref, prog);
    });
  }
  function pickVersion(vs, pref, prog) {
    prog = prog || TL.store.get('prog', {});
    var best = vs[0], score = -1;
    vs.forEach(function (v) {
      var p = prog[v.kind + ':' + v.id], i = verInfo(v.name);
      var s = (p ? 100 + p.t / 1e13 : 0) + (i.lang === (pref.lang || 'Dublado') ? 2 : 0) + (pref.q && i.q === pref.q ? 1 : 0);
      if (s > score) { score = s; best = v; }
    });
    var rep = Object.assign({}, best);
    rep.versions = vs;
    return rep;
  }

  return {
    verInfo: verInfo, groupVersions: groupVersions, pickVersion: pickVersion,
    isAdultCat: isAdultCat,
    el: el, esc: esc, clamp: clamp, fmtTime: fmtTime, fmtClock: fmtClock,
    b64: b64, decodeText: decodeText, fetchJSON: fetchJSON, debounce: debounce,
    norm: norm, cleanTitle: cleanTitle
  };
})();
