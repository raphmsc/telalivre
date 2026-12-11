/*
 * Fonte Xtream Codes (player_api.php).
 * Todas as fontes expõem a mesma interface:
 *   login(), liveCategories(), live(catId), vodCategories(), vod(catId),
 *   seriesCategories(), series(catId), seriesInfo(id), vodInfo(id),
 *   shortEpg(item), liveUrl(item), vodUrl(item), episodeUrl(ep)
 */
TL.XtreamSource = function (cfg) {
  this.type = 'xtream';
  this.server = String(cfg.server || '').trim().replace(/\/+$/, '');
  if (!/^https?:\/\//i.test(this.server)) this.server = 'http://' + this.server;
  this.user = String(cfg.user || '').trim();
  this.pass = String(cfg.pass || '').trim();
  this.info = null;
  this._mem = {};
};

TL.XtreamSource.prototype = {
  _api: function (action, extra) {
    var url = this.server + '/player_api.php?username=' + encodeURIComponent(this.user) +
      '&password=' + encodeURIComponent(this.pass);
    if (action) url += '&action=' + action;
    if (extra) for (var k in extra) url += '&' + k + '=' + encodeURIComponent(extra[k]);
    return url;
  },

  _get: function (action, extra, memo, timeoutMs) {
    var key = action + JSON.stringify(extra || {});
    var get = function () { return TL.util.fetchJSON(this._api(action, extra), null, timeoutMs || 60000); };   // listas grandes demoram
    return memo ? this._memo(key, get) : get.call(this);
  },

  login: async function () {
    var data;
    try { data = await this._get(null, null, false, 15000); }   // login é leve: 15 s bastam
    catch (e) { throw new Error('servidor do IPTV não respondeu (' + e.message + '). Ele pode estar fora do ar.'); }
    if (!data || !data.user_info || String(data.user_info.auth) !== '1') {
      throw new Error('Usuário ou senha inválidos');
    }
    this.info = data;
    return data;
  },

  account: function () {
    var u = (this.info && this.info.user_info) || {};
    var exp = u.exp_date ? new Date(parseInt(u.exp_date, 10) * 1000) : null;
    return {
      status: u.status || '',
      expires: exp ? exp.toLocaleDateString('pt-BR') : 'sem data',
      maxConnections: u.max_connections || '?'
    };
  },

  _cats: function (list) {
    return (list || []).map(function (c) {
      return { id: String(c.category_id), name: c.category_name || 'Sem nome' };
    });
  },

  liveCategories: async function () { return this._cats(await this._get('get_live_categories', null, true)); },
  vodCategories: async function () { return this._cats(await this._get('get_vod_categories', null, true)); },
  seriesCategories: async function () { return this._cats(await this._get('get_series_categories', null, true)); },

  // listas convertidas ficam em memória: converter 33 mil filmes leva ~1 s numa TV fraca
  // guarda a promessa: dois pedidos ao mesmo tempo baixam uma vez só; se falhar, o próximo tenta de novo
  _memo: function (key, fn) {
    var mem = this._mem;
    if (!mem[key]) mem[key] = Promise.resolve(fn.call(this)).catch(function (e) { delete mem[key]; throw e; });
    return mem[key];
  },

  live: function (catId) { return this._memo('m.live.' + (catId || ''), function () { return this._live(catId); }); },
  vod: function (catId) { return this._memo('m.vod.' + (catId || ''), function () { return this._vod(catId); }); },
  series: function (catId) { return this._memo('m.series.' + (catId || ''), function () { return this._series(catId); }); },

  _live: async function (catId) {
    var list = await this._get('get_live_streams', catId ? { category_id: catId } : null, true);
    // o provedor renumera os canais dentro de cada categoria: usa sempre o número da lista geral
    if (catId && !this._num) {
      var all = await this._get('get_live_streams', null, true), num = {};
      (all || []).forEach(function (s) { num[s.stream_id] = s.num; });
      this._num = num;
    }
    var gnum = catId ? this._num : null;
    return (list || []).map(function (s) {
      return {
        kind: 'live', id: String(s.stream_id), name: s.name || '', logo: s.stream_icon || '',
        num: gnum && gnum[s.stream_id] != null ? gnum[s.stream_id] : s.num, epgId: s.epg_channel_id || '', catchup: s.tv_archive == 1,
        catchupDays: parseInt(s.tv_archive_duration || 0, 10), catId: String(s.category_id)
      };
    });
  },

  _vod: async function (catId) {
    var list = await this._get('get_vod_streams', catId ? { category_id: catId } : null, true);
    return (list || []).map(function (s) {
      var ct = TL.util.cleanTitle(s.name);
      return {
        kind: 'movie', id: String(s.stream_id), name: s.name || '', title: ct.title, year: ct.year || parseInt(s.year, 10) || null,
        poster: s.stream_icon || '', rating: parseFloat(s.rating) || 0,
        ext: s.container_extension || 'mp4', tmdbId: s.tmdb || s.tmdb_id || '',
        added: parseInt(s.added || 0, 10), catId: String(s.category_id)
      };
    });
  },

  _series: async function (catId) {
    var list = await this._get('get_series', catId ? { category_id: catId } : null, true);
    return (list || []).map(function (s) {
      var ct = TL.util.cleanTitle(s.name);
      return {
        kind: 'series', id: String(s.series_id), name: s.name || '', title: ct.title, year: ct.year || parseInt(s.year, 10) || null,
        genre: s.genre || '',
        poster: s.cover || '', rating: parseFloat(s.rating) || 0, plot: s.plot || '',
        added: parseInt(s.last_modified || 0, 10),   // muda quando entra episódio novo: ordena "Lançamentos · Séries"
        tmdbId: s.tmdb || s.tmdb_id || '', catId: String(s.category_id)
      };
    });
  },

  vodInfo: async function (item) {
    var d = await this._get('get_vod_info', { vod_id: item.id }, true);
    var i = (d && d.info) || {};
    var md = (d && d.movie_data) || {};
    return {
      plot: i.plot || i.description || '',
      genre: i.genre || '', cast: i.cast || i.actors || '', director: i.director || '',
      duration: i.duration || '', backdrop: (i.backdrop_path && i.backdrop_path[0]) || '',
      poster: i.movie_image || item.poster, tmdbId: i.tmdb_id || item.tmdbId || '',
      year: (i.releasedate || '').slice(0, 4) || item.year,
      ext: md.container_extension || item.ext
    };
  },

  seriesInfo: async function (item) {
    var d = await this._get('get_series_info', { series_id: item.id }, true);
    var info = (d && d.info) || {};
    var eps = (d && d.episodes) || {};
    var seasons = Object.keys(eps).sort(function (a, b) { return a - b; }).map(function (sn) {
      return {
        num: parseInt(sn, 10),
        episodes: (eps[sn] || []).map(function (e) {
          var ei = e.info || {};
          return {
            kind: 'episode', id: String(e.id), num: parseInt(e.episode_num, 10) || 0,
            season: parseInt(sn, 10), title: e.title || ('Episódio ' + e.episode_num),
            ext: e.container_extension || 'mp4', plot: ei.plot || '',
            still: ei.movie_image || '', durationSec: ei.duration_secs || 0
          };
        })
      };
    });
    return {
      plot: info.plot || item.plot || '', genre: info.genre || '', cast: info.cast || '',
      backdrop: (info.backdrop_path && info.backdrop_path[0]) || '',
      tmdbId: info.tmdb_id || item.tmdbId || '', year: (info.releaseDate || info.release_date || '').slice(0, 4),
      seasons: seasons
    };
  },

  // EPG curto: programa atual e próximos; sem nada do provedor, tenta o XMLTV configurado
  shortEpg: async function (item, limit) {
    var out = [];
    try {
      var d = await this._get('get_short_epg', { stream_id: item.id, limit: limit || 4 }, false);
      out = ((d && d.epg_listings) || []).map(function (p) {
        return {
          title: TL.util.b64(p.title), desc: TL.util.b64(p.description),
          start: parseInt(p.start_timestamp, 10) * 1000, end: parseInt(p.stop_timestamp, 10) * 1000
        };
      });
    } catch (e) { /* cai no XMLTV */ }
    if (out.length) return out;
    try { return await TL.xmltv.lookup(item, limit); } catch (e) { return []; }
  },

  // Catch-up: programas já exibidos com arquivo no servidor (mais recentes primeiro)
  catchupList: async function (item) {
    var d = await this._get('get_simple_data_table', { stream_id: item.id }, false);
    var now = Date.now(), from = now - (item.catchupDays || 7) * 864e5;
    return ((d && d.epg_listings) || []).map(function (p) {
      return {
        title: TL.util.b64(p.title), desc: TL.util.b64(p.description), raw: p.start || '',
        start: parseInt(p.start_timestamp, 10) * 1000, end: parseInt(p.stop_timestamp, 10) * 1000
      };
    }).filter(function (p) { return p.end < now && p.start > from; })
      .sort(function (a, b) { return b.start - a.start; });
  },

  // /timeshift/usuário/senha/duração_min/AAAA-MM-DD:HH-MM/id.ts (hora no fuso do servidor, como vem em "start")
  catchupUrl: function (item, p) {
    var st = p.raw.slice(0, 16).replace(' ', ':').replace(/:(\d\d)$/, '-$1');
    var dur = Math.ceil((p.end - p.start) / 60000);
    return this.server + '/timeshift/' + encodeURIComponent(this.user) + '/' + encodeURIComponent(this.pass) + '/' + dur + '/' + st + '/' + item.id + '.ts';
  },

  liveUrl: function (item) {
    var fmt = TL.store.settings().liveFormat === 'ts' ? 'ts' : 'm3u8';
    return this.server + '/live/' + encodeURIComponent(this.user) + '/' + encodeURIComponent(this.pass) + '/' + item.id + '.' + fmt;
  },

  vodUrl: function (item, ext) {
    return this.server + '/movie/' + encodeURIComponent(this.user) + '/' + encodeURIComponent(this.pass) + '/' + item.id + '.' + (ext || item.ext || 'mp4');
  },

  episodeUrl: function (ep) {
    return this.server + '/series/' + encodeURIComponent(this.user) + '/' + encodeURIComponent(this.pass) + '/' + ep.id + '.' + (ep.ext || 'mp4');
  }
};
