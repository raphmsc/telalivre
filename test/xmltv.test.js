// Teste do leitor XMLTV: node test/xmltv.test.js
const fs = require('fs'), path = require('path'), assert = require('assert');
global.TL = {};
const load = (f) => eval(fs.readFileSync(path.join(__dirname, '../src/js', f), 'utf8'));
load('core/util.js'); load('services/xmltv.js');

const xml = `<?xml version="1.0" encoding="utf-8"?><tv>
<channel id="TelecineAction.br"><display-name>Telecine Action HD</display-name></channel>
<channel id=""><display-name>Sem Id</display-name></channel>
<programme start="20261209130000 -0300" stop="20261209143000 -0300" channel="TelecineAction.br">
  <title lang="pt">Velozes &amp; Furiosos</title><desc><![CDATA[Ação <b>na</b> rua]]></desc></programme>
<programme start="20261209143000 -0300" stop="20261209160000 -0300" channel="TelecineAction.br"><title>Filme 2</title></programme>
<programme start="20261201000000 +0000" stop="20261201010000 +0000" channel="TelecineAction.br"><title>Antigo</title></programme>
</tv>`;

// 13:00 -03:00 = 16:00 UTC
assert.equal(TL.xmltv.time('20261209130000 -0300'), Date.UTC(2026, 11, 9, 16, 0, 0));
const now = Date.UTC(2026, 11, 9, 16, 30);
const g = TL.xmltv.parse(xml, now);
const p = g.byId['TelecineAction.br'];
assert.equal(p.length, 2, 'descarta o que já acabou fora da janela');
assert.equal(p[0].title, 'Velozes & Furiosos');
assert.equal(p[0].desc, 'Ação <b>na</b> rua');
assert.equal(p[1].desc, '');
// "Telecine Action 4K" da lista casa com "Telecine Action HD" do guia
assert.equal(g.byName['telecineaction'], 'TelecineAction.br');
assert.ok(!('semid' in g.byName), 'canal sem id é ignorado');
console.log('xmltv ok');
