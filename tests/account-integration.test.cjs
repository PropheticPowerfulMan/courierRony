const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { webcrypto } = require('node:crypto');
const authModel = require('../assets/account-auth.js');
const seeds = require('../assets/account-seeds.js');
const read = name => fs.readFileSync(path.join(__dirname, '../assets', name), 'utf8');
const plain = value => JSON.parse(JSON.stringify(value));

function storage(initial = []) {
  const map = new Map(initial), writes = [];
  return { map, writes, getItem: key => map.get(key) ?? null,
    setItem(key, value) { writes.push([key, value]); map.set(key, String(value)); },
    removeItem(key) { map.delete(key); } };
}
function coreFixture(legacy = null) {
  const disk = storage(), session = storage(legacy ? [['siga_user_v1', legacy]] : []);
  const nodes = {}, listeners = {}, events = [];
  const node = () => ({ value:'', innerHTML:'', textContent:'', hidden:true, checked:false, dataset:{},
    focus() {}, setAttribute() {}, querySelector() { return null; }, querySelectorAll() { return []; },
    insertAdjacentHTML() {}, classList:{ add() {}, remove() {} } });
  for (const key of ['#toast','#modal','#lu','#lp','#lerr','#lf']) nodes[key] = node();
  const submit = { disabled:false, textContent:'Accéder' };
  nodes['#lf'].id = 'lf'; nodes['#lf'].querySelector = () => submit;
  const context = { console, Date, atob, URL, URLSearchParams, Blob, TextEncoder, Uint8Array,
    setTimeout:() => 0, clearTimeout() {}, scrollTo() {}, confirm:() => true, print() {},
    localStorage:disk, sessionStorage:session, crypto:webcrypto,
    addEventListener(type, fn) { (listeners['window:'+type] ||= []).push(fn); },
    dispatchEvent(event) { events.push({ type:event.type, user:this.runUser?.() }); for (const fn of listeners['window:'+event.type] || []) fn(event); },
    CustomEvent:class { constructor(type, options = {}) { this.type=type; this.detail=options.detail; } },
    document:{ querySelector:key => nodes[key] || null, querySelectorAll:() => [],
      addEventListener(type, fn) { (listeners[type] ||= []).push(fn); },
      createElement:tag => tag === 'template' ? { innerHTML:'', content:{ querySelectorAll:() => [] } } : node() } };
  context.window = context;
  vm.createContext(context); vm.runInContext(read('siga-core.js'), context, { filename:'siga-core.js' });
  const run = code => vm.runInContext(code, context);
  context.runUser = () => run('U?.id');
  run('render=()=>{window.__renderedUser=U?.id;};');
  const login = () => listeners.submit.find(fn => fn.constructor.name === 'AsyncFunction')({ target:nodes['#lf'], preventDefault() {} });
  return { context, run, nodes, listeners, disk, session, events, submit, login };
}
function moduleFunction() {
  const source=read('siga-shell.js'), start=source.indexOf('function sigaAvailableModules('), end=source.indexOf('const sigaInitials',start);
  assert.ok(start>=0 && end>start, 'Navigation entry point exists');
  return source.slice(start,end);
}
function bridgeFixture(options = {}) {
  const users = [{ id:'agent1', u:'agent', name:'Agent Exemple', role:'agent', active:true }, { id:'sec1', u:'sec', name:'Secrétariat Exemple', role:'sec', active:true }];
  const listeners = {}, calls = [], disk=storage(), sessions=storage([['siga_user_v1','sec1']]);
  const state = { valid:true, preferences:{ theme:'dark', density:'comfortable', homeModule:'office', reduceMotion:true, ...options.preferences }, options:null };
  const media={matches:false,addEventListener(type,fn){(listeners['media:'+type] ||= []).push(fn);}};
  const auth = { restoreSession:() => options.restored ? {ok:true,userId:options.restored} : {ok:false},
    isSessionValid:() => state.valid, getPreferences:() => state.preferences,
    reload() { calls.push('reload'); return {ok:true}; },
    savePreferences(patch) { calls.push(['save',plain(patch)]); return {ok:true}; } };
  const context = { console, URLSearchParams, USERS:users, U:null, V:{}, SIGA_MOD:'courrier', sigaServiceKeys:['finance','office'],
    sigaIsActiveUser:user => user.active===true, localStorage:disk, sessionStorage:sessions, crypto:webcrypto,
    location:{search:options.search || ''}, matchMedia:()=>media, document:{body:{dataset:{}},documentElement:{dataset:{},style:{}},querySelector:()=>null,addEventListener(type,fn){(listeners[type] ||= []).push(fn);}},
    CustomEvent:class { constructor(type, opts={}) { this.type=type;this.detail=opts.detail; } },
    addEventListener(type, fn) { (listeners[type] ||= []).push(fn); },
    dispatchEvent(event) { for (const fn of listeners[event.type] || []) fn(event); },
    CourierAppearance:{ setTheme(theme) { calls.push(['theme',theme]); context.dispatchEvent({type:'courier:themechange'}); }, getPreference:() => 'light' },
    CourierExperience:{ setDensity(density) { calls.push(['density',density]); context.dispatchEvent({type:'courier:densitychange',detail:{density}}); } },
    SigaAccount:{clearSecrets:message => calls.push(['clear',message]),close:force => calls.push(['close',force])},
    sigaLockRevokedSession:() => calls.push('lock'),
    SigaAccountSeeds:seeds, SigaAccountAuthModel:{ KEY:authModel.KEY, createAuth(env) { state.options=env;return auth; } } };
  context.window=context;
  vm.createContext(context);if(options.realTheme)vm.runInContext(read('theme-init.js'),context);vm.runInContext(moduleFunction()+'\n'+read('account-bridge.js'),context);
  return {context,state,calls,users,disk,sessions,auth,media,event(type,detail={}) { context.dispatchEvent({type,...detail}); }};
}

test('a legacy user ID cannot restore a session, even with a valid demo password in the catalog', () => {
  const f=coreFixture('agent1');assert.equal(f.run('U'),null);
  const writes=f.disk.writes.length;
  f.context.SigaAccountAuthModel=authModel;f.context.SigaAccountSeeds=seeds;
  f.context.location={search:''};f.context.document.body={dataset:{}};
  vm.runInContext(moduleFunction()+'\n'+read('account-bridge.js'),f.context);
  assert.equal(f.run('U'),null);assert.equal(f.context.SigaAccountAuth.isSessionValid(),false);
  assert.equal(f.session.getItem('siga_user_v1'),null);assert.equal(f.disk.writes.length,writes);assert.equal(f.disk.getItem(authModel.KEY),null);
});

test('login fails closed when the verifier is unavailable or refuses the catalog demo password', async () => {
  const f=coreFixture();f.nodes['#lu'].value=f.run('USERS[0].u');f.nodes['#lp'].value=f.run('USERS[0].p');
  await f.login();assert.equal(f.run('U'),null);assert.match(f.nodes['#lerr'].textContent,/indisponible/);
  f.context.SigaAccountAuth={authenticate:async() => ({ok:false,message:'Vérification refusée.'})};
  await f.login();assert.equal(f.run('U'),null);assert.equal(f.events.length,0);assert.equal(f.nodes['#lp'].value,'');
  assert.match(f.nodes['#lerr'].textContent,/refusée/);assert.equal(f.submit.disabled,false);
});

test('async login clears the DOM secret immediately and dispatches authentication before rendering', async () => {
  const f=coreFixture();let finish,attempts=0;
  f.context.SigaAccountAuth={authenticate(username,password) { attempts++;assert.equal(username,f.run('USERS[0].u'));assert.equal(password,'TransientSecret');return new Promise(resolve => finish=resolve); }};
  f.nodes['#lu'].value=f.run('USERS[0].u');f.nodes['#lp'].value='TransientSecret';
  const pending=f.login();assert.equal(f.nodes['#lp'].value,'');assert.equal(f.submit.disabled,true);assert.equal(f.run('U'),null);
  await f.login();assert.equal(attempts,1);
  f.context.addEventListener('siga:authenticated',() => { assert.equal(f.context.__renderedUser,undefined);assert.equal(f.run('U.id'),'agent1'); });
  finish({ok:true,userId:'agent1'});await pending;
  assert.equal(f.context.__renderedUser,'agent1');assert.deepEqual(f.events.map(event => event.type),['siga:authenticated']);
  assert.equal(f.submit.disabled,false);assert.equal(f.session.getItem('siga_user_v1'),null);
});

test('changing the selected login identity while verification is pending cancels the resulting session', async () => {
  const f=coreFixture();let finish,loggedOut=0;
  f.context.SigaAccountAuth={authenticate:() => new Promise(resolve => finish=resolve),logout:() => loggedOut++};
  f.nodes['#lu'].value=f.run('USERS[0].u');f.nodes['#lp'].value='Transient';const pending=f.login();
  f.nodes['#lu'].value='another.account';finish({ok:true,userId:'agent1'});await pending;
  assert.equal(f.run('U'),null);assert.equal(loggedOut,1);assert.equal(f.events.length,0);
});

test('profile selection only fills public demo credentials when the verifier explicitly allows them', () => {
  const f=coreFixture();const click=f.listeners.click[0];
  const target={dataset:{fill:'agent1'},closest() {return this;}};
  f.context.SigaAccountAuth={canUseDemo:() => false};f.nodes['#lp'].value='PreviousSecret';click({target});
  assert.equal(f.nodes['#lu'].value,f.run('USERS[0].u'));assert.equal(f.nodes['#lp'].value,'');
  f.context.SigaAccountAuth.canUseDemo=() => true;click({target});assert.equal(f.nodes['#lp'].value,f.run('USERS[0].p'));
});

test('account preferences receive explicit role permissions without widening Finance or attendance access', () => {
  const source=moduleFunction();
  for (const role of ['agent','hier','sec','dir']) {
    const modules=plain(vm.runInNewContext(source+';sigaAvailableModules({id:"current",role:'+JSON.stringify(role)+'})',{U:null}));
    assert.equal(new Set(modules).size,modules.length);assert.equal(modules.includes('finance'),role!=='agent');
    assert.equal(modules.includes('attendance'),role==='sec');assert.equal(modules.includes('absences'),false);
    assert.ok(modules.includes('pilotage')&&modules.includes('guides'));
  }
  for(const user of [null,{role:'unknown'},{role:'sec',active:false}])assert.deepEqual(plain(vm.runInNewContext(source+';sigaAvailableModules(user)',{U:null,user})),[]);
  const f=bridgeFixture({restored:'agent1'});assert.equal(f.state.options.getUser().id,'agent1');
  assert.equal(f.state.options.getAllowedModules(f.users[0]).includes('finance'),false);
  assert.equal(f.state.options.getAllowedModules(f.users[1]).includes('attendance'),true);
  assert.equal(f.state.options.seedVerifiers,seeds);
});

test('restored visual preferences do not loop back into writes and an account home stays authorized', () => {
  const f=bridgeFixture({restored:'agent1'});assert.equal(f.context.U.id,'agent1');
  assert.equal(f.context.document.body.dataset.accountReduceMotion,'true');assert.equal(f.calls.some(call => Array.isArray(call)&&call[0]==='save'),false);
  f.event('siga:authenticated');assert.equal(f.context.SIGA_MOD,'office');assert.equal(f.context.V.screen,'office');
  f.context.SIGA_MOD='courrier';f.state.preferences.homeModule='finance';f.event('siga:authenticated');assert.equal(f.context.SIGA_MOD,'courrier');
  const direct=bridgeFixture({restored:'agent1',search:'?section=guides'});direct.event('siga:authenticated');assert.equal(direct.context.SIGA_MOD,'courrier','A direct route takes precedence over the saved landing page');
});

test('session restoration applies only an authorized home module and preserves direct-link priority',()=>{
  const normal=bridgeFixture({restored:'agent1'});
  assert.equal(normal.context.SIGA_MOD,'office');assert.equal(normal.context.V.screen,'office');assert.equal(normal.context.U.id,'agent1');
  assert.equal(normal.calls.some(call=>Array.isArray(call)&&call[0]==='save'),false);
  const forbidden=bridgeFixture({restored:'agent1',preferences:{homeModule:'finance'}});
  assert.equal(forbidden.context.SIGA_MOD,'courrier');assert.equal(forbidden.context.V.screen,'list');
  const direct=bridgeFixture({restored:'agent1',search:'?section=guides'});
  assert.equal(direct.context.SIGA_MOD,'courrier');assert.equal(direct.context.V.screen,'list','A restored home does not replace a direct link');
});

test('focus and return to a visible tab lock an expired session without overwriting current work',()=>{
  for(const event of ['focus','visibilitychange']){
    const f=bridgeFixture({restored:'agent1'}),work={v:{usage:'Dernière saisie non enregistrée'}};
    f.context.E=work;f.disk.map.set('siga_registry_v1','registre conservé');f.disk.map.set('siga_update_recovery_v1','reprise conservée');f.state.valid=false;
    f.context.document.hidden=true;f.event('visibilitychange');assert.equal(f.calls.includes('lock'),false,'A hidden tab does not act as a foreground return');
    f.context.document.hidden=false;f.event(event);
    assert.ok(f.calls.includes('lock'));assert.ok(f.calls.some(call=>Array.isArray(call)&&call[0]==='clear'));
    assert.equal(f.context.E,work);assert.equal(work.v.usage,'Dernière saisie non enregistrée');assert.equal(f.context.U.id,'agent1');
    assert.equal(f.disk.getItem('siga_registry_v1'),'registre conservé');assert.equal(f.disk.getItem('siga_update_recovery_v1'),'reprise conservée');assert.equal(f.disk.writes.length,0);
  }
});

test('theme sources preserve account isolation while explicit system preference remains supported',()=>{
  const f=bridgeFixture({restored:'agent1',realTheme:true}),saves=()=>f.calls.filter(call=>Array.isArray(call)&&call[0]==='save');
  assert.equal(f.context.CourierAppearance.getPreference(),'dark');assert.equal(saves().length,0);
  f.event('storage',{key:'courier-rony:theme',newValue:'light'});
  assert.equal(f.context.CourierAppearance.getPreference(),'dark','A public tab cannot replace the active account appearance');
  for(const source of ['system','storage'])f.event('courier:themechange',{detail:{source}});
  assert.equal(saves().length,0);
  f.context.CourierAppearance.setTheme('system');assert.equal(f.context.CourierAppearance.getPreference(),'system');
  assert.deepEqual(saves(),[['save',{theme:'system'}]],'An explicit user choice is persisted once');
  f.media.matches=true;f.event('media:change');assert.equal(f.context.CourierAppearance.getTheme(),'dark');assert.equal(saves().length,1,'A system color change does not rewrite preferences');
  f.state.valid=false;f.event('storage',{key:'courier-rony:theme',newValue:'light'});
  assert.equal(f.context.CourierAppearance.getTheme(),'light','An unauthenticated page can follow the public theme');assert.equal(saves().length,1);
});

test('credential changes in another tab lock the interface without deleting the current work or identity', () => {
  const f=bridgeFixture({restored:'agent1'});f.context.E={v:{usage:'Brouillon métier à préserver'}};f.state.valid=false;
  f.event('storage',{key:authModel.KEY});assert.ok(f.calls.includes('reload'));assert.ok(f.calls.includes('lock'));
  assert.ok(f.calls.some(call => Array.isArray(call)&&call[0]==='clear'));assert.equal(f.context.U.id,'agent1');
  assert.equal(f.context.E.v.usage,'Brouillon métier à préserver');assert.equal(f.disk.writes.length,0);
  const before=f.calls.length;f.event('storage',{key:'unrelated-key'});assert.equal(f.calls.length,before);
});

test('a ready PWA update clears transient account secrets without persisting preferences', () => {
  const f=bridgeFixture({restored:'agent1'}), before=f.calls.length;f.event('courier:pwa-state',{detail:{updateAvailable:true}});
  assert.ok(f.calls.slice(before).some(call => Array.isArray(call)&&call[0]==='clear'));
  assert.equal(f.calls.slice(before).some(call => Array.isArray(call)&&call[0]==='save'),false);
});

test('revealed password fields and sensitive markers remain excluded from generic SIGA recovery', () => {
  const secret='A revealed password that must never be exported';
  const field=(id,value,extra={}) => ({id,name:'',value,type:'text',dataset:{},checked:false,hasAttribute:() => false,...extra});
  const fields=[field('siga-setting-name','Donnée professionnelle'),field('account-new-password',secret),field('neutral-name',secret,{hasAttribute:name => name==='data-sensitive'}),field('neutral-autocomplete',secret,{autocomplete:'new-password'}),field('confirmation',secret,{name:'confirmation',hasAttribute:name => name==='data-sensitive'})];
  const app={querySelectorAll:selector => selector==='details'?[]:fields,querySelector:() => null,scrollTop:0};
  const context={U:{id:'agent1',role:'agent'},V:{screen:'list',tab:0},SIGA_MOD:'courrier',SIGA_ADMIN_TAB:'cadre',SIGA_STAFF_EDIT_ID:null,
    sigaAvailableModules:() => ['courrier'],document:{getElementById:id => id==='app'?app:null,activeElement:null},
    window:{PalatinCorrespondence:{captureDraft:() => null,restoreDraft:() => ({ok:true})},scrollY:0}};
  vm.runInNewContext(read('siga-recovery.js'),context);
  const draft=context.window.PalatinCorrespondence.captureDraft();assert.equal(draft.fields.length,1);assert.equal(draft.fields[0].value,'Donnée professionnelle');
  assert.doesNotMatch(JSON.stringify(draft),/revealed|confirmation|neutral|account-new-password/);
});

test('update recovery preserves account preference drafts and excludes every credential component', async () => {
  const {createRecovery,KEY,parse,stringify}=require('../assets/recovery.js');
  const local=storage(),session=storage(),user={id:'agent1',role:'agent'},restored=[];
  const preferences={theme:'dark',density:'compact',homeModule:'guides',reduceMotion:true};
  const draft={version:1,userId:user.id,tab:'preferences',preferences};
  const model=createRecovery({localStorage:local,sessionStorage:session,getUser:()=>user,getRoute:()=>({screen:'list',tab:0,id:null}),getModules:()=>({account:{captureDraft:()=>draft,restoreDraft(value){restored.push(value);return {ok:true};}}}),token:()=>'test-account-nonce-123456',now:()=>1000,hasActiveWork:()=>false,restoreRoute() {}});
  assert.equal((await model.prepare()).ok,true);const raw=session.getItem(KEY),backup=parse(raw);
  assert.deepEqual(backup.drafts.account,draft);assert.equal(raw.includes(authModel.KEY),false);assert.equal(raw.includes('verifier'),false);
  const legacy=JSON.parse(raw);delete legacy.drafts.account;assert.equal(parse(JSON.stringify(legacy)).drafts.account,null,'Earlier update backups remain readable');
  assert.equal((await model.restore()).ok,true);assert.deepEqual(restored,[draft]);assert.equal(session.getItem(KEY),null);
  const exported=stringify({safe:'travail',currentPassword:'hidden-a',newPassword:'hidden-b',confirmationPassword:'hidden-c',privateKey:'hidden-d',verifier:'hidden-e',salt:'hidden-f',password:'hidden-g'});
  assert.deepEqual(JSON.parse(exported),{safe:'travail'});
});
