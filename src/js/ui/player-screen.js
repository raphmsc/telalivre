/*
 * Tela de reprodução.
 * opts: { type: 'live'|'movie'|'episode'|'catchup', item, url?, list?, index?, startMs?, meta?, series? }
 *
 * Teclas (não depende dos botões coloridos; eles continuam funcionando como atalho):
 *   Filme/episódio: OK pausa · ←/→ volta/avança (acelera) · ↓ mostra a linha do tempo e os botões
 *   Ao vivo: ↑/↓ ou CH+/CH- troca de canal · OK ou ←/→ mostra os botões · números digitam o canal
 *   Com os botões em foco: ←/→ escolhe, OK aciona, ↑ ou Voltar sai dos botões
 */
TL.PlayerScreen = function (opts) {
  var U = TL.util, src = TL.app.source;
  var isLive = opts.type === 'live';
  var el = U.el('div', 'screen');
  el.id = 'player';
  el.innerHTML =
    '<div class="subbox"></div>' +
    '<div class="osd-ui">' +
    '  <div class="top"><div class="t"></div><div class="clock"></div></div>' +
    '  <div class="bottom">' +
    '    <div class="epg-now"></div>' +
    '    <div class="prog"><div class="fill"></div></div>' +
    '    <div class="times"><span class="l"></span><span class="r"></span></div>' +
    '    <div class="epg-next"></div>' +
    '    <div class="pbtns"></div>' +
    '    <div class="keys"></div>' +
    '  </div>' +
    '</div>' +
    '<div class="loading hidden"><div class="spinner"></div></div>' +
    '<div class="seekmsg hidden"></div><div class="chnum hidden"></div>';
  var $ = function (s) { return el.querySelector(s); };
  var osd = $('.osd-ui');
  var player = TL.app.player;
  var subs = new TL.subs.Renderer($('.subbox'));
  subs.setSize(TL.store.settings().subSize);

  var cur = opts.item, list = opts.list || [cur], index = opts.index || 0;
  var prev = null;                 // canal anterior (ao vivo)
  var osdTimer = null, uiTimer = null, seekTimer = null;
  var seekAccum = 0, seekStep = 10000, lastSeekKey = 0;
  var state = 'loading', loadingSince = 0, retries = 0, retryTimer = null;
  var lastT = 0, lastMove = 0;     // vigia de imagem parada ao vivo
  var subKey = '';
  var subSource = 'off';     // off | ext | int
  var digits = '', digitTimer = null;
  var epg = [];
  var destroyed = false, hidden = false;
  var btns = [], btnIdx = -1;      // -1 = botões sem foco

  function title() {
    if (opts.type === 'episode') return (opts.series ? (opts.series.title || opts.series.name) + ' · ' : '') + 'T' + cur.season + 'E' + cur.num + ' · ' + cur.title;
    return cur.title || cur.name;
  }

  /* ---- botões da barra ---- */
  function buildButtons() {
    if (isLive) {
      btns = [{ l: '☰  Canais', a: channelsMenu }];
      if (prev) btns.push({ l: '↩  Canal anterior', a: prevChannel });
      btns.push({ l: TL.store.isFav(cur.id) ? '★  Desfavoritar' : '☆  Favoritar', a: toggleFav });
      if (cur.catchup && src.catchupList) btns.push({ l: '⟲  Catch-up', a: function () { TL.PlayerScreen.catchupMenu(cur); } });
      btns.push({ l: 'Legendas', a: subtitleMenu }, { l: 'Áudio', a: audioBtn });
    } else {
      btns = [
        { l: '⏪  10s', a: function () { seekKey(-1); } },
        { l: state === 'paused' ? '▶  Continuar' : '❚❚  Pausar', a: function () { player.toggle(); } },
        { l: '10s  ⏩', a: function () { seekKey(1); } },
        { l: 'Legendas', a: subtitleMenu }, { l: 'Áudio', a: audioBtn }, { l: 'Atraso', a: delayBtn }
      ];
      if (opts.type === 'episode') {
        btns.push({ l: 'Pular abertura', a: introMenu });
        if (index < list.length - 1) btns.push({ l: 'Próximo ep.  ⏭', a: nextEpisode });
      }
    }
    if (btnIdx >= btns.length) btnIdx = btns.length - 1;
    $('.pbtns').innerHTML = btns.map(function (b, i) { return '<span class="pbtn' + (i === btnIdx ? ' focus' : '') + '">' + U.esc(b.l) + '</span>'; }).join('');
    $('.keys').textContent = btnIdx >= 0 ? '←→ escolher  ·  OK confirmar  ·  ↑ sair dos botões'
      : isLive ? '↑↓ trocar canal  ·  OK botões  ·  números: ir para o canal'
      : 'OK pausar  ·  ←→ voltar/avançar  ·  ↓ botões';
  }
  function focusButtons(i) { btnIdx = i; showOsd(8000); }

  /* ---- OSD (informações na tela) ---- */
  function showOsd(ms) {
    osd.classList.remove('off');
    el.classList.add('osd-visible');
    clearTimeout(osdTimer);
    if (ms !== 0) osdTimer = setTimeout(hideOsd, ms || (btnIdx >= 0 ? 8000 : 5000));
    updateUi();
    buildButtons();
  }
  function hideOsd() {
    btnIdx = -1;
    if (state === 'paused') { buildButtons(); return; }
    osd.classList.add('off');
    el.classList.remove('osd-visible');
  }
  function osdVisible() { return !osd.classList.contains('off'); }

  function updateUi() {
    $('.clock').textContent = U.fmtClock(new Date());
    if (isLive) {
      var now = Date.now(), p = epg[0];
      if (p && now > p.end && epg.length > 1) { epg.shift(); p = epg[0]; }
      if (p) {
        $('.epg-now').textContent = p.title;
        $('.fill').style.width = Math.round(U.clamp((now - p.start) / (p.end - p.start), 0, 1) * 100) + '%';
        $('.l').textContent = U.fmtClock(new Date(p.start));
        $('.r').textContent = U.fmtClock(new Date(p.end));
        $('.epg-next').textContent = epg[1] ? 'A seguir: ' + U.fmtClock(new Date(epg[1].start)) + '  ' + epg[1].title : '';
      } else {
        $('.epg-now').textContent = 'Sem programação';
        $('.fill').style.width = '0'; $('.l').textContent = ''; $('.r').textContent = ''; $('.epg-next').textContent = '';
      }
      return;
    }
    var t = player.time() + seekAccum, d = player.duration();
    $('.fill').style.width = d ? Math.round(U.clamp(t / d, 0, 1) * 1000) / 10 + '%' : '0';
    $('.l').textContent = U.fmtTime(t) + (state === 'paused' ? '   ❚❚ Pausado' : '');
    $('.r').textContent = d ? '-' + U.fmtTime(d - t) : '';
  }

  /* ---- abrir mídia ---- */
  function urlFor(it) {
    if (opts.url && it === opts.item) return opts.url;
    if (isLive) return src.liveUrl(it);
    if (it.kind === 'episode') return src.episodeUrl(it);
    return src.vodUrl(it);
  }

  async function open(it, startMs) {
    if (isLive && cur && cur !== it) prev = { item: cur, index: index };
    cur = it;
    btnIdx = -1;   // mídia nova: OK volta a mostrar informações/pausar, não aciona botão
    clearTimeout(retryTimer);
    $('.t').textContent = (isLive && it.num ? it.num + '  ' : '') + title();
    subs.clear(); subSource = 'off';
    subKey = (it.kind || opts.type) + ':' + it.id;
    subs.offset = TL.store.subOffset(subKey);
    player.open(urlFor(it), startMs || 0);
    TL.platform.setScreenSaver(false);
    if (isLive) {
      TL.store.set('lastLive', { id: it.id, catId: it.catId });
      epg = [];
      showOsd();
      var want = it;
      var progs = await src.shortEpg(it, 3);
      if (cur === want) { epg = progs; updateUi(); }
    } else {
      showOsd(4000);
      if (opts.type !== 'catchup') restoreOrAutoSub(it);
    }
  }

  // Ao vivo: reconecta quando o sinal cai ou trava (até 5 tentativas seguidas)
  function reconnect(why) {
    if (!isLive || destroyed || hidden) return false;
    if (retries >= 5) { TL.toast('Não foi possível reconectar (' + why + '). Tente outro canal.', 6000); return true; }
    retries++;
    loadingSince = 0;
    TL.toast('Sinal perdido, reconectando… (' + retries + '/5)', 3000);
    var want = cur;
    clearTimeout(retryTimer);
    retryTimer = setTimeout(function () { if (!destroyed && !hidden && cur === want) player.open(urlFor(cur), 0); }, 1500 * retries);
    return true;
  }

  function saveProg(ended) {
    if (isLive || opts.type === 'catchup' || !cur) return;
    var t = player.time(), d = player.duration();
    if (ended && d) t = d;   // no fim alguns players já zeram o tempo
    if (!(t > 0)) return;
    TL.store.saveProgress((cur.kind || opts.type) + ':' + cur.id, t, d);
    var done = d && t >= d * 0.95;
    if (done && opts.type === 'movie') TL.store.markWatched('movie:' + cur.id);
    if (opts.type === 'episode' && opts.series) {   // último episódio da série: "Continuar S01·E03" e fileira do Início
      var le = TL.store.get('lastEp', {});
      le[opts.series.id] = { id: cur.id, season: cur.season, num: cur.num, pos: t, dur: d, t: Date.now() };
      // terminou o último episódio da última temporada: série assistida, sai de "Continuar"
      if (done && opts.lastSeason && index === list.length - 1) { TL.store.markWatched('series:' + opts.series.id); delete le[opts.series.id]; }
      TL.store.set('lastEp', le);
    }
  }
  // saiu do app (Home, desligou a TV): salva a posição na hora.
  // Voltou: a TV congela o app em vez de fechar; o canal ao vivo caiu nesse meio tempo, então reconecta
  function onVis() {
    if (document.hidden) { saveProg(); return; }
    if (isLive && !destroyed && !hidden) { retries = 0; clearTimeout(retryTimer); player.open(urlFor(cur), 0); }
  }
  document.addEventListener('visibilitychange', onVis);

  function zap(dir) {
    if (list.length < 2) return;
    index = (index + dir + list.length) % list.length;
    retries = 0;
    open(list[index]);
  }

  function prevChannel() {
    if (!prev) return;
    var p = prev, i = list.indexOf(p.item);
    index = i >= 0 ? i : p.index;
    retries = 0;
    open(p.item);
  }

  // Lista de canais sobre o vídeo; ← (ou o primeiro item) volta para as categorias
  var listCat = opts.cat || null;   // categoria da lista atual: {id, name}
  function channelsMenu(chList, cat) {
    chList = chList || list; cat = cat || listCat;
    var pos = chList.indexOf(cur);
    var items = [{ label: '☰  Categorias', sub: cat ? cat.name : '', keep: true, action: function (m) { m.close(); categoriesMenu(cat); } }];
    chList.forEach(function (c, i) {
      items.push({ label: (c.num ? c.num + '   ' : '') + c.name + (TL.store.isFav(c.id) ? '  ★' : ''), action: function () {
        list = chList; listCat = cat; index = i; retries = 0; open(c);   // ↑↓ passam a trocar dentro desta categoria
      } });
    });
    TL.ui.menu(cat ? cat.name : 'Canais', items, { subtitle: chList.length + ' canais  ·  ← categorias', index: pos >= 0 ? pos + 1 : 1, onLeft: function () { categoriesMenu(cat); } });
  }

  async function categoriesMenu(current) {
    var m = TL.ui.menu('Categorias', [{ label: 'Carregando…', keep: true }]);
    try {
      var cats = await TL.app.liveCats(), at = 0;
      cats.forEach(function (c, i) { if (current ? c.id === current.id : c.id === cur.catId) at = i; });
      m.setItems(cats.map(function (c) {
        return { label: c.name, keep: true, action: async function (mm) {
          mm.setSubtitle('Carregando ' + c.name + '…');
          var chs = await TL.app.liveList(c.id);
          if (!chs.length) { mm.setSubtitle(c.name + ': nenhum canal'); return; }
          mm.close();
          channelsMenu(chs, c);
        } };
      }));
      m.setSubtitle(cats.length + ' categorias');
      m.setIndex(at);   // foco na categoria atual
    } catch (e) { m.setItems([{ label: 'Erro: ' + e.message }]); }
  }

  function nextEpisode() {
    if (opts.type !== 'episode' || index >= list.length - 1) return false;
    saveProg();
    index++;
    TL.toast('Próximo episódio: ' + list[index].title);
    var p = TL.store.progress('episode:' + list[index].id);
    open(list[index], p ? p.pos : 0);
    return true;
  }

  // Fim do episódio: contagem de 10 s para o próximo (Voltar ou "Sair" cancela)
  function nextCountdown() {
    var t = 10, chosen = false;
    function sub() { return 'Começa em ' + t + ' s  ·  ' + list[index + 1].title; }
    var m = TL.ui.menu('Próximo episódio', [
      { label: '▶  Assistir agora', keep: true, action: function (mm) { chosen = true; mm.close(); nextEpisode(); } },
      { label: 'Sair', keep: true, action: function (mm) { mm.close(); } }
    ], { subtitle: sub(), onClose: function () { clearInterval(iv); if (!chosen) TL.ui.pop(); } });
    var iv = setInterval(function () {
      t--;
      if (t <= 0) { chosen = true; m.close(); nextEpisode(); } else m.setSubtitle(sub());
    }, 1000);
  }

  // Pular abertura: a duração é escolhida uma vez e fica salva para a série
  function introMenu() {
    var key = 'series:' + (opts.series ? opts.series.id : ''), map = TL.store.get('intro', {}), d = map[key];
    function jump(ms) { player.seek(player.time() + ms); showOsd(); }
    var items = [];
    if (d) items.push({ label: 'Pular ' + U.fmtTime(d), sub: 'Duração salva para esta série', action: function () { jump(d); } });
    [30, 45, 60, 75, 90, 120].forEach(function (s) {
      items.push({ label: (d ? 'Mudar para ' : 'Pular ') + U.fmtTime(s * 1000), action: function () { map[key] = s * 1000; TL.store.set('intro', map); jump(s * 1000); } });
    });
    TL.ui.menu('Pular abertura', items, { subtitle: 'Use quando a abertura começar' });
  }

  /* ---- busca (seek) acumulada ---- */
  function seekKey(dir) {
    var now = Date.now();
    seekStep = (now - lastSeekKey < 700) ? Math.min(seekStep * 1.5, 120000) : 10000;
    lastSeekKey = now;
    seekAccum += dir * seekStep;
    var d = player.duration(), t = player.time();
    if (d) seekAccum = U.clamp(t + seekAccum, 0, d - 2000) - t;
    var m = $('.seekmsg');
    m.textContent = (seekAccum > 0 ? '+' : '-') + U.fmtTime(Math.abs(seekAccum)) + '  →  ' + U.fmtTime(t + seekAccum);
    m.classList.remove('hidden');
    showOsd();
    clearTimeout(seekTimer);
    seekTimer = setTimeout(function () {
      player.seek(player.time() + seekAccum);
      seekAccum = 0;
      m.classList.add('hidden');
      updateUi();
    }, 900);
  }

  /* ---- número do canal ---- */
  function digit(n) {
    digits += n;
    var m = $('.chnum');
    m.textContent = digits; m.classList.remove('hidden');
    clearTimeout(digitTimer);
    digitTimer = setTimeout(function () {
      var num = parseInt(digits, 10);
      digits = ''; m.classList.add('hidden');
      for (var i = 0; i < list.length; i++) if (parseInt(list[i].num, 10) === num) { index = i; retries = 0; open(list[i]); return; }
      // fora desta lista: procura em todos os canais e passa a usar a categoria dele
      TL.app.findByNumber(num).then(function (r) {
        if (!r || destroyed) { if (!r) TL.toast('Canal ' + num + ' não encontrado'); return; }
        list = r.list; listCat = r.cat; index = Math.max(0, list.indexOf(r.item)); retries = 0; open(r.item);
      });
    }, 1500);
  }

  /* ---- legendas / áudio ---- */
  function subInfo() {
    var o = subs.offset;
    return 'Atraso da legenda: ' + (o > 0 ? '+' : '') + (o / 1000).toFixed(1) + ' s';
  }

  function subtitleItems() {
    var items = [];
    if (!isLive) items.push({ label: 'Buscar legenda online', sub: TL.opensubs.enabled() ? 'OpenSubtitles · ' + TL.store.settings().subLang : 'Configure a chave do OpenSubtitles', action: searchSubs });
    player.textTracks().forEach(function (t) { items.push({ label: 'Legenda do vídeo: ' + t.label, action: function () { subs.clear(); player.setText(t.index); subSource = 'int'; TL.toast('Legenda: ' + t.label); } }); });
    if (subs.has() || subSource === 'int') items.push({ label: 'Desligar legenda', action: function () { subs.clear(); player.setText(-1); subSource = 'off'; TL.store.del('c.sub.' + subKey); } });
    if (subs.has()) items.push({ label: 'Ajustar atraso da legenda', sub: subInfo(), action: offsetMenu });
    items.push({ label: 'Tamanho da legenda', sub: { p: 'Pequeno', m: 'Médio', g: 'Grande' }[TL.store.settings().subSize], action: sizeMenu });
    return items;
  }
  function subtitleMenu() {
    var items = subtitleItems();
    if (isLive && items.length === 1) { TL.toast('Este canal não tem legendas'); return; }
    TL.ui.menu('Legendas', items, { subtitle: title() });
  }

  // Atalho dos botões coloridos: tudo num menu só
  function optionsMenu() {
    var items = subtitleItems();
    var at = player.audioTracks();
    if (at.length > 1) items.push({ label: 'Faixa de áudio', sub: at.length + ' disponíveis', action: audioMenu });
    if (isLive) items.push({ label: TL.store.isFav(cur.id) ? 'Remover dos favoritos' : 'Adicionar aos favoritos', action: toggleFav });
    TL.ui.menu('Opções', items, { subtitle: title() });
  }

  function audioBtn() {
    if (player.audioTracks().length < 2) { TL.toast('Só há uma faixa de áudio'); return; }
    audioMenu();
  }
  function audioMenu() {
    TL.ui.menu('Áudio', player.audioTracks().map(function (t) {
      return { label: t.label, action: function () { player.setAudio(t.index); TL.toast('Áudio: ' + t.label); } };
    }));
  }
  function delayBtn() {
    if (!subs.has()) { TL.toast('Carregue uma legenda primeiro (botão Legendas)'); return; }
    offsetMenu();
  }

  function sizeMenu() {
    TL.ui.menu('Tamanho da legenda', [['p', 'Pequeno'], ['m', 'Médio'], ['g', 'Grande']].map(function (s) {
      return { label: s[1], action: function () { TL.store.saveSettings({ subSize: s[0] }); subs.setSize(s[0]); } };
    }));
  }

  function offsetMenu() {
    function adj(d) {
      return function (m) {
        subs.offset = d === 0 ? 0 : subs.offset + d;
        TL.store.saveSubOffset(subKey, subs.offset);
        subs.last = -1;
        m.setSubtitle(subInfo() + '  (positivo = legenda aparece mais tarde)');
      };
    }
    TL.ui.menu('Atraso da legenda', [
      { label: '− 1,0 s  (adiantar)', keep: true, action: adj(-1000) },
      { label: '− 0,1 s', keep: true, action: adj(-100) },
      { label: '+ 0,1 s', keep: true, action: adj(100) },
      { label: '+ 1,0 s  (atrasar)', keep: true, action: adj(1000) },
      { label: 'Zerar', keep: true, action: adj(0) },
      { label: 'Concluído' }
    ], { subtitle: subInfo() + '  (positivo = legenda aparece mais tarde)', index: 2 });
  }

  function subQuery() {
    var q = { kind: cur.kind || opts.type, title: (opts.meta && opts.meta.title) || cur.title || cur.name, year: opts.meta && opts.meta.year };
    if (opts.meta) for (var k in opts.meta) if (opts.meta[k]) q[k] = opts.meta[k];
    if (cur.kind === 'episode') { q.season = cur.season; q.num = cur.num; }
    return q;
  }

  async function searchSubs() {
    if (!TL.opensubs.enabled()) { TL.toast('Adicione sua chave do OpenSubtitles em Configurações'); return; }
    var m = TL.ui.menu('Legendas', [{ label: 'Buscando…', keep: true }], { subtitle: 'Calculando hash do arquivo e consultando o OpenSubtitles' });
    try {
      var r = await TL.opensubs.search(subQuery(), urlFor(cur));
      if (!r.results.length) { m.setItems([{ label: 'Nenhuma legenda encontrada' }]); m.setSubtitle(''); return; }
      m.setSubtitle((r.hashUsed ? 'Hash calculado · ✓ = sincronizada com este arquivo' : 'Sem hash (servidor não permite) · confira o nome do release') + ' · ' + r.results.length + ' resultados');
      m.setItems(r.results.slice(0, 40).map(function (s) {
        return { label: (s.hashMatch ? '✓ ' : '') + s.name, sub: s.lang + ' · ' + s.downloads + ' downloads' + (s.hi ? ' · p/ surdos' : ''), action: function () { applySub(s); } };
      }));
    } catch (e) {
      m.setItems([{ label: 'Erro: ' + e.message }]);
    }
  }

  async function applySub(s, auto) {
    var key = subKey;
    if (!auto) TL.toast('Baixando legenda…');
    try {
      var d = await TL.opensubs.download(s.fileId);
      var cues = TL.subs.parse(d.text);
      if (!cues.length) throw new Error('arquivo vazio ou formato desconhecido');
      if (key !== subKey) return;   // trocou de vídeo enquanto baixava
      player.setText(-1);
      subs.load(cues);
      subSource = 'ext';
      TL.store.cacheSet('sub.' + key, d.text, 30 * 864e5);   // volta sozinha na próxima vez, sem gastar download
      TL.toast((auto ? 'Legenda sincronizada carregada automaticamente' : 'Legenda carregada (' + cues.length + ' falas)') +
        (d.remaining != null ? ' · restam ' + d.remaining + ' downloads hoje' : ''), 4000);
    } catch (e) { if (!auto) TL.toast('Legenda: ' + e.message, 5000); }
  }

  // Ao abrir filme/episódio: usa a legenda já baixada; senão busca uma que bata o hash, no idioma preferido
  async function restoreOrAutoSub(it) {
    var saved = TL.store.cacheGet('sub.' + subKey);
    if (saved) {
      var cues = TL.subs.parse(saved);
      if (cues.length) { subs.load(cues); subSource = 'ext'; TL.toast('Legenda carregada', 2500); return; }
    }
    var s = TL.store.settings();
    if (!s.autoSub || !TL.opensubs.enabled()) return;
    try {
      var r = await TL.opensubs.search(subQuery(), urlFor(it));
      if (cur !== it || subSource !== 'off') return;
      var langs = String(s.subLang).toLowerCase().split(','), pick = null;
      langs.forEach(function (l) {
        if (!pick) pick = r.results.filter(function (x) { return x.hashMatch && String(x.lang).toLowerCase() === l; })[0] || null;
      });
      if (pick) applySub(pick, true);
    } catch (e) { console.info('Legenda automática:', e.message); }
  }

  function toggleFav() {
    var on = TL.store.toggleFav(cur.id);
    TL.toast(on ? '★ Adicionado aos favoritos' : 'Removido dos favoritos');
    buildButtons();
  }

  /* ---- eventos do player ---- */
  function bind() {
    player.off();
    player.on('state', function (s) {
      if (destroyed || hidden) return;
      state = s;
      loadingSince = s === 'loading' ? (loadingSince || Date.now()) : 0;
      if (s === 'playing') { retries = 0; lastMove = Date.now(); }
      $('.loading').classList.toggle('hidden', s !== 'loading');
      if (s === 'paused') showOsd(0);
      if (s === 'playing' && osdVisible()) showOsd(btnIdx >= 0 ? 8000 : 3000);
      if (s === 'ended') {
        if (isLive) { reconnect('fim do sinal'); return; }
        saveProg(true);
        if (opts.type === 'episode' && index < list.length - 1) nextCountdown(); else TL.ui.pop();
      }
    });
    player.on('error', function (msg) {
      if (destroyed || hidden) return;
      if (reconnect(msg)) return;
      TL.toast(opts.type === 'catchup' ? 'O provedor não liberou o arquivo deste programa (' + msg + ')' : msg, 6000);
    });
  }

  // laço de interface: legenda (rápido) + barra de progresso + vigia de travamento ao vivo
  var n = 0;
  uiTimer = setInterval(function () {
    if (hidden) return;
    if (subs.has()) subs.update(player.time());
    if (++n % 5 === 0) {
      if (osdVisible()) updateUi();
      if (!isLive && n % 100 === 0) saveProg();   // a cada ~20 s
      if (isLive && loadingSince && Date.now() - loadingSince > 20000) reconnect('travou');
      if (isLive && state === 'playing' && !document.hidden) {   // diz que toca, mas o tempo não anda: imagem congelada
        var pt = player.time();
        if (pt !== lastT) { lastT = pt; lastMove = Date.now(); }
        else if (lastT > 0 && Date.now() - lastMove > 20000) { lastMove = Date.now(); reconnect('imagem parada'); }
      }
    }
  }, 200);

  bind();
  open(cur, opts.startMs);

  return {
    el: el,
    isVod: function () { return !isLive; },
    // outra tela de vídeo (catch-up) por cima: para aqui e retoma ao voltar
    onHide: function () { if (!destroyed) { saveProg(); hidden = true; } },
    onShow: function () {
      if (!hidden) return;
      hidden = false;
      bind();
      var p = isLive ? null : TL.store.progress((cur.kind || opts.type) + ':' + cur.id);
      open(cur, p ? p.pos : 0);
    },
    destroy: function () {
      destroyed = true;
      saveProg();
      document.removeEventListener('visibilitychange', onVis);
      clearInterval(uiTimer); clearTimeout(osdTimer); clearTimeout(seekTimer); clearTimeout(digitTimer); clearTimeout(retryTimer);
      player.off();
      player.stop();
      TL.platform.setScreenSaver(true);
    },
    onKey: function (a) {
      // botões em foco
      if (btnIdx >= 0 && osdVisible()) {
        if (a === 'left') { if (btnIdx > 0) btnIdx--; showOsd(); return true; }
        if (a === 'right') { if (btnIdx < btns.length - 1) btnIdx++; showOsd(); return true; }
        if (a === 'enter') { var b = btns[btnIdx]; showOsd(); if (b) b.a(); return true; }
        if (a === 'up' || a === 'back') { btnIdx = -1; showOsd(); return true; }
        if (!isLive && a === 'down') return true;
      }
      if (a === 'back') {
        if (osdVisible() && state !== 'paused') { hideOsd(); return true; }
        return false;   // sai do player
      }
      if (a === 'yellow' || a === 'subtitle' || a === 'blue') { optionsMenu(); return true; }
      if (a === 'stop') { TL.ui.pop(); return true; }
      if (isLive) {
        if (a === 'up' || a === 'chup') { retries = 0; zap(-1); return true; }
        if (a === 'down' || a === 'chdown') { retries = 0; zap(1); return true; }
        if (a === 'enter' || a === 'info' || a === 'left' || a === 'right') { focusButtons(0); return true; }
        if (a === 'red') { toggleFav(); return true; }
        if (a === 'green' || a === 'chlist') { channelsMenu(); return true; }
        if (a.indexOf('digit') === 0) { digit(a.slice(5)); return true; }
        return true;
      }
      if (a === 'enter' || a === 'playpause') { player.toggle(); showOsd(); return true; }
      if (a === 'play') { player.play(); showOsd(); return true; }
      if (a === 'pause') { player.pause(); return true; }
      if (a === 'left') { seekKey(-1); return true; }
      if (a === 'right') { seekKey(1); return true; }
      if (a === 'rw') { player.seekBy(-60000); showOsd(); return true; }
      if (a === 'ff') { player.seekBy(60000); showOsd(); return true; }
      if (a === 'down') { focusButtons(1); return true; }   // foco no Pausar
      if (a === 'up' || a === 'info') { showOsd(); return true; }
      if (a === 'chdown') { nextEpisode(); return true; }
      return true;
    }
  };
};

// Lista de programas já exibidos de um canal (usada no player e na lista de canais)
TL.PlayerScreen.catchupMenu = async function (ch) {
  var src = TL.app.source, U = TL.util;
  var m = TL.ui.menu('Catch-up · ' + ch.name, [{ label: 'Carregando…', keep: true }], { subtitle: 'Programas dos últimos ' + (ch.catchupDays || 7) + ' dias' });
  try {
    var progs = await src.catchupList(ch);
    if (!progs.length) { m.setItems([{ label: 'Nenhum programa disponível' }]); return; }
    var days = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
    m.setItems(progs.map(function (p) {
      var d = new Date(p.start);
      return {
        label: days[d.getDay()] + ' ' + ('0' + d.getDate()).slice(-2) + '/' + ('0' + (d.getMonth() + 1)).slice(-2) + '  ' + U.fmtClock(d) + '   ' + p.title,
        sub: p.desc,
        action: function () {
          TL.ui.push(new TL.PlayerScreen({
            type: 'catchup', item: { kind: 'catchup', id: ch.id + '@' + p.start, title: ch.name + ' · ' + p.title }, url: src.catchupUrl(ch, p)
          }));
        }
      };
    }));
  } catch (e) { m.setItems([{ label: 'Erro: ' + e.message }]); }
};
