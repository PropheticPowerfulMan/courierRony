const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const clone = value => JSON.parse(JSON.stringify(value));
function fixture(role = 'agent') {
  const ids = new Map(), renders = [], sanitised = [], checks = [false, true, false].map(checked => ({ checked })), sections = [true, false].map(open => ({ open }));
  const bodyClasses = new Set(['correspondence-open']);
  let context, document;
  const field = (attributes = {}) => ({ value: '', dataset: {}, selectionStart: 0, selectionEnd: 0, parentElement: null, isConnected: true, attributes, hasAttribute(name) { return Object.hasOwn(this.attributes, name); }, setAttribute(name, value) { this.attributes[name] = value; }, focus() { document.activeElement = this; }, setSelectionRange(start, end) { this.selectionStart = start; this.selectionEnd = end; } });
  const amount = field(), note = field({ 'data-c': '' }), pin = field(), paper = { innerHTML: '<p>HTML de contrôle</p>' }, controls = ['form', 'preview'].map(editorView => ({ dataset: { editorView }, setAttribute() {} }));
  amount.dataset.k = 'montant'; amount.value = '12,'; note.value = 'Remarque en cours\n '; pin.value = '7654';
  const modal = { id: 'modal', hidden: true, parentElement: null }, toast = { id: 'toast', parentElement: null };
  const content = { scrollTop: 137 };
  function makeDialog() {
    const dialog = { id: 'correspondence-dialog', open: true, closed: 0, contains(node) { return node?.parentElement === this; }, close() { this.closed++; this.open = false; }, remove() { ids.delete(this.id); }, querySelector(selector) { return selector === '.correspondence-dialog-body' ? content : selector === '[data-c]' ? note : null; }, querySelectorAll(selector) { return selector === '[data-k]' ? [amount] : []; } };
    for (const node of [amount, note, pin, modal, toast]) node.parentElement = dialog;
    ids.set(dialog.id, dialog); return dialog;
  }
  const originalDialog = makeDialog(); ids.set('modal', modal); ids.set('toast', toast); ids.set('paper', paper); ids.set('okbtn', { disabled: true });
  document = { activeElement: amount, body: { dataset: { editorView: 'form' }, classList: { add(name) { bodyClasses.add(name); }, remove(name) { bodyClasses.delete(name); } }, appendChild(node) { node.parentElement = this; } },
    getElementById: id => ids.get(id) || null,
    querySelector(selector) { return selector === '[data-c]' ? note : selector.startsWith('#') ? ids.get(selector.slice(1)) || null : null; },
    querySelectorAll(selector) { return selector === '[data-chk]' ? checks : selector === '#form details' ? sections : selector === '[data-editor-view]' ? controls : []; }, addEventListener() {} };
  const user = { id: role === 'sec' ? 'sec1' : role === 'dir' ? 'dir' : role === 'hier' ? 'cb1' : 'grace', role, me: role === 'hier' ? 'cb1' : undefined, p: 'do-not-capture-this-password' };
  const records = [
    { id: 1, owner: 'grace', chef: 'cb1', tpl: 'conge', status: 'soumis', v: { nom: 'Grace', items: [['', '']] }, log: [{ t: 100, who: 'Grace', a: 'Envoyé' }] },
    { id: 2, owner: 'grace', chef: 'cb1', tpl: 'aide', status: 'retourne', v: { nom: 'Grace', montant: '', items: [['', '']] }, log: [{ t: 80, who: 'Secrétariat', a: 'Renvoyé' }] },
    { id: 3, owner: 'patrick', chef: 'cb1', tpl: 'aide', status: 'brouillon', v: { nom: 'Patrick', items: [['', '']] }, log: [{ t: 70, who: 'Patrick', a: 'Créé' }] }
  ];
  context = { console, document, U: user, V: { role, screen: 'list', tab: 0, id: null, me: 'cb1' }, E: { sentinel: true }, S: { sentinel: true }, editBaseline: 'existing-baseline', reviewDirty: false,
    T: { conge: {}, aide: {}, attest: {} }, byId: id => records.find(record => record.id === id), vis: () => records.filter(record => context.U.role !== 'agent' || record.owner === context.U.id), resolve: () => ({ id: 'cb1' }),
    sanitizeLetterHTML(html) { sanitised.push(html); return '<p>HTML assaini</p>'; }, fit() {}, closeModal() { modal.hidden = true; }, confirmLeave: () => true,
    render() { renders.push(context.V.screen); if (['edit', 'review', 'view'].includes(context.V.screen)) { makeDialog(); amount.value = context.S?.montant || ''; note.value = ''; checks.forEach(check => { check.checked = false; }); } }
  };
  context.window = context; vm.createContext(context); vm.runInContext(fs.readFileSync(path.join(__dirname, '../assets/correspondence.js'), 'utf8'), context, { filename: 'correspondence.js' });
  context.PalatinCorrespondence.begin();
  const newDraft = () => {
    context.V.screen = 'edit'; context.V.id = null;
    context.E = { id: null, tpl: 'aide', owner: user.id, chef: 'cb1', status: 'brouillon', year: 2026, v: { nom: '', montant: '12,', sit: 'Rédaction encore incomplète\n', items: [['', '']] }, log: [] };
    context.S = context.E.v; context.editBaseline = JSON.stringify({ ...context.E, v: { ...context.E.v, montant: '' } });
    return context.PalatinCorrespondence.captureDraft();
  };
  const review = () => { context.V.screen = 'review'; context.V.id = 1; context.reviewDirty = false; return context.PalatinCorrespondence.captureDraft(); };
  function state() { return JSON.stringify({ V: context.V, E: context.E, S: context.S, baseline: context.editBaseline, dirty: context.reviewDirty, records, note: note.value, checks: checks.map(check => check.checked), classes: [...bodyClasses], dialogOpen: ids.get('correspondence-dialog')?.open, active: context.PalatinCorrespondence.isActive(), renders }); }
  return { context, api: context.PalatinCorrespondence, newDraft, review, state, records, note, amount, pin, checks, sections, renders, sanitised, originalDialog, ids };
}
function assertRejectedWithoutMutation(f, snapshot) {
  const before = f.state(), dialog = f.ids.get('correspondence-dialog');
  const result = f.api.restoreDraft(snapshot);
  assert.equal(result.ok, false); assert.equal(f.state(), before); assert.equal(f.ids.get('correspondence-dialog'), dialog);
}
test('correspondence capture preserves an incomplete new draft without credentials or a commit', () => {
  const f = fixture(), snapshot = f.newDraft(), recordsBefore = JSON.stringify(f.records);
  const untouched = f.state(); f.api.captureDraft(); assert.equal(f.state(), untouched);
  assert.equal(snapshot.editor.id, null); assert.equal(snapshot.editor.v.nom, ''); assert.equal(snapshot.editor.v.montant, '12,'); assert.equal(snapshot.editor.v.sit, 'Rédaction encore incomplète\n');
  assert.deepEqual(Array.from(snapshot.sections), [true, false]); assert.equal(snapshot.scrollTop, 137); assert.equal(snapshot.origin.screen, 'list');
  f.context.E.v.montant = '99,'; assert.equal(snapshot.editor.v.montant, '12,');
  assert.doesNotMatch(JSON.stringify(snapshot), /7654|do-not-capture-this-password|"pin"|"password"/);
  assert.equal(f.renders.length, 0); assert.equal(JSON.stringify(f.records), recordsBefore);
});
test('review capture retains remark-only edits, checks and sanitised letter without the signature PIN', () => {
  const f = fixture('sec'); f.context.document.activeElement = f.pin;
  const snapshot = f.review();
  assert.equal(snapshot.review.note, 'Remarque en cours\n '); assert.deepEqual(Array.from(snapshot.review.checks), [false, true, false]); assert.equal(snapshot.review.dirty, false);
  assert.equal(snapshot.review.html, '<p>HTML assaini</p>'); assert.equal(f.sanitised.length, 1);
  assert.doesNotMatch(JSON.stringify(snapshot), /7654|do-not-capture-this-password|"pin"|"password"/);
  assert.equal(f.renders.length, 0); assert.equal(f.records[0].status, 'soumis');
});
test('a recovered draft can only be reopened for its own active account', () => {
  const f = fixture(), snapshot = f.newDraft(); f.context.U = { id: 'patrick', role: 'agent' };
  assertRejectedWithoutMutation(f, snapshot);
  const own = fixture(), other = own.newDraft(); other.editor.id = 3; other.revision = JSON.stringify(['brouillon', 1, 70]);
  assertRejectedWithoutMutation(own, other);
});
test('changed status or revision refuses restoration before touching the current window', () => {
  for (const mutate of [record => { record.status = 'visa'; }, record => { record.log[0].t = 101; }, record => { record.log.push({ t: 102, a: 'Nouvelle étape' }); }]) {
    const f = fixture('sec'), snapshot = f.review(); mutate(f.records[0]); assertRejectedWithoutMutation(f, snapshot);
  }
});
test('an actor without the current review role cannot reopen a review snapshot', () => {
  const f = fixture('sec'), snapshot = f.review(); f.context.U = { id: 'sec1', role: 'agent' };
  assertRejectedWithoutMutation(f, snapshot);
});
test('malformed editor shapes fail atomically without replacing any active state', () => {
  const cases = [snapshot => { snapshot.editor.v = null; }, snapshot => { snapshot.editor.v = []; }, snapshot => { snapshot.editor.v.items = null; }, snapshot => { snapshot.editor.v.items = [['one']]; }, snapshot => { snapshot.editor.v.items = [[{}, '1']]; }, snapshot => { snapshot.editor.v.nom = { nested: true }; }, snapshot => { snapshot.editor.log = {}; }, snapshot => { snapshot.view.id = '2'; snapshot.editor.id = '2'; }];
  for (const mutate of cases) { const f = fixture(), snapshot = clone(f.newDraft()); mutate(snapshot); assertRejectedWithoutMutation(f, snapshot); }
});
test('malformed review payloads are rejected before clearing or repainting a window', () => {
  const cases = [review => { review.checks = 'not-an-array'; }, review => { review.checks = { 0: true }; }, review => { review.checks = [true, 'true', false]; }, review => { review.note = {}; }, review => { review.html = 7; }, review => { review.dirty = 'false'; }];
  for (const mutate of cases) { const f = fixture('sec'), snapshot = clone(f.review()); mutate(snapshot.review); assertRejectedWithoutMutation(f, snapshot); }
});
test('valid new draft recovery restores raw fields without adding a courrier or validation', () => {
  const f = fixture(), snapshot = f.newDraft(), originalRecords = JSON.stringify(f.records);
  f.context.E.v.montant = 'unrelated';
  assert.equal(f.api.restoreDraft(snapshot).ok, true);
  assert.equal(f.context.E.v.montant, '12,'); assert.equal(f.context.E.v.nom, ''); assert.equal(f.context.S, f.context.E.v);
  assert.equal(f.context.V.screen, 'edit'); assert.equal(f.context.editBaseline, snapshot.baseline); assert.equal(JSON.stringify(f.records), originalRecords);
});
