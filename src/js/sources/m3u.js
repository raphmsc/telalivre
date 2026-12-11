/*
 * Fonte M3U/M3U8 (lista por URL).
 * Classifica entradas em ao vivo / filmes / séries pelo padrão da URL
 * (/movie/, /series/) ou pela extensão do arquivo.
 */
TL.M3USource = function (cfg) {
  this.type = 'm3u';
  this.url = String(cfg.url || '').trim();
  this.items = { live: [], movie: [], series: [] };
  this.cats = { live: [], movie: [], series: [] };
};

TL.M3USource.parse = function (text) {
  var lines = text.split(/\r?\n/);
  var out = [];
  var cur = null;
  for (var i = 0; i < lines.length; i++) {
    var line = lines[i].trim();
    if (!line) continue;
    if (line.indexOf('#EXTINF') === 0) {
      cur = { attrs: {}, name: '' };
      var comma = line.lastIndexOf(',');
      cur.name = comma >= 0 ? line.slice(comma + 1).trim() : '';
      var head = comma >= 0 ? line.slice(0, comma) : line;
      var re = /([\w-]+)="([^"]*)"/g, m;
      while ((m = re.exec(head))) cur.attrs[m[1].toLowerCase()] = m[2];
    } else if (line.indexOf('#EXTGRP:') === 0 && cur) {
      cur.attrs['group-title'] = cur.attrs['group-title'] || line.slice(8).trim();
    } else if (line[0] !== '#' && cur) {
      cur.url = line;
      out.push(cur);
      cur = null;
    }
  }
  return out;
};

TL.M3USource.prototype = {
  login: async function () {
    var res = await fetch(this.url);
    if (!res.ok) throw new Error('Não foi possível baixar a lista (HTTP ' + res.status + ')');
    var text = await res.text();
    if (text.indexOf('#EXTM3U') < 0 && text.indexOf('#EXTINF') < 0) throw new Error('O endereço não parece ser uma lista M3U');
    var entries = TL.M3USource.parse(text);
    // #EXTM3U url-tvg="..." (ou x-tvg-url): guia XMLTV da própria lista; pode vir mais de uma, separadas por vírgula
    var tvg = /^#EXTM3U[^\n]*?(?:url-tvg|x-tvg-url)="([^"]+)"/i.exec(text);
    this.epgUrl = tvg ? tvg[1].split(',')[0].trim() : '';
    var self = this;
    var catIdx = { live: {}, movie: {}, series: {} };
    entries.forEach(function (e, n) {
      var u = e.url.toLowerCase();
      var kind = 'live';
      if (u.indexOf('/movie/') >= 0 || /\.(mp4|mkv|avi|mov)(\?|$)/.test(u)) kind = 'movie';
      if (u.indexOf('/series/') >= 0) kind = 'series';
      var group = e.attrs['group-title'] || 'Sem categoria';
      if (!catIdx[kind][group]) {
        catIdx[kind][group] = String(self.cats[kind].length + 1);
        self.cats[kind].push({ id: catIdx[kind][group], name: group });
      }
      var ct = TL.util.cleanTitle(e.name);
      self.items[kind].push({
        kind: kind === 'series' ? 'episodeFlat' : kind, id: 'm' + n, name: e.name, title: ct.title, year: ct.year,
        logo: e.attrs['tvg-logo'] || '', poster: e.attrs['tvg-logo'] || '',
        epgId: e.attrs['tvg-id'] || '', url: e.url, catId: catIdx[kind][group], rating: 0
      });
    });
    if (!entries.length) throw new Error('Lista vazia');
    return { count: entries.length };
  },

  account: function () { return { status: 'Lista M3U', expires: '-', maxConnections: '-' }; },

  _filter: function (kind, catId) {
    var list = this.items[kind];
    return catId ? list.filter(function (x) { return x.catId === catId; }) : list;
  },

  liveCategories: async function () { return this.cats.live; },
  vodCategories: async function () { return this.cats.movie; },
  // Em M3U as séries chegam como episódios soltos; tratamos cada um como "filme"
  seriesCategories: async function () { return this.cats.series; },
  live: async function (c) { return this._filter('live', c); },
  vod: async function (c) { return this._filter('movie', c); },
  series: async function (c) {
    return this._filter('series', c).map(function (x) { var y = Object.assign({}, x); y.kind = 'movie'; return y; });
  },
  vodInfo: async function (item) { return { plot: '', poster: item.poster, year: item.year }; },
  seriesInfo: async function () { return { seasons: [] }; },
  shortEpg: async function (item, limit) { try { return await TL.xmltv.lookup(item, limit); } catch (e) { return []; } },
  liveUrl: function (item) { return item.url; },
  vodUrl: function (item) { return item.url; },
  episodeUrl: function (ep) { return ep.url; }
};
