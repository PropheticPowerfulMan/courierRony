/* Local account protection only. Static SIGA is not a server authentication service.
 * Passwords are normalized to NFC, then verified with WebCrypto PBKDF2-HMAC-SHA256.
 */
(function (root) {
  'use strict';
  const KEY = 'courier-rony:siga-account-auth:v1', SESSION_KEY = 'courier-rony:siga-account-session:v1', ITERATIONS = 600000;
  const DEFAULT_PREFERENCES = Object.freeze({ theme: 'system', density: 'compact', homeModule: 'courrier', reduceMotion: false });
  const SESSION_TTL = 12 * 60 * 60 * 1000, MAX_LOCK = 15 * 60000, ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
  const clone = value => JSON.parse(JSON.stringify(value));
  const object = value => value && typeof value === 'object' && !Array.isArray(value);
  const own = (value, key) => Object.prototype.hasOwnProperty.call(value, key);
  const identity = value => typeof value === 'string' && /^[a-z0-9_-]{1,64}$/i.test(value) && !['__proto__', 'constructor', 'prototype'].includes(value);
  const finite = value => Number.isSafeInteger(value) && value >= 0;
  const encode = bytes => {
    let output = '';
    for (let index = 0; index < bytes.length; index += 3) {
      const count = Math.min(3, bytes.length - index), value = (bytes[index] << 16) | ((bytes[index + 1] || 0) << 8) | (bytes[index + 2] || 0);
      output += ALPHABET[(value >>> 18) & 63] + ALPHABET[(value >>> 12) & 63];
      if (count > 1) output += ALPHABET[(value >>> 6) & 63];
      if (count > 2) output += ALPHABET[value & 63];
    }
    return output;
  };
  function decode(value, length) {
    if (typeof value !== 'string' || value.length !== Math.ceil(length * 8 / 6) || !/^[A-Za-z0-9_-]+$/.test(value)) throw Error('invalid encoding');
    const bytes = new Uint8Array(length); let bits = 0, buffer = 0, index = 0;
    for (const character of value) { buffer = (buffer << 6) | ALPHABET.indexOf(character); bits += 6; if (bits >= 8) { bits -= 8; if (index < length) bytes[index++] = (buffer >>> bits) & 255; } }
    if (index !== length || encode(bytes) !== value) throw Error('noncanonical encoding');
    return bytes;
  }
  function safeTree(value, depth = 0) {
    if (depth > 10) return false;
    if (!value || typeof value !== 'object') return true;
    return Object.keys(value).every(key => !['__proto__', 'constructor', 'prototype'].includes(key) && safeTree(value[key], depth + 1));
  }
  function normalizePassword(value) {
    if (typeof value !== 'string' || !value.length || value.length > 512) return null;
    const normalized = value.normalize('NFC'), points = [...normalized];
    return points.length <= 128 && !points.some(point => { const code = point.codePointAt(0); return code >= 0xd800 && code <= 0xdfff; }) ? normalized : null;
  }
  const folded = value => String(value || '').normalize('NFKD').replace(/\p{M}/gu, '').toLocaleLowerCase('fr-FR').replace(/[^\p{L}\p{N}]/gu, '');
  const COMMON = new Set(['password', 'passwordpassword', 'motdepasse', 'motdepassedemonstration', 'azerty', 'azertyazertyazerty', 'qwerty', 'qwertyqwertyqwerty', '123456789012345', '12345678901234567890', 'admin', 'administrator', 'administrateur', 'secretaire', 'secretariat', 'directeur', 'director', 'bienvenue', 'bienvenuebienvenue', 'correcthorsebatterystaple', 'changeme', 'letmein', 'welcome', 'siga', 'dantic', 'presidence']);
  // Compare complete candidates only: common leet substitutions do not ban words within a passphrase.
  const predictableCandidate = value => folded(value.replace(/[\p{N}\p{P}\p{S}\s]+$/gu, '').replace(/[@$013457!]/g, character => ({ '@':'a', '$':'s', '0':'o', '1':'i', '3':'e', '4':'a', '5':'s', '7':'t', '!':'i' })[character]));
  function passwordPolicy(value, account) {
    const normalized = normalizePassword(value), candidate = normalized || (typeof value === 'string' && value.length <= 512 ? value.normalize('NFC') : ''), points = [...candidate], length = candidate ? points.length : typeof value === 'string' ? [...value].length : 0;
    const entered = typeof value === 'string' && value.length > 0;
    const simple = candidate ? folded(candidate) : '';
    const contextual = [account?.u, account?.username, account?.name, ...(String(account?.name || '').split(/\s+/)), account?.prof?.mat, 'SIGA', 'DANTIC', 'Présidence'].map(folded).filter(item => item.length >= 3);
    const base = simple.replace(/\d+$/, ''), predictable = candidate ? predictableCandidate(candidate) : '';
    const sequence = candidate ? folded(candidate.replace(/[\p{N}\p{P}\p{S}\s]+$/gu, '')) || simple : '';
    const repeated = candidate && (/(.)\1\1/iu.test(candidate) || /^(.{1,32})\1{2,}$/iu.test(sequence) || /^(0123456789|1234567890|123456789|9876543210|987654321|azerty|qwerty)+$/i.test(simple) || sequence.length >= 15 && ['abcdefghijklmnopqrstuvwxyz', 'zyxwvutsrqponmlkjihgfedcba', '012345678901234567890123456789', '987654321098765432109876543210'].some(run => run.includes(sequence)));
    const common = candidate && (COMMON.has(simple) || COMMON.has(base) || COMMON.has(predictable));
    const identityMatch = candidate && contextual.some(item => simple === item || base === item || predictable === item);
    // These are requirements for NEW passwords. authenticate() deliberately keeps
    // verifying existing credentials independently of the current creation policy.
    const checks = [
      { key: 'length', label: '15 à 128 caractères Unicode', passed: length >= 15 && length <= 128, reason: length < 15 ? 'Utilisez au moins 15 caractères.' : 'Utilisez au maximum 128 caractères Unicode valides.' },
      { key: 'lower', label: 'Une lettre minuscule', passed: /\p{Ll}/u.test(candidate), reason: 'Ajoutez au moins une lettre minuscule.' },
      { key: 'upper', label: 'Une lettre majuscule', passed: /[\p{Lu}\p{Lt}]/u.test(candidate), reason: 'Ajoutez au moins une lettre majuscule.' },
      { key: 'number', label: 'Un chiffre décimal', passed: /\p{Nd}/u.test(candidate), reason: 'Ajoutez au moins un chiffre décimal.' },
      { key: 'symbol', label: 'Un caractère spécial', passed: /[\p{P}\p{S}]/u.test(candidate), reason: 'Ajoutez une ponctuation ou un symbole, par exemple !, ?, #. Un espace ou un accent ne suffit pas.' },
      { key: 'unicode', label: 'Aucun caractère de contrôle', passed: Boolean(candidate) && !/[\x00-\x1f\x7f]/u.test(candidate) && !points.some(point => { const code = point.codePointAt(0); return code >= 0xd800 && code <= 0xdfff; }), reason: 'Utilisez des caractères Unicode valides, sans caractère de contrôle comme une tabulation ou un retour à la ligne.' },
      { key: 'repeat', label: 'Sans répétition ou suite prévisible', passed: !repeated, reason: 'Évitez les triples répétitions, les motifs répétés et les suites prévisibles.' },
      { key: 'common', label: 'Aucun mot de passe courant', passed: !common, reason: 'Évitez les mots de passe courants et leurs variantes prévisibles.' },
      { key: 'identity', label: 'Pas de dérivé du compte ou de SIGA', passed: !identityMatch, reason: 'Évitez les mots de passe dérivés de votre compte ou de SIGA.' }
    ].map(check => ({ ...check, passed: entered && Boolean(check.passed) }));
    const passed = checks.filter(check => check.passed).length, percent = entered ? Math.round(passed / checks.length * 100) : 0;
    const valid = entered && normalized !== null && checks.every(check => check.passed), score = !entered ? 0 : valid ? 4 : Math.min(3, Math.floor(percent / 25));
    const reasons = !entered && (value === undefined || value === null || typeof value === 'string') ? ['Utilisez au moins 15 caractères.'] : checks.filter(check => !check.passed).map(check => check.reason);
    const suggestions = [valid ? 'Gardez cette phrase unique à ce compte et utilisez un gestionnaire de mots de passe.' : 'Choisissez plusieurs mots sans lien, une majuscule, un nombre et une ponctuation ; les espaces peuvent être conservés.'];
    return { valid, score, percent, passed, total: checks.length, label: !entered ? 'À renseigner' : valid ? 'Conforme aux règles' : 'À compléter', reasons, suggestions, length, checks };
  }
  function createAuth(options = {}) {
    const storage = options.storage, sessionStorage = options.sessionStorage, crypto = options.crypto || root.crypto;
    const getAccounts = options.getAccounts || (() => []), getUser = options.getUser || (() => null), isActive = options.isActive || (user => user?.active !== false);
    const seedSource = options.seedVerifiers?.accounts || options.seedVerifiers || [], seeds = new Map((Array.isArray(seedSource) ? seedSource : []).map(record => [record.id, record]));
    const ttl = Number.isSafeInteger(options.sessionTTL) && options.sessionTTL > 0 && options.sessionTTL <= SESSION_TTL ? options.sessionTTL : SESSION_TTL;
    let data = null, raw = null, readOnce = false, readonly = false, error = '', session = null, sessionRead = false, sequence = 0, operation = null;
    const now = () => { const value = typeof options.clock === 'function' ? options.clock() : options.clock?.now ? options.clock.now() : Date.now(); const time = value instanceof Date ? value.getTime() : Number(value); if (!finite(time)) throw Error('invalid clock'); return time; };
    const catalog = () => getAccounts() || [];
    const accountById = id => catalog().find(account => account.id === id);
    const active = account => Boolean(account && isActive(account) === true);
    const message = { storage: 'Le stockage local du compte est indisponible ou invalide. Aucun changement n’a été validé.', conflict: 'Le compte a changé dans un autre onglet. Votre saisie est conservée. Rechargez les réglages avant de réessayer.', invalid: 'Identifiant ou mot de passe incorrect, ou accès temporairement indisponible.', session: 'La session locale ne peut pas être conservée. La connexion n’a pas été ouverte.' };
    const failure = (code, text = message[code] || message.invalid, extra = {}) => ({ ok: false, code, message: text, ...extra });
    function validCredential(value) {
      if (!object(value) || Object.keys(value).length !== 4 || value.algorithm !== 'PBKDF2-SHA256' || !Number.isInteger(value.iterations) || value.iterations < ITERATIONS || value.iterations > 2000000) return false;
      try { decode(value.salt, 16); decode(value.verifier, 32); return true; } catch (_) { return false; }
    }
    function validPreferences(value) { return object(value) && ['system', 'light', 'dark'].includes(value.theme) && ['compact', 'comfortable'].includes(value.density) && typeof value.homeModule === 'string' && /^[a-z0-9-]{1,64}$/.test(value.homeModule) && typeof value.reduceMotion === 'boolean' && Object.keys(value).length === 4; }
    const freshAttempts = () => ({ failures: 0, level: 0, blockedUntil: 0, updatedAt: 0 });
    function validAttempts(value) { return object(value) && Object.keys(value).length === 4 && Number.isInteger(value.failures) && value.failures >= 0 && value.failures <= 5 && Number.isInteger(value.level) && value.level >= 0 && value.level <= 5 && finite(value.blockedUntil) && finite(value.updatedAt) && value.blockedUntil <= value.updatedAt + MAX_LOCK; }
    function fresh() {
      const accounts = {}, source = catalog();
      if (!source.length || source.length > 500 || seeds.size !== source.length) throw Error('invalid account seeds');
      for (const account of source) {
        if (!identity(account.id) || own(accounts, account.id)) throw Error('invalid account catalog');
        const seed = seeds.get(account.id), credential = { algorithm: 'PBKDF2-SHA256', salt: seed?.salt, verifier: seed?.verifier, iterations: seed?.iterations };
        if (!validCredential(credential)) throw Error('invalid account verifier');
        accounts[account.id] = { credential, credentialVersion: 1, mode: 'demo', changedAt: null, lastLoginAt: null, preferences: clone(DEFAULT_PREFERENCES), attempts: freshAttempts() };
      }
      return { version: 1, revision: 0, accounts, unknownAttempts: freshAttempts() };
    }
    function validate(value) {
      const accounts = catalog(), ids = new Set(accounts.map(account => account.id));
      if (!object(value) || Object.keys(value).length !== 4 || !safeTree(value) || value.version !== 1 || !finite(value.revision) || !object(value.accounts) || Object.keys(value.accounts).length !== ids.size || !validAttempts(value.unknownAttempts)) throw Error('invalid account store');
      for (const [id, record] of Object.entries(value.accounts)) {
        if (!ids.has(id) || !identity(id) || !object(record) || Object.keys(record).length !== 7 || !validCredential(record.credential) || !Number.isSafeInteger(record.credentialVersion) || record.credentialVersion < 1 || !['demo', 'custom'].includes(record.mode) || record.changedAt !== null && !finite(record.changedAt) || record.lastLoginAt !== null && !finite(record.lastLoginAt) || !validPreferences(record.preferences) || !validAttempts(record.attempts)) throw Error('invalid account record');
        const seed = seeds.get(id);
        if (record.mode === 'demo' && (!seed || record.credentialVersion !== 1 || record.changedAt !== null || record.credential.salt !== seed.salt || record.credential.verifier !== seed.verifier || record.credential.iterations !== seed.iterations)) throw Error('invalid demo verifier');
      }
      return value;
    }
    function readStore() {
      try {
        if (!storage || typeof storage.getItem !== 'function' || typeof storage.setItem !== 'function') throw Error('storage unavailable');
        const next = storage?.getItem(KEY) ?? null;
        if (next !== null && (typeof next !== 'string' || next.length > 2000000)) throw Error('invalid store size');
        if (next === null && readOnce && raw !== null) throw Error('account store was removed');
        if (!readOnce || next !== raw || readonly) data = next === null ? fresh() : validate(JSON.parse(next));
        raw = next; readOnce = true; readonly = false; error = ''; return true;
      } catch (_) { readonly = true; error = message.storage; return false; }
    }
    function commit(next, expected) {
      if (readonly) return failure('storage');
      let written = false, serialized;
      try {
        if (!storage || (storage.getItem(KEY) ?? null) !== expected) return failure('conflict', message.conflict, { conflict: true });
        next.revision++; validate(next); serialized = JSON.stringify(next); storage.setItem(KEY, serialized); written = true;
        if (storage.getItem(KEY) !== serialized) throw Error('write not confirmed');
        data = next; raw = serialized; readOnce = true; error = ''; return { ok: true, raw: serialized };
      } catch (_) { error = message.storage; return failure('storage', written ? 'L’enregistrement du compte n’a pas pu être confirmé. Reconnectez-vous avant de poursuivre.' : message.storage, { uncertain: written }); }
    }
    function readSession() {
      if (sessionRead) return session;
      sessionRead = true;
      try {
        const stored = sessionStorage?.getItem(SESSION_KEY); if (!stored) return null;
        const value = JSON.parse(stored);
        if (!object(value) || Object.keys(value).length !== 6 || !safeTree(value) || value.version !== 1 || !identity(value.userId) || !Number.isSafeInteger(value.credentialVersion) || value.credentialVersion < 1 || !finite(value.issuedAt) || !finite(value.expiresAt) || value.expiresAt <= value.issuedAt || value.expiresAt - value.issuedAt > SESSION_TTL) return null;
        decode(value.nonce, 16); session = value; return session;
      } catch (_) { return null; }
    }
    function invalidate(reason) {
      const previous = session; session = null; sessionRead = true; sequence++; operation = null;
      try { sessionStorage?.removeItem(SESSION_KEY); } catch (_) {}
      if (previous) { try { options.onInvalidated?.({ userId: previous.userId, reason }); } catch (_) {} }
      return false;
    }
    function isSessionValid(id) {
      const current = readSession(); if (!current) return false;
      if (!readStore()) return invalidate('storage');
      const account = accountById(current.userId), record = data.accounts[current.userId];
      let time; try { time = now(); } catch (_) { return invalidate('clock'); }
      if (!active(account) || !record || record.credentialVersion !== current.credentialVersion || current.expiresAt <= time || current.issuedAt > time + 300000) return invalidate(!active(account) ? 'inactive' : record?.credentialVersion !== current.credentialVersion ? 'credentials-changed' : 'expired');
      return id === undefined || id === current.userId;
    }
    function actor() { const user = getUser(); return user && active(user) && isSessionValid(user.id) ? user : null; }
    function sessionValue(id, version) {
      if (!crypto?.getRandomValues) throw Error('secure randomness unavailable');
      const issuedAt = now(); return { version: 1, userId: id, credentialVersion: version, nonce: encode(crypto.getRandomValues(new Uint8Array(16))), issuedAt, expiresAt: issuedAt + ttl };
    }
    function writeSession(value) {
      try { if (!sessionStorage) return false; const serialized = JSON.stringify(value); sessionStorage.setItem(SESSION_KEY, serialized); if (sessionStorage.getItem(SESSION_KEY) !== serialized) return false; session = value; sessionRead = true; return true; } catch (_) { return false; }
    }
    function rollback(before, committed) {
      try { if (storage.getItem(KEY) !== committed) return false; if (before === null) storage.removeItem(KEY); else storage.setItem(KEY, before); if ((storage.getItem(KEY) ?? null) !== before) return false; raw = before; readOnce = false; return readStore(); } catch (_) { return false; }
    }
    async function derive(password, credential) {
      if (!crypto?.subtle?.importKey || !crypto.subtle.deriveBits) throw Error('WebCrypto unavailable');
      const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveBits']);
      return new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: decode(credential.salt, 16), iterations: credential.iterations }, key, 256));
    }
    const equal = (a, b) => { if (a.length !== b.length) return false; let difference = 0; for (let index = 0; index < a.length; index++) difference |= a[index] ^ b[index]; return difference === 0; };
    function nextFailure(previous) {
      const time = now(), value = clone(previous); value.failures = previous.blockedUntil && previous.blockedUntil <= time ? 1 : Math.min(5, previous.failures + 1); value.updatedAt = time;
      if (value.failures >= 5) { value.level = Math.min(5, value.level + 1); value.blockedUntil = time + Math.min(MAX_LOCK, 30000 * 2 ** (value.level - 1)); } else value.blockedUntil = 0;
      return value;
    }
    const locked = attempts => Math.max(0, Math.ceil((attempts.blockedUntil - now()) / 1000));
    function failAttempt(id, expected) {
      const next = clone(data), attempts = id ? next.accounts[id].attempts : next.unknownAttempts, updated = nextFailure(attempts);
      if (id) next.accounts[id].attempts = updated; else next.unknownAttempts = updated;
      const result = commit(next, expected); return result.ok ? failure('credentials', message.invalid, { retryAfter: locked(updated) }) : result;
    }
    async function authenticate(username, password) {
      if (operation !== null) return failure('busy', 'Une vérification est déjà en cours.');
      const ticket = ++sequence; operation = ticket;
      try {
        if (!readStore()) return failure('storage');
        const expected = raw, login = typeof username === 'string' && username.length <= 200 ? username.trim().toLocaleLowerCase('fr-FR') : '', account = catalog().find(user => String(user.u || user.username || '').toLocaleLowerCase('fr-FR') === login), record = account && data.accounts[account.id], attempts = record?.attempts || data.unknownAttempts;
        const retryAfter = locked(attempts); if (retryAfter) return failure('credentials', message.invalid, { retryAfter });
        const normalized = normalizePassword(password), credential = record?.credential || Object.values(data.accounts)[0].credential;
        const proof = await derive(normalized || 'invalid-password-input', credential);
        if (ticket !== sequence) return failure('cancelled', 'Cette vérification a été annulée.');
        if ((storage.getItem(KEY) ?? null) !== expected) return failure('conflict', message.conflict, { conflict: true });
        if (!account || !active(account) || !normalized || !equal(proof, decode(credential.verifier, 32))) return failAttempt(account?.id || null, expected);
        const next = clone(data); next.accounts[account.id].attempts = freshAttempts(); next.accounts[account.id].lastLoginAt = now();
        const nextSession = sessionValue(account.id, record.credentialVersion), result = commit(next, expected); if (!result.ok) return result;
        if (!writeSession(nextSession)) { session = null; sessionRead = true; try { sessionStorage?.removeItem(SESSION_KEY); } catch (_) {} rollback(expected, result.raw); return failure('session', message.session); }
        return { ok: true, userId: account.id, message: 'Connexion locale ouverte.' };
      } catch (_) { return failure('unavailable', 'La vérification locale n’a pas pu être terminée. Aucun accès n’a été ouvert.'); }
      finally { if (operation === ticket) operation = null; }
    }
    function checkPassword(value) { return passwordPolicy(value, actor()); }
    async function changePassword(input = {}) {
      if (operation !== null) return failure('busy', 'Une vérification est déjà en cours.');
      const user = actor(); if (!user) return failure('session', 'Ouvrez une session valide pour modifier votre mot de passe.');
      const policy = passwordPolicy(input.newPassword, user), normalizedNew = normalizePassword(input.newPassword), confirmation = normalizePassword(input.confirmation);
      if (!policy.valid) return failure('policy', policy.reasons.join(' '), { policy });
      if (normalizedNew !== confirmation) return failure('confirmation', 'La confirmation ne correspond pas au nouveau mot de passe.');
      const ticket = ++sequence; operation = ticket;
      try {
        const expected = raw, previousSession = clone(session), record = data.accounts[user.id], retryAfter = locked(record.attempts); if (retryAfter) return failure('credentials', message.invalid, { retryAfter });
        const current = normalizePassword(input.currentPassword), proof = await derive(current || 'invalid-password-input', record.credential);
        if (ticket !== sequence) return failure('cancelled', 'Cette modification a été annulée.');
        if ((storage.getItem(KEY) ?? null) !== expected) return failure('conflict', message.conflict, { conflict: true });
        if (!current || !equal(proof, decode(record.credential.verifier, 32))) return failAttempt(user.id, expected);
        if (current === normalizedNew) return failure('reuse', 'Choisissez un mot de passe différent de l’ancien.');
        const salt = encode(crypto.getRandomValues(new Uint8Array(16))), credential = { algorithm: 'PBKDF2-SHA256', iterations: ITERATIONS, salt, verifier: '' };
        credential.verifier = encode(await derive(normalizedNew, credential));
        if (ticket !== sequence || !active(accountById(user.id))) return failure('cancelled', 'Cette modification a été annulée.');
        const next = clone(data), updated = next.accounts[user.id]; updated.credential = credential; updated.credentialVersion++; updated.mode = 'custom'; updated.changedAt = now(); updated.attempts = freshAttempts();
        const nextSession = sessionValue(user.id, updated.credentialVersion), result = commit(next, expected); if (!result.ok) { if (result.uncertain) invalidate('storage'); return result; }
        if (!writeSession(nextSession)) {
          if (rollback(expected, result.raw)) { session = previousSession; sessionRead = true; return failure('session', 'La session n’a pas pu être renouvelée. Le changement de mot de passe a été annulé.'); }
          invalidate('storage'); return failure('session', 'Le changement n’a pas pu être confirmé. Reconnectez-vous avant de poursuivre.', { uncertain: true, requiresLogin: true });
        }
        return { ok: true, message: 'Mot de passe local modifié. Les autres sessions de ce compte doivent se reconnecter.' };
      } catch (_) { return failure('unavailable', 'La modification locale n’a pas pu être terminée. Aucun succès n’a été confirmé.'); }
      finally { if (operation === ticket) operation = null; }
    }
    function getAccount(id) {
      const user = actor(); if (!user || id !== undefined && id !== user.id) return null;
      const record = data.accounts[user.id]; return { id: user.id, username: String(user.u || user.username || ''), name: String(user.name || ''), hasCustomPassword: record.mode === 'custom', changedAt: record.changedAt, lastLoginAt: record.lastLoginAt, credentialVersion: record.credentialVersion, lockedUntil: record.attempts.blockedUntil, expiresAt: session.expiresAt };
    }
    function getPreferences() {
      const user = actor(); if (!user) return null;
      const preferences = clone(data.accounts[user.id].preferences), allowed = options.getAllowedModules?.(user) || ['courrier'];
      if (!allowed.includes(preferences.homeModule)) preferences.homeModule = 'courrier';
      return preferences;
    }
    function savePreferences(patch) {
      const user = actor(); if (!user) return failure('session', 'Ouvrez une session valide pour enregistrer vos préférences.');
      if (!object(patch) || !Object.keys(patch).length || Object.keys(patch).some(key => !own(DEFAULT_PREFERENCES, key))) return failure('preferences', 'Préférences invalides.');
      const expected = raw, next = clone(data), preferences = { ...next.accounts[user.id].preferences, ...patch }, allowed = options.getAllowedModules?.(user) || ['courrier'];
      if (!validPreferences(preferences) || !allowed.includes(preferences.homeModule)) return failure('preferences', 'Choisissez des préférences et un module autorisés pour votre compte.');
      next.accounts[user.id].preferences = preferences; const result = commit(next, expected); return result.ok ? { ok: true, preferences: clone(preferences), message: 'Préférences de ce compte enregistrées.' } : result;
    }
    function status() {
      const user = actor(); if (!user) { if (!readOnce) readStore(); return { ready: !readonly, readonly, error, authenticated: false, userId: null, busy: operation !== null }; }
      const record = data.accounts[user.id]; return { ready: !readonly, readonly, error, authenticated: true, userId: user.id, busy: operation !== null, lockedUntil: record.attempts.blockedUntil, retryAfter: locked(record.attempts), expiresAt: session.expiresAt };
    }
    function restoreSession() { return isSessionValid() ? { ok: true, userId: session.userId } : failure('session', 'Reconnectez-vous pour ouvrir cet espace local.'); }
    function logout() {
      sequence++; operation = null; session = null; sessionRead = true;
      try { sessionStorage?.removeItem(SESSION_KEY); if (sessionStorage?.getItem(SESSION_KEY)) return failure('session', 'La session ne peut pas être effacée. Fermez cet onglet pour terminer la déconnexion.'); return { ok: true, message: 'Session locale fermée.' }; } catch (_) { return failure('session', 'La session ne peut pas être effacée. Fermez cet onglet pour terminer la déconnexion.'); }
    }
    function reload() { const ok = readStore(); if (readSession()) isSessionValid(); return ok ? { ok: true } : failure('storage'); }
    function canUseDemo(id) { return readStore() && active(accountById(id)) && data.accounts[id]?.mode === 'demo'; }
    function cancelPending() { sequence++; operation = null; }
    readStore();
    return Object.freeze({ authenticate, login: authenticate, restoreSession, isSessionValid, logout, reload, status, getState: status, getAccount, checkPassword, changePassword, getPreferences, savePreferences, canUseDemo, cancelPending });
  }
  const api = { createAuth, KEY, SESSION_KEY, ITERATIONS, DEFAULT_PREFERENCES, passwordPolicy };
  if (typeof module === 'object' && module.exports) module.exports = api; else root.SigaAccountAuthModel = Object.freeze(api);
})(typeof window !== 'undefined' ? window : globalThis);
