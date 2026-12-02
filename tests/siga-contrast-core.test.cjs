const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

function setup() {
  const storage = new Map();
  const node = () => ({ value: '', innerHTML: '', textContent: '', hidden: true, dataset: {},
    focus() {}, setAttribute() {}, querySelector() { return null; }, querySelectorAll() { return []; },
    classList: { add() {}, remove() {} } });
  const nodes = new Map(['#toast', '#modal', '#paper'].map(key => [key, node()]));
  const context = { console, Date, atob, URL, Blob, setTimeout: () => 0, clearTimeout() {},
    addEventListener() {}, scrollTo() {}, confirm: () => true,
    localStorage: { getItem: key => storage.get(key) || null, setItem: (key, value) => storage.set(key, value) },
    sessionStorage: { getItem() { return null; }, setItem() {}, removeItem() {} },
    document: { querySelector: key => nodes.get(key) || null, querySelectorAll: () => [], addEventListener() {} } };
  vm.createContext(context);
  vm.runInContext(fs.readFileSync(path.join(__dirname, '../assets/siga-core.js'), 'utf8'), context);
  const run = code => vm.runInContext(code, context);
  run("render=()=>{}; U=USERS[0]; DB.list=[]; E={id:null,owner:U.id,tpl:'conge',status:'brouillon',v:mkV(U.prof)}; S=E.v; S.type='annuel'; S.debut=iso(60)");
  return run;
}

test('annual leave balance keeps its figures and selects paired theme colors for normal and exceeded balances', () => {
  const run = setup();
  const normal = run('balHTML()');
  assert.match(normal, /30 jours dus · 0 pris · <b>30 restants/);
  assert.match(normal, /data-tone="success"/);
  assert.doesNotMatch(normal, /style=|#[a-f\d]{3}/i);
  run("DB.list=[{...E,id:999,status:'imprime',v:{...S,exercice:Y}}]");
  const exceeded = run('balHTML()');
  assert.match(exceeded, /30 jours dus · 30 pris · <b>0 restants/);
  assert.match(exceeded, /data-tone="danger"/);
  assert.match(exceeded, /dépasse votre solde/);
  assert.doesNotMatch(exceeded, /style=|#[a-f\d]{3}/i);
});

test('calculated leave dates keep notice validation while using theme aware alert states', () => {
  const run = setup();
  const valid = run('leaveHTML()');
  assert.match(valid, /data-tone="success"/);
  assert.match(valid, /Reprise du service/);
  assert.doesNotMatch(valid, /Délai de 4 semaines non respecté|style=/);
  run('S.debut=iso(0)');
  const late = run('leaveHTML()');
  assert.match(late, /data-tone="danger"/);
  assert.match(late, /Délai de 4 semaines non respecté/);
  assert.match(late, /data-act="earliest"/);
  assert.doesNotMatch(late, /style=/);
});

test('administration defined fields remain readonly without imposing a light background', () => {
  const run = setup();
  run("S.nom='Agent de démonstration'");
  const readonly = run("inp('nom','Nom','text','',null,true)");
  assert.match(readonly, /défini par l’administration/);
  assert.match(readonly, /value="Agent de démonstration"[^>]* readonly/);
  assert.doesNotMatch(readonly, /style=|background:/);
  assert.doesNotMatch(run("inp('nom','Nom','text','',null,false)"), /readonly/);
});
