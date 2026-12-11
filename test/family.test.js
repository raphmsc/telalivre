// node test/family.test.js — versões, classificação indicativa e data de lançamento
var assert = require('assert');
global.window = global;
global.localStorage = (function () { var m = {}; return { getItem: function (k) { return k in m ? m[k] : null; }, setItem: function (k, v) { m[k] = String(v); }, removeItem: function (k) { delete m[k]; }, get length() { return Object.keys(m).length; }, key: function (i) { return Object.keys(m)[i]; } }; })();
global.TL = {};
['core/util.js', 'core/storage.js', 'core/profile.js', 'services/releases.js'].forEach(function (f) {
  eval(require('fs').readFileSync(__dirname + '/../src/js/' + f, 'utf8'));
});
var U = TL.util;

assert.deepStrictEqual(U.verInfo('Coração Selvagem 4K [DV][HDR]').label, 'Dublado · 4K HDR');
assert.strictEqual(U.verInfo('Coração Selvagem [L]').label, 'Legendado · HD');
assert.strictEqual(U.verInfo('Filme FHD').q, 'Full HD');

var m = function (id, name, year) { return { kind: 'movie', id: id, name: name, title: U.cleanTitle(name).title, year: year }; };
var g = U.groupVersions([m('1', 'Coração Selvagem', 2026), m('2', 'Coração Selvagem [L]', 2026), m('3', 'Coração Selvagem 4K', 2026), m('4', 'Duna', 1984), m('5', 'Duna', 2021)]);
assert.strictEqual(g.length, 3);
assert.strictEqual(g[0].versions.length, 3);
assert.strictEqual(g[0].id, '1');                       // sem preferência: dublado
TL.store.set('verPref', { lang: 'Legendado' });
assert.strictEqual(U.groupVersions([m('1', 'X'), m('2', 'X [L]')])[0].id, '2');
TL.store.saveProgress('movie:3', 60000, 600000);        // versão com progresso vence
assert.strictEqual(U.groupVersions([m('1', 'Coração Selvagem', 2026), m('3', 'Coração Selvagem 4K', 2026)])[0].id, '3');

// perfis: dados separados; 'main' mantém as chaves antigas
TL.store.toggleFav('movie:1');
var kid = TL.profile.add('Ana', 8);
TL.profile.select(kid.id);
assert.strictEqual(TL.profile.tier(), 'kids');
assert.deepStrictEqual(TL.store.favs(), []);
assert.ok(TL.profile.certOk('L') && TL.profile.certOk('') && !TL.profile.certOk('12'));
TL.profile.select('main');
assert.deepStrictEqual(TL.store.favs(), ['movie:1']);
assert.ok(TL.profile.certOk('18'));

// assistido vale para qualquer versão
TL.store.markWatched('movie:2');
assert.ok(TL.store.isWatched({ kind: 'movie', id: '1', versions: [{ kind: 'movie', id: '1' }, { kind: 'movie', id: '2' }] }));

// data de lançamento: digital (BR/EUA) > cinema BR
var rd = { results: [{ iso_3166_1: 'BR', release_dates: [{ type: 3, release_date: '2026-11-05T00:00:00Z' }] }, { iso_3166_1: 'US', release_dates: [{ type: 3, release_date: '2026-10-23T00:00:00Z' }, { type: 4, release_date: '2026-12-08T00:00:00Z' }] }] };
assert.strictEqual(TL.releases._movieDate(rd), '2026-12-08');
assert.strictEqual(TL.releases._movieDate({ results: [rd.results[0]] }), '2026-11-05');
console.log('family ok');
