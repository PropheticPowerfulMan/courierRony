const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const { auditContrast, parseColor, composite, contrastRatio } = require('../scripts/lib/contrast-audit.cjs');

test('WCAG math preserves alpha and the standard black/white ratio', () => {
  assert.equal(contrastRatio(parseColor('#000'), parseColor('#fff')), 21);
  assert.equal(contrastRatio(parseColor('#777'), parseColor('#fff')).toFixed(3), '4.478');
  assert.deepEqual(composite([255, 255, 255, .5], [0, 0, 0, 1]), [127.5, 127.5, 127.5, 1]);
  assert.deepEqual(composite([255, 0, 0, .5], [0, 0, 255, .5]), [170, 0, 85, .75]);
  assert.deepEqual(composite([0, 0, 0, 0], [0, 0, 0, 0]), [0, 0, 0, 0]);
});

test('computed modern sRGB, legacy rgba, percentages and hex alpha parse without guessing other spaces', () => {
  assert.deepEqual(parseColor('color(srgb 0.5 0.25 1 / 80%)'), [127.5, 63.75, 255, .8]);
  assert.deepEqual(parseColor('rgb(100% 0% 0% / 50%)'), [254.99999999999997, 0, 0, .5]);
  assert.deepEqual(parseColor('rgba(12, 24, 36, 0.4)'), [12, 24, 36, .4]);
  assert.deepEqual(parseColor('#1234'), [17, 34, 51, 68 / 255]);
  assert.equal(parseColor('oklch(.6 .1 30)'), null);
  assert.equal(parseColor('rgb(1 nope 3)'), null);
});

// Minimal layout fixture: the browser runner supplies real Chromium geometry.
// These fixtures exercise traversal decisions and layering without jsdom or a
// mock CSS parser that could silently substitute application styles.
function fixture() {
  const full = { left: 0, top: 0, right: 600, bottom: 40, width: 600, height: 40 };
  const base = { color: 'rgb(0, 0, 0)', backgroundColor: 'rgba(0, 0, 0, 0)', backgroundImage: 'none', display: 'block', visibility: 'visible', opacity: '1', contentVisibility: 'visible', clip: 'auto', clipPath: 'none', overflow: 'visible', position: 'static', mixBlendMode: 'normal', filter: 'none', fontSize: '16px', fontWeight: '400', content: 'none' };
  function element(name, attributes = {}, style = {}, parent) {
    const node = {
      nodeType: 1, localName: name, attributes, id: attributes.id || '', children: [], texts: [], parentElement: parent || null,
      style, pseudo: {}, bounds: { ...full }, open: Object.hasOwn(attributes, 'open'), disabled: Object.hasOwn(attributes, 'disabled'), value: '', type: '', placeholder: '', selectedOptions: [],
      matches(selector) {
        return selector.split(',').some(raw => {
          const s = raw.trim();
          if (s === ':disabled') return this.disabled;
          const attr = s.match(/^\[([^=\]]+)(?:="([^"]*)")?\]$/);
          if (attr) return attr[1] in this.attributes && (attr[2] === undefined || String(this.attributes[attr[1]]) === attr[2]);
          return this.localName === s;
        });
      },
      closest(selector) { for (let current = this; current; current = current.parentElement) if (current.matches(selector)) return current; return null; },
      contains(other) { for (let current = other; current; current = current.parentElement) if (current === this) return true; return false; },
      getClientRects() { return [this.bounds]; }, getBoundingClientRect() { return this.bounds; },
      querySelectorAll() { return this.children.flatMap(child => [child, ...child.querySelectorAll('*')]); }
    };
    if (parent) parent.children.push(node);
    return node;
  }
  const html = element('html');
  const body = element('body', {}, { backgroundColor: 'rgb(255, 255, 255)' }, html);
  const textNodes = [];
  function text(parent, value) { const node = { nodeValue: value, parentElement: parent }; textNodes.push(node); parent.texts.push(node); return node; }
  function computed(node, pseudo) {
    const inherited = node.parentElement ? computed(node.parentElement) : base;
    const style = { ...base, color: inherited.color, fontSize: inherited.fontSize, fontWeight: inherited.fontWeight, ...node.style };
    return pseudo ? { ...base, color: style.color, fontSize: style.fontSize, fontWeight: style.fontWeight, ...node.pseudo[pseudo] } : style;
  }
  const document = {
    body, defaultView: { innerWidth: 1200, innerHeight: 800, getComputedStyle: computed },
    createTreeWalker(root) { let index = 0; const nodes = textNodes.filter(node => root.contains(node.parentElement)); return { nextNode: () => nodes[index++] || null }; },
    createRange() { let text; return { selectNodeContents(value) { text = value; }, getClientRects() { return text.parentElement.getClientRects(); } }; }
  };
  return { document, body, element, text };
}

test('audit is serializable and reports a low-contrast real text fixture', () => {
  const f = fixture();
  f.text(f.element('p', { id: 'bad' }, { color: 'rgb(119, 119, 119)' }, f.body), 'Visible text');
  const browserFunction = vm.runInNewContext('(' + auditContrast.toString() + ')');
  const result = browserFunction({ document: f.document });
  assert.equal(result.checked, 1);
  assert.equal(result.failures[0].selector, '#bad');
  assert.equal(result.failures[0].ratio, 4.478);
  assert.equal(result.failures[0].required, 4.5);
  assert.equal(result.unresolved.length, 0);
});

test('parent group opacity and translucent backgrounds are composited before contrast is assessed', () => {
  const f = fixture();
  const group = f.element('div', {}, { opacity: '.5' }, f.body);
  f.text(f.element('p', { id: 'faded' }, {}, group), 'Faded black');
  const result = auditContrast({ document: f.document });
  assert.equal(result.failures[0].color, 'rgb(128, 128, 128)');
  assert.equal(result.failures[0].ratio, 3.977);
  assert.equal(result.failures[0].background, 'rgb(255, 255, 255)');
});

test('scrollable off-viewport text remains checked, while hidden, closed, disabled and off-canvas UI is excluded', () => {
  const f = fixture();
  const scrolling = f.element('div', {}, { overflow: 'auto' }, f.body);
  const below = f.element('p', { id: 'below' }, { color: '#aaa' }, scrolling);
  below.bounds = { left: 0, top: 5000, right: 500, bottom: 5040, width: 500, height: 40 };
  f.text(below, 'Still reachable');
  f.text(f.element('p', { hidden: '' }, {}, f.body), 'Hidden');
  f.text(f.element('p', { 'aria-hidden': 'true' }, {}, f.body), 'Decorative');
  f.text(f.element('button', { disabled: '' }, {}, f.body), 'Disabled');
  const dialog = f.element('dialog', {}, {}, f.body);
  f.text(f.element('p', {}, {}, dialog), 'Closed dialog');
  const details = f.element('details', {}, {}, f.body);
  f.text(f.element('summary', {}, {}, details), 'Reachable summary');
  f.text(f.element('p', {}, {}, details), 'Closed details');
  const drawer = f.element('aside', {}, { position: 'fixed' }, f.body);
  drawer.bounds = { left: -300, top: 0, right: 0, bottom: 800, width: 300, height: 800 };
  f.text(f.element('p', {}, {}, drawer), 'Closed drawer');
  const srOnly = f.element('span', {}, { clipPath: 'inset(50%)' }, f.body);
  f.text(srOnly, 'Screen reader label');
  const result = auditContrast({ document: f.document });
  assert.equal(result.checked, 2);
  assert.deepEqual(result.failures.map(x => x.selector), ['#below']);
});

test('controls, placeholder opacity, generated text and WCAG large type are included', () => {
  const f = fixture();
  const field = f.element('input', { id: 'field' }, {}, f.body); field.value = 'Typed value';
  const placeholder = f.element('input', { id: 'placeholder' }, {}, f.body); placeholder.placeholder = 'Search'; placeholder.pseudo['::placeholder'] = { color: '#777', opacity: '.5' };
  const select = f.element('select', {}, {}, f.body); select.selectedOptions = [{ textContent: 'A label' }];
  const generated = f.element('span', {}, { color: '#aaa' }, f.body); generated.pseudo['::before'] = { content: '"Generated"', color: '#aaa' };
  f.text(f.element('strong', {}, { color: '#777', fontSize: '19px', fontWeight: '700' }, f.body), 'Large bold text');
  const result = auditContrast({ document: f.document });
  assert.equal(result.checked, 5);
  assert.deepEqual(result.failures.map(x => x.kind), ['placeholder', '::before']);
  assert.equal(result.failures.find(x => x.kind === 'placeholder').color, 'rgb(187, 187, 187)');
});

test('gradients become unresolved unless an opaque nearer surface hides them', () => {
  const f = fixture();
  const gradient = f.element('div', {}, { backgroundImage: 'linear-gradient(#fff, #000)' }, f.body);
  f.text(f.element('p', { id: 'unknown' }, {}, gradient), 'Unknown contrast');
  f.text(f.element('p', { id: 'opaque' }, { backgroundColor: '#fff' }, gradient), 'Known contrast');
  const result = auditContrast({ document: f.document });
  assert.equal(result.checked, 1);
  assert.equal(result.unresolved[0].selector, '#unknown');
  assert.equal(result.unresolved[0].reason, 'background-image-or-gradient');
  assert.equal(result.failures.length, 0);
});
