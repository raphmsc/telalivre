/*
 * Fonte de demonstração: dados fictícios + vídeos de teste públicos.
 * Serve para testar a interface no navegador ou na TV sem um provedor.
 */
TL.DemoSource = function () {
  this.type = 'demo';
  var self = this;
  this._live = [];
  this._vod = [];
  this._series = [];
  var liveCats = ['Notícias', 'Esportes', 'Filmes 24h', 'Infantil', 'Documentários'];
  var hls = [
    'https://test-streams.mux.dev/x36xhzz/x36xhzz.m3u8',
    'https://devstreaming-cdn.apple.com/videos/streaming/examples/img_bipbop_adv_example_fmp4/master.m3u8'
  ];
  var n = 1;
  liveCats.forEach(function (c, ci) {
    for (var i = 0; i < 12; i++) {
      self._live.push({
        kind: 'live', id: 'l' + n, num: n, name: c + ' ' + (i + 1) + (i % 3 === 0 ? ' HD' : ''),
        logo: '', epgId: '', catId: String(ci + 1), url: hls[n % hls.length]
      });
      n++;
    }
  });
  this._liveCats = liveCats.map(function (c, i) { return { id: String(i + 1), name: c }; });

  var films = [
    ['Big Buck Bunny', 2008, 7.2, 'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/BigBuckBunny.mp4'],
    ['Sintel', 2010, 7.4, 'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/Sintel.mp4'],
    ['Tears of Steel', 2012, 6.1, 'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/TearsOfSteel.mp4'],
    ['Elephants Dream', 2006, 6.5, 'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ElephantsDream.mp4']
  ];
  var vodCats = ['Lançamentos', 'Animação', 'Ficção'];
  for (var k = 0; k < 36; k++) {
    var f = films[k % films.length];
    this._vod.push({
      kind: 'movie', id: 'v' + k, name: f[0] + (k >= films.length ? ' ' + (Math.floor(k / films.length) + 1) : ''),
      title: f[0], year: f[1], rating: f[2], poster: '', ext: 'mp4', url: f[3], catId: String((k % 3) + 1)
    });
  }
  this._vodCats = vodCats.map(function (c, i) { return { id: String(i + 1), name: c }; });

  for (var s = 0; s < 10; s++) {
    this._series.push({ kind: 'series', id: 's' + s, name: 'Série Exemplo ' + (s + 1), title: 'Série Exemplo ' + (s + 1), poster: '', rating: 7 + (s % 3) / 2, catId: '1' });
  }
};

TL.DemoSource.prototype = {
  login: async function () { return {}; },
  account: function () { return { status: 'Demonstração', expires: '-', maxConnections: '-' }; },
  liveCategories: async function () { return this._liveCats; },
  vodCategories: async function () { return this._vodCats; },
  seriesCategories: async function () { return [{ id: '1', name: 'Todas' }]; },
  live: async function (c) { return c ? this._live.filter(function (x) { return x.catId === c; }) : this._live; },
  vod: async function (c) { return c ? this._vod.filter(function (x) { return x.catId === c; }) : this._vod; },
  series: async function () { return this._series; },
  vodInfo: async function (item) {
    return { plot: 'Filme de demonstração de código aberto da Blender Foundation.', genre: 'Animação', year: item.year, poster: '' };
  },
  seriesInfo: async function () {
    var films = this._vod.slice(0, 4);
    return {
      plot: 'Série fictícia para testar a navegação por temporadas e episódios.',
      seasons: [1, 2].map(function (sn) {
        return {
          num: sn, episodes: films.map(function (f, i) {
            return { kind: 'episode', id: 'e' + sn + i, num: i + 1, season: sn, title: 'Episódio ' + (i + 1), url: f.url, ext: 'mp4', plot: '' };
          })
        };
      })
    };
  },
  shortEpg: async function (item) {
    var now = Date.now(), slot = 3600e3, base = now - (now % slot);
    var names = ['Jornal da Manhã', 'Programa ao Vivo', 'Debate', 'Reprise', 'Especial'];
    return [0, 1, 2].map(function (i) {
      return { title: names[(parseInt(item.id.slice(1), 10) + i) % names.length], desc: '', start: base + i * slot, end: base + (i + 1) * slot };
    });
  },
  liveUrl: function (item) { return item.url; },
  vodUrl: function (item) { return item.url; },
  episodeUrl: function (ep) { return ep.url; }
};
