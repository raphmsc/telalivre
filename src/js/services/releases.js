/*
 * Lançamentos de verdade (não a categoria "Lançamentos" do provedor), pela data no TMDB:
 *   Filmes: data de lançamento digital (BR ou EUA); sem ela, a de cinema no Brasil; sem ela, a original.
 *           Últimos 120 dias, mais novo primeiro.
 *   Séries: data do último episódio exibido (nova temporada ou episódio novo). Últimos 45 dias. Sem novelas, reality e entrevistas.
 * Candidatos: os títulos do provedor adicionados/atualizados mais recentemente (filmes do ano atual ou
 * do anterior). Cada título consultado fica em cache; a lista pronta, por 3 horas.
 */
TL.releases = (function () {
  var T = 'https://api.themoviedb.org/3', DAY = 864e5;
  var running = {};

  function key() { return TL.store.settings().tmdbKey; }
  function iso(t) { return new Date(t).toISOString().slice(0, 10); }

  async function pool(items, n, fn) {
    var i = 0, out = [];
    async function worker() { while (i < items.length) { var k = i++; try { out[k] = await fn(items[k]); } catch (e) { out[k] = null; } } }
    var ws = [];
    for (var j = 0; j < n; j++) ws.push(worker());
    await Promise.all(ws);
    return out;
  }

  function movieDate(d) {
    var res = (d && d.results) || [];
    function of(country, type) {
      var r = res.filter(function (x) { return x.iso_3166_1 === country; })[0];
      if (!r) return null;
      return r.release_dates.filter(function (x) { return x.type === type; }).map(function (x) { return x.release_date.slice(0, 10); }).sort()[0] || null;
    }
    var dig = [of('BR', 4), of('US', 4)].filter(Boolean).sort()[0];
    return dig || of('BR', 3) || null;
  }

  // {date: 'AAAA-MM-DD', label} ou null
  async function movieInfo(x) {
    var ck = 'rel.m.' + TL.util.norm(x.title || x.name) + '.' + (x.year || '');
    var c = TL.store.cacheGet(ck);
    if (c !== null && c !== undefined) return c || null;
    var s = await TL.util.fetchJSON(T + '/search/movie?api_key=' + key() + '&language=pt-BR&query=' + encodeURIComponent(x.title || x.name) + (x.year ? '&year=' + x.year : ''));
    var r = s.results && s.results[0], out = 0;
    if (r) {
      var rd = await TL.util.fetchJSON(T + '/movie/' + r.id + '/release_dates?api_key=' + key());
      var date = movieDate(rd) || r.release_date || '';
      if (date) out = { date: date };
    }
    TL.store.cacheSet(ck, out, 7 * DAY);
    return out || null;
  }

  async function seriesInfo(x) {
    var ck = 'rel5.s.' + TL.util.norm(x.title || x.name) + '.' + (x.year || '');
    var c = TL.store.cacheGet(ck);
    if (c !== null && c !== undefined) return c || null;
    var s = await TL.util.fetchJSON(T + '/search/tv?api_key=' + key() + '&language=pt-BR&query=' + encodeURIComponent(x.title || x.name) + (x.year ? '&first_air_date_year=' + x.year : ''));
    var r = s.results && s.results[0], out = 0;
    if (r) {
      var d = await TL.util.fetchJSON(T + '/tv/' + r.id + '?api_key=' + key() + '&language=pt-BR');
      var e = d.last_episode_to_air;
      var g = (d.genres || []).map(function (x) { return x.id; });
      // novela/reality fora: gênero Soap (10766), Reality (10764) ou Talk (10767) no TMDB, ou temporada com 30+ episódios que não é animação
      var skip = g.indexOf(10766) >= 0 || g.indexOf(10764) >= 0 || g.indexOf(10767) >= 0 || (e && e.episode_number >= 30 && g.indexOf(16) < 0);
      if (e && e.air_date && !skip) {
        out = { date: e.air_date, label: e.episode_number === 1 ? 'Nova T' + e.season_number : 'T' + e.season_number + 'E' + e.episode_number };
      }
    }
    TL.store.cacheSet(ck, out, DAY);   // séries mudam toda semana
    return out || null;
  }

  // items: títulos do provedor já filtrados pelo perfil e agrupados por versão
  var SKIP_GENRE = /soap|reality|novela|talk/i;

  async function compute(kind, items) {
    var now = Date.now(), year = new Date().getFullYear();
    var cand = items.filter(function (x) {
      if (kind === 'series') return !SKIP_GENRE.test(x.genre || '');   // novelas, reality e entrevistas ficam de fora
      return (x.year || 0) >= year - 1;
    })
      .sort(function (a, b) { return (b.added || 0) - (a.added || 0); })
      .slice(0, kind === 'series' ? 100 : 120);
    var infos = await pool(cand, 8, kind === 'series' ? seriesInfo : movieInfo);
    var oldest = iso(now - (kind === 'series' ? 45 : 120) * DAY), today = iso(now);
    var out = [];
    cand.forEach(function (x, i) {
      var inf = infos[i];
      if (!inf || inf.date > today || inf.date < oldest) return;
      out.push({ id: x.id, date: inf.date, label: inf.label || '' });
    });
    out.sort(function (a, b) { return a.date < b.date ? 1 : a.date > b.date ? -1 : 0; });
    return out.slice(0, 40);
  }

  function listKey(kind) { return 'relList5.' + kind + '.' + TL.profile.tier(); }

  // Lista já calculada (ou null); 'fresh' diz se precisa recalcular
  function peek(kind) { return TL.store.cacheGet(listKey(kind)); }

  // Recalcula em segundo plano; resolve com a lista [{id, date, label}]
  function refresh(kind, items) {
    if (!key()) return Promise.resolve(null);
    var k = listKey(kind);
    if (running[k]) return running[k];
    running[k] = compute(kind, items).then(function (l) {
      TL.store.cacheSet(k, l, 3 * 3600e3);
      delete running[k];
      return l;
    }, function (e) { delete running[k]; console.warn('lançamentos', e); return null; });
    return running[k];
  }

  return { peek: peek, refresh: refresh, enabled: function () { return !!key(); }, _movieDate: movieDate };
})();
