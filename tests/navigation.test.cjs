const test = require('node:test');
const assert = require('node:assert/strict');
const {fold,matches,createNavigation} = require('../assets/navigation.js');
function fixture(role = 'sec') {
  const events = {}, active = {id:role}, calls = [], nodes = {};
  const button = (key,label,keywords='') => ({dataset:{siga:key,navKeywords:keywords},textContent:label,hidden:false,getAttribute:()=>label,focus(){nodes.focus=this;}});
  let buttons = [button('courrier','Courriers'),button('resources','Matériel et dotations','inventaire équipements'),button('office','Organisation du bureau','agenda tâches')];
  if(role!=='agent') buttons.push(button('finance','Frais de fonctionnement','budgets dépenses CDF USD'));
  nodes.input = {value:'',matches:selector=>selector==='[data-nav-query]',focus(){nodes.focus=this;}};
  nodes.clear={hidden:true};nodes.count={textContent:''};nodes.empty={hidden:true};nodes.adminHeading={hidden:false};nodes.toolsHeading={hidden:false};
  const group = (key,items) => ({dataset:{navGroup:key},hidden:false,querySelectorAll:()=>items()});
  const groups = [group('admin',()=>buttons.filter(x=>x.dataset.siga==='courrier')),group('tools',()=>buttons.filter(x=>x.dataset.siga!=='courrier'))];
  const menu = {querySelector(selector){return ({'[data-nav-query]':nodes.input,'[data-nav-clear]':nodes.clear,'[data-nav-count]':nodes.count,'[data-nav-empty]':nodes.empty,'[data-nav-heading="admin"]':nodes.adminHeading,'[data-nav-heading="tools"]':nodes.toolsHeading})[selector]||null;},querySelectorAll(selector){return selector==='[data-nav-group]'?groups:buttons;},addEventListener(type,fn){assert.equal(events[type],undefined,'One listener per persistent menu');events[type]=fn;}};
  const api = createNavigation({document:{getElementById:()=>menu},getUser:()=>active,reveal:()=>calls.push('reveal'),activate:b=>{calls.push(b.dataset.siga);return true;},focusContent:()=>calls.push('content')});
  api.mount(menu);
  const key = value => {const e={target:nodes.input,key:value,preventDefault(){this.prevented=true;},stopPropagation(){this.stopped=true;}};events.keydown(e);return e;};
  return {api,menu,nodes,buttons,groups,events,calls,key,active,replaceButtons(next){buttons=next;}};
}
test('menu search accepts accents, words in any order, punctuation and synonyms',()=>{
  assert.equal(fold('ÉQUIPE — Œuvre'), 'equipe oeuvre');
  assert.equal(matches('materiel','Matériel et dotations'),true);
  assert.equal(matches('USD depenses','Frais de fonctionnement','budgets dépenses CDF USD'),true);
  assert.equal(matches('agenda','Organisation du bureau','agenda tâches'),true);
  assert.equal(matches('budget inventaire','Matériel et dotations','inventaire'),false);
});
test('filtering only hides authorized menu entries and preserves the live nodes',()=>{
  const f=fixture(), same=f.buttons[1];f.api.setQuery('materiel');
  assert.deepEqual(f.api.getState().keys,['resources']);assert.equal(f.buttons[1],same);
  assert.equal(f.groups[0].hidden,true);assert.equal(f.nodes.adminHeading.hidden,true);assert.equal(f.nodes.toolsHeading.hidden,false);
  assert.equal(f.nodes.count.textContent,'1 rubrique trouvée');assert.deepEqual(f.calls,[]);
  f.api.setQuery('introuvable');assert.equal(f.nodes.empty.hidden,false);assert.equal(f.nodes.clear.hidden,false);
  f.api.setQuery('');assert.equal(f.nodes.empty.hidden,true);assert.equal(f.nodes.clear.hidden,true);assert.equal(f.buttons.every(x=>!x.hidden),true);
});
test('search cannot expose a financial module absent from the Agent menu',()=>{
  const f=fixture('agent');f.api.setQuery('budget');assert.deepEqual(f.api.getState().keys,[]);
  assert.equal(f.nodes.empty.hidden,false);assert.equal(f.buttons.some(x=>x.dataset.siga==='finance'),false);
});
test('keyboard search selects a result once and Escape clears without closing the drawer',()=>{
  const f=fixture();f.api.setQuery('materiel');f.key('ArrowDown');assert.equal(f.nodes.focus,f.buttons[1]);
  f.key('Enter');assert.deepEqual(f.calls,['resources','content']);
  const escape=f.key('Escape');assert.equal(escape.stopped,true);assert.equal(escape.prevented,true);assert.equal(f.api.getState().query,'');
  assert.equal(f.key('Escape').stopped,undefined);
});
test('rendering keeps the query for the same account without duplicate event handlers and resets on account change',()=>{
  const f=fixture();f.api.setQuery('agenda');const previousInput=f.nodes.input;
  f.nodes.input={...previousInput,value:''};f.api.mount(f.menu);assert.equal(f.nodes.input.value,'agenda');
  f.active.id='another-account';f.api.mount(f.menu);assert.equal(f.nodes.input.value,'');assert.equal(f.buttons.every(x=>!x.hidden),true);
  f.api.setQuery('materiel');f.api.reset();assert.equal(f.api.getState().query,'');
});
test('collapsed menu search reveals the menu before focusing the input',()=>{
  const f=fixture();f.api.focusSearch();assert.deepEqual(f.calls,['reveal']);assert.equal(f.nodes.focus,f.nodes.input);
});
