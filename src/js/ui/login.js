/* Tela de login: Xtream Codes, lista M3U ou modo demonstração */
TL.LoginScreen = function () {
  var el = TL.util.el('div', 'screen');
  el.id = 'login';
  el.innerHTML =
    '<div class="brand">Tela<span>Livre</span></div>' +
    '<div class="tag">Player IPTV livre para Smart TVs · use a sua própria lista</div>' +
    '<div class="formwrap"></div><div class="err"></div>' +
    '<div class="hint">O TelaLivre não fornece canais nem conteúdo. Informe os dados do seu provedor (Xtream Codes) ou o endereço de uma lista M3U.<br><br>' +
    'Sem provedor? Escolha <b>Demonstração</b> para testar com vídeos abertos.</div>';
  var err = el.querySelector('.err');
  var saved = TL.store.get('source', {}) || {};
  var busy = false;

  var rows = [
    { type: 'choice', key: 'type', label: 'Tipo', value: saved.type || 'xtream',
      options: [{ v: 'xtream', l: 'Xtream Codes' }, { v: 'm3u', l: 'Lista M3U' }, { v: 'demo', l: 'Demonstração' }] },
    { type: 'text', key: 'server', label: 'Servidor', value: saved.server || '', placeholder: 'http://exemplo.com:8080' },
    { type: 'text', key: 'user', label: 'Usuário', value: saved.user || '' },
    { type: 'password', key: 'pass', label: 'Senha', value: saved.pass || '' },
    { type: 'text', key: 'url', label: 'Endereço da lista', value: saved.url || '', placeholder: 'http://.../lista.m3u' },
    { type: 'button', key: 'go', label: 'Entrar', action: submit }
  ];

  function applyType() {
    var t = rows[0].value;
    ['server', 'user', 'pass'].forEach(function (k) { form.get(k).hidden = t !== 'xtream'; });
    form.get('url').hidden = t !== 'm3u';
    form.render();
  }

  var form = new TL.ui.FormList(el.querySelector('.formwrap'), rows, function (r) { if (r.key === 'type') applyType(); });
  applyType();

  async function submit() {
    if (busy) return;
    var cfg = {
      type: form.get('type').value, server: form.get('server').value, user: form.get('user').value,
      pass: form.get('pass').value, url: form.get('url').value
    };
    if (cfg.type === 'xtream' && (!cfg.server || !cfg.user || !cfg.pass)) { err.textContent = 'Preencha servidor, usuário e senha.'; return; }
    if (cfg.type === 'm3u' && !cfg.url) { err.textContent = 'Informe o endereço da lista.'; return; }
    busy = true;
    err.textContent = 'Conectando…';
    try {
      await TL.app.connect(cfg);
      err.textContent = '';
    } catch (e) {
      err.textContent = 'Falha: ' + (e.message || e) + (TL.platform.isBrowser ? ' (no navegador de PC, o CORS pode bloquear o provedor; no app instalado na TV isso normalmente não ocorre)' : '');
    }
    busy = false;
  }

  return {
    el: el,
    onKey: function (a) {
      if (a === 'back') return false;  // sai do app
      return form.onKey(a);
    }
  };
};
