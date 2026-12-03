const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {pathToFileURL}=require('node:url'),{webcrypto}=require('node:crypto');
const pdfMake=require('../assets/vendor/pdfmake-0.3.15.min.js');
const {parseHTML,convertHTML}=require('../assets/print-content.js');
const {createPDFRenderer,createWorkerRenderer,fetchLocalBytes}=require('../assets/print-pdf.js');
const {createSeal}=require('../assets/document-seal.js');
const root=path.resolve(__dirname,'..'),loaded=[];
const renderer=createPDFRenderer({pdfMake,assetURL:file=>pathToFileURL(path.join(root,file)).href,loadBytes:async url=>{loaded.push(new URL(url).pathname);return fs.readFileSync(new URL(url));},now:()=>Date.parse('2026-12-03T12:00:00Z')});
const text=value=>value==null?'':typeof value==='string'?value:Array.isArray(value)?value.map(text).join(' '):typeof value==='object'?Object.entries(value).filter(([key])=>!['image','svg','link'].includes(key)).map(([,item])=>text(item)).join(' '):'';
test('document conversion keeps visible text, French entities, lists and emphasis, without hidden application fields',()=>{
 const result=convertHTML('<p>Été &amp; œuvre <strong>confirmée</strong><br>À suivre.</p><ul><li>Premier</li><li><u>Deuxième</u></li></ul><div hidden>private-draft-marker</div><form><input value="hidden-value"><p>internal-form-marker</p></form><script>internal-script-marker</script>');
 const output=text(result.content);assert.match(output,/Été & œuvre/);assert.match(output,/confirmée/);assert.match(output,/Deuxième/);assert.doesNotMatch(output,/private-draft|hidden-value|internal-form|internal-script/);
 assert.match(JSON.stringify(result.content),/"bold":true/);assert.match(JSON.stringify(result.content),/"decoration":"underline"/);
});
test('table headers and spans survive conversion with repeatable headers and fixed point widths',()=>{
 const result=convertHTML('<table><thead><tr><th>Identité</th><th>État</th></tr></thead><tbody><tr><td rowspan="2">Une personne</td><td>Premier état</td></tr><tr><td>Second état</td></tr><tr><td colspan="2">Conclusion</td></tr></tbody></table>');
 const table=result.content[0].table;assert.equal(table.headerRows,1);assert.equal(table.dontBreakRows,true);assert.equal(table.body.length,4);assert.equal(table.body[1][0].rowSpan,2);assert.equal(table.body[3][0].colSpan,2);assert.match(text(table.body),/Second état/);
});
test('letter signature areas stay grouped and long letters keep their content',()=>{
 const result=convertHTML('<section class="siga-letter"><p>'+('Paragraphe conservé. '.repeat(120))+'</p><div><u>Visa hiérarchique</u><div id="visaslot" style="min-height:36pt"></div><u>Décision du Directeur</u><div id="dirslot" style="min-height:36pt"></div></div></section>',{seal:false});
 assert.equal((text(result.content).match(/Paragraphe conservé/g)||[]).length,120);assert.match(JSON.stringify(result.content),/"unbreakable":true/);assert.match(text(result.content),/Décision du Directeur/);
});
test('PDF composition incorporates local Unicode fonts and produces real A4 bytes independently of viewport',async()=>{
 const options={title:'Contrôle indépendant',seal:false,reference:'SIGA/QA',createdAt:'2026-12-03T12:00:00Z',orientation:'landscape',body:'<p>République démocratique du Congo — été, Noël, œuvre, ✓.</p><table><thead><tr><th>Équipe</th><th>État</th></tr></thead><tbody><tr><td>Secrétariat</td><td>Confirmé</td></tr></tbody></table>'};
 const first=await renderer.generate({...options,viewportWidth:390}),second=await renderer.generate({...options,viewportWidth:1440});
 for(const value of [first,second]){const raw=Buffer.from(value.bytes).toString('latin1');assert.ok(value.bytes.length>10000);assert.match(raw,/^%PDF-/);assert.match(raw,/\/MediaBox\s*\[0 0 841\.89 595\.28\]/);assert.match(raw,/\/FontFile2/);assert.doesNotMatch(raw,/\/JavaScript/);assert.equal((raw.match(/\/Type\s*\/Page\b/g)||[]).length,1);}
 assert.equal(JSON.stringify(first.definition.content),JSON.stringify(second.definition.content));
 assert.deepEqual(Buffer.from(first.bytes),Buffer.from(second.bytes),'Same document has identical PDF bytes despite screen size');
 assert.equal(loaded.length,3,'Only two local fonts and the emblem are read, once');
});
test('signed report repeats the actual QR, numeric ID and exact hash; letters stay excluded',async()=>{
 const context={};vm.runInNewContext(fs.readFileSync(path.join(root,'assets/vendor/qrcodegen-v1.8.0.js'),'utf8')+';globalThis.qr=qrcodegen;',context);
 let stored;const sealAPI=createSeal({crypto:webcrypto,qrcodegen:context.qr,clock:()=>Date.parse('2026-12-03T12:00:00Z'),keyStore:{read:async()=>stored,add:async value=>{stored=value;}}});
 const options={type:'pointage',title:'Pointage hebdomadaire',reference:'PTG/2026-12',orientation:'landscape',body:'<p>Une ligne de contrôle de présence.</p>'};
 const seal=await sealAPI.issue(options),value=await renderer.generate({...options,documentSeal:seal});
 const header=value.definition.header(2,3,{width:841.89,height:595.28}),footer=value.definition.footer(2,3);
 assert.match(JSON.stringify(header),/<svg/);assert.match(text(footer),new RegExp(seal.oid.replace(/\./g,'\\.')));assert.ok(text(footer).includes(seal.sha256));assert.equal((await sealAPI.verifyToken(seal.token)).valid,true);
 const letter=await renderer.generate({title:'Lettre',seal:false,body:'<p>Concerne : demande de congé.</p>'});assert.doesNotMatch(JSON.stringify(letter.definition.header(1,1,{width:595.28,height:841.89})),/CONTRÔLE SIGA|<svg/);assert.doesNotMatch(text(letter.definition.footer(1,1)),/OID 2\.25/);
});
test('external image URLs cannot make document generation contact another service',async()=>{
 const before=loaded.length;await assert.rejects(renderer.generate({title:'Rapport',body:'<p>Texte</p><img src="https://outside.invalid/photo.png">'}),/image externe/);assert.equal(loaded.length,before);
});
test('calendar layout retains twelve months in four fixed columns',()=>{
 const html='<div class="calendar-months">'+Array.from({length:12},(_,index)=>'<section class="calendar-month"><h2>Mois '+(index+1)+'</h2><table><thead><tr><th>L</th><th>M</th></tr></thead><tbody><tr><td>1</td><td>2</td></tr></tbody></table></section>').join('')+'</div>';
 const result=convertHTML(html,{orientation:'landscape',sealType:'calendar'});assert.equal(result.content[0].table.widths.length,4);assert.equal(result.content[0].table.body.length,3);assert.match(text(result.content),/Mois 12/);
});
test('PDF workers queue locally, preserve only document fields and release memory after failure or success',async()=>{
 let active=0,max=0,terminated=0,posted=[];
 class Worker{constructor(){active++;max=Math.max(max,active);}terminate(){active--;terminated++;}postMessage(options){posted.push(options);setTimeout(()=>{if(options.title==='failure')this.onmessage({data:{ok:false,message:'Local composition failed'}});else{const bytes=new Uint8Array(600);bytes.set(Buffer.from('%PDF-'));this.onmessage({data:{ok:true,buffer:bytes.buffer,stats:{rows:2}}});}},10);}}
 const api=createWorkerRenderer({Worker,workerURL:'same-origin/print-pdf-worker.js'});
 const first=api.generate({title:'failure',body:'<p>One</p>',unprintedInternalField:'private-marker'}),second=api.generate({title:'success',body:'<p>Two</p>'});
 await assert.rejects(first,/Local composition failed/);const result=await second;assert.equal(max,1);assert.equal(active,0);assert.equal(terminated,2);assert.equal(result.bytes.length,600);assert.equal(result.blob.type,'application/pdf');assert.equal(posted[0].unprintedInternalField,undefined);
});
test('a malformed worker response is never announced as a ready PDF',async()=>{
 class Worker{terminate(){}postMessage(){setTimeout(()=>this.onmessage({data:{ok:true,buffer:new ArrayBuffer(10)}}),0);}}
 await assert.rejects(createWorkerRenderer({Worker,workerURL:'local'}).generate({body:'<p>Text</p>'}),/PDF complet/);
});
test('a browser policy blocking Worker construction can use the same local renderer',async()=>{
 let fallback=0;class Worker{constructor(){throw Object.assign(Error('Browser policy'),{name:'SecurityError'});}}
 const api=createWorkerRenderer({Worker,workerURL:'local',fallback:{generate:async options=>{fallback++;return{body:options.body};}}});
 assert.deepEqual(await api.generate({body:'<p>Same authorized document</p>'}),{body:'<p>Same authorized document</p>'});assert.equal(fallback,1);
});
test('local fetch has a real deadline without requiring AbortSignal.timeout',async()=>{
 let signal;await assert.rejects(fetchLocalBytes((_url,options)=>{signal=options.signal;return new Promise(()=>{});},'local-font',10),/délai/);assert.equal(signal.aborted,true);
 const bytes=await fetchLocalBytes(async()=>({ok:true,arrayBuffer:async()=>new Uint8Array([1,2,3]).buffer}),'local-font',100);assert.deepEqual([...new Uint8Array(bytes)],[1,2,3]);
});
