const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const source = fs.readFileSync(path.join(__dirname, '../assets/theme-init.js'), 'utf8');
function boot({ dark = false, saved = null, denied = false } = {}) {
  const listeners = new Map(), changes = [], writes = [];
  const system = { matches: dark, addEventListener(type, callback) { this.onChange = callback; } };
  const element = { dataset: {}, style: {} }, meta = { content: '' };
  const storage = new Map(saved === null ? [] : [['courier-rony:theme', saved]]);
  const window = {
    matchMedia(query) { assert.equal(query, '(prefers-color-scheme: dark)'); return system; },
    addEventListener(type, callback) { listeners.set(type, callback); },
    dispatchEvent(event) { changes.push(event); }
  };
  const context = { window, document: { documentElement: element, querySelector() { return meta; } }, localStorage: {
    getItem(key) { if (denied) throw Error('Storage denied'); return storage.get(key) ?? null; },
    setItem(key, value) { if (denied) throw Error('Storage denied'); writes.push([key, value]); storage.set(key, value); }
  }, CustomEvent: class { constructor(type, options) { this.type = type; this.detail = options.detail; } } };
  vm.runInNewContext(source, context);
  return { appearance: window.CourierAppearance, element, meta, changes, writes, system,
    systemTheme(next) { system.matches = next; system.onChange(); },
    crossTab(key, newValue) { listeners.get('storage')({ key, newValue }); }
  };
}

test('first paint follows the device theme unless Palatin has a saved choice', () => {
  for (const dark of [false, true]) {
    const state = boot({ dark });
    assert.equal(state.element.dataset.theme, dark ? 'dark' : 'light');
    assert.equal(state.element.style.colorScheme, dark ? 'dark' : 'light');
    assert.equal(state.meta.content, dark ? '#0b0f14' : '#161b22');
  }
  assert.equal(boot({ dark: true, saved: 'light' }).appearance.getTheme(), 'light');
  assert.equal(boot({ dark: false, saved: 'dark' }).appearance.getTheme(), 'dark');
  assert.equal(boot({ dark: true, saved: 'another-app-value' }).appearance.getTheme(), 'dark');
});

test('an explicit choice persists under an app-specific key and is restored on reload', () => {
  const state = boot();
  state.appearance.setTheme('dark');
  assert.equal(state.element.dataset.theme, 'dark');
  assert.deepEqual(state.writes, [['courier-rony:theme', 'dark']]);
  assert.equal(state.changes.at(-1).type, 'courier:themechange');
  assert.equal(state.changes.at(-1).detail.theme, 'dark');
  assert.equal(boot({ saved: state.writes[0][1] }).appearance.getTheme(), 'dark');
  state.appearance.setTheme('unexpected');
  assert.equal(state.appearance.getTheme(), 'dark');
  assert.equal(state.writes.length, 1);
});

test('blocked storage still allows changing appearance without losing the session choice', () => {
  const state = boot({ dark: true, denied: true });
  assert.equal(state.appearance.getTheme(), 'dark');
  assert.doesNotThrow(() => state.appearance.setTheme('light'));
  state.systemTheme(true);
  assert.equal(state.element.dataset.theme, 'light');
  assert.equal(state.writes.length, 0);
});

test('system changes are followed until an explicit theme is selected', () => {
  const state = boot();
  state.systemTheme(true);
  assert.equal(state.element.dataset.theme, 'dark');
  state.appearance.setTheme('light');
  state.systemTheme(false);
  state.systemTheme(true);
  assert.equal(state.element.dataset.theme, 'light');
  state.crossTab('courier-rony:theme', null);
  assert.equal(state.element.dataset.theme, 'dark');
  state.systemTheme(false);
  assert.equal(state.element.dataset.theme, 'light');
});

test('another Palatin tab can change the theme while unrelated application events are ignored', () => {
  const state = boot();
  state.crossTab('another-app:theme', 'dark');
  assert.equal(state.element.dataset.theme, 'light');
  state.crossTab('courier-rony:theme', 'dark');
  assert.equal(state.element.dataset.theme, 'dark');
  assert.equal(state.meta.content, '#0b0f14');
  state.systemTheme(false);
  assert.equal(state.element.dataset.theme, 'dark');
});
