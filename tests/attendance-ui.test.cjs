const test=require('node:test');
const assert=require('node:assert/strict');
const {createAttendanceUI}=require('../assets/attendance.js');
const {createModel,KEY}=require('../assets/attendance-model.js');
const seed=require('../assets/attendance-roster.js');
function fixture(clock='2026-12-11T15:00:00Z',sharedPrint=false,references={}){
  const values=new Map(),writes=[],events={},nodes=new Map(),notices=[],printed=[];
  const state={actor:{id:'sec1',role:'sec',name:'Secrétariat'},fields:[],allow:false,reads:0};
  const storage={getItem:key=>{state.reads++;return values.get(key)??null;},setItem:(key,value)=>{writes.push(value);values.set(key,value);}};
  const model=createModel({storage,seed,getUser:()=>state.actor,getDirectory:()=>references.directory||[],getReferenceRoster:()=>references.roster||[],clock:()=>new Date(clock)});
  const document={activeElement:{isConnected:false},addEventListener(type,fn){events[type]=fn;},querySelector(selector){if(selector==='#attendance-form')return state.form?.present?state.form:null;if(selector==='[data-att-form-error]')return state.error;if(selector.startsWith('#attendance-form [name='))return state.fields.find(field=>field.name===selector.match(/name="([^"]+)"/)?.[1])||null;return nodes.get(selector)||null;},body:{append(node){nodes.set('#'+node.id,node);}},createElement(tag){if(tag==='option')return {value:'',textContent:''};if(tag!=='dialog')return {};return {id:'',open:false,scrollTop:0,setAttribute(){},addEventListener(){},showModal(){this.open=true;},close(){this.open=false;},querySelector(){return state.fields.find(field=>!field.readOnly)||null;},set innerHTML(html){this.html=html;state.fields=[];state.error={textContent:''};for(const match of html.matchAll(/<(input|select|textarea)\b([^>]*)(?:>([\s\S]*?)<\/\1>|>)/g)){const [,tag,attrs,body='']=match,name=attrs.match(/name="([^"]*)"/)?.[1];if(!name)continue;const options=tag==='select'?[...body.matchAll(/<option([^>]*)>([^<]*)<\/option>/g)].map(option=>({value:option[1].match(/value="([^"]*)"/)?.[1]??option[2]})):[];const field={name,tagName:tag.toUpperCase(),value:tag==='input'?attrs.match(/value="([^"]*)"/)?.[1]||(/type="checkbox"/.test(attrs)?'on':''):tag==='select'?options[0]?.value||'':body,checked:false,readOnly:attrs.includes('readonly'),options,selectionStart:0,selectionEnd:0,focus(){document.activeElement=this;},setSelectionRange(start,end){this.selectionStart=start;this.selectionEnd=end;},append(option){this.options.push(option);}};state.fields.push(field);}const elements=state.fields;elements.namedItem=name=>elements.find(field=>field.name===name);state.form={id:'attendance-form',present:html.includes('id="attendance-form"'),elements};},get innerHTML(){return this.html;}};}};
  const api=createAttendanceUI({document,model,getUser:()=>state.actor,key:KEY,confirm:()=>state.allow,notify:(message,options)=>notices.push({message,...options}),onStorage:fn=>state.onStorage=fn,assetURL:path=>'https://example.test/courierRony/'+path,printDocument:sharedPrint?options=>{printed.push(options);return {};}:undefined,openPrint:()=>({document:{write:html=>printed.push(html),close(){}}})});
  const click=(action,extra={})=>events.click({target:{closest:()=>({dataset:{attAction:action,...extra}})}});
  const field=name=>state.fields.find(field=>field.name===name);
  const change=(filter,value)=>events.change({target:{value,dataset:{attFilter:filter}}});
  const submit=()=>events.submit({target:state.form,preventDefault(){}});
  api.render();return {api,model,storage,values,writes,notices,printed,state,nodes,document,click,field,change,submit};
}
test('attendance rendering never writes storage, escapes source corrections and hides all names from other roles',()=>{
  const f=fixture();assert.equal(f.writes.length,0);const person=f.model.getState().rows[0];
  f.model.updatePerson(person.id,{noms:'<img src=x onerror=alert(1)>'});const html=f.api.render();assert.match(html,/&lt;img src=x onerror=alert\(1\)&gt;/);assert.doesNotMatch(html,/<img src=x/);
  f.state.actor={id:'agent1',role:'agent'};assert.doesNotMatch(f.api.render(),/onerror|Documentation|KABEYA/);assert.equal(f.api.captureDraft(),null);
});
test('raw attendance drafts survive incomplete text and select values without committing on restore',()=>{
  const f=fixture(),person=f.model.getState().rows[0];f.click('leave',{attId:person.id});f.field('value').value=' 12, ';const raw=f.api.captureDraft();assert.equal(f.api.hasUnsaved(),true);assert.equal(f.writes.length,0);f.api.close(true);
  assert.equal(f.api.restoreDraft(raw).ok,true);assert.equal(f.field('value').value,' 12, ');assert.equal(f.api.hasUnsaved(),true);assert.equal(f.writes.length,0);
  f.api.close(true);f.click('transmit');f.field('recipient').value='other';f.field('recipientName').value='  Destinataire provisoire  ';f.field('recipientRole').value='Fonction à revoir';f.field('note').value='Référence\nnon terminée  ';const transmit=f.api.captureDraft();f.api.close(true);assert.equal(f.api.restoreDraft(transmit).ok,true);assert.equal(f.field('recipientRole').value,'Fonction à revoir');assert.equal(f.field('note').value,'Référence\nnon terminée  ');assert.equal(f.writes.length,0);
});
test('restoration rejects altered owners, unknown fields and stale versions while preserving exports after revocation',()=>{
  const f=fixture(),person=f.model.getState().rows[0];f.click('edit',{attId:person.id});f.field('noms').value='Nom non enregistré';const raw=f.api.captureDraft();f.api.close(true);
  assert.equal(f.api.restoreDraft({...raw,userId:'other'}).ok,false);assert.equal(f.api.restoreDraft({...raw,fields:{...raw.fields,password:{value:'secret',checked:false}}}).ok,false);
  f.model.renameScope(person.scopeKey,'Intitulé modifié');assert.equal(f.api.restoreDraft(raw).ok,false);
  f.click('edit',{attId:person.id});f.field('noms').value='À exporter';f.state.actor.active=false;assert.equal(f.api.captureDraft().fields.noms.value,'À exporter');assert.equal(f.api.restoreDraft(f.api.captureDraft()).ok,false);
});
test('a reloaded remote revision blocks a stale editor and explicit reload respects its discard guard',()=>{
  const f=fixture(),person=f.model.getState().rows[0];f.click('edit',{attId:person.id});f.field('noms').value='Correction locale';
  const second=createModel({storage:f.storage,seed,getUser:()=>f.state.actor,clock:()=>new Date('2026-12-11T15:01:00Z')});second.updatePerson(person.id,{noms:'Correction autre onglet'});f.state.onStorage({key:KEY});const before=f.writes.length;f.submit();assert.equal(f.writes.length,before);assert.equal(f.field('noms').value,'Correction locale');assert.equal(f.nodes.get('#attendance-dialog').open,true);
  f.click('reload');assert.equal(f.nodes.get('#attendance-dialog').open,true);f.state.allow=true;f.click('reload');assert.equal(f.nodes.get('#attendance-dialog').open,false);assert.equal(f.writes.length,before);
});
test('weekend defaults to the next workweek, demo reports remain labeled and real reception can replace a simulation',()=>{
  const saturday=fixture('2026-12-12T12:00:00Z');assert.match(saturday.api.render(),/data-att-filter="week" value="2026-12-14"/);
  const f=fixture();f.change('week','2026-12-07');const scope=f.model.getState().scopes[0].key;f.model.receive({week:'2026-12-07',scope,simulated:true});const html=f.api.render();const receive=html.match(/<button[^>]*data-att-action="receive"[^>]*>/)?.[0];assert.ok(receive);assert.doesNotMatch(receive,/disabled/);
  f.change('month','2026-12');f.click('tab',{attView:'summary'});assert.match(f.api.render(),/DÉMO · ce bilan inclut des réceptions simulées/);
  f.click('print-month');assert.match(f.printed[0],/CE BILAN INCLUT DES RÉCEPTIONS SIMULÉES/);assert.match(f.printed[0],/v9-source-sans-3-400\.ttf/);assert.match(f.printed[0],/v9-source-sans-3-700\.ttf/);
});
test('production print delegates complete separated lists to the shared institutional kit without writing attendance data',()=>{
  const f=fixture('2026-12-11T15:00:00Z',true);f.change('week','2026-12-07');f.click('print-pack');
  const print=f.printed[0];assert.equal(print.orientation,'landscape');assert.equal(print.omitTitle,true);assert.match(print.subtitle,/07\/12\/2026.*11\/12\/2026/);assert.equal((print.body.match(/class="attendance-print-page attendance-print-weekly"/g)||[]).length,4);assert.equal((print.body.match(/<tr><td>/g)||[]).length,115);assert.doesNotMatch(print.body,/<header|<footer/);assert.match(print.extraCSS,/thead\{display:table-header-group\}/);assert.match(print.extraCSS,/tr\{break-inside:avoid\}/);assert.match(print.extraCSS,/attendance-print-grid table\{font-size:8pt/);assert.match(print.extraCSS,/attendance-print-weekly \.signature\{height:22px\}/);assert.equal(f.writes.length,0);
});
test('the attendance grid and print expose factual reference details without inferring missing identities or adding day columns',()=>{
  const person=seed.rows[0],f=fixture('2026-12-11T15:00:00Z',true,{directory:[{code:'dir-test',mat:person.mat,grade:'ATA2',function:'Analyste des données',phone:'+243 000 111 222'}],roster:[{code:'source-test',mat:person.mat,sex:'F',function:'Fonction source'}]});
  f.click('tab',{attView:'grid'});const html=f.api.render();assert.match(html,/Mat\./);assert.match(html,/Grade :/);assert.match(html,/À pointer/);assert.match(html,/Sexe : F/);assert.match(html,/Fonction : Analyste des données/);assert.match(html,/Téléphone : \+243 000 111 222/);assert.match(html,/Fonction et coordonnées/);assert.match(html,/Non renseigné/);
  f.click('print-month');const body=f.printed[0].body;assert.match(body,/Sexe : F/);assert.match(body,/Fonction : Analyste des données/);assert.match(body,/Tél\. \+243 000 111 222/);assert.doesNotMatch(body,/<th>Sexe<\/th>|<th>Téléphone<\/th>/);assert.equal(f.writes.length,0);
});
