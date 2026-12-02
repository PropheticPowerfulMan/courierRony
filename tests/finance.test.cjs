const test = require('node:test');
const assert = require('node:assert/strict');
const finance = require('../assets/finance.js');
const bureaus = ['Bureau A', 'Bureau B'];
const agent = { id:'agent', role:'agent', name:'Agent A', prof:{bureau:'Bureau A'} };
const colleague = { id:'other', role:'agent', name:'Agent B', prof:{bureau:'Bureau B'} };
const secretary = { id:'sec', role:'sec', name:'Secrétariat' };
const director = { id:'dir', role:'dir', name:'Direction' };
const users = [agent.id,colleague.id,secretary.id,director.id];
const state = () => ({version:1,budgets:[{id:'usd-a',bureau:'Bureau A',month:'2026-11',currency:'USD',amount:100000,updatedAt:1},{id:'cdf-a',bureau:'Bureau A',month:'2026-11',currency:'CDF',amount:500000000,updatedAt:1}],expenses:[]});
const input = (changes={}) => ({bureau:'Bureau A',date:'2026-11-30',currency:'USD',amount:'200,25',category:'Fournitures',description:'Papier de démonstration',vendor:'Fournisseur fictif',receipt:'PIÈCE-DÉMO',note:'Données fictives',...changes});
const clone = value => JSON.parse(JSON.stringify(value));

test('financial inputs use exact integer cents and reject invalid amounts and dates',()=>{
 assert.equal(finance.parseMoney('125,99'),12599);assert.equal(finance.parseMoney('0.01'),1);assert.equal(finance.parseMoney('00012.5'),1250);
 for(const value of ['','0','-5','Infinity','NaN','1e9','0x10','1.001','1 000','10000000000','12,3.5'])assert.throws(()=>finance.parseMoney(value),undefined,value);
 assert.equal(finance.dateValid('2024-02-29'),true);
 for(const value of ['2026-02-29','2026-99-99','2026-11-31','no date','2100-02-29'])assert.equal(finance.dateValid(value),false,value);
 assert.equal(finance.monthValid('2026-00'),false);assert.equal(finance.monthValid('2026-11'),true);
});

test('CDF and USD allocations, commitments and payments stay separate',()=>{
 const data=state();
 const usd=finance.saveExpense(data,agent,input(),bureaus);usd.status='valide';
 const cdf=finance.saveExpense(data,agent,input({currency:'CDF',amount:'95000'}),bureaus);cdf.status='paye';
 finance.saveExpense(data,agent,input({amount:'100'}),bureaus);
 const dollars=finance.amounts(data,{month:'2026-11',bureau:'Bureau A',currency:'USD'});
 assert.deepEqual(dollars,{allocated:100000,paid:0,committed:20025,available:79975});
 const francs=finance.amounts(data,{month:'2026-11',bureau:'Bureau A',currency:'CDF'});
 assert.deepEqual(francs,{allocated:500000000,paid:9500000,committed:0,available:490500000});
 assert.deepEqual(finance.amounts(data,{month:'2026-12',bureau:'Bureau A',currency:'USD'}),{allocated:0,paid:0,committed:0,available:0});
});

test('expenses follow role order and payment keeps the approved reservation consistent',()=>{
 const data=state(),expense=finance.saveExpense(data,agent,input({bureau:'Bureau B'}),bureaus);
 assert.equal(expense.bureau,'Bureau A','agent cannot assign another bureau');
 assert.equal(finance.canSee(colleague,expense),false);assert.equal(finance.canSee(secretary,expense),true);
 assert.throws(()=>finance.transition(data,colleague,expense.id,'submit'));
 assert.throws(()=>finance.transition(data,secretary,expense.id,'pay'));
 finance.transition(data,agent,expense.id,'submit');assert.equal(expense.status,'a_valider');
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
 const data=state(),expense=finance.saveExpense(data,agent,input({amount:'1000.01'}),bureaus);
 finance.transition(data,agent,expense.id,'submit');
 assert.throws(()=>finance.transition(data,director,expense.id,'approve'),/insuffisant/);assert.equal(expense.status,'a_valider');
 assert.throws(()=>finance.transition(data,director,expense.id,'return',''));
 finance.transition(data,director,expense.id,'return','Réviser le besoin.');assert.equal(expense.status,'brouillon');assert.equal(expense.log.at(-1).note,'Réviser le besoin.');
 const noBudget=finance.saveExpense(data,agent,input({date:'2026-12-01'}),bureaus);finance.transition(data,agent,noBudget.id,'submit');assert.throws(()=>finance.transition(data,director,noBudget.id,'approve'),/insuffisant/);
});

test('budgets enforce unique monthly envelopes and protect paid or committed allocations',()=>{
 const data=state();assert.throws(()=>finance.saveBudget(data,agent,{bureau:'Bureau A',month:'2026-11',currency:'USD',amount:'500'},bureaus));
 assert.throws(()=>finance.saveBudget(data,secretary,{bureau:'Bureau A',month:'2026-11',currency:'USD',amount:'500'},bureaus),/existe/);
 const expense=finance.saveExpense(data,agent,input(),bureaus);finance.transition(data,agent,expense.id,'submit');finance.transition(data,director,expense.id,'approve');
 assert.throws(()=>finance.deleteBudget(data,secretary,'usd-a'),/conservé/);
 assert.throws(()=>finance.saveBudget(data,director,{bureau:'Bureau A',month:'2026-11',currency:'USD',amount:'100'},bureaus,'usd-a'),/inférieur/);
 assert.throws(()=>finance.saveBudget(data,director,{bureau:'Bureau B',month:'2026-11',currency:'USD',amount:'500'},bureaus,'usd-a'),/changer/);
 const budget=finance.saveBudget(data,secretary,{bureau:'Bureau A',month:'2026-11',currency:'USD',amount:'2000'},bureaus,'usd-a');assert.equal(budget.amount,200000);
 finance.deleteBudget(data,secretary,'cdf-a');assert.equal(data.budgets.length,1);
});

test('malformed persisted data is rejected before use',()=>{
 const valid=state();finance.saveExpense(valid,agent,input(),bureaus);assert.ok(finance.normalize(valid,bureaus,users));
 for(const mutate of [data=>data.expenses[0].amount=Infinity,data=>data.expenses[0].amount=1.5,data=>data.expenses[0].currency='EUR',data=>data.expenses[0].date='2026-22-99',data=>data.expenses[0].owner='missing-user',data=>data.expenses[0].status='paid-by-bank',data=>data.budgets.push(clone(data.budgets[0]))]){const invalid=clone(valid);mutate(invalid);assert.equal(finance.normalize(invalid,bureaus,users),null)}
});

test('local persistence failures roll back both money and audit changes and allow retry',()=>{
 let fail=true,saved=null;
 const storage={getItem:()=>null,setItem:(key,value)=>{assert.equal(key,'siga_finance_v1');if(fail)throw Error('quota exceeded');saved=value}};
 const store=finance.createStore(storage,state(),bureaus,users),before=JSON.stringify(store.read());
 const first=store.transact(data=>finance.saveExpense(data,agent,input(),bureaus));
 assert.equal(first.ok,false);assert.match(first.error,/Enregistrement local impossible/);assert.equal(JSON.stringify(store.read()),before);assert.equal(saved,null);
 fail=false;assert.equal(store.transact(data=>finance.saveExpense(data,agent,input(),bureaus)).ok,true);assert.equal(store.read().expenses.length,1);assert.equal(JSON.parse(saved).expenses.length,1);
 const malformed=finance.createStore({getItem:()=>'{invalid',setItem(){}},state(),bureaus,users);assert.ok(malformed.issue());assert.equal(malformed.read().budgets.length,2);
});

test('finance integrates with the SIGA v8 core and renders every account without DOM side effects',()=>{
 const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
 const storage=new Map();let converterMounts=0;
 const context={Date,console,Intl,setTimeout:()=>0,clearTimeout(){},addEventListener(){},window:{PalatinCurrency:{render:()=>'<section data-live-currency>Conversion en ligne</section>',mount(){converterMounts++}}},document:{querySelector:()=>null,addEventListener(){}},localStorage:{getItem:key=>storage.get(key)||null,setItem:(key,value)=>storage.set(key,value)},sessionStorage:{getItem:()=>null}};
 vm.createContext(context);
 for(const file of ['siga-core.js','finance.js'])vm.runInContext(fs.readFileSync(path.join(__dirname,'../assets',file),'utf8'),context,{filename:file});
 const ids=vm.runInContext('USERS.map(user=>user.id)',context);
 for(const id of ids){vm.runInContext(`U=USERS.find(user=>user.id===${JSON.stringify(id)})`,context);const html=context.window.CourierFinance.render();assert.match(html,/Frais de fonctionnement/);assert.match(html,/CDF/);assert.match(html,/USD/);assert.ok(!html.includes('NaN'));assert.ok(!html.includes('undefined'));assert.match(html,/data-live-currency/)}
 context.window.CourierFinance.afterRender();assert.equal(converterMounts,1,'opening finance must mount the live converter');
});
