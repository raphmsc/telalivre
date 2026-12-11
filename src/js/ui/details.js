/*
 * Detalhes de filme ou série: pôster, notas (IMDb/Rotten via OMDb, TMDB), sinopse,
 * botões de reprodução e, para séries, temporadas e episódios.
 */
TL.DetailsScreen = function (item) {
  var U = TL.util, src = TL.app.source;
  var isSeries = item.kind === 'series';
  var el = U.el('div', 'screen');
  el.id = 'details';
  el.innerHTML =
    '<div class="bg"></div><div class="shade"></div>' +
    '<div class="content"><div class="poster"></div><div class="info">' +
    '<div class="title-xl"></div><div class="meta"></div><div class="plot muted">Carregando…</div><div class="extra"></div>' +
    '<div class="btns"></div>' +
    (isSeries ? '<div class="series"><div class="seasons"></div><div class="episodes"></div></div>' : '') +
    '</div></div>';
  var $ = function (s) { return el.querySelector(s); };
  $('.title-xl').textContent = item.title || item.name;
  if (item.poster) $('.poster').style.backgroundImage = 'url("' + item.poster + '")';

  var info = {}, meta = {};
  var zone = 'btns';
  var btnIdx = 0, buttons = [];
  var seasonList = null, epList = null, seasons = [];
  var progKey = item.kind + ':' + item.id;

  function renderMeta() {
    var b = '';
    var year = meta.year || info.year || item.year;
    if (meta.cert) b += '<span class="badge cert c' + meta.cert + '">' + (meta.cert === 'L' ? 'L' : meta.cert) + '</span>';
    if (TL.store.isWatched(item)) b += '<span class="badge seen">✓ Assistido</span>';
    if (year) b += '<span class="badge">' + U.esc(year) + '</span>';
    if (meta.imdbRating) b += '<span class="badge imdb">IMDb ' + U.esc(meta.imdbRating) + '</span>';
    if (meta.rotten) b += '<span class="badge rt">🍅 ' + U.esc(meta.rotten) + '</span>';
    if (!meta.imdbRating && meta.tmdbRating) b += '<span class="badge">TMDB ' + (Math.round(meta.tmdbRating * 10) / 10) + '</span>';
    if (!meta.imdbRating && !meta.tmdbRating && item.rating) b += '<span class="badge">★ ' + (Math.round(item.rating * 10) / 10) + '</span>';
    var genre = meta.genre || info.genre;
    if (genre) b += '<span class="badge">' + U.esc(genre) + '</span>';
    if (info.duration) b += '<span class="badge">' + U.esc(info.duration) + '</span>';
    $('.meta').innerHTML = b;
    $('.plot').textContent = meta.plot || info.plot || 'Sem sinopse disponível.';
    $('.plot').classList.remove('muted');
    var ex = [];
    if (info.director) ex.push('Direção: ' + info.director);
    if (info.cast) ex.push('Elenco: ' + info.cast);
    $('.extra').textContent = ex.join('   ·   ');
    var poster = meta.poster || info.poster || item.poster;
    if (poster) $('.poster').style.backgroundImage = 'url("' + poster + '")';
    var bg = meta.backdrop || info.backdrop;
    if (bg) $('.bg').style.backgroundImage = 'url("' + bg + '")';
  }

  // Série: episódio onde parou (ou o seguinte, se terminou), a partir do registro salvo pelo player
  function pad(n) { return n < 10 ? '0' + n : '' + n; }
  function continueTarget() {
    var le = TL.store.get('lastEp', {})[item.id];
    if (!le) return null;
    for (var s = 0; s < seasons.length; s++) {
      var eps = seasons[s].episodes;
      for (var i = 0; i < eps.length; i++) {
        if (eps[i].id !== le.id) continue;
        if (!le.dur || le.pos < le.dur * 0.95) return { eps: eps, i: i, pos: le.pos || 0 };
        if (i + 1 < eps.length) return { eps: eps, i: i + 1, pos: 0 };
        if (seasons[s + 1] && seasons[s + 1].episodes.length) return { eps: seasons[s + 1].episodes, i: 0, pos: 0 };
        return null;   // viu tudo
      }
    }
    return null;
  }

  // Favorito vale para todas as versões do título
  var allKeys = TL.store.keysOf(item);
  function isFav() { return allKeys.some(function (k) { return TL.store.isFav(k); }); }
  function toggleFav() {
    var on = !isFav();
    allKeys.forEach(function (k) { if (TL.store.isFav(k)) TL.store.toggleFav(k); });
    if (on) TL.store.toggleFav(item.kind + ':' + item.id);
    return on;
  }

  // Versões (dublado/legendado/4K…): troca e lembra a preferência do perfil
  function versionMenu() {
    TL.ui.menu('Versão', item.versions.map(function (v) {
      var vi = U.verInfo(v.name), p = TL.store.progress(v.kind + ':' + v.id);
      return { label: (v.id === item.id ? '●  ' : '    ') + vi.label, sub: v.name + (p ? ' · parou em ' + U.fmtTime(p.pos) : ''), action: function () {
        TL.store.set('verPref', { lang: vi.lang, q: vi.q });
        if (v.id === item.id) return;
        var next = Object.assign({}, v); next.versions = item.versions;
        TL.ui.pop(); TL.ui.push(new TL.DetailsScreen(next));
      } };
    }), { subtitle: 'A escolha fica salva para os próximos títulos' });
  }

  // Tirar de "Continuar assistindo" (filme: apaga o progresso; série: o episódio em andamento)
  function inContinue() { return isSeries ? !!TL.store.get('lastEp', {})[item.id] : !!TL.store.progress(progKey); }
  function removeContinue() {
    if (isSeries) {
      var le = TL.store.get('lastEp', {}), e = le[item.id];
      if (e) { var p = TL.store.get('prog', {}); delete p['episode:' + e.id]; TL.store.set('prog', p); }
      delete le[item.id]; TL.store.set('lastEp', le);
    } else { var pr = TL.store.get('prog', {}); delete pr[progKey]; TL.store.set('prog', pr); }
    TL.toast('Removido de Continuar assistindo');
    btnIdx = 0; renderButtons();
  }

  // Classificação acima da idade do perfil: pede o PIN dos pais
  async function allowed() {
    if (TL.profile.tier() === 'adult') return true;
    if (metaP) await metaP;
    if (TL.profile.certOk(meta.cert)) return true;
    return TL.profile.askPin('Classificação ' + meta.cert + ' anos');
  }
  var metaP = null;

  function renderButtons() {
    buttons = [];
    if (!isSeries) {
      var p = TL.store.progress(progKey);
      if (p) buttons.push({ label: '▶  Continuar de ' + U.fmtTime(p.pos), act: function () { play(p.pos); } });
      buttons.push({ label: p ? '↺  Do início' : '▶  Assistir', act: function () { play(0); } });
    } else {
      var c = continueTarget();
      if (c) {
        var ep = c.eps[c.i];
        buttons.push({ label: '▶  Continuar S' + pad(ep.season) + '·E' + pad(ep.num) + (c.pos > 30000 ? ' · ' + U.fmtTime(c.pos) : ''), act: function () { playEpisode(c.eps, c.i, c.pos); } });
      }
      buttons.push({ label: c ? '☰  Episódios' : '▶  Assistir', act: function () { if (seasons.length) { zone = 'eps'; focusDraw(); } } });
    }
    if (item.versions) buttons.push({ label: '⇄  ' + U.verInfo(item.name).label, act: versionMenu });
    buttons.push({ label: isFav() ? '★  Favorito' : '☆  Favoritar', act: function () {
      var on = toggleFav();
      TL.toast(on ? '★ Adicionado aos favoritos (aparece no Início)' : 'Removido dos favoritos');
      renderButtons();
    } });
    if (inContinue()) buttons.push({ label: '✕  Tirar de Continuar', act: removeContinue });
    $('.btns').innerHTML = buttons.map(function (b) { return '<span class="btn">' + U.esc(b.label) + '</span>'; }).join('');
    btnIdx = U.clamp(btnIdx, 0, buttons.length - 1);
    focusDraw();
  }

  function focusDraw() {
    var bs = $('.btns').children;
    for (var i = 0; i < bs.length; i++) bs[i].classList.toggle('focus', zone === 'btns' && i === btnIdx);
    if (seasonList) {
      $('.seasons').classList.toggle('active', zone === 'seasons');
      $('.episodes').classList.toggle('active', zone === 'eps');
    }
  }

  async function play(startMs) {
    if (!(await allowed())) return;
    TL.ui.push(new TL.PlayerScreen({
      type: 'movie', item: item, url: src.vodUrl(item, info.ext), startMs: startMs,
      meta: { imdbId: meta.imdbId, tmdbId: meta.tmdbId || info.tmdbId, title: item.title, year: meta.year || item.year }
    }));
  }

  async function playEpisode(eps, i, startMs) {
    if (!(await allowed())) return;
    var ep = eps[i];
    var p = TL.store.progress('episode:' + ep.id);
    TL.ui.push(new TL.PlayerScreen({
      type: 'episode', item: ep, list: eps, index: i, series: item,
      lastSeason: seasons.length > 0 && eps === seasons[seasons.length - 1].episodes,   // para marcar a série como assistida
      url: src.episodeUrl(ep), startMs: startMs != null ? startMs : (p ? p.pos : 0),
      meta: { parentImdbId: meta.imdbId, parentTmdbId: meta.tmdbId || info.tmdbId, seriesTitle: item.title }
    }));
  }

  async function load() {
    try {
      info = isSeries ? await src.seriesInfo(item) : await src.vodInfo(item);
    } catch (e) { info = {}; TL.toast('Não foi possível carregar os detalhes'); }
    renderMeta();
    if (isSeries) buildSeries();   // antes dos botões: o "Continuar" precisa das temporadas
    renderButtons();
    if (TL.meta.enabled()) {
      var q = { kind: item.kind, title: item.title || item.name, year: info.year || item.year, tmdbId: info.tmdbId || item.tmdbId };
      metaP = TL.meta.lookup(q);
      meta = await metaP || {};
      renderMeta();
    }
  }

  function buildSeries() {
    seasons = info.seasons || [];
    if (!seasons.length) return;
    seasonList = new TL.ui.VList($('.seasons'), {
      rowH: 76,
      render: function (s, row) { row.innerHTML = '<span class="txt">Temporada ' + s.num + '</span>'; },
      onFocus: function (s) { epList.setItems(s.episodes); },
      onSelect: function () { zone = 'eps'; focusDraw(); }
    });
    epList = new TL.ui.VList($('.episodes'), {
      rowH: 76,
      render: function (ep, row) {
        var p = TL.store.progress('episode:' + ep.id);
        row.innerHTML = '<span class="num">' + U.esc(ep.num) + '</span><span class="txt">' + U.esc(ep.title) +
          (p ? ' <span class="muted">· ' + U.fmtTime(p.pos) + '</span>' : '') + '</span>';
      },
      onSelect: function (ep, i) { playEpisode(seasonList.current().episodes, i); }
    });
    seasonList.setItems(seasons);
    focusDraw();
  }

  load();

  return {
    el: el,
    onShow: function () { renderButtons(); if (epList) epList.redrawItems(); },
    onKey: function (a) {
      if (a === 'back') return false;
      if (zone === 'btns') {
        if (a === 'left') { if (btnIdx > 0) { btnIdx--; focusDraw(); } return true; }
        if (a === 'right') { if (btnIdx < buttons.length - 1) { btnIdx++; focusDraw(); } return true; }
        if (a === 'enter') { if (buttons[btnIdx]) buttons[btnIdx].act(); return true; }
        if (a === 'down' && seasonList) { zone = 'seasons'; focusDraw(); return true; }
        return true;
      }
      if (zone === 'seasons') {
        if (a === 'right') { zone = 'eps'; focusDraw(); return true; }
        if (a === 'up' && seasonList.index === 0) { zone = 'btns'; focusDraw(); return true; }
        seasonList.onKey(a); return true;
      }
      if (zone === 'eps') {
        if (a === 'left') { zone = 'seasons'; focusDraw(); return true; }
        if (a === 'up' && epList.index === 0) { zone = 'btns'; focusDraw(); return true; }
        epList.onKey(a); return true;
      }
      return false;
    }
  };
};
