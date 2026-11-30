const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
function setup() {
 const storage=new Map(),nodes={};
 const node=()=>({textContent:'',innerHTML:'',value:'',hidden:true,checked:false,disabled:false,isConnected:true,dataset:{},focus(){},setAttribute(){},removeAttribute(){},querySelectorAll(){return[]},classList:{add(){},remove(){}}});
 for(const id of ['#toast','#modal','#sgck','#pin','#perr','#paper','#vn','#vres','[data-c]'])nodes[id]=node();
 const context={console,Date,confirm:()=>true,setTimeout:()=>0,clearTimeout(){},print(){},render(){},fit(){},sanitizeLetterHTML:x=>x,sg:x=>x,sgA:x=>x,dt:x=>String(x),document:{activeElement:node(),body:node(),querySelector:s=>nodes[s]||null,querySelectorAll:()=>[],addEventListener(){}},addEventListener(){},sessionStorage:{getItem(){return null},setItem(){},removeItem(){}},localStorage:{getItem:k=>storage.get(k)||null,setItem:(k,v)=>storage.set(k,v)}};
 vm.createContext(context);
 for(const file of ['data.js','workflow.js','actions.js']){
  let source=fs.readFileSync(path.join(__dirname,'../assets',file),'utf8');
  if(file==='actions.js')source=source.replace(/render\(\);\s*$/,'');
  vm.runInContext(source,context,{filename:file});
 }
 return{context,nodes,storage,run:source=>vm.runInContext(source,context)};
}
test('first-run example records retain their revision across reloads before a business action',()=>{
 const {storage,run}=setup();
 const raw=storage.get(run('KEY'));
 assert.ok(raw);
 assert.equal(JSON.parse(raw).list[0].log.at(-1).t,run('DB.list[0].log.at(-1).t'));
 const context={Date,console,sessionStorage:{getItem(){return null}},localStorage:{getItem:k=>storage.get(k)||null,setItem(){throw Error('Existing records must not be overwritten at startup')}}};
 vm.createContext(context);
 vm.runInContext(fs.readFileSync(path.join(__dirname,'../assets/data.js'),'utf8'),context);
 assert.equal(vm.runInContext('JSON.stringify(DB)',context),raw);
});

test('business-day dates reject malformed ranges and count weekends correctly',()=>{
 const{run}=setup();
 assert.equal(run("work('2026-11-27','2026-11-30')"),2);
 assert.equal(run("addWork('2026-11-27',2)"),'2026-11-30');
 assert.equal(run("addWork('2026-11-28',1)"),'2026-11-30');
 assert.equal(run("work('2026-12-10','2026-12-01')"),null);
 assert.equal(run("validDate('2026-02-30')"),false);
 assert.equal(run("addWork('2026-11-30',Infinity)"),'');
 assert.equal(run("addWork('2026-11-30',-4)"),'');
 assert.equal(run("nd({jours:'2.5'})"),0);
 assert.equal(run("endOf({debut:'2026-11-30',jours:'5',type:'annuel',fin:'2020-01-01'})"),'2026-12-04');
});
test('document references are exact and retain their recorded year',()=>{
 const{run,nodes}=setup();run('byId(5).year=2020');
 assert.equal(run('refOf(byId(5))'),'DANTIC/0005/2020');
 assert.equal(run("findReference('DANTIC/0005/2020').id"),5);
 assert.equal(run("findReference('0005').id"),5);
 for(const ref of ['DANTIC/0005/1900','unrelated0005','OTHER/0005/2020','DANTIC/0005/2020/extra'])assert.equal(run(`findReference(${JSON.stringify(ref)})`),null);
 nodes['#vn'].value='DANTIC/0005/2020';run('verify()');
 assert.match(nodes['#vres'].innerHTML,/simulée/);
 assert.doesNotMatch(nodes['#vres'].innerHTML,/authentique/);
});
test('submission requires complete, coherent fields across all document types',()=>{
 const{run}=setup();run("U=USERS[0];E={id:null,owner:U.id,tpl:'conge',v:mkV({debut:'2026-11-30',jours:'5'})};S=E.v");
 assert.equal(run('validateLetter(E)'),null);
 run("E.v.jours='-2'");assert.equal(run('validateLetter(E).key'),'jours');
 run("E.tpl='sortie';E.v.dateS='2026-11-30';E.v.hs='14:00';E.v.hr='10:00'");assert.equal(run('validateLetter(E).key'),'hr');
 run("E.tpl='absence';E.v.debut='2026-12-10';E.v.fin='2026-12-01'");assert.equal(run('validateLetter(E).key'),'fin');
 run("E.tpl='etat';E.v.items=[['Papier','0']]");assert.equal(run('validateLetter(E).key'),'items');
 run("E.v.items=[['Papier','12']]");assert.equal(run('validateLetter(E)'),null);
 run("E.tpl='aide';E.v.sit='  '");assert.equal(run('validateLetter(E).key'),'sit');
});
test('failed persistence rolls state back and leaves draft edits available to retry',()=>{
 const{run,context,nodes}=setup();
 run("U=USERS[0];startEditor({id:null,owner:U.id,chef:U.chef,tpl:'attest',status:'brouillon',v:mkV({usage:'Test'}),log:[]})");
 const originalCount=run('DB.list.length'),originalId=run('DB.n');
 context.localStorage.setItem=()=>{throw Error('quota')};run('commit(false)');
 assert.equal(run('DB.list.length'),originalCount);assert.equal(run('DB.n'),originalId);assert.equal(run('E.id'),null);assert.equal(run('E.v.usage'),'Test');
 assert.match(nodes['#toast'].textContent,/impossible/);
 context.localStorage.setItem=()=>{};run('commit(false)');assert.equal(run('DB.list.length'),originalCount+1);
});
test('workflow enforces ordered actors and clears approvals after a return',()=>{
 const{run,nodes}=setup();
 run("U=USERS.find(x=>x.id==='grace');V.id=1;act('toagent')");assert.equal(run('byId(1).status'),'soumis');
 run("U=USERS.find(x=>x.role==='sec');V.id=1;act('secok')");assert.equal(run('byId(1).status'),'visa');
 run("U=USERS.find(x=>x.id==='cb1');V.me='cb1';V.id=1;V.kind='hier'");nodes['#sgck'].checked=true;nodes['#pin'].value='1234';run("act('dosign')");assert.equal(run('byId(1).status'),'verifie');
 run("U=USERS.find(x=>x.role==='dir');V.id=1;V.kind='dir';act('dosign')");assert.equal(run('byId(1).status'),'signe');
 run("U=USERS.find(x=>x.role==='sec');V.id=1;act('toagent')");assert.equal(run('byId(1).status'),'agsign');
 run("U=USERS.find(x=>x.id==='grace');V.id=1;V.kind='agent';act('dosign')");assert.equal(run('byId(1).status'),'pret');
 run("U=USERS.find(x=>x.role==='sec');V.id=1;act('printed')");assert.equal(run('byId(1).status'),'imprime');
 run("U=USERS.find(x=>x.role==='dir');V.id=2;byId(2).sig={by:'obsolete',at:1};byId(2).agsig={at:2}");nodes['[data-c]'].value='Corrigez les dates.';run("act('dirback')");
 assert.equal(run('byId(2).status'),'soumis');assert.equal(run('byId(2).visa'),undefined);assert.equal(run('byId(2).sig'),undefined);assert.equal(run('byId(2).agsig'),undefined);
});
test('leave balances use the selected exercise and missing profiles do not crash',()=>{
 const{run}=setup();assert.equal(run("bal('grace',null,Y+1).taken"),0);assert.equal(run("bal('grace',null,Y).taken"),10);
 assert.equal(run("ownerBureau({owner:'dir',v:{bureau:'Direction'}})"),'Direction');
 run('DB.pres.cb1.in=false;DB.pres.cb1.dele=true');assert.equal(run("resolve('cb1').id"),'cb2');
 run('DB.pres.cb2.in=false');assert.equal(run("resolve('cb1').id"),'cd');
});
test('malformed persisted state is rejected while valid legacy data gains stable references',()=>{
 const{run}=setup();assert.equal(run('normalizeDB({list:[],pres:{}})'),null);
 assert.equal(run("normalizeDB({list:[{id:1}],pres:{}})"),null);
 assert.equal(run('normalizeDB(seed()).list.every(r=>Number.isInteger(r.year))'),true);
});

test('a signature can be retried after storage failure without advancing the circuit',()=>{
 const{run,context,nodes}=setup();
 run("U=USERS.find(x=>x.role==='dir');V={role:U.role,screen:'review',id:2,kind:'dir',me:'cb1'}");
 nodes['#sgck'].checked=true;nodes['#pin'].value='1234';
 context.localStorage.setItem=()=>{throw Error('quota')};run("act('dosign')");
 assert.equal(run('byId(2).status'),'verifie');assert.equal(run('byId(2).sig'),undefined);assert.equal(run('V.screen'),'review');assert.equal(run('V.id'),2);
 context.localStorage.setItem=()=>{};run("act('dosign')");assert.equal(run('byId(2).status'),'signe');assert.equal(run('V.screen'),'list');
});

test('every role and list tab renders compatible workflow markup',()=>{
 const{run,context}=setup();
 vm.runInContext(fs.readFileSync(path.join(__dirname,'../assets/views.js'),'utf8'),context,{filename:'views.js'});
 const roles=run('USERS.map(x=>x.id)');
 for(const id of roles){
  run(`U=USERS.find(x=>x.id===${JSON.stringify(id)});V={role:U.role,me:U.me||'cb1',screen:'list',id:null,tab:0}`);
  for(let tab=0;tab<5;tab++)assert.equal(typeof run(`V.tab=${tab};({agent:vAgent,sec:vSec,hier:vHier,dir:vDir}[U.role])()`),'string');
 }
 run("U=USERS.find(x=>x.role==='dir');V={role:U.role,me:'cb1',screen:'review',id:2,tab:0}");assert.match(run('vDir()'),/data-act="dirsign"/);
 run("U=USERS.find(x=>x.id==='cb1');V={role:U.role,me:'cb1',screen:'review',id:6,tab:0}");assert.match(run('vHier()'),/data-act="hierok"/);
 run("U=USERS.find(x=>x.role==='sec');V={role:U.role,me:'cb1',screen:'review',id:1,tab:0}");assert.match(run('vSec()'),/data-act="secok"/);
});
test('search and export visibility excludes other agents drafts',()=>{
 const{run}=setup();
 run("DB.list.push({id:99,year:Y,owner:'grace',chef:'cb1',tpl:'attest',status:'brouillon',v:mkV({}),log:[]})");
 run("U=USERS.find(x=>x.id==='patrick');V.me='cb2'");assert.equal(run("vis().every(r=>r.owner==='patrick')"),true);
 for(const id of ['sec1','cb1','dir']){
  run(`U=USERS.find(x=>x.id===${JSON.stringify(id)});V.me=U.me||'cb1'`);
  assert.equal(run('vis().some(r=>r.id===99)'),false);
 }
 run("U=USERS.find(x=>x.id==='grace')");assert.equal(run('vis().some(r=>r.id===99)'),true);
});
