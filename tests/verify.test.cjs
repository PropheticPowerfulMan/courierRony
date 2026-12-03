const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {CANONICAL,readHash,extractToken,metadataOf,createVerifier}=require('../assets/verify.js');
const token='A'.repeat(250);
function result(patch={}){
  const uuid='550e8400-e29b-41d4-a716-446655440000';
  return {valid:true,signatureValid:true,metadata:{uuid,oid:'2.25.'+BigInt('0x'+uuid.replace(/-/g,'')).toString(),type:'presence',issuedAt:'2026-12-03T10:20:30.000Z',sha256:'a'.repeat(64),keyFingerprint:'b'.repeat(64),...patch}};
}
function fixture(verifyToken=async()=>result()){
  const ids=['verify-input','verify-details','verify-known-hash','verify-comparison','verify-type','verify-issued','verify-uuid','verify-oid','verify-sha256','verify-key-fingerprint','verify-result','verify-form','verify-submit','verify-spinner','verify-result-symbol','verify-result-kicker','verify-result-title','verify-result-message','verify-time-warning','verify-submit-label','verify-theme-label','verify-theme','verify-clear','verify-compare-form'];
  const nodes=new Map(ids.map(id=>[id,{value:'',textContent:'',hidden:false,disabled:false,dataset:{},events:{},setAttribute(key,value){this[key]=value;},removeAttribute(key){delete this[key];if(key==='data-match')delete this.dataset.match;},addEventListener(type,listener){this.events[type]=listener;},focus(){this.focused=true;},set innerHTML(_){throw Error('Untrusted verification content must never use innerHTML');}}]));
  const state={hash:'',calls:[],cleared:0,theme:'light'},document={getElementById:id=>nodes.get(id),documentElement:{dataset:{theme:'light'}}};
  const api=createVerifier({document,currentURL:CANONICAL,getHash:()=>state.hash,clearHash:()=>state.cleared++,onHashChange:fn=>state.hashChange=fn,getTheme:()=>state.theme,setTheme:value=>state.theme=value,verifyToken:value=>{state.calls.push(value);return verifyToken(value);}});
  const node=id=>nodes.get(id),submit=id=>{let prevented=false;node(id).events.submit({preventDefault(){prevented=true;}});assert.equal(prevented,true);};
  return {api,state,node,submit};
}
test('the public reader accepts only bounded raw tokens and exact SIGA verification fragments',()=>{
  assert.equal(extractToken(token).token,token);assert.equal(extractToken(CANONICAL+'#s='+token).token,token);assert.equal(readHash('#s='+token).token,token);
  for(const input of ['#s='+token+'&s=x','#s='+token+'&tracking=x','#s=%3Cscript%3E','#other='+token,'#s=','#s='+'x'.repeat(500)])assert.equal(readHash(input).ok,false,input.slice(0,30));
  for(const input of ['javascript:alert(1)','https://attacker.test/verify.html#s='+token,CANONICAL+'?s='+token,CANONICAL.replace('https://','https://user:pass@')+'#s='+token,'<img src=x onerror=alert(1)>','x'.repeat(801)])assert.equal(extractToken(input).ok,false,input.slice(0,30));
  assert.equal(extractToken('http://127.0.0.1:4174/courierRony/verify.html#s='+token,'http://127.0.0.1:4174/courierRony/verify.html').ok,true);
});
test('a signature success still requires coherent UUID, numeric OID, date and SHA-256 fields',()=>{
  const good=metadataOf(result());assert.equal(good.type,'Liste hebdomadaire de présence');assert.equal(good.sha256,'a'.repeat(64));
  for(const patch of [{uuid:'bad'},{oid:'2.25.123'},{sha256:'x'.repeat(64)},{keyFingerprint:123},{issuedAt:'not a date'}])assert.equal(metadataOf(result(patch)),null);
  assert.equal(metadataOf({...result(),signatureValid:false}),null);assert.equal(metadataOf({...result(),valid:false}),null);
});
test('verified metadata uses textContent and never turns a coherent device signature into an institutional authenticity claim',async()=>{
  const f=fixture(async()=>result({type:'<img src=x onerror=alert(1)>'}));await f.api.run(token);
  assert.equal(f.api.getState().state,'valid');assert.equal(f.node('verify-result-title').textContent,'Sceau technique cohérent');assert.equal(f.node('verify-type').textContent,'<img src=x onerror=alert(1)>');assert.match(f.node('verify-issued').textContent,/UTC$/);assert.match(f.node('verify-result-message').textContent,/sans certifier l’identité institutionnelle/);assert.equal(f.node('verify-details').hidden,false);
  f.node('verify-known-hash').value='A'.repeat(64);f.submit('verify-compare-form');assert.equal(f.node('verify-comparison').dataset.match,'true');f.node('verify-known-hash').value='c'.repeat(64);f.submit('verify-compare-form');assert.equal(f.node('verify-comparison').dataset.match,'false');f.node('verify-known-hash').value='<script>';f.submit('verify-compare-form');assert.equal(f.node('verify-comparison').dataset.match,'invalid');
});
test('invalid signatures hide all metadata and malformed fragments never call the cryptographic reader',async()=>{
  const f=fixture(async()=>({...result(),valid:false,signatureValid:false,message:'Sceau non cohérent.'}));await f.api.run(token);assert.equal(f.api.getState().state,'invalid');assert.equal(f.node('verify-details').hidden,true);assert.equal(f.node('verify-uuid').textContent,'');
  const g=fixture();g.state.hash='#s='+token+'&s=bad';await g.api.start();assert.equal(g.state.calls.length,0);assert.equal(g.api.getState().state,'invalid');
});
test('editing or clearing the input cancels stale asynchronous results instead of displaying an earlier green status',async()=>{
  let complete;const f=fixture(()=>new Promise(resolve=>complete=resolve));const pending=f.api.run(token);assert.equal(f.api.getState().state,'checking');f.node('verify-input').events.input();complete(result());assert.equal((await pending).stale,true);assert.equal(f.api.getState().state,'idle');assert.equal(f.node('verify-details').hidden,true);
  f.node('verify-clear').events.click();assert.equal(f.state.cleared,1);assert.equal(f.node('verify-input').value,'');assert.equal(f.node('verify-input').focused,true);
});
test('unsupported cryptography is reported as unavailable and the standalone page forbids verification network requests',async()=>{
  const f=fixture(async()=>({valid:false,reason:'crypto_unavailable',message:'WebCrypto indisponible.'}));await f.api.run(token);assert.equal(f.api.getState().state,'unavailable');
  const html=fs.readFileSync(path.join(__dirname,'../verify.html'),'utf8'),script=fs.readFileSync(path.join(__dirname,'../assets/verify.js'),'utf8');assert.match(html,/connect-src 'none'/);assert.match(html,/form-action 'none'/);assert.match(html,/name="referrer" content="no-referrer"/);assert.doesNotMatch(script,/\b(?:fetch|XMLHttpRequest|sendBeacon|indexedDB|localStorage|sessionStorage)\b/);assert.doesNotMatch(html,/assets\/siga-core\.js|type="file"/);assert.match(html,/n’est pas certifiée par une autorité/);assert.match(html,/ne compare pas, à lui seul, le texte du PDF/);
});
test('a future device clock warning remains visible without rejecting a mathematically valid signature',async()=>{
  const warning='La date déclarée est future : vérifiez l’horloge de l’appareil émetteur.';
  const f=fixture(async()=>({...result({issuedAt:'2027-01-01T10:20:30.000Z'}),timeWarning:warning}));await f.api.run(token);assert.equal(f.api.getState().state,'valid');assert.equal(f.node('verify-result-title').textContent,'Sceau technique cohérent');assert.equal(f.node('verify-time-warning').hidden,false);assert.equal(f.node('verify-time-warning').textContent,warning);f.api.reset();assert.equal(f.node('verify-time-warning').hidden,true);
});
