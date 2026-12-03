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

test('SIGA has a stable identity distinct from other same-origin PWAs',()=>{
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

test('all declared PWA shortcuts including attendance keep their scoped offline launch fallback',async()=>{
 const base='https://example.github.io/courierRony/',manifest=JSON.parse(fs.readFileSync(path.join(root,'manifest.webmanifest'),'utf8'));
 assert.ok(manifest.shortcuts.some(shortcut=>new URL(shortcut.url,base).searchParams.get('section')==='attendance'));
 const w=worker({online:false,cached:{[base+'index.html']:new Response('cached app')}});
 for(const shortcut of manifest.shortcuts){const url=new URL(shortcut.url,base);assert.ok(url.href.startsWith(base));assert.equal(await(await dispatchFetch(w,request(url.href,'navigate'))).text(),'cached app',shortcut.name);}
 for(const suffix of ['?section=attendance&token=private','?section=absences','?section=unknown'])assert.equal(await dispatchFetch(w,request(base+suffix,'navigate')),null);
});

test('the public QR reader has its own offline document and never falls back to a signed-in dashboard',async()=>{
 const base='https://example.github.io/courierRony/',w=worker({online:false,cached:{[base+'index.html']:new Response('cached dashboard'),[base+'verify.html']:new Response('cached public reader')}});
 assert.equal(await(await dispatchFetch(w,request(base+'verify.html#s=TOKEN','navigate'))).text(),'cached public reader');
 assert.equal(await dispatchFetch(w,request(base+'verify.html?token=private','navigate')),null);
});

function pwaUI(options={}) {
 const events={},docEvents={},swEvents={},registrationEvents={},messages=[],notices=[],log=[],elements=new Map(),timers=new Map();let nextTimer=0;
 const flags={unsaved:false,dialog:false,reloads:0,reloadAuthorized:false,prompts:0,prepareCalls:0,updateCalls:0,draft:'premier brouillon',backups:[],now:Date.UTC(2026,10,30,12)};
 function element(tag='div') {
  const item={tagName:tag.toUpperCase(),hidden:false,disabled:false,open:false,dataset:{},attributes:{},listeners:{},textContent:'',setAttribute(name,value){this.attributes[name]=value},removeAttribute(name){delete this.attributes[name]},addEventListener(name,fn){this.listeners[name]=fn},focus(){},closest(selector){return this.parentDialog&&selector==='#pwa-update-dialog'?this.parentDialog:null},querySelector(selector){return this.children?.[selector]||null},showModal(){this.open=true;this.shown=(this.shown||0)+1},close(){this.open=false;this.listeners.close?.()}};
  Object.defineProperty(item,'innerHTML',{get(){return this.html||''},set(value){this.html=value;this.children={};for(const selector of ['[data-pwa-update-message]','[data-pwa-update-label]','[data-pwa-update-spinner]','[data-update]','[data-pwa-export]']){const child=element('span');child.parentDialog=this;this.children[selector]=child}this.children['[data-pwa-update-label]'].textContent='Installer la mise à jour';}});
  if(options.native===false)delete item.showModal;
  return item;
 }
 const installButtons=[element('button')],outsideUpdate=element('button'),connection=[element('span')],updateNotice=element('div');
 const scope='https://example.github.io/courierRony/';
 const registration={scope,waiting:options.waiting?{state:options.waitingState||'installed',postMessage:message=>{if(options.postThrows)throw Error('stopped worker');messages.push(message);log.push('activate')}}:null,addEventListener:(name,fn)=>{registrationEvents[name]=fn},update:async()=>{flags.updateCalls++}};
 const navigator={onLine:true,standalone:false};
 if(!options.unsupported)navigator.serviceWorker={controller:(options.waiting||options.controlled)&&!options.initialInstall?{scriptURL:options.controllerURL||scope+'sw.js'}:null,register:async()=>{if(options.denied)throw Error('denied');return registration},ready:Promise.resolve(registration),addEventListener:(name,fn)=>{swEvents[name]=fn}};
 const window={isSecureContext:true,location:{reload:()=>{flags.reloads++;flags.reloadAuthorized=context.PalatinReloadAuthorized===true;log.push('reload')}},matchMedia:()=>({matches:false,addEventListener(){}}),addEventListener:(name,fn)=>{events[name]=fn},dispatchEvent(){},setInterval:()=>1};
 if(options.recovery!==false)window.PalatinRecovery={prepare:()=>{flags.prepareCalls++;log.push('backup:'+flags.draft);flags.backups.push(flags.draft);return options.prepare?options.prepare(flags):{ok:true}}};
 const document={currentScript:{src:scope+'assets/pwa.js'},baseURI:scope,readyState:'loading',visibilityState:'visible',documentElement:{dataset:{}},activeElement:null,body:{append:item=>{elements.set('#'+item.id,item)}},createElement:element,querySelectorAll:selector=>selector.includes('data-install')?installButtons:selector.includes('data-update')?[outsideUpdate,...elements.has('#pwa-update-dialog')?[elements.get('#pwa-update-dialog').querySelector('[data-update]')]:[]]:selector.includes('data-connection-status')?connection:[],querySelector:selector=>selector==='#pwa-update-notice'?updateNotice:elements.get(selector)||(selector.includes('#modal')&&flags.dialog?{}:null),addEventListener:(name,fn)=>{docEvents[name]=fn}};
 const context={console,URL,navigator,window,document,Date:class extends Date{static now(){return flags.now}},setTimeout:(fn,ms)=>{const id=++nextTimer;timers.set(id,{fn,ms});return id},clearTimeout:id=>timers.delete(id),CustomEvent:class{constructor(type,settings){this.type=type;this.detail=settings.detail}},toast:message=>notices.push(message),hasUnsaved:()=>flags.unsaved};
 vm.createContext(context);vm.runInContext(fs.readFileSync(path.join(root,'assets/pwa.js'),'utf8'),context);
 return {api:window.CourierPWA,events,docEvents,swEvents,messages,notices,flags,log,installButtons,outsideUpdate,connection,updateNotice,registration,registrationEvents,navigator,window,document,options,timers,get dialog(){return elements.get('#pwa-update-dialog')},runTimeout(ms){const item=[...timers].find(([,timer])=>timer.ms===ms);assert.ok(item,'missing '+ms+'ms timer');timers.delete(item[0]);item[1].fn()}};
}
const flush=async()=>{for(let i=0;i<8;i++)await Promise.resolve()};

test('installation is offered only after browser eligibility and prompt is consumed once',async()=>{
 const p=pwaUI();assert.equal(p.installButtons[0].hidden,true);assert.equal(await p.api.install(),false);
 let prevented=0,prompted=0;
 p.events.beforeinstallprompt({preventDefault(){prevented++},prompt:async()=>{prompted++},userChoice:Promise.resolve({outcome:'accepted'})});
 assert.equal(prevented,1);assert.equal(p.installButtons[0].hidden,false);assert.equal(await p.api.install(),true);assert.equal(prompted,1);assert.equal(await p.api.install(),false);
 p.events.appinstalled();assert.equal(p.api.getState().installed,true);assert.equal(p.installButtons[0].hidden,true);
});

test('an available update opens a mandatory native dialog without Escape or backdrop dismissal',async()=>{
 const p=pwaUI({waiting:true});await p.events.load();assert.equal(p.api.getState().updateAvailable,true);assert.equal(p.dialog.open,true);assert.equal(p.updateNotice.hidden,true);assert.equal(p.outsideUpdate.hidden,true);assert.equal(p.dialog.attributes.closedby,'none');
 assert.ok(!/Plus tard|data-pwa-close|Annuler/.test(p.dialog.innerHTML));
 for(const name of ['cancel','keydown','click']){let prevented=false,stopped=false;const event={key:'Escape',target:p.dialog,preventDefault(){prevented=true},stopPropagation(){stopped=true}};p.dialog.listeners[name](event);assert.equal(prevented,true);assert.equal(stopped,true);assert.equal(p.dialog.open,true)}
 p.dialog.close();await flush();assert.equal(p.dialog.open,true,'another close handler cannot silently dismiss a pending update');
});

test('first installation and already active workers never appear as a new update',async()=>{
 const first=pwaUI({waiting:true,initialInstall:true});await first.events.load();assert.equal(first.api.getState().updateAvailable,false);assert.equal(first.dialog,undefined);assert.equal(await first.api.update(),false);assert.equal(first.messages.length,0);
 first.navigator.serviceWorker.controller={};first.registration.waiting.state='activated';await first.swEvents.controllerchange();assert.equal(first.api.getState().updateAvailable,false);assert.equal(first.dialog,undefined);
 const active=pwaUI({waiting:true,waitingState:'activated'});await active.events.load();assert.equal(active.api.getState().updateAvailable,false);
 const foreign=pwaUI({waiting:true,controllerURL:'https://example.github.io/another-app/sw.js'});await foreign.events.load();assert.equal(foreign.api.getState().updateAvailable,false,'another app controller is not a previous Palatin installation');
 const removed=pwaUI({controlled:true});await removed.events.load();removed.navigator.serviceWorker.controller=null;await removed.swEvents.controllerchange();assert.equal(removed.api.getState().updateAvailable,false,'removing a controller is not a new version');
});

test('backup failure leaves the mandatory window and editor untouched with a retry option',async()=>{
 let exported=0;const options={waiting:true,prepare:()=>({ok:false,message:'Stockage plein : brouillon conservé.',exportDrafts:()=>{exported++}})};const p=pwaUI(options);await p.events.load();p.flags.unsaved=true;p.flags.dialog=true;
 assert.equal(await p.api.update(),false);assert.equal(p.flags.reloads,0);assert.equal(p.messages.length,0);assert.equal(p.flags.draft,'premier brouillon');assert.equal(p.dialog.open,true);assert.equal(p.api.getState().updateBusy,false);assert.match(p.api.getState().updateError,/Stockage plein/);assert.equal(p.dialog.querySelector('[data-pwa-export]').hidden,false);
 options.prepare=()=>({ok:true});assert.equal(await p.api.update(),true);assert.equal(p.messages.length,1);assert.equal(p.flags.reloads,0);
});

test('update backs up before activation and again after any edits made while activation runs',async()=>{
 const p=pwaUI({waiting:true});await p.events.load();p.flags.unsaved=true;p.flags.dialog=true;
 assert.equal(await p.api.update(),true);assert.equal(p.api.getState().updateBusy,true);assert.equal(p.dialog.querySelector('[data-update]').disabled,true);assert.equal(p.messages[0].type,'COURIER_RONY_ACTIVATE_UPDATE');assert.equal(p.flags.reloads,0);
 p.flags.draft='modification pendant installation';await p.swEvents.controllerchange();
 assert.deepEqual(p.flags.backups,['premier brouillon','modification pendant installation']);assert.deepEqual(p.log,['backup:premier brouillon','activate','backup:modification pendant installation','reload']);assert.equal(p.flags.reloads,1);assert.equal(p.flags.reloadAuthorized,true);
});

test('a failed second backup prevents reload and retries safely after the worker already activated',async()=>{
 const options={waiting:true,prepare:flags=>flags.prepareCalls===2?{ok:false,message:'Deuxième sauvegarde refusée.'}:{ok:true}};const p=pwaUI(options);await p.events.load();await p.api.update();p.flags.draft='travail plus récent';await p.swEvents.controllerchange();
 assert.equal(p.flags.reloads,0);assert.equal(p.dialog.open,true);assert.equal(p.api.getState().updateBusy,false);assert.match(p.api.getState().updateError,/Deuxième/);assert.equal(p.messages.length,1);
 assert.equal(await p.api.update(),true);assert.equal(p.flags.reloads,1);assert.equal(p.messages.length,1,'activated worker is not sent another activation');assert.equal(p.flags.backups.at(-1),'travail plus récent');
});

test('without recovery support unsaved work or another dialog still blocks reload',async()=>{
 const p=pwaUI({waiting:true,recovery:false});await p.events.load();p.flags.unsaved=true;assert.equal(await p.api.update(),false);assert.equal(p.messages.length,0);
 p.flags.unsaved=false;p.flags.dialog=true;assert.equal(await p.api.update(),false);p.flags.dialog=false;assert.equal(await p.api.update(),true);
 p.flags.unsaved=true;await p.swEvents.controllerchange();assert.equal(p.flags.reloads,0);p.flags.unsaved=false;assert.equal(await p.api.update(),true);assert.equal(p.flags.reloads,1);
});

test('activation timeout keeps the mandatory window usable and never discards the backup',async()=>{
 const p=pwaUI({waiting:true});await p.events.load();await p.api.update();p.runTimeout(10000);assert.equal(p.api.getState().updateBusy,false);assert.match(p.api.getState().updateError,/temps/);assert.equal(p.dialog.open,true);assert.equal(p.flags.reloads,0);
 await p.api.update();assert.equal(p.messages.length,2);await p.swEvents.controllerchange();assert.equal(p.flags.reloads,1);
});

test('backup timeout cannot activate the worker even if a late backup resolves',async()=>{
 let finish;const p=pwaUI({waiting:true,prepare:()=>new Promise(resolve=>{finish=resolve})});await p.events.load();const task=p.api.update();await flush();p.runTimeout(10000);assert.equal(await task,false);assert.equal(p.messages.length,0);assert.equal(p.flags.reloads,0);assert.equal(p.dialog.open,true);finish({ok:true});await flush();assert.equal(p.messages.length,0);
});

test('an update activated in another tab asks for a protected reload rather than silently reloading',async()=>{
 const p=pwaUI({controlled:true});await p.events.load();assert.equal(p.api.getState().updateAvailable,false);await p.swEvents.controllerchange();assert.equal(p.api.getState().updateAvailable,true);assert.equal(p.dialog.open,true);assert.equal(p.flags.reloads,0);await p.api.update();assert.equal(p.flags.reloads,1);assert.equal(p.messages.length,0);
});

test('update checks respect online visibility and the ten-minute throttle',async()=>{
 const p=pwaUI({controlled:true});await p.events.load();p.events.online();assert.equal(p.flags.updateCalls,0);p.flags.now+=600001;p.document.visibilityState='hidden';await p.api.checkForUpdate();assert.equal(p.flags.updateCalls,0);p.document.visibilityState='visible';await p.api.checkForUpdate();assert.equal(p.flags.updateCalls,1);p.events.online();assert.equal(p.flags.updateCalls,1);
});

test('worker denial and browsers without native update dialogs keep their fallback usable',async()=>{
 for(const options of [{denied:true},{unsupported:true}]){const p=pwaUI(options);await p.events.load();assert.equal(p.api.getState().offlineReady,false);assert.equal(p.flags.reloads,0);p.events.offline();assert.equal(p.connection[0].textContent,'Hors ligne');p.events.online();assert.equal(p.connection[0].textContent,'En ligne')}
 const fallback=pwaUI({waiting:true,native:false});await fallback.events.load();assert.equal(fallback.updateNotice.hidden,false);assert.equal(fallback.outsideUpdate.hidden,false);assert.equal(fallback.dialog.hidden,true);
});
