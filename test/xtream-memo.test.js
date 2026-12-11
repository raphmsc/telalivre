var calls = 0, fail = true;
global.TL = { util: { fetchJSON: function () { calls++; return new Promise(function (r, j) { setTimeout(function () { if (fail) { fail = false; j(new Error('x')); } else r([1]); }, 10); }); } } };
require('../src/js/sources/xtream.js');
var s = new TL.XtreamSource({ server: 'http://a', user: 'u', pass: 'p' });
var assert = require('assert');
(async function () {
  await Promise.all([s._get('a', null, true), s._get('a', null, true)]).catch(function () {});
  assert.strictEqual(calls, 1, 'dois pedidos simultâneos = 1 download');
  await s._get('a', null, true); assert.strictEqual(calls, 2, 'falha não fica guardada');
  await s._get('a', null, true); assert.strictEqual(calls, 2, 'sucesso fica guardado');
  console.log('memo ok');
})();

