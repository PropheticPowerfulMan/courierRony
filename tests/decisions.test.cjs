const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const { KEY, STATUS, normalize, createModel, validDate } = require('../assets/decisions.js');

const personnel = [
  { code: '100', mat: '1 234 A', name: 'Agent du développement', bureau: 'Études Et Développement', division: 'DIVISION APPLICATIONS' },
  { code: '101', mat: '1 235', name: 'Agent des bases', bureau: 'Bases Des Données', division: 'DIVISION APPLICATIONS' },
  { code: '102', mat: '1 236', name: 'Agent réseau', bureau: 'Réseau', division: 'DIVISION INFRASTRUCTURE' },
  { code: '103', mat: '1 237', name: 'Ancien agent', bureau: 'Études Et Développement', division: 'DIVISION APPLICATIONS', active: false }
];
const users = {
  sec: { id: 'sec1', role: 'sec', name: 'Secrétariat' },
  dir: { id: 'dir', role: 'dir', name: 'Direction' },
  agent: { id: 'agent1', role: 'agent', name: 'Agent', prof: { mat: '1234a', bureau: 'BUREAU ÉTUDES ET DÉVELOPPEMENT', division: 'DIVISION APPLICATIONS' } },
  bureau: { id: 'cb1', role: 'hier', name: 'Chef de bureau', prof: { bureau: 'BUREAU ÉTUDES ET DÉVELOPPEMENT', division: 'DIVISION APPLICATIONS', fonction: 'Chef de Bureau' } },
  division: { id: 'cd', role: 'hier', me: 'cd', name: 'Chef de division', prof: { bureau: '', division: 'DIVISION APPLICATIONS', fonction: 'Chef de Division' } },
  outsider: { id: 'cb3', role: 'hier', name: 'Autre chef', prof: { bureau: 'Réseau', division: 'DIVISION INFRASTRUCTURE' } }
};
const input = patch => ({ title: 'Préparer le rapport de service', instruction: 'Produire une synthèse et conserver sa référence.', source: 'Réunion de service', issued: '2026-12-01', due: '2026-12-05', priority: 'normal', responsibleCode: '100', letterId: '', ...patch });
const follow = patch => ({ note: 'Les dossiers ont été consolidés.', proof: '', progress: '50', status: 'en_cours', ...patch });
function fixture(options = {}) {
  const values = options.values || new Map(), writes = [];
  let denied = false, user = structuredClone(users.sec), active = true, now = Date.parse('2026-12-03T12:00:00Z'), staff = structuredClone(personnel), letters = [{ id: 7, ref: 'COUR/7', v: { objet: 'Courrier permis' } }];
  if (Object.hasOwn(options, 'raw')) values.set(KEY, options.raw);
  const storage = { getItem: key => values.get(key) ?? null, setItem(key, value) { if (denied) throw Error('Quota'); values.set(key, value); writes.push(key); } };
  const args = { storage, getUser: () => user, getStaff: () => staff, getLetters: () => letters, isActive: () => active, clock: () => now++, seed: options.seed || false };
  const model = createModel(args);
  return { model, storage, values, writes, args, switch(name) { user = name ? structuredClone(users[name]) : null; }, setUser(u) { user = u; }, active(v) { active = v; }, deny(v) { denied = v; }, staff: () => staff, setLetters(v) { letters = v; }, setNow(v) { now = v; } };
}

test('decision workflow keeps immutable history, requires a proof and separates responsible work from review', () => {
  const f = fixture(), created = f.model.save(input());
  assert.equal(created.ok, true); let r = created.value;
  assert.equal(r.status, 'a_engager'); assert.equal(r.log.length, 1);
  assert.equal(f.model.progress(r.id, follow(), r.revision).ok, false);
  f.switch('agent');
  assert.equal(f.model.progress(r.id, follow({ status: 'a_verifier', progress: '100' }), r.revision).ok, false);
  r = f.model.progress(r.id, follow(), r.revision).value;
  assert.equal(r.progress, 50); assert.equal(r.status, 'en_cours');
  assert.equal(f.model.transition(r.id, 'close', { note: 'OK', proof: 'Rapport 2' }, r.revision).ok, false);
  r = f.model.progress(r.id, follow({ status: 'a_verifier', progress: '100', proof: 'RAPPORT-DÉMO/2' }), r.revision).value;
  assert.equal(r.status, 'a_verifier');
  assert.equal(f.model.progress(r.id, follow(), r.revision).ok, false);
  f.switch('sec'); assert.equal(f.model.transition(r.id, 'close', { note: 'OK', proof: '' }, r.revision).ok, false);
  f.switch('bureau'); r = f.model.transition(r.id, 'return', { note: 'Préciser les références.', proof: '' }, r.revision).value;
  assert.equal(r.status, 'en_cours');
  f.switch('agent'); r = f.model.progress(r.id, follow({ status: 'a_verifier', progress: '100', proof: 'RAPPORT-DÉMO/3' }), r.revision).value;
  f.switch('dir'); r = f.model.transition(r.id, 'close', { note: 'Résultat vérifié dans cette simulation.', proof: '' }, r.revision).value;
  assert.equal(r.status, 'cloturee'); assert.equal(r.proof, 'RAPPORT-DÉMO/3');
  assert.deepEqual(r.log.slice(0, 1), created.value.log);
  assert.deepEqual(r.log.map(e => e.seq), [1, 2, 3, 4, 5, 6]);
  assert.ok(normalize(JSON.parse(f.values.get(KEY))));
  assert.equal(f.model.save(input(), r.id, r.revision).ok, false);
  assert.equal(f.model.transition(r.id, 'cancel', { note: 'Annuler', proof: 'Instruction' }, r.revision).ok, false);
});

test('all direct APIs enforce assignment, bureau, division and global scopes without exposing finances', () => {
  const f = fixture(), a = f.model.save(input()).value, b = f.model.save(input({ responsibleCode: '101' })).value, c = f.model.save(input({ responsibleCode: '102' })).value;
  assert.equal(f.model.list().length, 3); assert.equal(f.model.staffChoices().length, 3);
  f.switch('agent'); assert.deepEqual(f.model.list().map(r => r.id), [a.id]); assert.equal(f.model.get(b.id), null); assert.equal(f.model.staffChoices().length, 0);
  assert.equal(f.model.save(input()).ok, false); assert.equal(f.model.progress(b.id, follow(), b.revision).ok, false);
  assert.equal(f.model.transition(b.id, 'cancel', { note: 'x', proof: 'x' }, b.revision).ok, false);
  assert.equal(JSON.parse(f.model.exportJSON()).decisions.length, 1); assert.equal(f.model.exportCSV().includes('Agent réseau'), false);
  f.switch('bureau'); assert.deepEqual(f.model.list().map(r => r.id), [a.id]);
  assert.equal(f.model.transition(c.id, 'cancel', { note: 'x', proof: 'x' }, c.revision).ok, false);
  f.switch('division'); assert.equal(f.model.list().length, 2); assert.equal(f.model.save(input()).ok, false);
  assert.equal(f.model.transition(b.id, 'cancel', { note: 'Instruction remplacée.', proof: 'Instruction 22' }, b.revision).ok, true);
  f.switch('outsider'); assert.deepEqual(f.model.list().map(r => r.id), [c.id]);
  f.switch('dir'); assert.equal(f.model.list().length, 3);
  assert.ok(f.writes.every(key => key === KEY)); assert.doesNotMatch(f.model.exportJSON(), /budget|expense|finance/i);
});

test('stable staff code and normalized matricule protect assignments through names, transfers and removal', () => {
  const f = fixture(), r = f.model.save(input()).value;
  f.switch('agent'); f.staff()[0].name = 'Nom corrigé'; f.staff()[0].bureau = 'Autre bureau';
  assert.equal(f.model.get(r.id).id, r.id);
  f.staff()[0].mat = 'NOUVEAU'; assert.equal(f.model.get(r.id), null);
  f.staff()[0].mat = '1 234 A'; f.staff()[0].code = '999'; assert.equal(f.model.get(r.id), null);
  f.staff()[0].code = '100'; f.staff()[0].active = false;
  assert.equal(f.model.list().length, 0); assert.equal(f.model.progress(r.id, follow(), r.revision).ok, false);
  f.switch('sec'); assert.equal(f.model.save(input({ responsibleCode: '100' })).ok, false);
  f.active(false); assert.equal(f.model.canCreate(), false); assert.equal(f.model.list().length, 0); assert.equal(f.model.save(input()).ok, false);
  f.active(true); f.setUser({ ...users.dir, active: false }); assert.equal(f.model.list().length, 0);
});

test('reassignments reset work while preserving earlier progress and append-only audit', () => {
  const f = fixture(); let r = f.model.save(input()).value;
  f.switch('agent'); r = f.model.progress(r.id, follow({ proof: 'Préparation 1' }), r.revision).value;
  const log = structuredClone(r.log);
  f.switch('sec'); r = f.model.save(input({ responsibleCode: '101', log: [], status: 'cloturee', progress: 100, proof: 'Forged' }), r.id, r.revision).value;
  assert.equal(r.status, 'a_engager'); assert.equal(r.progress, 0); assert.equal(r.proof, ''); assert.deepEqual(r.log.slice(0, 2), log);
  f.switch('agent'); assert.equal(f.model.get(r.id), null);
});

test('cancel requires a real documentary reference and a reason, without permanent deletion', () => {
  const f = fixture(); let r = f.model.save(input()).value;
  f.switch('dir');
  assert.equal(f.model.transition(r.id, 'cancel', { note: 'Sans suite', proof: '' }, r.revision).ok, false);
  assert.equal(f.model.transition(r.id, 'cancel', { note: '', proof: 'NOTE 12' }, r.revision).ok, false);
  r = f.model.transition(r.id, 'cancel', { note: 'Instruction remplacée', proof: 'NOTE 12' }, r.revision).value;
  assert.equal(r.status, 'annulee'); assert.equal(f.model.list().length, 1); assert.equal(f.model.remove, undefined);
});

test('malformed dates, oversized strings, invalid staff and spoofed statuses are rejected transactionally', () => {
  const f = fixture();
  for (const patch of [{ title: '' }, { title: 'x'.repeat(181) }, { instruction: '' }, { source: '' }, { issued: '2026-02-30' }, { due: '2026-11-30' }, { due: '01/12/2026' }, { priority: 'constructor' }, { priority: 'top' }, { responsibleCode: '103' }, { responsibleCode: 'absent' }, { letterId: '8' }]) assert.equal(f.model.save(input(patch)).ok, false, JSON.stringify(patch));
  assert.equal(f.model.list().length, 0); assert.equal(f.values.get(KEY), undefined);
  const r = f.model.save(input({ letterId: '7' })).value;
  f.switch('agent');
  for (const patch of [{ progress: '-1' }, { progress: '101' }, { progress: '1.5' }, { note: '' }, { proof: 'x'.repeat(501) }, { status: 'cloturee' }, { status: 'a_verifier', progress: '99', proof: 'Rapport' }]) assert.equal(f.model.progress(r.id, follow(patch), r.revision).ok, false);
  assert.equal(f.model.get(r.id).revision, 1);
  assert.equal(validDate('2028-02-29'), true); assert.equal(validDate('2026-02-29'), false);
});

test('linked letter selection, reads and exports always use the currently authorized letter list', () => {
  const f = fixture(); const r = f.model.save(input({ letterId: '7' })).value;
  assert.equal(f.model.get(r.id).letterId, '7');
  f.setLetters([]); assert.equal(f.model.get(r.id).letterId, ''); assert.equal(JSON.parse(f.model.exportJSON()).decisions[0].letterId, '');
  assert.equal(f.model.save(input({ letterId: '7' }), r.id, r.revision).ok, false);
  assert.equal(JSON.parse(f.values.get(KEY)).decisions[0].letterId, '7');
});

test('quota failures preserve the previous model, bytes and append-only log and permit a retry', () => {
  const f = fixture(); let r = f.model.save(input()).value, before = f.values.get(KEY);
  f.deny(true); assert.equal(f.model.save(input({ title: 'Nouvel objet' }), r.id, r.revision).ok, false);
  assert.equal(f.values.get(KEY), before); assert.equal(f.model.get(r.id).title, r.title);
  f.switch('agent'); assert.equal(f.model.progress(r.id, follow(), r.revision).ok, false); assert.equal(f.model.get(r.id).log.length, 1);
  f.deny(false); r = f.model.progress(r.id, follow(), r.revision).value; assert.equal(r.log.length, 2);
});

test('concurrent tabs and stale editor revisions cannot overwrite newer changes', () => {
  const f = fixture(); let r = f.model.save(input()).value;
  const second = createModel(f.args), prior = f.values.get(KEY);
  r = f.model.save(input({ title: 'Nouveau titre depuis le premier onglet' }), r.id, r.revision).value;
  const current = f.values.get(KEY);
  assert.notEqual(current, prior);
  assert.equal(second.save(input({ title: 'Écrasement interdit' }), r.id, 1).ok, false); assert.equal(f.values.get(KEY), current);
  assert.equal(second.reload(), true); assert.equal(second.save(input(), r.id, 1).ok, false);
  assert.equal(second.save(input({ title: 'Modification relue' }), r.id, r.revision).ok, true);
});

test('invalid stored registers and unknown schema versions are retained and block writes and seed replacement', () => {
  for (const raw of ['{broken', '', JSON.stringify({ version: 2, revision: 0, decisions: [] }), JSON.stringify({ version: 1, revision: 0, decisions: [null] })]) {
    const f = fixture({ raw, seed: true }); assert.ok(f.model.getError()); assert.equal(f.model.save(input()).ok, false); assert.equal(f.values.get(KEY), raw); assert.equal(f.writes.length, 0);
  }
  const f = fixture(); f.model.save(input()); const base = JSON.parse(f.values.get(KEY));
  for (const mutate of [v => v.decisions.push(v.decisions[0]), v => v.decisions[0].log[0].seq = 2, v => v.decisions[0].log[0].action = 'delete', v => v.decisions[0].revision = 7, v => v.decisions[0].status = 'cloturee', v => v.decisions[0].responsible.code = '__proto__']) {
    const bad = structuredClone(base); mutate(bad); assert.equal(normalize(bad), null);
  }
});

test('virgin storage seeds exactly three marked examples once and preserves unrelated registers', () => {
  const f = fixture({ seed: ['100', '101', '102'] });
  assert.equal(f.model.list().length, 3); assert.equal(f.writes.length, 1); assert.ok(f.model.list().every(r => r.demo && /DÉMO/.test(r.ref)));
  f.values.set('siga_registry_v1', 'preserved');
  const reopened = createModel({ ...f.args, seed: true }); assert.equal(reopened.list().length, 3); assert.equal(f.writes.length, 1); assert.equal(f.values.get('siga_registry_v1'), 'preserved');
  const empty = fixture({ raw: JSON.stringify({ version: 1, revision: 5, decisions: [] }), seed: true }); assert.equal(empty.model.list().length, 0); assert.equal(empty.writes.length, 0);
});

test('filters, summaries and CSV spreadsheet-formula escaping respect the active scope', () => {
  const f = fixture(); f.model.save(input({ title: '=HYPERLINK("unsafe")', due: '2026-12-02' })); f.model.save(input({ responsibleCode: '101', priority: 'high' }));
  assert.equal(f.model.list({ overdue: true }).length, 1); assert.equal(f.model.list({ search: 'BASES', responsible: '101' }).length, 1);
  assert.equal(f.model.list({ status: 'cloturee' }).length, 0); assert.equal(f.model.getSummary().overdue, 1);
  assert.match(f.model.exportCSV(), /"'=HYPERLINK\(""unsafe""\)"/); assert.equal(JSON.parse(f.model.exportJSON({ overdue: true })).decisions.length, 1);
  f.switch(null); assert.deepEqual(f.model.list(), []); assert.equal(JSON.parse(f.model.exportJSON()).decisions.length, 0); assert.equal(f.model.save(input()).ok, false);
});

// A narrow document double exercises the public raw-draft API without a browser.
function browserFixture() {
  const writes = [], storage = new Map([[KEY, JSON.stringify({ version: 1, revision: 0, decisions: [] })]]), listeners = {}, nodes = new Map();
  const state = { fields: [], active: true };
  const document = {
    activeElement: { isConnected: false }, addEventListener(type, handler) { (listeners[type] ||= []).push(handler); },
    querySelector(selector) { if (selector === '#decisions-form') return nodes.get('#decisions-dialog')?.open ? state.form : null; return nodes.get(selector) || null; }, querySelectorAll() { return []; },
    body: { append(node) { nodes.set('#' + node.id, node); } },
    createElement(tag) {
      if (tag === 'option') return {};
      if (tag !== 'dialog') return {};
      const dialog = { open: false, scrollTop: 0, setAttribute() {}, addEventListener() {}, showModal() { this.open = true; }, close() { this.open = false; }, querySelector() { return state.fields[0] || { focus() {} }; },
        set innerHTML(value) {
          this.html = value; state.fields = [];
          const field = (name, value, tagName = 'INPUT') => ({ name, value, tagName, options: [], selectionStart: 0, selectionEnd: 0, focus() { document.activeElement = this; }, setSelectionRange() {}, append(option) { this.options.push(option); } });
          for (const match of value.matchAll(/<(input|textarea|select)\b[^>]*\bname="([^"]+)"[^>]*>/g)) {
            const [full, type, name] = match; const val = type === 'input' ? (/value="([^"]*)"/.exec(full)?.[1] || '') : '';
            state.fields.push(field(name, val, type.toUpperCase()));
          }
          state.form = { elements: { namedItem: name => state.fields.find(f => f.name === name) }, querySelectorAll: () => state.fields };
        }, get innerHTML() { return this.html; }
      };
      return dialog;
    }
  };
  const context = { console, U: structuredClone(users.sec), DB: { staffDirectory: structuredClone(personnel) }, USERS: [], document, sigaIsActiveUser: () => state.active, vis: () => [], toast() {}, URL, Blob, setTimeout,
    window: { document, localStorage: { getItem: key => storage.get(key) ?? null, setItem(key, value) { writes.push(key); storage.set(key, value); } }, addEventListener() {}, confirm: () => true },
  };
  vm.createContext(context); vm.runInContext(fs.readFileSync(require.resolve('../assets/decisions.js'), 'utf8'), context);
  const api = context.window.SigaDecisions;
  const click = data => { const button = { dataset: data, hasAttribute: attr => attr === 'data-decisions-new' && Object.hasOwn(data, 'decisionsNew') }; for (const fn of listeners.click) fn({ target: { closest: () => button } }); };
  nodes.set('#decisions-root', {});
  return { api, writes, state, context, nodes, click };
}

test('public draft capture keeps raw incomplete fields after revocation and restoration never writes data', () => {
  const f = browserFixture(); f.api.render(); f.click({ decisionsNew: '' });
  f.state.fields.find(x => x.name === 'title').value = 'Objet provisoire <incomplet>';
  f.state.fields.find(x => x.name === 'instruction').value = '';
  assert.equal(f.api.hasUnsaved(), true);
  f.state.active = false; const draft = f.api.captureDraft();
  assert.equal(draft.fields.title, 'Objet provisoire <incomplet>'); assert.equal(f.api.restoreDraft(draft).ok, false);
  f.state.active = true; f.api.close(true); assert.equal(f.api.restoreDraft(draft).ok, true);
  assert.equal(f.state.fields.find(x => x.name === 'title').value, draft.fields.title); assert.equal(f.writes.length, 0); assert.equal(f.api.hasUnsaved(), true);
  f.context.U = structuredClone(users.dir); assert.equal(f.api.restoreDraft(draft).ok, false);
});

test('public draft restore rejects unknown fields, mismatched roles and a lost editing permission', () => {
  const f = browserFixture(); f.api.render(); f.click({ decisionsNew: '' }); const draft = f.api.captureDraft(); f.api.close(true);
  assert.equal(f.api.restoreDraft({ ...draft, fields: { ...draft.fields, password: 'never restore' } }).ok, false);
  f.context.U = { ...users.agent, id: 'sec1' }; assert.equal(f.api.restoreDraft(draft).ok, false);
  assert.equal(f.writes.length, 0);
});
