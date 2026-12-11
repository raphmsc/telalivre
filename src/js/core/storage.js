/* Armazenamento local (localStorage) com prefixo e cache com validade */
TL.store = (function () {
  var P = 'tl.';
  // Dados de cada perfil (o perfil 'main' usa as chaves antigas, então nada se perde na atualização)
  var PER = { favs: 1, prog: 1, lastEp: 1, lastLive: 1, watched: 1, remind: 1, verPref: 1 };
  function nk(key) {
    if (!PER[key]) return key;
    var p = get('profile', 'main');
    return p && p !== 'main' ? 'p.' + p + '.' + key : key;
  }

  function get(key, def) {
    try {
      var v = localStorage.getItem(P + (PER[key] ? nk(key) : key));
      return v == null ? def : JSON.parse(v);
    } catch (e) { return def; }
  }

  function set(key, val) {
    key = nk(key);
    try { localStorage.setItem(P + key, JSON.stringify(val)); return true; }
    catch (e) {
      // Cota cheia: limpa caches e tenta de novo
      clearCache();
      try { localStorage.setItem(P + key, JSON.stringify(val)); return true; } catch (e2) { return false; }
    }
  }

  function del(key) { try { localStorage.removeItem(P + nk(key)); } catch (e) { /* ignora */ } }

  function cacheGet(key) {
    var c = get('c.' + key, null);
    if (!c) return null;
    if (c.exp && c.exp < Date.now()) { del('c.' + key); return null; }
    return c.v;
  }

  function cacheSet(key, val, ttlMs) {
    set('c.' + key, { v: val, exp: Date.now() + (ttlMs || 7 * 864e5) });
  }

  function clearCache() {
    try {
      var rm = [];
      for (var i = 0; i < localStorage.length; i++) {
        var k = localStorage.key(i);
        if (k && k.indexOf(P + 'c.') === 0) rm.push(k);
      }
      rm.forEach(function (k) { localStorage.removeItem(k); });
    } catch (e) { /* ignora */ }
  }

  // Configurações com valores padrão
  var DEFAULTS = {
    liveFormat: 'm3u8',        // m3u8 | ts
    subLang: 'pt-br',
    subSize: 'm',              // p | m | g
    tmdbKey: '',
    omdbKey: '',
    osKey: '',
    osUser: '',
    osPass: '',
    epgUrl: '',                // guia XMLTV extra (.xml ou .xml.gz)
    hideAdult: true,
    startLast: true,           // ao abrir o app, volta ao último canal
    autoSub: true              // carrega sozinha a legenda que bate o hash do arquivo
  };

  function settings() {
    var s = get('settings', {});
    var out = {};
    var built = window.TL_KEYS || {};   // chaves do build (js/keys.js, opcional)
    for (var k in DEFAULTS) out[k] = (s[k] === undefined || s[k] === '') ? (built[k] || DEFAULTS[k]) : s[k];
    return out;
  }

  function saveSettings(patch) {
    var s = settings();
    for (var k in patch) s[k] = patch[k];
    set('settings', s);
    return s;
  }

  // Favoritos e progresso de reprodução
  function favs() { return get('favs', []); }
  function isFav(id) { return favs().indexOf(String(id)) >= 0; }
  function toggleFav(id) {
    var f = favs(), i = f.indexOf(String(id));
    if (i >= 0) f.splice(i, 1); else f.unshift(String(id));
    set('favs', f);
    return i < 0;
  }

  function progress(key) { return get('prog', {})[key] || null; }
  function saveProgress(key, posMs, durMs) {
    var p = get('prog', {});
    if (durMs && posMs > durMs * 0.95) delete p[key];   // terminou
    else if (posMs > 30000) p[key] = { pos: posMs, dur: durMs, t: Date.now() };
    // mantém no máximo 200 itens
    var keys = Object.keys(p);
    if (keys.length > 200) {
      keys.sort(function (a, b) { return p[a].t - p[b].t; });
      keys.slice(0, keys.length - 200).forEach(function (k) { delete p[k]; });
    }
    set('prog', p);
  }

  // Assistido até o fim (filme, ou o último episódio da última temporada da série); vale para todas as versões
  function keysOf(item) { return (item.versions || [item]).map(function (v) { return v.kind + ':' + v.id; }); }
  function isWatched(item) { var w = get('watched', {}); return keysOf(item).some(function (k) { return !!w[k]; }); }
  function markWatched(key) { var w = get('watched', {}); w[key] = Date.now(); set('watched', w); }
  // Progresso mais recente entre as versões do item
  function progressOf(item) {
    var best = null;
    keysOf(item).forEach(function (k) { var p = progress(k); if (p && (!best || p.t > best.t)) best = p; });
    return best;
  }

  // Atraso de legenda salvo por título
  function subOffset(key) { return get('suboff', {})[key] || 0; }
  function saveSubOffset(key, ms) {
    var o = get('suboff', {}); o[key] = ms; set('suboff', o);
  }

  return {
    get: get, set: set, del: del,
    cacheGet: cacheGet, cacheSet: cacheSet, clearCache: clearCache,
    settings: settings, saveSettings: saveSettings,
    favs: favs, isFav: isFav, toggleFav: toggleFav,
    progress: progress, saveProgress: saveProgress, progressOf: progressOf,
    isWatched: isWatched, markWatched: markWatched, keysOf: keysOf,
    subOffset: subOffset, saveSubOffset: saveSubOffset
  };
})();
