const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const {ignored,sensitive,resolveSave,exportSpecs,createKeyboard}=require('../assets/keyboard.js');
const metadata=(extra={},selectors=[])=>({surfaceId:'app',module:'courrier',screen:'list',active:true,userId:'agent1',role:'agent',has:selector=>selectors.includes(selector),...extra});
function key(name,extra={}){return{key:name,ctrlKey:true,metaKey:false,shiftKey:false,altKey:false,repeat:false,isComposing:false,defaultPrevented:false,target:null,preventDefault(){this.defaultPrevented=true;},stopPropagation(){this.stopped=true;},getModifierState:()=>false,...extra};}
function fixture(extra={},selectors=[],options={}){
  const state={active:true,user:{id:'agent1',role:extra.role||'agent'},context:metadata(extra,selectors),actions:[],notices:[],focus:null};
  const ids=new Map(),events={};
  function node(tag='div',attributes={}){
    const el={tagName:tag.toUpperCase(),dataset:{},isConnected:true,open:false,hidden:false,disabled:false,attrs:{...attributes},textContent:'',title:'',getClientRects:()=>[{}],
      setAttribute(k,v){this.attrs[k]=String(v);},getAttribute(k){return this.attrs[k]??null;},hasAttribute(k){return k in this.attrs;},closest(){return null;},querySelectorAll(){return[];},append(child){if(child.id)ids.set(child.id,child);},addEventListener(type,fn){this['on'+type]=fn;},focus(){doc.activeElement=this;state.focus=this;},showModal(){this.open=true;},close(){this.open=false;}};
    let html='',tabs=[];
    Object.defineProperty(el,'innerHTML',{get:()=>html,set(value){html=value;tabs=[...value.matchAll(/<button\b([^>]*data-keyboard-tab="([^"]+)"[^>]*)>/g)].map(match=>{const button=node('button');button.dataset.keyboardTab=match[2];button.attrs['aria-selected']=/aria-selected="true"/.test(match[1])?'true':'false';button.closest=selector=>selector==='[data-keyboard-tab]'?button:null;return button;});}});
    el.querySelector=selector=>selector.includes('aria-selected="true"')?tabs.find(item=>item.attrs['aria-selected']==='true'):null;
    el.tabs=()=>tabs;
    return el;
  }
  const surface=node(),map=new Map();surface.id=state.context.surfaceId;surface.querySelectorAll=selector=>map.get(selector)||[];surface.querySelector=selector=>map.get(selector)?.[0]||null;state.context.surface=surface;
  const doc={activeElement:node('input'),body:{append(el){ids.set(el.id,el);}},createElement:tag=>node(tag),querySelector:selector=>ids.get(selector.replace(/^#/,''))||null,querySelectorAll:()=>[],addEventListener(type,fn){events[type]=fn;}};
  const env={document:doc,getUser:()=>state.user,isActive:()=>state.active,isVisible:()=>true,getRoute:()=>({module:state.context.module}),notify:(message,opts)=>state.notices.push({message,...opts}),inspect(){const dialog=ids.get('keyboard-dialog');return dialog?.open?{...state.context,surface:dialog,surfaceId:'keyboard-dialog',has:()=>false}:state.context;},...options};
  if(options.perform!==false&&!env.perform)env.perform=async(spec)=>{state.actions.push(spec);return{handled:true,delegated:true};};
  if(options.perform===false)delete env.perform;
  const api=createKeyboard(env);
  return{api,state,doc,events,ids,map,surface,node,env,dialog:()=>ids.get('keyboard-dialog')};
}

test('native text/system shortcuts, composition, AltGraph and handled events are not intercepted',async()=>{
  const f=fixture();
  for(const name of ['a','b','c','i','u','v','x','y','z','n','t','w','r']){const event=key(name);assert.equal(await f.api.handle(event),false);assert.equal(event.defaultPrevented,false);}
  for(const flags of [{isComposing:true},{keyCode:229},{altKey:true},{getModifierState:()=>true},{ctrlKey:true,metaKey:true},{defaultPrevented:true}])assert.equal(await f.api.handle(key('s',flags)),false);
  assert.equal(f.state.actions.length,0);assert.equal(ignored(key('s',{repeat:true})),true);
});

test('revealed PIN, named passwords and explicit sensitive markers are recognized without reading values',()=>{
  for(const extra of [{id:'pin'},{name:'pin'},{id:'currentPassword'},{autocomplete:'new-password'},{type:'password'},{closest:()=>({})}]){
    const field={type:'text',id:'',name:'',closest:()=>null,...extra};Object.defineProperty(field,'value',{get(){throw Error('Never read a secret');}});assert.equal(sensitive(field),true);
  }
  assert.equal(sensitive({type:'text',id:'ordinary',name:'ordinary',closest:()=>null}),false);
});

test('save mapping selects only actual draft and explicit eligible forms across modules',()=>{
  const cases=[
    [{surfaceId:'correspondence-dialog',screen:'edit'},['[data-act="draft"]'],'letter-draft'],
    [{surfaceId:'office-dialog'},['#office-form'],'office-save'],
    [{surfaceId:'finance-dialog',role:'hier'},['#finance-form'],'finance-draft'],
    [{surfaceId:'decisions-dialog',role:'sec'},['#decisions-form','[name="instruction"]'],'decision-save'],
    [{surfaceId:'resources-dialog',role:'dir'},['#resources-form','[name="inventory"]'],'resource-save'],
    [{surfaceId:'resources-dialog',role:'agent'},['#resources-form','[name="reason"]'],'resource-save'],
    [{surfaceId:'attendance-dialog',role:'sec'},['#attendance-form','[name="noms"]'],'attendance-save'],
    [{surfaceId:'attendance-dialog',role:'sec'},['#attendance-form','[name="value"]'],'attendance-save'],
    [{surfaceId:'personnel-dialog',role:'sec'},['[data-staff-panel="create"] [data-mx="person-save"]'],'person-create'],
    [{surfaceId:'personnel-dialog',role:'sec'},['[data-staff-panel="contact"] [data-mx="staff-save-contact"]'],'person-contact'],
    [{module:'workflow',role:'sec'},['#siga-wfsteps','[data-mx="workflow-save"]'],'workflow-proposal'],
    [{module:'administration',role:'dir'},['#siga-setting-name','[data-mx="settings-save"]'],'administration-settings']
  ];
  for(const [context,available,id]of cases)assert.equal(resolveSave(metadata(context,available))?.id,id,id);
});

test('validation, receipt, movement, grade, transfer, withdrawal and review never become save shortcuts',()=>{
  const cases=[
    [{surfaceId:'correspondence-dialog',screen:'review'},['[data-act="draft"]','[data-act="secok"]']],
    [{surfaceId:'finance-dialog',role:'dir'},['[data-finance-action="approve"]','[data-finance-action="pay"]']],
    [{surfaceId:'decisions-dialog',role:'dir'},['#decisions-form','[name="progress"]','[data-decisions-review="close"]']],
    [{surfaceId:'attendance-dialog',role:'sec'},['#attendance-form','[name="confirm"]']],
    [{surfaceId:'attendance-dialog',role:'sec'},['#attendance-form','[name="recipient"]']],
    [{surfaceId:'resources-dialog',role:'dir'},['#resources-form','[name="action"]']],
    [{surfaceId:'resources-dialog',role:'sec'},['#resources-form','[name="result"]']],
    [{surfaceId:'personnel-dialog',role:'dir'},['[data-mx="staff-save-grade"]','[data-mx="staff-transfer-save"]','[data-mx="staff-delete-confirm"]']],
    [{surfaceId:'finance-dialog',role:'agent'},['#finance-form']],
    [{surfaceId:'attendance-dialog',role:'dir'},['#attendance-form','[name="noms"]']]
  ];
  for(const [context,available]of cases)assert.equal(resolveSave(metadata(context,available)),null,JSON.stringify(context));
});

test('Ctrl and Cmd save delegate once, consume key repeat and never emit a fabricated success',async()=>{
  for(const modifiers of [{ctrlKey:true,metaKey:false},{ctrlKey:false,metaKey:true}]){
    const f=fixture({surfaceId:'correspondence-dialog',screen:'edit'},['[data-act="draft"]']);
    const event=key('s',modifiers);await f.api.handle(event);assert.equal(event.defaultPrevented,true);assert.equal(f.state.actions[0].id,'letter-draft');
    const repeat=key('s',{...modifiers,repeat:true});await f.api.handle(repeat);assert.equal(repeat.defaultPrevented,true);assert.equal(f.state.actions.length,1);assert.equal(f.state.notices.length,0);
  }
});

test('an expired session or changed actor prevents delegation and keeps the form untouched',async()=>{
  const f=fixture({surfaceId:'office-dialog'},['#office-form']);f.state.active=false;
  const event=key('s');await f.api.handle(event);assert.equal(event.defaultPrevented,true);assert.equal(f.state.actions.length,0);assert.equal(f.state.notices[0].kind,'info');
  f.state.active=true;f.state.user={id:'another',role:'agent'};await f.api.saveCurrent();assert.equal(f.state.actions.length,0);assert.match(f.state.notices.at(-1).message,/compte|session/);
});

test('account save delegates to the owning API, preserves its result and never inspects input values',async()=>{
  let calls=0;const f=fixture({surfaceId:'account-dialog',sensitive:true},[],{perform:false,account:()=>({async saveCurrent(){calls++;return{ok:false,notified:true};}})});
  const result=await f.api.saveCurrent();assert.equal(calls,1);assert.equal(result.ok,false);assert.equal(f.state.notices.length,0);
  const g=fixture({surfaceId:'account-dialog'},[],{perform:false,account:()=>({async saveCurrent(){return{ok:false,notified:false,message:'Choisissez Sécurité ou Préférences.'};}})});
  await g.api.saveCurrent();assert.match(g.state.notices[0].message,/Sécurité/);
});

test('duplicate asynchronous saves are blocked while the module owns the transaction',async()=>{
  let release,calls=0;const f=fixture({surfaceId:'account-dialog'},[],{perform:false,account:()=>({saveCurrent(){calls++;return new Promise(resolve=>release=resolve);}})});
  const pending=f.api.saveCurrent();assert.equal(f.api.getState().busy,true);const second=await f.api.saveCurrent();assert.equal(second.busy,true);assert.equal(calls,1);release({ok:true,notified:true});await pending;assert.equal(f.api.getState().busy,false);
});

test('letter save uses the existing autosave API and reports success only after a confirmed write',async()=>{
  let good=true,calls=0;const f=fixture({surfaceId:'correspondence-dialog',screen:'edit'},['[data-act="draft"]'],{perform:false,saveLetter(){calls++;return good;}});
  assert.equal((await f.api.saveCurrent()).ok,true);assert.equal(f.state.notices[0].kind,'success');
  good=false;assert.equal((await f.api.saveCurrent()).ok,false);assert.equal(f.state.notices.at(-1).kind,'error');assert.equal(calls,2);assert.equal(f.surface.open,false,'Keyboard never closes or renders the editor');
});

test('letter PDF delegates to its existing export API without clicking an arbitrary page element',async()=>{
  let printed=0;const f=fixture({surfaceId:'correspondence-dialog',canPrintLetter:true},['#paper'],{perform:false,printLetter(){printed++;}});
  await f.api.handle(key('p'));assert.equal(printed,1);assert.equal(f.state.notices.length,0);
});

test('an eligible form uses its unique submitter and invalid required fields produce a central failure',async()=>{
  const f=fixture({surfaceId:'finance-dialog',role:'sec'},['#finance-form'],{perform:false});let submits=0,valid=false;
  const form=f.node('form'),button=f.node('button');form.noValidate=false;form.reportValidity=()=>valid;form.querySelectorAll=()=>[button];form.requestSubmit=submitter=>{assert.equal(submitter,button);submits++;};f.map.set('#finance-form',[form]);
  await f.api.saveCurrent();assert.equal(submits,0);assert.equal(f.state.notices[0].kind,'error');valid=true;await f.api.saveCurrent();assert.equal(submits,1);
  form.querySelectorAll=()=>[button,f.node('button')];await f.api.saveCurrent();assert.equal(submits,1);assert.match(f.state.notices.at(-1).message,/explicitement/);
});

test('search focuses a unique current-surface field and otherwise preserves native browser find',async()=>{
  const f=fixture({module:'office'});let selected=0;const field=f.node('input');field.select=()=>selected++;f.map.set('[data-office-search]',[field]);const event=key('f');await f.api.handle(event);assert.equal(event.defaultPrevented,true);assert.equal(f.doc.activeElement,field);assert.equal(selected,1);
  const g=fixture({surfaceId:'office-dialog',module:'office'}),native=key('f');await g.api.handle(native);assert.equal(native.defaultPrevented,false);
});

test('Formation search is focused without loading or exporting a manual',async()=>{
  const f=fixture({module:'training'}),field=f.node('input');let selected=0;field.select=()=>selected++;f.map.set('#training-query',[field]);
  const event=key('f');await f.api.handle(event);assert.equal(event.defaultPrevented,true);assert.equal(f.doc.activeElement,field);assert.equal(selected,1);assert.equal(f.state.actions.length,0);
});

test('the manuals button closes keyboard help before requesting Formation and never saves beneath it',async()=>{
  let opened=0;const f=fixture({surfaceId:'office-dialog'},['#office-form'],{openTraining(){assert.equal(f.api.getState().open,false);opened++;}});
  f.api.openHelp();assert.match(f.dialog().innerHTML,/data-keyboard-training/);assert.doesNotMatch(f.dialog().innerHTML,/href="\.\/assets\/docs/);
  const button=f.node('button',{'data-keyboard-training':''});button.closest=()=>button;await f.events.click({target:button});
  assert.equal(opened,1);assert.equal(f.state.actions.length,0);
  f.api.openHelp();f.state.active=false;await f.events.click({target:button});assert.equal(opened,1);assert.equal(f.api.getState().open,true);
});

test('print selects a sole existing PDF, offers choice for several and preserves native print without a document',async()=>{
  const f=fixture({module:'administration',role:'sec'},['[data-mx="annual-print"]']);await f.api.handle(key('p'));assert.equal(f.state.actions[0].id,'calendar-pdf');
  const g=fixture({module:'attendance',role:'sec'},['[data-att-action="print-list"]','[data-att-action="print-pack"]']);const event=key('p');await g.api.handle(event);assert.equal(g.api.getState().open,true);assert.equal(g.api.getState().tab,'exports');assert.equal(g.state.actions.length,0);assert.equal(g.api.getState().exports.length,2);
  const h=fixture(),native=key('p');await h.api.handle(native);assert.equal(native.defaultPrevented,false);
});

test('account, PIN, result and mandatory windows block print even when focus is a harmless button or help above them',async()=>{
  for(const context of [{surfaceId:'account-dialog'},{surfaceId:'modal'},{surfaceId:'siga-feedback-dialog'},{surfaceId:'keyboard-dialog',protectedPrint:true},{surfaceId:'pwa-update-dialog',priority:true}]){
    const f=fixture(context);const event=key('p');await f.api.handle(event);assert.equal(event.defaultPrevented,true);assert.equal(f.state.actions.length,0);
  }
});

test('exports respect roles and expose only currently available formats',()=>{
  const available=['[data-finance-action="export"]','[data-att-action="export"]','[data-mx="backup-export"]','[data-res-action="csv"]'];
  assert.deepEqual(exportSpecs(metadata({role:'agent'},available)).map(item=>item.id),['resources-csv']);
  assert.deepEqual(exportSpecs(metadata({role:'hier'},available)).map(item=>item.id),['finance-csv','resources-csv']);
  assert.deepEqual(exportSpecs(metadata({role:'sec'},available)).map(item=>item.id),['business-backup','finance-csv','resources-csv','attendance-json']);
  assert.deepEqual(exportSpecs(metadata({active:false,role:'sec'},available)),[]);
});

test('the existing Priorities CSV is offered to each active role and never to an inactive context',()=>{
  for(const role of ['agent','sec','hier','dir'])assert.deepEqual(exportSpecs(metadata({module:'pilotage',role},['[data-hub-export]'])).map(({id,selector,format})=>({id,selector,format})),[{id:'priorities-csv',selector:'[data-hub-export]',format:'csv'}]);
  assert.deepEqual(exportSpecs(metadata({module:'pilotage',role:'agent',active:false},['[data-hub-export]'])),[]);
});

test('the export chooser executes only the selected format and rejects a changed originating view',async()=>{
  for(const changed of [false,true]){
    const f=fixture({module:'decisions',role:'sec'},['[data-decisions-export="csv"]','[data-decisions-export="json"]']);f.api.openExports();
    if(changed)f.state.context={...f.state.context,module:'office'};
    const button=f.node('button');button.dataset.keyboardExport='decisions-json';button.closest=()=>button;
    f.events.click({target:button});await new Promise(resolve=>setImmediate(resolve));
    assert.equal(f.api.getState().open,false);assert.deepEqual(f.state.actions.map(action=>action.id),changed?[]:['decisions-json']);
    if(changed)assert.match(f.state.notices.at(-1).message,/vue|droits/);
  }
});

test('F1 and export help provide true tab panels, stable focus and protect the form underneath',async()=>{
  const f=fixture({surfaceId:'office-dialog'},['#office-form']);const original=f.doc.activeElement;
  await f.api.handle(key('F1',{ctrlKey:false}));assert.equal(f.api.getState().open,true);assert.match(f.dialog().innerHTML,/role="tabpanel"/);assert.match(f.dialog().innerHTML,/aria-controls="keyboard-panel-exports"/);
  const tab=f.dialog().tabs().find(button=>button.dataset.keyboardTab==='keys');await f.api.handle(key('ArrowRight',{ctrlKey:false,target:tab}));assert.equal(f.api.getState().tab,'exports');assert.equal(f.doc.activeElement.dataset.keyboardTab,'exports');
  await f.api.handle(key('s'));assert.equal(f.state.actions.length,0,'Help never saves the form behind it');
  f.api.close();assert.equal(f.doc.activeElement,original);await f.api.handle(key('s',{shiftKey:true}));assert.equal(f.api.getState().tab,'exports');assert.equal(f.state.actions.length,0);
});

test('global command is left to the shell once, while protected windows prevent it',async()=>{
  const f=fixture(),event=key('k');assert.equal(await f.api.handle(event),false);assert.equal(event.defaultPrevented,false);assert.equal(f.api.canUseGlobalShortcut(event),true);
  const g=fixture({surfaceId:'account-dialog'}),blocked=key('k');assert.equal(await g.api.handle(blocked),true);assert.equal(blocked.defaultPrevented,true);assert.equal(g.api.canUseGlobalShortcut(key('k')),false);
});

test('shell Escape closes only its own modal and respects already handled or composing events',()=>{
  const source=fs.readFileSync(require.resolve('../assets/siga-shell.js'),'utf8'),start=source.indexOf("document.addEventListener('keydown', event => {"),end=source.indexOf("window.addEventListener('beforeunload'",start);assert.ok(start>=0&&end>start);
  let listener,closed=0;const modal={hidden:false},account={id:'account-dialog'};
  const document={activeElement:{closest:()=>account},querySelector:()=>null,querySelectorAll:()=>[modal,account],getElementById:()=>modal,addEventListener(type,fn){listener=fn;}};
  vm.runInNewContext(source.slice(start,end),{document,window:{},U:{id:'agent1'},closeModal(){closed++;},sigaCommand(){}});
  listener(key('Escape',{ctrlKey:false,target:{closest:()=>account}}));assert.equal(closed,0);
  listener(key('Escape',{ctrlKey:false,target:{closest:()=>modal}}));assert.equal(closed,1);
  listener(key('Escape',{ctrlKey:false,isComposing:true,target:{closest:()=>modal}}));assert.equal(closed,1);
});
