const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const path=require('node:path');
const {createHub,safe,validDate,dayAt}=require('../assets/workspace-hub.js');
const officeDomain=require('../assets/office.js');
const decisionsDomain=require('../assets/decisions.js');
const resourcesDomain=require('../assets/resources.js');
const financeDomain=require('../assets/finance.js');
const tick=Date.parse('2026-12-03T23:30:00Z'); // Already December 4 in Kinshasa.
const row=(id,patch={})=>({id,title:'Action '+id,due:'',status:'À faire',priority:'normal',done:false,...patch});

test('an Agent never calls the financial source, including when a caller supplies an overbroad module list',()=>{
  let financialReads=0;
  const hub=createHub({getUser:()=>({id:'a',role:'agent'}),getAllowedModules:()=>['finance','office'],sources:{finance(){financialReads++;return[row('private')];},office:()=>[row('own',{owner:'a'})]},clock:()=>tick});
  assert.deepEqual(hub.snapshot().items.map(item=>item.id),['office:own']);assert.equal(financialReads,0);assert.doesNotMatch(hub.csv(),/private|Frais de fonctionnement/);
});
test('an inactive or invalid session does not consult any source, export any row or show a guide',()=>{
  let reads=0,active=true;const actor={id:'a',role:'sec',active:false};const hub=createHub({getUser:()=>actor,isActive:()=>active,sources:{office(){reads++;return[];},finance(){reads++;return[];}}});
  assert.equal(hub.snapshot().authorized,false);assert.equal(hub.csv(),null);assert.deepEqual(hub.guides(),[]);actor.active=true;active=false;assert.equal(hub.snapshot().authorized,false);assert.equal(reads,0);
});
test('personal office rows require explicit ownership, closed rows and past events are excluded',()=>{
  const hub=createHub({getUser:()=>({id:'a',role:'agent'}),clock:()=>tick,sources:{office:()=>[row('own',{owner:'a'}),row('foreign',{owner:'b'}),row('missing-owner'),row('done',{owner:'a',done:true}),row('past',{owner:'a',kind:'event',due:'2026-12-03'}),row('today',{owner:'a',kind:'event',due:'2026-12-04'})]}});
  assert.deepEqual(hub.snapshot().items.map(item=>item.sourceId),['today','own']);
});
test('deadlines and calendar filters use Kinshasa and reject impossible dates',()=>{
  assert.equal(dayAt(tick),'2026-12-04');assert.equal(validDate('2026-02-30'),false);assert.equal(validDate('2028-02-29'),true);
  const hub=createHub({getUser:()=>({id:'a',role:'sec'}),clock:()=>tick,sources:{decisions:()=>[row('late',{due:'2026-12-03'}),row('today',{due:'2026-12-04'}),row('end',{due:'2026-12-11'}),row('later',{due:'2026-12-12'}),row('invalid',{due:'2026-02-30'})]}});
  assert.equal(hub.snapshot().today,'2026-12-04');assert.deepEqual(hub.snapshot({period:'today'}).items.map(x=>x.sourceId),['today']);assert.deepEqual(hub.snapshot({period:'week'}).items.map(x=>x.sourceId),['today','end']);assert.deepEqual(hub.snapshot({period:'attention'}).items.map(x=>x.sourceId),['late']);assert.equal(hub.snapshot().items.find(x=>x.sourceId==='invalid').due,'');
});
test('search, source filters and attention sorting preserve the full counters without mutating source rows',()=>{
  const input=[row('first',{title:'Échéance énergie',due:'2026-12-05'}),row('second',{title:'Suivi prioritaire',followUp:true}),row('first',{title:'Duplicata'})],before=JSON.stringify(input);
  const hub=createHub({getUser:()=>({id:'a',role:'sec'}),clock:()=>tick,sources:{decisions:()=>input,resources:()=>[row('machine')]}});
  const result=hub.snapshot({query:'echeance ENERGIE',module:'decisions'});assert.equal(result.items.length,1);assert.equal(result.counts.total,3);assert.equal(result.counts.attention,1);assert.equal(hub.snapshot().items[0].sourceId,'second');assert.equal(JSON.stringify(input),before);
});
test('one unavailable source gives a bounded warning and does not reveal its exception details',()=>{
  const hub=createHub({getUser:()=>({id:'a',role:'sec'}),sources:{finance(){throw Error('secret token PRIVATE');},decisions:()=>[row('ready')]}});const result=hub.snapshot();assert.equal(result.items.length,1);assert.equal(result.warnings.length,1);assert.doesNotMatch(result.warnings[0],/PRIVATE|secret|token/);
});
test('CSV protects formula prefixes, quotes and control characters and never exports unrelated source metadata',()=>{
  const hub=createHub({getUser:()=>({id:'a',role:'sec'}),sources:{decisions:()=>[row('formula',{title:' \t=HYPERLINK("danger")',reference:'\n@SUM(1)',status:'+cmd',password:'PRIVATE',amount:999999,proof:'PRIVATE'})]}});
  const csv=hub.csv();assert.match(csv,/"' \t=HYPERLINK\(""danger""\)"/);assert.match(csv,/"'\n@SUM\(1\)"/);assert.match(csv,/"'\+cmd"/);assert.doesNotMatch(csv,/PRIVATE|999999|password|proof/);assert.equal(csv.charCodeAt(0),0xfeff);
});
test('the UI escape function neutralizes tags, attributes and ampersands',()=>{
  assert.equal(safe('<img src=x onerror="alert(1)">&\''),'&lt;img src=x onerror=&quot;alert(1)&quot;&gt;&amp;&#39;');
});
test('guides reflect role access, with finances withheld from Agents and pointage restricted to the secretariat',()=>{
  const user={id:'a',role:'agent'},hub=createHub({getUser:()=>user});let guides=hub.guides();assert.equal(guides.some(x=>x.id==='finances'||x.id==='presences'),false);assert.ok(guides.some(x=>x.id==='compte'));
  for(const role of ['hier','dir']){user.role=role;guides=hub.guides();assert.ok(guides.some(x=>x.id==='finances'));assert.equal(guides.some(x=>x.id==='presences'),false);}
  user.role='sec';assert.ok(hub.guides('pointage').some(x=>x.id==='presences'));user.active=false;assert.deepEqual(hub.guides(),[]);
});

function services(){
  const people=[{code:'p1',mat:'111',name:'Agent Alpha',bureau:'Bureau A',division:'Division A',active:true},{code:'p2',mat:'222',name:'Agent Beta',bureau:'Bureau B',division:'Division B',active:true}];
  const accounts=[{id:'agent1',role:'agent',name:'Agent Alpha',prof:{mat:'111',bureau:'Bureau A',division:'Division A'}},{id:'agent2',role:'agent',name:'Agent Beta',prof:{mat:'222',bureau:'Bureau B',division:'Division B'}},{id:'hier1',role:'hier',name:'Chef A',prof:{mat:'333',bureau:'Bureau A',division:'Division A'}},{id:'sec1',role:'sec',name:'Secrétariat',prof:{bureau:'Bureau A'}},{id:'dir',role:'dir',name:'Direction',prof:{bureau:'Bureau B'}}];
  const state={user:accounts[3],session:true},values=new Map(),writes=[],reads=[];
  const storage={getItem(key){reads.push(key);return values.get(key)??null;},setItem(key,value){values.set(key,value);writes.push(key);}};
  const stamp=record=>({...record,createdAt:1000,updatedAt:1000});
  values.set(officeDomain.KEY,JSON.stringify({version:1,users:{agent1:{tasks:[stamp({id:'same',title:'Tâche personnelle',due:'2026-12-04',status:'todo',priority:'high'}),stamp({id:'done',title:'Déjà terminée',due:'',status:'done',priority:'low'})],events:[stamp({id:'same',title:'Rendez-vous du jour',date:'2026-12-04',time:'10:00',place:'PRIVATE PLACE',note:'PRIVATE EVENT NOTE'}),stamp({id:'past',title:'Ancien rendez-vous',date:'2026-12-03',time:'',place:'',note:''})],notes:[stamp({id:'note',title:'PRIVATE NOTE TITLE',body:'PRIVATE BODY',pinned:true})]},agent2:{tasks:[stamp({id:'foreign',title:'PRIVATE FOREIGN TASK',due:'',status:'todo',priority:'normal'})],events:[],notes:[]}}}));
  let now=tick;
  const decisionModel=decisionsDomain.createModel({storage,getUser:()=>state.user,getStaff:()=>people,clock:()=>now++});
  const input=(title,responsibleCode='p1')=>({title,instruction:'PRIVATE INSTRUCTION',source:'Source',issued:'2026-12-01',due:'2026-12-07',priority:'urgent',responsibleCode,letterId:''});
  const first=decisionModel.save(input('Décision autorisée')).value;decisionModel.save(input('PRIVATE FOREIGN DECISION','p2'));let cancelled=decisionModel.save(input('Décision annulée')).value;state.user=accounts[4];assert.equal(decisionModel.transition(cancelled.id,'cancel',{note:'Annulée',proof:'Référence'},cancelled.revision).ok,true);
  const resourceModel=resourcesDomain.createModel({storage,directory:people,users:accounts,clock:()=>now++});
  const asset=(inventory,assigneeCode='p1')=>({inventory,label:'Équipement '+inventory,serial:'PRIVATE SERIAL',category:'Informatique',condition:'bon',location:'PRIVATE LOCATION',acquisitionDate:'',assigneeCode});
  let incident=resourceModel.create(accounts[3],asset('MAT-INC')).value;incident=resourceModel.incident(accounts[0],incident.id,{reason:'PRIVATE INCIDENT'},incident.revision).value;
  let resolved=resourceModel.create(accounts[3],asset('MAT-OK')).value;resolved=resourceModel.incident(accounts[0],resolved.id,{reason:'PRIVATE RESOLVED'},resolved.revision).value;assert.equal(resourceModel.verify(accounts[3],resolved.id,{result:'present',reason:'Vérifié'},resolved.revision).ok,true);
  let maintenance=resourceModel.create(accounts[3],asset('MAT-MAIN')).value;maintenance=resourceModel.move(accounts[3],maintenance.id,{action:'maintenance',reason:'Entretien'},maintenance.revision).value;
  let foreign=resourceModel.create(accounts[3],asset('MAT-OTHER','p2')).value;resourceModel.incident(accounts[1],foreign.id,{reason:'PRIVATE FOREIGN INCIDENT'},foreign.revision);
  let retired=resourceModel.create(accounts[3],asset('MAT-OLD')).value;retired=resourceModel.incident(accounts[0],retired.id,{reason:'PRIVATE RETIRED'},retired.revision).value;resourceModel.move(accounts[3],retired.id,{action:'reforme',reason:'Réforme'},retired.revision);
  const exp=(id,owner,status,bureau='Bureau A',extra={})=>({id,owner,status,bureau,currency:'CDF',amount:987654321,date:'2025-01-02',category:'Autre',description:'Dépense '+id,ref:'FR/'+id,vendor:'PRIVATE VENDOR',receipt:'PRIVATE RECEIPT',note:'PRIVATE FINANCE NOTE',updatedAt:1000,log:[],...extra});
  values.set(financeDomain.KEY,JSON.stringify({version:1,budgets:[],expenses:[exp('own-hier','hier1','brouillon'),exp('returned-hier','hier1','brouillon','Bureau A',{log:[{at:1000,by:'Direction',action:'Renvoyée en brouillon',note:'PRIVATE RETURN'}]}),exp('other-draft','sec1','brouillon'),exp('submitted','hier1','a_valider'),exp('approved','hier1','valide'),exp('paid','hier1','paye'),exp('foreign-hier','hier1','brouillon','Bureau B')]}));
  const events={};class FixedDate extends Date{constructor(...args){super(...(args.length?args:[tick]));}static now(){return tick;}}
  const context=vm.createContext({console,Intl,Date:FixedDate,localStorage:storage,U:accounts[0],USERS:accounts,DB:{staffDirectory:people},V:{screen:'none'},sigaIsActiveUser:user=>user?.active!==false,sigaActiveSession:()=>state.session,document:{addEventListener(type,fn){(events[type]||=[]).push(fn);},querySelector(){return null;},querySelectorAll(){return[];},getElementById(){return null;}},addEventListener(){},setTimeout,clearTimeout});context.window=context;
  for(const name of ['office','decisions','resources','finance'])vm.runInContext(fs.readFileSync(path.join(__dirname,'../assets/'+name+'.js'),'utf8'),context,{filename:name+'.js'});
  const clean=value=>JSON.parse(JSON.stringify(value));
  const select=id=>{context.U=accounts.find(user=>user.id===id);};
  return {context,accounts,people,state,values,writes,reads,events,select,clean,first,incident,maintenance};
}

test('office work items are owned, immutable projections with no notes and a Kinshasa day boundary',()=>{
  const f=services(),before=f.writes.length,reads=f.reads.length,rows=f.clean(f.context.CourierOffice.getWorkItems());assert.deepEqual(rows.map(x=>x.id),['task:same','event:same']);assert.ok(rows.every(x=>x.owner==='agent1'));assert.doesNotMatch(JSON.stringify(rows),/PRIVATE|place|note|body/);rows[0].title='Mutation';assert.equal(f.context.CourierOffice.getWorkItems()[0].title,'Tâche personnelle');assert.equal(f.writes.length,before);assert.equal(f.reads.length,reads);
});
test('decision work items use the complete authorized scope without terminal rows or documentary fields',()=>{
  const f=services(),before=f.writes.length,rows=f.clean(f.context.SigaDecisions.getWorkItems());assert.equal(rows.length,1);assert.equal(rows[0].id,f.first.id);assert.equal(rows[0].priority,'high');assert.equal(rows[0].status,'À engager');assert.doesNotMatch(JSON.stringify(rows),/PRIVATE|instruction|proof|responsible|log/);assert.equal(f.writes.length,before);
});
test('resource priorities include only the current scope unresolved incidents and maintenance, with no incident details',()=>{
  const f=services(),before=f.writes.length,rows=f.clean(f.context.SigaResources.getWorkItems());assert.deepEqual(rows.map(x=>x.id),[f.incident.id,f.maintenance.id]);assert.equal(rows[0].followUp,true);assert.equal(rows[0].priority,'high');assert.equal(rows[1].followUp,false);assert.doesNotMatch(JSON.stringify(rows),/PRIVATE|serial|location|assignee|log|MAT-OK|MAT-OLD|MAT-OTHER/);assert.equal(f.writes.length,before);
});
test('financial priorities expose the exact action queue per role without amounts, supplier data or invented deadlines',()=>{
  const f=services(),before=f.writes.length;assert.deepEqual(f.clean(f.context.CourierFinance.getWorkItems()),[]);
  f.select('hier1');let rows=f.clean(f.context.CourierFinance.getWorkItems());assert.deepEqual(rows.map(x=>x.id),['own-hier','returned-hier']);assert.equal(rows[1].status,'Brouillon à reprendre');assert.equal(rows[1].followUp,true);assert.equal(rows[1].priority,'high');
  f.select('dir');rows=f.clean(f.context.CourierFinance.getWorkItems());assert.deepEqual(rows.map(x=>x.id),['submitted']);f.select('sec1');rows=f.clean(f.context.CourierFinance.getWorkItems());assert.deepEqual(rows.map(x=>x.id),['other-draft','approved']);assert.ok(rows.every(x=>x.due===''));assert.doesNotMatch(JSON.stringify(rows),/987654321|PRIVATE|amount|currency|vendor|receipt|note|log/);assert.equal(f.writes.length,before);
});
test('getter queues ignore temporary searches and financial month filters',()=>{
  const f=services();f.select('hier1');const before=f.clean(f.context.CourierFinance.getWorkItems());
  for(const handler of f.events.change||[])handler({target:{dataset:{financeFilter:'month'},value:'2099-01',hasAttribute:()=>false}});
  assert.deepEqual(f.clean(f.context.CourierFinance.getWorkItems()),before);
  f.select('agent1');const office=f.clean(f.context.CourierOffice.getWorkItems()),decisions=f.clean(f.context.SigaDecisions.getWorkItems());
  for(const handler of f.events.input||[])handler({target:{dataset:{decisionsFilter:'search'},value:'NO MATCH',closest:()=>null,hasAttribute:key=>key==='data-office-search'}});
  assert.deepEqual(f.clean(f.context.CourierOffice.getWorkItems()),office);assert.deepEqual(f.clean(f.context.SigaDecisions.getWorkItems()),decisions);
});
test('every source getter rejects revoked sessions and inactive profiles before reading a registry',()=>{
  const f=services();f.select('sec1');const before=f.writes.length,reads=f.reads.length;f.state.session=false;const apis=[f.context.CourierOffice,f.context.SigaDecisions,f.context.SigaResources,f.context.CourierFinance];for(const api of apis)assert.deepEqual(f.clean(api.getWorkItems()),[]);f.state.session=true;f.context.U.active=false;for(const api of apis)assert.deepEqual(f.clean(api.getWorkItems()),[]);assert.equal(f.writes.length,before);assert.equal(f.reads.length,reads);
});
test('the rendered priorities page escapes source values and offers no direct business mutation',()=>{
  const events={},context=vm.createContext({Intl,Date,console,U:{id:'a',role:'agent'},sigaActiveSession:()=>true,sigaAvailableModules:()=>['courrier','office'],CourierOffice:{getWorkItems:()=>[row('x',{owner:'a',title:'<img src=x onerror="PRIVATE()">',reference:'" onclick="PRIVATE()'})]},document:{addEventListener(type,fn){events[type]=fn;},getElementById(){return null;}}});context.window=context;vm.runInContext(fs.readFileSync(path.join(__dirname,'../assets/workspace-hub.js'),'utf8'),context);const html=context.SigaPriorities.render();assert.match(html,/&lt;img src=x onerror=&quot;PRIVATE\(\)&quot;&gt;/);assert.doesNotMatch(html,/<img src=x|onclick="PRIVATE\(\)"/);assert.match(html,/Ouvrir la rubrique/);assert.doesNotMatch(html,/data-office-delete|data-finance-action|data-res-action/);
});
