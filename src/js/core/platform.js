/*
 * TelaLivre — camada de plataforma (Samsung Tizen, LG webOS, navegador).
 * Regras de compatibilidade (Tizen 5.0 usa um Chromium antigo):
 *   - nada de ?. , ?? , BigInt, Array.prototype.flat, flex "gap"
 *   - async/await, classes, arrow functions e fetch são OK
 */
var TL = window.TL || {};
window.TL = TL;

TL.platform = (function () {
  var ua = navigator.userAgent || '';
  var name = 'browser';
  if (typeof window.tizen !== 'undefined' || /Tizen/i.test(ua)) name = 'tizen';
  else if (typeof window.webOS !== 'undefined' || typeof window.PalmSystem !== 'undefined' || /Web0S|webOS/i.test(ua)) name = 'webos';

  // Códigos de tecla normalizados para ações
  var KEYMAP = {
    37: 'left', 38: 'up', 39: 'right', 40: 'down',
    13: 'enter',
    8: 'back', 27: 'back', 10009: 'back', 461: 'back',
    415: 'play', 19: 'pause', 10252: 'playpause', 413: 'stop',
    417: 'ff', 412: 'rw',
    427: 'chup', 428: 'chdown', 33: 'chup', 34: 'chdown',
    403: 'red', 404: 'green', 405: 'yellow', 406: 'blue',
    10073: 'chlist', 457: 'info', 10140: 'subtitle'
  };
  for (var d = 0; d <= 9; d++) KEYMAP[48 + d] = 'digit' + d;
  // Teclado de PC para testes no navegador
  KEYMAP[32] = 'playpause'; KEYMAP[82] = 'red'; KEYMAP[71] = 'green';
  KEYMAP[89] = 'yellow'; KEYMAP[66] = 'blue'; KEYMAP[73] = 'info';

  function registerKeys() {
    if (name !== 'tizen') return;
    try {
      var keys = ['MediaPlay', 'MediaPause', 'MediaPlayPause', 'MediaStop',
        'MediaFastForward', 'MediaRewind', 'ChannelUp', 'ChannelDown',
        'ColorF0Red', 'ColorF1Green', 'ColorF2Yellow', 'ColorF3Blue',
        'Info', 'ChannelList', 'Caption',
        '0', '1', '2', '3', '4', '5', '6', '7', '8', '9'];
      var supported = tizen.tvinputdevice.getSupportedKeys().map(function (k) { return k.name; });
      keys.forEach(function (k) {
        if (supported.indexOf(k) >= 0) {
          try { tizen.tvinputdevice.registerKey(k); } catch (e) { /* ignora */ }
        }
      });
    } catch (e) { console.warn('registerKeys', e); }
  }

  function actionFor(evt) {
    return KEYMAP[evt.keyCode] || null;
  }

  function exit() {
    try {
      if (name === 'tizen') { tizen.application.getCurrentApplication().exit(); return; }
      if (name === 'webos') {
        if (window.webOS && webOS.platformBack) { webOS.platformBack(); return; }
        window.close(); return;
      }
    } catch (e) { console.warn('exit', e); }
    TL.toast && TL.toast('Saindo (no navegador não há o que fechar)');
  }

  // Evita que o protetor de tela da Samsung ligue durante a reprodução
  function setScreenSaver(on) {
    if (name !== 'tizen') return;
    try {
      webapis.appcommon.setScreenSaver(
        on ? webapis.appcommon.AppCommonScreenSaverState.SCREEN_SAVER_ON
           : webapis.appcommon.AppCommonScreenSaverState.SCREEN_SAVER_OFF);
    } catch (e) { /* ignora */ }
  }

  return {
    name: name,
    isTizen: name === 'tizen',
    isWebOS: name === 'webos',
    isBrowser: name === 'browser',
    hasAVPlay: function () { return name === 'tizen' && typeof window.webapis !== 'undefined' && !!webapis.avplay; },
    registerKeys: registerKeys,
    actionFor: actionFor,
    exit: exit,
    setScreenSaver: setScreenSaver
  };
})();
