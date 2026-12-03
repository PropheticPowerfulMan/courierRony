const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
function setup(initial,sessionUser=null){
 const storage=new Map(initial||[]),nodes={},listeners={};
 const node=()=>({value:'',innerHTML:'',textContent:'',hidden:true,checked:false,dataset:{},focus(){},setAttribute(){},querySelector(){return null},querySelectorAll(){return[]},insertAdjacentHTML(){},classList:{add(){},remove(){}}});
 for(const key of ['#toast','#modal','#paper','#vn','#vres','#pin','#perr','#sgck','[data-c]','#siga-staff-destination','#siga-delete-reason','#lu','#lp','#lerr'])nodes[key]=node();
 const context={console,Date,atob,URL,Blob,setTimeout:()=>0,clearTimeout(){},addEventListener(){},scrollTo(){},confirm:()=>true,print(){},localStorage:{getItem:key=>storage.get(key)||null,setItem:(key,value)=>storage.set(key,value)},sessionStorage:{getItem(){return sessionUser},setItem(){},removeItem(){sessionUser=null}},document:{querySelector:key=>nodes[key]||null,querySelectorAll:()=>[],addEventListener:(name,fn)=>{(listeners[name]||=[]).push(fn)},createElement:tag=>tag==='template'?{innerHTML:'',content:{querySelectorAll:()=>[]}}:node()}};
 vm.createContext(context);vm.runInContext(fs.readFileSync(path.join(__dirname,'../assets/siga-core.js'),'utf8'),context,{filename:'siga-core.js'});
 const run=code=>vm.runInContext(code,context);run('render=()=>{}');
 return{context,storage,nodes,listeners,run};
}

const asDirector=f=>f.run("U=USERS.find(u=>u.role==='dir')");
const prepareTransfer=(f,target="DANTIC_ROSTER.find(p=>p.code==='1384')")=>{
 asDirector(f);f.run("SIGA_STAFF_TRANSFER_ID='1408'");
 f.nodes['#siga-staff-destination'].value=f.run(`encodeURIComponent(JSON.stringify([((${target})).bureau,((${target})).division]))`);
};

test('legacy active defaults and immutable personnel identities protect managers',()=>{
 const f=setup();assert.equal(f.run('USERS.every(u=>sigaIsActiveUser(u))'),true);
 assert.equal(f.run("sigaCanManageAgent(DB.staffDirectory.find(p=>p.code==='1408'))"),true);
 for(const code of ['1306','1307','1383','1384','1402']){
  assert.equal(f.run(`sigaCanManageAgent(DB.staffDirectory.find(p=>p.code==='${code}'))`),false);
  f.run(`var boss=DB.staffDirectory.find(p=>p.code==='${code}');if(boss){boss.grade='ATA2';boss.function='Agent';}`);
  assert.equal(f.run(`sigaCanManageAgent(DB.staffDirectory.find(p=>p.code==='${code}'))`),false);
 }
 f.run("var impostor={...DB.staffDirectory.find(p=>p.code==='1408'),mat:'507 433'}");assert.equal(f.run('sigaCanManageAgent(impostor)'),false);
});

test('transfer and withdrawal require Director, an opened target and a validated bureau/division',()=>{
 const f=setup();f.run("U=USERS[0];SIGA_STAFF_TRANSFER_ID='1408';SIGA_STAFF_DELETE_ID='1408'");
 assert.equal(f.run("sigaSaveStaffTransfer('1408')"),false);assert.equal(f.run("sigaConfirmStaffDelete('1408')"),false);
 prepareTransfer(f);assert.equal(f.run("sigaSaveStaffTransfer('1385')"),false);
 f.nodes['#siga-staff-destination'].value=encodeURIComponent(JSON.stringify(['Administration Des Bases Des Données','Wrong division']));
 assert.equal(f.run("sigaSaveStaffTransfer('1408')"),false);
 for(const bad of ['null','{}','[1,2]']){f.nodes['#siga-staff-destination'].value=encodeURIComponent(bad);assert.equal(f.run("sigaSaveStaffTransfer('1408')"),false)}
 assert.equal(f.run("DB.staffDirectory.find(p=>p.code==='1408').history"),undefined);
});

test('represented transfers update editable drafts, profile and team while preserving submitted snapshots',()=>{
 const f=setup();f.run("U=USERS[0];startDraft('attest');E.v.usage='Retain my text';sigaAutoSaveDraft();var draftId=E.id;var submitted=JSON.stringify(byId(1));var originalBureau=ownerBureau(byId(1));var ids=JSON.stringify(DB.list.map(r=>r.id))");
 prepareTransfer(f);assert.equal(f.run("sigaSaveStaffTransfer('1408')"),true);
 assert.equal(f.run("USERS[0].chef"),'cb2');assert.equal(f.run('USERS[0].assignmentPending'),false);
 assert.equal(f.run('byId(draftId).chef'),'cb2');assert.equal(f.run('byId(draftId).v.usage'),'Retain my text');
 assert.equal(f.run('JSON.stringify(byId(1))===submitted'),true);assert.equal(f.run('ownerBureau(byId(1))===originalBureau'),true);
 assert.equal(f.run('JSON.stringify(DB.list.map(r=>r.id))===ids'),true);
 f.run("U=USERS.find(u=>u.me==='cb1')");assert.equal(f.run("reportTeamUsers().some(u=>u.id==='agent1')"),false);
 f.run("U=USERS.find(u=>u.me==='cb2')");assert.equal(f.run("reportTeamUsers().some(u=>u.id==='agent1')"),true);
 const again=setup(f.storage);assert.equal(again.run('USERS[0].chef'),'cb2');assert.equal(again.run('sigaLoadError'),'');
});

test('cross-division transfers without a configured account keep drafts and block submission explicitly',()=>{
 const f=setup();prepareTransfer(f,"sigaBureauTargets().find(p=>p.division!==DB.staffDirectory.find(x=>x.code==='1408').division)");
 assert.equal(f.run("sigaSaveStaffTransfer('1408')"),true);assert.equal(f.run('USERS[0].chef'),null);assert.equal(f.run('USERS[0].assignmentPending'),true);
 f.run("U=USERS[0];startDraft('attest');E.v.usage='Work in progress'");assert.equal(f.run('commit(true)'),false);assert.match(f.nodes['#toast'].textContent,/Circuit à configurer/);
 assert.equal(f.run('commit(false)'),true);assert.equal(f.run('E.chef'),null);assert.equal(f.run('E.assignmentPending'),true);
 const again=setup(f.storage);assert.equal(again.run('USERS[0].chef'),null);assert.equal(again.run('USERS[0].assignmentPending'),true);
});

test('failed personnel writes roll back data and profiles, retain the form and avoid success notices',()=>{
 for(const action of ['transfer','delete']){
  const f=setup();prepareTransfer(f);f.run("SIGA_STAFF_DELETE_ID='1408';var before=JSON.stringify(DB);var beforeChef=USERS[0].chef;var beforeBureau=USERS[0].prof.bureau");f.context.localStorage.setItem=()=>{throw Error('quota')};
  assert.equal(f.run(action==='transfer'?"sigaSaveStaffTransfer('1408')":"sigaConfirmStaffDelete('1408')"),false);
  assert.equal(f.run('JSON.stringify(DB)===before'),true);assert.equal(f.run('USERS[0].chef===beforeChef&&USERS[0].prof.bureau===beforeBureau&&sigaIsActiveUser(USERS[0])'),true);
  assert.equal(f.run(action==='transfer'?'SIGA_STAFF_TRANSFER_ID':'SIGA_STAFF_DELETE_ID'),'1408');assert.match(f.nodes['#toast'].textContent,/Enregistrement impossible/);
 }
});

test('logical withdrawal preserves all histories and backups and blocks login, session and agent actions',async()=>{
 const f=setup();asDirector(f);f.run("SIGA_STAFF_DELETE_ID='1408';var original=JSON.stringify(DB.list);var count=DB.staffDirectory.length");f.nodes['#siga-delete-reason'].value='Décision de test';
 assert.equal(f.run("sigaConfirmStaffDelete('1408')"),true);assert.equal(f.run('JSON.stringify(DB.list)===original'),true);assert.equal(f.run('DB.staffDirectory.length===count'),true);
 assert.equal(f.run('sigaIsActiveUser(USERS[0])'),false);assert.equal(f.run("sigaEditableRoster().some(p=>p.code==='1408')"),false);assert.equal(f.run("sigaPersonRows().some(p=>p[2]==='1 637 149')"),false);
 assert.equal(f.run("sigaValidateBackup(DB).staffDirectory.find(p=>p.code==='1408').active"),false);
 f.nodes['#lu'].value='roni.kabeya';f.nodes['#lp'].value='AgentDemo#01';f.run("U=null;globalThis.SigaAccountAuth={authenticate:async()=>({ok:true,userId:'agent1'}),logout(){}};");await f.listeners.submit[0]({target:{id:'lf'},preventDefault(){}});assert.equal(f.run('U'),null);assert.match(f.nodes['#lerr'].textContent,/connexion|profil/i);
 f.run("U=USERS[0];E={id:null,tpl:'attest',owner:U.id,status:'brouillon',v:mkV(U.prof),log:[]};S=E.v;V.screen='edit'");assert.equal(f.run('commit(false)'),false);assert.equal(f.run('sigaAutoSaveDraft()'),false);assert.equal(f.run("act('agsign')"),false);assert.equal(f.run("startDraft('attest')"),false);
 const again=setup(f.storage,'agent1');assert.equal(again.run('U'),null);assert.equal(again.run('sigaIsActiveUser(USERS[0])'),false);
});

test('concurrent transfer refuses a stale save then aligns the open draft without losing text or audit history',()=>{
 const stale=setup();stale.run("U=USERS[0];startDraft('attest');E.v.usage='Unsaved local prose';sigaAutoSaveDraft();E.v.usage='Keep local prose'");
 const remote=setup(stale.storage);prepareTransfer(remote);assert.equal(remote.run("sigaSaveStaffTransfer('1408')"),true);stale.storage.set('siga_registry_v1',remote.storage.get('siga_registry_v1'));
 assert.equal(stale.run('commit(false)'),false);assert.equal(stale.run('E.v.usage'),'Keep local prose');assert.equal(stale.run('USERS[0].chef'),'cb2');
 assert.equal(stale.run('commit(false)'),true);assert.equal(stale.run('E.chef'),'cb2');assert.equal(stale.run('E.v.bureau===U.prof.bureau'),true);assert.equal(stale.run('E.log.some(x=>x.a.includes("transfert"))'),true);
 assert.equal(stale.run('E.v.usage'),'Keep local prose');
});

test('concurrent withdrawal refuses the first stale write and every later agent save',()=>{
 const stale=setup();stale.run("U=USERS[0];startDraft('attest');E.v.usage='Preserve this editor'");
 const remote=setup(stale.storage);asDirector(remote);remote.run("SIGA_STAFF_DELETE_ID='1408'");assert.equal(remote.run("sigaConfirmStaffDelete('1408')"),true);stale.storage.set('siga_registry_v1',remote.storage.get('siga_registry_v1'));
 assert.equal(stale.run('commit(false)'),false);assert.equal(stale.run('sigaIsActiveUser(U)'),false);assert.equal(stale.run('commit(false)'),false);assert.equal(stale.run('E.v.usage'),'Preserve this editor');
 assert.equal(stale.storage.get('siga_registry_v1'),remote.storage.get('siga_registry_v1'));
});

test('backup validation rejects malformed activity, personnel audit and circuit metadata',()=>{
 const f=setup();for(const change of ["bad.staffDirectory[0].active='false'","bad.personnel[0].assignmentPending=1","bad.staffDirectory[0].deletedAt='today'","bad.staffDirectory[0].deleteReason='x'.repeat(201)","bad.staffDirectory[0].history={}","bad.staffDirectory[0].history=[{at:1,action:7}]"]){f.run('var bad=JSON.parse(JSON.stringify(DB));'+change);assert.throws(()=>f.run('sigaValidateBackup(bad)'),undefined,change)}
});
