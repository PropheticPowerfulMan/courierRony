const test = require('node:test');
const assert = require('node:assert/strict');
const { createModel, KEY, normalizeMat } = require('../assets/attendance-model.js');
function fixture(options = {}) {
  const seed = { scopes: [{key:'alpha',label:'Division Alpha'},{key:'beta',label:'Division Bêta'}], rows: [
    {id:'alpha-01',scopeKey:'alpha',scope:'Division Alpha',number:'01',noms:'Alpha',postnoms:'',prenoms:'Alice',mat:'A.073',grade:'ATA',bureau:'Bureau Un',page:1},
    {id:'alpha-02',scopeKey:'alpha',scope:'Division Alpha',number:'02',noms:'Bravo',postnoms:'',prenoms:'Benoît',mat:'0002',grade:'AGA',bureau:'Bureau Deux',page:1},
    {id:'beta-01',scopeKey:'beta',scope:'Division Bêta',number:'01',noms:'Charlie',postnoms:'',prenoms:'Claire',mat:'0003',grade:'CB',bureau:'Bureau Un',page:2}
  ] };
  const disk = new Map(options.entries || []), state = { user: {id:'sec1',role:'sec',name:'Secrétariat'}, time: Date.parse('2026-12-11T15:00:00Z'), fail:false, readFail:false, writes:0, directory:[] };
  const storage = {getItem(key){if(state.readFail)throw Error('read denied');return disk.get(key)??null;},setItem(key,value){if(state.fail)throw Error('quota exceeded');state.writes++;disk.set(key,value);}};
  const settings={storage,seed,getUser:()=>state.user,isActive:user=>user.active!==false,getDirectory:()=>state.directory,clock:()=>state.time,getHolidays:options.getHolidays||(()=>false)};
  const model=createModel(settings);
  return {model,state,disk,storage,seed,settings,again:()=>createModel(settings)};
}
const receive = (f, scope='alpha',week='2026-12-07',simulated=false) => f.model.receive({week,scope,simulated});
test('attendance reads never write or replace the correspondence registry',()=>{
  const f=fixture({entries:[['siga_registry_v1','unchanged correspondence']]});
  assert.equal(f.model.getState().rows.length,3);f.model.getWeek('2026-12-08');f.model.getMonth('2026-12');f.model.getSheet('2026-12-07','alpha');f.model.exportData();
  assert.equal(f.state.writes,0);assert.equal(f.disk.has(KEY),false);assert.equal(f.disk.get('siga_registry_v1'),'unchanged correspondence');
});
test('only an active Secretariat actor can read and mutate attendance',()=>{
  const f=fixture();
  for(const role of ['agent','hier','dir']){
    f.state.user.role=role;assert.deepEqual(f.model.getState().rows,[]);assert.deepEqual(f.model.getState().scopes,[]);assert.equal(f.model.getMonth('2026-12'),null);assert.equal(f.model.getWeek('2026-12-07'),null);assert.equal(f.model.getSheet('2026-12-07','alpha'),null);assert.equal(f.model.exportData(),null);
    assert.equal(f.model.updatePerson('alpha-01',{noms:'Forbidden'}).ok,false);assert.equal(receive(f).ok,false);assert.equal(f.model.renameScope('alpha','Forbidden').ok,false);assert.equal(f.model.setMark({person:'alpha-01',date:'2026-12-07'}).ok,false);
  }
  f.state.user.role='sec';f.state.user.active=false;assert.equal(f.model.getState().authorized,false);assert.equal(f.model.reload().ok,false);assert.equal(f.state.writes,0);
});
test('source numbering, identities and scopes remain immutable through edits and reload',()=>{
  const f=fixture();assert.equal(f.model.updatePerson('alpha-01',{number:'99'}).ok,false);assert.equal(f.model.updatePerson('alpha-01',{scopeKey:'beta'}).ok,false);assert.equal(f.model.updatePerson('alpha-01',{id:'other'}).ok,false);
  assert.equal(f.model.updatePerson('alpha-01',{noms:'  Alpha corrigé  ',bureau:'Bureau Trois'}).ok,true);
  const row=f.again().getState().rows.find(row=>row.id==='alpha-01');assert.equal(row.number,'01');assert.equal(row.scopeKey,'alpha');assert.equal(row.noms,'Alpha corrigé');assert.equal(row.bureau,'Bureau Trois');assert.equal(f.model.renameScope('alpha','Intitulé corrigé').ok,true);assert.equal(f.model.getSheet('2026-12-07','alpha').scope.label,'Intitulé corrigé');assert.equal(f.seed.scopes[0].label,'Division Alpha');
});
test('selected weeks are Monday keys across month and year boundaries',()=>{
  const f=fixture();const week=f.model.getWeek('2027-01-01');assert.equal(week.key,'2026-12-28');assert.equal(week.end,'2027-01-01');assert.equal(week.days.length,5);
  assert.equal(f.model.getWeek('2026-02-30'),null);assert.equal(f.model.getMonth('2026-13'),null);assert.equal(f.model.getMonth('not-a-month'),null);
  const january=f.model.getMonth('2027-01');assert.equal(january.weeks[0].key,'2026-12-28');assert.equal(january.days[0].date,'2027-01-01');
});
test('real receipt starts exactly Friday 16:00 in Kinshasa and demo can be upgraded',()=>{
  const f=fixture();f.state.time=Date.parse('2026-12-11T14:59:59Z');assert.equal(f.model.getWeek('2026-12-07').canReceive,false);assert.equal(receive(f).ok,false);
  assert.equal(receive(f,'alpha','2026-12-07',true).ok,true);assert.equal(f.model.getSheet('2026-12-07','alpha').receipt.demo,true);assert.equal(receive(f).ok,false);
  f.state.time=Date.parse('2026-12-11T15:00:00Z');assert.equal(f.model.getWeek('2026-12-07').deadlineISO,'2026-12-11T15:00:00.000Z');assert.equal(receive(f).ok,true);assert.equal(f.model.getSheet('2026-12-07','alpha').receipt.demo,false);
  const count=f.state.writes;assert.equal(receive(f,'alpha','2026-12-07',true).ok,false);assert.equal(receive(f).ok,false);assert.equal(f.state.writes,count);assert.equal(f.model.getState().audit.length,2);
});
test('unreceived lists are unknown instead of absences; receipt eligibility stays per scope',()=>{
  const f=fixture();let month=f.model.getMonth('2026-12');assert.equal(month.totals.abs,0);assert.equal(month.totals.rate,null);assert.equal(month.rows[0].status,'À pointer');assert.equal(f.model.setMark({person:'alpha-01',date:'2026-12-07',present:true}).ok,false);
  assert.equal(receive(f).ok,true);month=f.model.getMonth('2026-12');assert.equal(month.rows.find(row=>row.id==='alpha-01').eligibleDays,5);assert.equal(month.rows.find(row=>row.id==='beta-01').eligibleDays,0);assert.equal(month.totals.abs,10);
  assert.equal(f.model.setMark({person:'alpha-01',date:'2026-12-07',present:true}).ok,true);month=f.model.getMonth('2026-12');assert.equal(month.totals.pres,1);assert.equal(month.totals.abs,9);assert.equal(month.totals.exposures,10);assert.equal(month.totals.rate,10);assert.equal(month.rows.find(row=>row.id==='alpha-01').marks['2026-12-07'],true);
});
test('weekends and holidays cannot be marked, and shared weeks cover both months',()=>{
  const f=fixture({getHolidays:date=>date==='2026-12-08'?'Jour chômé exceptionnel':''});assert.equal(receive(f).ok,true);
  assert.equal(f.model.getWeek('2026-12-07').holidays[0].date,'2026-12-08');assert.equal(f.model.getMonth('2026-12').days.some(day=>day.date==='2026-12-08'),false);
  assert.equal(f.model.setMark({person:'alpha-01',date:'2026-12-08',present:true}).ok,false);assert.equal(f.model.setMark({person:'alpha-01',date:'2026-12-12',present:true}).ok,false);assert.equal(f.model.setMark({month:'2026-11',person:'alpha-01',date:'2026-12-07',present:true}).ok,false);
  assert.equal(receive(f,'alpha','2026-11-30').ok,true);assert.equal(f.model.setMark({person:'alpha-01',date:'2026-11-30',present:true}).ok,true);assert.equal(f.model.getMonth('2026-11').rows[0].eligibleDays,1);assert.equal(f.model.getMonth('2026-11').rows[0].present,1);assert.equal(f.model.getMonth('2026-12').rows[0].eligibleDays,8);
});
test('informative leave days do not lower absences or change the presence denominator',()=>{
  const f=fixture();receive(f);const before=f.model.getMonth('2026-12').totals;
  assert.equal(f.model.setLeave({month:'2026-12',person:'alpha-01',value:'5'}).ok,true);assert.equal(f.model.getMonth('2026-12').rows[0].leave,5);assert.deepEqual(f.model.getMonth('2026-12').totals,before);
  for(const value of [-1,32,1.5,Infinity,'12,','two',null,true,[],{},' ','1e1'])assert.equal(f.model.setLeave({month:'2026-12',person:'alpha-01',value}).ok,false);
  assert.equal(f.model.setLeave({month:'2026-12',person:'alpha-01',value:''}).ok,true);assert.equal(f.model.getMonth('2026-12').rows[0].leave,'');
});
test('transmission records the selected week and explicit local-only status',()=>{
  const f=fixture();const result=f.model.transmit({week:'2027-01-01',scope:'alpha',recipientName:'Destinataire',recipientRole:'Chef de Division',channel:'Remise manuelle',note:'Instruction locale'});
  assert.equal(result.ok,true);assert.equal(result.record.weekKey,'2026-12-28');assert.equal(result.record.status,'À effectuer hors application');assert.equal(f.model.getSheet('2026-12-28','alpha').transmissions.length,1);assert.equal(f.model.getSheet('2026-12-07','alpha').transmissions.length,0);assert.equal(f.model.transmit({week:'2027-01-01',scope:'alpha',recipientName:'',recipientRole:'Chef',channel:'Local'}).ok,false);
});
test('withdrawn personnel disappear from new choices while received sheets and marks remain historical',()=>{
  const f=fixture();receive(f);f.model.setMark({person:'alpha-01',date:'2026-12-07',present:true});f.state.directory=[{mat:'A 073',active:false}];
  assert.equal(normalizeMat('A.073'),'A073');assert.notEqual(normalizeMat('A.073'),normalizeMat('073'));assert.equal(f.model.getState().rows.some(row=>row.id==='alpha-01'),false);assert.equal(f.model.getState().rows.some(row=>row.id==='alpha-02'),true);
  assert.equal(f.model.getSheet('2026-12-14','alpha').rows.some(row=>row.id==='alpha-01'),false);assert.equal(f.model.getSheet('2026-12-07','alpha').rows.some(row=>row.id==='alpha-01'),true);
  const row=f.model.getMonth('2026-12').rows.find(row=>row.id==='alpha-01');assert.equal(row.present,1);assert.equal(row.active,false);assert.equal(row.canMark,false);assert.equal(f.model.updatePerson('alpha-01',{noms:'Forbidden'}).ok,false);assert.equal(f.model.setMark({person:'alpha-01',date:'2026-12-08',present:true}).ok,false);
});
test('optimistic storage comparison refuses a stale tab and explicit reload enables retry',()=>{
  const f=fixture(), other=f.again();assert.equal(f.model.updatePerson('alpha-01',{noms:'First tab'}).ok,true);
  const raw=f.disk.get(KEY), count=f.state.writes;const refused=other.updatePerson('alpha-02',{noms:'Second tab'});assert.equal(refused.ok,false);assert.equal(refused.conflict,true);assert.equal(f.disk.get(KEY),raw);assert.equal(f.state.writes,count);assert.equal(other.getState().rows[1].noms,'Bravo');
  assert.equal(other.reload().ok,true);assert.equal(other.updatePerson('alpha-02',{noms:'Second tab'}).ok,true);assert.equal(f.again().getState().rows[0].noms,'First tab');assert.equal(f.again().getState().rows[1].noms,'Second tab');
});
test('quota failure preserves the prior record, revision, audit and raw storage for retry',()=>{
  const f=fixture();f.model.updatePerson('alpha-01',{noms:'Saved'});const before=f.model.exportData().data, raw=f.disk.get(KEY);f.state.fail=true;
  assert.equal(f.model.updatePerson('alpha-01',{noms:'Unsaved input'}).ok,false);assert.deepEqual(f.model.exportData().data,before);assert.equal(f.disk.get(KEY),raw);assert.equal(f.model.getState().readonly,false);
  f.state.fail=false;assert.equal(f.model.updatePerson('alpha-01',{noms:'Unsaved input'}).ok,true);assert.equal(f.again().getState().rows[0].noms,'Unsaved input');
});
test('corrupt storage is read-only and its exact raw value remains exportable',()=>{
  for(const corrupt of ['{broken','null','{"schema":"SIGA-ATTENDANCE","version":2}','{"__proto__":{"polluted":true}}']){
    const f=fixture({entries:[[KEY,corrupt]]});assert.equal(f.model.getState().readonly,true);assert.equal(f.model.updatePerson('alpha-01',{noms:'No overwrite'}).ok,false);assert.equal(f.disk.get(KEY),corrupt);assert.equal(f.model.exportData().rawBackup,corrupt);assert.equal(f.state.writes,0);
  }
});
test('rehydration rejects forged numbering, unknown identities, nonboolean marks and invalid receipts',()=>{
  const f=fixture();receive(f);f.model.setMark({person:'alpha-01',date:'2026-12-07',present:true});const original=f.model.exportData().data;
  const changes=[data=>{data.rows[0].number='99';},data=>{data.rows[0].id='unknown';},data=>{data.months['2026-12'].marks['alpha-01']['2026-12-07']='yes';},data=>{data.receipts['2026-12-07::alpha'].weekKey='2026-12-08';},data=>{data.receipts['2026-12-07::alpha'].simulated='false';},data=>{data.revision=Infinity;}];
  for(const change of changes){const candidate=JSON.parse(JSON.stringify(original));change(candidate);const raw=JSON.stringify(candidate);f.disk.set(KEY,raw);const restored=f.again();assert.equal(restored.getState().readonly,true);assert.equal(restored.setLeave({month:'2026-12',person:'alpha-01',value:2}).ok,false);assert.equal(f.disk.get(KEY),raw);}
});
test('storage read failure blocks writes until an explicit successful reload',()=>{
  const f=fixture();f.state.readFail=true;assert.equal(f.model.reload().ok,false);assert.equal(f.model.getState().readonly,true);assert.equal(f.model.renameScope('alpha','Not stored').ok,false);
  f.state.readFail=false;assert.equal(f.model.reload().ok,true);assert.equal(f.model.renameScope('alpha','Stored').ok,true);
});
test('group totals and >15 alerts use person-days and remain informative',()=>{
  const f=fixture();for(const week of f.model.getMonth('2026-12').weeks)assert.equal(receive(f,'alpha',week.key,true).ok,true);
  const month=f.model.getMonth('2026-12','alpha');for(const day of month.days.slice(0,16))assert.equal(f.model.setMark({person:'alpha-01',date:day.date,present:true}).ok,true);
  const result=f.model.getMonth('2026-12','alpha');assert.equal(result.totals.presOver,1);assert.equal(result.totals.absOver,1);assert.equal(result.totals.exposures,result.days.length*2);assert.equal(result.groups.divisions[0].pres,16);assert.equal(result.rows.find(row=>row.id==='alpha-01').status,'Présence > 15 jours');assert.equal(result.rows.find(row=>row.id==='alpha-02').status,'Absence > 15 jours');
});
test('a reactivated person cannot be added retroactively to a sheet received without that person',()=>{
  const f=fixture();f.state.directory=[{mat:'A073',active:false}];assert.equal(receive(f).ok,true);f.state.directory[0].active=true;
  assert.equal(f.model.getState().rows.length,3);assert.equal(f.model.getMonth('2026-12').rows.find(row=>row.id==='alpha-01').eligibleDays,0);assert.equal(f.model.setMark({person:'alpha-01',date:'2026-12-07',present:true}).ok,false);
});
test('receipts and transmissions require an explicit selected week; orphan marks are corrupt',()=>{
  const f=fixture();assert.equal(f.model.receive({scope:'alpha',simulated:true}).ok,false);assert.equal(f.model.transmit({scope:'alpha',recipientName:'Nom',recipientRole:'Chef',channel:'Local'}).ok,false);assert.equal(f.state.writes,0);
  receive(f);f.model.setMark({person:'alpha-01',date:'2026-12-07',present:true});const data=f.model.exportData().data;data.receipts={};f.disk.set(KEY,JSON.stringify(data));assert.equal(f.again().getState().readonly,true);
});
test('unchecked absences stay historical after withdrawal, including the received name snapshot',()=>{
  const f=fixture();receive(f);const before=f.model.getMonth('2026-12').totals;assert.equal(f.model.updatePerson('alpha-01',{noms:'Nom postérieur à la réception'}).ok,true);f.state.directory=[{mat:'A073',active:false}];
  const month=f.model.getMonth('2026-12'), row=month.rows.find(row=>row.id==='alpha-01');assert.ok(row);assert.equal(row.noms,'Alpha');assert.equal(row.present,0);assert.equal(row.absent,5);assert.equal(row.active,false);assert.deepEqual(month.totals,before);assert.equal(f.model.getSheet('2026-12-14','alpha').rows.some(row=>row.id==='alpha-01'),false);
});
test('matricule corrections reject duplicates after punctuation normalization while keeping letters distinct',()=>{
  const f=fixture();assert.equal(f.model.updatePerson('alpha-02',{mat:'A 073'}).ok,false);assert.equal(f.state.writes,0);assert.equal(f.model.updatePerson('alpha-02',{mat:'073'}).ok,true);assert.equal(f.model.getState().rows.find(row=>row.id==='alpha-02').mat,'073');
});
test('reference enrichment matches nonempty alphanumeric matricules in read-only views',()=>{
  const f=fixture();f.state.directory=[{code:'PDF-073',mat:'A 073',function:'Analyste du répertoire',phone:'+243 000 000',sex:'F'}];const reference=[{code:'PDF-073',mat:'A.073',function:'Fonction source',sex:'M'}];
  const originalDirectory=JSON.stringify(f.state.directory), originalReference=JSON.stringify(reference);const model=createModel({...f.settings,getReferenceRoster:()=>reference});
  const person=model.getState().rows[0];assert.equal(person.sex,'M');assert.equal(person.fonction,'Analyste du répertoire');assert.equal(person.phone,'+243 000 000');assert.equal(person.directoryCode,'PDF-073');assert.equal(model.getSheet('2026-12-07','alpha').rows[0].sex,'M');assert.equal(model.getMonth('2026-12').rows[0].phone,'+243 000 000');
  assert.equal(f.state.writes,0);assert.equal(JSON.stringify(f.state.directory),originalDirectory);assert.equal(JSON.stringify(reference),originalReference);assert.equal(f.disk.has(KEY),false);
});
test('unknown or empty matricules do not borrow reference identity or infer a function from grade',()=>{
  const f=fixture();f.state.directory=[{code:'wrong-digits',mat:'073',function:'Mauvaise personne',phone:'wrong'},{code:'empty',mat:'',function:'Identité vide'}];const model=createModel({...f.settings,getReferenceRoster:()=>[{mat:'',sex:'F'},{mat:'073',sex:'M'}]});
  const person=model.getState().rows[0];assert.equal(person.sex,'Non précisé');assert.equal(person.fonction,'Fonction non précisée');assert.equal(person.phone,'Non renseigné');assert.equal(person.directoryCode,'Inconnu');
  const blankSeed=JSON.parse(JSON.stringify(f.seed));blankSeed.rows[0].mat='';const blank=createModel({...f.settings,seed:blankSeed,getReferenceRoster:()=>[{mat:'',sex:'F'}]}).getState().rows[0];assert.equal(blank.sex,'Non précisé');assert.equal(blank.directoryCode,'Inconnu');assert.equal(blank.fonction,'Fonction non précisée');
  const chief=model.getState().rows.find(row=>row.id==='beta-01');assert.equal(chief.gradeLabel,'Chef de Bureau');assert.equal(chief.fonction,'Fonction non précisée');assert.equal(f.state.writes,0);
});
