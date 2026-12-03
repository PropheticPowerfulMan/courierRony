const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const { KEY, TAB_KEY, RESTRICTED_KEY, MAX_LENGTH, parse, stringify, parseRestrictedDrafts, archiveRestrictedDraft, createRecovery } = require('../assets/recovery.js');
function storage() {
  const map = new Map();
  return { map, failGet: false, failSet: false, writes: 0,
    getItem(key) { if (this.failGet) throw Error('denied'); return map.get(key) ?? null; },
    setItem(key, value) { if (this.failSet) throw Error('quota'); this.writes++; map.set(key, String(value)); },
    removeItem(key) { map.delete(key); }
  };
}
test('SIGA backup preparation preserves an unrelated Palatin migration backup', async () => {
  const f = fixture();
  f.session.setItem('palatin_update_recovery_v1', '{"legacy":"untouched"}');
  assert.equal((await f.api.prepare()).ok, true);
  assert.equal(KEY, 'siga_update_recovery_v1');
  assert.equal(f.session.getItem('palatin_update_recovery_v1'), '{"legacy":"untouched"}');
  assert.ok(f.session.getItem(KEY));
});
function fixture(options = {}) {
  const session = options.session || storage(), local = options.local || storage(), calls = [], downloads = [];
  const data = { user: { id: 'grace', role: 'agent' }, route: { screen: 'office', tab: 2 }, draft: { version: 1, userId: 'grace', fields: { title: '', body: 'Saisie incomplète\n' } }, windowName: '', active: false };
  let sequence = 0;
  const modules = { correspondence: { captureDraft: () => null, restoreDraft: value => { calls.push(['correspondence', value]); return { ok: true }; } },
    finance: { captureDraft: () => null, restoreDraft: value => { calls.push(['finance', value]); return { ok: true }; } },
    office: { captureDraft: () => data.draft, restoreDraft: value => { calls.push(['office', value]); return { ok: true }; } } };
  const env = { sessionStorage: session, localStorage: local, getUser: () => data.user, getRoute: () => data.route,
    getModules: () => modules, getWindowName: () => data.windowName, setWindowName: value => { data.windowName = value; },
    token: () => 'nonce-test-' + String(++sequence).padStart(12, '0'), now: () => 1000,
    hasActiveWork: () => data.active, restoreRoute: route => { calls.push(['route', route]); },
    download: (value, filename) => downloads.push({ value, filename }) };
  return { session, local, data, modules, env, calls, downloads, api: createRecovery(env) };
}
test('prepare twice stores the latest incomplete draft and excludes credentials', async () => {
  const f = fixture();
  f.data.draft.fields.password = 'secret-credential'; f.data.draft.fields.pin = '1234';
  assert.equal((await f.api.prepare()).ok, true);
  f.data.draft.fields.body = 'Dernière ligne, montant 12,';
  assert.equal((await f.api.prepare()).ok, true);
  const raw = f.session.getItem(KEY), value = parse(raw);
  assert.equal(value.drafts.office.fields.body, 'Dernière ligne, montant 12,');
  assert.equal(value.sequence, 2); assert.doesNotMatch(raw, /secret-credential|"pin"|"password"/);
  assert.equal(f.calls.length, 0);
});

for (const screen of ['decisions', 'resources']) test(screen + ': update recovery preserves raw work and restores without a business write', async () => {
  const f = fixture(); f.data.route = { screen, tab: 0, id: null }; f.data.draft = null;
  const rawDraft = { version: 1, userId: 'grace', fields: { title: 'Saisie non terminée', note: 'Dernière ligne\n', date: '' } };
  f.modules[screen] = { captureDraft: () => rawDraft, restoreDraft: draft => { f.calls.push([screen, draft]); return { ok: true }; } };
  assert.equal((await f.api.prepare()).ok, true);
  const snapshot = parse(f.session.getItem(KEY)); assert.equal(snapshot.route.screen, screen);
  assert.deepEqual(snapshot.drafts[screen], rawDraft);
  const reloaded = createRecovery(f.env); assert.equal((await reloaded.restore()).restored, true);
  assert.equal(f.calls.filter(call => call[0] === screen).length, 1);
  assert.deepEqual(f.calls.find(call => call[0] === screen)[1], rawDraft);
  assert.equal(f.session.getItem(KEY), null);
});

test('new module draft slots remain compatible with earlier SIGA update backups', async () => {
  const f = fixture(); await f.api.prepare(); const value = JSON.parse(f.session.getItem(KEY));
  delete value.drafts.decisions; delete value.drafts.resources;
  const parsed = parse(JSON.stringify(value)); assert.ok(parsed);
  assert.equal(parsed.drafts.decisions, null); assert.equal(parsed.drafts.resources, null);
});

function attendanceFixture() {
  const f = fixture(); f.data.user.role = 'sec'; f.data.route = { screen: 'attendance', tab: 0, id: null }; f.data.draft = null;
  f.rawAttendance = { version: 1, userId: 'grace', context: { mode: 'person', id: 'applications-01' }, fields: { noms: '', mat: ' 12, ', note: 'Dernière ligne\n' }, baseline: '' };
  f.modules.attendance = { captureDraft: () => f.rawAttendance, restoreDraft: value => { f.calls.push(['attendance', value]); return { ok: true }; } };
  return f;
}

test('attendance recovery preserves raw Secretariat fields and restores them without a business write', async () => {
  const f = attendanceFixture(); f.local.setItem('siga_attendance_v1', 'business register untouched'); const beforeWrites = f.local.writes;
  assert.equal((await f.api.prepare()).ok, true);
  const snapshot = parse(f.session.getItem(KEY)); assert.equal(snapshot.route.screen, 'attendance'); assert.deepEqual(snapshot.drafts.attendance, f.rawAttendance);
  const result = await createRecovery(f.env).restore(); assert.equal(result.restored, true);
  assert.deepEqual(f.calls.find(call => call[0] === 'attendance')[1], f.rawAttendance); assert.equal(f.session.getItem(KEY), null);
  assert.equal(f.local.getItem('siga_attendance_v1'), 'business register untouched'); assert.equal(f.local.writes, beforeWrites);
});

test('attendance is an optional slot in earlier five-module update backups', async () => {
  const f = fixture(); assert.equal((await f.api.prepare()).ok, true); const previous = JSON.parse(f.session.getItem(KEY)); delete previous.drafts.attendance; delete previous.drafts.account;
  assert.equal(Object.keys(previous.drafts).length, 5); f.session.setItem(KEY, JSON.stringify(previous));
  assert.equal(parse(f.session.getItem(KEY)).drafts.attendance, null);
  assert.equal((await createRecovery(f.env).restore()).restored, true); assert.equal(f.calls.filter(call => call[0] === 'office').length, 1);
});

test('attendance preparation refuses a missing editor instead of silently losing its pending input', async () => {
  const f = attendanceFixture(); delete f.modules.attendance;
  const result = await f.api.prepare(); assert.equal(result.ok, false); assert.match(result.message, /présences.*prêt/);
  assert.equal(f.session.getItem(KEY), null); assert.equal(f.calls.length, 0); assert.equal(f.local.writes, 0);
});

test('attendance backup stays exportable while its editor is unavailable and retries only unfinished work', async () => {
  const f = attendanceFixture(); f.modules.office.captureDraft = () => ({ version: 1, userId: 'grace', fields: { body: 'Note' } });
  assert.equal((await f.api.prepare()).ok, true); const original = f.session.getItem(KEY); const module = f.modules.attendance; delete f.modules.attendance;
  const recovering = createRecovery(f.env); assert.equal((await recovering.restore()).ok, false); assert.equal(f.session.getItem(KEY), original);
  assert.equal(f.calls.filter(call => call[0] === 'office').length, 1); assert.equal(recovering.exportDrafts().ok, false, 'a missing active editor cannot be recaptured');
  f.data.route.screen = 'list'; assert.equal(recovering.exportDrafts().ok, true);
  assert.deepEqual(JSON.parse(f.downloads.at(-1).value).pending.drafts.attendance, f.rawAttendance);
  f.modules.attendance = module; assert.equal((await recovering.restore()).restored, true);
  assert.equal(f.calls.filter(call => call[0] === 'office').length, 1); assert.equal(f.calls.filter(call => call[0] === 'attendance').length, 1); assert.equal(f.session.getItem(KEY), null);
});

test('revoked attendance access preserves the original backup, redacts exports and never archives it as finance', async () => {
  for (const revoke of [f => { f.data.user.role = 'agent'; }, f => { f.data.user.role = 'hier'; }, f => { f.data.user.role = 'dir'; }, f => { f.data.user.active = false; }, f => { f.env.canRestoreDraft = kind => kind !== 'attendance'; }]) {
    const f = attendanceFixture(); await f.api.prepare(); const original = f.session.getItem(KEY); let archives = 0, captures = 0;
    f.env.archiveRestrictedDraft = () => { archives++; return { ok: true }; }; f.modules.attendance.captureDraft = () => { captures++; return f.rawAttendance; }; revoke(f);
    const recovering = createRecovery(f.env), result = await recovering.restore(); assert.equal(result.ok, false); assert.match(result.message, /Secrétariat actif/);
    assert.equal(f.session.getItem(KEY), original); assert.equal(recovering.hasBackup(), true); assert.equal(f.calls.length, 0); assert.equal(archives, 0);
    assert.equal(recovering.exportDrafts().ok, true); assert.doesNotMatch(f.downloads.at(-1).value, /applications-01|Dernière ligne|12,/); assert.equal(captures, 0);
    f.data.user.role = 'sec'; f.data.user.active = true; delete f.env.canRestoreDraft;
    assert.equal((await recovering.restore()).restored, true); assert.equal(f.calls.filter(call => call[0] === 'attendance').length, 1); assert.equal(f.session.getItem(KEY), null);
  }
});

async function browserAttendanceRecovery(role = 'sec', active = true) {
  const session = storage(), local = storage(), state = { active, dirty: false, captures: 0, restores: 0, renders: 0 };
  const context = { console, addEventListener() {}, document: { addEventListener() {} }, sessionStorage: session, localStorage: local,
    U: { id: 'sec1', role }, V: { screen: 'attendance', tab: 0, id: null }, SIGA_MOD: 'attendance',
    sigaIsActiveUser: () => state.active, render() { state.renders++; },
    SigaAttendance: { hasUnsaved: () => state.dirty,
      captureDraft() { state.captures++; return { version: 1, userId: 'sec1', fields: { note: '  Note brute\n' } }; },
      restoreDraft(value) { state.restores++; state.restored = value; return { ok: true }; }
    } };
  context.window = context; vm.createContext(context); vm.runInContext(fs.readFileSync(path.join(__dirname, '../assets/recovery.js'), 'utf8'), context);
  await new Promise(resolve => setImmediate(resolve));
  return { context, state, session, local, api: context.PalatinRecovery };
}

test('browser attendance adapter restores its route and respects active work without a registry write', async () => {
  const f = await browserAttendanceRecovery(); assert.equal((await f.api.prepare()).ok, true); assert.equal(f.state.captures, 1);
  f.state.dirty = true; assert.equal((await f.api.restore()).ok, false); assert.equal(f.state.restores, 0); assert.ok(f.session.getItem(KEY));
  f.state.dirty = false; assert.equal((await f.api.restore()).restored, true);
  assert.equal(f.context.V.screen, 'attendance'); assert.equal(f.context.SIGA_MOD, 'attendance'); assert.equal(f.state.restores, 1);
  assert.equal(f.state.restored.fields.note, '  Note brute\n'); assert.equal(f.local.writes, 0);
});

test('browser attendance adapter never captures or opens attendance for another role or inactive Secretariat', async () => {
  for (const [role, active] of [['agent', true], ['hier', true], ['dir', true], ['sec', false]]) {
    const f = await browserAttendanceRecovery(role, active); assert.equal((await f.api.prepare()).ok, true);
    assert.equal(parse(f.session.getItem(KEY)).drafts.attendance, null); assert.equal(f.state.captures, 0);
    assert.equal((await f.api.restore()).restored, true); assert.equal(f.state.restores, 0); assert.equal(f.context.V.screen, 'list'); assert.equal(f.context.SIGA_MOD, 'courrier'); assert.equal(f.local.writes, 0);
  }
});
test('reload restores exactly once for the same account, without a model commit', async () => {
  const f = fixture(); await f.api.prepare();
  const reloaded = createRecovery(f.env);
  const [one, two] = await Promise.all([reloaded.restore(), reloaded.restore()]);
  assert.equal(one.restored, true); assert.equal(two.restored, true);
  assert.equal(f.calls.filter(call => call[0] === 'office').length, 1);
  assert.equal(f.calls.find(call => call[0] === 'office')[1].fields.title, '');
  assert.equal(f.session.getItem(KEY), null); assert.ok(f.session.getItem(TAB_KEY));
  assert.equal((await reloaded.restore()).skipped, 'empty');
});
test('another account cannot restore or export the pending account draft', async () => {
  const f = fixture(); await f.api.prepare(); const raw = f.session.getItem(KEY);
  f.data.user = { id: 'patrick', role: 'agent' }; f.data.draft = null;
  assert.equal((await createRecovery(f.env).restore()).skipped, 'account');
  assert.equal(f.session.getItem(KEY), raw); assert.equal(f.calls.length, 0);
  f.api.exportDrafts(); assert.doesNotMatch(f.downloads[0].value, /Saisie incompl/);
  f.data.user = { id: 'grace', role: 'agent' };
  assert.equal((await createRecovery(f.env).restore()).restored, true);
});
test('storage fallback is per tab and preserves unrelated application data', async () => {
  const local = storage(); local.setItem('other-app-cache', 'retain');
  const one = fixture({ local }), two = fixture({ local });
  one.session.failGet = one.session.failSet = two.session.failGet = two.session.failSet = true;
  one.env.token = () => 'first-tab-token-1234'; two.env.token = () => 'second-tab-token-5678';
  assert.equal((await one.api.prepare()).storage, 'local'); assert.equal((await two.api.prepare()).storage, 'local');
  assert.equal([...local.map.keys()].filter(key => key.startsWith(KEY + ':')).length, 2);
  assert.equal((await createRecovery(one.env).restore()).restored, true);
  assert.equal([...local.map.keys()].filter(key => key.startsWith(KEY + ':')).length, 1);
  assert.equal(local.getItem('other-app-cache'), 'retain');
});
test('a newer fallback is selected over a stale session copy even within one millisecond', async () => {
  const f = fixture(); await f.api.prepare(); f.session.failSet = true;
  f.data.draft.fields.body = 'Version la plus récente';
  assert.equal((await f.api.prepare()).storage, 'local');
  assert.equal((await createRecovery(f.env).restore()).restored, true);
  assert.equal(f.calls.find(call => call[0] === 'office')[1].fields.body, 'Version la plus récente');
  assert.equal(f.local.map.size, 0); assert.equal(f.session.getItem(KEY), null);
});
test('failed storage blocks reload preparation and export still keeps the draft locally', async () => {
  const f = fixture(); f.session.failSet = f.local.failSet = true;
  assert.equal((await f.api.prepare()).ok, false); assert.equal(f.calls.length, 0);
  assert.equal(f.api.exportDrafts().ok, true);
  assert.equal(JSON.parse(f.downloads[0].value).active.drafts.office.fields.body, 'Saisie incomplète\n');
});
test('an older un-restored backup is never replaced by a fresh page capture', async () => {
  const f = fixture(); await f.api.prepare(); const original = f.session.getItem(KEY);
  f.data.draft.fields.body = 'Nouvelle saisie'; const reloaded = createRecovery(f.env);
  assert.equal((await reloaded.prepare()).ok, false); assert.equal(f.session.getItem(KEY), original);
  reloaded.exportDrafts(); const exported = JSON.parse(f.downloads[0].value);
  assert.equal(exported.pending.drafts.office.fields.body, 'Saisie incomplète\n');
  assert.equal(exported.active.drafts.office.fields.body, 'Nouvelle saisie');
});
test('partial restore preserves the backup and retries only remaining editors', async () => {
  const f = fixture(); f.modules.correspondence.captureDraft = () => ({ version: 1, userId: 'grace', editor: { text: 'Lettre' } });
  await f.api.prepare(); let allow = false;
  f.modules.office.restoreDraft = value => { f.calls.push(['office', value]); return { ok: allow, message: 'retry' }; };
  const reloaded = createRecovery(f.env);
  assert.equal((await reloaded.restore()).ok, false); assert.ok(f.session.getItem(KEY));
  f.data.active = true; allow = true;
  assert.equal((await reloaded.restore()).restored, true);
  assert.equal(f.calls.filter(call => call[0] === 'correspondence').length, 1);
  assert.equal(f.calls.filter(call => call[0] === 'route').length, 1);
});
test('invalid or oversized backups are retained and no editor is called', async () => {
  const f = fixture(); await f.api.prepare(); const valid = JSON.parse(f.session.getItem(KEY));
  for (const raw of ['{broken', JSON.stringify({ ...valid, version: 20 }), 'x'.repeat(MAX_LENGTH + 1)]) {
    f.session.setItem(KEY, raw); const result = await createRecovery(f.env).restore();
    assert.equal(result.ok, false); assert.equal(f.session.getItem(KEY), raw);
  }
  assert.equal(f.calls.length, 0); assert.throws(() => stringify({ ['__proto__']: {} }));
});
test('active new work prevents an automatic overwrite and logged-out updates capture no login fields', async () => {
  const f = fixture(); await f.api.prepare(); f.data.active = true;
  assert.equal((await createRecovery(f.env).restore()).ok, false); assert.ok(f.session.getItem(KEY));
  f.data.user = null;
  assert.deepEqual(await f.api.prepare(), { ok: true, empty: true });
});
async function legacyFinanceFixture() {
  const f = fixture();f.data.draft = null;f.data.route = { screen: 'finance', tab: 0 };
  f.legacy = { version: 1, userId: 'grace', context: { mode: 'expense', id: null }, fields: { amount: '12,', description: '', note: 'Ancienne saisie incomplète' }, baseline: '' };
  f.modules.finance.captureDraft = () => f.legacy;
  assert.equal((await f.api.prepare()).ok, true);f.original = f.session.getItem(KEY);f.backup = parse(f.original);
  f.env.canRestoreDraft = (kind, user) => kind !== 'finance' || ['sec', 'hier', 'dir'].includes(user?.role);
  f.env.archiveRestrictedDraft = (snapshot, backup, user) => archiveRestrictedDraft(f.local, snapshot, backup, user);
  f.env.canExportRestricted = user => ['sec', 'dir'].includes(user?.role);
  return f;
}
test('an Agent legacy finance draft is verified in a restricted archive and the next update is unblocked', async () => {
  const f = await legacyFinanceFixture(), notices = [];f.env.notify = value => notices.push(value);
  let captures = 0;f.modules.finance.captureDraft = () => { captures++;return f.legacy; };
  const migrated = createRecovery(f.env), result = await migrated.restore();
  assert.equal(result.ok, true);assert.equal(result.archived, true);assert.equal(f.session.getItem(KEY), null);
  assert.equal(f.calls.filter(call => call[0] === 'finance').length, 0);assert.equal(f.calls.find(call => call[0] === 'route')[1].screen, 'list');
  const archive = parseRestrictedDrafts(f.local.getItem(RESTRICTED_KEY));assert.equal(archive.entries.length, 1);
  assert.deepEqual(archive.entries[0], { recoveryId: f.backup.id, userId: 'grace', createdAt: f.backup.createdAt, draft: { finance: f.legacy } });
  assert.equal((await archiveRestrictedDraft(f.local, f.legacy, f.backup, f.data.user)).ok, true);
  assert.equal(parseRestrictedDrafts(f.local.getItem(RESTRICTED_KEY)).entries.length, 1, 'retrying the same migration never duplicates a restricted draft');
  assert.equal(notices.length, 1);assert.match(notices[0], /conservée pour les responsables/);assert.doesNotMatch(notices[0], /12,|Ancienne saisie incomplète/);
  assert.equal((await migrated.prepare()).ok, true);assert.equal(captures, 0);assert.equal(parse(f.session.getItem(KEY)).drafts.finance, null);
  assert.equal(migrated.exportDrafts().ok, true);assert.doesNotMatch(f.downloads[0].value, /12,|Ancienne saisie incomplète/);
});
test('restricted archive write, readback, capacity and validation failures retain the active backup', async () => {
  for (const mode of ['quota', 'read-denied', 'readback', 'invalid-existing', 'full', 'missing-archiver']) {
    const f = await legacyFinanceFixture();
    if (mode === 'quota') f.local.failSet = true;
    if (mode === 'read-denied') f.local.failGet = true;
    if (mode === 'readback') f.local.setItem = (key, raw) => { f.local.map.set(key, raw + 'corrupt'); };
    if (mode === 'invalid-existing') f.local.setItem(RESTRICTED_KEY, '{invalid-archive');
    if (mode === 'full') {
      const archive = { version: 1, entries: [{ recoveryId: 'old-recovery-1234', userId: 'previous-user', createdAt: 1, draft: { finance: { fields: { note: '' } } } }] };
      archive.entries[0].draft.finance.fields.note = 'x'.repeat(MAX_LENGTH - JSON.stringify(archive).length);
      f.local.setItem(RESTRICTED_KEY, JSON.stringify(archive));
    }
    if (mode === 'missing-archiver') delete f.env.archiveRestrictedDraft;
    const beforeArchive = f.local.map.get(RESTRICTED_KEY), migrated = createRecovery(f.env), result = await migrated.restore();
    assert.equal(result.ok, false, mode);assert.equal(f.session.getItem(KEY), f.original, mode);assert.equal(migrated.hasBackup(), true, mode);
    assert.equal(f.calls.filter(call => call[0] === 'finance').length, 0, mode);assert.equal((await migrated.prepare()).ok, false, mode);
    assert.equal(migrated.exportDrafts().ok, true, mode);assert.doesNotMatch(f.downloads[0].value, /12,|Ancienne saisie incomplète/, mode);
    if (['invalid-existing', 'full'].includes(mode)) assert.equal(f.local.map.get(RESTRICTED_KEY), beforeArchive, mode + ' preserves the existing archive');
    if (mode === 'full') {
      f.data.user = { id: 'sec', role: 'sec' };
      assert.equal(migrated.exportRestrictedDrafts().ok, true, 'a full archive remains exportable by a responsible account');
      assert.equal(f.downloads.at(-1).value.length, MAX_LENGTH);
    }
  }
});
test('restricted archive export refuses Agents and hierarchy before any storage access', async () => {
  for (const role of ['agent', 'hier', 'unknown', null]) {
    const f = fixture();f.data.user = role ? { id: 'grace', role } : null;let reads = 0;
    f.env.canExportRestricted = user => ['sec', 'dir'].includes(user?.role);
    f.env.localStorage = () => { reads++;throw Error('Restricted data must never be read'); };
    const result = createRecovery(f.env).exportRestrictedDrafts();assert.equal(result.ok, false, String(role));assert.equal(reads, 0);assert.equal(f.downloads.length, 0);
  }
  const f = await legacyFinanceFixture();assert.equal((await createRecovery(f.env).restore()).archived, true);
  for (const role of ['sec', 'dir']) {
    f.data.user = { id: role, role };assert.equal(createRecovery(f.env).exportRestrictedDrafts().ok, true);
    const downloaded = JSON.parse(f.downloads.at(-1).value);assert.deepEqual(downloaded.entries[0].draft.finance, f.legacy);assert.equal(downloaded.entries[0].userId, 'grace');
  }
});
/* Native form adapters are exercised in a small DOM harness without ledger writes. */
function browserModule(filename, role = 'agent') {
  const disk = storage(), listeners = {}, nodes = new Map();
  const decode = text => String(text || '').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
  let document;
  class Field {
    constructor(name, type, value, owner, options = null) { this.name = name; this.type = type; this.owner = owner; this.options = options; this._value = value; this.checked = false; this.selectionStart = null; this.selectionEnd = null; }
    get value() { return this._value; }
    set value(value) { this._value = this.options && !this.options.includes(String(value)) ? '' : String(value); }
    focus() { document.activeElement = this; }
    setSelectionRange(start, end) { this.selectionStart = start; this.selectionEnd = end; }
    setAttribute() {} removeAttribute() {}
  }
  class Element {
    constructor(tag = 'div') { this.tagName = tag.toUpperCase(); this.id = ''; this.open = false; this.fields = []; this.listeners = {}; this.scrollTop = 0; this.isConnected = true; this._html = ''; this.elements = { namedItem: name => this.fields.find(field => field.name === name) || null }; }
    set innerHTML(html) {
      this._html = String(html); this.fields = [];
      for (const match of this._html.matchAll(/<(input|select|textarea)\b([^>]*)(?:>([\s\S]*?)<\/\1>)?/gi)) {
        const [, tag, attrs, body = ''] = match, attr = name => decode((attrs.match(new RegExp('\\b' + name + '="([^"]*)"')) || [])[1]);
        const name = attr('name'); if (!name) continue;
        let value = attr('value'), options = null;
        if (tag.toLowerCase() === 'select') {
          const choices = [...body.matchAll(/<option\b([^>]*)>([\s\S]*?)<\/option>/gi)].map(item => ({ value: decode((item[1].match(/\bvalue="([^"]*)"/) || [])[1] ?? item[2]), selected: /\bselected\b/.test(item[1]) }));
          options = choices.map(choice => choice.value); value = (choices.find(choice => choice.selected) || choices[0])?.value || '';
        } else if (tag.toLowerCase() === 'textarea') value = decode(body);
        const field = new Field(name, attr('type') || tag.toLowerCase(), value, this, options); field.checked = /\bchecked\b/.test(attrs); this.fields.push(field);
      }
      const formId = (this._html.match(/<form[^>]*\bid="([^"]+)"/) || [])[1];
      if (formId) { const form = new Element('form'); form.id = formId; form.fields = this.fields; nodes.set(formId, form); }
    }
    get innerHTML() { return this._html; }
    querySelectorAll(selector) { return selector === 'input,select,textarea' ? this.fields : []; }
    querySelector(selector) { if (selector === 'input,select') return this.fields[0] || null; return nodes.get(selector.replace(/^#/, '')) || null; }
    contains(field) { return field === this || this.fields.includes(field); }
    showModal() { this.open = true; } close() { this.open = false; for (const fn of this.listeners.close || []) fn({ target: this }); }
    addEventListener(type, fn) { (this.listeners[type] ||= []).push(fn); }
    setAttribute() {} removeAttribute() {} focus() { document.activeElement = this; } scrollIntoView() {}
  }
  const body = new Element('body'); body.append = element => { nodes.set(element.id, element); };
  nodes.set('office-root', new Element());
  document = { body, activeElement: body, createElement: tag => new Element(tag), querySelector(selector) {
    const key = selector.replace(/^#/, ''); if (nodes.has(key)) return nodes.get(key);
    if (key === 'office-title') return nodes.get('office-form')?.elements.namedItem('title') || null;
    return null;
  }, querySelectorAll() { return []; }, getElementById: id => nodes.get(id), addEventListener(type, fn) { (listeners[type] ||= []).push(fn); } };
  const users = [{ id: 'grace', name: 'Grace', role: 'agent', prof: { bureau: 'Bureau A' } }, { id: 'patrick', name: 'Patrick', role: 'agent', prof: { bureau: 'Bureau B' } }, { id: 'hier', name: 'Chef de bureau', role: 'hier', prof: { bureau: 'Bureau A' } }, { id: 'dir', name: 'Direction', role: 'dir' }, { id: 'sec1', name: 'Secrétariat', role: 'sec' }];
  const context = { console, document, localStorage: disk, USERS: users, U: users.find(user => user.role === role), V: { screen: filename === 'finance.js' ? 'finance' : 'office' },
    Date, Math, Intl, Object, JSON, setTimeout, clearTimeout, confirm: () => true, render() {}, toast() {}, esc: value => String(value ?? '').replace(/[&<>"]/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[char])),
    addEventListener() {}, matchMedia: () => ({ matches: true }) };
  context.window = context; vm.createContext(context);
  vm.runInContext(fs.readFileSync(path.join(__dirname, '../assets', filename), 'utf8'), context, { filename });
  const click = (data, kind) => {
    const button = { dataset: data, hasAttribute() { return false; } }, target = { closest(selector) { if (selector === '[data-finance-jump]') return null; return selector === '[data-finance-action]' || selector === 'button' ? button : null; } };
    for (const listener of listeners.click || []) listener({ target, preventDefault() {} });
  };
  return { context, disk, document, nodes, click, api: context[filename === 'finance.js' ? 'CourierFinance' : 'CourierOffice'] };
}
test('finance adapter restores incomplete money and empty fields without an expense write', () => {
  const f = browserModule('finance.js', 'hier'); f.click({ financeAction: 'new-expense' });
  const form = f.nodes.get('finance-form'); form.elements.namedItem('amount').value = '12,'; form.elements.namedItem('description').value = '';
  const snapshot = f.api.captureDraft(); assert.equal(snapshot.fields.amount, '12,');
  f.api.close(true); assert.equal(f.api.restoreDraft(snapshot).ok, true);
  assert.equal(f.nodes.get('finance-form').elements.namedItem('amount').value, '12,');
  assert.equal(f.nodes.get('finance-form').elements.namedItem('description').value, '');
  assert.equal(f.api.hasUnsaved(), true); assert.equal(f.disk.writes, 0);
  assert.equal(f.api.restoreDraft({ ...snapshot, userId: 'patrick' }).ok, false);
});
test('finance recovery and click handlers reject agents without opening or writing a ledger', () => {
  const f = browserModule('finance.js');
  for (const action of ['new-expense', 'new-budget', 'view', 'edit-expense', 'edit-budget', 'delete-expense', 'delete-budget', 'submit', 'approve', 'return', 'pay', 'export']) f.click({ financeAction: action, financeId: 'seed-f-0' });
  assert.equal(f.nodes.has('finance-dialog'), false);assert.equal(f.disk.writes, 0);
  assert.match(f.api.render(), /Accès réservé/);assert.equal(f.api.getSummary(), null);assert.equal(f.api.captureDraft(), null);
  assert.equal(f.api.restoreDraft({ version: 1, userId: 'grace', context: { mode: 'expense', id: null }, fields: { amount: '12,' }, baseline: '' }).ok, false);
  f.api.afterRender();assert.equal(f.nodes.has('finance-dialog'), false);assert.equal(f.disk.writes, 0);
});
test('finance stops exposing an open draft when its user loses access', () => {
  for (const revoke of [f => { f.context.U = f.context.USERS.find(user => user.role === 'agent'); }, f => { f.context.sigaIsActiveUser = () => false; }]) {
    const f = browserModule('finance.js', 'hier');f.click({ financeAction: 'new-expense' });
    const form = f.nodes.get('finance-form');form.elements.namedItem('amount').value = '12,';
    const snapshot = f.api.captureDraft();assert.ok(snapshot);revoke(f);snapshot.userId = f.context.U.id;
    assert.match(f.api.render(), /Accès réservé/);assert.equal(f.api.captureDraft(), null);assert.equal(f.api.getSummary(), null);assert.equal(f.api.hasUnsaved(), false);
    const restored = f.api.restoreDraft(snapshot);assert.equal(restored.ok, false);assert.match(restored.message, /Accès réservé/);
    f.api.afterRender();const dialog = f.nodes.get('finance-dialog');assert.equal(dialog.open, false);assert.equal(dialog.innerHTML, '');assert.equal(f.disk.writes, 0);
  }
});
test('finance restores a direction remark but never approves or pays the expense', () => {
  const f = browserModule('finance.js', 'dir'); f.click({ financeAction: 'view', financeId: 'seed-f-3' });
  const dialog = f.nodes.get('finance-dialog'), remark = dialog.fields.find(field => field.name === 'financeRemark');
  remark.value = 'Préciser le justificatif\n'; const snapshot = f.api.captureDraft(); f.api.close(true);
  assert.equal(f.api.restoreDraft(snapshot).ok, true);
  assert.equal(f.nodes.get('finance-dialog').fields.find(field => field.name === 'financeRemark').value, 'Préciser le justificatif\n');
  assert.equal(f.disk.writes, 0); f.api.close(true);
  snapshot.context.recordVersion -= 1; assert.equal(f.api.restoreDraft(snapshot).ok, false);
});
test('office adapter preserves raw note, empty title and checkbox without committing', () => {
  const f = browserModule('office.js'); f.click({ officeNew: 'notes' });
  const form = f.nodes.get('office-form'); form.elements.namedItem('title').value = ''; form.elements.namedItem('body').value = 'Note non terminée\n'; form.elements.namedItem('pinned').checked = true;
  const snapshot = f.api.captureDraft(); f.api.close(true);
  assert.equal(f.api.restoreDraft(snapshot).ok, true);
  const restored = f.nodes.get('office-form');
  assert.equal(restored.elements.namedItem('title').value, ''); assert.equal(restored.elements.namedItem('body').value, 'Note non terminée\n'); assert.equal(restored.elements.namedItem('pinned').checked, true);
  assert.equal(f.disk.writes, 0); assert.equal(f.api.hasUnsaved(), true);
  assert.equal(f.api.restoreDraft({ ...snapshot, userId: 'patrick' }).ok, false);
});
