const test = require('node:test');
const assert = require('node:assert/strict');
const { createFeedback, normalizeFeedback, inferKind } = require('../assets/feedback.js');

const tick = async () => { for (let i = 0; i < 5; i++) await Promise.resolve(); };
function fixture({ supported = true } = {}) {
  const events = target => {
    const listeners = new Map();
    target.addEventListener = (name, fn) => { if (!listeners.has(name)) listeners.set(name, new Set()); listeners.get(name).add(fn); };
    target.removeEventListener = (name, fn) => listeners.get(name)?.delete(fn);
    target.dispatch = (name, data = {}) => { for (const fn of [...(listeners.get(name) || [])]) fn({ preventDefault() { this.prevented = true; }, stopPropagation() {}, ...data }); };
    return target;
  };
  const timers = new Map(); let nextTimer = 0, priority = false, node;
  const doc = events({ hidden: false });
  const body = { append(value) { value.isConnected = true; node = value; } }; doc.body = body; doc.activeElement = body;
  function control() { return { isConnected: true, disabled: false, hidden: false, textContent: '', innerHTML: '', closest() { return null; }, focus() { doc.activeElement = this; } }; }
  doc.createElement = () => {
    const elements = new Map();
    const dialog = events({ isConnected: false, open: false, dataset: {}, attributes: {}, style: { setProperty() {} },
      setAttribute(key, value) { this.attributes[key] = value; },
      querySelector(key) { if (!elements.has(key)) elements.set(key, control()); return elements.get(key); },
      contains(value) { return [...elements.values()].includes(value); },
      close() { this.open = false; doc.activeElement = this.previous; this.dispatch('close'); }, remove() { this.isConnected = false; }
    });
    if (supported) dialog.showModal = function () { this.previous = doc.activeElement; this.open = true; };
    return dialog;
  };
  doc.querySelector = selector => selector.includes('#pwa-update-dialog') && priority ? { open: true } : null;
  const env = events({ document: doc, setTimeout(fn, duration) { const id = ++nextTimer; timers.set(id, { fn, duration }); return id; }, clearTimeout(id) { timers.delete(id); }, CourierPWA: { getState: () => ({ updateAvailable: priority }) } });
  const api = createFeedback(env);
  return { api, env, doc, timers, control, get dialog() { return node; }, setPriority(value) { priority = value; env.dispatch('courier:pwa-state'); }, runTimer() { const [id, value] = timers.entries().next().value; timers.delete(id); value.fn(); } };
}

test('legacy results infer sensible severity and explicit kinds take precedence', () => {
  assert.equal(inferKind('Pièce enregistrée dans le dossier.'), 'success');
  assert.equal(inferKind('Enregistrement impossible : votre saisie reste ouverte.'), 'error');
  assert.equal(inferKind('Affectation enregistrée. Circuit à configurer.'), 'warning');
  assert.equal(inferKind('Choisissez une date valide.'), 'warning');
  assert.equal(normalizeFeedback({ message: 'Opération enregistrée', kind: 'error', timeout: 3000 }).timeout, 0);
  assert.equal(normalizeFeedback('Dossier enregistré').timeout, 6000);
  assert.equal(normalizeFeedback('Dossier enregistré', { autoClose: false }).timeout, 0);
});

test('native centered result uses safe text and errors remain until acknowledged', async () => {
  const f = fixture(), opener = f.control(); f.doc.activeElement = opener;
  assert.equal(f.api.show({ kind: 'error', message: '<img src=x onerror=alert(1)>' }), true);
  assert.equal(f.api.getState().open, false, 'Opening waits until the operation handler has completed');
  await tick();
  assert.equal(f.api.getState().open, true);
  assert.equal(f.dialog.attributes.role, 'alertdialog');
  assert.equal(f.dialog.querySelector('#siga-feedback-message').textContent, '<img src=x onerror=alert(1)>');
  assert.equal(f.timers.size, 0);
  f.api.dismiss(); await tick();
  assert.equal(f.doc.activeElement, opener);
  assert.equal(f.api.getState().open, false);
  f.api.destroy();
});

test('one queue aggregates identical results and never stacks native dialogs', async () => {
  const f = fixture();
  f.api.show('Enregistré'); f.api.show('Enregistré'); f.api.show({ kind: 'error', message: 'Autre opération impossible' });
  await tick();
  assert.equal(f.api.getState().count, 2);
  assert.equal(f.api.getState().pending, 1);
  assert.equal(f.timers.size, 1);
  f.runTimer(); await tick();
  assert.equal(f.api.getState().kind, 'error');
  assert.equal(f.api.getState().pending, 0);
  assert.equal(f.timers.size, 0);
  f.api.dismiss(); await tick(); assert.equal(f.api.getState().open, false);
  f.api.destroy();
});

test('interaction pauses success auto-dismiss and quiet background results are suppressed', async () => {
  const f = fixture();
  assert.equal(f.api.show('Brouillon sauvegardé', { quiet: true }), true); await tick();
  assert.equal(f.api.getState().open, false);
  f.api.show('Courrier enregistré'); await tick(); assert.equal(f.timers.size, 1);
  f.dialog.dispatch('pointerdown'); assert.equal(f.timers.size, 0);
  f.dialog.dispatch('keydown', { key: 'Escape' }); await tick(); assert.equal(f.api.getState().open, false);
  f.api.destroy();
});

test('mandatory update takes priority and queued results cannot dismiss or replace it', async () => {
  const f = fixture(); f.api.show({ kind: 'error', message: 'Échec de test' }); await tick();
  f.setPriority(true); await tick();
  assert.equal(f.api.getState().open, false); assert.equal(f.api.getState().pending, 1);
  f.api.show('Autre résultat enregistré'); f.api.dismiss(); await tick();
  assert.equal(f.api.getState().open, false); assert.equal(f.api.getState().pending, 2);
  f.setPriority(false); await tick();
  assert.equal(f.api.getState().kind, 'error');
  f.api.destroy(); assert.equal(f.timers.size, 0);
});

test('a result arriving in a hidden tab remains available until acknowledgment', async () => {
  const f = fixture(); f.doc.hidden = true;
  f.api.show('Élément enregistré'); await tick();
  assert.equal(f.timers.size, 0);
  assert.equal(f.dialog.querySelector('[data-feedback-timer]').hidden, true);
  f.doc.hidden = false; f.doc.dispatch('visibilitychange'); await tick();
  assert.equal(f.api.getState().open, true);
  f.api.destroy();
});

test('native invalid events aggregate once without canceling validation or losing the first field', async () => {
  const f = fixture(), form = {};
  const first = { ...f.control(), form, name: 'date', validity: { valueMissing: true }, labels: [{ textContent: 'Date de début' }] };
  const second = { ...f.control(), form, name: 'amount', validity: { valueMissing: true }, labels: [{ textContent: 'Montant' }] };
  let prevented = false;
  f.doc.dispatch('invalid', { target: first, preventDefault() { prevented = true; } });
  f.doc.dispatch('invalid', { target: second, preventDefault() { prevented = true; } });
  await tick();
  assert.equal(prevented, false);
  assert.equal(f.api.getState().pending, 0); assert.equal(f.api.getState().kind, 'warning');
  assert.match(f.api.getState().message, /Date de début/); assert.match(f.api.getState().message, /Montant/);
  f.api.dismiss(); await tick(); assert.equal(f.doc.activeElement, first);
  f.api.destroy();
});

test('unsupported native dialogs decline cleanly so the existing toast fallback can work', async () => {
  const f = fixture({ supported: false });
  assert.equal(f.api.show('Enregistré'), false); await tick();
  assert.equal(f.api.getState().open, false); f.api.destroy();
});
