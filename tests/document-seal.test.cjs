const test = require('node:test');
const assert = require('node:assert/strict');
const { webcrypto } = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { createSeal, createIndexedDBKeyStore, canonicalDocument, uuidToOID, VERIFY_URL, DB_NAME, STORE_NAME, KEY_NAME } = require('../assets/document-seal.js');
const qrContext = {};
vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../assets/vendor/qrcodegen-v1.8.0.js'), 'utf8') + ';globalThis.qr=qrcodegen;', qrContext);
const qrcodegen = qrContext.qr;
const NOW = Date.parse('2026-12-03T12:00:00Z');
const document = { type:'presence',title:'Liste de présence',reference:'Division A · 2026-11-30',orientation:'portrait',body:'<p>Nom confidentiel Jean Exemple</p>' };
function fakeIndexedDB() {
  const records=new Map(), state={opens:0,reads:0,adds:0,commits:0,created:false,quota:false,openFail:false,blocked:false,commitFail:false,loseRead:false,hang:false,names:[]};
  let queue=Promise.resolve();
  const fail=(name,message)=>Object.assign(new Error(message||name),{name});
  function db(){return{objectStoreNames:{contains:name=>name===STORE_NAME&&state.created},createObjectStore(name){assert.equal(name,STORE_NAME);state.created=true;},close(){},transaction(name,mode){
    assert.equal(name,STORE_NAME);let aborted=false;
    const tx={error:null,abort(){aborted=true;this.error=fail('AbortError');setImmediate(()=>this.onabort?.());},objectStore(){return{get(key){return request('get',key);},add(value,key){return request('add',key,value);}}}};
    function request(operation,key,value){
      const req={result:undefined,error:null};
      queue=queue.then(()=>new Promise(resolve=>setImmediate(()=>{
        if(state.hang){resolve();return;}
        if(aborted){tx.onabort?.();resolve();return;}
        try {
          if(operation==='get'){state.reads++;req.result=state.loseRead?undefined:structuredClone(records.get(key));}
          else{state.adds++;if(state.quota)throw fail('QuotaExceededError');if(records.has(key))throw fail('ConstraintError');req.result=key;}
          req.onsuccess?.();
          if(mode==='readwrite'&&state.commitFail)throw fail('AbortError','commit rejected');
          if(operation==='add'){records.set(key,structuredClone(value));state.commits++;}
          setImmediate(()=>{tx.oncomplete?.();resolve();});
        } catch(error){req.error=error;tx.error=error;req.onerror?.();setImmediate(()=>{tx.onabort?.();resolve();});}
      })));
      return req;
    }
    return tx;
  }}}
  const indexedDB={open(name,version){state.opens++;state.names.push(name);assert.equal(name,DB_NAME);assert.equal(version,1);const request={result:null,error:null};setImmediate(()=>{if(state.blocked){request.onblocked?.();return;}if(state.openFail){request.error=fail('SecurityError');request.onerror?.();return;}request.result=db();if(!state.created)request.onupgradeneeded?.();request.onsuccess?.();});return request;}};
  return{indexedDB,state,records};
}
function fixture(extra={}) {
  const persistence=fakeIndexedDB(), time={now:NOW};
  const settings={crypto:webcrypto,indexedDB:persistence.indexedDB,clock:()=>time.now,qrcodegen,...extra};
  return{...persistence,time,settings,seal:createSeal(settings),again:()=>createSeal(settings)};
}
const mutate=(token,fn)=>{const bytes=Buffer.from(token,'base64url');fn(bytes);return bytes.toString('base64url');};
test('UUID decimal OID follows the published ITU X.667 vector and preserves all 128 bits',()=>{
  assert.equal(uuidToOID('f81d4fae-7dec-11d0-a765-00a0c91e6bf6'),'2.25.329800735698586629295641978511506172918');
  assert.equal(uuidToOID('00000000-0000-0000-0000-000000000001'),'2.25.1');assert.equal(uuidToOID('ffffffff-ffff-ffff-ffff-ffffffffffff'),'2.25.340282366920938463463374607431768211455');assert.throws(()=>uuidToOID('bad uuid'));
});
test('UUIDv4 sets the version and variant bits from the RFC 9562 test vector',async()=>{
  const random=Buffer.from('919108f752d133205bacf847db4148a8','hex');
  const f=fixture({crypto:{subtle:webcrypto.subtle,getRandomValues(bytes){bytes.set(random);return bytes;}}});const issued=await f.seal.issue(document);
  assert.equal(issued.uuid,'919108f7-52d1-4320-9bac-f847db4148a8');assert.equal((await f.seal.verifyToken(issued.token)).valid,true);
});
test('issued seal contains a real QR, compact public token and the canonical document hash',async()=>{
  const f=fixture(), issued=await f.seal.issue(document);assert.equal(issued.token.length,250);assert.equal(Buffer.from(issued.token,'base64url').length,187);assert.match(issued.uuid,/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);assert.equal(issued.oid,uuidToOID(issued.uuid));assert.match(issued.sha256,/^[0-9a-f]{64}$/);assert.match(issued.keyFingerprint,/^[0-9a-f]{64}$/);assert.equal(issued.url,VERIFY_URL+'#s='+issued.token);assert.equal(issued.sha256,await f.seal.hashDocument(document));assert.equal(issued.issuedAt,new Date(NOW).toISOString());
  const qr=qrcodegen.QrCode.encodeText(issued.url,qrcodegen.QrCode.Ecc.MEDIUM);assert.match(issued.qrSvg,/width="32mm" height="32mm"/);assert.ok(issued.qrSvg.includes(`viewBox="0 0 ${qr.size+8} ${qr.size+8}"`));let dark=0;for(let y=0;y<qr.size;y++)for(let x=0;x<qr.size;x++)if(qr.getModule(x,y))dark++;assert.equal((issued.qrSvg.match(/h1v1h-1z/g)||[]).length,dark);assert.equal(decodeURIComponent(issued.qrDataURL.split(',').slice(1).join(',')),issued.qrSvg);
  assert.equal(issued.url.includes('Jean'),false);assert.equal(issued.url.includes('confidentiel'),false);assert.equal(Buffer.from(issued.token,'base64url').includes(Buffer.from('Jean')),false);
});
test('verification is read-only, works without IndexedDB or QR, and disclaims institutional authority',async()=>{
  const f=fixture(), issued=await f.seal.issue(document);let opened=0;
  const verifier=createSeal({crypto:{subtle:webcrypto.subtle},clock:()=>NOW,indexedDB:{open(){opened++;throw Error('must never open');}}});const verified=await verifier.verifyToken(issued.token);
  assert.equal(verified.valid,true);assert.equal(verified.ok,true);assert.equal(verified.signatureValid,true);assert.equal(verified.uuid,issued.uuid);assert.equal(verified.metadata.oid,issued.oid);assert.equal(verified.metadata.sha256,issued.sha256);assert.equal(verified.keyFingerprint,issued.keyFingerprint);assert.equal(verified.institutionalAuthority,false);assert.equal(opened,0);assert.match(verified.message,/n’atteste aucune autorité/);
});
test('canonical hashing is stable across object order, binds every supported content field and excludes unrelated fields',async()=>{
  const f=fixture(), issued=await f.seal.issue(document);assert.equal(canonicalDocument(document),canonicalDocument({...document,ignored:'not part of document'}));assert.equal(await f.seal.hashDocument({body:document.body,orientation:document.orientation,reference:document.reference,title:document.title,type:document.type}),issued.sha256);
  for(const patch of [{body:'<p>Modified</p>'},{title:'Modified'},{reference:'Modified'},{orientation:'landscape'},{type:'pointage'}])assert.notEqual(await f.seal.hashDocument({...document,...patch}),issued.sha256);
  assert.equal((await f.seal.verifyDocument(issued.token,document)).matchesContent,true);const changed=await f.seal.verifyDocument(issued.token,{...document,body:'changed'});assert.equal(changed.valid,false);assert.equal(changed.signatureValid,true);assert.equal(changed.matchesContent,false);
});
test('prefix, valid type, UUID, timestamp, public-key and signature mutations cannot pass verification',async()=>{
  const f=fixture(), issued=await f.seal.issue(document),other=await webcrypto.subtle.generateKey({name:'ECDSA',namedCurve:'P-256'},false,['sign','verify']);const otherPublic=new Uint8Array(await webcrypto.subtle.exportKey('raw',other.publicKey));
  const changes=[bytes=>{bytes[26]^=1;},bytes=>{bytes[1]=2;},bytes=>{bytes[2]^=1;},bytes=>{bytes[25]^=1;},bytes=>{bytes.set(otherPublic,58);},bytes=>{bytes[123]^=1;}];
  for(const change of changes){const result=await f.seal.verifyToken(mutate(issued.token,change));assert.equal(result.valid,false);assert.equal(result.signatureValid,false);}
});
test('token parsing rejects padding, truncation, extra bytes, invalid alphabet and noncanonical trailing bits',async()=>{
  const f=fixture(), issued=await f.seal.issue(document), alphabet='ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';const noncanonical=issued.token.slice(0,-1)+alphabet[alphabet.indexOf(issued.token.at(-1))+1];
  for(const token of [null,{},'',issued.token+'=',issued.token.slice(1),issued.token+'A','x'.repeat(501),'+'+issued.token.slice(1),noncanonical])assert.equal((await f.seal.verifyToken(token)).valid,false);
});
test('unknown versions/types, invalid UUID variants, unsafe timestamps and invalid EC points fail closed',async()=>{
  const f=fixture(), issued=await f.seal.issue(document);
  const changes=[bytes=>{bytes[0]=2;},bytes=>{bytes[1]=255;},bytes=>{bytes[8]=(bytes[8]&15)|16;},bytes=>{bytes[10]&=63;},bytes=>{bytes.writeBigUInt64BE(0n,18);},bytes=>{bytes.writeBigUInt64BE(2n**64n-1n,18);},bytes=>{bytes.writeBigUInt64BE(BigInt(NOW+300001),18);},bytes=>{bytes[58]=2;},bytes=>{bytes.fill(0,59,123);}];
  for(const change of changes)assert.equal((await f.seal.verifyToken(mutate(issued.token,change))).valid,false);
});
test('the key is a nonextractable CryptoKey persisted in the dedicated IndexedDB namespace',async()=>{
  const f=fixture(), first=await f.seal.issue(document), record=f.records.get(KEY_NAME);assert.equal(record.privateKey.extractable,false);assert.equal(record.privateKey.type,'private');assert.equal(record.privateKey.algorithm.namedCurve,'P-256');assert.equal(f.state.commits,1);assert.deepEqual([...new Set(f.state.names)],[DB_NAME]);await assert.rejects(webcrypto.subtle.exportKey('pkcs8',record.privateKey));
  const second=await f.again().issue({...document,type:'calendar'});assert.equal(second.keyFingerprint,first.keyFingerprint);assert.equal(f.state.commits,1);assert.notEqual(first.uuid,second.uuid);assert.equal((await f.seal.verifyToken(second.token)).valid,true);const identity=await f.seal.getPublicIdentity();assert.equal(identity.keyFingerprint,first.keyFingerprint);assert.equal('privateKey' in identity,false);
});
test('concurrent tabs use atomic add and converge on one durable device identity',async()=>{
  const f=fixture(), second=f.again();const [a,b]=await Promise.all([f.seal.getPublicIdentity(),second.getPublicIdentity()]);assert.equal(a.keyFingerprint,b.keyFingerprint);assert.equal(a.publicKey,b.publicKey);assert.equal(f.state.commits,1);assert.equal(f.records.size,1);assert.equal(f.state.adds,2);
});
test('same-tab concurrent issuance shares one key initialization',async()=>{
  const f=fixture(),results=await Promise.all([f.seal.issue(document),f.seal.issue({...document,type:'pointage'})]);assert.equal(results[0].keyFingerprint,results[1].keyFingerprint);assert.notEqual(results[0].uuid,results[1].uuid);assert.equal(f.state.adds,1);assert.equal(f.state.commits,1);
});
test('IndexedDB open, quota, blocked and commit failures never issue an ephemeral signed document',async()=>{
  for(const flag of ['openFail','quota','blocked','commitFail']){let qrCalls=0;const f=fixture({qrGenerator(){qrCalls++;throw Error('should not reach QR');}});f.state[flag]=true;await assert.rejects(f.seal.issue(document));assert.equal(qrCalls,0);assert.equal(f.state.commits,0);assert.equal(f.records.size,0);}
  const f=fixture();f.state.quota=true;await assert.rejects(f.seal.getPublicIdentity());f.state.quota=false;assert.match((await f.seal.getPublicIdentity()).keyFingerprint,/^[0-9a-f]{64}$/);assert.equal(f.state.commits,1);
});
test('missing durable storage and missing QR generation are explicit failures',async()=>{
  await assert.rejects(createSeal({crypto:webcrypto,clock:()=>NOW,qrcodegen}).issue(document),/stockage sécurisé/);
  const f=fixture(),withoutQR=createSeal({...f.settings,qrcodegen:null});await assert.rejects(withoutQR.issue(document),/générateur QR/);assert.equal(f.state.commits,1);
});
test('invalid persisted keys are not silently replaced',async()=>{
  const f=fixture(),extractable=await webcrypto.subtle.generateKey({name:'ECDSA',namedCurve:'P-256'},true,['sign','verify']);f.records.set(KEY_NAME,{version:1,createdAt:NOW,privateKey:extractable.privateKey,publicKey:extractable.publicKey});await assert.rejects(f.seal.getPublicIdentity(),/clé enregistrée/);assert.equal(f.state.adds,0);
  const a=await webcrypto.subtle.generateKey({name:'ECDSA',namedCurve:'P-256'},false,['sign','verify']),b=await webcrypto.subtle.generateKey({name:'ECDSA',namedCurve:'P-256'},false,['sign','verify']);f.records.set(KEY_NAME,{version:1,createdAt:NOW,privateKey:a.privateKey,publicKey:b.publicKey});await assert.rejects(f.seal.getPublicIdentity(),/incohérente/);assert.equal(f.state.adds,0);
});
test('unsupported letters, invalid content and invalid issuance clock never write a key',async()=>{
  const f=fixture();for(const input of [{...document,type:'letter'},{...document,type:{toString:()=> 'presence'}},{...document,title:''},{...document,body:null},{...document,orientation:'invalid'}])await assert.rejects(f.seal.issue(input));assert.equal(f.state.opens,0);
  f.time.now=NaN;await assert.rejects(f.seal.issue(document),/horloge/);assert.equal(f.state.opens,0);f.time.now=NOW;assert.equal((await f.seal.issue(document)).type,'presence');
});
test('read transaction timeout is explicit and cannot create a document',async()=>{
  const f=fixture({storageTimeoutMs:20});f.state.hang=true;await assert.rejects(f.seal.issue(document),/clé/);assert.equal(f.state.commits,0);
});
test('the signature binds the embedded public key as well as the 58-byte metadata prefix',async()=>{
  const f=fixture(), issued=await f.seal.issue(document), bytes=Buffer.from(issued.token,'base64url');const key=await webcrypto.subtle.importKey('raw',bytes.subarray(58,123),{name:'ECDSA',namedCurve:'P-256'},false,['verify']);
  assert.equal(await webcrypto.subtle.verify({name:'ECDSA',hash:'SHA-256'},key,bytes.subarray(123),bytes.subarray(0,123)),true);assert.equal(await webcrypto.subtle.verify({name:'ECDSA',hash:'SHA-256'},key,bytes.subarray(123),bytes.subarray(0,58)),false);
});
test('a valid device signature with a future declared date remains valid with a clock warning',async()=>{
  const f=fixture();f.time.now=NOW+3600000;const issued=await f.seal.issue(document);const verifier=createSeal({crypto:webcrypto,clock:()=>NOW});const result=await verifier.verifyToken(issued.token);assert.equal(result.valid,true);assert.equal(result.signatureValid,true);assert.match(result.timeWarning,/futur/);assert.equal(result.institutionalAuthority,false);
});
test('asynchronous issuance freezes the type and content selected at invocation',async()=>{
  const f=fixture(), input={...document}, pending=f.seal.issue(input);input.type='calendar';input.body='<p>Later edit</p>';const issued=await pending;assert.equal(issued.type,'presence');assert.equal(issued.sha256,await f.seal.hashDocument(document));assert.equal((await f.seal.verifyDocument(issued.token,document)).valid,true);
});
