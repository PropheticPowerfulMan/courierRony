const test=require('node:test'),assert=require('node:assert/strict');
const {createPrintKit}=require('../assets/print-kit.js');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
function fixture(blocked=false){const writes=[];let closed=0;const api=createPrintKit({assetURL:path=>'https://example.test/courierRony/'+path,openWindow:()=>blocked?null:{document:{write:html=>writes.push(html),close(){closed++;}}}});return{api,writes,get closed(){return closed;}};}
test('every print document has an emblem header, separate watermark, local font stylesheet and professional page frame',()=>{
  const f=fixture(),html=f.api.documentHTML({title:'Registre',body:'<table><tr><td>Texte</td></tr></table>',orientation:'landscape'});
  assert.match(html,/siga-document-letterhead/);assert.match(html,/siga-document-watermark/);assert.equal((html.match(/assets\/emblem-rdc\.jpg/g)||[]).length,2);assert.match(html,/assets\/print-documents\.css/);assert.match(html,/@page\{size:A4 landscape/);assert.match(html,/document\.fonts\.load/);assert.match(html,/image\.decode/);assert.match(html,/printed=true/);
  assert.match(html,/@top-left/);assert.match(html,/print-emblem\.svg/);assert.doesNotMatch(html,/class="siga-print-layout"/);
});
test('native print decoration wraps the paper once without editing its saved HTML',()=>{
  const f=fixture();let frame=null,appended=0;const paper={innerHTML:'<p>Texte original</p>',parentElement:{},closest:()=>frame,ownerDocument:{createElement(){return {className:'',innerHTML:'',querySelector(){return {append(node){assert.equal(node,paper);appended++;}};}};}},before(node){frame=node;}};
  const first=f.api.decorateNative(paper,{reference:'SIGA/12'});assert.equal(f.api.decorateNative(paper),first);assert.equal(appended,1);assert.equal(paper.innerHTML,'<p>Texte original</p>');assert.match(first.innerHTML,/siga-document-letterhead/);assert.match(first.innerHTML,/data-native-letter/);
});
test('print metadata is escaped and arbitrary orientation values cannot become CSS',()=>{
  const html=fixture().api.documentHTML({title:'<script>bad</script>',reference:'"<x>',footer:'<b>texte</b>',orientation:'landscape;}body{display:none',autoPrint:false});
  assert.match(html,/&lt;script&gt;bad&lt;\/script&gt;/);assert.match(html,/&quot;&lt;x&gt;/);assert.match(html,/&lt;b&gt;texte&lt;\/b&gt;/);assert.match(html,/size:A4 portrait/);assert.doesNotMatch(html,/<script>bad/);assert.doesNotMatch(html,/window\.print\(\)/);
});
test('printing opens synchronously once and a blocked popup reports no success',()=>{
  const f=fixture();assert.ok(f.api.open({title:'Courrier',body:'<p>Lettre</p>'}));assert.equal(f.writes.length,1);assert.equal(f.closed,1);const blocked=fixture(true);assert.equal(blocked.api.open({title:'Courrier'}),null);assert.equal(blocked.writes.length,0);
});
test('letter printing keeps the original content and opens synchronously without a duplicate title block',async()=>{
  const source=fs.readFileSync(path.join(__dirname,'../assets/siga-shell.js'),'utf8'),start=source.indexOf('async function sigaPrintLetter()'),end=source.indexOf('window.SigaPrintLetter',start);
  const f=fixture(),paper={innerHTML:'<p>Concerne : Courrier original</p><div id="visaslot">Visa</div>'};let captured;
  const print=vm.runInNewContext('('+source.slice(start,end).trim()+')',{window:{SigaPrint:{open(options){captured=options;return f.api.open(options);}}},document:{querySelector:()=>paper},sigaActiveSession:()=>true,V:{screen:'view',id:13},byId:()=>({id:13,tpl:'conge'}),T:{conge:{l:'Demande de congé'}},refOf:()=> 'SIGA/13',toast(){throw Error('Unexpected print error');}});
  const pending=print();assert.equal(f.writes.length,1,'Popup opens during the user gesture, before any await');assert.equal(await pending,true);assert.equal(captured.omitTitle,true);assert.match(captured.body,/Concerne : Courrier original/);assert.equal(paper.innerHTML,'<p>Concerne : Courrier original</p><div id="visaslot">Visa</div>');assert.doesNotMatch(f.writes[0],/<div class="siga-document-title">/);
});
test('sealed reports open in the click gesture and wait for their QR before printing',async()=>{
  const writes=[];let release,issued=0;const popup={document:{write:html=>writes.push(html),close(){}}};
  const seal={oid:'2.25.1234',sha256:'a'.repeat(64),token:'token',url:'https://example.test/verify.html#s=token',qrDataURL:'data:image/svg+xml,%3Csvg%3E%3C/svg%3E'};
  const api=createPrintKit({assetURL:path=>path,openWindow:()=>popup,sealIssuer:input=>{issued++;assert.equal(input.sealType,'calendar');return new Promise(resolve=>{release=resolve;});}});
  assert.equal(api.open({title:'Calendrier',sealType:'calendar',body:'<p>2032</p>'}),popup);assert.equal(writes.length,1);assert.doesNotMatch(writes[0],/window\.print\(\)/);
  await Promise.resolve();assert.equal(issued,1);release(seal);assert.equal(await popup.__SIGA_DOCUMENT_PROMISE__,true);
  assert.equal(writes.length,2);assert.match(writes[1],/OID 2\.25\.1234/);assert.match(writes[1],/siga-document-qr/);assert.match(writes[1],/__SIGA_DOCUMENT_SEAL__/);assert.match(writes[1],/window\.print\(\)/);
});
test('seal failure never prints the report or silently issues an unsealed copy',async()=>{
  const writes=[];let errors=0;const popup={document:{write:html=>writes.push(html),close(){}}};
  const api=createPrintKit({assetURL:path=>path,openWindow:()=>popup,sealIssuer:()=>Promise.reject(Error('storage unavailable')),onError:()=>errors++});
  api.open({title:'Rapport',sealType:'pointage',body:'<p>CONFIDENTIEL</p>'});assert.equal(await popup.__SIGA_DOCUMENT_PROMISE__,false);
  assert.equal(errors,1);assert.equal(popup.__SIGA_DOCUMENT_ERROR__,true);assert.doesNotMatch(writes.join(''),/CONFIDENTIEL|window\.print\(\)/);assert.match(writes[1],/Document non produit/);
});
test('letter exclusion and blocked popups never invoke the seal issuer',()=>{
  let issued=0;const writes=[],popup={document:{write:html=>writes.push(html),close(){}}};
  const api=createPrintKit({assetURL:path=>path,openWindow:()=>popup,sealIssuer:()=>issued++});
  api.open({title:'Lettre',seal:false,body:'<p>Concerne</p>'});assert.equal(issued,0);assert.equal(writes.length,1);assert.doesNotMatch(writes[0],/class="siga-document-qr"|OID 2\.25/);
  assert.equal(createPrintKit({assetURL:path=>path,openWindow:()=>null,sealIssuer:()=>issued++}).open({sealType:'pointage'}),null);assert.equal(issued,0);
});
test('the dedicated PDF viewer waits for binary generation on letters as well as reports',async()=>{
 let finish;const writes=[],popup={document:{write:html=>writes.push(html),close(){}}};
 const api=createPrintKit({assetURL:path=>path,openWindow:()=>popup,pdfGenerator:()=>new Promise(resolve=>{finish=resolve;})});
 assert.equal(api.open({seal:false,title:'Lettre',body:'<p>Concerne : contrôle</p>'}),popup);assert.match(writes[0],/data-pdf-toolbar/);assert.match(writes[0],/Télécharger PDF/);assert.match(writes[0],/if\(!window\.__SIGA_PDF_PROMISE__\)window\.print\(\)/);assert.doesNotMatch(writes[0],/innerWidth>=1000/);
 let ready=false;popup.__SIGA_DOCUMENT_PROMISE__.then(()=>{ready=true;});await Promise.resolve();assert.equal(ready,false);finish({bytes:Uint8Array.from([37,80,68,70,45]),blob:new Blob(['%PDF-'])});assert.equal(await popup.__SIGA_DOCUMENT_PROMISE__,true);
});
test('a failed binary composition reports failure without marking the document ready',async()=>{
 const writes=[],popup={document:{write:html=>writes.push(html),close(){}}};
 const api=createPrintKit({assetURL:path=>path,openWindow:()=>popup,pdfGenerator:()=>Promise.reject(Error('Local font unavailable'))});
 api.open({seal:false,title:'Lettre',body:'<p>Concerne : contrôle</p>'});assert.equal(await popup.__SIGA_DOCUMENT_PROMISE__,false);assert.equal(popup.__SIGA_DOCUMENT_ERROR__,true);assert.match(writes.at(-1),/Document non produit/);assert.doesNotMatch(writes.at(-1),/window\.print\(\)/);
});
