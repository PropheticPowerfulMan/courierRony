'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {createHash}=require('node:crypto');
const {IDS,validateTrainingCatalog,inspectPDF,checkServiceWorker}=require('../scripts/training-check.cjs');
const {createTraining,validateCatalog,formatBytes,normalizeQuery}=require('../assets/training.js');
const catalog=JSON.parse(fs.readFileSync(path.join(__dirname,'../assets/docs/training/catalog.json'),'utf8'));
const sw=()=>fs.readFileSync(path.join(__dirname,'../sw.js'),'utf8');
const clone=value=>structuredClone(value);
const deferred=()=>{let resolve,reject;const promise=new Promise((a,b)=>{resolve=a;reject=b;});return{promise,resolve,reject};};
const settle=async()=>{for(let i=0;i<15;i++)await new Promise(resolve=>setImmediate(resolve));};
function fixture(options={}){
 const state={user:{id:'agent1',role:'agent'},active:true,module:'training',html:'',fetches:[],imports:0,documents:[],pages:[],renders:[],notices:[],destroyed:0,proxyDestroyed:0,cleaned:0,cancelled:0,...options.state};
 const handlers={},nodes=new Map();let api;
 const document={activeElement:null,querySelector:selector=>nodes.get(selector)||null,addEventListener(type,handler){handlers[type]=handler;}};
 function node(extra={}){return{id:'',value:'',hidden:false,disabled:false,style:{},dataset:{},attributes:{},textContent:'',innerHTML:'',clientWidth:900,setAttribute(k,v){this.attributes[k]=String(v);},removeAttribute(k){delete this.attributes[k];},querySelector:()=>null,querySelectorAll:()=>[],focus(){document.activeElement=this;},...extra};}
 for(const id of ['training-reader','training-page-input','training-reader-stage','training-sheet','training-page-links','training-page-text','training-reader-status','training-reader-error','training-contents','training-zoom','training-volumes-results','training-query','training-title'])nodes.set('#'+id,node({id}));
 nodes.set('#training-canvas',node({getContext:()=>({})}));const paragraph=node();nodes.get('#training-reader-error').querySelector=()=>paragraph;
 const proxy={numPages:46,async getPage(number){state.pages.push(number);return{getViewport({scale}){return{width:600*scale,height:800*scale,convertToViewportRectangle:rect=>rect.map(n=>n*scale)};},render(values){state.renders.push(values);return{promise:Promise.resolve(),cancel(){state.cancelled++;}};},getTextContent:async()=>({items:[{str:'<Texte de la page>'}]}),getAnnotations:async()=>[],cleanup(){state.cleaned++;}};},getOutline:async()=>[{title:'Chapitre <demo>',dest:[0]}],destroy(){state.proxyDestroyed++;return Promise.resolve();}};
 const pdfjs={GlobalWorkerOptions:{},getDocument(parameters){state.documents.push(parameters);if(options.getDocument)return options.getDocument(parameters,state,proxy);return{promise:Promise.resolve(proxy),destroy(){state.destroyed++;return Promise.resolve();}};}};
 const env={document,baseURL:'https://example.test/courierRony/',getUser:()=>state.user,isActive:()=>state.active,getModule:()=>state.module,navigate(){if(options.navigate===false)return false;state.module='training';return true;},renderApp(){state.html=api.render();api.afterRender();},fetch:async(url,init)=>{state.fetches.push({url,init});return options.fetch?options.fetch(url,init):{ok:true,json:async()=>clone(options.catalog||catalog)};},loadPDFJS:async()=>{state.imports++;return options.loadPDFJS?options.loadPDFJS(pdfjs):pdfjs;},notify:(message,detail)=>state.notices.push({message,...detail}),devicePixelRatio:()=>4,...options.env};
 api=createTraining(env);
 function action(name){const target=node({dataset:{trainingAction:name},hasAttribute:key=>key==='data-training-action'});target.closest=()=>target;return handlers.click({target,preventDefault(){}});}
 function query(value){const target=nodes.get('#training-query');target.value=value;handlers.input({target});}
 return{api,state,env,document,nodes,handlers,proxy,pdfjs,action,query};
}
test('approved catalog contains the complete 220-page manual and all five distinct volumes',()=>{
 assert.equal(validateTrainingCatalog(catalog),catalog);assert.deepEqual(catalog.documents.map(x=>x.id),IDS);assert.deepEqual(catalog.documents.map(x=>x.pages),[220,62,49,48,46,50]);assert.equal(catalog.documents.reduce((n,x)=>n+x.bytes,0),174818961);assert.equal(catalog.documents[0].sha256,'e989517c805a98053a81fbbea88c869964c6a1c81913619a7eb5dbd588d8670c');
});
test('build and runtime reject missing volumes, duplicate identities, malformed hashes and escaping paths',()=>{
 for(const alter of [x=>x.documents.pop(),x=>{x.documents[1].id=x.documents[0].id;},x=>{x.documents[0].href='../private.pdf';},x=>{x.documents[0].href='https://other.test/manual.pdf';},x=>{x.documents[0].cover='data:image/svg+xml,<svg/>';},x=>{x.documents[0].sha256='bad';},x=>{x.documents[2].volume=4;}]){const value=clone(catalog);alter(value);assert.throws(()=>validateTrainingCatalog(value));assert.throws(()=>validateCatalog(value));}
 assert.equal(normalizeQuery('  DÉCISIONS   du Bureau '),'decisions du bureau');assert.match(formatBytes(84206478),/84,2 Mo/);assert.equal(formatBytes(NaN),'—');
});
test('streaming PDF inspection checks actual signature, bytes and digest',async()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'siga-training-check-')),file=path.join(dir,'sample.pdf'),payload=Buffer.from('%PDF-1.7\n'+'A'.repeat(180000));
 try{fs.writeFileSync(file,payload);assert.deepEqual(await inspectPDF(file),{bytes:payload.length,sha256:createHash('sha256').update(payload).digest('hex'),pdf:true});fs.writeFileSync(file,'Unavailable HTML');assert.equal((await inspectPDF(file)).pdf,false);}finally{fs.unlinkSync(file);fs.rmdirSync(dir);}
});
test('PDF range and navigation requests bypass PWA and no PDF is precached',()=>{
 assert.doesNotThrow(()=>checkServiceWorker(sw(),catalog.documents));const cached=sw().replace(/const SHELL_FILES\s*=\s*\[/,'const SHELL_FILES = ["assets/docs/training/manual.pdf",');assert.throws(()=>checkServiceWorker(cached,catalog.documents),/précach/);
 const intercepted=sw().replace("self.addEventListener('fetch', event => {","self.addEventListener('fetch', event => { if(event.request.url.endsWith('.pdf')){event.respondWith(Response.error());return;}");assert.throws(()=>checkServiceWorker(intercepted,catalog.documents),/intercepter/);
});
test('all four active roles load only light metadata and six native file links',async()=>{
 for(const role of ['agent','sec','hier','dir']){const f=fixture({state:{user:{id:role,role}}});f.api.render();assert.equal(f.state.fetches.length,0);f.api.afterRender();f.api.afterRender();await settle();assert.equal(f.state.fetches.length,1);assert.match(f.state.fetches[0].url,/\/catalog\.json$/);assert.equal(f.state.imports,0);assert.equal(f.state.documents.length,0);assert.equal(f.api.getState().catalogCount,6);const html=f.api.render();assert.equal((html.match(/data-training-open=/g)||[]).length,6);assert.equal((html.match(/data-training-download=/g)||[]).length,6);assert.doesNotMatch(html,/<iframe|blob:|<object|rel="preload"/);assert.equal(f.api.hasUnsaved(),false);}
});
test('missing, inactive, expired and unknown roles cannot fetch metadata or open a PDF',async()=>{
 for(const state of [{user:null},{user:{id:'a',role:'agent',active:false}},{active:false},{user:{id:'a',role:'administrator'}}]){const f=fixture({state});f.api.render();f.api.afterRender();assert.equal(await f.api.open('volume-4'),false);await settle();assert.equal(f.api.getState().authorized,false);assert.equal(f.state.fetches.length,0);assert.equal(f.state.imports,0);assert.equal(f.state.documents.length,0);}
});
test('untrusted labels are escaped and accent-insensitive search filters without loading files',async()=>{
 const value=clone(catalog);value.documents[0].title='<img src=x onerror="run()">';value.documents[0].description='Un texte & une "citation"';const f=fixture({catalog:value});f.api.afterRender();await settle();const html=f.api.render();assert.match(html,/&lt;img src=x onerror=&quot;run\(\)&quot;&gt;/);assert.doesNotMatch(html,/<img src=x/);assert.match(html,/Un texte &amp; une &quot;citation&quot;/);f.query('décisions');const results=f.nodes.get('#training-volumes-results').innerHTML;assert.match(results,/data-training-open="volume-4"/);assert.doesNotMatch(results,/data-training-open="volume-[1235]"/);f.query('zzintrouvable');assert.match(f.nodes.get('#training-volumes-results').innerHTML,/Aucun volume/);f.action('clear-query');assert.equal(f.api.getState().query,'');assert.equal(f.state.imports,0);
});
test('explicit opening alone starts a local ranged PDF and one bounded canvas',async()=>{
 const f=fixture();assert.equal(await f.api.open('volume-4'),true);await settle();assert.equal(f.state.imports,1);assert.equal(f.state.documents.length,1);assert.equal(f.api.getState().rendered,true);const options=f.state.documents[0];assert.equal(options.url,'https://example.test/courierRony/assets/docs/training/SIGA-manuel-utilisation-volume-4.pdf');assert.equal(options.disableAutoFetch,true);assert.equal(options.disableStream,true);assert.equal(options.isEvalSupported,false);assert.equal(options.rangeChunkSize,262144);const canvas=f.nodes.get('#training-canvas');assert.ok(canvas.width*canvas.height<=6e6);assert.equal(canvas.dataset.pdfPage,'1');assert.equal(f.nodes.get('#training-page-text').textContent,'<Texte de la page>');const html=f.api.render();assert.equal((html.match(/<canvas/g)||[]).length,1);assert.match(html,/download="SIGA-manuel-utilisation-volume-4.pdf"/);assert.doesNotMatch(html,/blob:|<iframe/);
 f.action('next');await settle();assert.equal(f.api.getState().page,2);const input=f.nodes.get('#training-page-input');input.value='47';f.handlers.submit({target:{id:'training-page-form'},preventDefault(){}});assert.equal(f.api.getState().page,2);assert.equal(input.attributes['aria-invalid'],'true');f.action('zoom-in');await settle();assert.equal(f.api.getState().zoom,1.25);f.action('fit');await settle();assert.equal(f.api.getState().zoom,1);f.api.close();assert.ok(f.state.destroyed>=1);assert.equal(f.api.getState().view,'library');assert.equal(canvas.width,0);assert.equal(canvas.height,0);
});
test('closing a pending document destroys its loader and refuses the late document',async()=>{
 const pending=deferred(),f=fixture({getDocument:(_p,state)=>({promise:pending.promise,destroy(){state.destroyed++;return Promise.resolve();}})});const opening=f.api.open('volume-4');await settle();assert.equal(f.state.documents.length,1);f.api.close();assert.equal(f.state.destroyed,1);pending.resolve(f.proxy);assert.equal(await opening,false);await settle();assert.equal(f.state.proxyDestroyed,1);assert.equal(f.state.renders.length,0);assert.equal(f.api.getState().view,'library');assert.equal(f.api.getState().loaded,false);
});
test('actor or route changes during lazy import cannot start a previous-context document',async()=>{
 for(const change of ['actor','route']){const pending=deferred(),f=fixture({loadPDFJS:()=>pending.promise});const opening=f.api.open('volume-4');await settle();if(change==='actor')f.state.user={id:'another',role:'dir'};else{f.state.module='office';f.api.close();}pending.resolve(f.pdfjs);assert.equal(await opening,false);assert.equal(f.state.documents.length,0);assert.equal(f.api.getState().loaded,false);}
});
test('PDF failure preserves native links and retry reuses PDF.js without claiming success',async()=>{
 let fail=true;const f=fixture({getDocument:(_p,state,proxy)=>({promise:fail?Promise.reject(Error('PRIVATE network implementation')):Promise.resolve(proxy),destroy(){state.destroyed++;return Promise.resolve();}})});assert.equal(await f.api.open('volume-4'),false);assert.equal(f.api.getState().status,'error');assert.doesNotMatch(f.api.render(),/PRIVATE/);assert.match(f.api.render(),/data-training-external/);assert.match(f.api.render(),/data-training-download="volume-4"/);fail=false;f.action('retry');await settle();assert.equal(f.api.getState().rendered,true);assert.equal(f.state.imports,1);assert.equal(f.state.documents.length,2);assert.equal(f.state.notices[0].kind,'error');f.api.close();
});
test('library navigation respects a cancelled transition and rejects malformed document IDs',async()=>{
 const denied=fixture({navigate:false,state:{module:'office'}});assert.equal(await denied.api.open(),false);assert.equal(denied.state.fetches.length,0);assert.equal(denied.state.imports,0);const f=fixture({state:{module:'office'}});assert.equal(await f.api.open(),true);assert.equal(f.state.module,'training');assert.equal(f.api.getState().view,'library');assert.equal(await f.api.open('../private'),false);assert.equal(f.state.imports,0);assert.equal(f.state.documents.length,0);
});

test('PDF.js 6.5 point-only viewport creates 36 internal links and navigates their destinations',async()=>{
 const annotations=Array.from({length:36},(_,index)=>({dest:[index+2],rect:[25,10+index*18,200,22+index*18]}));let converted=0;
 const f=fixture({getDocument:(_parameters,state,proxy)=>{
  const getPage=proxy.getPage.bind(proxy);proxy.getPage=async number=>{const page=await getPage(number);page.getViewport=({scale})=>({width:600*scale,height:800*scale,convertToViewportPoint(x,y){converted++;return[x*scale,y*scale];}});page.getAnnotations=async()=>[...annotations,{dest:[0],rect:[NaN,0,1,1]},{rect:[0,0,1,1]}];return page;};
  return{promise:Promise.resolve(proxy),destroy(){state.destroyed++;return Promise.resolve();}};
 }});
 assert.equal(await f.api.open('volume-4'),true);await settle();f.action('next');await settle();assert.equal(f.api.getState().page,2);
 const layer=f.nodes.get('#training-page-links').innerHTML;assert.equal((layer.match(/data-training-link="\d+"/g)||[]).length,36);assert.ok(converted>=72);assert.doesNotMatch(layer,/NaN|undefined/);
 const target={dataset:{trainingLink:'15'},hasAttribute:key=>key==='data-training-link'};target.closest=()=>target;f.handlers.click({target,preventDefault(){}});await settle();
 assert.equal(f.api.getState().page,18);assert.equal(f.nodes.get('#training-canvas').dataset.pdfPage,'18');assert.equal(f.state.documents.length,1,'An internal link reuses the open PDF');f.api.close();
});

test('mobile zoom reaches 500 percent without exceeding the six-million-pixel canvas limit',async()=>{
 const f=fixture();f.nodes.get('#training-reader-stage').clientWidth=360;assert.equal(await f.api.open('volume-4'),true);await settle();
 for(let index=0;index<24;index++){
  f.action('zoom-in');await settle();const canvas=f.nodes.get('#training-canvas');assert.ok(canvas.width>0&&canvas.height>0);assert.ok(canvas.width*canvas.height<=6e6,'Canvas allocation remains bounded at every zoom');assert.ok(f.api.getState().zoom<=5);
 }
 assert.equal(f.api.getState().zoom,5);assert.match(f.api.render(),/data-training-action="zoom-in"[^>]*disabled/);
 f.action('zoom-in');await settle();assert.equal(f.api.getState().zoom,5);assert.ok(f.nodes.get('#training-canvas').width*f.nodes.get('#training-canvas').height<=6e6);
 f.action('fit');await settle();assert.equal(f.api.getState().zoom,1);f.api.close();
});
