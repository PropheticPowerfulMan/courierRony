const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const finance = require('../assets/finance.js');
const office = require('../assets/office.js');
const { seedContrastFixtures } = require('../scripts/lib/contrast-fixtures.cjs');

function memory(initial = {}) {
  const data = new Map(Object.entries(initial));
  return { get length() { return data.size; }, getItem: key => data.get(key) ?? null, setItem: (key, value) => data.set(key, value), removeItem: key => data.delete(key) };
}

test('serialized visual fixtures pass the production finance and office validators', () => {
  const storage = memory(), now = new Date(2026, 11, 2, 12).getTime();
  const serialized = vm.runInNewContext('(' + seedContrastFixtures.toString() + ')');
  const metadata = serialized({ testContext: true, storage, now });
  const financial = JSON.parse(storage.getItem(finance.KEY)), personal = JSON.parse(storage.getItem(office.KEY));
  const bureaus = ['Secrétariat de Direction', 'BUREAU ADMINISTRATION DES BASES DES DONNÉES'];
  assert.ok(finance.normalize(financial, bureaus, ['sec1', 'cb2']));
  assert.ok(office.normalizeDB(personal));
  assert.equal(metadata.finance.expenses, 16);
  assert.deepEqual(new Set(financial.expenses.map(x => x.status)), new Set(['brouillon', 'a_valider', 'valide', 'paye']));
  assert.deepEqual(new Set(financial.expenses.map(x => x.currency)), new Set(['CDF', 'USD']));
  for (const id of metadata.office.accounts) {
    assert.equal(personal.users[id].tasks.length, 3);
    assert.equal(personal.users[id].events.length, 2);
    assert.equal(personal.users[id].notes.length, 2);
    assert.ok(personal.users[id].tasks.some(x => x.due < metadata.today && x.priority === 'high' && x.status === 'todo'));
    assert.ok(personal.users[id].tasks.some(x => x.status === 'done'));
  }
  const cb2 = { id: 'cb2', role: 'hier', prof: { bureau: bureaus[1] } };
  const secretary = { id: 'sec1', role: 'sec', prof: { bureau: bureaus[0] } };
  assert.equal(JSON.stringify(finance.getSummary(financial, cb2, { month: metadata.month })), JSON.stringify(metadata.finance.expectedCb2));
  assert.equal(JSON.stringify(finance.getSummary(financial, secretary, { month: metadata.month })), JSON.stringify(metadata.finance.expectedGlobal));
});

test('fixtures require deliberate test authorization and refuse every nonempty context', () => {
  assert.throws(() => seedContrastFixtures(), /disposable test context/);
  const storage = memory({ existing: 'untouched' });
  assert.deepEqual(seedContrastFixtures({ testContext: true, storage }), { seeded: false, reason: 'context-not-empty' });
  assert.equal(storage.length, 1);
  assert.equal(storage.getItem('existing'), 'untouched');
  assert.equal(storage.getItem(finance.KEY), null);
});

test('a partial fixture write rolls back instead of leaving an incomplete test database', () => {
  const storage = memory(), write = storage.setItem;
  storage.setItem = (key, value) => { if (key === office.KEY) throw Error('quota'); write(key, value); };
  assert.throws(() => seedContrastFixtures({ testContext: true, storage }), /quota/);
  assert.equal(storage.length, 0);
});
