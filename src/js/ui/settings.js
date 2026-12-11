/* Configurações: reprodução, legendas, chaves de API e conta */
TL.SettingsScreen = function () {
  var s = TL.store.settings();
  var acc = TL.app.source.account();
  var el = TL.util.el('div', 'screen');
  el.id = 'login';   // reaproveita o visual da tela de login
  el.style.padding = '80px 0 0 200px';
  el.innerHTML = '<div class="title-l" style="margin-bottom:30px">Configurações</div><div style="height:900px;overflow:hidden"><div class="formwrap"></div></div>' +
    '<div class="hint">As chaves de API são suas e ficam guardadas só nesta TV.<br><br>' +
    '<b>TMDB</b>: themoviedb.org → Configurações → API<br><b>OMDb</b> (notas IMDb): omdbapi.com/apikey.aspx<br>' +
    '<b>OpenSubtitles</b>: opensubtitles.com/consumers<br><br>O login do OpenSubtitles é opcional e aumenta a cota diária de downloads.</div>';

  var rows = [
    { type: 'section', label: 'Conta' },
    { type: 'info', label: 'Status', value: acc.status + ' · vence: ' + acc.expires + ' · conexões: ' + acc.maxConnections },
    { type: 'section', label: 'Família' },
    { type: 'button', label: 'Perfis (quem está assistindo)', action: function () { TL.ui.push(new TL.ProfilesScreen(false)); } },
    { type: 'button', label: TL.profile.hasPin() ? 'Trocar o PIN dos pais' : 'Definir o PIN dos pais', action: function () { TL.profile.setPin(); } },
    { type: 'button', label: 'Remover o PIN dos pais', hidden: !TL.profile.hasPin(), action: function () {
      if (TL.profile.list().some(function (p) { return TL.profile.tier(p) !== 'adult' || p.locked; })) { TL.toast('Há perfis infantis/protegidos: o PIN é necessário'); return; }
      TL.ui.confirm('Remover o PIN dos pais?', function () { TL.profile.clearPin(); TL.toast('PIN removido'); });
    } },
    { type: 'section', label: 'Reprodução' },
    { type: 'choice', key: 'liveFormat', label: 'Formato ao vivo', value: s.liveFormat, options: [{ v: 'm3u8', l: 'HLS (.m3u8)' }, { v: 'ts', l: 'MPEG-TS (.ts)' }] },
    { type: 'choice', key: 'hideAdult', label: 'Ocultar adultos', value: s.hideAdult, options: [{ v: true, l: 'Sim' }, { v: false, l: 'Não' }] },
    { type: 'choice', key: 'startLast', label: 'Ao abrir o app', value: s.startLast, options: [{ v: true, l: 'Último canal' }, { v: false, l: 'Tela inicial' }] },
    { type: 'text', key: 'epgUrl', label: 'Guia EPG (XMLTV)', value: s.epgUrl, placeholder: 'https://…/guia.xml ou .xml.gz' },
    { type: 'section', label: 'Legendas' },
    { type: 'choice', key: 'subLang', label: 'Idioma preferido', value: s.subLang, options: [{ v: 'pt-br', l: 'Português (Brasil)' }, { v: 'pt-pt', l: 'Português (Portugal)' }, { v: 'en', l: 'Inglês' }, { v: 'es', l: 'Espanhol' }, { v: 'pt-br,en', l: 'Português + Inglês' }] },
    { type: 'choice', key: 'autoSub', label: 'Legenda automática', value: s.autoSub, options: [{ v: true, l: 'Sim (só a sincronizada)' }, { v: false, l: 'Não' }] },
    { type: 'choice', key: 'subSize', label: 'Tamanho', value: s.subSize, options: [{ v: 'p', l: 'Pequeno' }, { v: 'm', l: 'Médio' }, { v: 'g', l: 'Grande' }] },
    { type: 'section', label: 'Chaves de API (opcionais)' },
    { type: 'text', key: 'tmdbKey', label: 'TMDB (API key v3)', value: s.tmdbKey },
    { type: 'text', key: 'omdbKey', label: 'OMDb (notas IMDb)', value: s.omdbKey },
    { type: 'text', key: 'osKey', label: 'OpenSubtitles API key', value: s.osKey },
    { type: 'text', key: 'osUser', label: 'OpenSubtitles usuário', value: s.osUser },
    { type: 'password', key: 'osPass', label: 'OpenSubtitles senha', value: s.osPass },
    { type: 'section', label: 'Manutenção' },
    { type: 'button', label: 'Limpar cache de metadados', action: function () { TL.store.clearCache(); TL.toast('Cache limpo'); } },
    { type: 'button', label: 'Sair da conta', action: function () {
      TL.ui.confirm('Sair desta conta?', function () { TL.store.del('source'); TL.app.showLogin(); });
    } },
    { type: 'info', label: 'Versão', value: TL.VERSION + ' · ' + TL.platform.name + ' · GPL-3.0' },
    { type: 'info', label: 'Créditos', value: 'Usa a API do TMDB, mas não é endossado nem certificado pelo TMDB · notas via OMDb · legendas via OpenSubtitles.com' }
  ];

  var form = new TL.ui.FormList(el.querySelector('.formwrap'), rows, function (r) {
    var patch = {}; patch[r.key] = r.value;
    TL.store.saveSettings(patch);
  });

  return {
    el: el,
    onKey: function (a) { if (a === 'back') return false; return form.onKey(a); }
  };
};
