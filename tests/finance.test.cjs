const test = require('node:test');
const assert = require('node:assert/strict');
const finance = require('../assets/finance.js');
const bureaus = ['Bureau A', 'Bureau B'];
const requester = { id:'requester', role:'hier', name:'Responsable A', prof:{bureau:'Bureau A'} };
const colleague = { id:'other', role:'hier', name:'Responsable B', prof:{bureau:'Bureau B'} };
const agent = { id:'agent-history', role:'agent', name:'Agent historique', prof:{bureau:'Bureau A'} };
const secretary = { id:'sec', role:'sec', name:'Secrétariat' };
const director = { id:'dir', role:'dir', name:'Direction' };
const users = [requester.id,colleague.id,agent.id,secretary.id,director.id];
const state = () => ({version:1,budgets:[{id:'usd-a',bureau:'Bureau A',month:'2026-11',currency:'USD',amount:100000,updatedAt:1},{id:'cdf-a',bureau:'Bureau A',month:'2026-11',currency:'CDF',amount:500000000,updatedAt:1}],expenses:[]});
const input = (changes={}) => ({bureau:'Bureau A',date:'2026-11-30',currency:'USD',amount:'200,25',category:'Fournitures',description:'Papier de démonstration',vendor:'Fournisseur fictif',receipt:'PIÈCE-DÉMO',note:'Données fictives',...changes});
const clone = value => JSON.parse(JSON.stringify(value));

test('agents cannot read financial summaries or mutate any ledger operation',()=>{
 const data=state(),historic=finance.saveExpense(data,requester,input(),bureaus);historic.owner=agent.id;
 const before=JSON.stringify(data);
 for(const user of [null,agent,{...agent,role:'unknown'}]){
  assert.equal(finance.canAccess(user),false);assert.equal(finance.canSee(user,historic),false);assert.equal(finance.canEdit(user,historic),false);assert.equal(finance.canBudget(user),false);
  assert.equal(finance.getSummary(data,user,{month:'2026-11'}),null);
  assert.throws(()=>finance.saveExpense(data,user,input(),bureaus));
  assert.throws(()=>finance.saveExpense(data,user,input(),bureaus,historic.id));
  assert.throws(()=>finance.deleteExpense(data,user,historic.id));
  assert.throws(()=>finance.saveBudget(data,user,{bureau:'Bureau A',month:'2026-12',currency:'USD',amount:'500'},bureaus));
  assert.throws(()=>finance.deleteBudget(data,user,'usd-a'));
  for(const [status,action] of [['brouillon','submit'],['a_valider','approve'],['a_valider','return'],['valide','pay']]){
   const candidate=clone(data);candidate.expenses[0].status=status;const snapshot=JSON.stringify(candidate);
   assert.throws(()=>finance.transition(candidate,user,historic.id,action,'Remarque'));assert.equal(JSON.stringify(candidate),snapshot);
  }
 }
 assert.equal(JSON.stringify(data),before);
 let writes=0;const store=finance.createStore({getItem:()=>null,setItem(){writes++;}},data,bureaus,users);
 assert.equal(store.transact(candidate=>finance.saveExpense(candidate,agent,input(),bureaus)).ok,false);
 assert.equal(writes,0);assert.equal(JSON.stringify(store.read()),before);
});

test('authorized roles preserve historic agent records and hierarchy remains within its bureau',()=>{
 const data=state(),historic=finance.saveExpense(data,requester,input(),bureaus);historic.owner=agent.id;
 data.budgets.push({id:'usd-b',bureau:'Bureau B',month:'2026-11',currency:'USD',amount:70000,updatedAt:1});
 const other=finance.saveExpense(data,secretary,input({bureau:'Bureau B',amount:'10'}),bureaus);
 assert.equal(finance.normalize(data,bureaus,users).expenses.find(item=>item.id===historic.id).owner,agent.id);
 for(const user of [requester,secretary,director])assert.equal(finance.canAccess(user),true);
 assert.equal(finance.canSee(requester,other),false);assert.equal(finance.canEdit(requester,historic),false);
 assert.equal(finance.getSummary(data,requester,{month:'2026-11',bureau:'Bureau B'}).USD.allocated,100000);
 assert.equal(finance.getSummary(data,colleague,{month:'2026-11',bureau:'Bureau A'}).USD.allocated,70000);
 assert.equal(finance.getSummary(data,secretary,{month:'2026-11'}).USD.allocated,170000);
 assert.equal(finance.getSummary(data,director,{month:'2026-11'}).USD.allocated,170000);
 for(const user of [secretary,director]){
  const candidate=clone(data),record=candidate.expenses.find(item=>item.id===historic.id);
  assert.equal(finance.canEdit(user,record),true);
  finance.saveExpense(candidate,user,input({description:'Historique repris'}),bureaus,record.id);
  assert.equal(record.owner,agent.id);finance.transition(candidate,user,record.id,'submit');assert.equal(record.status,'a_valider');
 }
 assert.equal(finance.getSummary(data,requester,{month:'invalid'}),null);
});

test('financial inputs use exact integer cents and reject invalid amounts and dates',()=>{
 assert.equal(finance.parseMoney('125,99'),12599);assert.equal(finance.parseMoney('0.01'),1);assert.equal(finance.parseMoney('00012.5'),1250);
 for(const value of ['','0','-5','Infinity','NaN','1e9','0x10','1.001','1 000','10000000000','12,3.5'])assert.throws(()=>finance.parseMoney(value),undefined,value);
 assert.equal(finance.dateValid('2024-02-29'),true);
 for(const value of ['2026-02-29','2026-99-99','2026-11-31','no date','2100-02-29'])assert.equal(finance.dateValid(value),false,value);
 assert.equal(finance.monthValid('2026-00'),false);assert.equal(finance.monthValid('2026-11'),true);
});

test('CDF and USD allocations, commitments and payments stay separate',()=>{
 const data=state();
 const usd=finance.saveExpense(data,requester,input(),bureaus);usd.status='valide';
 const cdf=finance.saveExpense(data,requester,input({currency:'CDF',amount:'95000'}),bureaus);cdf.status='paye';
 finance.saveExpense(data,requester,input({amount:'100'}),bureaus);
 const dollars=finance.amounts(data,{month:'2026-11',bureau:'Bureau A',currency:'USD'});
 assert.deepEqual(dollars,{allocated:100000,paid:0,committed:20025,available:79975});
 const francs=finance.amounts(data,{month:'2026-11',bureau:'Bureau A',currency:'CDF'});
 assert.deepEqual(francs,{allocated:500000000,paid:9500000,committed:0,available:490500000});
 assert.deepEqual(finance.amounts(data,{month:'2026-12',bureau:'Bureau A',currency:'USD'}),{allocated:0,paid:0,committed:0,available:0});
});

test('expenses follow role order and payment keeps the approved reservation consistent',()=>{
 const data=state(),expense=finance.saveExpense(data,requester,input({bureau:'Bureau B'}),bureaus);
 assert.equal(expense.bureau,'Bureau A','requester cannot assign another bureau');
 assert.equal(finance.canSee(colleague,expense),false);assert.equal(finance.canSee(secretary,expense),true);
 assert.throws(()=>finance.transition(data,colleague,expense.id,'submit'));
 assert.throws(()=>finance.transition(data,secretary,expense.id,'pay'));
 finance.transition(data,requester,expense.id,'submit');assert.equal(expense.status,'a_valider');
 assert.throws(()=>finance.transition(data,secretary,expense.id,'approve'));
 finance.transition(data,director,expense.id,'approve');assert.equal(expense.status,'valide');
 assert.throws(()=>finance.saveExpense(data,secretary,input(),bureaus,expense.id),'approved expense is immutable');
 const before=finance.amounts(data,{month:'2026-11',bureau:'Bureau A',currency:'USD'}).available;
 finance.transition(data,secretary,expense.id,'pay');assert.equal(expense.status,'paye');
 assert.equal(finance.amounts(data,{month:'2026-11',bureau:'Bureau A',currency:'USD'}).available,before);
 assert.equal(expense.log.length,4);assert.match(expense.log[3].action,/simulation/);
 assert.throws(()=>finance.deleteExpense(data,secretary,expense.id));
});

test('approval checks its exact bureau, month and currency budget and returns need a reason',()=>{
 const data=state(),expense=finance.saveExpense(data,requester,input({amount:'1000.01'}),bureaus);
 finance.transition(data,requester,expense.id,'submit');
 assert.throws(()=>finance.transition(data,director,expense.id,'approve'),/insuffisant/);assert.equal(expense.status,'a_valider');
 assert.throws(()=>finance.transition(data,director,expense.id,'return',''));
 finance.transition(data,director,expense.id,'return','Réviser le besoin.');assert.equal(expense.status,'brouillon');assert.equal(expense.log.at(-1).note,'Réviser le besoin.');
 const noBudget=finance.saveExpense(data,requester,input({date:'2026-12-01'}),bureaus);finance.transition(data,requester,noBudget.id,'submit');assert.throws(()=>finance.transition(data,director,noBudget.id,'approve'),/insuffisant/);
});

test('budgets enforce unique monthly envelopes and protect paid or committed allocations',()=>{
 const data=state();assert.throws(()=>finance.saveBudget(data,requester,{bureau:'Bureau A',month:'2026-11',currency:'USD',amount:'500'},bureaus));
 assert.throws(()=>finance.saveBudget(data,secretary,{bureau:'Bureau A',month:'2026-11',currency:'USD',amount:'500'},bureaus),/existe/);
 const expense=finance.saveExpense(data,requester,input(),bureaus);finance.transition(data,requester,expense.id,'submit');finance.transition(data,director,expense.id,'approve');
 assert.throws(()=>finance.deleteBudget(data,secretary,'usd-a'),/conservé/);
 assert.throws(()=>finance.saveBudget(data,director,{bureau:'Bureau A',month:'2026-11',currency:'USD',amount:'100'},bureaus,'usd-a'),/inférieur/);
 assert.throws(()=>finance.saveBudget(data,director,{bureau:'Bureau B',month:'2026-11',currency:'USD',amount:'500'},bureaus,'usd-a'),/changer/);
 const budget=finance.saveBudget(data,secretary,{bureau:'Bureau A',month:'2026-11',currency:'USD',amount:'2000'},bureaus,'usd-a');assert.equal(budget.amount,200000);
 finance.deleteBudget(data,secretary,'cdf-a');assert.equal(data.budgets.length,1);
});

test('malformed persisted data is rejected before use',()=>{
 const valid=state();finance.saveExpense(valid,requester,input(),bureaus);assert.ok(finance.normalize(valid,bureaus,users));
 for(const mutate of [data=>data.expenses[0].amount=Infinity,data=>data.expenses[0].amount=1.5,data=>data.expenses[0].currency='EUR',data=>data.expenses[0].date='2026-22-99',data=>data.expenses[0].owner='missing-user',data=>data.expenses[0].status='paid-by-bank',data=>data.budgets.push(clone(data.budgets[0]))]){const invalid=clone(valid);mutate(invalid);assert.equal(finance.normalize(invalid,bureaus,users),null)}
});

test('local persistence failures roll back both money and audit changes and allow retry',()=>{
 let fail=true,saved=null;
 const storage={getItem:()=>saved,setItem:(key,value)=>{assert.equal(key,'siga_finance_v1');if(fail)throw Error('quota exceeded');saved=value}};
 const store=finance.createStore(storage,state(),bureaus,users),before=JSON.stringify(store.read());
 const first=store.transact(data=>finance.saveExpense(data,requester,input(),bureaus));
 assert.equal(first.ok,false);assert.match(first.error,/Enregistrement local impossible/);assert.equal(JSON.stringify(store.read()),before);assert.equal(saved,null);
 fail=false;assert.equal(store.transact(data=>finance.saveExpense(data,requester,input(),bureaus)).ok,true);assert.equal(store.read().expenses.length,1);assert.equal(JSON.parse(saved).expenses.length,1);
 const malformed=finance.createStore({getItem:()=>'{invalid',setItem(){}},state(),bureaus,users);assert.ok(malformed.issue());assert.equal(malformed.read().budgets.length,2);
});

test('finance integration denies agents in rendering and browser API without mounting currency',()=>{
 const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
 const storage=new Map();let converterMounts=0,converterRenders=0;
 const context={Date,console,Intl,setTimeout:()=>0,clearTimeout(){},addEventListener(){},window:{addEventListener(){},PalatinCurrency:{render:()=>{converterRenders++;return '<section data-live-currency>Conversion en ligne</section>';},mount(){converterMounts++}}},document:{querySelector:()=>null,addEventListener(){}},localStorage:{getItem:key=>storage.get(key)||null,setItem:(key,value)=>storage.set(key,value)},sessionStorage:{getItem:()=>null}};
 vm.createContext(context);
 for(const file of ['siga-core.js','finance.js'])vm.runInContext(fs.readFileSync(path.join(__dirname,'../assets',file),'utf8'),context,{filename:file});
 const accounts=vm.runInContext('USERS.map(({id,role})=>({id,role}))',context);
 for(const {id,role} of accounts){
  vm.runInContext(`U=USERS.find(user=>user.id===${JSON.stringify(id)})`,context);
  const beforeMounts=converterMounts,beforeRenders=converterRenders,api=context.window.CourierFinance,html=api.render();
  assert.match(html,/Frais de fonctionnement/);assert.ok(!html.includes('NaN'));assert.ok(!html.includes('undefined'));
  if(['sec','hier','dir'].includes(role)){
   assert.match(html,/CDF/);assert.match(html,/USD/);assert.match(html,/data-live-currency/);assert.ok(api.getSummary());
   api.afterRender();assert.equal(converterMounts,beforeMounts+1);assert.equal(converterRenders,beforeRenders+1);
  }else{
   assert.match(html,/Accès réservé/);assert.doesNotMatch(html,/CDF|USD|finance-expense-row|finance-register|data-live-currency|data-finance-action/);
   assert.equal(api.getSummary(),null);assert.equal(api.captureDraft(),null);assert.equal(api.hasUnsaved(),false);
   assert.equal(api.restoreDraft({version:1,userId:id,context:{mode:'expense',id:null},fields:{amount:'12'},baseline:''}).ok,false);
   api.afterRender();assert.equal(converterMounts,beforeMounts);assert.equal(converterRenders,beforeRenders);
  }
 }
 assert.equal(storage.has(finance.KEY),false,'access and rendering never rewrite financial storage');
});

test('financial mutations reject unseen changes, reload the latest ledger and preserve it on retry',()=>{
 const values=new Map(),writes=[],storage={getItem:key=>values.get(key)??null,setItem(key,value){values.set(key,value);writes.push(value)}};
 const first=finance.createStore(storage,state(),bureaus,users),second=finance.createStore(storage,state(),bureaus,users);
 assert.equal(first.transact(data=>finance.saveExpense(data,requester,input({description:'Premier onglet'}),bureaus)).ok,true);
 const prior=values.get(finance.KEY),count=writes.length;
 const conflict=second.transact(data=>finance.saveExpense(data,secretary,input({description:'Second onglet'}),bureaus));
 assert.equal(conflict.ok,false);assert.match(conflict.error,/autre onglet/);
 assert.equal(values.get(finance.KEY),prior);assert.equal(writes.length,count);
 assert.equal(second.read().expenses[0].description,'Premier onglet');
 assert.equal(second.transact(data=>finance.saveExpense(data,secretary,input({description:'Second onglet'}),bureaus)).ok,true);
 assert.deepEqual(JSON.parse(values.get(finance.KEY)).expenses.map(record=>record.description).sort(),['Premier onglet','Second onglet']);
 const latest=values.get(finance.KEY);
 assert.equal(first.transact(data=>finance.deleteBudget(data,secretary,'cdf-a')).ok,false);
 assert.equal(values.get(finance.KEY),latest);
});

test('corrupt or unreadable financial storage remains consultable and blocks every write until a valid reload',()=>{
 for(const raw of ['', '{broken', 'null', JSON.stringify({version:9,budgets:[],expenses:[]})]){
  let current=raw,writes=0,operations=0;
  const store=finance.createStore({getItem:()=>current,setItem(_key,value){current=value;writes++}},state(),bureaus,users);
  assert.ok(store.issue());assert.ok(finance.getSummary(store.read(),secretary,{month:'2026-11'}));
  assert.equal(store.transact(data=>{operations++;finance.deleteBudget(data,secretary,'cdf-a')}).ok,false);
  assert.equal(current,raw);assert.equal(writes,0);assert.equal(operations,0);
  current=JSON.stringify(state());assert.equal(store.reload(),true);assert.equal(store.issue(),'');
  assert.equal(store.transact(data=>finance.deleteBudget(data,secretary,'cdf-a')).ok,true);
 }
 let denied=false,raw=JSON.stringify(state()),writes=0;
 const store=finance.createStore({getItem(){if(denied)throw Error('Denied');return raw},setItem(_key,value){raw=value;writes++}},state(),bureaus,users);
 const before=raw;denied=true;
 assert.equal(store.transact(data=>finance.deleteBudget(data,secretary,'cdf-a')).ok,false);
 assert.equal(raw,before);assert.equal(writes,0);assert.equal(store.read().budgets.length,2);
 assert.equal(store.reload(),false);denied=false;assert.equal(store.reload(),true);
 assert.equal(store.transact(data=>finance.deleteBudget(data,secretary,'cdf-a')).ok,true);
});

test('financial record versions advance even when the clock has not advanced',()=>{
 const data=state(),future=Date.now()+60000;
 data.budgets[0].updatedAt=future;
 const budget=finance.saveBudget(data,secretary,{bureau:'Bureau A',month:'2026-11',currency:'USD',amount:'2000'},bureaus,'usd-a');
 assert.equal(budget.updatedAt,future+1);
 const record=finance.saveExpense(data,requester,input(),bureaus);record.updatedAt=future;
 finance.saveExpense(data,requester,input({description:'Correction'}),bureaus,record.id);
 assert.equal(record.updatedAt,future+1);finance.transition(data,requester,record.id,'submit');
 assert.equal(record.updatedAt,future+2);
});

// A small document double verifies the actual save and validation button handlers.
function financialEditorFixture(user,initial){
 const fs=require('node:fs'),vm=require('node:vm'),listeners={},nodes=new Map(),messages=[];
 const values=new Map([[finance.KEY,JSON.stringify(initial)]]),writes=[];
 const storage={getItem:key=>values.get(key)??null,setItem(key,value){values.set(key,value);writes.push(key)}};
 const document={activeElement:null,addEventListener(name,fn){listeners[name]=fn},querySelector(selector){return nodes.get(selector)||null},
  body:{append(node){nodes.set('#'+node.id,node)}},createElement(tag){
   assert.equal(tag,'dialog');
   return {open:false,fields:[],setAttribute(){},addEventListener(){},showModal(){this.open=true},close(){this.open=false},contains(field){return this.fields.includes(field)},
    querySelectorAll(){return this.fields},querySelector(selector){return selector.includes('financeRemark')?this.fields.find(field=>field.name==='financeRemark'):this.fields[0]},
    set innerHTML(html){
     this.html=html;this.fields=[];
     for(const [,tag,attrs,body=''] of html.matchAll(/<(input|textarea|select)\b([^>]*)(?:>([\s\S]*?)<\/\1>|>)/g)){
      const name=/name="([^"]+)"/.exec(attrs)?.[1];if(!name)continue;
      const options=[...body.matchAll(/<option([^>]*)>([^<]*)<\/option>/g)].map(([,a,label])=>({value:/value="([^"]*)"/.exec(a)?.[1]??label,selected:/\bselected\b/.test(a)}));
      const value=tag==='input'?/value="([^"]*)"/.exec(attrs)?.[1]||'':tag==='select'?(options.find(o=>o.selected)||options[0])?.value||'':body;
      const field={name,value,type:tag==='textarea'?'textarea':'text',focus(){document.activeElement=this},setSelectionRange(){}};this.fields.push(field);
     }
     nodes.set('#finance-form',{id:'finance-form',fields:this.fields});
     nodes.set('#finance-error',{textContent:'',scrollIntoView(){}});
    },get innerHTML(){return this.html}
   };
  }};
 const context={console,Date,Intl,USERS:[requester,colleague,secretary,director],U:user,document,localStorage:storage,
  FormData:class{constructor(form){this.form=form}entries(){return this.form.fields.map(field=>[field.name,field.value])}},
  esc:value=>String(value??''),toast:(message)=>messages.push(message),sigaIsActiveUser:()=>true,
  addEventListener(name,fn){listeners['window:'+name]=fn},confirm:()=>true,setTimeout:()=>0,clearTimeout(){}};
 context.window=context;vm.createContext(context);vm.runInContext(fs.readFileSync(require.resolve('../assets/finance.js'),'utf8'),context);
 const click=(action,id='')=>listeners.click({target:{closest:selector=>selector==='[data-finance-action]'?{dataset:{financeAction:action,financeId:id}}:null}});
 return {api:context.CourierFinance,storage,values,writes,nodes,messages,click,
  changed(){listeners['window:storage']({key:finance.KEY})},
  submit(){listeners.submit({target:nodes.get('#finance-form'),preventDefault(){}})}};
}

test('the financial save button retains raw fields and rejects an editor made stale by a storage event',()=>{
 const initial=state(),record=finance.saveExpense(initial,requester,input(),bureaus);
 const f=financialEditorFixture(requester,initial);f.click('edit-expense',record.id);
 const field=f.nodes.get('#finance-dialog').fields.find(field=>field.name==='description');field.value='Ma saisie encore ouverte  ';
 const other=finance.createStore(f.storage,initial,bureaus,users);
 assert.equal(other.transact(data=>finance.saveExpense(data,secretary,input({description:'Correction externe'}),bureaus,record.id)).ok,true);
 const saved=f.values.get(finance.KEY),count=f.writes.length;f.changed();f.submit();
 assert.equal(f.values.get(finance.KEY),saved);assert.equal(f.writes.length,count);
 assert.equal(f.nodes.get('#finance-dialog').open,true);assert.equal(field.value,'Ma saisie encore ouverte  ');
 assert.match(f.nodes.get('#finance-error').textContent,/a changé/);
 assert.equal(f.api.captureDraft().fields.description,field.value);
});

test('an old approval button cannot approve a revised expense after the financial ledger has reloaded',()=>{
 const initial=state(),record=finance.saveExpense(initial,requester,input(),bureaus);finance.transition(initial,requester,record.id,'submit');
 const f=financialEditorFixture(director,initial);f.click('view',record.id);
 const remark=f.nodes.get('#finance-dialog').fields.find(field=>field.name==='financeRemark');remark.value='Remarque conservée';
 const other=finance.createStore(f.storage,initial,bureaus,users);
 assert.equal(other.transact(data=>{
  finance.transition(data,director,record.id,'return','À revoir');
  finance.saveExpense(data,secretary,input({amount:'900',description:'Besoin révisé'}),bureaus,record.id);
  finance.transition(data,secretary,record.id,'submit');
 }).ok,true);
 const saved=f.values.get(finance.KEY),count=f.writes.length;f.changed();f.click('approve',record.id);
 assert.equal(f.values.get(finance.KEY),saved);assert.equal(f.writes.length,count);
 assert.equal(JSON.parse(saved).expenses[0].status,'a_valider');
 assert.match(f.nodes.get('#finance-error').textContent,/a changé/);
 assert.equal(f.nodes.get('#finance-dialog').open,true);assert.equal(remark.value,'Remarque conservée');
});
