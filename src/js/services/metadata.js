/*
 * Metadados: TMDB (sinopse em pt-BR, ID do IMDb) + OMDb (nota IMDb / Rotten Tomatoes).
 * As chaves são do próprio usuário (Configurações). Resultados ficam em cache por 7 dias.
 */
TL.meta = (function () {
  var TMDB = 'https://api.themoviedb.org/3';
  var OMDB = 'https://www.omdbapi.com/';
  var inflight = {};

  function keyFor(item) { return 'meta2.' + item.kind + '.' + (item.tmdbId || TL.util.norm(item.title || item.name) + '.' + (item.year || '')); }

  async function tmdb(item) {
    var key = TL.store.settings().tmdbKey;
    if (!key) return null;
    var type = item.kind === 'series' ? 'tv' : 'movie';
    var id = item.tmdbId;
    if (!id) {
      var q = TMDB + '/search/' + type + '?api_key=' + key + '&language=pt-BR&query=' + encodeURIComponent(item.title || item.name);
      if (item.year) q += (type === 'tv' ? '&first_air_date_year=' : '&year=') + item.year;
      var s = await TL.util.fetchJSON(q);
      if (!s.results || !s.results.length) return null;
      id = s.results[0].id;
    }
    var d = await TL.util.fetchJSON(TMDB + '/' + type + '/' + id + '?api_key=' + key + '&language=pt-BR&append_to_response=external_ids,' + (type === 'tv' ? 'content_ratings' : 'release_dates'));
    return {
      tmdbId: id,
      imdbId: d.imdb_id || (d.external_ids && d.external_ids.imdb_id) || '',
      plot: d.overview || '',
      genre: (d.genres || []).map(function (g) { return g.name; }).join(', '),
      poster: d.poster_path ? 'https://image.tmdb.org/t/p/w342' + d.poster_path : '',
      backdrop: d.backdrop_path ? 'https://image.tmdb.org/t/p/w1280' + d.backdrop_path : '',
      tmdbRating: d.vote_average || 0,
      cert: certBR(d),
      year: ((d.release_date || d.first_air_date || '') + '').slice(0, 4)
    };
  }

  // Classificação indicativa brasileira (L, 10, 12, 14, 16, 18)
  function certBR(d) {
    var c = '';
    ((d.content_ratings && d.content_ratings.results) || []).forEach(function (r) { if (r.iso_3166_1 === 'BR' && r.rating) c = r.rating; });
    ((d.release_dates && d.release_dates.results) || []).forEach(function (r) {
      if (r.iso_3166_1 === 'BR') r.release_dates.forEach(function (x) { if (x.certification && !c) c = x.certification; });
    });
    return /^(L|AL|10|12|14|16|18)$/.test(c) ? (c === 'AL' ? 'L' : c) : '';
  }

  async function omdb(imdbId, item) {
    var key = TL.store.settings().omdbKey;
    if (!key) return null;
    var url = OMDB + '?apikey=' + key + (imdbId ? '&i=' + imdbId : '&t=' + encodeURIComponent(item.title || item.name) + (item.year ? '&y=' + item.year : ''));
    var d = await TL.util.fetchJSON(url);
    if (d.Response === 'False') return null;
    var rt = '';
    (d.Ratings || []).forEach(function (r) { if (r.Source === 'Rotten Tomatoes') rt = r.Value; });
    return {
      imdbId: d.imdbID || imdbId,
      imdbRating: d.imdbRating && d.imdbRating !== 'N/A' ? d.imdbRating : '',
      imdbVotes: d.imdbVotes && d.imdbVotes !== 'N/A' ? d.imdbVotes : '',
      rotten: rt
    };
  }

  // Retorna metadados combinados (ou {} se não houver chaves/encontrar nada)
  async function lookup(item) {
    var k = keyFor(item);
    var cached = TL.store.cacheGet(k);
    if (cached) return cached;
    if (inflight[k]) return inflight[k];
    inflight[k] = (async function () {
      var out = {};
      try {
        var t = await tmdb(item);
        if (t) for (var a in t) out[a] = t[a];
      } catch (e) { console.warn('TMDB', e); }
      try {
        var o = await omdb(out.imdbId, item);
        if (o) for (var b in o) out[b] = o[b];
      } catch (e) { console.warn('OMDb', e); }
      if (Object.keys(out).length) TL.store.cacheSet(k, out);
      delete inflight[k];
      return out;
    })();
    return inflight[k];
  }

  function enabled() { var s = TL.store.settings(); return !!(s.tmdbKey || s.omdbKey); }

  return { lookup: lookup, enabled: enabled };
})();
