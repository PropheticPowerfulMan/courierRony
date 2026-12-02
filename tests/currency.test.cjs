const test = require('node:test');
const assert = require('node:assert/strict');
const fx = require('../assets/currency.js');
const HOUR = 3600000;
const moment = Date.UTC(2026,10,30,12);
const payload = (now=moment,rate=2000) => ({result:'success',base_code:'USD',rates:{USD:1,CDF:rate},time_last_update_unix:Math.floor((now-HOUR)/1000),time_next_update_unix:Math.floor((now+23*HOUR)/1000),time_eol_unix:0});
const snapshot = (now=moment) => fx.validatePayload(payload(now),now);
const response = data => ({ok:true,status:200,json:async()=>data});
function memory(initial=null){const map=new Map(initial?[[fx.STORAGE_KEY,JSON.stringify(initial)]]:[]),writes=[];return{map,writes,getItem:key=>map.get(key)||null,setItem:(key,value)=>{writes.push({key,value});map.set(key,value)}}}

test('only a valid real-provider USD/CDF payload and timestamp schema are accepted',()=>{
 const value=fx.validatePayload(payload(),moment);assert.equal(value.rate,2000);assert.equal(value.base,'USD');assert.equal(value.quote,'CDF');
 for(const patch of [{result:'error'},{base_code:'EUR'},{rates:{USD:1,CDF:0}},{rates:{USD:1,CDF:Infinity}},{rates:{USD:1,CDF:'2000'}},{rates:{USD:0.99,CDF:2000}},{time_next_update_unix:1},{time_last_update_unix:Math.floor((moment+24*HOUR)/1000)},{time_eol_unix:Math.floor((moment-1000)/1000)}])assert.throws(()=>fx.validatePayload({...payload(),...patch},moment));
 for(const invalid of [null,{}, {...value,rate:NaN},{...value,fetchedAt:moment+HOUR},{...value,quote:'EUR'},{...value,updatedAt:'2026-11-30'}])assert.equal(fx.validateSnapshot(invalid,moment),null);
});

test('conversion is reciprocal, bounded and independent from financial ledgers',()=>{
 assert.equal(fx.parseAmount('125,50'),125.5);assert.equal(fx.parseAmount('0'),0);assert.equal(fx.parseAmount('1.'),1);
 assert.equal(fx.parseAmount('23000000000000.00'),23000000000000);assert.equal(fx.convert(23000000000000,'CDF',2000),11500000000);
 assert.equal(fx.convert(125.5,'USD',2000),251000);assert.equal(fx.convert(251000,'CDF',2000),125.5);
 const amount=1234.56,rate=2313.360016;assert.ok(Math.abs(fx.convert(fx.convert(amount,'USD',rate),'CDF',rate)-amount)<1e-8);
 for(const invalid of ['-1','NaN','Infinity','1e9','1.234',''])assert.throws(()=>fx.parseAmount(invalid));
 for(const args of [[-1,'USD',2000],[1,'EUR',2000],[1,'USD',0],[1,'USD',Infinity],[1e12,'USD',1e12]])assert.throws(()=>fx.convert(...args));
});

test('freshness respects provider publication and never exceeds a 24-hour cache window',()=>{
 const value=snapshot();assert.equal(fx.isFresh(value,moment),true);assert.equal(fx.isFresh(value,value.nextUpdateAt),false);
 const longNext={...value,nextUpdateAt:value.updatedAt+3*fx.DAY};assert.equal(fx.expiresAt(longNext),value.fetchedAt+fx.DAY);assert.equal(fx.isFresh(longNext,value.fetchedAt+fx.DAY),false);
});

test('network requests deduplicate and never contain amounts, bureau or private data',async()=>{
 const storage=memory();storage.map.set('courier_rony_finance_v1','PRIVATE_BUDGET');let release,calls=[];
 const client=fx.createRateClient({storage,now:()=>moment,fetcher:(url,options)=>{calls.push({url,options});return new Promise(resolve=>{release=resolve})}});
 assert.equal(calls.length,0,'loading the module must not request rates');
 const first=client.refresh(),second=client.refresh(),third=client.refresh();await Promise.resolve();assert.equal(calls.length,1);release(response(payload()));await Promise.all([first,second,third]);
 assert.equal(client.getState().snapshot.rate,2000);assert.equal(calls[0].url,'https://open.er-api.com/v6/latest/USD');assert.equal(new URL(calls[0].url).search,'');
 const options=calls[0].options;assert.equal(options.method,'GET');assert.equal(options.mode,'cors');assert.equal(options.credentials,'omit');assert.equal(options.referrerPolicy,'no-referrer');assert.equal(options.cache,'no-store');assert.ok(options.signal);assert.equal('body'in options,false);assert.equal('headers'in options,false);
 assert.equal(storage.writes.length,1);assert.equal(storage.writes[0].key,'palatin_fx_usd_cdf_v1');assert.ok(!storage.writes[0].value.includes('PRIVATE_BUDGET'));assert.equal(storage.map.get('courier_rony_finance_v1'),'PRIVATE_BUDGET');
 await client.refresh();assert.equal(calls.length,1,'fresh cache prevents repeated rate calls');
 const manual=client.refresh({force:true});await Promise.resolve();assert.equal(calls.length,2);release(response(payload()));await manual;
});

test('offline mode uses only a cached real snapshot and clearly keeps stale metadata',async()=>{
 let calls=0;const cached={...snapshot(),nextUpdateAt:moment-1000,updatedAt:moment-25*HOUR,fetchedAt:moment-24*HOUR};
 const client=fx.createRateClient({storage:memory(cached),now:()=>moment,isOnline:()=>false,fetcher:async()=>{calls++;return response(payload())}});
 await client.refresh();assert.equal(calls,0);assert.equal(client.getState().snapshot.rate,2000);assert.equal(client.getState().stale,true);assert.equal(client.getState().error.code,'offline');assert.equal(client.getState().snapshot.updatedAt,cached.updatedAt);
 const empty=fx.createRateClient({storage:memory(),now:()=>moment,isOnline:()=>false,fetcher:async()=>{calls++;return response(payload())}});await empty.refresh();assert.equal(empty.getState().snapshot,null,'no fabricated rate is used');assert.equal(calls,0);
});

test('HTTP 429 respects backoff while retaining the last rate without extending its timestamp',async()=>{
 let now=moment,calls=0;const cached=snapshot(moment-25*HOUR),storage=memory(cached);
 const client=fx.createRateClient({storage,now:()=>now,fetcher:async()=>{calls++;return calls===1?{ok:false,status:429}:response(payload(now,2100))}});
 await client.refresh();const state=client.getState();assert.equal(state.error.code,'rate-limit');assert.equal(state.retryAt,moment+20*60000);assert.equal(state.snapshot.fetchedAt,cached.fetchedAt);assert.equal(storage.writes.length,0);
 await client.refresh({force:true});assert.equal(calls,1);now=state.retryAt+1;await client.refresh({force:true});assert.equal(calls,2);assert.equal(client.getState().snapshot.rate,2100);assert.equal(client.getState().error,null);
});

test('invalid bodies and corrupted local cache never prevent a later successful lookup',async()=>{
 let calls=0;const storage=memory();storage.map.set(fx.STORAGE_KEY,'{broken json');
 const client=fx.createRateClient({storage,now:()=>moment,fetcher:async()=>{calls++;return response({result:'error'})}});
 assert.equal(client.getState().snapshot,null);await client.refresh();assert.equal(client.getState().snapshot,null);assert.equal(client.getState().error.code,'invalid-response');assert.equal(storage.writes.length,0);
 const unavailable=fx.createRateClient({storage:{getItem(){throw Error('denied')},setItem(){throw Error('quota')}},now:()=>moment,fetcher:async()=>response(payload())});await unavailable.refresh();assert.equal(unavailable.getState().snapshot.rate,2000);assert.equal(unavailable.getState().error,null);
});

test('a timed-out request aborts and leaves the converter unavailable rather than inventing a rate',async()=>{
 let abortTimer,cleared=false;
 const client=fx.createRateClient({storage:memory(),now:()=>moment,setTimer:fn=>{abortTimer=fn;return 9},clearTimer:id=>{assert.equal(id,9);cleared=true},fetcher:(url,options)=>new Promise((resolve,reject)=>{options.signal.addEventListener('abort',()=>{const error=new Error('aborted');error.name='AbortError';reject(error)})})});
 const promise=client.refresh();await Promise.resolve();abortTimer();await promise;assert.equal(client.getState().error.code,'timeout');assert.equal(client.getState().snapshot,null);assert.equal(client.getState().loading,false);assert.equal(cleared,true);
});


test('French copied amounts accept three-digit spaces and reject ambiguous grouping',()=>{
 for(const separator of [' ', '\u00a0', '\u202f']){
  assert.equal(fx.parseAmount('1'+separator+'234,56'),1234.56);
  assert.equal(fx.parseAmount('12'+separator+'345'+separator+'678.90'),12345678.9);
  const pasted='1'+separator+'234,56';
  const converted=fx.convert(fx.parseAmount(pasted),'USD',2000);
  assert.equal(fx.convert(fx.parseAmount(converted.toFixed(2)),'CDF',2000),1234.56);
 }
 assert.equal(fx.parseAmount('  1 234,56  '),1234.56);
 assert.equal(fx.parseAmount('23 000 000 000 000,00'),23000000000000);
 for(const invalid of ['12 34','1 23 456','1234 567','1 2345','1 234,56.78','1.234,56','1,234.56','1\t234','1\n234','-1 234,56','Infinity','90 071 992 547 410,00','123 456 789 012 345,67'])assert.throws(()=>fx.parseAmount(invalid),undefined,invalid);
});

test('automatic conversion stays quiet while an explicit rate refresh reports its actual outcome', async () => {
 const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
 const listeners=new Map(),messages=[],values=new Map(),nodes=new Map();let shown=true,calls=0,fail=false;
 function node(){return {value:'100',dataset:{},textContent:'',disabled:false,setAttribute(){},removeAttribute(){},replaceChildren(){},append(){}}}
 const widget={querySelector(selector){if(!nodes.has(selector))nodes.set(selector,node());return nodes.get(selector)}};
 const document={visibilityState:'visible',activeElement:null,querySelector:()=>shown?widget:null,addEventListener:(type,fn)=>listeners.set(type,fn),createTextNode:value=>({textContent:value}),createElement:node};
 const context={Date,Intl,Promise,AbortController,setTimeout:()=>1,clearTimeout(){},navigator:{onLine:true},document,toast:(message,options)=>messages.push({message,options}),localStorage:{getItem:key=>values.get(key)||null,setItem:(key,value)=>values.set(key,value)},window:{addEventListener(){},fetch:async()=>{calls++;return fail?{ok:false,status:503}:response(payload(Date.now()))}}};
 vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../assets/currency.js'),'utf8'),context);
 await context.window.PalatinCurrency.mount();assert.equal(calls,1);assert.equal(messages.length,0,'automatic mounting has no modal result');
 const input={value:'-1',matches:selector=>selector==='[data-currency-amount]'};
 listeners.get('input')({target:input});assert.equal(messages.length,0,'live input errors remain inline');
 const button={dataset:{currencyAction:'refresh'}};button.closest=()=>button;
 await listeners.get('click')({target:button});assert.equal(calls,2);assert.equal(messages.length,1);assert.equal(messages[0].options.kind,'success');assert.equal(messages[0].options.returnFocus,button);
 fail=true;await listeners.get('click')({target:button});assert.equal(messages.length,2);assert.equal(messages[1].options.kind,'error');assert.match(messages[1].message,/indisponible/);
 const previousCalls=calls;await listeners.get('click')({target:button});assert.equal(calls,previousCalls,'manual result preserves network backoff');assert.equal(messages.at(-1).options.kind,'error');
 assert.equal(context.window.PalatinCurrency.getState().snapshot.rate,2000,'failed refresh retains the real cached rate');
 shown=false;
});
