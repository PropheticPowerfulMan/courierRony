const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const { createRecovery, KEY } = require('../assets/recovery.js');
const source = fs.readFileSync(path.join(__dirname, '../assets/siga-recovery.js'), 'utf8');
function field(id, value, type = 'text', dataset = {}) {
  return { id, value, type, dataset, checked: false, selectionStart: 1, selectionEnd: 3,
    focus() { this.focused = true; }, setSelectionRange(start, end) { this.selection = [start, end]; } };
}
function fixture(options = {}) {
  const state = { renders: 0, dismissed: 0, capture: 0, restore: 0, added: 0, fields: options.fields || [field('siga-setting-name', 'SIGA provisoire')], sections: [{ open: true }, { open: false }] };
  const container = { scrollTop: 90, querySelectorAll: selector => selector === 'details' ? state.sections : state.fields,
    querySelector: selector => selector === 'input[data-dfile]' ? state.fields.find(node => node.dataset.dfile !== undefined) : null };
  const base = { paint() {}, dismiss() { state.dismissed++; }, captureDraft() { state.capture++; return { kind: 'record' }; }, restoreDraft(value) { state.restore++; return { ok: true, delegated: value }; }, isActive: () => false };
  const context = { console, U: { id: 'sec1', role: 'sec' }, V: { screen: 'list', tab: 2, id: null }, SIGA_MOD: 'administration', SIGA_WORKFLOW_TYPE: 'conge', T: { conge: {}, rapport: {} }, SIGA_ADMIN_TAB: 'settings', SIGA_STAFF_EDIT_ID: null,
    LIBF: { type: 'Arrêté', ref: '', date: '2026-12-02', name: '', data: null, agents: [], all: false },
    window: { PalatinCorrespondence: Object.freeze(base), scrollY: 120, scrollTo(x, y) { state.scrolled = [x, y]; } },
    document: { activeElement: state.fields[0], getElementById: id => id === 'app' ? container : state.fields.find(node => node.id === id) },
    sigaAvailableModules: () => ['courrier', 'personnel', 'organigramme', 'agent-bureau', 'archives', 'workflow', 'reporting', 'administration', 'finance', 'office'],
    render() { state.renders++; options.render?.(state, context); },
    sigaHandleMx(button) { assert.equal(button.dataset.mx, 'person-add'); state.added++; state.fields.push(field('siga-new-name', '')); },
    save() { throw Error('Business writes are forbidden during restore'); }, DB: { personnel: [], audit: [] } };
  vm.createContext(context); vm.runInContext(source, context);
  return { context, state, base, api: context.window.PalatinCorrespondence, plain: value => JSON.parse(JSON.stringify(value)) };
}

test('SIGA capture preserves incomplete module fields, sections and pending PDF without credentials', () => {
  const name = field('siga-setting-name', 'SIGA non enregistré');
  const checkbox = field('', '', 'checkbox', { dg: 'agent1' }); checkbox.checked = true;
  const f = fixture({ fields: [name, field('private-password', 'secret', 'password'), field('selected-file', '', 'file'), checkbox] });
  f.context.LIBF = { ...f.context.LIBF, name: 'annexe.pdf', ref: 'N° 12,', data: 'data:application/pdf;base64,JVBERi0xLjQK', agents: ['agent1'] };
  const draft = f.api.captureDraft();
  assert.equal(draft.kind, 'siga-module'); assert.equal(draft.module, 'administration'); assert.equal(draft.fields.length, 2);
  assert.equal(draft.library.name, 'annexe.pdf'); assert.equal(draft.library.data, f.context.LIBF.data);
  assert.equal(draft.fields[1].checked, true); assert.doesNotMatch(JSON.stringify(draft), /secret|selected-file|private-password/);
  assert.equal(f.state.renders, 0); assert.equal(f.context.DB.audit.length, 0);
});

test('SIGA restore reinstates raw values, tab, staff edit, focus and sections without a business commit', () => {
  const f = fixture({ render(state) { state.fields = [field('siga-setting-name', 'Valeur enregistrée')]; state.sections = [{ open: false }, { open: true }]; } });
  f.context.SIGA_STAFF_EDIT_ID = 'DANTIC-001';
  const snapshot = f.api.captureDraft(); f.context.SIGA_MOD = 'courrier'; f.context.SIGA_ADMIN_TAB = 'cadre';
  assert.equal(f.api.restoreDraft(snapshot).ok, true);
  assert.equal(f.context.SIGA_MOD, 'administration'); assert.equal(f.context.SIGA_ADMIN_TAB, 'settings'); assert.equal(f.context.SIGA_STAFF_EDIT_ID, 'DANTIC-001');
  assert.equal(f.context.V.screen, 'list'); assert.equal(f.context.V.tab, 2); assert.equal(f.state.fields[0].value, 'SIGA provisoire');
  assert.equal(f.state.fields[0].focused, true); assert.deepEqual(f.state.fields[0].selection, [1, 3]);
  assert.deepEqual(f.state.sections.map(node => node.open), [true, false]); assert.deepEqual(f.state.scrolled, [0, 120]);
  assert.equal(f.context.DB.personnel.length, 0); assert.equal(f.context.DB.audit.length, 0);
});

test('SIGA workflow recovery restores the selected type before rendering and preserves raw steps without a business write', () => {
  const steps = 'Agent;\nSecrétariat <à compléter> & Directeur — saisie non enregistrée';
  const f = fixture({ fields: [field('siga-wftype', 'rapport', 'select-one'), field('siga-wfsteps', steps, 'textarea')], render(state, context) {
    assert.equal(context.SIGA_WORKFLOW_TYPE, 'rapport');
    state.fields = [field('siga-wftype', context.SIGA_WORKFLOW_TYPE, 'select-one'), field('siga-wfsteps', 'Proposition enregistrée', 'textarea')];
  } });
  f.context.SIGA_MOD = 'workflow'; f.context.SIGA_WORKFLOW_TYPE = 'rapport';
  const snapshot = f.api.captureDraft(); assert.equal(snapshot.workflowType, 'rapport');
  f.context.SIGA_MOD = 'courrier'; f.context.SIGA_WORKFLOW_TYPE = 'conge';
  assert.equal(f.api.restoreDraft(snapshot).ok, true);
  assert.equal(f.context.SIGA_MOD, 'workflow'); assert.equal(f.context.SIGA_WORKFLOW_TYPE, 'rapport');
  assert.equal(f.state.fields[0].value, 'rapport'); assert.equal(f.state.fields[1].value, steps);
  assert.equal(f.state.renders, 1); assert.equal(f.context.DB.audit.length, 0); assert.equal(f.context.DB.personnel.length, 0);
  f.context.SIGA_MOD = 'administration'; assert.equal(Object.hasOwn(f.api.captureDraft(), 'workflowType'), false);
});

test('SIGA workflow recovery accepts legacy field selections and defaults to leave when absent', () => {
  for (const selected of ['rapport', null]) {
    const initial = selected ? [field('siga-wftype', selected, 'select-one'), field('siga-wfsteps', 'Texte brut à conserver', 'textarea')] : [field('siga-wfsteps', 'Texte brut à conserver', 'textarea')];
    const expected = selected || 'conge';
    const f = fixture({ fields: initial, render(state, context) {
      assert.equal(context.SIGA_WORKFLOW_TYPE, expected);
      state.fields = selected ? [field('siga-wftype', context.SIGA_WORKFLOW_TYPE, 'select-one'), field('siga-wfsteps', '', 'textarea')] : [field('siga-wfsteps', '', 'textarea')];
    } });
    f.context.SIGA_MOD = 'workflow'; f.context.SIGA_WORKFLOW_TYPE = 'rapport';
    const snapshot = f.api.captureDraft(); delete snapshot.workflowType;
    f.context.SIGA_WORKFLOW_TYPE = 'conge';
    assert.equal(f.api.restoreDraft(snapshot).ok, true); assert.equal(f.context.SIGA_WORKFLOW_TYPE, expected);
    assert.equal(f.state.fields.at(-1).value, 'Texte brut à conserver'); assert.equal(f.context.DB.audit.length, 0);
  }
});

test('SIGA workflow recovery rejects unknown and inconsistent types before changing the workspace', () => {
  const f = fixture({ fields: [field('siga-wftype', 'rapport', 'select-one'), field('siga-wfsteps', 'Saisie intacte', 'textarea')] });
  f.context.SIGA_MOD = 'workflow'; const snapshot = f.api.captureDraft();
  for (const type of ['unknown', 'constructor', null, 42]) assert.equal(f.api.restoreDraft({ ...snapshot, workflowType: type }).ok, false);
  assert.equal(f.api.restoreDraft({ ...snapshot, workflowType: 'conge' }).ok, false);
  const legacy = f.plain(snapshot); delete legacy.workflowType; legacy.fields[0].value = 'unknown';
  assert.equal(f.api.restoreDraft(legacy).ok, false);
  assert.equal(f.state.renders, 0); assert.equal(f.state.dismissed, 0); assert.equal(f.context.SIGA_WORKFLOW_TYPE, 'conge');
  assert.equal(f.state.fields[1].value, 'Saisie intacte'); assert.equal(f.context.DB.audit.length, 0);
  f.state.fields[0].value = 'unknown'; assert.throws(() => f.api.captureDraft(), /circuit.*inconnu/);
});

test('SIGA module recovery checks current account, allowed modules and excludes Absences before rendering', () => {
  const f = fixture(), snapshot = f.api.captureDraft();
  for (const patch of [{ userId: 'dir' }, { module: 'absences' }, { module: 'finance' }, { module: 'office' }, { module: 'unknown' }]) {
    assert.equal(f.api.restoreDraft({ ...snapshot, ...patch }).ok, false);
  }
  assert.equal(f.state.renders, 0); assert.equal(f.state.dismissed, 0);
  f.context.sigaAvailableModules = () => ['courrier'];
  assert.equal(f.api.restoreDraft(snapshot).ok, false); assert.equal(f.state.renders, 0);
});

test('SIGA wraps the frozen correspondence API while delegating all record drafts unchanged', () => {
  const f = fixture(); assert.equal(Object.isFrozen(f.api), true); assert.equal(f.api.paint, f.base.paint);
  for (const screen of ['edit', 'review', 'view']) { f.context.V.screen = screen; assert.equal(f.api.captureDraft().kind, 'record'); }
  assert.equal(f.state.capture, 3); const original = { version: 1, editor: 'legacy' };
  assert.equal(f.api.restoreDraft(original).delegated, original); assert.equal(f.state.restore, 1);
  for (const screen of ['finance', 'office']) { f.context.V.screen = screen; assert.equal(f.api.captureDraft(), null); }
  f.context.V.screen = 'list'; f.context.U = null; assert.equal(f.api.captureDraft(), null);
});

test('SIGA restores the dynamic new-person form without creating or saving a person', () => {
  const f = fixture({ fields: [field('siga-new-name', 'Nom encore incomplet')], render(state) { state.fields = []; } });
  f.context.SIGA_MOD = 'personnel'; const draft = f.api.captureDraft();
  assert.equal(f.api.restoreDraft(draft).ok, true); assert.equal(f.state.added, 1); assert.equal(f.state.fields[0].value, 'Nom encore incomplet');
  assert.equal(f.context.DB.personnel.length, 0); assert.equal(f.context.DB.audit.length, 0);
  f.context.U.role = 'agent'; assert.equal(f.api.restoreDraft(draft).ok, false); assert.equal(f.state.added, 1);
});

test('SIGA protects pending document data and agent selections but never captures another role’s library', () => {
  const f = fixture(); f.context.LIBF.data = 'data:application/pdf;base64,JVBERi0xLjQK'; f.context.LIBF.name = 'attestation.pdf'; f.context.LIBF.agents = ['agent1', 'agent2'];
  const draft = f.api.captureDraft(); f.context.LIBF = { ...f.context.LIBF, data: null, name: '', agents: [] };
  assert.equal(f.api.restoreDraft(draft).ok, true); assert.equal(f.context.LIBF.data, draft.library.data); assert.deepEqual(f.plain(f.context.LIBF.agents), ['agent1', 'agent2']);
  f.context.U.role = 'dir'; assert.equal(f.api.captureDraft().library, null); assert.equal(f.api.restoreDraft(draft).ok, false);
});

test('SIGA refreshes the optional visible attachment status after restoring the library and raw fields', () => {
  const f = fixture({ render(state) { state.fields = [field('siga-setting-name', 'Valeur enregistrée')]; } });
  f.context.LIBF.data = 'data:application/pdf;base64,JVBERi0xLjQK'; f.context.LIBF.name = 'pièce-conservée.pdf';
  const draft = f.api.captureDraft(), observed = [];
  f.context.window.SigaLibraryStatus = () => observed.push([f.context.LIBF.name, f.state.fields[0].value]);
  assert.equal(f.api.restoreDraft(draft).ok, true); assert.deepEqual(observed, [['pièce-conservée.pdf', 'SIGA provisoire']]);
});

test('SIGA blocks update capture while a selected file is loading and rejects oversized document snapshots', () => {
  const selected = field('', '', 'file', { dfile: '' }); selected.files = [{ name: 'nouveau.pdf' }];
  const f = fixture({ fields: [selected] }); assert.throws(() => f.api.captureDraft(), /chargement/);
  selected.files = []; f.context.LIBF.loading = true; assert.throws(() => f.api.captureDraft(), /chargement/); f.context.LIBF.loading = false;
  f.context.LIBF.data = 'data:application/pdf;base64,' + Buffer.concat([Buffer.from('%PDF-1.4\n'), Buffer.alloc(1500000)]).toString('base64');
  assert.throws(() => f.api.captureDraft(), /pièce/);
  f.context.LIBF.data = 'data:text/html;base64,PHNjcmlwdD4='; assert.throws(() => f.api.captureDraft(), /pièce/);
});

test('SIGA malformed field descriptors fail before touching the current workspace', () => {
  const f = fixture(), draft = f.api.captureDraft();
  for (const patch of [{ type: 'password' }, { kind: 'id', key: '__proto__', value: 42 }, { kind: 'html' }]) {
    assert.equal(f.api.restoreDraft({ ...draft, fields: [{ ...draft.fields[0], ...patch }] }).ok, false);
  }
  assert.equal(f.state.renders, 0);
});

test('actual SIGA FileReader handler blocks update during loading, ignores stale reads and recovers after errors', () => {
  const f = fixture(), readers = [], notices = [];
  const core = fs.readFileSync(path.join(__dirname, '../assets/siga-core.js'), 'utf8');
  const start = core.indexOf("document.addEventListener('change',e=>{const t=e.target;");
  const end = core.indexOf("\naddEventListener('resize',fit);", start);
  assert.ok(start > 0 && end > start);
  f.context.document.addEventListener = (type, callback) => { if (type === 'change') f.state.change = callback; };
  f.context.FileReader = class { constructor() { readers.push(this); } readAsDataURL(file) { this.file = file; } };
  f.context.sigaValidDocumentData = value => /^data:application\/pdf;base64,JVBERi/.test(value);
  f.context.toast = message => notices.push(message);
  vm.runInContext(core.slice(start, end), f.context);
  const input = field('', '', 'file', { dfile: '' }); input.files = [{ name: 'annexe.pdf', size: 12, type: 'application/pdf' }];
  f.state.change({ target: input }); assert.equal(f.context.LIBF.loading, true); assert.throws(() => f.api.captureDraft(), /chargement/);
  f.state.change({ target: input }); readers[0].result = 'data:application/pdf;base64,JVBERi0xLjQK'; readers[0].onload();
  assert.equal(f.context.LIBF.loading, true); assert.equal(f.context.LIBF.data, null, 'an older homonymous read must not replace the latest selection');
  readers[1].result = 'data:application/pdf;base64,JVBERi0xLjUK'; readers[1].onload();
  assert.equal(f.context.LIBF.loading, false); assert.equal(f.api.captureDraft().library.data, readers[1].result);
  f.state.change({ target: input }); readers[2].onerror(); assert.equal(f.context.LIBF.loading, false); assert.ok(f.context.LIBF.loadError);
  assert.equal(f.api.captureDraft().library.loadError, f.context.LIBF.loadError, 'a finished read error must not deadlock the mandatory update'); assert.equal(notices.length, 1);
  f.state.change({ target: input }); readers[3].result = readers[1].result; readers[3].onload();
  assert.equal(f.context.LIBF.loadError, ''); assert.equal(f.api.captureDraft().library.name, 'annexe.pdf');
});

test('failed SIGA restoration leaves the mandatory-update backup available for retry and export', async () => {
  const f = fixture({ render(state) { state.fields = []; } });
  const map = new Map(), storage = { getItem: key => map.get(key) || null, setItem: (key, value) => map.set(key, value), removeItem: key => map.delete(key) };
  let seq = 0;
  const env = { sessionStorage: storage, localStorage: storage, token: () => 'siga-recovery-test-' + ++seq, now: () => 1000,
    getUser: () => f.context.U, getRoute: () => f.context.V, getModules: () => ({ correspondence: f.api }), hasActiveWork: () => false, restoreRoute() {} };
  assert.equal((await createRecovery(env).prepare()).ok, true); const pending = storage.getItem(KEY);
  const result = await createRecovery(env).restore(); assert.equal(result.ok, false); assert.match(result.message, /champ SIGA/);
  assert.equal(storage.getItem(KEY), pending); assert.equal(f.context.DB.audit.length, 0);
});

test('SIGA V9 recovery restores a Director transfer target and raw destination without a business write', () => {
  const destination = encodeURIComponent(JSON.stringify(['Administration Des Bases Des Données', 'DIVISION BASE DE DONNÉES ET DÉVELOPPEMENT DES APPLICATIONS']));
  const f = fixture({ fields: [field('siga-staff-destination', destination, 'select-one')], render(state) { state.fields = [field('siga-staff-destination', '', 'select-one')]; } });
  Object.assign(f.context, { U: { id: 'dir', role: 'dir' }, SIGA_MOD: 'personnel', SIGA_STAFF_TRANSFER_ID: '1408', SIGA_STAFF_DELETE_ID: null });
  const draft = f.api.captureDraft();
  assert.equal(draft.staffTransferId, '1408'); assert.equal(draft.staffDeleteId, null); assert.equal(draft.staffEditId, null);
  assert.equal(draft.fields[0].value, destination); assert.equal(draft.library, null);
  f.context.SIGA_STAFF_TRANSFER_ID = null; f.context.SIGA_MOD = 'courrier';
  assert.equal(f.api.restoreDraft(draft).ok, true); assert.equal(f.context.SIGA_MOD, 'personnel');
  assert.equal(f.context.SIGA_STAFF_TRANSFER_ID, '1408'); assert.equal(f.context.SIGA_STAFF_DELETE_ID, null); assert.equal(f.state.fields[0].value, destination);
  assert.equal(f.state.renders, 1); assert.equal(f.state.added, 0); assert.equal(f.context.DB.personnel.length, 0); assert.equal(f.context.DB.audit.length, 0);
  for (const role of ['sec', 'hier', 'agent']) { f.context.U.role = role; assert.equal(f.api.restoreDraft(draft).ok, false); }
  f.context.U.role = 'dir'; assert.equal(f.api.restoreDraft({ ...draft, module: 'administration' }).ok, false);
  f.context.sigaIsActiveUser = () => false; assert.equal(f.api.restoreDraft(draft).ok, false);
  assert.equal(f.state.renders, 1); assert.equal(f.state.dismissed, 1); assert.equal(f.context.DB.audit.length, 0);
});

test('SIGA V9 recovery restores an unconfirmed withdrawal reason and rejects unauthorized or inactive recovery', () => {
  const reason = 'Décision encore incomplète : « mutation », référence <à préciser> & suite';
  const f = fixture({ fields: [field('siga-delete-reason', reason)], render(state) { state.fields = [field('siga-delete-reason', '')]; } });
  Object.assign(f.context, { U: { id: 'dir', role: 'dir' }, SIGA_MOD: 'personnel', SIGA_STAFF_TRANSFER_ID: null, SIGA_STAFF_DELETE_ID: '1403' });
  const draft = f.api.captureDraft();
  assert.equal(draft.staffDeleteId, '1403'); assert.equal(draft.staffTransferId, null); assert.equal(draft.fields[0].value, reason);
  f.context.SIGA_STAFF_DELETE_ID = null; f.context.SIGA_MOD = 'courrier';
  assert.equal(f.api.restoreDraft(draft).ok, true); assert.equal(f.context.SIGA_STAFF_DELETE_ID, '1403'); assert.equal(f.context.SIGA_STAFF_TRANSFER_ID, null);
  assert.equal(f.state.fields[0].value, reason); assert.equal(f.state.renders, 1); assert.equal(f.state.added, 0);
  for (const role of ['sec', 'hier', 'agent']) { f.context.U.role = role; assert.equal(f.api.restoreDraft(draft).ok, false); }
  f.context.U.role = 'dir';
  for (const patch of [{ staffTransferId: '1408' }, { staffEditId: '1403' }, { userId: 'agent2' }, { staffDeleteId: '<invalid>' }]) assert.equal(f.api.restoreDraft({ ...draft, ...patch }).ok, false);
  f.context.sigaIsActiveUser = () => false; assert.equal(f.api.restoreDraft(draft).ok, false);
  assert.equal(f.state.renders, 1); assert.equal(f.state.dismissed, 1); assert.equal(f.context.DB.personnel.length, 0); assert.equal(f.context.DB.audit.length, 0);
});
