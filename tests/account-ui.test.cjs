const test=require('node:test');
const assert=require('node:assert/strict');
const {createAccountUI}=require('../assets/account.js');
const {passwordPolicy}=require('../assets/account-auth.js');
const fs=require('node:fs');
const vm=require('node:vm');
const path=require('node:path');

// The narrow DOM double tests the account boundary without persisting test credentials.
function fixture(role='agent'){
  const events={},ids=new Map(),notices=[],writes=[],changes=[],applied=[],guides=[];
  const state={actor:{id:'agent1',u:'exemple.agent',name:'Mme Exemple Alpha',role,active:true,p:'NEVER-RENDER',prof:{mat:'123',fonction:'Analyste',division:'Division A'}},allow:false,prefs:{theme:'system',density:'compact',homeModule:'courrier',reduceMotion:false},ready:true,readonly:false,result:{ok:true,message:'Mot de passe enregistré.'},change:null};
  let elements=[],dialog=null;
  const attributes=text=>Object.fromEntries([...text.matchAll(/([\w:-]+)(?:="([^"]*)")?/g)].map(match=>[match[1],match[2]??'']));
  function matches(node,selector){
    selector=selector.trim();if(selector.includes(' '))selector=selector.slice(selector.lastIndexOf(' ')+1);
    if(selector[0]==='#')return node.id===selector.slice(1);
    if(selector[0]==='.')return (node.className||'').split(' ').includes(selector.slice(1));
    const tag=selector.match(/^[\w-]+/)?.[0];if(tag&&node.tagName!==tag.toUpperCase())return false;
    for(const match of selector.matchAll(/\[([^=\]]+)(?:="?([^"\]]+)"?)?\]/g)){if(!node.hasAttribute(match[1]))return false;if(match[2]!==undefined&&node.getAttribute(match[1])!==match[2])return false;}
    return Boolean(tag||selector.startsWith('['));
  }
  function node(tag,attrs={}){
    const n={tagName:tag.toUpperCase(),attrs:{...attrs},dataset:{},value:attrs.value||'',type:attrs.type||'',name:attrs.name||'',id:attrs.id||'',className:attrs.class||'',checked:'checked'in attrs,hidden:'hidden'in attrs,disabled:'disabled'in attrs,textContent:'',isConnected:true,
      setAttribute(key,value){this.attrs[key]=String(value);},getAttribute(key){return this.attrs[key]??null;},hasAttribute(key){return key in this.attrs;},removeAttribute(key){delete this.attrs[key];},focus(){document.activeElement=this;},matches(selector){return matches(this,selector);},closest(selector){if(selector==='#account-password-form')return this.form?.id==='account-password-form'?this.form:null;return matches(this,selector)?this:null;},addEventListener(type,fn){this['on'+type]=fn;}};
    for(const [key,value]of Object.entries(attrs))if(key.startsWith('data-'))n.dataset[key.slice(5).replace(/-([a-z])/g,(_,char)=>char.toUpperCase())]=value;
    if(n.id)ids.set(n.id,n);return n;
  }
  function parse(html){
    ids.clear();if(dialog)ids.set('account-dialog',dialog);elements=[];
    for(const match of html.matchAll(/<([\w-]+)\b([^>]*)>/g))elements.push(node(match[1],attributes(match[2])));
    for(const formMatch of html.matchAll(/<form\b([^>]*)>([\s\S]*?)<\/form>/g)){
      const form=ids.get(attributes(formMatch[1]).id),fields=[];
      for(const match of formMatch[2].matchAll(/<(input|select)\b([^>]*)>/g)){
        const attrs=attributes(match[2]),field=attrs.id?ids.get(attrs.id):elements.find(item=>item.name===attrs.name);if(!field)continue;field.form=form;fields.push(field);
        if(match[1]==='select'){
          const body=formMatch[2].slice(match.index+match[0].length).split('</select>')[0],options=[...body.matchAll(/<option\b([^>]*)>([^<]*)<\/option>/g)].map(option=>({attrs:attributes(option[1]),text:option[2]}));
          field.value=(options.find(option=>'selected'in option.attrs)||options[0])?.attrs.value||'';
        }
      }
      fields.namedItem=name=>fields.find(item=>item.name===name);form.elements=fields;
    }
  }
  const document={activeElement:{isConnected:true,focus(){state.focusReturned=true;}},body:{append(el){dialog=el;ids.set(el.id,el);}},addEventListener(type,fn){events[type]=fn;},getElementById:id=>ids.get(id)||null,querySelector(selector){if(selector[0]==='#')return ids.get(selector.slice(1))||null;return elements.find(item=>matches(item,selector))||null;},createElement(tag){const el=node(tag);if(tag==='dialog')Object.assign(el,{open:false,querySelector:selector=>elements.find(item=>matches(item,selector))||null,querySelectorAll:selector=>elements.filter(item=>selector.split(',').some(part=>matches(item,part))),showModal(){this.open=true;},close(){this.open=false;}});Object.defineProperty(el,'innerHTML',{get(){return this.html||'';},set(html){this.html=html;parse(html);}});return el;}};
  const allowed=()=>state.actor.role==='agent'?['courrier','office','guides']:['courrier','office','finance','attendance','guides'];
  const auth={status:()=>({ready:state.ready,readonly:state.readonly,error:state.readonly?'Stockage indisponible':''}),getAccount:()=>({id:state.actor.id,name:state.actor.name,username:state.actor.u,hasCustomPassword:false,changedAt:null}),getPreferences:()=>({...state.prefs}),checkPassword:value=>passwordPolicy(value,state.actor),async changePassword(input){changes.push(input);return state.change?state.change(input):state.result;},savePreferences(value){writes.push({...value});state.prefs={...value};return {ok:true,message:'Préférences enregistrées.'};}};
  const api=createAccountUI({document,getUser:()=>state.actor,isActive:user=>user.active!==false,getAuth:()=>auth,getAllowedModules:allowed,getModuleNames:()=>({courrier:'Mes courriers',office:'Bureau',finance:'Frais de fonctionnement',attendance:'Présences',guides:'Guides'}),getModule:()=>role==='agent'?'courrier':'office',confirm:()=>state.allow,notify:(message,options)=>notices.push({message,...options}),applyPreferences:value=>applied.push(value),canOpenGuide:()=>true,openGuide:value=>guides.push(value),getDiagnostics:()=>[{label:'Stockage local',status:'success',detail:'Accessible'}]});
  const click=(action,extra={})=>{const n=elements.find(item=>item.dataset.accountAction===action&&Object.entries(extra).every(([key,value])=>item.dataset[key]===value));assert.ok(n,'button '+action);events.click({target:n});};
  const field=name=>elements.find(item=>item.name===name);
  const fill=(current='Actuel#Demo1',next='Des nuages traversent 47 collines !',confirm=next)=>{field('currentPassword').value=current;field('newPassword').value=next;field('confirmation').value=confirm;events.input({target:field('newPassword')});};
  const submit=async()=>{const form=ids.get(api.getState().tab==='security'?'account-password-form':'account-preferences-form');events.submit({target:form,preventDefault(){}});await new Promise(resolve=>setImmediate(resolve));};
  return {api,auth,state,events,ids,notices,writes,changes,applied,guides,document,click,field,fill,submit,html:()=>dialog?.innerHTML||''};
}

test('the account overlay presents only escaped read-only identity and never a demo credential',()=>{
  const f=fixture();f.state.actor.name='<img onerror=alert(1)>';assert.equal(f.api.open(),true);
  assert.match(f.html(),/&lt;img onerror=alert\(1\)&gt;/);assert.doesNotMatch(f.html(),/NEVER-RENDER|<img onerror/);assert.match(f.html(),/Matricule/);assert.equal(f.writes.length,0);assert.equal(f.api.hasUnsaved(),false);
});
test('revealing a password retains the sensitive marker and its contents never enter a draft',()=>{
  const f=fixture();f.api.open('security');f.fill();f.click('reveal',{accountTarget:'account-new-password'});
  assert.equal(f.field('newPassword').type,'text');assert.equal(f.field('newPassword').hasAttribute('data-sensitive'),true);assert.equal(f.field('newPassword').getAttribute('autocomplete'),'new-password');assert.equal(f.field('currentPassword').getAttribute('autocomplete'),'current-password');
  const draft=f.api.captureDraft();assert.deepEqual(draft,{version:1,userId:'agent1',tab:'security',preferences:null});assert.doesNotMatch(JSON.stringify(draft),/Actuel|nuages|Password/);assert.equal(f.api.hasUnsaved(),true);
  f.api.close(true);assert.equal(f.api.restoreDraft(draft).ok,true);assert.equal(f.field('newPassword').value,'');assert.equal(f.writes.length,0);assert.equal(f.changes.length,0);
});
test('explicit password clearing resets revealed values and explains why without saving',()=>{
  const f=fixture();f.api.open('security');f.fill();f.click('reveal',{accountTarget:'account-new-password'});assert.equal(f.api.clearSecrets('Une mise à jour est prête.'),true);
  for(const name of ['currentPassword','newPassword','confirmation']){assert.equal(f.field(name).value,'');assert.equal(f.field(name).type,'password');}
  assert.equal(f.document.querySelector('[data-account-secret-notice]').textContent,'Une mise à jour est prête.');assert.equal(f.api.hasUnsaved(),false);assert.equal(f.changes.length,0);
});
test('closing or changing rubrics protects an incomplete password and force-close returns focus',()=>{
  const f=fixture();f.api.open('security');f.field('currentPassword').value='Inachevé';assert.equal(f.api.close(),false);f.click('tab',{accountTab:'preferences'});assert.equal(f.api.getState().tab,'security');assert.equal(f.field('currentPassword').value,'Inachevé');
  assert.equal(f.api.close(true),true);assert.equal(f.api.getState().open,false);assert.equal(f.state.focusReturned,true);assert.equal(f.api.captureDraft(),null);
});
test('a refused password change preserves the fields and reports the failure centrally',async()=>{
  const f=fixture();f.state.result={ok:false,message:'Le mot de passe actuel est incorrect.'};f.api.open('security');f.fill();await f.submit();assert.equal(f.changes.length,1);assert.equal(f.field('currentPassword').value,'Actuel#Demo1');assert.notEqual(f.field('newPassword').value,'');assert.equal(f.notices.at(-1).kind,'error');assert.match(f.notices.at(-1).message,/incorrect/);assert.equal(f.api.getState().busy,false);
});
test('a successful password change clears all three values and produces no recoverable secret',async()=>{
  const f=fixture();f.api.open('security');f.fill();await f.submit();assert.equal(f.changes.length,1);assert.equal(f.field('newPassword').value,'');assert.equal(f.field('confirmation').value,'');assert.equal(f.field('currentPassword').value,'');assert.equal(f.notices.at(-1).kind,'success');assert.equal(f.api.hasUnsaved(),false);assert.deepEqual(f.api.captureDraft(),{version:1,userId:'agent1',tab:'security',preferences:null});
});
test('the local checker accepts Unicode, spaces and canonical-equivalent confirmation without trimming',async()=>{
  const f=fixture(),raw='  La fore\u0302t accueille nos longues histoires 47!  ';f.api.open('security');f.fill(' Ancien avec espaces ',raw,raw.normalize('NFC'));await f.submit();assert.equal(f.changes.length,1);assert.equal(f.changes[0].newPassword,raw);assert.equal(f.changes[0].currentPassword,' Ancien avec espaces ');
});
test('the backend is not called for an incomplete, short or mismatched new password',async()=>{
  const f=fixture();f.api.open('security');await f.submit();assert.equal(f.changes.length,0);f.fill('Ancien','court');await f.submit();assert.equal(f.changes.length,0);f.fill('Ancien','Des nuages traversent 47 collines !','Autre phrase de confirmation');await f.submit();assert.equal(f.changes.length,0);assert.match(f.notices.at(-1).message,/confirmation/);
});
test('a pending password change blocks duplicate submission and a forced close ignores its late result',async()=>{
  const f=fixture();let finish;f.state.change=()=>new Promise(resolve=>{finish=resolve;});f.api.open('security');f.fill();await f.submit();assert.equal(f.api.getState().busy,true);await f.submit();assert.equal(f.changes.length,1);assert.equal(f.api.close(),false);f.api.close(true);const before=f.notices.length;finish({ok:true,message:'Succès tardif'});await new Promise(resolve=>setImmediate(resolve));assert.equal(f.notices.length,before);assert.equal(f.api.getState().open,false);
});
test('preferences are saved explicitly, applied once, and cannot select a forbidden module',async()=>{
  const f=fixture();f.api.open('preferences');assert.doesNotMatch(f.html(),/value="finance"/);f.field('theme').value='dark';f.field('density').value='comfortable';f.field('reduceMotion').checked=true;assert.equal(f.writes.length,0);assert.equal(f.api.hasUnsaved(),true);f.field('homeModule').value='finance';await f.submit();assert.equal(f.writes.length,0);f.field('homeModule').value='office';await f.submit();assert.equal(f.writes.length,1);assert.deepEqual(f.applied[0],{theme:'dark',density:'comfortable',homeModule:'office',reduceMotion:true});assert.equal(f.api.hasUnsaved(),false);assert.equal(f.notices.at(-1).kind,'success');
});
test('raw preference recovery is restricted to the current account and does not commit any setting',()=>{
  const f=fixture();f.api.open('preferences');f.field('theme').value='dark';f.field('homeModule').value='office';f.field('reduceMotion').checked=true;const draft=f.api.captureDraft();f.api.close(true);assert.equal(f.api.restoreDraft(draft).ok,true);assert.equal(f.field('theme').value,'dark');assert.equal(f.field('homeModule').value,'office');assert.equal(f.field('reduceMotion').checked,true);assert.equal(f.api.hasUnsaved(),true);assert.equal(f.writes.length,0);assert.equal(f.applied.length,0);
  assert.equal(f.api.restoreDraft({...draft,userId:'dir'}).ok,false);f.api.close(true);assert.equal(f.api.restoreDraft({...draft,secret:'impossible'}).ok,false);assert.equal(f.api.restoreDraft({...draft,preferences:{...draft.preferences,newPassword:'impossible'}}).ok,false);assert.equal(f.api.restoreDraft({...draft,preferences:{...draft.preferences,homeModule:'finance'}}).ok,false);assert.equal(f.api.restoreDraft({...draft,tab:'security'}).ok,false);
});
test('each existing role has the same four sections while inactive and unknown profiles cannot open them',()=>{
  for(const role of ['agent','sec','hier','dir']){const f=fixture(role);assert.equal(f.api.open('preferences'),true);assert.equal((f.html().match(/role="tab"/g)||[]).length,4);assert.equal(/value="finance"/.test(f.html()),role!=='agent');f.api.close(true);f.state.actor.active=false;assert.equal(f.api.open(),false);}
  const f=fixture();f.state.actor.role='admin';assert.equal(f.api.open(),false);
});
test('read-only authentication state disables save and guide navigation preserves a dirty form',()=>{
  const f=fixture();f.state.readonly=true;f.api.open('security');assert.match(f.html(),/data-account-save disabled/);assert.match(f.html(),/Stockage indisponible/);f.api.close(true);f.state.readonly=false;f.api.open('help');f.click('guide');assert.equal(f.guides.length,1);assert.deepEqual(f.guides[0],{module:'courrier'});assert.equal(f.api.getState().open,false);assert.equal(f.writes.length,0);
});
test('keyboard tab navigation uses native tab semantics and refuses discarding unsaved preferences',()=>{
  const f=fixture();f.api.open('preferences');f.field('theme').value='dark';const tab=f.ids.get('account-tab-preferences');f.events.keydown({target:tab,key:'ArrowRight',preventDefault(){}});assert.equal(f.api.getState().tab,'preferences');f.state.allow=true;f.events.keydown({target:tab,key:'End',preventDefault(){}});assert.equal(f.api.getState().tab,'help');assert.equal(f.writes.length,0);assert.match(f.html(),/sans test réseau/);
});
test('the browser adapter refuses opening settings when the retained actor has no valid authentication session',()=>{
  let created=0;const context=vm.createContext({U:{id:'agent1',role:'agent',active:true},sigaIsActiveUser:()=>true,SigaAccountAuth:{isSessionValid:()=>false},document:{addEventListener(){},querySelector(){return null;},createElement(){created++;}}});context.window=context;
  vm.runInContext(fs.readFileSync(path.join(__dirname,'../assets/account.js'),'utf8'),context);assert.equal(context.SigaAccount.open('security'),false);assert.equal(created,0);assert.equal(context.SigaAccount.captureDraft(),null);
});
test('the compact checker beside the new password reports the shared local policy and Unicode length without echoing the secret',()=>{
  const f=fixture();f.api.open('security');assert.match(f.html(),/account-password-summary/);f.fill('Ancien','La fore\u0302t accueille nos longues histoires 47!');const full=f.ids.get('account-password-progress'),mini=f.ids.get('account-password-mini-progress');assert.equal(mini.value,full.value);assert.equal(f.ids.get('account-password-mini-length').textContent,String([...f.field('newPassword').value.normalize('NFC')].length));assert.equal(f.ids.get('account-password-mini-label').textContent,f.ids.get('account-password-label').textContent);assert.doesNotMatch(f.ids.get('account-password-mini-label').textContent,/histoires/);f.api.clearSecrets();assert.equal(mini.value,0);assert.equal(f.ids.get('account-password-mini-length').textContent,'0');
});
test('full and compact checkers always expose the four required composition indicators and all nine rules',()=>{
  const f=fixture();f.api.open('security');const rules=f.ids.get('account-password-rules'),chips=f.ids.get('account-password-composition');assert.equal((rules.innerHTML.match(/data-rule=/g)||[]).length,9);assert.equal((chips.innerHTML.match(/data-composition=/g)||[]).length,4);assert.match(chips.innerHTML,/data-composition="symbol" data-met="pending"/);
  f.fill('Ancien','Une rivière tranquille traverse la vallée');assert.match(chips.innerHTML,/data-composition="upper" data-met="true"/);assert.match(chips.innerHTML,/data-composition="number" data-met="false"/);assert.match(chips.innerHTML,/data-composition="symbol" data-met="false"/);assert.ok(Number(f.ids.get('account-password-mini-percent').textContent)<100);assert.equal(f.ids.get('account-password-progress').value,Number(f.ids.get('account-password-score').textContent)/25);
  f.fill();assert.equal(f.ids.get('account-password-mini-percent').textContent,'100');assert.equal(f.ids.get('account-password-mini-completed').textContent,'9 / 9 règles');assert.equal((chips.innerHTML.match(/data-met="true"/g)||[]).length,4);assert.equal(f.ids.get('account-password-completed').textContent,'9 / 9 critères');
});
test('composition failures block saveCurrent before any credential write and preserve the input',async()=>{
  const f=fixture();f.api.open('security');f.fill('Ancien','Une phrase longue sans chiffre ni ponctuation');const result=await f.api.saveCurrent();assert.deepEqual(result,{ok:false,notified:true});assert.equal(f.changes.length,0);assert.equal(f.notices.at(-1).kind,'error');assert.equal(f.field('newPassword').value,'Une phrase longue sans chiffre ni ponctuation');assert.deepEqual(f.api.captureDraft(),{version:1,userId:'agent1',tab:'security',preferences:null});
});
test('saveCurrent delegates the active security or preference form without returning any field value',async()=>{
  const f=fixture();assert.equal((await f.api.saveCurrent()).notified,false);f.api.open('account');assert.equal((await f.api.saveCurrent()).ok,false);f.click('tab',{accountTab:'preferences'});f.field('theme').value='dark';assert.deepEqual(await f.api.saveCurrent(),{ok:true,notified:true});assert.equal(f.writes.length,1);f.click('tab',{accountTab:'security'});f.fill();assert.deepEqual(await f.api.saveCurrent(),{ok:true,notified:true});assert.equal(f.changes.length,1);assert.equal(f.field('newPassword').value,'');assert.doesNotMatch(JSON.stringify(f.api.captureDraft()),/collines|Actuel/);
});
test('saveCurrent refuses a duplicate request while the shared password save is pending',async()=>{
  const f=fixture();let finish;f.state.change=()=>new Promise(resolve=>{finish=resolve;});f.api.open('security');f.fill();const pending=f.api.saveCurrent();assert.equal(f.api.getState().busy,true);const duplicate=await f.api.saveCurrent();assert.equal(duplicate.ok,false);assert.equal(duplicate.notified,false);assert.match(duplicate.message,/cours/);assert.equal(f.changes.length,1);finish({ok:true,message:'Mot de passe enregistré.'});assert.deepEqual(await pending,{ok:true,notified:true});
});
