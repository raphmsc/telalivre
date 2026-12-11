/*
 * Guia de programação: categorias (coluna à esquerda) · canais (linhas) × horários (2 h visíveis).
 * Categorias: ↑↓ escolhe (a grade troca sozinha), → ou OK entra na grade.
 * Grade: ↑↓ canal · ←→ programa anterior/próximo (a janela anda junto; ← no começo volta às categorias)
 *        OK assiste o canal (programa futuro: lembrete) · Voltar volta às categorias.
 * A programação de cada canal é pedida só quando a linha aparece na tela.
 */
TL.GuideScreen = function (startCatId) {
  var U = TL.util, src = TL.app.source;
  var PX = 10, WIN = 120, ROWS = 8, ROWH = 88, X0 = 320, LEFT = 380;   // 10 px por minuto; 120 min na tela
  var MIN = 60000, HALF = 30 * MIN;
  var el = U.el('div', 'screen');
  el.id = 'guide';
  el.innerHTML = '<div class="ginfo"><div class="gc"></div><div class="gt"></div><div class="gw"></div><div class="gd"></div></div>' +
    '<div class="gcats"></div><div class="ghead"></div><div class="grows"></div><div class="gnow"></div>';
  var $ = function (s) { return el.querySelector(s); };

  var zone = 'grid';
  var cat = null, channels = [], catToken = 0;
  var data = {};                     // id do canal -> [programas] | 'loading'
  var r = 0, first = 0;
  var floorNow = function () { return Math.floor(Date.now() / HALF) * HALF; };
  var winStart = floorNow();
  var focusT = Date.now();           // instante "mirado" pelo foco (mantém a coluna ao trocar de canal)

  var catList = new TL.ui.VList($('.gcats'), {
    rowH: 76,
    render: function (c, row) { row.innerHTML = '<span class="txt">' + U.esc(c.name) + '</span>'; },
    onFocus: U.debounce(function (c) { if (c !== cat) openCat(c); }, 350),
    onSelect: function () { if (channels.length) setZone('grid'); }
  });

  function setZone(z) { zone = z; $('.gcats').classList.toggle('active', z === 'cats'); draw(); }

  async function openCat(c) {
    var t = ++catToken;
    cat = c; channels = []; r = 0; first = 0;
    draw();
    var list = [];
    try { list = await TL.app.liveList(c.id); } catch (e) { TL.toast('Erro ao carregar canais: ' + e.message); }
    if (t !== catToken) return;
    channels = list;
    load(); draw();
  }

  function progsOf(ch) { var d = data[ch.id]; return d && d !== 'loading' ? d : []; }
  function progAt(ch, t) {
    var ps = progsOf(ch);
    for (var i = 0; i < ps.length; i++) if (ps[i].start <= t && ps[i].end > t) return ps[i];
    return null;
  }

  function load() {
    for (var i = first; i < Math.min(channels.length, first + ROWS); i++) {
      (function (ch) {
        if (data[ch.id]) return;
        data[ch.id] = 'loading';
        src.shortEpg(ch, 12).then(function (p) { data[ch.id] = p || []; draw(); }, function () { data[ch.id] = []; draw(); });
      })(channels[i]);
    }
  }

  // Lembretes (por perfil): canal + início do programa
  function rkey(ch, p) { return ch.id + '@' + p.start; }
  function reminded(ch, p) { return TL.store.get('remind', []).some(function (r) { return r.key === rkey(ch, p); }); }
  function toggleRemind(ch, p) {
    var l = TL.store.get('remind', []), k = rkey(ch, p);
    if (reminded(ch, p)) { l = l.filter(function (r) { return r.key !== k; }); TL.toast('Lembrete cancelado'); }
    else {
      l.push({ key: k, title: p.title, start: p.start, ch: { id: ch.id, name: ch.name, catId: ch.catId } });
      TL.toast('🔔 Aviso às ' + U.fmtClock(new Date(p.start)) + ': ' + p.title, 4000);
    }
    TL.store.set('remind', l);
    draw();
  }

  function x(t) { return X0 + Math.round((t - winStart) / MIN * PX); }

  function draw() {
    var winEnd = winStart + WIN * MIN, now = Date.now(), inGrid = zone === 'grid';
    var h = '';
    for (var t = winStart; t < winEnd; t += HALF) h += '<span style="left:' + x(t) + 'px">' + U.fmtClock(new Date(t)) + '</span>';
    $('.ghead').innerHTML = h;
    var nowEl = $('.gnow');
    nowEl.style.display = now >= winStart && now < winEnd ? '' : 'none';
    nowEl.style.left = (LEFT + x(now)) + 'px';

    var ch = channels[r], fp = ch ? progAt(ch, focusT) : null;
    var rows = '';
    if (!channels.length) rows = '<div class="gempty">' + (cat ? 'Carregando ' + U.esc(cat.name) + '…' : '') + '</div>';
    for (var i = first; i < Math.min(channels.length, first + ROWS); i++) {
      var c = channels[i], top = (i - first) * ROWH, focusRow = inGrid && i === r;
      rows += '<div class="grow" style="top:' + top + 'px"><div class="gch' + (i === r ? ' sel' : '') + '">' +
        (c.num ? '<span class="muted">' + U.esc(c.num) + '</span>  ' : '') + U.esc(c.name) + '</div>';
      var ps = progsOf(c).filter(function (p) { return p.end > winStart && p.start < winEnd; });
      if (!ps.length) {
        rows += '<div class="gp' + (focusRow ? ' focus' : '') + '" style="left:' + X0 + 'px;width:' + (WIN * PX - 6) + 'px">' +
          (data[c.id] === 'loading' ? 'Carregando…' : 'Sem programação') + '</div>';
      }
      ps.forEach(function (p) {
        var l = Math.max(x(p.start), X0), w = Math.min(x(p.end), X0 + WIN * PX) - l - 6;
        rows += '<div class="gp' + (p.start <= now && p.end > now ? ' now' : '') + (focusRow && p === fp ? ' focus' : '') +
          '" style="left:' + l + 'px;width:' + Math.max(w, 4) + 'px">' + (reminded(c, p) ? '🔔 ' : '') + U.esc(p.title) + '</div>';
      });
      rows += '</div>';
    }
    $('.grows').innerHTML = rows;

    $('.gc').textContent = (cat ? cat.name : '') + (ch ? '  ·  ' + (r + 1) + '/' + channels.length + '  ·  ' + ch.name : '');
    $('.gt').textContent = fp ? fp.title : (ch ? (data[ch.id] === 'loading' ? 'Carregando…' : 'Sem programação') : '');
    $('.gw').textContent = fp ? U.fmtClock(new Date(fp.start)) + ' – ' + U.fmtClock(new Date(fp.end)) + (fp.start <= now && fp.end > now ? '   ·   no ar agora' : '') : '';
    $('.gd').textContent = fp ? fp.desc || '' : (zone === 'cats' ? '↑↓ escolher categoria  ·  → ou OK ver os canais' : '');
  }

  function showWindowFor(p) {
    var winEnd = winStart + WIN * MIN;
    if (p.start < winStart) winStart = Math.max(floorNow(), Math.floor(p.start / HALF) * HALF);
    else if (p.start >= winEnd - HALF) winStart = Math.floor(p.start / HALF) * HALF - HALF;
  }

  function move(dir) {
    var ch = channels[r], fp = progAt(ch, focusT), ps = progsOf(ch);
    var target = null;
    if (fp) {
      var i = ps.indexOf(fp) + dir;
      if (i >= 0 && i < ps.length) target = ps[i];
    }
    if (target && target.end > Date.now()) { focusT = Math.max(target.start, Date.now()); showWindowFor(target); }
    else if (dir < 0 && winStart <= floorNow()) { setZone('cats'); return; }   // já no começo: vai para as categorias
    else {   // sem programa ao lado: só anda a janela (não volta antes de agora)
      winStart = Math.max(floorNow(), winStart + dir * HALF);
      focusT = Math.max(Date.now(), winStart + (dir > 0 ? 0 : HALF - MIN));
    }
    draw();
  }

  function setRow(nr) {
    r = U.clamp(nr, 0, channels.length - 1);
    if (r < first) first = r;
    if (r >= first + ROWS) first = r - ROWS + 1;
    focusT = Math.max(focusT, Date.now());
    load(); draw();
  }

  var clock = setInterval(function () { if (winStart < floorNow()) winStart = floorNow(); draw(); }, 60000);

  // categorias; começa na pedida (ou em "Todos os canais")
  TL.app.liveCats().then(function (cats) {
    var at = cats.length - 1;
    cats.forEach(function (c, i) { if (c.id === (startCatId || '')) at = i; });
    if (startCatId === '__fav') at = 0;
    cat = cats[at];
    catList.setItems(cats);
    catList.setIndex(at);
    openCat(cat);
  }, function (e) { TL.toast('Erro ao carregar categorias: ' + e.message); });
  draw();

  return {
    el: el,
    destroy: function () { clearInterval(clock); },
    onKey: function (a) {
      if (zone === 'cats') {
        if (a === 'back') return false;
        if (a === 'right') { if (channels.length) setZone('grid'); return true; }
        catList.onKey(a);
        return true;
      }
      if (a === 'back') { setZone('cats'); return true; }
      if (!channels.length) { if (a === 'left') setZone('cats'); return true; }
      if (a === 'up') { setRow(r - 1); return true; }
      if (a === 'down') { setRow(r + 1); return true; }
      if (a === 'chup' || a === 'rw') { setRow(r - ROWS); return true; }
      if (a === 'chdown' || a === 'ff') { setRow(r + ROWS); return true; }
      if (a === 'left') { move(-1); return true; }
      if (a === 'right') { move(1); return true; }
      if (a === 'enter') {
        var ch = channels[r], fp = progAt(ch, focusT);
        var watch = function () { TL.ui.push(new TL.PlayerScreen({ type: 'live', item: ch, list: channels, index: r, cat: cat })); };
        if (fp && fp.start > Date.now()) {   // programa futuro: lembrete
          TL.ui.menu(fp.title, [
            { label: reminded(ch, fp) ? '🔕  Cancelar lembrete' : '🔔  Me avisar quando começar', sub: U.fmtClock(new Date(fp.start)) + ' · ' + ch.name, action: function () { toggleRemind(ch, fp); } },
            { label: '▶  Assistir o canal agora', action: watch }
          ]);
        } else watch();
        return true;
      }
      return true;
    }
  };
};
