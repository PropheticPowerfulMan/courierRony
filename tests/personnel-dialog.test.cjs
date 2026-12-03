const test = require('node:test');
const assert = require('node:assert/strict');
const {createPersonnelDialog} = require('../assets/personnel.js');
function fixture() {
  const state={stamp:'original',allow:false,confirmed:0,closed:0,conflicts:0,nodes:[]};
  const field={id:'siga-staff-name',value:'Nom initial',checked:false,focus(){state.focus=this;}};
  const panel={getAttribute:()=> 'staff-title',querySelectorAll:()=>[field],querySelector:()=>field};
  const opener={dataset:{mx:'staff-edit-contact',id:'1408'},focus(){state.focus=this;}};
  const container={panel,querySelector:selector=>selector==='[data-staff-panel]'?container.panel:null,querySelectorAll:()=>[opener],append(node){state.nodes.push(node);node.isConnected=true;}};
  const document={createElement(tag){return {tag,dataset:{},events:{},setAttribute(){},append(){},addEventListener(type,fn){this.events[type]=fn;},showModal(){this.open=true;},focus(){state.focus=this;}};}};
  const api=createPersonnelDialog({document,getRecordStamp:()=>state.stamp,confirmDiscard(){state.confirmed++;return state.allow;},close(){state.closed++;state.nodes.forEach(node=>node.isConnected=false);container.panel=null;api.mount(container);},conflict(){state.conflicts++;}});
  api.remember(opener);api.mount(container);
  return {state,field,panel,opener,container,api,get dialog(){return state.nodes.at(-1);}};
}
test('personnel opens the original form with focus and does not duplicate its dialog on remount',()=>{
  const f=fixture();assert.equal(f.dialog.open,true);assert.equal(f.state.focus,f.field);assert.equal(f.api.hasUnsaved(),false);
  f.api.mount(f.container);assert.equal(f.state.nodes.length,1);
});
test('declining close preserves raw personnel input and accepting returns focus to the action',()=>{
  const f=fixture();f.field.value='  Nom non enregistré  ';assert.equal(f.api.hasUnsaved(),true);
  assert.equal(f.api.close(),false);assert.equal(f.field.value,'  Nom non enregistré  ');assert.equal(f.state.closed,0);
  f.state.allow=true;assert.equal(f.api.close(),true);assert.equal(f.state.closed,1);assert.equal(f.state.focus,f.opener);assert.equal(f.api.hasUnsaved(),false);
});
test('a changed staff record blocks a stale save without clearing the form',()=>{
  const f=fixture();f.field.value='Correction locale';assert.equal(f.api.verifyCurrent(),true);
  f.state.stamp='new remote record';assert.equal(f.api.verifyCurrent(),false);assert.equal(f.state.conflicts,1);assert.equal(f.field.value,'Correction locale');assert.equal(f.dialog.open,true);
});
test('native Escape follows the same discard guard and cannot dismiss a dirty form silently',()=>{
  const f=fixture();f.field.value='À conserver';const event={preventDefault(){this.prevented=true;},stopPropagation(){this.stopped=true;}};
  f.dialog.events.cancel(event);assert.equal(event.prevented,true);assert.equal(event.stopped,true);assert.equal(f.state.closed,0);assert.equal(f.dialog.open,true);
});
