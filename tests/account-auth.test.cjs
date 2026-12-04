const test=require('node:test');
const assert=require('node:assert/strict');
const {webcrypto}=require('node:crypto');
const {createAuth,KEY,SESSION_KEY,ITERATIONS,DEFAULT_PREFERENCES,passwordPolicy}=require('../assets/account-auth.js');
const OLD='Ancienne phrase secrète du compte',NEW='Un fleuve paisible traverse 47 collines !',SECOND='Des lanternes guident 83 rivières ?';
const NOW=Date.parse('2026-12-03T12:00:00Z');
let SEEDS;
test.before(async()=>{
  SEEDS=await Promise.all(['agent1','sec1'].map(async(id,index)=>{const salt=new Uint8Array(16).fill(index+1),key=await webcrypto.subtle.importKey('raw',new TextEncoder().encode(OLD),'PBKDF2',false,['deriveBits']);const verifier=await webcrypto.subtle.deriveBits({name:'PBKDF2',hash:'SHA-256',salt,iterations:ITERATIONS},key,256);return{id,salt:Buffer.from(salt).toString('base64url'),verifier:Buffer.from(verifier).toString('base64url'),iterations:ITERATIONS};}));
});
function fixture(options={}){
  const disk=options.disk||new Map(),sessions=options.sessions||new Map(),accounts=options.accounts||[{id:'agent1',u:'alice.agent',name:'Alice Exemple',role:'agent',active:true},{id:'sec1',u:'secretariat',name:'Bureau Secrétariat',role:'sec',active:true}];
  const state={user:null,time:NOW,failRead:false,failWrite:false,failSession:false,failSessionRemove:false,afterWriteReadFail:false,throwNextRead:false,writes:0,invalidated:[]};
  const storage={getItem(key){if(state.failRead||state.throwNextRead){state.throwNextRead=false;throw Error('read denied');}return disk.get(key)??null;},setItem(key,value){if(state.failWrite)throw Error('quota');state.writes++;disk.set(key,value);if(state.afterWriteReadFail)state.throwNextRead=true;},removeItem(key){disk.delete(key);}};
  const sessionStorage={getItem:key=>sessions.get(key)??null,setItem(key,value){if(state.failSession)throw Error('session quota');sessions.set(key,value);},removeItem(key){if(state.failSessionRemove)throw Error('session denied');sessions.delete(key);}};
  const settings={storage,sessionStorage,crypto:options.crypto||webcrypto,seedVerifiers:options.seeds||SEEDS,getAccounts:()=>accounts,getUser:()=>state.user,isActive:user=>accounts.find(account=>account.id===user.id)?.active===true,getAllowedModules:user=>user.role==='sec'?['courrier','finance','office']:['courrier','office'],clock:()=>state.time,onInvalidated:event=>state.invalidated.push(event),...(options.sessionTTL?{sessionTTL:options.sessionTTL}:{})};
  const auth=createAuth(settings);
  return{disk,sessions,accounts,state,storage,sessionStorage,settings,auth,again(overrides={}){return createAuth({...settings,...overrides});}};
}
async function signIn(f,id='agent1',password=OLD){const user=f.accounts.find(account=>account.id===id),result=await f.auth.authenticate(user.u,password);if(result.ok)f.state.user=user;return result;}
function gatedCrypto(){let release,enteredResolve;const entered=new Promise(resolve=>enteredResolve=resolve),gate=new Promise(resolve=>release=resolve);let blocked=false;const crypto={getRandomValues:array=>webcrypto.getRandomValues(array),subtle:{importKey:(...args)=>webcrypto.subtle.importKey(...args),async deriveBits(...args){if(blocked){enteredResolve();await gate;}return webcrypto.subtle.deriveBits(...args);}}};return{crypto,entered,release:()=>release(),block(){blocked=true;}};}
test('constructor and anonymous reads do not write or expose account metadata and preferences',()=>{
  const f=fixture();assert.equal(f.state.writes,0);assert.equal(f.auth.getAccount(),null);assert.equal(f.auth.getAccount('sec1'),null);assert.equal(f.auth.getPreferences(),null);assert.equal(f.auth.status().userId,null);assert.equal(f.auth.canUseDemo('agent1'),true);assert.equal(f.auth.canUseDemo('unknown'),false);assert.equal(f.state.writes,0);
});
test('PBKDF2 login creates a validated current session before success and stores no plaintext passwords',async()=>{
  const f=fixture();const result=await f.auth.authenticate('  ALICE.AGENT  ',OLD);assert.equal(result.ok,true);assert.equal(result.userId,'agent1');assert.equal(f.auth.isSessionValid('agent1'),true);assert.equal(f.auth.getAccount(),null);f.state.user=f.accounts[0];assert.equal(f.auth.status().authenticated,true);assert.equal(f.auth.getAccount().username,'alice.agent');assert.deepEqual(f.auth.getPreferences(),DEFAULT_PREFERENCES);
  const stored=f.disk.get(KEY),session=JSON.parse(f.sessions.get(SESSION_KEY));assert.equal(stored.includes(OLD),false);assert.equal(stored.includes('password'),false);assert.equal(session.credentialVersion,1);assert.equal(Buffer.from(session.nonce,'base64url').length,16);assert.equal(session.expiresAt-session.issuedAt,12*3600000);const metadata=JSON.stringify(f.auth.getAccount());assert.equal(metadata.includes('verifier'),false);assert.equal(metadata.includes('salt'),false);assert.equal(f.auth.getAccount('sec1'),null);
});
test('unknown, wrong-password and inactive accounts receive the same generic failure',async()=>{
  const f=fixture();const wrong=await f.auth.authenticate('alice.agent','incorrect'),unknown=await f.auth.authenticate('nobody','incorrect');f.accounts[0].active=false;const inactive=await f.auth.authenticate('alice.agent',OLD);assert.equal(wrong.ok,false);assert.equal(unknown.message,wrong.message);assert.equal(inactive.message,wrong.message);assert.equal(f.auth.isSessionValid(),false);assert.equal(f.sessions.has(SESSION_KEY),false);
});
test('five failed attempts persist a temporary lock across instances and expire for a valid retry',async()=>{
  const f=fixture();for(let index=0;index<5;index++)assert.equal((await f.auth.authenticate('alice.agent','incorrect')).ok,false);const before=f.state.writes;assert.equal((await f.auth.authenticate('alice.agent',OLD)).retryAfter,30);assert.equal(f.state.writes,before);const other=f.again();assert.equal((await other.authenticate('alice.agent',OLD)).retryAfter,30);f.state.time+=30000;assert.equal((await f.auth.authenticate('alice.agent',OLD)).ok,true);assert.equal(JSON.parse(f.disk.get(KEY)).accounts.agent1.attempts.failures,0);
});
test('new passwords require Unicode uppercase, lowercase, decimal digit and punctuation or symbol in 15 to 128 NFC characters',()=>{
  for(const password of ['Cinq lanternes ! près du grand fleuve 47','  Une longue phrase avec des espaces 47!  ','Σμίλη éclaire la vallée ٣!','ǅevelopper un chemin paisible 47!'])assert.equal(passwordPolicy(password).valid,true,password);
  for(const [password,key]of [['sept nuages traversent la vallée 47!','upper'],['SEPT NUAGES TRAVERSENT LA VALLÉE 47!','lower'],['Sept nuages traversent la vallée !','number'],['Sept nuages traversent la vallée 47','symbol'],['Éclaircir la rivière et ses îles 47','symbol'],['Sept nuages traversent la vallée 47 \u00a0','symbol']]){const result=passwordPolicy(password);assert.equal(result.valid,false,password);assert.equal(result.checks.find(check=>check.key===key).passed,false);}
  assert.equal(passwordPolicy('Sept nuages traversent la vallée 47 🌙').valid,true);assert.equal(passwordPolicy('Sept nuages traversent la vallée Ⅻ!').checks.find(check=>check.key==='number').passed,false);
  assert.equal(passwordPolicy('é'.repeat(14)+'p').length,15);assert.equal(passwordPolicy('e\u0301'.repeat(14)+'p').length,15);assert.equal(passwordPolicy('Ab7!cDe9?fGh3$k').valid,true);assert.equal(passwordPolicy('Ab7!cDe9?fGh3$').valid,false);const long=Array.from({length:124},(_,i)=>String.fromCodePoint(0x4e00+i)).join('')+'Aa7!';assert.equal(passwordPolicy(long).length,128);assert.equal(passwordPolicy(long).valid,true);assert.equal(passwordPolicy(long+'x').valid,false);assert.equal(passwordPolicy(long+'x').checks.find(check=>check.key==='symbol').passed,true);assert.equal(passwordPolicy(long+'x').checks.find(check=>check.key==='unicode').passed,true);assert.equal(passwordPolicy('\ud800'.repeat(15)).valid,false);
});
test('the checker rejects contextual defaults, repeated chunks and known sequences without banning words inside unique phrases',()=>{
  const user={u:'alice.agent',name:'Alice Exemple'};for(const value of ['Alice202620262026','AliceAgent20262026','DANTIC202620262026','soleilsoleilsoleil','aaaaaaaaaaaaaaa','azertyazertyazerty','12345678901234567890','Abcdefghijklmnop','Administrator123!'])assert.equal(passwordPolicy(value,user).valid,false,value);assert.equal(passwordPolicy('Alice marche près du fleuve sous 47 lanternes !',user).valid,true);assert.equal(passwordPolicy('').score,0);assert.equal(passwordPolicy('').reasons.length,1);
  for(const value of ['Soleilsoleilsoleil47!','Abcdefghijklmnop47!','Trois !!! nuages au fleuve 47'])assert.equal(passwordPolicy(value).checks.find(check=>check.key==='repeat').passed,false,value);
});

test('the checker rejects C0/DEL controls and complete predictable leet variants without banning passphrase words',()=>{
  for(const code of [...Array.from({length:32},(_,index)=>index),127]){
    const result=passwordPolicy('Des lanternes '+String.fromCharCode(code)+' accompagnent la rivière tranquille');
    assert.equal(result.valid,false,'control '+code);assert.ok(result.reasons.some(reason=>reason.includes('contrôle')));
  }
  for(const value of ['P@ssw0rd123456789','P@$$w0rd123456789!','Adm1n123456789012345','Adm!n123456789012345','B1env3nue123456789','D@nt1c123456789012345'])assert.equal(passwordPolicy(value).valid,false,value);
  for(const value of ['Les mots password et admin restent dans cette phrase 47!','Un ciel p@ssw0rd accompagne notre longue promenade 47','  Des lanternes éclairent la rivière paisible 47 🌙  '])assert.equal(passwordPolicy(value).valid,true,value);
});

test('a demo marker requires the exact account seed, initial credential version and no change timestamp',async()=>{
  const valid=fixture();await signIn(valid);const base=JSON.parse(valid.disk.get(KEY));
  for(const mutate of [record=>{record.credential.salt=SEEDS[1].salt;},record=>{record.credential.verifier=SEEDS[1].verifier;},record=>{record.credential.iterations=ITERATIONS+1;},record=>{record.credentialVersion=2;},record=>{record.changedAt=NOW;}]){
    const altered=clone(base);mutate(altered.accounts.agent1);const raw=JSON.stringify(altered),f=fixture({disk:new Map([[KEY,raw]])});
    assert.equal(f.auth.status().readonly,true);assert.equal(f.auth.canUseDemo('agent1'),false);assert.equal(f.auth.canUseDemo('sec1'),false);
    assert.equal((await f.auth.authenticate('alice.agent',OLD)).ok,false);assert.equal(f.disk.get(KEY),raw);assert.equal(f.state.writes,0);
  }
  const tampered=clone(base);tampered.accounts.agent1.credential.verifier=SEEDS[1].verifier;const raw=JSON.stringify(tampered),writes=valid.state.writes;valid.disk.set(KEY,raw);
  assert.equal(valid.auth.reload().ok,false);assert.equal(valid.auth.isSessionValid(),false);assert.equal(valid.state.invalidated[0].reason,'storage');assert.equal(valid.disk.get(KEY),raw);assert.equal(valid.state.writes,writes);
});

test('rejected control characters and common leet passwords cannot alter credentials or the active session',async()=>{
  const f=fixture();await signIn(f);const raw=f.disk.get(KEY),session=f.sessions.get(SESSION_KEY),writes=f.state.writes;
  for(const next of ['P@ssw0rd123456789','Adm1n123456789012345','Des lanternes\naccompagnent notre longue promenade']){
    const result=await f.auth.changePassword({currentPassword:OLD,newPassword:next,confirmation:next});
    assert.equal(result.code,'policy');assert.equal(f.disk.get(KEY),raw);assert.equal(f.sessions.get(SESSION_KEY),session);assert.equal(f.state.writes,writes);assert.equal(f.auth.isSessionValid(),true);
  }
});
test('password changes renew the current session and invalidate only other sessions of the same account',async()=>{
  const f=fixture();await signIn(f);const other=fixture({disk:f.disk,accounts:f.accounts});await signIn(other);const second=fixture({disk:f.disk,accounts:f.accounts});await signIn(second,'sec1');const nonce=JSON.parse(f.sessions.get(SESSION_KEY)).nonce;
  const result=await f.auth.changePassword({currentPassword:OLD,newPassword:NEW,confirmation:NEW});assert.equal(result.ok,true);assert.equal(f.auth.isSessionValid('agent1'),true);assert.notEqual(JSON.parse(f.sessions.get(SESSION_KEY)).nonce,nonce);assert.equal(f.auth.getAccount().credentialVersion,2);assert.equal(f.auth.getAccount().hasCustomPassword,true);assert.equal(f.auth.canUseDemo('agent1'),false);assert.equal(f.auth.canUseDemo('sec1'),true);assert.equal(other.auth.reload().ok,true);assert.equal(other.auth.isSessionValid(),false);assert.equal(other.state.invalidated[0].reason,'credentials-changed');assert.equal(second.auth.reload().ok,true);assert.equal(second.auth.isSessionValid('sec1'),true);
  const stored=JSON.parse(f.disk.get(KEY));assert.equal(stored.accounts.agent1.credential.iterations,600000);assert.notEqual(stored.accounts.agent1.credential.salt,SEEDS[0].salt);assert.equal(f.disk.get(KEY).includes(NEW),false);const login=fixture({disk:f.disk,accounts:f.accounts});assert.equal((await signIn(login,'agent1',OLD)).ok,false);assert.equal((await signIn(login,'agent1',NEW)).ok,true);
});
test('old password, confirmation, policy and current-password reuse are all verified',async()=>{
  const f=fixture();await signIn(f);const raw=f.disk.get(KEY);assert.equal((await f.auth.changePassword({currentPassword:OLD,newPassword:'short',confirmation:'short'})).code,'policy');assert.equal((await f.auth.changePassword({currentPassword:OLD,newPassword:NEW,confirmation:SECOND})).code,'confirmation');assert.equal((await f.auth.changePassword({currentPassword:OLD,newPassword:OLD,confirmation:OLD})).code,'policy');assert.equal(f.disk.get(KEY),raw);assert.equal((await f.auth.changePassword({currentPassword:'incorrect',newPassword:NEW,confirmation:NEW})).ok,false);assert.equal(f.auth.isSessionValid(),true);assert.equal(f.auth.getAccount().hasCustomPassword,false);assert.equal((await f.auth.changePassword({currentPassword:OLD,newPassword:NEW,confirmation:NEW})).ok,true);assert.equal((await f.auth.changePassword({currentPassword:NEW,newPassword:NEW,confirmation:NEW})).code,'reuse');
});
test('new Unicode passwords use NFC consistently and preserve significant leading and trailing spaces',async()=>{
  const f=fixture();await signIn(f);const password='  Une rivière 47! à préserver dans la vallée  ',decomposed=password.normalize('NFD');assert.equal((await f.auth.changePassword({currentPassword:OLD,newPassword:password,confirmation:decomposed})).ok,true);f.auth.logout();f.state.user=null;assert.equal((await signIn(f,'agent1',password.trim())).ok,false);assert.equal((await signIn(f,'agent1',decomposed)).ok,true);
});
test('a previously personalized password remains authenticatable when it lacks the new creation requirements',async()=>{
  const f=fixture();await signIn(f);const historical=JSON.parse(f.disk.get(KEY));Object.assign(historical.accounts.agent1,{mode:'custom',credentialVersion:2,changedAt:NOW,credential:{algorithm:'PBKDF2-SHA256',salt:SEEDS[1].salt,verifier:SEEDS[1].verifier,iterations:ITERATIONS}});const raw=JSON.stringify(historical),g=fixture({disk:new Map([[KEY,raw]]),accounts:f.accounts});
  assert.equal(passwordPolicy(OLD).valid,false);assert.equal((await signIn(g,'agent1',OLD)).ok,true);assert.equal(g.auth.getAccount().hasCustomPassword,true);assert.equal(g.auth.canUseDemo('agent1'),false);assert.equal((await g.auth.changePassword({currentPassword:OLD,newPassword:'Une autre phrase sans nombre ni ponctuation',confirmation:'Une autre phrase sans nombre ni ponctuation'})).code,'policy');assert.equal(g.auth.getAccount().credentialVersion,2);assert.equal((await g.auth.changePassword({currentPassword:OLD,newPassword:NEW,confirmation:NEW})).ok,true);assert.equal(g.auth.getAccount().credentialVersion,3);
});
test('composition metadata is explicit, internally consistent and never echoes a candidate or identity',()=>{
  const value='Sept nuages traversent 47 collines !',result=passwordPolicy(value,{u:'account.private',name:'Personne Privée'});assert.equal(result.total,9);assert.equal(result.passed,9);assert.equal(result.percent,100);assert.equal(result.score,4);assert.equal(result.valid,true);assert.ok(result.checks.every(check=>check.passed));assert.equal(new Set(result.checks.map(check=>check.key)).size,9);assert.doesNotMatch(JSON.stringify(result),/Sept nuages|Personne Privée|account\.private/);
  const incomplete=passwordPolicy('Une rivière tranquille traverse la vallée');assert.equal(incomplete.valid,false);assert.ok(incomplete.percent<100);assert.ok(incomplete.reasons.some(reason=>reason.includes('chiffre')));assert.ok(incomplete.reasons.some(reason=>reason.includes('symbole')));assert.equal(passwordPolicy('').percent,0);
});
test('preferences are isolated by account and do not change session versions or invalidate other tabs',async()=>{
  const f=fixture();await signIn(f);const tab=fixture({disk:f.disk,accounts:f.accounts});await signIn(tab);const nonce=f.sessions.get(SESSION_KEY);assert.equal(f.auth.savePreferences({theme:'dark',density:'comfortable',homeModule:'office',reduceMotion:true}).ok,true);assert.equal(f.sessions.get(SESSION_KEY),nonce);assert.equal(f.auth.getAccount().credentialVersion,1);assert.equal(tab.auth.reload().ok,true);assert.equal(tab.auth.isSessionValid(),true);assert.equal(tab.state.invalidated.length,0);assert.deepEqual(tab.auth.getPreferences(),{theme:'dark',density:'comfortable',homeModule:'office',reduceMotion:true});assert.equal(f.auth.savePreferences({homeModule:'finance'}).ok,false);assert.equal(f.auth.savePreferences({role:'dir'}).ok,false);assert.equal(f.auth.savePreferences({theme:'burning'}).ok,false);assert.equal(f.auth.savePreferences({reduceMotion:'yes'}).ok,false);
  f.auth.logout();f.state.user=null;await signIn(f,'sec1');assert.deepEqual(f.auth.getPreferences(),DEFAULT_PREFERENCES);assert.equal(f.auth.savePreferences({homeModule:'finance'}).ok,true);
});
test('quota failure rolls back credentials, preserves the current session and allows retry',async()=>{
  const f=fixture();await signIn(f);const raw=f.disk.get(KEY),session=f.sessions.get(SESSION_KEY);f.state.failWrite=true;const result=await f.auth.changePassword({currentPassword:OLD,newPassword:NEW,confirmation:NEW});assert.equal(result.ok,false);assert.equal(f.disk.get(KEY),raw);assert.equal(f.sessions.get(SESSION_KEY),session);assert.equal(f.auth.isSessionValid(),true);f.state.failWrite=false;assert.equal((await f.auth.changePassword({currentPassword:OLD,newPassword:NEW,confirmation:NEW})).ok,true);
});
test('a session renewal failure compensates the credential write without reporting password-change success',async()=>{
  const f=fixture();await signIn(f);const raw=f.disk.get(KEY),session=f.sessions.get(SESSION_KEY);f.state.failSession=true;const result=await f.auth.changePassword({currentPassword:OLD,newPassword:NEW,confirmation:NEW});assert.equal(result.ok,false);assert.match(result.message,/annulé/);assert.equal(f.disk.get(KEY),raw);assert.equal(f.sessions.get(SESSION_KEY),session);assert.equal(f.auth.isSessionValid(),true);assert.equal(f.auth.getAccount().hasCustomPassword,false);
});
test('a login without durable session storage fails closed',async()=>{
  const f=fixture();f.state.failSession=true;const result=await f.auth.authenticate('alice.agent',OLD);assert.equal(result.ok,false);assert.equal(f.auth.isSessionValid(),false);assert.equal(f.sessions.has(SESSION_KEY),false);assert.equal(f.disk.has(KEY),false);
});
test('a concurrent preference save during PBKDF2 causes a conflict instead of overwriting fields',async()=>{
  const gate=gatedCrypto(),f=fixture({crypto:gate.crypto});await signIn(f);gate.block();const pending=f.auth.changePassword({currentPassword:OLD,newPassword:NEW,confirmation:NEW});await gate.entered;assert.equal(f.auth.savePreferences({theme:'dark'}).ok,true);gate.release();const result=await pending;assert.equal(result.ok,false);assert.equal(result.conflict,true);assert.equal(f.auth.getAccount().hasCustomPassword,false);assert.equal(f.auth.getPreferences().theme,'dark');
});
test('corrupt or missing account records never fall back to public demo credentials',async()=>{
  const valid=fixture();await signIn(valid);const base=JSON.parse(valid.disk.get(KEY)),bad=[];bad.push('{broken','null');for(const mutate of [data=>{delete data.accounts.agent1;},data=>{data.accounts.agent1.credential.iterations=1;},data=>{data.accounts.agent1.credential.salt='not base64';},data=>{data.accounts.agent1.password=NEW;},data=>{data.accounts.agent1.mode='other';},data=>{data.accounts.agent1.credentialVersion=0;}]){const value=clone(base);mutate(value);bad.push(JSON.stringify(value));}
  for(const raw of bad){const f=fixture({disk:new Map([[KEY,raw]])});assert.equal(f.auth.status().readonly,true);assert.equal(f.auth.canUseDemo('agent1'),false);assert.equal((await f.auth.authenticate('alice.agent',OLD)).ok,false);assert.equal(f.disk.get(KEY),raw);assert.equal(f.state.writes,0);}
});
function clone(value){return JSON.parse(JSON.stringify(value));}
test('storage deletion and read failures invalidate the session while preserving unrelated business and recovery data',async()=>{
  const f=fixture();f.disk.set('siga_registry_v1','business');f.disk.set('siga_update_recovery_v1','draft');await signIn(f);f.disk.delete(KEY);assert.equal(f.auth.reload().ok,false);assert.equal(f.auth.isSessionValid(),false);assert.equal(f.auth.canUseDemo('agent1'),false);assert.equal(f.state.invalidated.length,1);assert.equal(f.disk.get('siga_registry_v1'),'business');assert.equal(f.disk.get('siga_update_recovery_v1'),'draft');assert.equal(f.disk.has(KEY),false);
  const g=fixture();await signIn(g);g.state.failRead=true;assert.equal(g.auth.isSessionValid(),false);assert.equal(g.state.invalidated.length,1);
});
test('legacy raw IDs, invalid sessions, expired sessions and withdrawn accounts cannot restore',async()=>{
  const f=fixture();f.sessions.set('siga_user_v1','agent1');assert.equal(f.auth.restoreSession().ok,false);await signIn(f);const saved=JSON.parse(f.sessions.get(SESSION_KEY));for(const mutate of [session=>{session.credentialVersion=99;},session=>{session.nonce='short';},session=>{session.userId='unknown';},session=>{session.expiresAt=session.issuedAt;},session=>{session.password=NEW;}]){const value=clone(saved);mutate(value);const sessions=new Map([[SESSION_KEY,JSON.stringify(value)]]);assert.equal(f.again({sessionStorage:{getItem:key=>sessions.get(key)??null,setItem:(key,val)=>sessions.set(key,val),removeItem:key=>sessions.delete(key)}}).restoreSession().ok,false);}
  f.state.time+=13*3600000;assert.equal(f.auth.isSessionValid(),false);const g=fixture();await signIn(g);g.accounts[0].active=false;assert.equal(g.auth.isSessionValid(),false);
});
test('logout and cancellation prevent a pending asynchronous login from opening a session',async()=>{
  const gate=gatedCrypto(),f=fixture({crypto:gate.crypto});gate.block();const pending=f.auth.authenticate('alice.agent',OLD);await gate.entered;assert.equal((await f.auth.authenticate('secretariat',OLD)).code,'busy');f.auth.logout();gate.release();assert.equal((await pending).code,'cancelled');assert.equal(f.auth.isSessionValid(),false);assert.equal(f.sessions.has(SESSION_KEY),false);assert.equal(f.disk.has(KEY),false);
});
test('failed login throttling cannot succeed when storage rejects the attempt counter',async()=>{
  const f=fixture();f.state.failWrite=true;const result=await f.auth.authenticate('alice.agent','incorrect');assert.equal(result.ok,false);assert.equal(result.code,'storage');assert.equal(f.sessions.has(SESSION_KEY),false);assert.equal(f.disk.has(KEY),false);
});
test('an unconfirmed password write invalidates the current session and reports uncertainty',async()=>{
  const f=fixture();await signIn(f);f.state.afterWriteReadFail=true;const result=await f.auth.changePassword({currentPassword:OLD,newPassword:NEW,confirmation:NEW});assert.equal(result.ok,false);assert.equal(result.uncertain,true);assert.equal(f.auth.isSessionValid(),false);assert.equal(f.state.invalidated.length,1);assert.equal(f.disk.get(KEY).includes(NEW),false);
});
test('real bundled verifier seeds are structurally compatible without writing or exposing them',()=>{
  const real=require('../assets/account-seeds.js'),accounts=real.map(seed=>({id:seed.id,u:seed.id,name:'Démo',active:true})),disk=new Map();const model=createAuth({storage:{getItem:key=>disk.get(key)??null,setItem:(key,value)=>disk.set(key,value)},sessionStorage:{getItem:()=>null},seedVerifiers:real,getAccounts:()=>accounts,getUser:()=>null,isActive:()=>true,crypto:webcrypto});assert.equal(model.status().ready,true);assert.equal(model.canUseDemo(accounts[0].id),true);assert.equal(model.getAccount(accounts[0].id),null);assert.equal(disk.size,0);
});
