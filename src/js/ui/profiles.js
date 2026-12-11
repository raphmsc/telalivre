/*
 * "Quem está assistindo?": escolhe, cria e gerencia perfis.
 * Criar, editar e excluir perfis pede o PIN dos pais; perfis infantis/adolescentes exigem um PIN definido.
 * Sair de um perfil mais restrito para um menos restrito também pede o PIN.
 */
TL.ProfilesScreen = function (atStart) {
  var U = TL.util, P = TL.profile;
  var el = U.el('div', 'screen');
  el.id = 'profiles';
  el.innerHTML = '<div class="pt">Quem está assistindo?</div><div class="prow"></div><div class="phint"></div>';
  var items = [], idx = 0;

  function render() {
    var l = P.list(), cur = P.current();
    items = l.map(function (p) { return { p: p }; }).concat([{ add: true }, { manage: true }]);
    idx = U.clamp(idx, 0, items.length - 1);
    var h = '';
    items.forEach(function (it, i) {
      var cls = 'pcard' + (i === idx ? ' focus' : '');
      if (it.p) {
        h += '<div class="' + cls + '"><div class="av" data-c="' + i + '">' + U.esc(it.p.name.charAt(0).toUpperCase()) + '</div>' +
          '<div class="pn">' + U.esc(it.p.name) + '</div><div class="pa">' + (it.p.locked ? '🔒 ' : '') + U.esc(P.tierLabel(it.p)) + '</div></div>';
      } else {
        h += '<div class="' + cls + '"><div class="av plus">' + (it.add ? '+' : '⚙') + '</div><div class="pn">' + (it.add ? 'Novo perfil' : 'Gerenciar') + '</div><div class="pa"></div></div>';
      }
    });
    el.querySelector('.prow').innerHTML = h;
    // cor do avatar pelo JS (a CSP do Tizen bloqueia style="" vindo de dados)
    [].forEach.call(el.querySelectorAll('.av[data-c]'), function (a) { a.style.background = items[+a.getAttribute('data-c')].p.color; });
    el.querySelector('.phint').textContent = '←→ escolher  ·  OK entrar' + (P.hasPin() ? '  ·  perfis protegidos por PIN' : '');
  }

  function rank(t) { return { kids: 0, teen: 1, adult: 2 }[t]; }

  async function enter(p) {
    var from = P.current();
    // sair de um perfil mais restrito exige o PIN (a criança não entra no perfil dos pais)
    if (!atStart && rank(P.tier(p)) > rank(P.tier(from)) && !(await P.askPin('Trocar para ' + p.name))) return;
    else if (p.locked && (atStart || p.id !== from.id) && !(await P.askPin('Perfil ' + p.name))) return;   // perfil protegido com o PIN
    TL.app.enterProfile(p.id);
  }

  async function askAge(def) {
    var a = await TL.ui.prompt('Idade (anos)', def != null ? String(def) : '');
    if (a === null) return null;
    var n = parseInt(a, 10);
    if (!(n >= 1 && n <= 120)) { TL.toast('Digite a idade em números'); return null; }
    return n;
  }

  async function create() {
    if (P.hasPin() && !(await P.askPin('Criar perfil'))) return;
    var name = await TL.ui.prompt('Nome do perfil', '');
    if (!name) return;
    var age = await askAge();
    if (age === null) return;
    var p = { name: name, age: age };
    if (P.tier(p) !== 'adult' && !P.hasPin()) {
      TL.toast('Perfis de crianças e adolescentes precisam de um PIN dos pais', 4000);
      if (!(await P.setPin())) return;
    }
    p = P.add(name, age);
    TL.toast('Perfil criado: ' + name + ' (' + P.tierLabel(p) + ')', 4000);
    idx = P.list().length - 1;
    render();
  }

  async function manage() {
    if (!(await P.askPin('Gerenciar perfis'))) return;
    TL.ui.menu('Gerenciar perfis', P.list().map(function (p) {
      return { label: p.name, sub: P.tierLabel(p), action: function () { editMenu(p); } };
    }).concat([{ label: P.hasPin() ? 'Trocar PIN dos pais' : 'Definir PIN dos pais', action: function () { P.setPin().then(render); } }]));
  }

  function editMenu(p) {
    var opts = [
      { label: 'Renomear', action: async function () { var n = await TL.ui.prompt('Nome do perfil', p.name); if (n) { P.update(p.id, { name: n }); render(); } } },
      { label: 'Alterar idade', sub: P.tierLabel(p), action: async function () {
        var a = await askAge(p.age);
        if (a === null) return;
        if (P.tier({ age: a }) !== 'adult' && !P.hasPin() && !(await P.setPin())) return;
        P.update(p.id, { age: a }); render();
      } }
    ];
    opts.push({ label: p.locked ? 'Desproteger perfil' : 'Proteger perfil com o PIN', sub: 'Pede o PIN para entrar neste perfil', action: async function () {
      if (!p.locked && !P.hasPin() && !(await P.setPin())) return;
      P.update(p.id, { locked: !p.locked }); render();
    } });
    if (p.id !== 'main') opts.push({ label: 'Excluir perfil', sub: 'Apaga favoritos e histórico dele', action: function () {
      TL.ui.confirm('Excluir o perfil ' + p.name + '?', function () { P.remove(p.id); idx = 0; render(); });
    } });
    TL.ui.menu(p.name, opts);
  }

  // foco inicial no perfil atual (só uma vez; no render ele resetava o foco a cada tecla)
  if (!atStart) P.list().forEach(function (p, i) { if (p.id === P.current().id) idx = i; });
  render();

  return {
    el: el,
    onShow: render,
    onKey: function (a) {
      if (a === 'left') { if (idx > 0) { idx--; render(); } return true; }
      if (a === 'right') { if (idx < items.length - 1) { idx++; render(); } return true; }
      if (a === 'enter') {
        var it = items[idx];
        if (it.p) enter(it.p); else if (it.add) create(); else manage();
        return true;
      }
      if (a === 'back') return false;   // na abertura, Voltar pergunta se quer sair do app
      return true;
    }
  };
};
