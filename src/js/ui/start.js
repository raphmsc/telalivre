/*
 * Início: fileiras horizontais (continuar assistindo, favoritos, lançamentos) e a busca única.
 * ↑↓ troca de fileira · ←→ anda na fileira (← no começo volta ao menu) · OK abre.
 * Imagem de fundo opcional: src/img/inicio.jpg (1920×1080).
 */
TL.StartView = function (el, onOpen) {
  var U = TL.util, src = TL.app.source;
  var POSTER = { w: 200, h: 300, gap: 22 }, CH = { w: 260, h: 150, gap: 22 };
  var WIDTH = 1600;                 // largura útil da fileira
  var rows = [], ri = 0, cis = {}, offs = {}, token = 0;
  var shown = null;                 // cartões da fileira em foco já na tela: {title, off, cards}
  var query = null;                 // busca ativa (null = Início normal)
  var memo = { key: null };

  // Catálogo do perfil: filtrado e com as versões juntas; idx: id de qualquer versão -> item agrupado
  async function catalog() {
    var key = TL.profile.current().id + '|' + TL.profile.tier() + '|' + TL.profile.adultOpen() + '|' + JSON.stringify(TL.store.get('verPref', {}));
    if (memo.key === key) return memo;
    var okM = await TL.profile.itemFilter('movie'), okS = await TL.profile.itemFilter('series'), okL = await TL.profile.itemFilter('live');
    var all = await Promise.all([src.vod(''), src.series(''), src.live('')]);   // baixa as 3 juntas
    var vod = U.groupVersions(all[0].filter(okM));
    var ser = U.groupVersions(all[1].filter(okS));
    var live = all[2].filter(okL);
    var idx = {};
    vod.concat(ser).forEach(function (x) { (x.versions || [x]).forEach(function (v) { idx[v.kind + ':' + v.id] = x; }); });
    memo = { key: key, vod: vod, ser: ser, live: live, idx: idx };
    return memo;
  }

  // o mesmo título, mostrando a versão indicada (a que tem o progresso)
  function asVersion(g, id) {
    if (!g.versions) return g;
    var v = g.versions.filter(function (x) { return x.id === id; })[0] || g;
    var r = Object.assign({}, v); r.versions = g.versions;
    return r;
  }

  async function build() {
    query = null;
    var t = ++token, out = [];
    try {
      var c = await catalog(), favs = TL.store.favs(), tier = TL.profile.tier();
      // Continuar assistindo: filmes com progresso + séries com episódio em andamento
      var cont = [], seen = {}, prog = TL.store.get('prog', {}), le = TL.store.get('lastEp', {});
      Object.keys(prog).forEach(function (k) {
        var g = c.idx[k];
        if (!g || g.kind !== 'movie' || seen[k] || TL.store.isWatched(g)) return;
        (g.versions || [g]).forEach(function (v) { seen['movie:' + v.id] = 1; });
        var p = prog[k];
        cont.push({ it: asVersion(g, k.split(':')[1]), t: p.t, pct: p.dur ? p.pos / p.dur : 0 });
      });
      Object.keys(le).forEach(function (sid) {
        var g = c.idx['series:' + sid], e = le[sid];
        if (!g || seen['series:' + sid] || TL.store.isWatched(g)) return;
        (g.versions || [g]).forEach(function (v) { seen['series:' + v.id] = 1; });
        cont.push({ it: asVersion(g, sid), t: e.t, pct: e.dur ? e.pos / e.dur : 0, label: 'S' + pad(e.season) + '·E' + pad(e.num) });
      });
      cont.sort(function (a, b) { return b.t - a.t; });
      if (cont.length) out.push({ title: 'Continuar assistindo', type: 'poster', items: cont.map(function (x) { return x.it; }), extra: cont });

      var fl = c.live.filter(function (x) { return favs.indexOf(x.id) >= 0; });
      if (fl.length) out.push({ title: 'Canais favoritos', type: 'live', items: fl });
      var favOf = function (list) { return list.filter(function (x) { return TL.store.keysOf(x).some(function (k) { return favs.indexOf(k) >= 0; }); }); };
      var fm = favOf(c.vod), fs = favOf(c.ser);
      if (fm.length) out.push({ title: 'Filmes favoritos', type: 'poster', items: fm });
      if (fs.length) out.push({ title: 'Séries favoritas', type: 'poster', items: fs });

      out.push(releaseRow('movie', 'Lançamentos · Filmes', c));
      out.push(releaseRow('series', 'Lançamentos · Séries', c));
      if (tier === 'kids') {
        var newest = function (l) { return l.slice().sort(function (a, b) { return (b.added || 0) - (a.added || 0); }).slice(0, 40); };
        out.push({ title: 'Novidades · Filmes e desenhos', type: 'poster', items: newest(c.vod) });
        out.push({ title: 'Novidades · Séries', type: 'poster', items: newest(c.ser) });
        if (c.live.length) out.push({ title: 'Canais infantis', type: 'live', items: c.live.slice(0, 40) });
      }
    } catch (e) { if (t === token) el.innerHTML = '<div class="center-msg">Erro ao carregar: ' + U.esc(e.message) + '</div>'; return; }
    if (t !== token) return;
    setRows(out);
  }

  // Fileira de lançamentos: usa a lista já calculada; sem ela, calcula em segundo plano e entra depois
  function releaseRow(kind, title, c) {
    var items = kind === 'movie' ? c.vod : c.ser;
    var row = { title: title, type: 'poster', items: [], extra: [] };
    function fill(list) {
      row.items = []; row.extra = [];
      (list || []).forEach(function (r) {
        var g = c.idx[kind + ':' + r.id];
        if (!g) return;
        row.items.push(g);
        row.extra.push({ label: r.date.slice(8, 10) + '/' + r.date.slice(5, 7) + (r.label ? ' · ' + r.label : '') });
      });
    }
    var have = TL.releases.peek(kind);
    if (have) fill(have);
    else if (!TL.releases.enabled()) {   // sem chave do TMDB: os adicionados por último
      row.title += ' (adicionados recentemente)';
      row.items = items.slice().sort(function (a, b) { return (b.added || 0) - (a.added || 0); }).slice(0, 40);
      row.extra = null;
    } else {
      var t = token;
      TL.releases.refresh(kind, items).then(function (l) {
        if (!l || t !== token || query !== null || !TL.releases.peek(kind)) return;   // sem cache gravado, não reconstrói (evita laço)
        build();
      });
    }
    return row;
  }

  function setRows(out) {
    rows = out.filter(function (r) { return r.items.length; });
    ri = U.clamp(ri, 0, Math.max(0, rows.length - 1));
    draw();
  }

  /* ---- busca única: canais, filmes e séries de uma vez ---- */
  async function search(q) {
    query = q;
    var t = ++token;
    el.innerHTML = '<div class="center-msg">Buscando “' + U.esc(q) + '”…</div>';
    var c = await catalog();
    if (t !== token) return;
    var words = U.norm(q).split(/\s+/).filter(Boolean);
    var hit = function (x) { var n = U.norm(x.title || x.name); return words.every(function (w) { return n.indexOf(w) >= 0; }); };
    var out = [
      { title: 'Canais', type: 'live', items: c.live.filter(hit).slice(0, 60) },
      { title: 'Filmes', type: 'poster', items: c.vod.filter(hit).slice(0, 60) },
      { title: 'Séries', type: 'poster', items: c.ser.filter(hit).slice(0, 60) }
    ];
    ri = 0; cis = {}; offs = {};
    setRows(out);
    if (!rows.length) el.innerHTML = '<div class="center-msg">Nada encontrado para “' + U.esc(q) + '”</div>';
  }

  function pad(n) { return n < 10 ? '0' + n : '' + n; }

  function card(r, it, k) {
    var c = U.el('div', 'card' + (r.type === 'live' ? ' chcard' : ''));
    var sz = r.type === 'live' ? CH : POSTER;
    c.style.width = sz.w + 'px'; c.style.height = sz.h + 'px'; c.style.left = (k * (sz.w + sz.gap) + 8) + 'px'; c.style.top = '8px';
    var name = it.title || it.name, img = r.type === 'live' ? it.logo : it.poster;
    var ex = r.extra ? r.extra[r.items.indexOf(it)] : null;
    var w = r.type !== 'live' && TL.store.isWatched(it);
    c.innerHTML = '<div class="ph">' + U.esc(name) + '</div>' + (img ? '<img>' : '') +
      (w ? '<div class="seen">✓</div>' : '') +
      (it.versions ? '<div class="vers">' + it.versions.length + ' versões</div>' : '') +
      '<div class="cap">' + (ex && ex.label ? '<span class="lbl">' + U.esc(ex.label) + '</span>' : '') + U.esc(name) + '</div>' +
      (ex && ex.pct ? '<div class="prog" style="width:' + Math.round(ex.pct * 100) + '%"></div>' : '');
    var im = c.querySelector('img');
    if (im) { im.onerror = function () { if (this.parentNode) this.parentNode.removeChild(this); }; im.src = img; }
    return c;
  }

  function draw() {
    shown = null;
    el.innerHTML = '';
    if (!rows.length) { el.innerHTML = '<div class="center-msg">' + (query !== null ? '' : 'Carregando…') + '</div>'; return; }
    var y = 0;
    for (var r = ri; r < rows.length && y < 980; r++) {      // fileira com foco sempre no topo
      var row = rows[r], sz = row.type === 'live' ? CH : POSTER;
      var per = Math.floor(WIDTH / (sz.w + sz.gap));
      // foco guardado pelo nome da fileira (pelo número, uma fileira nova herdava a coluna de outra)
      var ci = U.clamp(cis[row.title] || 0, 0, row.items.length - 1), off = offs[row.title] || 0;
      cis[row.title] = ci;
      if (ci < off) off = ci;
      if (ci > off + per - 1) off = ci - per + 1;
      offs[row.title] = off;
      var box = U.el('div', 'srow');
      box.style.top = y + 'px';
      box.innerHTML = '<div class="st">' + U.esc(row.title) + '  <span class="muted">' + row.items.length + '</span></div>';
      var cards = U.el('div', 'vgrid scards');   // o destaque do foco vem de .start.active (zona de itens)
      cards.style.height = (sz.h + 16) + 'px';
      var made = [];
      row.items.slice(off, off + per + 1).forEach(function (it, k) {
        var c = card(row, it, k);
        if (r === ri && off + k === ci) c.classList.add('focus');
        cards.appendChild(c);
        made.push(c);
      });
      if (r === ri) shown = { title: row.title, off: off, per: per, cards: made };
      box.appendChild(cards);
      el.appendChild(box);
      y += sz.h + 16 + 62;
    }
  }

  // ←→ dentro da parte visível só troca o destaque (recriar a tela a cada tecla pesa em TV fraca)
  function move(row, from, to) {
    cis[row.title] = to;
    if (shown && shown.title === row.title && to >= shown.off && to <= shown.off + shown.per - 1) {
      shown.cards[from - shown.off].classList.remove('focus');
      shown.cards[to - shown.off].classList.add('focus');
      return;
    }
    draw();
  }

  return {
    build: build,
    search: search,
    inSearch: function () { return query !== null; },
    resetMemo: function () { memo = { key: null }; },
    onKey: function (a) {
      if (!rows.length) return false;
      var row = rows[ri], ci = cis[row.title] || 0;
      if (a === 'left') { if (ci === 0) return false; move(row, ci, ci - 1); return true; }
      if (a === 'right') { if (ci < row.items.length - 1) move(row, ci, ci + 1); return true; }
      if (a === 'up') { if (ri > 0) { ri--; draw(); } return true; }
      if (a === 'down') { if (ri < rows.length - 1) { ri++; draw(); } return true; }
      if (a === 'enter') { if (row.items[ci]) onOpen(row, row.items[ci], ci); return true; }
      return false;
    }
  };
};
