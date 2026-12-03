const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
function setup(initial){
 const storage=new Map(initial||[]),nodes={},listeners={};
 const node=()=>({value:'',innerHTML:'',textContent:'',hidden:true,checked:false,dataset:{},focus(){},setAttribute(){},querySelector(){return null},querySelectorAll(){return[]},insertAdjacentHTML(){},classList:{add(){},remove(){}}});
 for(const key of ['#toast','#modal','#paper','#vn','#vres','#pin','#perr','#sgck','[data-c]'])nodes[key]=node();
 const context={console,Date,atob,URL,Blob,setTimeout:()=>0,clearTimeout(){},addEventListener(){},scrollTo(){},confirm:()=>true,print(){},localStorage:{getItem:key=>storage.get(key)||null,setItem:(key,value)=>storage.set(key,value)},sessionStorage:{getItem(){return null},setItem(){},removeItem(){}},document:{querySelector:key=>nodes[key]||null,querySelectorAll:()=>[],addEventListener:(name,fn)=>{(listeners[name]||=[]).push(fn)},createElement:tag=>tag==='template'?{innerHTML:'',content:{querySelectorAll:()=>[]}}:node()}};
 vm.createContext(context);vm.runInContext(fs.readFileSync(path.join(__dirname,'../assets/siga-core.js'),'utf8'),context,{filename:'siga-core.js'});
 const run=code=>vm.runInContext(code,context);run('render=()=>{}');
 return{context,storage,nodes,listeners,run};
}
test('new SIGA base retains all document types, nine profiles and the complete supplied roster',()=>{
 const{run,storage}=setup();assert.equal(run('sigaLoadError'),'');assert.equal(run('Object.keys(T).length'),13);assert.equal(run('USERS.length'),9);assert.equal(run('DANTIC_ROSTER.length'),113);assert.equal(run('DB.staffDirectory.length'),113);assert.equal(run('DANTIC_OFFCADRE.length'),4);assert.equal(run('sigaValidateBackup(DB).list.length'),12);assert.ok(storage.has('siga_registry_v1'));assert.equal(storage.has('cs_proto_v11'),false);
});
test('legacy Palatin storage is preserved and never merged into SIGA',()=>{
 const{storage,run}=setup([['courier_rony_v1','old records'],['cs_proto_v11','old prototype']]);assert.equal(storage.get('courier_rony_v1'),'old records');assert.equal(storage.get('cs_proto_v11'),'old prototype');assert.equal(run('DB.list.length'),12);
});
test('date and duration helpers reject invalid and unbounded input',()=>{
 const{run}=setup();for(const value of ['2026-02-30','2026-13-01','not-a-date','1800-01-01'])assert.equal(run(`validDate(${JSON.stringify(value)})`),false);
 assert.equal(run("work('2026-11-27','2026-11-30')"),2);assert.equal(run("work('2026-12-10','2026-12-01')"),null);assert.equal(run("addWork('2026-11-27',2)"),'2026-11-30');assert.equal(run("addWork('2026-12-01',Infinity)"),'');assert.equal(run("addWork('bad',30)"),'');assert.equal(run("nd({type:'de maladie',jours:'2.5'})"),0);assert.equal(run("dispoEnd({debut:'2026-01-31',mois:'1'})"),'2026-02-27');assert.equal(run("dispoEnd({debut:'2026-01-01',mois:Infinity})"),'');
});
test('references are exact, freeze their year and prefix, and show simulated verification',()=>{
 const{run,nodes}=setup();const ref=run('refOf(byId(5))');assert.equal(run(`findReference(${JSON.stringify(ref)}).id`),5);assert.equal(run("findReference('OTHER/0005/2026')"),null);assert.equal(run("findReference('anything0005')"),null);run("DB.settings.refPrefix='NEW';byId(5).v.date='2020-01-01'");assert.equal(run('refOf(byId(5))'),ref);nodes['#vn'].value=ref;run('verify()');assert.match(nodes['#vres'].innerHTML,/Suivi local simulé/);assert.doesNotMatch(nodes['#vres'].innerHTML,/<b>Document authentique/);assert.doesNotMatch(run("qr('reference')"),/<svg/);
});
test('autosave rolls back failed writes, preserves editable text, and caps versions',()=>{
 const{run,context,storage}=setup();run("U=USERS[0];E={id:null,owner:U.id,chef:U.chef,tpl:'attest',status:'brouillon',v:mkV({usage:'Keep this draft'}),log:[]};S=E.v;V.screen='edit'");const count=run('DB.list.length'),next=run('DB.n');context.localStorage.setItem=()=>{throw Error('quota')};assert.equal(run('sigaAutoSaveDraft()'),false);assert.equal(run('DB.list.length'),count);assert.equal(run('DB.n'),next);assert.equal(run('E.id'),null);assert.equal(run('E.v.usage'),'Keep this draft');context.localStorage.setItem=(key,value)=>storage.set(key,value);assert.equal(run('sigaAutoSaveDraft()'),true);assert.equal(run('DB.list.length'),count+1);run("for(let i=0;i<40;i++){E.v.usage='Revision '+i;sigaAutoSaveDraft()}");assert.equal(run('E.versions.length'),30);run("U=USERS[1]");assert.equal(run('sigaAutoSaveDraft()'),false);
});
test('manual draft persistence keeps edits open on failure and transmits secretary requests directly',()=>{
 const{run,context}=setup();run("U=USERS.find(u=>u.role==='sec');V.screen='edit';E={id:null,owner:U.id,chef:'dir',tpl:'attest',status:'brouillon',v:mkV(U.prof),log:[]};S=E.v");context.localStorage.setItem=()=>{throw Error('quota')};assert.equal(run('commit(true)'),false);assert.equal(run('V.screen'),'edit');assert.equal(run('E.id'),null);context.localStorage.setItem=()=>{};assert.equal(run('commit(true)'),true);assert.equal(run('E.status'),'verifie');assert.equal(run('V.screen'),'list');
});
test('role and state guards reject unauthorized or stale transitions',()=>{
 const{run}=setup();run("U=USERS[0];V.id=1");assert.equal(run("act('secok')"),false);assert.equal(run('byId(1).status'),'soumis');assert.equal(run("canAct('dirsign',byId(2))"),false);run("U=USERS.find(u=>u.role==='dir')");assert.equal(run("canAct('dirsign',byId(2))"),true);run("V.id=1;V.kind='dir'");assert.equal(run("act('dosign')"),false);run("U=USERS.find(u=>u.role==='hier'&&u.me==='cb1');V.me='cb1'");assert.equal(run("canAct('hierok',byId(6))"),false);
});
test('administration tabs and staff editing routes are independent',()=>{
 const{run}=setup();run("U=USERS.find(u=>u.role==='dir');sigaHandleMx({dataset:{mx:'admin-tab',v:'backup'}})");assert.equal(run('SIGA_ADMIN_TAB'),'backup');run("U=USERS.find(u=>u.role==='sec');sigaHandleMx({dataset:{mx:'staff-edit-contact',id:'1408'}})");assert.equal(run('SIGA_STAFF_EDIT_ID'),'1408');run("U=USERS[0];sigaHandleMx({dataset:{mx:'admin-tab',v:'settings'}})");assert.equal(run('SIGA_ADMIN_TAB'),'backup');
});
test('document archive IDs are normalized once and duplicate classifications are prevented',()=>{
 const{run}=setup();run("U=USERS.find(u=>u.role==='sec')");assert.equal(run("sigaArchiveOne('doc','doc-1')"),true);assert.equal(run("DB.archive.at(-1).sourceId"),'doc-1');assert.equal(run("sigaArchiveOne('doc',1)"),false);assert.equal(run('DB.archive.length'),1);run('U=USERS[0]');assert.equal(run("sigaArchiveOne('letter',8)"),false);
});
test('backup validation rejects corrupt counters, owners, durations, documents and poison keys',()=>{
 const{run}=setup();for(const mutation of ["bad.n=1","bad.list[0].owner='unknown'","bad.list[0].status='constructor'","bad.list[0].v.debut='2026-02-30'","bad.list[0].v.jours='Infinity'","bad.list[0].v.jours=999999999","bad.docs[0].data='data:text/html;base64,PHNjcmlwdD4='","bad.personnel=[{id:'oops'}]","bad.settings.refPrefix='<img>'","bad.list[0].annexes=[999]","bad.list.push(bad.list[0])"]){run('var bad=JSON.parse(JSON.stringify(DB));'+mutation);assert.throws(()=>run('sigaValidateBackup(bad)'),undefined,mutation)}run('bad=JSON.parse(JSON.stringify(DB));Object.defineProperty(bad,"__proto__",{value:{poison:true},enumerable:true})');assert.throws(()=>run('sigaValidateBackup(bad)'),/Clé/);
});
test('document payloads require supported formats and matching signatures',()=>{
 const{run}=setup();assert.equal(run('sigaValidDocumentData(DB.docs[0].data,DB.docs[0])'),true);assert.equal(run("sigaValidDocumentData('data:application/pdf;base64,JVBERi0xLjQK')"),true);assert.equal(run("sigaValidDocumentData('data:image/png;base64,PHNjcmlwdD4=')"),false);assert.equal(run("sigaValidDocumentData('https://example.com/document.pdf')"),false);assert.equal(run("sigaValidDocumentData('data:image/svg+xml;utf8,<svg onload=alert(1)>')"),false);
});


test('workflow selection reloads and retains the saved proposal for each document type',()=>{
 const{run,nodes,listeners,storage}=setup();
 nodes['#siga-wftype']={value:'rapport'};nodes['#siga-wfsteps']={value:'Agent; Chef; Directeur — rapport'};
 run("U=USERS.find(u=>u.role==='sec');DB.workflows.conge='Agent; Secrétariat — congé';sigaHandleMx({dataset:{mx:'workflow-save'}})");
 const select=nodes['#siga-wftype'];select.id='siga-wftype';select.dataset={};
 for(const listener of listeners.change)listener({target:select});
 assert.equal(nodes['#siga-wfsteps'].value,'Agent; Chef; Directeur — rapport');
 assert.match(run('sigaWorkflow()'),/<option value="rapport" selected>/);assert.match(run('sigaWorkflow()'),/Chef; Directeur — rapport<\/textarea>/);
 select.value='conge';for(const listener of listeners.change)listener({target:select});
 assert.equal(nodes['#siga-wfsteps'].value,'Agent; Secrétariat — congé');
 assert.equal(setup(storage).run('DB.workflows.rapport'),'Agent; Chef; Directeur — rapport');
});

test('personnel organigram print prepares the active roster for printing and respects permission',()=>{
 const{run,context}=setup();let opened=0,markup='',closed=false;
 context.window={open(){opened++;return{document:{write(value){markup=value},close(){closed=true}}}}};
 run("U=USERS.find(u=>u.role==='sec');DB.staffDirectory.find(p=>p.code==='1403').active=false;sigaHandleMx({dataset:{mx:'org-print'}})");
 assert.equal(opened,1);assert.equal(closed,true);assert.match(markup,/Organigramme DANTIC/);assert.match(markup,/window.print/);assert.match(markup,/KABEYA LOBO Roni/);assert.doesNotMatch(markup,/KASONGO KAMONA Annie/);assert.doesNotMatch(markup,/SIGA_organigramme_demo.csv/);
 run("U=USERS[0];sigaHandleMx({dataset:{mx:'org-print'}})");assert.equal(opened,1);
 context.window.open=()=>null;run("U=USERS.find(u=>u.role==='dir');sigaHandleMx({dataset:{mx:'org-print'}})");
 assert.match(context.document.querySelector('#toast').textContent,/fenêtre d’impression/);
});

test('organigram and selected annual calendar use the shared institutional print kit',()=>{
 const{run,context,nodes}=setup(),calls=[];context.SigaPrint={open(options){calls.push(options);return{document:{}}}};nodes['#siga-year']={value:'2032'};
 run("U=USERS.find(u=>u.role==='sec');sigaPrintOrganigramme();DB.chomes.push({date:'2032-05-03',reason:'Jour test <script>'});sigaAnnualPrint()");
 assert.equal(calls.length,2);assert.equal(calls[0].orientation,'portrait');assert.equal((calls[0].body.match(/<li>/g)||[]).length,113);assert.match(calls[0].subtitle,/113 personnes actives/);assert.match(calls[0].footer,/Démonstration/);
 const calendar=calls[1];assert.equal(calendar.orientation,'landscape');assert.match(calendar.title,/2032/);assert.match(calendar.reference,/2032/);const months=calendar.body.match(/<section class="calendar-month">[\s\S]*?<\/section>/g);assert.equal(months.length,12);assert.equal((calendar.body.match(/<td /g)||[]).length,504);assert.match(months[1],/>29</);assert.doesNotMatch(months[1],/>30</);assert.match(calendar.body,/Jour test &lt;script&gt;/);assert.match(calendar.footer,/Démonstration/);
 run('U=USERS[0];sigaPrintOrganigramme();sigaAnnualPrint()');assert.equal(calls.length,2);
 nodes['#siga-year'].value='2032.5';run("U=USERS.find(u=>u.role==='dir');sigaAnnualPrint()");assert.equal(calls.length,2);assert.match(nodes['#toast'].textContent,/année entière/);
 context.SigaPrint.open=()=>null;nodes['#siga-year'].value='2032';assert.equal(run('sigaPrintOrganigramme()'),false);assert.match(nodes['#toast'].textContent,/fenêtre d’impression/);assert.equal(run('sigaAnnualPrint()'),false);assert.match(nodes['#toast'].textContent,/fenêtre d’impression/);
});

test('annual calendar fallback remains printable with all twelve months',()=>{
 const{run,context,nodes}=setup();let markup='',opened=0;context.window={open(){opened++;return{document:{write(value){markup=value},close(){}}}}};nodes['#siga-year']={value:'2032'};
 assert.equal(run("U=USERS.find(u=>u.role==='sec');sigaAnnualPrint()"),true);assert.equal(opened,1);assert.match(markup,/A4 landscape/);assert.match(markup,/window.print/);assert.equal((markup.match(/<section class="calendar-month">/g)||[]).length,12);
});

test('requested report resumes its draft or returned response without creating duplicates',()=>{
 const{run}=setup();run("U=USERS[0];buildForm=()=>{};fillPaper=()=>{};DB.reportRequests.push({id:1,recipientIds:[U.id],title:'Rapport test',status:'open'});startReportAnswer(1);E.v.constats='Travail déjà rédigé';sigaAutoSaveDraft();var firstId=E.id;var count=DB.list.length;V.screen='list';startReportAnswer(1)");
 assert.equal(run('E.id===firstId'),true);assert.equal(run('V.screen'),'edit');assert.equal(run('V.id===firstId'),true);assert.equal(run('E.v.constats'),'Travail déjà rédigé');assert.equal(run('DB.list.length===count'),true);
 run("byId(firstId).status='retourne';V.screen='list';startReportAnswer(1)");assert.equal(run('V.screen'),'edit');assert.equal(run('E.status'),'retourne');
 run("byId(firstId).status='soumis';V.screen='list';startReportAnswer(1)");assert.equal(run('V.screen'),'view');assert.equal(run('V.id===firstId'),true);
});

test('reporting links to the available office organizer',()=>{
 const{run}=setup();run("U=USERS.find(u=>u.role==='sec')");const html=run('sigaReporting()');assert.match(html,/data-siga="office"/);assert.doesNotMatch(html,/data-siga="absences"/);
});

function manualFields(f, values={}){
 const defaults={name:'Agent local test',mat:'LOCAL 9 876',grade:'ATA1',func:'Agent administratif',div:'DIVISION DE TEST',bureau:'Bureau de test',category:'B',class:'2',echelon:'1',situation:'En fonction',date:'2026-12-01',email:'agent@example.test',tel:'+243 000'};
 for(const [key,value] of Object.entries({...defaults,...values}))f.nodes['#siga-new-'+key]={value};
}

test('manual personnel creation validates matricules against both registers and preserves the open form on failure',()=>{
 const f=setup();f.run("U=USERS.find(u=>u.role==='sec');sigaHandleMx({dataset:{mx:'person-add'}});var before=JSON.stringify(DB)");
 manualFields(f,{mat:''});assert.equal(f.run('sigaAddPerson()'),false);assert.equal(f.run('JSON.stringify(DB)===before'),true);assert.equal(f.run('SIGA_STAFF_EDIT_ID'),'__new__');
 manualFields(f,{mat:'507426'});assert.equal(f.run('sigaAddPerson()'),false);assert.match(f.nodes['#toast'].textContent,/matricule existe/);assert.equal(f.run('JSON.stringify(DB)===before'),true);
 manualFields(f);f.context.localStorage.setItem=()=>{throw Error('quota')};assert.equal(f.run('sigaAddPerson()'),false);assert.equal(f.run('JSON.stringify(DB)===before'),true);assert.equal(f.run('SIGA_STAFF_EDIT_ID'),'__new__');assert.equal(f.nodes['#siga-new-name'].value,'Agent local test');
});

test('a manually created agent supports correction, grade, transfer and withdrawal after reloading',()=>{
 const f=setup();f.run("U=USERS.find(u=>u.role==='sec');sigaHandleMx({dataset:{mx:'person-add'}})");manualFields(f);assert.equal(f.run('sigaAddPerson()'),true);assert.equal(f.run('SIGA_STAFF_EDIT_ID'),null);
 const again=setup(f.storage);again.run("U=USERS.find(u=>u.role==='sec');var local=DB.personnel.find(p=>p.mat==='LOCAL 9 876');var staff=DB.staffDirectory.find(p=>p.personnelId===local.id);var staffCode=staff.code");
 assert.equal(again.run('sigaCanManageAgent(staff)'),true);assert.match(again.run('sigaStaffRows(staffCode)'),/staff-delete-open|staff-edit-contact/);
 again.nodes['#siga-staff-name']={value:'Agent local corrigé'};again.nodes['#siga-staff-phone']={value:'+243 12345'};again.run('sigaSaveStaffContact(staffCode)');
 assert.equal(again.run('local.name'),'Agent local corrigé');assert.equal(again.run('staff.name'),'Agent local corrigé');assert.equal(again.run('local.tel'),'+243 12345');
 again.run("U=USERS.find(u=>u.role==='dir')");again.nodes['#siga-staff-grade']={value:'ATA2'};again.run('sigaSaveStaffGrade(staffCode)');assert.equal(again.run('local.grade'),'ATA2');assert.equal(again.run('staff.grade'),'ATA2');
 again.run("sigaHandleMx({dataset:{mx:'staff-transfer-open',id:staffCode}})");again.nodes['#siga-staff-destination']={value:again.run('encodeURIComponent(JSON.stringify([sigaBureauTargets()[0].bureau,sigaBureauTargets()[0].division]))')};assert.equal(again.run('sigaSaveStaffTransfer(staffCode)'),true);assert.equal(again.run('local.division===staff.division'),true);
 again.run("sigaHandleMx({dataset:{mx:'staff-delete-open',id:staffCode}})");again.nodes['#siga-delete-reason']={value:'Décision de test'};assert.equal(again.run('sigaConfirmStaffDelete(staffCode)'),true);assert.equal(again.run('local.active'),false);assert.equal(again.run('staff.active'),false);assert.equal(again.run('sigaStaffRows(staffCode).includes(staffCode)'),false);assert.equal(again.run('sigaValidateBackup(DB).staffDirectory.find(p=>p.code===staffCode).deleteReason'),'Décision de test');
 const persisted=setup(again.storage);assert.equal(persisted.run("DB.staffDirectory.find(p=>p.mat==='LOCAL 9 876').active"),false);assert.equal(persisted.run("DB.personnel.find(p=>p.mat==='LOCAL 9 876').active"),false);
});

test('old manual personnel records receive one stable editable link without matricule matching against empty identities',()=>{
 const f=setup();f.run("DB.personnel.push({id:'AGT-9999',name:'Ancienne fiche',mat:'',grade:'ATA1',fonction:'Agent',division:'Test',bureau:'Test',source:'Saisie de démonstration',history:[]});save()");
 const again=setup(f.storage);assert.equal(again.run("DB.staffDirectory.filter(p=>p.personnelId==='AGT-9999').length"),1);again.run('sigaInitStaffDirectory();sigaInitStaffDirectory()');assert.equal(again.run("DB.staffDirectory.filter(p=>p.personnelId==='AGT-9999').length"),1);
 again.run("U=USERS.find(u=>u.role==='sec');var originalUserNames=JSON.stringify(USERS.map(u=>u.name))");again.nodes['#siga-staff-name']={value:'Ancienne fiche corrigée'};again.nodes['#siga-staff-phone']={value:'01'};again.run("sigaSaveStaffContact('local:AGT-9999')");assert.equal(again.run("DB.personnel.find(p=>p.id==='AGT-9999').name"),'Ancienne fiche corrigée');assert.equal(again.run('JSON.stringify(USERS.map(u=>u.name))===originalUserNames'),true);
 again.run("var invalid=JSON.parse(JSON.stringify(DB));invalid.staffDirectory.find(p=>p.personnelId==='AGT-9999').personnelId='AGT-0001'");assert.throws(()=>again.run('sigaValidateBackup(invalid)'),/Lien de fiche personnel/);
});

test('personnel routes expose one dedicated panel, reset competing actions and retain role guards',()=>{
 const f=setup();f.run("U=USERS.find(u=>u.role==='dir');sigaHandleMx({dataset:{mx:'staff-delete-open',id:'1408'}})");assert.match(f.run('sigaStaffDeleteHTML()'),/data-staff-panel="delete"/);
 f.run("sigaHandleMx({dataset:{mx:'staff-edit-grade',id:'1408'}})");assert.equal(f.run('SIGA_STAFF_DELETE_ID'),null);assert.match(f.run('sigaStaffEditorHTML()'),/data-staff-panel="grade"/);
 f.run("sigaHandleMx({dataset:{mx:'person-add'}})");assert.equal(f.run('SIGA_STAFF_EDIT_ID'),'__new__');assert.match(f.run('sigaStaffEditorHTML()'),/data-staff-panel="create"/);f.run("sigaHandleMx({dataset:{mx:'staff-edit-cancel'}})");assert.equal(f.run('sigaStaffEditorHTML()'),'');
 f.run("U=USERS.find(u=>u.role==='sec');sigaHandleMx({dataset:{mx:'staff-edit-contact',id:'1408'}})");assert.match(f.run('sigaStaffEditorHTML()'),/data-staff-panel="contact"/);f.run("sigaHandleMx({dataset:{mx:'staff-delete-open',id:'1408'}})");assert.equal(f.run('SIGA_STAFF_DELETE_ID'),null);
 f.run("sigaCloseStaffActions();U=USERS[0];sigaHandleMx({dataset:{mx:'person-add'}})");assert.equal(f.run('SIGA_STAFF_EDIT_ID'),null);
});
