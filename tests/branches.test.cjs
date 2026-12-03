const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const api = require('../assets/branches.js');
const { parseColor, contrastRatio } = require('../scripts/lib/contrast-audit.cjs');
const source = fs.readFileSync(path.join(__dirname, '../assets/siga-core.js'), 'utf8');
const roster = JSON.parse(source.match(/const DANTIC_ROSTER=(\[[^\n]+\]);/)[1]);
const external = JSON.parse(source.match(/const DANTIC_OFFCADRE=(\[[^\n]+\]);/)[1]);
const applications = 'DIVISION BASE DE DONNÉES ET DÉVELOPPEMENT DES APPLICATIONS';

test('every documented service receives a stable, unique identity without inferring rank', () => {
  const seen = new Set();
  for (const p of [...roster, ...external]) {
    const item = api.resolve(p);
    assert.equal(item.known, true, p.division + ' / ' + p.bureau);
    assert.equal(item.id, api.resolve({ ...p, name: 'Autre personne', grade: 'Autre grade' }).id);
    seen.add(item.id);
  }
  assert.equal(seen.size, api.catalog.length);
  for (const key of ['id', 'code', 'color', 'darkColor', 'glyph']) assert.equal(new Set(api.catalog.map(item => item[key])).size, api.catalog.length, key + ' is unique');
});

test('accent, case and BUREAU prefix differences resolve to the same reference', () => {
  const a = api.resolve({ division: applications, bureau: 'BUREAU ÉTUDES ET DÉVELOPPEMENT DES APPLICATIONS' });
  const b = api.resolve({ prof: { division: 'Division base de donnees et developpement des applications', bureau: 'Études Et Développement Des Applications' } });
  assert.equal(a.id, 'developpement'); assert.equal(b.id, a.id);
  assert.equal(api.resolve({ division: 'DANTIC', bureau: 'Direction DANTIC' }).id, 'direction');
  assert.equal(api.resolve({ division: 'DIRECTION DANTIC', bureau: 'BUREAU SECRETARIAT DE DIRECTION' }).id, 'secretariat');
});

test('transfers change the displayed branch while ambiguous or new affiliations remain explicit', () => {
  const profile = { division: applications, bureau: 'BUREAU ADMINISTRATION DES BASES DES DONNÉES' };
  assert.equal(api.resolve(profile).id, 'bases-donnees');
  profile.bureau = 'BUREAU ÉTUDES ET DÉVELOPPEMENT DES APPLICATIONS';
  assert.equal(api.resolve(profile).id, 'developpement');
  assert.equal(api.resolve({ division: applications, bureau: 'Archives' }).known, false);
  assert.equal(api.resolve({ bureau: 'Archives' }).known, false);
  const unknown = api.resolve({ division: 'Nouvelle division', bureau: 'Archives' });
  assert.equal(unknown.code, 'À CL.'); assert.equal(unknown.label, 'Archives');
  assert.equal(unknown.id, api.resolve({ division: 'NOUVELLE DIVISION', bureau: 'BUREAU Archives' }).id);
  assert.equal(api.resolve({ division: applications, bureau: '' }).id, 'applications-direct');
});

test('all color pairs retain normal-text contrast in both themes', () => {
  for (const item of [...api.catalog, api.resolve({})]) {
    assert.ok(contrastRatio(parseColor(item.color), parseColor(item.soft)) >= 4.5, item.id + ' light');
    assert.ok(contrastRatio(parseColor(item.darkColor), parseColor(item.darkSoft)) >= 4.5, item.id + ' dark');
  }
});

test('badges expose text and symbols safely, and no arbitrary input can supply CSS', () => {
  const badge = api.badge({ division: applications, bureau: 'Études et Développement des Applications' }, { compact: true });
  assert.ok(badge.includes('APP·02')); assert.ok(badge.includes('branch-label-sr')); assert.ok(badge.includes('<svg'));
  assert.ok(badge.includes('Études et Développement des applications'));
  const dirty = api.badge({ division: '"><script>alert(1)</script>', bureau: '<img src=x onerror=alert(1)>' });
  assert.equal(dirty.includes('<script>'), false); assert.equal(dirty.includes('<img'), false); assert.ok(dirty.includes('&lt;img'));
  const attrs = api.attributes({ known: true, id: 'fake', familyId: '"><script>', color: 'red;position:fixed' });
  assert.equal(attrs.includes('<script>'), false); assert.equal(attrs.includes('position:fixed'), false);
  assert.ok(attrs.includes('--branch-light:#56616e'));
});

test('the atlas explains meanings without disclosing names, phones or grades', () => {
  const html = api.legendHTML([{ ...roster[0], name: 'PRIVATE_NAME', phone: 'PRIVATE_PHONE', grade: 'PRIVATE_GRADE' }, { division: 'Nouveau service', bureau: '<b>Service à qualifier</b>' }]);
  assert.equal(html.includes('PRIVATE_NAME'), false); assert.equal(html.includes('PRIVATE_PHONE'), false); assert.equal(html.includes('PRIVATE_GRADE'), false);
  assert.ok(html.includes('data-branch-query')); assert.ok(html.includes('ils n’indiquent ni le grade, ni les droits'));
  assert.ok(html.includes('&lt;b&gt;Service à qualifier&lt;/b&gt;'));
  assert.ok(html.includes('data-branch-family-group="non-cartographie"'));
  assert.equal(api.legendHTML([{ division: 'Nouveau service', bureau: 'RETIRED', active: false }]).includes('RETIRED'), false);
});

test('atlas search accepts codes without decorative separators and accent differences', () => {
  const application = api.catalog.find(item => item.id === 'developpement');
  const searchable = application.label + ' ' + application.code + ' ' + application.familyLabel;
  for (const query of ['APP02', 'app 02', 'APP·02', 'App.02', 'développement', 'ETUDES']) assert.equal(api.matchesQuery(searchable, query), true, query);
  assert.equal(api.matchesQuery(searchable, 'DOC01'), false);
  assert.equal(api.matchesQuery('Sécurité Informatique RÉS·03', 'res03'), true);
  assert.equal(api.matchesQuery(searchable, ''), true);
});
