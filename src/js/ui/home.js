/*
 * Tela principal: menu lateral (seções) · categorias · conteúdo.
 *   Ao vivo  → lista de canais + painel com a programação (EPG)
 *   Filmes / Séries → grade de pôsteres
 */
TL.HomeScreen = function () {
  var U = TL.util, src = TL.app.source;
  var el = U.el('div', 'screen');
  el.id = 'home';
  el.innerHTML =
    '<div class="nav"><div class="logo">Tela<span>Livre</span></div><div class="navlist" style="height:830px"></div></div>' +
    '<div class="cats"><div class="catlist" style="height:1000px"></div></div>' +
    '<div class="main"><div class="head"><div class="h"></div><div class="clock"></div></div>' +
    '<div class="livewrap"><div class="chlist" style="width:640px;height:960px"></div><div class="epgbox"></div></div>' +
    '<div class="grid" style="height:960px"></div><div class="start hidden"></div><div class="center-msg hidden"></div></div>';

  var navEl = el.querySelector('.navlist'), catEl = el.querySelector('.catlist');
  var liveWrap = el.querySelector('.livewrap'), gridEl = el.querySelector('.grid');
  var headEl = el.querySelector('.head .h'), clockEl = el.querySelector('.clock');
  var msgEl = el.querySelector('.center-msg'), epgEl = el.querySelector('.epgbox');
  var startEl = el.querySelector('.start'), catsCol = el.querySelector('.cats');

  var prof = TL.profile.current();
  var SECTIONS = [
    { id: 'start', label: 'Início' }, { id: 'search', label: 'Buscar' }, { id: 'live', label: 'Ao vivo' }, { id: 'guide', label: 'Guia' },
    { id: 'movie', label: 'Filmes' }, { id: 'series', label: 'Séries' }
  ];
  if (TL.profile.tier() !== 'kids') SECTIONS.push({ id: 'settings', label: 'Configurações' });   // criança não mexe nas configurações
  SECTIONS.push({ id: 'profile', label: '👤  ' + prof.name });
  var section = 'live';
  var zone = 'cats';                // nav | cats | items
  var items = [];                   // itens exibidos
  var catToken = 0;
  var lastCatKey = {}, lastCatName = {};   // última categoria por seção
  var itemOk = function () { return true; };   // filtro do perfil (idade/adulto) da seção atual

  // Filtra pelo perfil (inclusive em "Todos", busca e favoritos) e junta as versões de filmes/séries.
  // Adulto é pela categoria: filtrar pelo nome escondia "Adult Swim", "xXx", "Vida Adulta"…
  function forProfile(list) {
    list = list.filter(itemOk);
    return section === 'movie' || section === 'series' ? U.groupVersions(list) : list;
  }

  // categoria da lista de canais exibida (para a lista sobre o vídeo abrir nela)
  function liveCat() { var id = lastCatKey.live; return id && id !== '__search' ? { id: id, name: lastCatName.live } : null; }

  // Guia: todas as categorias, começando pela última aberta em "Ao vivo"
  function openGuide() {
    var id = lastCatKey.live;
    TL.ui.push(new TL.GuideScreen(id && id !== '__search' ? id : ''));
  }

  // Canal: OK assiste; → abre favoritar / catch-up (o controle pode não ter botões coloridos)
  function channelMenu(ch, i) {
    var opts = [
      { label: '▶  Assistir', action: function () { TL.ui.push(new TL.PlayerScreen({ type: 'live', item: ch, list: items, index: i, cat: liveCat() })); } },
      { label: TL.store.isFav(ch.id) ? '★  Remover dos favoritos' : '☆  Adicionar aos favoritos', action: function () {
        var on = TL.store.toggleFav(ch.id); TL.toast(on ? '★ Adicionado aos favoritos' : 'Removido dos favoritos'); chans.redrawItems();
      } }
    ];
    if (ch.catchup && src.catchupList) opts.push({ label: '⟲  Programas anteriores (catch-up)', action: function () { TL.PlayerScreen.catchupMenu(ch); } });
    TL.ui.menu(ch.name, opts);
  }

  /* ---- listas ---- */
  var nav = new TL.ui.VList(navEl, {
    rowH: 90,
    render: function (it, row) { row.innerHTML = '<span class="txt">' + U.esc(it.label) + '</span>'; },
    onSelect: function (it) {
      if (it.id === 'settings') { TL.profile.askPin('Configurações').then(function (ok) { if (ok) TL.ui.push(new TL.SettingsScreen()); }); return; }
      if (it.id === 'profile') { TL.ui.push(new TL.ProfilesScreen(false)); return; }
      if (it.id === 'search') { searchAll(); return; }
      if (it.id === 'guide') { openGuide(); return; }
      setSection(it.id, true);
    }
  });
  nav.setItems(SECTIONS);

  var cats = new TL.ui.VList(catEl, {
    rowH: 76,
    render: function (it, row) { row.innerHTML = '<span class="txt">' + U.esc(it.name) + '</span>'; },
    onFocus: U.debounce(function (it) { if (zone === 'cats') openCategory(it, false); }, 450),
    onSelect: function (it) { openCategory(it, true); }
  });

  var chans = new TL.ui.VList(el.querySelector('.chlist'), {
    rowH: 88,
    render: function (it, row) {
      row.innerHTML = '<span class="num">' + U.esc(it.num || '') + '</span>' +
        (it.logo ? '<img class="logo">' : '<span class="logo"></span>') +
        '<span class="txt">' + U.esc(it.name) + '</span>' + (TL.store.isFav(it.id) ? '<span class="star">★</span>' : '');
      // onerror pelo JS: a CSP do Tizen bloqueia onerror="" no HTML
      var img = row.querySelector('img');
      if (img) { img.onerror = function () { this.style.visibility = 'hidden'; }; img.src = it.logo; }
    },
    onFocus: U.debounce(function (it) { showEpg(it); }, 300),
    onSelect: function (it, i) { TL.ui.push(new TL.PlayerScreen({ type: 'live', item: it, list: items, index: i, cat: liveCat() })); }
  });

  var grid = new TL.ui.VGrid(gridEl, {
    cols: 4, cardW: 260, cardH: 390, gapX: 22, gapY: 26,
    render: function (it, card) {
      var p = TL.store.progressOf(it);
      card.innerHTML = '<div class="ph">' + U.esc(it.title || it.name) + '</div>' +
        (it.poster ? '<img>' : '') +
        (TL.store.isWatched(it) ? '<div class="seen">✓</div>' : '') +
        (it.versions ? '<div class="vers">' + it.versions.length + ' versões</div>' : '') +
        (it.rating ? '<div class="rate">★ ' + (Math.round(it.rating * 10) / 10) + '</div>' : '') +
        '<div class="cap">' + U.esc(it.title || it.name) + (it.year ? ' (' + it.year + ')' : '') + '</div>' +
        (p && p.dur ? '<div class="prog" style="width:' + Math.round(p.pos / p.dur * 100) + '%"></div>' : '');
      var img = card.querySelector('img');
      if (img) { img.onerror = function () { if (this.parentNode) this.parentNode.removeChild(this); }; img.src = it.poster; }
    },
    onSelect: function (it) {
      if (it.kind === 'series') TL.ui.push(new TL.DetailsScreen(it));
      else TL.ui.push(new TL.DetailsScreen(it));
    }
  });

  /* ---- foco entre zonas ---- */
  function setZone(z) {
    zone = z;
    navEl.classList.toggle('active', z === 'nav');
    catEl.classList.toggle('active', z === 'cats');
    var main = section === 'start' ? startEl : section === 'live' ? el.querySelector('.chlist') : gridEl;
    main.classList.toggle('active', z === 'items');
  }

  function showMsg(t) { msgEl.textContent = t || ''; msgEl.classList.toggle('hidden', !t); }

  /* ---- seções e categorias ---- */
  async function setSection(id, focusCats) {
    section = id;
    nav.setSelected(SECTIONS.map(function (s) { return s.id; }).indexOf(id));
    el.classList.toggle('start-on', id === 'start');
    catsCol.classList.toggle('hidden', id === 'start');
    startEl.classList.toggle('hidden', id !== 'start');
    if (id === 'start') {
      liveWrap.classList.add('hidden'); gridEl.classList.add('hidden'); showMsg('');
      headEl.textContent = 'Início';
      startView.build();
      if (focusCats) setZone('items');
      return;
    }
    liveWrap.classList.toggle('hidden', id !== 'live');
    gridEl.classList.toggle('hidden', id === 'live');
    items = [];
    chans.setItems([]); grid.setItems([]);
    headEl.textContent = '';
    showMsg('Carregando categorias…');
    var list = [];
    try {
      list = await TL.profile.cats(id);
      itemOk = await TL.profile.itemFilter(id);
    } catch (e) { showMsg('Erro ao carregar: ' + e.message); return; }
    if (!TL.profile.adultOpen()) list = list.map(function (c) { return TL.util.isAdultCat(c.name) ? { id: c.id, name: '🔒  ' + c.name, adult: true } : c; });
    var extra = [{ id: '__search', name: '🔍  Buscar' }];
    if (id === 'live') extra.push({ id: '__fav', name: '★  Favoritos' });
    if (id !== 'live') extra.push({ id: '__continue', name: '▶  Continuar assistindo' });
    var all = extra.concat(list).concat([{ id: '', name: 'Todos' }]);
    cats.setItems(all);
    var remember = lastCatKey[id];
    var idx = extra.length;
    if (remember != null) all.forEach(function (c, i) { if (c.id === remember) idx = i; });
    cats.setIndex(Math.min(idx, all.length - 1));
    if (focusCats) setZone('cats');
    openCategory(cats.current(), false);
  }

  async function loadAll() {
    if (section === 'live') return src.live('');
    if (section === 'movie') return src.vod('');
    return src.series('');
  }

  async function openCategory(cat, focusItems) {
    if (!cat) return;
    var token = ++catToken;
    if (cat.id === '__search') {
      if (!focusItems) { headEl.textContent = 'Buscar'; showMsg('Pressione OK para digitar o que procura'); chans.setItems([]); grid.setItems([]); return; }
      var q = await TL.ui.prompt('Buscar em ' + (section === 'live' ? 'canais' : section === 'movie' ? 'filmes' : 'séries'), '');
      if (!q) return;
      showMsg('Buscando…');
      var all = await loadAll();
      var nq = U.norm(q).split(/\s+/);
      var found = all.filter(function (x) {
        var n = U.norm(x.name);
        return nq.every(function (w) { return n.indexOf(w) >= 0; });
      });
      if (token !== catToken) return;
      setItems(found, 'Busca: "' + q + '"', true);
      return;
    }
    if (cat.adult || (TL.util.isAdultCat(cat.name) && !TL.profile.adultOpen())) {   // categoria adulta: pede o PIN dos pais
      if (!focusItems) { headEl.textContent = cat.name; showMsg('Conteúdo protegido: pressione OK e digite o PIN'); chans.setItems([]); grid.setItems([]); return; }
      if (!(await TL.profile.unlockAdult())) return;
      itemOk = await TL.profile.itemFilter(section);
    }
    lastCatKey[section] = cat.id;
    lastCatName[section] = cat.name;
    headEl.textContent = cat.name;
    showMsg('Carregando…');
    var list = [];
    try {
      if (cat.id === '__fav') {
        var favs = TL.store.favs();
        list = (await src.live('')).filter(function (x) { return favs.indexOf(x.id) >= 0; });
      } else if (cat.id === '__continue') {
        list = (await loadAll()).filter(function (x) { return TL.store.progress(x.kind + ':' + x.id); });
      } else if (section === 'live') list = await src.live(cat.id);
      else if (section === 'movie') list = await src.vod(cat.id);
      else list = await src.series(cat.id);
    } catch (e) { if (token === catToken) showMsg('Erro: ' + e.message); return; }
    if (token !== catToken) return;
    setItems(list, cat.name, focusItems);
  }

  function setItems(list, title, focusItems) {
    list = forProfile(list);
    items = list;
    headEl.textContent = title + '  ·  ' + list.length;
    showMsg(list.length ? '' : 'Nada por aqui');
    if (section === 'live') chans.setItems(list); else grid.setItems(list);
    if (focusItems && list.length) setZone('items');
  }

  /* ---- EPG do canal focado ---- */
  var epgToken = 0;
  async function showEpg(ch) {
    if (!ch) return;
    var t = ++epgToken;
    epgEl.innerHTML = '<div class="ch">' + U.esc(ch.name) + '</div><div class="muted">Carregando programação…</div>';
    var progs = await src.shortEpg(ch, 4);
    if (t !== epgToken) return;
    var html = '<div class="ch">' + U.esc(ch.name) + '</div>';
    if (!progs.length) html += '<div class="muted">Sem programação disponível</div>';
    var now = Date.now();
    progs.forEach(function (p, i) {
      var pct = p.end > p.start ? U.clamp((now - p.start) / (p.end - p.start), 0, 1) : 0;
      html += '<div class="now">' + (i === 0 ? 'Agora' : 'A seguir') + ' · ' + U.fmtClock(new Date(p.start)) + '–' + U.fmtClock(new Date(p.end)) + '</div>' +
        '<div class="pt">' + U.esc(p.title) + '</div>' +
        (i === 0 ? '<div class="bar"><div style="width:' + Math.round(pct * 100) + '%"></div></div><div class="pd" style="margin-top:14px">' + U.esc(p.desc) + '</div>' : '');
    });
    html += '<div class="muted" style="margin-top:40px;font-size:22px">OK: assistir · →: favoritar e mais opções</div>';
    epgEl.innerHTML = html;
  }

  /* ---- relógio ---- */
  function tick() { clockEl.textContent = U.fmtClock(new Date()); }
  var clockTimer = setInterval(tick, 15000); tick();

  // Início: OK no canal favorito toca (↑↓ trocam entre os favoritos); filme/série abre os detalhes
  var startView = new TL.StartView(startEl, function (row, it) {
    if (row.type === 'live') TL.app.playLive(it, row.items, row.title === 'Canais favoritos' ? { id: '__fav', name: '★  Favoritos' } : null);
    else TL.ui.push(new TL.DetailsScreen(it));
  });

  // Busca única (canais, filmes e séries), mostrada no Início
  async function searchAll() {
    var q = await TL.ui.prompt('Buscar canais, filmes e séries', '');
    if (!q) return;
    await setSection('start', false);
    headEl.textContent = 'Busca: ' + q + '   (Voltar: Início)';
    startView.search(q);
    setZone('items');
  }

  setSection('start', true);

  return {
    el: el,
    onShow: function () { if (section === 'start') { if (!startView.inSearch()) startView.build(); } else if (section !== 'live') grid.redrawItems(); else chans.redrawItems(); },
    destroy: function () { clearInterval(clockTimer); },
    onKey: function (a) {
      if (a.indexOf('digit') === 0) { TL.app.numberKey(a.slice(5)); return true; }   // número do canal
      if (zone === 'nav') {
        if (a === 'right') { setZone(section === 'start' ? 'items' : 'cats'); return true; }
        if (a === 'back') return false;
        return nav.onKey(a);
      }
      if (zone === 'cats') {
        if (a === 'left') { setZone('nav'); nav.setIndex(SECTIONS.map(function (s) { return s.id; }).indexOf(section)); return true; }
        if (a === 'right') { if (items.length) setZone('items'); return true; }
        if (a === 'back') { setZone('nav'); return true; }
        return cats.onKey(a);
      }
      // zona de itens
      if (section === 'start') {
        if (a === 'back' && startView.inSearch()) { headEl.textContent = 'Início'; startView.build(); return true; }
        if (a === 'back' || (!startView.onKey(a) && a === 'left')) setZone('nav');
        return true;
      }
      if (a === 'back') { setZone('cats'); return true; }
      if (section === 'live') {
        if (a === 'left') { setZone('cats'); return true; }
        if (a === 'red' || a === 'green') {
          var ch = chans.current();
          if (ch) { var on = TL.store.toggleFav(ch.id); TL.toast(on ? '★ Adicionado aos favoritos' : 'Removido dos favoritos'); chans.redrawItems(); }
          return true;
        }
        if (a === 'right') { if (chans.current()) channelMenu(chans.current(), chans.index); return true; }
        return chans.onKey(a);
      }
      if (!grid.onKey(a) && a === 'left') { setZone('cats'); }
      return true;
    }
  };
};
