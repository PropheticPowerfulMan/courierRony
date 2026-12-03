const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const source=fs.readFileSync(path.join(__dirname,'../assets/siga-core.js'),'utf8');
const implementation=source.slice(source.indexOf('async function openDoc(id)'),source.indexOf('\nconst apick='));
const validation=source.slice(source.indexOf('function sigaValidDocumentData('),source.indexOf('\nfunction sigaSyncUsers('));
const pdf=Buffer.from('%PDF-1.7\n1 0 obj << /Type /Catalog >> endobj\n%%EOF\n'),data='data:application/pdf;base64,'+pdf.toString('base64');
function fixture(patch={}){
  const doc={id:7,type:'Notification',ref:'REF/7',date:'2026-12-03',name:'Document original.pdf',data,agents:['agent1'],...patch},urls=[],revoked=[],timers=new Map(),notices=[];let nextTimer=0,reads=0,links=[];
  const modal={hidden:true,listeners:{},addEventListener(type,handler){this.listeners[type]=handler;},querySelectorAll(){return links;},set innerHTML(html){this.html=html;links=[...html.matchAll(/<a\b([^>]*)>/g)].map(match=>{const attrs=Object.fromEntries([...match[1].matchAll(/([\w-]+)="([^"]*)"/g)].map(a=>[a[1],a[2]]));return{attrs,href:attrs.href,listeners:{},addEventListener(type,handler){this.listeners[type]=handler;}};});},get innerHTML(){return this.html||'';}};
  const context=vm.createContext({U:{id:'agent1',role:'agent',active:true},DB:{docs:[doc]},atob,Blob,console,fetch:async value=>{reads++;return fetch(value);},URL:{createObjectURL(blob){const url='blob:https://siga.test/'+(urls.length+1);urls.push({url,blob});return url;},revokeObjectURL(url){revoked.push(url);}},setTimeout(handler,delay){const id=++nextTimer;timers.set(id,{handler,delay});return id;},clearTimeout:id=>timers.delete(id),$:()=>modal,esc:value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])),vis:()=>[],toast:message=>notices.push(message),sigaIsActiveUser:user=>user.active!==false,sigaActiveSession:()=>true,validDate:value=>/^\d{4}-\d{2}-\d{2}$/.test(value),D:value=>new Date(value+'T12:00:00Z'),phDoc:()=>''});
  vm.runInContext(validation+'\n'+implementation,context);return{context,doc,modal,urls,revoked,timers,notices,get reads(){return reads;},get links(){return links;},open:()=>context.openDoc(7)};
}
test('authorized PDF preview offers explicit safe original links and retains the exact uploaded bytes',async()=>{
  const f=fixture({name:'../../<img onclick="bad">.pdf'});assert.equal(await f.open(),true);assert.equal(f.links.length,2);assert.match(f.modal.innerHTML,/Aperçu du PDF original/);assert.match(f.modal.innerHTML,/si l’aperçu est incomplet/);assert.equal(f.links[0].attrs.target,'_blank');assert.equal(f.links[0].attrs.rel,'noopener noreferrer');assert.match(f.links[1].attrs.download,/\.pdf$/);assert.doesNotMatch(f.links[1].attrs.download,/[<>"\\/]/);assert.deepEqual(Buffer.from(await f.urls[0].blob.arrayBuffer()),pdf);assert.equal(f.modal.hidden,false);assert.deepEqual(f.revoked,[]);
});
test('an original opened or downloaded gets an independent URL that outlives closing the embedded preview',async()=>{
  const f=fixture();await f.open();const preview=f.urls[0].url;f.links[0].listeners.click({preventDefault(){assert.fail('authorized link blocked');}});const external=f.links[0].href;assert.notEqual(external,preview);assert.equal(f.urls[1].blob,f.urls[0].blob);f.modal.listeners.close();assert.ok(f.revoked.includes(preview));assert.equal(f.revoked.includes(external),false);const expiry=[...f.timers.values()].find(timer=>timer.delay===10*60*1000);assert.ok(expiry);expiry.handler();assert.ok(f.revoked.includes(external));
});
test('document scope, active account and session checks run before any blob is fetched',async()=>{
  for(const change of ['scope','inactive','session']){const f=fixture();if(change==='scope')f.doc.agents=['other'];if(change==='inactive')f.context.U.active=false;if(change==='session')f.context.sigaActiveSession=()=>false;assert.equal(await f.open(),false);assert.equal(f.reads,0);assert.equal(f.urls.length,0);}
});
test('collective, explicitly assigned, authorized annex, secretary and director access are preserved',async()=>{
  for(const mode of ['collective','assigned','annex','sec','dir']){const f=fixture({agents:['other']});if(mode==='collective')f.doc.agents=[];if(mode==='assigned')f.doc.agents=['agent1'];if(mode==='annex')f.context.vis=()=>[{annexes:[7]}];if(['sec','dir'].includes(mode))f.context.U.role=mode;assert.equal(await f.open(),true,mode);}
});
test('an account switch while the original is being fetched cannot publish the old account document',async()=>{
  const f=fixture();let release;f.context.fetch=()=>new Promise(resolve=>{release=resolve;});const pending=f.open();f.context.U={id:'other',role:'dir'};release({blob:async()=>new Blob([pdf],{type:'application/pdf'})});assert.equal(await pending,false);assert.equal(f.urls.length,0);assert.equal(f.modal.innerHTML,'');
});
test('original links check current permissions again after a session is revoked',async()=>{
  const f=fixture();await f.open();f.context.sigaActiveSession=()=>false;let prevented=false;f.links[0].listeners.click({preventDefault(){prevented=true;}});assert.equal(prevented,true);assert.equal(f.urls.length,1);assert.match(f.notices.at(-1),/plus accessible/);
});
test('MIME mismatch and non-document inputs never become downloadable links',async()=>{
  const f=fixture();f.context.fetch=async()=>({blob:async()=>new Blob(['<html>wrong type</html>'],{type:'text/html'})});assert.equal(await f.open(),false);assert.equal(f.urls.length,0);assert.equal(f.links.length,0);const bad=fixture({data:'data:text/html;base64,PHNjcmlwdD4='});assert.equal(await bad.open(),false);assert.equal(bad.reads,0);
});
test('PNG originals remain images and retain their original format',async()=>{
  const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Wl6vYAAAAAASUVORK5CYII=','base64'),f=fixture({data:'data:image/png;base64,'+png.toString('base64'),name:'Pièce.png'});assert.equal(await f.open(),true);assert.match(f.modal.innerHTML,/<img /);assert.doesNotMatch(f.modal.innerHTML,/<iframe/);assert.equal(f.links[1].attrs.download,'Pièce.png');assert.deepEqual(Buffer.from(await f.urls[0].blob.arrayBuffer()),png);
});
test('the exact legacy SVG example stays readable while an arbitrary imported SVG remains rejected',async()=>{
  const svg='data:image/svg+xml;charset=utf-8,'+encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg"><text>Exemple SIGA</text></svg>'),f=fixture({data:svg,name:'exemple.svg'});f.context.phDoc=()=>svg;assert.equal(await f.open(),true);assert.match(f.modal.innerHTML,/<img /);assert.match(f.links[1].attrs.download,/\.svg$/);const foreign=fixture({data:svg,name:'arbitrary.svg'});assert.equal(await foreign.open(),false);assert.equal(foreign.reads,0);
});
