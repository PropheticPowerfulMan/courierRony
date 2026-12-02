const test = require('node:test');
const assert = require('node:assert/strict');
const { createFinanceFocus } = require('../assets/siga-focus.js');

function fixture({ omitBudgetLink = false, denied = false, expenseCount = 0, budgetCount = 0 } = {}) {
  const doc = { activeElement: null };
  function node(tag = 'div', className = '') {
    const element = {
      tagName: tag.toUpperCase(), className, children: [], parentElement: null,
      dataset: {}, attributes: {}, handlers: {}, hidden: false, isConnected: true, id: '', value: '',
      setAttribute(name, value) { this.attributes[name] = String(value); },
      getAttribute(name) { return this.attributes[name] ?? null; },
      matches(selector) {
        if (selector.startsWith('.')) return this.className.split(/\s+/).includes(selector.slice(1));
        if (selector.startsWith('#')) return this.id === selector.slice(1);
        if (selector === '[data-finance-jump]') return this.dataset.financeJump !== undefined;
        const match = selector.match(/^\[data-([\w-]+)(?:="([^"]+)")?\]$/);
        if (match) { const key=match[1].replace(/-([a-z])/g, (_, c)=>c.toUpperCase()); return match[2]===undefined ? this.dataset[key]!==undefined : this.dataset[key]===match[2]; }
        return this.tagName === selector.toUpperCase();
      },
      querySelectorAll(selector) { return this.children.flatMap(child => [...(child.matches(selector) ? [child] : []), ...child.querySelectorAll(selector)]); },
      querySelector(selector) { return this.querySelectorAll(selector)[0] || null; },
      append(...children) {
        for (const child of children) {
          if (child.parentElement) child.parentElement.children.splice(child.parentElement.children.indexOf(child), 1);
          child.parentElement = this; this.children.push(child);
        }
      },
      before(child) { const parent = this.parentElement; child.parentElement = parent; parent.children.splice(parent.children.indexOf(this), 0, child); },
      after(child) { const parent = this.parentElement; child.parentElement = parent; parent.children.splice(parent.children.indexOf(this)+1, 0, child); },
      addEventListener(name, callback) { (this.handlers[name] ||= []).push(callback); },
      contains(child) { return child === this || this.children.some(item => item.contains(child)); },
      closest(selector) { return this.matches(selector) ? this : this.parentElement?.closest(selector) || null; },
      focus() { doc.activeElement = this; },
      scrollIntoView(options) { this.lastScroll = options; }
    };
    element.classList = { contains: name => element.className.split(/\s+/).includes(name), add: name => { if (!element.classList.contains(name)) element.className += ' ' + name; } };
    return element;
  }
  doc.createElement = tag => node(tag);
  const root = node('body'), page = node('section', 'finance-page' + (denied ? ' finance-access-denied' : ''));
  doc.querySelectorAll = selector => root.querySelectorAll(selector); doc.querySelector = selector => root.querySelector(selector);
  const nav = node('nav', 'finance-quick-nav'), label = node('span'); nav.append(label);
  const scope = node('div', 'finance-scope'), footnote = node('p', 'finance-footnote'), note = node('div', 'finance-demo-note');
  root.append(page); page.append(nav, note, scope);
  const panels = {};
  for (const id of ['finance-synthesis', 'finance-converter', 'finance-expenses', 'finance-budgets']) {
    const panel = node('section'); panel.id = id; panels[id] = panel; page.append(panel);
    if (!(omitBudgetLink && id === 'finance-budgets')) { const tab = node('a'); tab.dataset.financeJump = id; nav.append(tab); }
  }
  const input = node('input'); input.value = '123,45'; panels['finance-converter'].append(input);
  const currency = node('select'); currency.dataset.financeFilter = 'currency'; currency.value = 'USD';
  const expenses = node('div'); expenses.dataset.financeResults = ''; panels['finance-expenses'].append(currency, expenses);
  const budgets = node('div'); budgets.dataset.financeBudgets = ''; panels['finance-budgets'].append(budgets);
  for(let i=0;i<expenseCount;i++){const row=node('article','finance-expense-row');row.dataset.recordId='expense-'+i;expenses.append(row);}
  for(let i=0;i<budgetCount;i++){const row=node('article','finance-budget-card');row.dataset.recordId='budget-'+i;budgets.append(row);}
  page.append(footnote);
  function fire(type, target, key) {
    const event = { target, key, prevented: false, stopped: false, preventDefault() { this.prevented = true; }, stopPropagation() { this.stopped = true; } };
    for (const callback of nav.handlers[type] || []) callback(event);
    return event;
  }
  return { doc, root, page, nav, scope, footnote, panels, input, fire, currency, expenses, budgets, node };
}

test('financial tabs expose every existing panel, including read-only budgets, without recreating fields', () => {
  const f = fixture({ omitBudgetLink: true });
  const focus = createFinanceFocus({ document: f.doc }); focus.mount();
  assert.equal(f.nav.attributes.role, 'tablist');
  assert.deepEqual(f.nav.querySelectorAll('a').map(x => x.dataset.financeJump), ['finance-synthesis', 'finance-expenses', 'finance-budgets', 'finance-converter']);
  assert.equal(f.panels['finance-synthesis'].hidden, false);
  assert.equal(f.panels['finance-converter'].hidden, true);
  const tab = f.nav.querySelector('[data-finance-jump="finance-converter"]');
  const event = f.fire('click', tab);
  assert.equal(event.prevented, true); assert.equal(event.stopped, true);
  assert.equal(f.panels['finance-converter'].hidden, false);
  assert.equal(f.panels['finance-synthesis'].hidden, true);
  assert.equal(f.scope.hidden, true); assert.equal(f.footnote.hidden, true);
  assert.equal(f.panels['finance-converter'].children[0], f.input);
  assert.equal(f.input.value, '123,45');
  assert.equal(f.doc.activeElement, tab);
  assert.equal(tab.attributes['aria-selected'], 'true');
  assert.equal(tab.attributes.tabindex, '0');
  assert.equal(f.panels['finance-converter'].attributes['aria-labelledby'], tab.id);
});

test('arrow keys, Home/End and Space keep a single keyboard tab stop and respect reduced motion', () => {
  const f = fixture(), focus = createFinanceFocus({ document: f.doc, reducedMotion: () => true }); focus.mount();
  const tabs = f.nav.querySelectorAll('a');
  f.fire('keydown', tabs[0], 'ArrowLeft'); assert.equal(f.doc.activeElement, tabs[3]);
  f.fire('keydown', tabs[3], 'Home'); assert.equal(f.doc.activeElement, tabs[0]);
  f.fire('keydown', tabs[0], 'End'); assert.equal(f.doc.activeElement, tabs[3]);
  f.fire('keydown', tabs[3], 'ArrowRight'); assert.equal(f.doc.activeElement, tabs[0]);
  const event = f.fire('keydown', tabs[2], ' '); assert.equal(event.prevented, true);
  assert.equal(f.doc.activeElement, tabs[2]);
  assert.equal(tabs.filter(x => x.attributes.tabindex === '0').length, 1);
  assert.equal(f.nav.lastScroll.behavior, 'auto');
  assert.equal(f.scope.hidden, false);
});

test('repeated mounting is idempotent and the last selected section belongs to the current account', () => {
  const a = fixture(); let current = 'secretary';
  const focus = createFinanceFocus({ document: a.doc, actor: () => current });
  focus.mount(a.root); focus.mount(a.root);
  assert.equal(a.nav.handlers.click.length, 1);
  assert.equal(a.page.querySelectorAll('.siga-finance-notice').length, 1);
  assert.equal(focus.select('finance-budgets', a.page, false), true);
  const b = fixture(); current = 'director'; focus.mount(b.root);
  assert.equal(b.panels['finance-synthesis'].hidden, false);
  const c = fixture(); current = 'secretary'; focus.mount(c.root);
  assert.equal(c.panels['finance-budgets'].hidden, false);
  assert.equal(c.panels['finance-synthesis'].hidden, true);
  assert.equal(focus.select('not-a-panel', c.page), false);
});

test('an explicit section anchor is honored and denied pages are never transformed', () => {
  const f = fixture(); createFinanceFocus({ document: f.doc, hash: () => '#finance-expenses' }).mount();
  assert.equal(f.panels['finance-expenses'].hidden, false);
  const denied = fixture({ denied: true }); const focus = createFinanceFocus({ document: denied.doc }); focus.mount();
  assert.equal(denied.nav.attributes.role, undefined);
  assert.equal(focus.select('finance-budgets'), false);
  assert.ok(Object.values(denied.panels).every(panel => !panel.hidden));
});

test('financial pagination retains all sixteen records and their filters while showing eight at a time', () => {
  const f = fixture({ expenseCount:16, budgetCount:11 });
  createFinanceFocus({ document:f.doc, reducedMotion:()=>true }).mount();
  const rows=[...f.expenses.children], originalCurrency=f.currency;
  const pager=f.panels['finance-expenses'].querySelector('.siga-finance-pager');
  const [previous,label,next]=pager.children;
  assert.equal(pager.hidden,false);
  assert.equal(label.textContent,'1–8 sur 16 dépenses');
  assert.equal(rows.filter(x=>!x.hidden).length,8);
  assert.ok(rows.slice(0,8).every(x=>!x.hidden));
  next.handlers.click[0]();
  assert.equal(label.textContent,'9–16 sur 16 dépenses');
  assert.equal(previous.disabled,false);assert.equal(next.disabled,true);
  assert.ok(rows.slice(0,8).every(x=>x.hidden));
  assert.ok(rows.slice(8).every(x=>!x.hidden));
  assert.deepEqual(f.expenses.children,rows);
  assert.equal(f.currency,originalCurrency);assert.equal(f.currency.value,'USD');
  previous.handlers.click[0]();assert.ok(rows.slice(0,8).every(x=>!x.hidden));
  const budgetPager=f.panels['finance-budgets'].querySelector('.siga-finance-pager');
  assert.equal(budgetPager.children[1].textContent,'1–8 sur 11 budgets');
});

test('filter refresh returns to page one and obsolete result observers are disconnected', () => {
  const observers=[];
  class Observer {
    constructor(callback){this.callback=callback;observers.push(this);}
    observe(target,options){this.target=target;this.options=options;}
    disconnect(){this.disconnected=true;}
  }
  const f=fixture({expenseCount:16,budgetCount:10});
  const focus=createFinanceFocus({document:f.doc,Observer});focus.mount();
  const pager=f.panels['finance-expenses'].querySelector('.siga-finance-pager');
  pager.children[2].handlers.click[0]();
  const filtered=f.expenses.children.slice(4,7);f.expenses.children=filtered;
  const observer=observers.find(x=>x.target===f.expenses);observer.callback();
  assert.deepEqual(observer.options,{childList:true,subtree:true});
  assert.equal(pager.hidden,true);
  assert.equal(pager.children[1].textContent,'1–3 sur 3 dépenses');
  assert.ok(filtered.every(x=>!x.hidden));
  assert.equal(f.currency.value,'USD');
  f.page.isConnected=false;focus.mount(fixture().root);
  assert.ok(observers.slice(0,2).every(x=>x.disconnected));
});
