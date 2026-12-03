const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const { KEY, createModel, normalize, validateAsset } = require('../assets/resources.js');

const directory = () => [
  { code: '101', mat: '100 001', name: 'Agent Alpha', bureau: 'Études', division: 'Division A', active: true },
  { code: '102', mat: '100 002', name: 'Agent Beta', bureau: 'Support', division: 'Division A', active: true },
  { code: '103', mat: '100 003', name: 'Agent Gamma', bureau: 'Études', division: 'Division B', active: true },
  { code: '201', mat: '200 001', name: 'Chef Alpha', bureau: 'Études', division: 'Division A', active: true },
  { code: '202', mat: '200 002', name: 'Chef Division', bureau: '', division: 'Division A', active: true }
];
const users = () => [
  { id: 'agent', role: 'agent', name: 'Agent Alpha', prof: { mat: '100 001' } },
  { id: 'other', role: 'agent', name: 'Agent Beta', prof: { mat: '100 002' } },
  { id: 'hier', role: 'hier', me: 'cb1', name: 'Chef Alpha', prof: { mat: '200 001', bureau: 'BUREAU ÉTUDES', division: 'Division A' } },
  { id: 'division', role: 'hier', me: 'cd', name: 'Chef Division', prof: { mat: '200 002', bureau: '', division: 'Division A' } },
  { id: 'sec', role: 'sec', name: 'Secrétariat', prof: {} },
  { id: 'dir', role: 'dir', name: 'Direction', prof: {} }
];
const asset = changes => ({ inventory: 'MAT-001', label: 'Ordinateur de démonstration', serial: '', category: 'Informatique', condition: 'bon', location: 'Bureau 01', acquisitionDate: '', assigneeCode: '101', ...changes });
function fixture(raw) {
  const values = new Map(raw === undefined ? [] : [[KEY, raw]]), writes = [], staff = directory(), accounts = users();
  let denied = false, readDenied = false, now = 1000;
  const storage = { getItem(key) { if (readDenied) throw Error('Denied'); return values.get(key) ?? null; }, setItem(key, value) { if (denied) throw Error('Quota'); values.set(key, value); writes.push(key); } };
  const options = { storage, directory: staff, users: accounts, clock: () => now++ };
  const model = createModel(options), user = id => accounts.find(item => item.id === id);
  return { model, options, values, writes, storage, staff, accounts, user, deny: value => { denied = value; }, denyRead: value => { readDenied = value; } };
}

test('resources grants only secretary and director mutations, scopes bureau/division and agents in the model', () => {
  const f = fixture(), { model: m } = f;
  for (const id of ['agent', 'hier', 'division', 'other']) assert.equal(m.create(f.user(id), asset()).ok, false);
  const a = m.create(f.user('sec'), asset()).value;
  const b = m.create(f.user('dir'), asset({ inventory: 'MAT-002', assigneeCode: '102' })).value;
  m.create(f.user('dir'), asset({ inventory: 'MAT-003', assigneeCode: '103' }));
  assert.deepEqual(m.list(f.user('agent')).map(item => item.id), [a.id]);
  assert.deepEqual(m.list(f.user('other')).map(item => item.id), [b.id]);
  assert.equal(m.list(f.user('hier')).length, 1);
  assert.equal(m.list(f.user('division')).length, 2);
  assert.equal(m.list(f.user('sec')).length, 3);
  assert.equal(m.edit(f.user('agent'), a.id, asset({ label: 'Forbidden', reason: 'Correction' }), a.revision).ok, false);
  assert.equal(m.move(f.user('hier'), a.id, { action: 'retour', reason: 'Forbidden' }, a.revision).ok, false);
  assert.equal(m.verify(f.user('hier'), b.id, { result: 'present', reason: 'Hors périmètre' }, b.revision).ok, false);
  assert.equal(m.list({ ...f.user('hier'), me: 'cd' }).length, 1, 'a forged division flag cannot enlarge a known bureau account');
  assert.equal(m.list({ ...f.user('agent'), role: 'dir' }).length, 0);
  const copy = m.list(f.user('agent')); copy[0].log[0].note = 'tampered'; assert.notEqual(m.get(f.user('agent'), a.id).log[0].note, 'tampered');
});

test('resources validates inventory uniqueness, optional dates and directory custody without financial data', () => {
  const f = fixture(), m = f.model, sec = f.user('sec');
  const first = m.create(sec, asset({ inventory: ' Mat-001 ', purchaseValue: 99999 })).value;
  assert.equal(first.inventory, 'Mat-001'); assert.equal(first.bureau, 'Études');
  assert.equal(m.create(sec, asset({ inventory: 'mat-001' })).key, 'inventory');
  assert.equal(m.create(sec, asset({ inventory: 'MAT-002', assigneeCode: 'missing' })).ok, false);
  assert.equal(validateAsset(asset({ acquisitionDate: '2026-02-30' })).ok, false);
  assert.equal(validateAsset(asset({ acquisitionDate: '2028-02-29' })).ok, true);
  assert.equal(validateAsset(asset({ acquisitionDate: '' })).ok, true);
  assert.equal(validateAsset(asset({ inventory: '<script>' })).ok, false);
  assert.equal(validateAsset(asset({ location: ' ' })).ok, false);
  assert.equal(validateAsset(asset({ label: 'x'.repeat(161) })).ok, false);
  assert.equal(JSON.stringify(m.exportJSON(f.user('agent')).value).includes('purchaseValue'), false);
  assert.equal(m.edit(sec, first.id, asset({ reason: 'Changement illégal', assigneeCode: '102' }), first.revision).ok, false);
  assert.equal(m.edit(sec, first.id, asset({ reason: '' }), first.revision).ok, false);
});

test('resources records custody transitions, maintenance and irreversible logical retirement in append-only history', () => {
  const f = fixture(), m = f.model, sec = f.user('sec');
  let item = m.create(sec, asset({ assigneeCode: '' })).value;
  const move = (action, extra = {}) => { const result = m.move(sec, item.id, { action, reason: 'Mouvement de démonstration', ...extra }, item.revision); if (result.ok) item = result.value; return result; };
  assert.equal(move('retour').ok, false);
  assert.equal(move('dotation', { assigneeCode: '101' }).ok, true); assert.equal(item.status, 'affecte');
  const initialLog = structuredClone(item.log);
  assert.equal(move('transfert', { assigneeCode: '101' }).ok, false);
  assert.equal(move('transfert', { assigneeCode: '102', location: 'Support 02' }).ok, true);
  assert.equal(item.assigneeCode, '102'); assert.equal(item.bureau, 'Support');
  assert.deepEqual(item.log.slice(0, initialLog.length), initialLog);
  assert.equal(move('maintenance').ok, true); assert.equal(item.status, 'maintenance'); assert.equal(item.assigneeCode, '102');
  assert.equal(move('retour').ok, false);
  assert.equal(move('remise_service').ok, true); assert.equal(item.status, 'affecte');
  assert.equal(move('retour').ok, true); assert.equal(item.assigneeCode, '');
  assert.equal(move('pret', { assigneeCode: '101' }).ok, true); assert.equal(item.status, 'pret');
  assert.equal(move('reforme').ok, true); assert.equal(item.status, 'reforme');
  const before = f.values.get(KEY);
  assert.equal(move('remise_service').ok, false); assert.equal(move('dotation', { assigneeCode: '102' }).ok, false);
  assert.equal(m.edit(sec, item.id, asset({ reason: 'Trop tard' }), item.revision).ok, false);
  assert.equal(f.values.get(KEY), before); assert.equal(m.list(sec).length, 1);
  assert.equal(item.log.length, item.revision); assert.ok(item.log.every(entry => entry.by === 'sec' && entry.actor && entry.note && Number.isFinite(entry.at)));
  assert.ok(normalize(JSON.parse(f.values.get(KEY))));
});

test('agents can report only their own asset without changing custody; hierarchy logs scoped physical checks', () => {
  const f = fixture(), m = f.model, sec = f.user('sec');
  const first = m.create(sec, asset()).value;
  assert.equal(m.incident(f.user('other'), first.id, { reason: 'Impossible' }, first.revision).ok, false);
  assert.equal(m.verify(f.user('agent'), first.id, { reason: 'Impossible', result: 'present' }, first.revision).ok, false);
  const incident = m.incident(f.user('agent'), first.id, { reason: 'Écran endommagé', assigneeCode: '102', status: 'disponible' }, first.revision);
  assert.equal(incident.ok, true); assert.equal(incident.value.assigneeCode, '101'); assert.equal(incident.value.status, 'affecte');
  assert.equal(m.getSummary(sec).incidents, 1);
  const verified = m.verify(f.user('hier'), first.id, { result: 'ecart', reason: 'Écran à remplacer', assigneeCode: '102' }, incident.value.revision);
  assert.equal(verified.ok, true); assert.equal(verified.value.assigneeCode, '101'); assert.equal(m.getSummary(sec).incidents, 0);
  assert.equal(verified.value.log.at(-1).result, 'ecart');
});

test('a loan remains a loan after maintenance, store serialization and model reload', () => {
  const f = fixture(), m = f.model, sec = f.user('sec');
  let item = m.create(sec, asset({ assigneeCode: '' })).value;
  item = m.move(sec, item.id, { action: 'pret', assigneeCode: '101', reason: 'Prêt de démonstration' }, item.revision).value;
  item = m.move(sec, item.id, { action: 'maintenance', reason: 'Réparer sans transformer le prêt' }, item.revision).value;
  assert.equal(item.status, 'maintenance');
  const reopened = createModel(f.options), before = reopened.get(sec, item.id);
  assert.equal(before.log.at(-1).before.status, 'pret');
  const result = reopened.move(sec, item.id, { action: 'remise_service', reason: 'Réparation terminée, prêt maintenu' }, before.revision);
  assert.equal(result.ok, true); assert.equal(result.value.status, 'pret'); assert.equal(result.value.assigneeCode, '101');
  assert.equal(createModel(f.options).get(sec, item.id).status, 'pret');
  assert.ok(normalize(JSON.parse(f.values.get(KEY))));
});

test('inactive profiles cannot read or write, inactive holders cannot receive movements and directory transfers change scope', () => {
  const f = fixture(), m = f.model, sec = f.user('sec');
  const item = m.create(sec, asset()).value;
  f.staff[0].active = false;
  assert.deepEqual(m.list(f.user('agent')), []); assert.equal(m.getSummary(f.user('agent')), null);
  assert.equal(m.exportJSON(f.user('agent')).ok, false);
  assert.equal(m.incident(f.user('agent'), item.id, { reason: 'Retiré' }, item.revision).ok, false);
  assert.equal(m.create(sec, asset({ inventory: 'MAT-002' })).ok, false);
  assert.equal(m.get(sec, item.id).assigneeActive, false);
  f.staff[0].active = true; f.staff[0].bureau = 'Support';
  assert.equal(m.list(f.user('hier')).length, 0);
  assert.equal(m.list(f.user('division')).length, 1);
  assert.equal(m.list(f.user('agent')).length, 1);
});

test('incident counters follow append order even when a verification shares the same clock millisecond', () => {
  const f = fixture(), m = createModel({ ...f.options, clock: () => 1000 });
  let item = m.create(f.user('sec'), asset()).value;
  item = m.incident(f.user('agent'), item.id, { reason: 'Écran défectueux' }, item.revision).value;
  assert.equal(m.getSummary(f.user('sec')).incidents, 1);
  m.verify(f.user('hier'), item.id, { result: 'ecart', reason: 'Constat effectué sur place' }, item.revision);
  assert.equal(m.getSummary(f.user('sec')).incidents, 0);
});

test('quota failures preserve saved bytes and model state, and retry retains the original transaction', () => {
  const f = fixture(), m = f.model, sec = f.user('sec');
  const item = m.create(sec, asset()).value, before = f.values.get(KEY);
  f.deny(true);
  assert.equal(m.create(sec, asset({ inventory: 'MAT-002' })).ok, false);
  assert.equal(m.move(sec, item.id, { action: 'retour', reason: 'Restitution' }, item.revision).ok, false);
  assert.equal(m.get(sec, item.id).revision, item.revision); assert.equal(f.values.get(KEY), before);
  f.deny(false);
  assert.equal(m.move(sec, item.id, { action: 'retour', reason: 'Restitution' }, item.revision).ok, true);
  assert.ok(f.writes.every(key => key === KEY));
});

test('optimistic concurrency rejects stale tabs and stale records without losing external changes', () => {
  const f = fixture(), m = f.model, sec = f.user('sec');
  const item = m.create(sec, asset()).value, other = createModel(f.options);
  const changed = other.move(sec, item.id, { action: 'retour', reason: 'Retour autre onglet' }, item.revision); assert.equal(changed.ok, true);
  const external = f.values.get(KEY);
  assert.equal(m.edit(sec, item.id, asset({ reason: 'Ancienne version' }), item.revision).ok, false);
  assert.equal(f.values.get(KEY), external);
  assert.equal(m.edit(sec, item.id, asset({ reason: 'Ancienne version' }), item.revision).ok, false);
  assert.equal(m.get(sec, item.id).revision, changed.value.revision);
});

test('malformed, unreadable and tampered storage is preserved instead of overwritten or seeded', () => {
  for (const raw of ['bad json', '', 'null', JSON.stringify({ version: 1, revision: 0, assets: [{}] })]) {
    const f = fixture(raw); assert.ok(f.model.issue());
    assert.equal(f.model.create(f.user('sec'), asset()).ok, false);
    assert.equal(f.model.seedDemo().ok, true); assert.equal(f.values.get(KEY), raw); assert.equal(f.writes.length, 0);
  }
  const f = fixture(); const item = f.model.create(f.user('sec'), asset()).value;
  f.model.move(f.user('sec'), item.id, { action: 'retour', reason: 'Retour' }, item.revision);
  const tampered = JSON.parse(f.values.get(KEY)); tampered.assets[0].log[1].before.assigneeCode = '999'; assert.equal(normalize(tampered), null);
  tampered.assets[0].log.pop(); assert.equal(normalize(tampered), null);
  f.denyRead(true); assert.equal(f.model.reload(), false); assert.equal(f.model.create(f.user('sec'), asset({ inventory: 'NEW' })).ok, false);
});

test('JSON round trips validated scoped history, CSV guards formulas and seed never overwrites a nonvirgin registry', () => {
  const f = fixture(), m = f.model, sec = f.user('sec');
  m.create(sec, asset({ label: '=HYPERLINK("x")', serial: ' @SUM(1)', acquisitionDate: '2026-12-03' }));
  m.create(sec, asset({ inventory: 'MAT-002', assigneeCode: '102' }));
  const exported = m.exportJSON(f.user('agent')); assert.equal(exported.ok, true); assert.equal(exported.value.assets.length, 1); assert.equal(exported.value.scope, 'agent');
  const roundTrip = createModel({ ...f.options, storage: { getItem: () => JSON.stringify(exported.value), setItem() {} } });
  assert.equal(roundTrip.list(sec).length, 1); assert.equal(roundTrip.list(sec)[0].acquisitionDate, '2026-12-03');
  const csv = m.exportCSV(f.user('agent')); assert.equal(csv.ok, true); assert.match(csv.value, /'=/); assert.match(csv.value, /'@SUM/); assert.doesNotMatch(csv.value, /MAT-002/);
  const before = f.values.get(KEY); assert.equal(m.seedDemo().seeded, false); assert.equal(f.values.get(KEY), before);
  const fresh = fixture(); assert.equal(fresh.model.seedDemo().seeded, true); assert.equal(fresh.model.list(fresh.user('sec')).length, 3); assert.ok(fresh.model.list(fresh.user('sec')).every(item => item.demo));
  const count = fresh.writes.length; fresh.model.seedDemo(); assert.equal(fresh.writes.length, count);
  const intentionalEmpty = fixture(JSON.stringify({ version: 1, revision: 0, assets: [] })); intentionalEmpty.model.seedDemo(); assert.equal(intentionalEmpty.writes.length, 0);
});

function browserFixture() {
  const events = {}, nodes = new Map(), f = fixture();
  function field(name, value = '', tagName = 'INPUT', options = []) { return { name, value, tagName, options, type: 'text', selectionStart: 0, selectionEnd: 0, focus() { document.activeElement = this; }, setSelectionRange(start, end) { this.selectionStart = start; this.selectionEnd = end; }, setAttribute() {}, removeAttribute() {}, append(option) { this.options.push(option); } }; }
  const document = { activeElement: null, addEventListener(name, handler) { events[name] = handler; }, querySelector(selector) { return nodes.get(selector) || null; }, createElement(tagName) {
    if (tagName === 'option') return { value: '', textContent: '' };
    if (tagName !== 'dialog') return { click() {} };
    const dialog = { open: false, innerHTML: '', scrollTop: 0, setAttribute() {}, addEventListener() {}, showModal() { this.open = true; }, close() { this.open = false; }, remove() { nodes.delete('#resources-dialog'); nodes.delete('#resources-form'); }, contains(item) { return this.form?.fields.includes(item); }, querySelector() { return null; } };
    return dialog;
  }, body: { classList: { add() {}, remove() {} }, append(dialog) {
    nodes.set('#resources-dialog', dialog);
    if (!dialog.innerHTML.includes('id="resources-form"')) return;
    const fields = [];
    for (const match of dialog.innerHTML.matchAll(/<(input|select|textarea)\b([^>]*)(?:>([\s\S]*?)<\/\1>|>)/g)) {
      const [, tag, attrs, body = ''] = match, name = attrs.match(/name="([^"]*)"/)?.[1]; if (!name) continue;
      const options = tag === 'select' ? [...body.matchAll(/<option value="([^"]*)"([^>]*)>/g)].map(item => ({ value: item[1], selected: item[2].includes('selected') })) : [];
      const value = tag === 'input' ? attrs.match(/value="([^"]*)"/)?.[1] || '' : tag === 'select' ? (options.find(item => item.selected) || options[0])?.value || '' : body;
      fields.push(field(name, value, tag.toUpperCase(), options));
    }
    const form = { id: 'resources-form', fields, querySelectorAll: () => fields, elements: { namedItem: name => fields.find(item => item.name === name) } };
    dialog.form = form; nodes.set('#resources-form', form);
  } } };
  const context = { document, U: f.user('sec'), USERS: f.accounts, DB: { staffDirectory: f.staff }, localStorage: f.storage, addEventListener() {}, setTimeout() {}, toast() {}, sigaIsActiveUser: user => user.active !== false, console, Date, URL, Blob };
  context.window = context; vm.createContext(context); vm.runInContext(fs.readFileSync(require.resolve('../assets/resources.js'), 'utf8'), context);
  const click = (action, id = '') => events.click({ target: { closest: () => ({ dataset: { resAction: action, resId: id } }) } });
  return { ...f, context, api: context.SigaResources, nodes, document, events, click };
}

test('draft capture restores incomplete raw text and select values without business submission or storage writes', () => {
  const f = browserFixture(); f.click('new');
  const form = f.nodes.get('#resources-form'); assert.ok(form);
  form.elements.namedItem('inventory').value = '  MAT/incomplet  ';
  form.elements.namedItem('acquisitionDate').value = '2026-';
  form.elements.namedItem('reason').value = 'Observation\nencore ouverte  ';
  form.elements.namedItem('category').value = 'catégorie à revoir';
  const snapshot = f.api.captureDraft(); assert.ok(snapshot); assert.equal(f.api.hasUnsaved(), true);
  assert.equal(f.writes.length, 0); f.api.close(true);
  assert.equal(f.api.restoreDraft(snapshot).ok, true); assert.equal(f.writes.length, 0);
  const restored = f.api.captureDraft(); assert.equal(JSON.stringify(restored.fields), JSON.stringify(snapshot.fields)); assert.equal(restored.baseline, snapshot.baseline);
  assert.equal(f.api.restoreDraft({ ...snapshot, userId: 'other' }).ok, false);
  assert.equal(f.api.restoreDraft({ ...snapshot, fields: { ...snapshot.fields, password: 'secret' } }).ok, false);
  assert.equal(f.api.restoreDraft({ ...snapshot, fields: { ...snapshot.fields, reason: 'x'.repeat(5001) } }).ok, false);
});

test('quota and revoked-profile drafts remain capturable while restore refuses the revoked account', () => {
  const f = browserFixture(); f.click('new');
  const form = f.nodes.get('#resources-form');
  for (const [name, value] of Object.entries(asset())) if (form.elements.namedItem(name)) form.elements.namedItem(name).value = value;
  f.deny(true); f.events.submit({ target: form, preventDefault() {} });
  assert.equal(f.nodes.get('#resources-dialog').open, true); assert.equal(f.api.hasUnsaved(), true);
  assert.equal(f.api.captureDraft().fields.inventory, 'MAT-001'); assert.equal(f.writes.length, 0);
  f.context.U.active = false;
  const captured = f.api.captureDraft(); assert.ok(captured, 'raw draft remains exportable after a profile is revoked');
  assert.equal(f.api.restoreDraft(captured).ok, false); assert.equal(f.writes.length, 0);
});
