/*
 * Perfis da família, PIN dos pais e filtro de conteúdo por idade.
 *   Infantil (até 11 anos): só categorias infantis (canais/filmes) e séries de gênero infantil/família.
 *   Adolescente (12–17): tudo, menos adulto; a classificação indicativa é conferida ao dar play.
 *   Adulto (18+): tudo; categorias adultas só com "Ocultar adultos" desligado e, havendo PIN, após digitá-lo.
 * O perfil 'main' é o original: usa os dados que já existiam antes dos perfis.
 */
TL.profile = (function () {
  var KIDS_CAT = /infan|kids|crian|desenho|anima|disney|cartoon|nick|gloob|baby|junior/i;
  // série infantil: gênero Kids, ou Família + Animação (só "Família" pega novela)
  function kidsGenre(g) { return /kids|infantil/i.test(g) || (/fam[ií]lia|family/i.test(g) && /anima/i.test(g)); }
  var COLORS = ['#3d7bfd', '#e5484d', '#30a46c', '#f5a524', '#8e4ec6', '#12a594', '#e93d82'];
  var adultUnlocked = false;

  function list() {
    var l = TL.store.get('profiles', null);
    return l && l.length ? l : [{ id: 'main', name: 'Principal', age: 18, color: COLORS[0] }];
  }
  function save(l) { TL.store.set('profiles', l); }
  function current() {
    var id = TL.store.get('profile', 'main'), l = list();
    for (var i = 0; i < l.length; i++) if (l[i].id === id) return l[i];
    return l[0];
  }
  function tier(p) { p = p || current(); return p.age < 12 ? 'kids' : p.age < 18 ? 'teen' : 'adult'; }
  function tierLabel(p) { return { kids: 'Infantil', teen: 'Adolescente', adult: 'Adulto' }[tier(p)] + ' · ' + p.age + ' anos'; }
  function select(id) { TL.store.set('profile', id); adultUnlocked = false; }

  function add(name, age) {
    var l = list(), p = { id: 'p' + Date.now().toString(36), name: name, age: age, color: COLORS[l.length % COLORS.length] };
    l.push(p); save(l);
    return p;
  }
  function update(id, patch) {
    var l = list();
    l.forEach(function (p) { if (p.id === id) for (var k in patch) p[k] = patch[k]; });
    save(l);
  }
  function remove(id) {
    if (id === 'main') return;
    save(list().filter(function (p) { return p.id !== id; }));
    ['favs', 'prog', 'lastEp', 'lastLive', 'watched', 'remind', 'verPref'].forEach(function (k) { TL.store.del('p.' + id + '.' + k); });
    if (current().id === id) select('main');
  }

  /* ---- PIN dos pais ---- */
  function hasPin() { return !!TL.store.get('pin', ''); }
  // Pede o PIN (resolve true se não houver PIN ou se acertar)
  async function askPin(reason) {
    if (!hasPin()) return true;
    var v = await TL.ui.prompt((reason ? reason + ' — ' : '') + 'digite o PIN dos pais', '', { password: true });
    if (v === null) return false;
    if (v === TL.store.get('pin', '')) return true;
    TL.toast('PIN incorreto');
    return false;
  }
  async function setPin() {
    var a = await TL.ui.prompt('Novo PIN dos pais (4 números)', '', { password: true });
    if (a === null) return false;
    if (!/^\d{4,8}$/.test(a)) { TL.toast('O PIN deve ter de 4 a 8 números'); return false; }
    var b = await TL.ui.prompt('Repita o PIN', '', { password: true });
    if (b !== a) { TL.toast('Os PINs não conferem'); return false; }
    TL.store.set('pin', a);
    TL.toast('PIN dos pais definido');
    return true;
  }
  function clearPin() { TL.store.del('pin'); }

  /* ---- filtro de conteúdo ---- */
  function adultVisible() { return tier() === 'adult' && !TL.store.settings().hideAdult; }
  function adultOpen() { return adultVisible() && (adultUnlocked || !hasPin()); }
  async function unlockAdult() {
    if (adultOpen()) return true;
    if (!adultVisible()) return false;
    adultUnlocked = await askPin('Conteúdo adulto');
    return adultUnlocked;
  }

  function catAllowed(c, section) {
    if (TL.util.isAdultCat(c.name)) return adultVisible();
    if (tier() === 'kids' && section !== 'series') return KIDS_CAT.test(c.name);
    return true;
  }
  function kidsSeries(x) { return kidsGenre(x.genre || ''); }

  function catsOf(section) {
    var src = TL.app.source;
    return section === 'live' ? src.liveCategories() : section === 'movie' ? src.vodCategories() : src.seriesCategories();
  }
  function itemsOf(section) {
    var src = TL.app.source;
    return section === 'live' ? src.live('') : section === 'movie' ? src.vod('') : src.series('');
  }

  // Categorias que este perfil vê (infantil, séries: só as que têm alguma série infantil)
  async function cats(section) {
    var list = (await catsOf(section)).filter(function (c) { return catAllowed(c, section); });
    if (tier() === 'kids' && section === 'series') {
      var has = {};
      (await itemsOf('series')).forEach(function (x) { if (kidsSeries(x)) has[x.catId] = 1; });
      list = list.filter(function (c) { return has[c.id]; });
    }
    return list;
  }

  // Função que diz se um item pode aparecer (pela categoria e, no infantil, pelo gênero da série)
  async function itemFilter(section) {
    var ok = {}, kids = tier() === 'kids', open = adultOpen();
    (await catsOf(section)).forEach(function (c) {
      if (catAllowed(c, section) && (open || !TL.util.isAdultCat(c.name))) ok[c.id] = 1;
    });
    return function (x) {
      if (!ok[x.catId]) return false;
      if (kids && (x.kind === 'series')) return kidsSeries(x);
      return true;
    };
  }

  /* ---- classificação indicativa (L, 10, 12, 14, 16, 18) ---- */
  function certNum(c) { return c === 'L' || c === 'AL' ? 0 : parseInt(c, 10); }
  function certOk(c) {
    var n = certNum(c);
    return !isFinite(n) || n <= current().age;   // sem classificação conhecida: libera
  }

  return {
    list: list, current: current, tier: tier, tierLabel: tierLabel, select: select,
    add: add, update: update, remove: remove,
    hasPin: hasPin, askPin: askPin, setPin: setPin, clearPin: clearPin,
    adultVisible: adultVisible, adultOpen: adultOpen, unlockAdult: unlockAdult,
    cats: cats, itemFilter: itemFilter, certOk: certOk, certNum: certNum
  };
})();
