/* Brouillons de reprise avant mise à jour : aucune écriture dans les registres métier. */
(function (root) {
  'use strict';
  const KEY = 'siga_update_recovery_v1';
  const TAB_KEY = 'siga_update_tab_v1';
  const RESTRICTED_KEY = 'siga_restricted_drafts_v1';
  const MAX_LENGTH = 4000000;
  const SERVICE_SCREENS = ['finance', 'office', 'decisions', 'resources', 'attendance'];
  const SCREENS = ['list', ...SERVICE_SCREENS, 'edit', 'review', 'view'];
  const DRAFT_KEYS = ['correspondence', 'finance', 'office', 'decisions', 'resources', 'attendance', 'account'];
  const userIdValid = value => typeof value === 'string' && /^[a-z0-9_-]{1,64}$/i.test(value) && !['__proto__', 'constructor', 'prototype'].includes(value);
  const nonceValid = value => typeof value === 'string' && /^[a-z0-9_-]{12,100}$/i.test(value);
  function stringify(value) {
    const result = JSON.stringify(value, (key, item) => {
      if (['__proto__', 'constructor', 'prototype'].includes(key)) throw Error('Clé de sauvegarde invalide.');
      if (/(?:password|passwd|passphrase|credentials|accessToken|refreshToken|privateKey|^pin$|^verifier$|^salt$)/i.test(key)) return undefined;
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
      for (const key of DRAFT_KEYS) {
        if (value.drafts[key] === undefined && ['decisions', 'resources', 'attendance', 'account'].includes(key)) value.drafts[key] = null;
        if (value.drafts[key] !== null && (typeof value.drafts[key] !== 'object' || Array.isArray(value.drafts[key]))) return null;
      }
      return JSON.parse(stringify(value));
    } catch (_) { return null; }
  }
  function parseRestrictedDrafts(raw) {
    if (typeof raw !== 'string' || !raw || raw.length > MAX_LENGTH) return null;
    try {
      const value = JSON.parse(raw), ids = new Set();
      if (!value || value.version !== 1 || !Array.isArray(value.entries)) return null;
      for (const entry of value.entries) {
        if (!entry || !nonceValid(entry.recoveryId) || !userIdValid(entry.userId) || !Number.isFinite(entry.createdAt) || entry.createdAt < 0 || !entry.draft || typeof entry.draft !== 'object' || Array.isArray(entry.draft) || Object.keys(entry.draft).length !== 1 || !entry.draft.finance || typeof entry.draft.finance !== 'object' || Array.isArray(entry.draft.finance)) return null;
        const id = entry.userId + ':' + entry.recoveryId;
        if (ids.has(id)) return null;
        ids.add(id);
      }
      return JSON.parse(stringify(value));
    } catch (_) { return null; }
  }
  async function archiveRestrictedDraft(storage, snapshot, backup, user) {
    const fail = () => ({ ok: false, message: 'L’ancienne demande n’a pas pu être conservée pour les responsables. Votre sauvegarde reste disponible.' });
    try {
      if (!storage || !snapshot || typeof snapshot !== 'object' || Array.isArray(snapshot) || !backup || !nonceValid(backup.id) || !userIdValid(user?.id) || backup.userId !== user.id || !Number.isFinite(backup.createdAt) || backup.createdAt < 0) return fail();
      const previous = storage.getItem(RESTRICTED_KEY);
      const archive = previous === null ? { version: 1, entries: [] } : parseRestrictedDrafts(previous);
      if (!archive) return fail();
      const entry = { recoveryId: backup.id, userId: user.id, createdAt: backup.createdAt, draft: { finance: JSON.parse(stringify(snapshot)) } };
      const existing = archive.entries.find(item => item.recoveryId === entry.recoveryId && item.userId === entry.userId);
      if (existing) return stringify(existing) === stringify(entry) ? { ok: true } : fail();
      archive.entries.push(entry);
      const raw = stringify(archive);
      storage.setItem(RESTRICTED_KEY, raw);
      const verified = storage.getItem(RESTRICTED_KEY);
      if (verified !== raw || !parseRestrictedDrafts(verified)) return fail();
      return { ok: true };
    } catch (_) { return fail(); }
  }
  function createRecovery(env) {
    let tab = null, restoring = false, restorePromise = null, progress = null, lastPreparedId = null;
    const canRestoreDraft = (key, user) => (key !== 'attendance' || user?.role === 'sec' && user.active !== false) && env.canRestoreDraft?.(key, user) !== false;
    const blockedAttendance = () => ({ ok: false, message: 'La reprise des présences est réservée au Secrétariat actif. La sauvegarde est conservée pour une reprise autorisée.' });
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
      if (screen === 'attendance' && canRestoreDraft('attendance', user) && typeof modules.attendance?.captureDraft !== 'function') throw Error('Le module des présences n’est pas prêt pour protéger votre saisie. La page reste ouverte.');
      const drafts = {};
      for (const key of DRAFT_KEYS) drafts[key] = !canRestoreDraft(key, user) ? null : modules[key]?.captureDraft?.() || null;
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
      // Attendance drafts never enter the finance-only restricted archive.
      // Keep the original backup intact until its active Secretariat user can reopen it.
      if (value.drafts.attendance && !canRestoreDraft('attendance', user)) return blockedAttendance();
      if (!progress || progress.id !== value.id) {
        if (env.hasActiveWork?.()) return { ok: false, message: 'Une saisie est déjà ouverte. Elle est conservée ; votre sauvegarde reste disponible.' };
        progress = { id: value.id, done: new Set(), restricted: new Set(), route: false };
      }
      try {
        if (!progress.route) {
          const route = SERVICE_SCREENS.includes(value.route.screen) && !canRestoreDraft(value.route.screen, user) ? { ...value.route, screen: 'list', tab: 0, id: null } : value.route;
          await env.restoreRoute?.(route, user); progress.route = true;
        }
        const modules = env.getModules?.() || {};
        for (const key of DRAFT_KEYS) {
          if (!value.drafts[key] || progress.done.has(key)) continue;
          if (!canRestoreDraft(key, user)) {
            if (key === 'attendance') return blockedAttendance();
            if (typeof env.archiveRestrictedDraft !== 'function') return { ok: false, message: 'L’ancienne demande attend sa conservation pour les responsables. Votre sauvegarde reste disponible.' };
            const archived = await env.archiveRestrictedDraft(value.drafts[key], value, user);
            if (archived !== true && archived?.ok !== true) return { ok: false, message: archived?.message || 'L’ancienne demande n’a pas pu être conservée pour les responsables. Votre sauvegarde reste disponible.' };
            progress.done.add(key); progress.restricted.add(key);
            continue;
          }
          if (typeof modules[key]?.restoreDraft !== 'function') return { ok: false, message: 'Un éditeur n’est pas encore disponible. La sauvegarde est conservée.' };
          const result = await modules[key].restoreDraft(value.drafts[key]);
          if (result !== true && result?.ok !== true) return { ok: false, message: result?.message || 'Un brouillon n’a pas pu être rouvert. La sauvegarde est conservée.' };
          progress.done.add(key);
        }
        clearCompleted(value);
        if (currentBackup().value?.id === value.id) return { ok: false, message: 'La sauvegarde active n’a pas pu être clôturée. Elle est conservée.' };
        const restricted = progress.restricted.size; progress = null;
        env.notify?.(restricted ? 'Une ancienne demande a été conservée pour les responsables. Vos autres saisies ont été restaurées.' : 'Vos saisies ont été restaurées après la mise à jour.');
        return { ok: true, restored: true, ...(restricted ? { archived: true } : {}) };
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
        const active = collect(), pendingValue = currentBackup().value, user = env.getUser?.();
        const pending = pendingValue ? { ...pendingValue, drafts: Object.fromEntries(Object.entries(pendingValue.drafts).map(([kind, draft]) => [kind, !canRestoreDraft(kind, user) ? null : draft])) } : null;
        if (!active && !pending) return { ok: false, message: 'Aucun brouillon du compte actif à exporter.' };
        const value = { version: 1, application: 'SIGA', exportedAt: env.now?.() ?? Date.now(), active, pending: pending && (!active || JSON.stringify(pending.drafts) !== JSON.stringify(active.drafts)) ? pending : null };
        const raw = stringify(value), filename = 'siga-brouillons-' + new Date(env.now?.() ?? Date.now()).toISOString().slice(0, 10) + '.json';
        if (typeof env.download !== 'function') return { ok: false, message: 'Le téléchargement local est indisponible.' };
        env.download(raw, filename);
        return { ok: true, filename };
      } catch (error) { return { ok: false, message: error.message || 'L’export du brouillon n’a pas pu être créé.' }; }
    }
    function exportRestrictedDrafts() {
      try {
        const user = env.getUser?.();
        if (!user || env.canExportRestricted?.(user) !== true) return { ok: false, message: 'Cet export est réservé au secrétariat et à la direction.' };
        const storage = store('localStorage'), raw = storage?.getItem(RESTRICTED_KEY);
        if (!raw) return { ok: false, message: 'Aucune ancienne demande conservée à exporter.' };
        const archive = parseRestrictedDrafts(raw);
        if (!archive) return { ok: false, message: 'L’archive locale ne peut pas être lue. Elle est conservée.' };
        if (!archive.entries.length) return { ok: false, message: 'Aucune ancienne demande conservée à exporter.' };
        if (typeof env.download !== 'function') return { ok: false, message: 'Le téléchargement local est indisponible.' };
        const filename = 'siga-demandes-conservees-' + new Date(env.now?.() ?? Date.now()).toISOString().slice(0, 10) + '.json';
        env.download(stringify(archive), filename);
        return { ok: true, filename };
      } catch (_) { return { ok: false, message: 'L’export des anciennes demandes n’a pas pu être créé. L’archive est conservée.' }; }
    }
    return Object.freeze({ prepare, restore, exportDrafts, exportRestrictedDrafts, hasBackup: () => Boolean(currentBackup().value) });
  }
  if (typeof module === 'object' && module.exports && !root.document) { module.exports = { KEY, TAB_KEY, RESTRICTED_KEY, MAX_LENGTH, stringify, parse, parseRestrictedDrafts, archiveRestrictedDraft, createRecovery }; return; }
  if (!root.document) return;
  const api = createRecovery({
    sessionStorage: () => root.sessionStorage, localStorage: () => root.localStorage,
    getWindowName: () => root.name, setWindowName: value => { root.name = value; },
    getUser: () => typeof U !== 'undefined' ? U : null,
    getRoute: () => typeof V !== 'undefined' ? V : { screen: 'list', tab: 0, id: null },
    getModules: () => ({ correspondence: root.PalatinCorrespondence, finance: root.CourierFinance, office: root.CourierOffice, decisions: root.SigaDecisions, resources: root.SigaResources, attendance: root.SigaAttendance, account: root.SigaAccount }),
    canRestoreDraft: (kind, user) => kind === 'attendance' ? user?.role === 'sec' && (typeof sigaIsActiveUser !== 'function' || sigaIsActiveUser(user)) : kind !== 'finance' || ['sec', 'hier', 'dir'].includes(user?.role) && (typeof sigaIsActiveUser !== 'function' || sigaIsActiveUser(user)),
    archiveRestrictedDraft: (snapshot, backup, user) => archiveRestrictedDraft(root.localStorage, snapshot, backup, user),
    canExportRestricted: user => ['sec', 'dir'].includes(user?.role) && (typeof sigaIsActiveUser !== 'function' || sigaIsActiveUser(user)),
    hasActiveWork: () => Boolean(typeof hasUnsaved === 'function' && hasUnsaved() || root.CourierFinance?.hasUnsaved?.() || root.CourierOffice?.hasUnsaved?.() || root.SigaDecisions?.hasUnsaved?.() || root.SigaResources?.hasUnsaved?.() || root.SigaAttendance?.hasUnsaved?.() || root.SigaAccount?.hasUnsaved?.()),
    restoreRoute: (route, user) => {
      if (typeof V === 'undefined' || typeof render !== 'function') throw Error('L’espace de travail n’est pas prêt.');
      const screen = SERVICE_SCREENS.includes(route.screen) ? route.screen : 'list';
      V = { role: user.role, screen, tab: route.tab, id: null, me: user.me || 'cb1' };
      if (typeof SIGA_MOD !== 'undefined') SIGA_MOD = screen === 'list' ? 'courrier' : screen;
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
  root.addEventListener('siga:authenticated', () => Promise.resolve().then(restore));
})(typeof window === 'object' ? window : globalThis);
