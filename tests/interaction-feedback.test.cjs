const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const source = fs.readFileSync(path.join(__dirname, '../assets/experience.js'), 'utf8');

function boot({ reduced = false, loggedIn = true } = {}) {
  const windowEvents = new Map(), documentEvents = new Map(), timers = new Map(), frames = [];
  let nextTimer = 0;
  class Element {
    constructor() {
      this.children = []; this.dataset = {}; this.attrs = {}; this.hidden = false;
      this.style = { values: new Map(), setProperty(key, value) { this.values.set(key, value); } };
      const classes = new Set();
      this.classList = { add: value => classes.add(value), remove: value => classes.delete(value), contains: value => classes.has(value), toggle(value, force) { force ? classes.add(value) : classes.delete(value); } };
    }
    appendChild(child) { child.parent = this; this.children.push(child); return child; }
    remove() { if (this.parent) this.parent.children = this.parent.children.filter(child => child !== this); this.parent = null; }
    setAttribute(key, value) { this.attrs[key] = value; }
    removeAttribute(key) { delete this.attrs[key]; }
    hasAttribute(key) { return Object.hasOwn(this.attrs, key); }
    querySelector() { return null; }
    querySelectorAll() { return []; }
    closest(selector) { return selector === 'button' ? this.button ? this : null : selector === '#lf' ? this.login ? this : null : selector === '[aria-disabled="true"]' ? this.ariaDisabled ? this : null : null; }
    getBoundingClientRect() { return { left: 10, top: 20, width: 100, height: 40 }; }
    matches(selector) { return selector === ':popover-open' && this.popoverOpen; }
    showPopover() { this.popoverOpen = true; }
    hidePopover() { this.popoverOpen = false; }
  }
  const body = new Element(), topbar = new Element(), loginCard = new Element();
  const media = { desktop: { matches: true, addEventListener() {} }, reduced: { matches: reduced, addEventListener(type, fn) { this.onChange = fn; } } };
  const document = { body, documentElement: { dataset: { theme: 'light' } }, createElement: () => new Element(), querySelector: selector => selector === '.workspace-topbar' && loggedIn ? topbar : selector === '.siga-login-card' && !loggedIn ? loginCard : null, querySelectorAll: () => [], getElementById: () => null, addEventListener: (name, fn) => { documentEvents.set(name, fn); } };
  const window = { matchMedia: query => query.includes('min-width') ? media.desktop : media.reduced, addEventListener(name, fn, capture) { windowEvents.set(name, { fn, capture }); }, requestAnimationFrame: fn => frames.push(fn) };
  vm.runInNewContext(source, { window, document, localStorage: { getItem: () => null, setItem() {} }, setTimeout(fn) { const id = ++nextTimer; timers.set(id, fn); return id; }, clearTimeout: id => timers.delete(id) });
  const button = options => Object.assign(new Element(), { button: true, type: 'button' }, options);
  const fire = (name, target, options = {}) => windowEvents.get(name).fn({ target, button: 0, clientX: 35, clientY: 45, detail: 1, ...options });
  return { body, topbar, loginCard, button, fire, media, timers, windowEvents, frames,
    authenticate() { loggedIn = true; window.CourierExperience.refreshUI(); },
    flushFrames() { while (frames.length) frames.shift()(); },
    expire() { for (const [id, fn] of [...timers]) { timers.delete(id); fn(); } },
    layer: () => body.children.find(child => child.id === 'siga-feedback-layer') };
}

test('pointer feedback survives route replacement, appears once and releases its viewport overlay', () => {
  const app = boot(), button = app.button({ login: true, type: 'submit' });
  app.body.appendChild(button);
  app.fire('pointerdown', button);
  app.fire('click', button, { detail: 1 });
  assert.equal(button.children.length, 1, 'pointer click must not create a second wave');
  const layer = app.layer();
  assert.equal(layer.children.length, 1);
  assert.equal(layer.attrs['aria-hidden'], 'true');
  assert.equal(layer.inert, true);
  button.remove(); app.flushFrames();
  assert.equal(layer.popoverOpen, true, 'overlay must survive detached source button');
  assert.equal(app.topbar.classList.contains('siga-activation-glow'), true);
  app.expire();
  assert.equal(layer.children.length, 0);
  assert.equal(layer.hidden, true);
  assert.equal(layer.popoverOpen, false);
  assert.equal(button.children.length, 0);
  assert.equal(app.topbar.classList.contains('siga-activation-glow'), false);
});

test('keyboard activation uses the button center before document routing can replace it', () => {
  const app = boot(), button = app.button();
  assert.equal(app.windowEvents.get('click').capture, true);
  app.fire('click', button, { detail: 0, clientX: 0, clientY: 0 });
  const effect = app.layer().children[0];
  assert.equal(effect.style.values.get('--feedback-x'), '60px');
  assert.equal(effect.style.values.get('--feedback-y'), '40px');
  assert.equal(button.children.length, 1);
});

test('a login pointer held across an animation frame transfers its cue after authentication without another wave', () => {
  const app = boot({ loggedIn: false }), button = app.button({ login: true, type: 'submit' });
  app.fire('pointerdown', button); app.flushFrames();
  assert.equal(app.loginCard.classList.contains('siga-activation-glow'), true);
  app.authenticate(); app.fire('click', button, { detail: 1 });
  assert.equal(app.loginCard.classList.contains('siga-activation-glow'), false);
  assert.equal(app.topbar.classList.contains('siga-activation-glow'), true);
  assert.equal(app.layer().children.length, 1);
  assert.equal(button.children.length, 1);
  app.expire();
  assert.equal(app.topbar.classList.contains('siga-activation-glow'), false);
});

test('reduced motion and disabled controls create no effects; enabling reduction cleans active effects', () => {
  const reduced = boot({ reduced: true });
  reduced.fire('pointerdown', reduced.button());
  reduced.fire('click', reduced.button(), { detail: 0 });
  assert.equal(reduced.layer(), undefined);
  const app = boot();
  app.fire('pointerdown', app.button({ disabled: true }));
  app.fire('pointerdown', app.button({ ariaDisabled: true }));
  assert.equal(app.layer(), undefined);
  const button = app.button(); app.fire('pointerdown', button);
  app.media.reduced.matches = true; app.media.reduced.onChange(); app.flushFrames();
  assert.equal(app.layer().children.length, 0);
  assert.equal(app.layer().hidden, true);
  assert.equal(button.children.length, 0);
  assert.equal(app.timers.size, 0);
});

test('rapid repeated activation caps live effects and eventually removes every overlay child', () => {
  const app = boot(), button = app.button();
  for (let i = 0; i < 30; i++) app.fire('click', button, { detail: 0 });
  assert.equal(app.layer().children.length, 8);
  assert.equal(button.children.length, 8);
  app.flushFrames(); app.expire();
  assert.equal(app.layer().children.length, 0);
  assert.equal(button.children.length, 0);
  assert.equal(app.timers.size, 0);
});
