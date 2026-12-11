/*
 * EPG via XMLTV (reserva quando a fonte não tem programação).
 * URLs: as de Configurações (epgUrl, separadas por vírgula) e o url-tvg da lista M3U. Aceita .xml e .xml.gz.
 * O guia fica só em memória, com a janela de -1 h a +36 h, e é recarregado a cada 6 h.
 * Liga canal e guia pelo tvg-id/epg_channel_id e, se não houver, pelo nome sem "4K/FHD/HD/[H265]".
 */
TL.xmltv = (function () {
  var TTL = 6 * 3600e3;
  var state = { key: '', at: 0, loading: null, byId: {}, byName: {} };

  function nameKey(s) { return TL.util.norm(TL.util.cleanTitle(s).title).replace(/[^a-z0-9]/g, ''); }

  function unent(s) {
    return String(s || '').replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
      .replace(/&#(\d+);/g, function (m, n) { return String.fromCharCode(+n); })
      .replace(/&#x([0-9a-f]+);/gi, function (m, n) { return String.fromCharCode(parseInt(n, 16)); })
      .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&').trim();
  }

  // "20261203211900 -0300" -> ms
  function time(s) {
    var m = /^(\d{4})(\d\d)(\d\d)(\d\d)(\d\d)(\d\d)?\s*([+-])?(\d\d)?(\d\d)?/.exec(s || '');
    if (!m) return 0;
    var t = Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +(m[6] || 0));
    if (m[7]) t -= (m[7] === '-' ? -1 : 1) * ((+m[8]) * 60 + (+(m[9] || 0))) * 60000;
    return t;
  }

  function attr(a, name) { var m = new RegExp('\\b' + name + '="([^"]*)"').exec(a); return m ? m[1] : ''; }
  function tag(b, name) { var m = new RegExp('<' + name + '\\b[^>]*>([\\s\\S]*?)</' + name + '>').exec(b); return m ? unent(m[1]) : ''; }

  // Monta { byId: {id: [progs]}, byName: {nome: id} } a partir do texto XMLTV
  function parse(txt, now) {
    var byId = {}, byName = {}, m;
    var from = now - 3600e3, to = now + 36 * 3600e3;
    var reC = /<channel\b([^>]*)>([\s\S]*?)<\/channel>/g;
    while ((m = reC.exec(txt))) {
      var id = unent(attr(m[1], 'id'));
      if (!id) continue;   // canal sem id não tem como ligar à programação
      var reN = /<display-name\b[^>]*>([\s\S]*?)<\/display-name>/g, n;
      while ((n = reN.exec(m[2]))) { var k = nameKey(unent(n[1])); if (k && !byName[k]) byName[k] = id; }
    }
    var reP = /<programme\b([^>]*)>([\s\S]*?)<\/programme>/g;
    while ((m = reP.exec(txt))) {
      var start = time(attr(m[1], 'start')), end = time(attr(m[1], 'stop'));
      if (!start || end < from || start > to) continue;
      var ch = unent(attr(m[1], 'channel'));
      (byId[ch] = byId[ch] || []).push({ title: tag(m[2], 'title'), desc: tag(m[2], 'desc'), start: start, end: end || start });
    }
    for (var c in byId) byId[c].sort(function (a, b) { return a.start - b.start; });
    return { byId: byId, byName: byName };
  }

  async function fetchText(url) {
    var res = await fetch(url);
    if (!res.ok) throw new Error('HTTP ' + res.status);
    var buf = await res.arrayBuffer(), b = new Uint8Array(buf, 0, 2);
    if (b[0] === 0x1f && b[1] === 0x8b) {   // .gz
      if (typeof DecompressionStream === 'undefined') throw new Error('EPG .gz não suportado nesta TV; use a versão .xml');
      buf = await new Response(new Blob([buf]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
    }
    return new TextDecoder('utf-8').decode(buf);
  }

  function urls() {
    var src = TL.app.source, out = [];
    // várias URLs separadas por vírgula; a primeira que tiver o canal vence
    String(TL.store.settings().epgUrl || '').split(',').forEach(function (u) { u = u.trim(); if (u) out.push(u); });
    if (src && src.epgUrl && out.indexOf(src.epgUrl) < 0) out.push(src.epgUrl);
    return out;
  }

  function load() {
    var list = urls(), key = list.join(' ');
    if (!list.length) return Promise.resolve();
    if (state.loading && state.key === key) return state.loading;
    if (state.key === key && Date.now() - state.at < TTL) return Promise.resolve();
    state.key = key;
    state.loading = (async function () {
      var byId = {}, byName = {};
      for (var i = 0; i < list.length; i++) {
        try {
          var g = parse(await fetchText(list[i]), Date.now());
          for (var id in g.byId) if (!byId[id]) byId[id] = g.byId[id];
          for (var n in g.byName) if (!byName[n]) byName[n] = g.byName[n];
        } catch (e) { console.warn('XMLTV', list[i], e); }
      }
      state.byId = byId; state.byName = byName; state.at = Date.now(); state.loading = null;
    })();
    return state.loading;
  }

  // Programa atual e os próximos (mesmo formato do shortEpg das fontes)
  async function lookup(item, limit) {
    await load();
    var progs = (item.epgId && state.byId[item.epgId]) || state.byId[state.byName[nameKey(item.name)]] || [];
    var now = Date.now();
    return progs.filter(function (p) { return p.end > now; }).slice(0, limit || 4);
  }

  return { lookup: lookup, load: load, parse: parse, time: time };
})();
