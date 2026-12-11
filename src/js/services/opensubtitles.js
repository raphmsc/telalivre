/*
 * OpenSubtitles (API REST em api.opensubtitles.com).
 * - Busca: por hash do arquivo (mais preciso), depois por ID IMDb/TMDB, depois por título.
 * - Download: limitado por dia; login opcional aumenta a cota.
 * O usuário cria a própria chave em opensubtitles.com/consumers.
 */
TL.opensubs = (function () {
  var API = 'https://api.opensubtitles.com/api/v1';
  var APP = 'TelaLivre v0.1';
  var token = null;

  function headers(json) {
    var h = { 'Api-Key': TL.store.settings().osKey, 'Accept': 'application/json', 'X-User-Agent': APP };
    if (json) h['Content-Type'] = 'application/json';
    if (token) h['Authorization'] = 'Bearer ' + token;
    return h;
  }

  function enabled() { return !!TL.store.settings().osKey; }

  async function login() {
    var s = TL.store.settings();
    if (token || !s.osUser || !s.osPass) return;
    try {
      var r = await fetch(API + '/login', { method: 'POST', headers: headers(true), body: JSON.stringify({ username: s.osUser, password: s.osPass }) });
      if (r.ok) token = (await r.json()).token;
    } catch (e) { console.warn('OpenSubtitles login', e); }
  }

  // ---- Hash do OpenSubtitles (64 bits) sem BigInt: soma em 4 partes de 16 bits ----
  function addWords(acc, view, off) {
    // acc = [w0,w1,w2,w3] (16 bits cada, little-endian)
    var carry = 0;
    for (var i = 0; i < 4; i++) {
      var v = acc[i] + view.getUint16(off + i * 2, true) + carry;
      acc[i] = v & 0xffff; carry = v >>> 16;
    }
  }
  function addNumber(acc, n) {
    var carry = 0;
    for (var i = 0; i < 4; i++) {
      var part = Math.floor(n / Math.pow(2, 16 * i)) & 0xffff;
      var v = acc[i] + part + carry;
      acc[i] = v & 0xffff; carry = v >>> 16;
    }
  }
  function toHex(acc) {
    var s = '';
    for (var i = 3; i >= 0; i--) s += ('0000' + acc[i].toString(16)).slice(-4);
    return s;
  }

  async function rangeGet(url, start, end) {
    var r = await fetch(url, { headers: { Range: 'bytes=' + start + '-' + end } });
    if (r.status !== 206) throw new Error('Servidor não aceita Range');
    var total = 0;
    var cr = r.headers.get('Content-Range');           // bytes 0-65535/123456
    if (cr && cr.indexOf('/') > 0) total = parseInt(cr.split('/')[1], 10);
    return { buf: await r.arrayBuffer(), total: total };
  }

  // Calcula o hash lendo 64 KB do início e do fim via HTTP Range
  async function movieHash(url) {
    var CH = 65536;
    var head = await rangeGet(url, 0, CH - 1);
    var size = head.total;
    if (!size || size < CH * 2) throw new Error('Tamanho desconhecido');
    var tail = await rangeGet(url, size - CH, size - 1);
    var acc = [0, 0, 0, 0];
    addNumber(acc, size);
    var v1 = new DataView(head.buf), v2 = new DataView(tail.buf);
    for (var o = 0; o < CH; o += 8) { addWords(acc, v1, o); addWords(acc, v2, o); }
    return { hash: toHex(acc), size: size };
  }

  // item: {kind, title, year, imdbId, tmdbId, season, episode, parentImdbId}
  async function search(item, url) {
    var lang = TL.store.settings().subLang || 'pt-br';
    var params = [];
    var hash = null;
    if (url && item.kind !== 'live') {
      try { hash = await movieHash(url); } catch (e) { console.info('Hash indisponível:', e.message); }
    }
    if (hash) params.push('moviehash=' + hash.hash);
    if (item.kind === 'episode') {
      if (item.parentImdbId) params.push('parent_imdb_id=' + item.parentImdbId.replace(/^tt/, '').replace(/^0+/, ''));
      else if (item.parentTmdbId) params.push('parent_tmdb_id=' + item.parentTmdbId);
      else params.push('query=' + encodeURIComponent(item.seriesTitle || item.title));
      params.push('season_number=' + item.season, 'episode_number=' + item.num);
    } else if (item.imdbId) params.push('imdb_id=' + item.imdbId.replace(/^tt/, '').replace(/^0+/, ''));
    else if (item.tmdbId) params.push('tmdb_id=' + item.tmdbId);
    else {
      params.push('query=' + encodeURIComponent(item.title || item.name));
      if (item.year) params.push('year=' + item.year);
    }
    params.push('languages=' + lang);
    params.sort(); // a API recomenda parâmetros em ordem alfabética
    var r = await fetch(API + '/subtitles?' + params.join('&'), { headers: headers(false) });
    if (!r.ok) throw new Error('OpenSubtitles HTTP ' + r.status);
    var d = await r.json();
    var list = (d.data || []).map(function (s) {
      var a = s.attributes || {};
      var f = (a.files && a.files[0]) || {};
      return {
        fileId: f.file_id, name: a.release || f.file_name || 'Legenda',
        lang: a.language, downloads: a.download_count || 0,
        hashMatch: !!a.moviehash_match, hi: !!a.hearing_impaired, fps: a.fps
      };
    }).filter(function (s) { return s.fileId; });
    // Prioriza: bate o hash > mais baixadas
    list.sort(function (a, b) { return (b.hashMatch - a.hashMatch) || (b.downloads - a.downloads); });
    return { results: list, hashUsed: !!hash };
  }

  async function download(fileId) {
    await login();
    var r = await fetch(API + '/download', { method: 'POST', headers: headers(true), body: JSON.stringify({ file_id: fileId, sub_format: 'srt' }) });
    if (r.status === 406) throw new Error('Cota diária de downloads esgotada');
    if (!r.ok) throw new Error('Download falhou (HTTP ' + r.status + ')');
    var d = await r.json();
    var f = await fetch(d.link);
    var text = TL.util.decodeText(await f.arrayBuffer());
    return { text: text, remaining: d.remaining };
  }

  return { enabled: enabled, search: search, download: download, movieHash: movieHash };
})();
