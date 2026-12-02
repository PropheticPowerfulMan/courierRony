/* Brouillons de reprise avant mise à jour : aucune écriture dans les registres métier. */
(function (root) {
  'use strict';
  const KEY = 'siga_update_recovery_v1';
  const TAB_KEY = 'siga_update_tab_v1';
  const MAX_LENGTH = 4000000;
  const SCREENS = ['list', 'finance', 'office', 'edit', 'review', 'view'];
  const userIdValid = value => typeof value === 'string' && /^[a-z0-9_-]{1,64}$/i.test(value) && !['__proto__', 'constructor', 'prototype'].includes(value);
  const nonceValid = value => typeof value === 'string' && /^[a-z0-9_-]{12,100}$/i.test(value);
  function stringify(value) {
    const result = JSON.stringify(value, (key, item) => {
      if (['__proto__', 'constructor', 'prototype'].includes(key)) throw Error('Clé de sauvegarde invalide.');
      if (/^(password|passwd|pin|credentials|accessToken|refreshToken)$/i.test(key)) return undefined;
      if (typeof item === 'function' || typeof item === 'symbol' || typeof item === 'bigint' || typeof item === 'number' && !Number.isFinite(item)) throw Error('Valeur de sauvegarde invalide.');
      return item;
    });
    if (typeof result !== 'string' || result.length > MAX_LENGTH) throw Error('Le brouillon dépasse la capacité de sauvegarde automatique. Exportez-le avant de poursuivre.');
    return result;
  }
  function parse(raw) {
    if (typeof raw !== 'string' || !raw || raw.length > MAX_LENGTH) return null;
    try {
      const value = JSON.parse(raw);
      if (!value || value.version !== 1 || !nonceValid(value.tabId) || !nonceValid(value.id) || !userIdValid(value.userId) || !Number.isFinite(value.createdAt) || value.createdAt < 0 || !value.route || !SCREENS.includes(value.route.screen) || !value.drafts || typeof value.drafts !== 'object' || Array.isArray(value.drafts)) return null;
      if (value.sequence !== undefined && (!Number.isSafeInteger(value.sequence) || value.sequence < 0)) return null;
      for (const key of ['correspondence', 'finance', 'office']) if (value.drafts[key] !== null && (typeof value.drafts[key] !== 'object' || Array.isArray(value.drafts[key]))) return null;
      return JSON.parse(stringify(value));
    } catch (_) { return null; }
  }
  function createRecovery(env) {
    let tab = null, restoring = false, restorePromise = null, progress = null, lastPreparedId = null;
    const token = () => {
      const supplied = env.token?.();
      if (nonceValid(supplied)) return supplied;
      return (Date.now().toString(36) + Math.random().toString(36).slice(2) + Math.random().toString(36).slice(2)).slice(0, 64);
    };
    const store = name => { try { return typeof env[name] === 'function' ? env[name]() : env[name]; } catch (_) { return null; } };
    const read = (storage, key) => { try { return storage?.getItem(key) || null; } catch (_) { return null; } };
    const write = (storage, key, value) => { try { storage.setItem(key, value); return storage.getItem(key) === value; } catch (_) { return false; } };
    function tabIdentity() {
      if (tab) return tab;
      const session = store('sessionStorage');
      const stored = read(session, TAB_KEY), existing = parse(read(session, KEY));
      if (nonceValid(stored)) return tab = { id: stored, durable: true };
      if (existing) return tab = { id: existing.tabId, durable: true };
      const id = token();
      if (write(session, TAB_KEY, id)) return tab = { id, durable: true };
      try {
        const name = String(env.getWindowName?.() || ''), match = name.match(/(?:^|\n)\[siga-update-tab:([a-z0-9_-]{12,100})\](?:\n|$)/i);
        if (match) return tab = { id: match[1], durable: true };
        if (name.length <= 4000 && typeof env.setWindowName === 'function') {
          env.setWindowName(name + (name ? '\n' : '') + '[siga-update-tab:' + id + ']');
          if (String(env.getWindowName?.()).includes('[siga-update-tab:' + id + ']')) return tab = { id, durable: true };
        }
      } catch (_) {}
      return tab = { id, durable: false };
    }
    const fallbackKey = (userId, tabId) => KEY + ':' + userId + ':' + tabId;
    function collect() {
      const user = env.getUser?.();
      if (!user) return null;
      if (!userIdValid(user.id)) throw Error('Aucun compte valide pour sauvegarder les brouillons.');
      const current = env.getRoute?.() || {}, modules = env.getModules?.() || {};
      const screen = SCREENS.includes(current.screen) ? current.screen : 'list';
      if (['edit', 'review', 'view'].includes(screen) && !modules.correspondence?.captureDraft) throw Error('La fenêtre du courrier n’est pas prête pour sauvegarder sa saisie.');
      const drafts = {};
      for (const key of ['correspondence', 'finance', 'office']) drafts[key] = modules[key]?.captureDraft?.() || null;
      const value = {
        version: 1, id: token(), tabId: tabIdentity().id, userId: user.id,
        createdAt: env.now?.() ?? Date.now(), sequence: (currentBackup().value?.sequence || 0) + 1,
        route: { screen, tab: Number.isInteger(current.tab) && current.tab >= 0 && current.tab <= 20 ? current.tab : 0, id: Number.isSafeInteger(current.id) && current.id > 0 ? current.id : null },
        drafts
      };
      return JSON.parse(stringify(value));
    }
    function currentBackup() {
      const user = env.getUser?.();
      if (!userIdValid(user?.id)) return { value: null, reason: 'account' };
      const identity = tabIdentity(), session = store('sessionStorage'), local = store('localStorage');
      const sessionRaw = read(session, KEY), primary = parse(sessionRaw);
      const key = fallbackKey(user.id, identity.id), localRaw = read(local, key), fallback = parse(localRaw), candidates = [];
      if (primary?.userId === user.id && primary.tabId === identity.id) candidates.push({ value: primary, raw: sessionRaw, storage: session, key: KEY });
      if (fallback?.userId === user.id && fallback.tabId === identity.id) candidates.push({ value: fallback, raw: localRaw, storage: local, key });
      candidates.sort((a, b) => (b.value.sequence || 0) - (a.value.sequence || 0) || b.value.createdAt - a.value.createdAt);
      if (candidates.length) return candidates[0];
      return { value: null, reason: sessionRaw && !primary || localRaw && !fallback ? 'invalid' : primary && primary.userId !== user.id ? 'account' : 'empty' };
    }
    async function prepare() {
      try {
        const value = collect();
        if (!value) return { ok: true, empty: true };
        const pending = currentBackup().value;
        if (pending && pending.id !== lastPreparedId) return { ok: false, message: 'Une sauvegarde précédente attend sa restauration. Elle est conservée ; exportez-la avant toute nouvelle mise à jour.' };
        const raw = stringify(value), session = store('sessionStorage'), previous = parse(read(session, KEY));
        if ((!previous || previous.userId === value.userId) && write(session, KEY, raw)) { lastPreparedId = value.id; return { ok: true, storage: 'session' }; }
        if (tabIdentity().durable && write(store('localStorage'), fallbackKey(value.userId, value.tabId), raw)) { lastPreparedId = value.id; return { ok: true, storage: 'local' }; }
        return { ok: false, message: 'La sauvegarde des saisies est indisponible. La page reste ouverte ; exportez vos brouillons avant de réessayer.' };
      } catch (error) { return { ok: false, message: error.message || 'Le brouillon n’a pas pu être sauvegardé. La mise à jour ne doit pas recharger la page.' }; }
    }
    function clearCompleted(value) {
      const primaryStorage = store('sessionStorage'), localStorage = store('localStorage');
      const primary = parse(read(primaryStorage, KEY));
      if (primary?.userId === value.userId && primary.tabId === value.tabId) { try { primaryStorage.removeItem(KEY); } catch (_) {} }
      const localKey = fallbackKey(value.userId, value.tabId), local = parse(read(localStorage, localKey));
      if (local?.userId === value.userId && local.tabId === value.tabId) { try { localStorage.removeItem(localKey); } catch (_) {} }
    }
    async function runRestore() {
      const backup = currentBackup(), value = backup.value;
      if (!value) return { ok: backup.reason === 'empty' || backup.reason === 'account', skipped: backup.reason, ...(backup.reason === 'invalid' ? { message: 'Une sauvegarde locale est invalide. Elle n’a pas été effacée.' } : {}) };
      const user = env.getUser?.();
      if (!user || value.userId !== user.id || value.tabId !== tabIdentity().id) return { ok: false, message: 'Le brouillon n’appartient pas à cet espace.' };
      if (!progress || progress.id !== value.id) {
        if (env.hasActiveWork?.()) return { ok: false, message: 'Une saisie est déjà ouverte. Elle est conservée ; votre sauvegarde reste disponible.' };
        progress = { id: value.id, done: new Set(), route: false };
      }
      try {
        if (!progress.route) { await env.restoreRoute?.(value.route, user); progress.route = true; }
        const modules = env.getModules?.() || {};
        for (const key of ['correspondence', 'finance', 'office']) {
          if (!value.drafts[key] || progress.done.has(key)) continue;
          if (typeof modules[key]?.restoreDraft !== 'function') return { ok: false, message: 'Un éditeur n’est pas encore disponible. La sauvegarde est conservée.' };
          const result = await modules[key].restoreDraft(value.drafts[key]);
          if (result !== true && result?.ok !== true) return { ok: false, message: result?.message || 'Un brouillon n’a pas pu être rouvert. La sauvegarde est conservée.' };
          progress.done.add(key);
        }
        clearCompleted(value); progress = null;
        env.notify?.('Vos saisies ont été restaurées après la mise à jour.');
        return { ok: true, restored: true };
      } catch (error) { return { ok: false, message: error.message || 'La restauration a échoué. La sauvegarde est conservée.' }; }
    }
    function restore() {
      if (restoring) return restorePromise;
      restoring = true;
      restorePromise = runRestore().finally(() => { restoring = false; restorePromise = null; });
      return restorePromise;
    }
    function exportDrafts() {
      try {
        const active = collect(), pending = currentBackup().value;
        if (!active && !pending) return { ok: false, message: 'Aucun brouillon du compte actif à exporter.' };
        const value = { version: 1, application: 'SIGA', exportedAt: env.now?.() ?? Date.now(), active, pending: pending && (!active || JSON.stringify(pending.drafts) !== JSON.stringify(active.drafts)) ? pending : null };
        const raw = stringify(value), filename = 'siga-brouillons-' + new Date(env.now?.() ?? Date.now()).toISOString().slice(0, 10) + '.json';
        if (typeof env.download !== 'function') return { ok: false, message: 'Le téléchargement local est indisponible.' };
        env.download(raw, filename);
        return { ok: true, filename };
      } catch (error) { return { ok: false, message: error.message || 'L’export du brouillon n’a pas pu être créé.' }; }
    }
    return Object.freeze({ prepare, restore, exportDrafts, hasBackup: () => Boolean(currentBackup().value) });
  }
  if (typeof module === 'object' && module.exports && !root.document) { module.exports = { KEY, TAB_KEY, MAX_LENGTH, stringify, parse, createRecovery }; return; }
  if (!root.document) return;
  const api = createRecovery({
    sessionStorage: () => root.sessionStorage, localStorage: () => root.localStorage,
    getWindowName: () => root.name, setWindowName: value => { root.name = value; },
    getUser: () => typeof U !== 'undefined' ? U : null,
    getRoute: () => typeof V !== 'undefined' ? V : { screen: 'list', tab: 0, id: null },
    getModules: () => ({ correspondence: root.PalatinCorrespondence, finance: root.CourierFinance, office: root.CourierOffice }),
    hasActiveWork: () => Boolean(typeof hasUnsaved === 'function' && hasUnsaved() || root.CourierFinance?.hasUnsaved?.() || root.CourierOffice?.hasUnsaved?.()),
    restoreRoute: (route, user) => {
      if (typeof V === 'undefined' || typeof render !== 'function') throw Error('L’espace de travail n’est pas prêt.');
      V = { role: user.role, screen: ['finance', 'office'].includes(route.screen) ? route.screen : 'list', tab: route.tab, id: null, me: user.me || 'cb1' };
      if (typeof SIGA_MOD !== 'undefined') SIGA_MOD = ['finance', 'office'].includes(route.screen) ? route.screen : 'courrier';
      render();
    },
    notify: message => { if (typeof toast === 'function') toast(message); },
    download: (raw, filename) => {
      const blob = new Blob([raw], { type: 'application/json;charset=utf-8' }), url = URL.createObjectURL(blob), link = document.createElement('a');
      link.href = url; link.download = filename; link.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
    }
  });
  root.PalatinRecovery = api;
  const restore = () => { api.restore().then(result => { if (!result.ok && result.message && typeof toast === 'function') toast(result.message); }); };
  Promise.resolve().then(restore);
  document.addEventListener('submit', event => { if (event.target.id === 'lf') Promise.resolve().then(restore); });
})(typeof window === 'object' ? window : globalThis);
