const test = require('node:test');
const assert = require('node:assert/strict');
const { KEY, validateRecord, normalizeDB, createOfficeStore } = require('../assets/office.js');
function fixture(seed) {
  const values = new Map(seed ? [[KEY, seed]] : []), writes = [];
  let denied = false;
  const storage = { getItem: key => values.get(key) ?? null, setItem(key, value) { if (denied) throw Error('Quota'); values.set(key, value); writes.push(key); } };
  let now = 1000;
  const store = createOfficeStore(storage, () => now++);
  return { store, values, writes, deny(value) { denied = value; }, storage };
}
const task = changes => ({ title: 'Préparer le point de service', due: '2026-12-01', priority: 'normal', status: 'todo', ...changes });
const event = changes => ({ title: 'Rendez-vous de démonstration', date: '2026-12-02', time: '09:30', place: 'Bureau', note: '', ...changes });
const note = changes => ({ title: 'Repères', body: 'Préparer les dossiers de la journée.', pinned: false, ...changes });

test('office tasks persist through create, status changes and deletion without touching other app keys', () => {
  const { store, values, writes } = fixture(); values.set('other-app', 'preserved');
  const created = store.upsert('grace', 'tasks', task()); assert.equal(created.ok, true);
  const changed = store.upsert('grace', 'tasks', { ...created.value, status: 'inprogress', priority: 'high' }); assert.equal(changed.ok, true);
  assert.equal(changed.value.createdAt, created.value.createdAt); assert.ok(changed.value.updatedAt > created.value.updatedAt);
  const reopened = createOfficeStore({ getItem: key => values.get(key) ?? null, setItem() {} });
  assert.equal(reopened.getUser('grace').tasks[0].status, 'inprogress');
  assert.equal(reopened.getUser('grace').tasks[0].priority, 'high');
  assert.equal(store.remove('grace', 'tasks', created.value.id).ok, true);
  assert.equal(store.getUser('grace').tasks.length, 0);
  assert.equal(values.get('other-app'), 'preserved'); assert.ok(writes.every(key => key === KEY));
});

test('tasks, agenda and notes stay scoped to their owning demonstration account', () => {
  const { store } = fixture();
  const first = store.upsert('grace', 'notes', note()).value;
  store.upsert('patrick', 'tasks', task()); store.upsert('grace', 'events', event());
  assert.equal(store.getUser('grace').tasks.length, 0); assert.equal(store.getUser('patrick').notes.length, 0);
  assert.equal(store.upsert('patrick', 'notes', { ...first, title: 'Changed by another account' }).ok, false);
  assert.equal(store.remove('patrick', 'notes', first.id).ok, false);
  assert.equal(store.getUser('grace').notes[0].title, 'Repères');
  const exposed = store.getUser('grace'); exposed.notes[0].title = 'Mutated copy';
  assert.equal(store.getUser('grace').notes[0].title, 'Repères');
  assert.deepEqual(store.getUser('constructor'), { tasks: [], events: [], notes: [] });
});

test('office validation rejects invalid dates, statuses, empty content and excessive lengths', () => {
  assert.equal(validateRecord('tasks', task({ due: '2026-02-30' })).ok, false);
  assert.equal(validateRecord('tasks', task({ status: 'unknown' })).ok, false);
  assert.equal(validateRecord('tasks', task({ priority: 'urgent' })).ok, false);
  assert.equal(validateRecord('tasks', task({ title: ' ' })).ok, false);
  assert.equal(validateRecord('events', event({ date: '' })).ok, false);
  assert.equal(validateRecord('events', event({ time: '24:00' })).ok, false);
  assert.equal(validateRecord('events', event({ place: 'x'.repeat(181) })).key, 'place');
  assert.equal(validateRecord('notes', note({ body: ' ' })).ok, false);
  assert.equal(validateRecord('notes', note({ body: 'x'.repeat(12001) })).ok, false);
  assert.equal(validateRecord('events', event({ date: '2028-02-29', time: '' })).ok, true);
  assert.equal(validateRecord('tasks', task({ due: '' })).ok, true);
});

test('failed office writes roll back additions, updates and deletes, and can be retried', () => {
  const { store, deny, values } = fixture();
  const created = store.upsert('grace', 'notes', note()).value, before = values.get(KEY);
  deny(true);
  assert.equal(store.upsert('grace', 'tasks', task()).ok, false);
  assert.equal(store.upsert('grace', 'notes', { ...created, pinned: true }).ok, false);
  assert.equal(store.remove('grace', 'notes', created.id).ok, false);
  assert.equal(store.getUser('grace').tasks.length, 0); assert.equal(store.getUser('grace').notes[0].pinned, false); assert.equal(values.get(KEY), before);
  deny(false); assert.equal(store.upsert('grace', 'notes', { ...created, pinned: true }).ok, true);
  assert.equal(store.getUser('grace').notes[0].pinned, true);
});

test('malformed office storage is preserved and cannot be silently overwritten', () => {
  for (const raw of ['not json', JSON.stringify({ version: 9, users: {} }), JSON.stringify({ version: 1, users: { grace: { tasks: [], events: [] } } })]) {
    const { store, values } = fixture(raw); assert.ok(store.getError());
    assert.equal(store.upsert('grace', 'tasks', task()).ok, false); assert.equal(values.get(KEY), raw);
  }
  const denied = createOfficeStore({ getItem() { throw Error('Denied'); }, setItem() { throw Error('Denied'); } });
  assert.equal(denied.upsert('grace', 'notes', note()).ok, false);
  assert.equal(normalizeDB({ version: 1, users: [] }), null);
});

test('agenda details and note pin state survive a full reload', () => {
  const { store, storage } = fixture();
  store.upsert('grace', 'events', event({ note: 'Apporter le dossier de démonstration.' }));
  store.upsert('grace', 'notes', note({ pinned: true, body: '<script>local text only</script>' }));
  const reread = createOfficeStore(storage).getUser('grace');
  assert.equal(reread.events[0].time, '09:30'); assert.equal(reread.events[0].note, 'Apporter le dossier de démonstration.');
  assert.equal(reread.notes[0].pinned, true); assert.equal(reread.notes[0].body, '<script>local text only</script>');
});
