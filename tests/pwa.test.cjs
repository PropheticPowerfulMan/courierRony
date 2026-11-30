const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const root=path.resolve(__dirname,'..');
const workerSource=fs.readFileSync(path.join(root,'sw.js'),'utf8');
function worker(options={}){
 const listeners={},deleted=[],requests=[],matched=[];
 let claimed=0,skipped=0;
 const context={URL,Request,Response,Set,Promise,console,
  self:{location:{href:'https://example.github.io/courierRony/sw.js'},clients:{claim:async()=>{claimed++}},skipWaiting:()=>{skipped++},addEventListener:(name,callback)=>{listeners[name]=callback}},
  caches:{open:async()=>({addAll:async list=>{requests.push(...list);if(options.installFails)throw Error('offline')}}),keys:async()=>options.names||[],delete:async name=>{deleted.push(name);return true},match:async(url,config)=>{matched.push({url,config});return options.cached?.[url]?.clone()}},
  fetch:async()=>{if(options.online===false)throw Error('offline');return new Response('network',{status:200})}
 };
 vm.createContext(context);vm.runInContext(workerSource,context);
 return {listeners,deleted,requests,matched,context,get claimed(){return claimed},get skipped(){return skipped},value:expression=>vm.runInContext(expression,context)};
}
async function lifetime(callback){let task;callback({waitUntil:promise=>{task=promise}});await task}
function request(url,mode='cors',method='GET'){return {url,mode,method}}
async function dispatchFetch(instance,req){let result;instance.listeners.fetch({request:req,respondWith:promise=>{result=promise}});return result?await result:null}

test('Palatin has a stable identity distinct from other same-origin PWAs',()=>{
 const manifest=JSON.parse(fs.readFileSync(path.join(root,'manifest.webmanifest'),'utf8'));
 const manifestURL='https://example.github.io/courierRony/manifest.webmanifest';
 const start=new URL(manifest.start_url,manifestURL),scope=new URL(manifest.scope,manifestURL),id=new URL(manifest.id,start.origin);
 assert.equal(id.href,'https://example.github.io/courierRony/');
 assert.equal(scope.href,'https://example.github.io/courierRony/');assert.ok(start.href.startsWith(scope.href));
 assert.equal(manifest.display,'standalone');assert.equal(manifest.prefer_related_applications,false);
 for(const icon of manifest.icons){const file=path.join(root,icon.src);assert.ok(fs.existsSync(file),icon.src);if(icon.type==='image/png'){const image=fs.readFileSync(file);const [width,height]=icon.sizes.split('x').map(Number);assert.equal(image.readUInt32BE(16),width);assert.equal(image.readUInt32BE(20),height)}}
 assert.ok(manifest.icons.some(icon=>icon.purpose==='maskable'&&icon.sizes==='512x512'));
});

test('offline installation precaches only its complete application shell and waits before replacing a version',async()=>{
 const w=worker();await lifetime(w.listeners.install);
 assert.ok(w.requests.length>=20);assert.equal(w.skipped,0);
 for(const req of w.requests){assert.ok(req.url.startsWith('https://example.github.io/courierRony/'));assert.equal(req.cache,'reload');const file=new URL(req.url).pathname.replace('/courierRony/','');assert.ok(fs.existsSync(path.join(root,file)),file)}
 const unavailable=worker({installFails:true});await assert.rejects(lifetime(unavailable.listeners.install),/offline/);assert.equal(unavailable.skipped,0);
});

test('activation never removes another application cache',async()=>{
 const current=worker().value('CACHE_NAME');
 const w=worker({names:['unrelated-pwa-shell-v2','courier-rony-shell-old',current,'other-documents']});
 await lifetime(w.listeners.activate);
 assert.deepEqual(w.deleted,['courier-rony-shell-old']);assert.equal(w.claimed,1);
});

test('offline fetch fallback is limited to exact local shell assets and launch navigations',async()=>{
 const base='https://example.github.io/courierRony/';
 const w=worker({online:false,cached:{[base+'index.html']:new Response('cached app'),[base+'assets/pwa.js']:new Response('cached script')}});
 assert.equal(await(await dispatchFetch(w,request(base+'?source=courier-rony-pwa','navigate'))).text(),'cached app');
 assert.equal(await(await dispatchFetch(w,request(base+'assets/pwa.js'))).text(),'cached script');
 for(const req of [request('https://example.github.io/another-app/','navigate'),request('https://external.example/asset.js'),request(base+'private-data.json'),request(base+'?token=private','navigate'),request(base+'assets/pwa.js?private=1'),request(base+'index.html','navigate','POST')])assert.equal(await dispatchFetch(w,req),null,req.url);
 assert.ok(w.matched.every(match=>match.config.cacheName.startsWith('courier-rony-')));
});

test('a waiting update activates only after an explicit message from this app scope',()=>{
 const w=worker();const type={type:'COURIER_RONY_ACTIVATE_UPDATE'};
 w.listeners.message({data:type,source:{url:'https://example.github.io/another-app/'}});
 w.listeners.message({data:type,source:{url:'https://external.example/courierRony/'}});
 w.listeners.message({data:{type:'SOMETHING_ELSE'},source:{url:'https://example.github.io/courierRony/'}});assert.equal(w.skipped,0);
 w.listeners.message({data:type,source:{url:'https://example.github.io/courierRony/?source=courier-rony-pwa'}});assert.equal(w.skipped,1);
});

function pwaUI(options={}) {
 const events={},swEvents={},messages=[],notices=[],installButtons=[{hidden:true,disabled:false}],updateButtons=[{hidden:true}],connection=[{dataset:{}}],updateNotice={hidden:true};
 const flags={unsaved:false,dialog:false,reloads:0,prompts:0};
 const scope='https://example.github.io/courierRony/';
 const registration={scope,waiting:options.waiting?{postMessage:message=>messages.push(message)}:null,addEventListener(){},update:async()=>{}};
 const navigator={onLine:true,standalone:false};
 if(!options.unsupported)navigator.serviceWorker={controller:options.waiting&&!options.initialInstall?{}:null,register:async()=>{if(options.denied)throw Error('denied');return registration},ready:Promise.resolve(registration),addEventListener:(name,fn)=>{swEvents[name]=fn}};
 const window={isSecureContext:true,location:{reload:()=>{flags.reloads++}},matchMedia:()=>({matches:false,addEventListener(){}}),addEventListener:(name,fn)=>{events[name]=fn},dispatchEvent(){}};
 const document={currentScript:{src:scope+'assets/pwa.js'},baseURI:scope,readyState:'loading',documentElement:{dataset:{}},querySelectorAll:selector=>selector.includes('data-install')?installButtons:selector.includes('data-update')?updateButtons:selector.includes('data-connection-status')?connection:[],querySelector:selector=>selector==='#pwa-update-notice'?updateNotice:selector.includes('#modal')&&flags.dialog?{}:null,addEventListener(){}};
 const context={console,URL,navigator,window,document,CustomEvent:class{constructor(type,options){this.type=type;this.detail=options.detail}},toast:message=>notices.push(message),hasUnsaved:()=>flags.unsaved};
 vm.createContext(context);vm.runInContext(fs.readFileSync(path.join(root,'assets/pwa.js'),'utf8'),context);
 return {api:window.CourierPWA,events,swEvents,messages,notices,flags,installButtons,updateButtons,connection,updateNotice,registration};
}

test('installation is offered only after browser eligibility and prompt is consumed once',async()=>{
 const p=pwaUI();assert.equal(p.installButtons[0].hidden,true);assert.equal(await p.api.install(),false);
 let prevented=0,prompted=0;
 p.events.beforeinstallprompt({preventDefault(){prevented++},prompt:async()=>{prompted++},userChoice:Promise.resolve({outcome:'accepted'})});
 assert.equal(prevented,1);assert.equal(p.installButtons[0].hidden,false);assert.equal(await p.api.install(),true);assert.equal(prompted,1);assert.equal(await p.api.install(),false);
 p.events.appinstalled();assert.equal(p.api.getState().installed,true);assert.equal(p.installButtons[0].hidden,true);
});

test('updates never reload an unsaved editor or an open signature dialog',async()=>{
 const p=pwaUI({waiting:true});await p.events.load();
 assert.equal(p.updateNotice.hidden,false);assert.equal(p.updateButtons[0].hidden,false);
 p.swEvents.controllerchange();assert.equal(p.flags.reloads,0,'unrequested controller change must not reload');
 p.flags.unsaved=true;assert.equal(p.api.update(),false);assert.equal(p.messages.length,0);
 p.flags.unsaved=false;p.flags.dialog=true;assert.equal(p.api.update(),false);assert.equal(p.messages.length,0);
 p.flags.dialog=false;assert.equal(p.api.update(),true);assert.equal(p.messages[0].type,'COURIER_RONY_ACTIVATE_UPDATE');
 p.flags.unsaved=true;p.swEvents.controllerchange();assert.equal(p.flags.reloads,0,'new edits made while worker activates remain protected');
 p.flags.unsaved=false;assert.equal(p.api.update(),true);assert.equal(p.flags.reloads,1);
});

test('service worker denial and unsupported browsers leave the page usable',async()=>{
 for(const options of [{denied:true},{unsupported:true}]){const p=pwaUI(options);await p.events.load();assert.equal(p.api.getState().offlineReady,false);assert.equal(p.flags.reloads,0);assert.equal(p.installButtons[0].hidden,true);p.events.offline();assert.equal(p.connection[0].textContent,'Hors ligne');p.events.online();assert.equal(p.connection[0].textContent,'En ligne')}
});


test('first installation never appears as an update to an existing app',async()=>{
 const p=pwaUI({waiting:true,initialInstall:true});await p.events.load();
 assert.equal(p.api.getState().updateAvailable,false);assert.equal(p.updateNotice.hidden,true);assert.equal(p.api.update(),false);assert.equal(p.messages.length,0);
});
