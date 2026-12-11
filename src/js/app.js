/* Inicialização do TelaLivre */
TL.VERSION = '0.1.1';

TL.app = (function () {
  var app = { source: null, player: null };

  function makeSource(cfg) {
    if (cfg.type === 'xtream') return new TL.XtreamSource(cfg);
    if (cfg.type === 'm3u') return new TL.M3USource(cfg);
    return new TL.DemoSource();
  }

  app.connect = async function (cfg) {
    var s = makeSource(cfg);
    await s.login();
    app.source = s;
    TL.store.set('source', cfg);
    // mais de um perfil: pergunta quem está assistindo; senão entra direto
    if (TL.profile.list().length > 1) TL.ui.reset(new TL.ProfilesScreen(true));
    else app.enterProfile(TL.profile.current().id);
  };

  app.enterProfile = function (id) {
    TL.profile.select(id);
    TL.ui.reset(new TL.HomeScreen());
    resumeLastChannel();
  };

  // Categorias do ao vivo para o player e o guia: ★ Favoritos, as do provedor e "Todos" (sem as adultas, se ocultas)
  app.liveCats = async function () {
    var cats = await TL.profile.cats('live');
    return [{ id: '__fav', name: '★  Favoritos' }].concat(cats, [{ id: '', name: 'Todos os canais' }]);
  };
  app.liveList = async function (catId) {
    if (catId && catId !== '__fav') return app.source.live(catId);
    var all = await app.source.live(''), favs = TL.store.favs(), ok = await TL.profile.itemFilter('live');
    return all.filter(function (x) { return ok(x) && (catId !== '__fav' || favs.indexOf(x.id) >= 0); });
  };

  // Toca um canal ao vivo (troca o player aberto, se houver)
  app.playLive = function (item, list, cat) {
    while (TL.ui.top() && TL.ui.top().el.id === 'player') TL.ui.pop();
    list = list || [item];
    TL.ui.push(new TL.PlayerScreen({ type: 'live', item: item, list: list, index: Math.max(0, list.indexOf(item)), cat: cat || null }));
  };

  // Canal pelo número (entre os que o perfil pode ver), com a lista da categoria dele
  app.findByNumber = async function (num) {
    var all = await app.liveList(''), ch = null;
    for (var i = 0; i < all.length && !ch; i++) if (parseInt(all[i].num, 10) === num) ch = all[i];
    if (!ch) return null;
    var cats = await app.liveCats(), cat = cats.filter(function (c) { return c.id === ch.catId; })[0] || null;
    var list = cat ? await app.liveList(cat.id) : all, item = ch;
    list.forEach(function (x) { if (x.id === ch.id) item = x; });
    return { item: item, list: list, cat: cat };
  };

  // Teclas numéricas fora do player: mostra o número e, depois de 1,5 s, toca o canal
  var numBuf = '', numTimer = null;
  app.numberKey = function (d) {
    var box = document.getElementById('chnum-global');
    if (!box) { box = TL.util.el('div', 'chnum'); box.id = 'chnum-global'; document.getElementById('app').appendChild(box); }
    numBuf = (numBuf + d).slice(-5);
    box.textContent = numBuf; box.classList.remove('hidden');
    clearTimeout(numTimer);
    numTimer = setTimeout(async function () {
      var num = parseInt(numBuf, 10); numBuf = ''; box.classList.add('hidden');
      var r = await app.findByNumber(num);
      if (r) app.playLive(r.item, r.list, r.cat); else TL.toast('Canal ' + num + ' não encontrado');
    }, 1500);
  };

  // Lembretes do guia: perto da hora, avisa; se não estiver vendo filme/série, troca sozinho em 15 s
  function checkReminders() {
    if (!app.source || TL.ui.modalOpen()) return;
    var list = TL.store.get('remind', []), now = Date.now(), due = null;
    var keep = list.filter(function (r) {
      if (r.start < now - 5 * 60000) return false;          // passou: descarta
      if (!due && r.start - now <= 60000) { due = r; return false; }
      return true;
    });
    if (keep.length !== list.length) TL.store.set('remind', keep);
    if (!due) return;
    var top = TL.ui.top(), watchingVod = top && top.el.id === 'player' && top.isVod && top.isVod();
    var t = 15, done = false;
    function go() { done = true; tune(due); }
    var m = TL.ui.menu('🔔 ' + due.title, [
      { label: '▶  Assistir agora', sub: due.ch.name, keep: true, action: function (mm) { mm.close(); go(); } },
      { label: 'Ignorar' }
    ], { subtitle: sub(), onClose: function () { clearInterval(iv); } });
    function sub() { return due.ch.name + ' · ' + TL.util.fmtClock(new Date(due.start)) + (watchingVod ? '' : ' · muda de canal em ' + t + ' s'); }
    var iv = setInterval(function () {
      if (watchingVod) return;
      t--;
      if (t <= 0) { m.close(); if (!done) go(); } else m.setSubtitle(sub());
    }, 1000);
  }
  async function tune(r) {
    try {
      var list = await app.liveList(r.ch.catId || ''), item = null;
      list.forEach(function (x) { if (x.id === r.ch.id) item = x; });
      if (!item) { list = await app.liveList(''); list.forEach(function (x) { if (x.id === r.ch.id) item = x; }); }
      if (item) app.playLive(item, list, null); else TL.toast('Canal não encontrado: ' + r.ch.name);
    } catch (e) { TL.toast('Erro ao abrir o canal: ' + e.message); }
  }

  app.showLogin = function () {
    app.source = null;
    TL.ui.reset(new TL.LoginScreen());
  };

  // Ajusta a tela de 1920x1080 ao tamanho da janela (TVs já são 1920 de largura)
  function fit() {
    var root = document.getElementById('app');
    var sc = Math.min(window.innerWidth / 1920, window.innerHeight / 1080);
    root.style.transform = Math.abs(sc - 1) < 0.01 ? '' : 'scale(' + sc + ')';
  }

  // "Ao abrir o app: Último canal" — toca o último canal, com a categoria dele para trocar com ↑↓
  async function resumeLastChannel() {
    var last = TL.store.get('lastLive', null);
    if (!last || !TL.store.settings().startLast) return;
    try {
      var list = await app.source.live(last.catId || '');
      for (var i = 0; i < list.length; i++) {
        if (list[i].id === last.id) { app.playLive(list[i], list, null); return; }
      }
    } catch (e) { /* fica na tela inicial */ }
  }

  app.start = async function () {
    if (TL.platform.isWebOS) document.body.classList.add('lite');   // LG (webOS): menos efeitos, TVs mais fracas
    fit();
    window.addEventListener('resize', fit);
    TL.platform.registerKeys();
    TL.ui.init(document.getElementById('app'));
    app.player = new TL.Player();
    setInterval(checkReminders, 15000);

    document.addEventListener('keydown', function (e) {
      var ae = document.activeElement;
      if (ae && (ae.tagName === 'INPUT' || ae.tagName === 'TEXTAREA')) return;
      var a = TL.platform.actionFor(e);
      if (!a) return;
      e.preventDefault();
      TL.ui.dispatch(a);
    });

    // Tizen: pausa ao sair do app (botão Home)
    document.addEventListener('visibilitychange', function () {
      if (document.hidden && app.player) { try { app.player.pause(); } catch (e) { } }
    });

    var saved = TL.store.get('source', null);
    if (saved && saved.type) {
      document.getElementById('boot').textContent = 'Conectando…';
      try { await app.connect(saved); }
      catch (e) { app.showLogin(); TL.toast('Não foi possível conectar: ' + e.message, 5000); }
    } else app.showLogin();
    var b = document.getElementById('boot');
    if (b) b.parentNode.removeChild(b);
  };

  return app;
})();

window.addEventListener('load', function () { TL.app.start(); });
