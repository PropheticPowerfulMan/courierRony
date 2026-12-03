/* Device signatures for non-letter reports, not institutional certification.
 * UUIDv4: RFC 9562; UUID OID: ITU-T X.667 / ISO/IEC 9834-8.
 * WebCrypto ECDSA signatures use the 64-byte r || s representation for P-256.
 */
(function (root) {
  'use strict';
  const VERIFY_URL = 'https://propheticpowerfulman.github.io/courierRony/verify.html';
  const DB_NAME = 'courier-rony-siga-document-seal-v1', STORE_NAME = 'identity', KEY_NAME = 'device-p256-v1';
  const TYPES = Object.freeze({ presence: 1, 'presence-pack': 2, pointage: 3, organigramme: 4, calendar: 5, handover: 6 });
  const TYPE_NAMES = Object.freeze(Object.fromEntries(Object.entries(TYPES).map(([key, value]) => [value, key])));
  const FORMAT_VERSION = 1, TOKEN_BYTES = 187, PREFIX_BYTES = 123, MIN_TIME = Date.UTC(2000, 0, 1), MAX_TIME = Date.UTC(2200, 0, 1), FUTURE_TOLERANCE = 5 * 60000;
  const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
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
  function decode(token) {
    if (typeof token !== 'string' || token.length > 500 || token.length !== 250 || !/^[A-Za-z0-9_-]+$/.test(token)) throw sealError('TOKEN_FORMAT', 'Le code de contrôle est incomplet ou mal formé.');
    const bytes = new Uint8Array(TOKEN_BYTES);
    let bits = 0, value = 0, index = 0;
    for (const character of token) {
      value = (value << 6) | ALPHABET.indexOf(character); bits += 6;
      if (bits >= 8) { bits -= 8; if (index < bytes.length) bytes[index++] = (value >>> bits) & 255; }
    }
    if (index !== TOKEN_BYTES || encode(bytes) !== token) throw sealError('TOKEN_FORMAT', 'L’encodage du code de contrôle est invalide.');
    return bytes;
  }
  const hex = bytes => [...bytes].map(value => value.toString(16).padStart(2, '0')).join('');
  const uuidString = bytes => { const value = hex(bytes); return `${value.slice(0, 8)}-${value.slice(8, 12)}-${value.slice(12, 16)}-${value.slice(16, 20)}-${value.slice(20)}`; };
  function uuidToOID(uuid) {
    if (typeof uuid !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(uuid)) throw sealError('UUID_FORMAT', 'Identifiant UUID invalide.');
    return '2.25.' + BigInt('0x' + uuid.replace(/-/g, '')).toString(10);
  }
  function sealError(code, message) { const failure = new Error(message); failure.code = code; return failure; }
  function canonicalDocument(input) {
    if (!input || typeof input !== 'object' || Array.isArray(input) || typeof input.type !== 'string' || !Object.prototype.hasOwnProperty.call(TYPES, input.type)) throw sealError('DOCUMENT_TYPE', 'Ce type de document ne reçoit pas de sceau technique.');
    const title = input.title, reference = input.reference ?? '', body = input.body, orientation = input.orientation ?? 'portrait';
    if (typeof title !== 'string' || !title.trim() || title.length > 500 || typeof reference !== 'string' || reference.length > 500 || typeof body !== 'string' || !body.length || body.length > 5000000 || !['portrait', 'landscape'].includes(orientation)) throw sealError('DOCUMENT_CONTENT', 'Les données du document ne peuvent pas être scellées.');
    // Fixed, alphabetically ordered keys; no hidden fields, names or HTML in the token.
    return JSON.stringify({ body, orientation, reference, title, type: input.type });
  }
  function createIndexedDBKeyStore(indexedDB, timeoutMs = 8000) {
    let connection = null;
    function open() {
      if (connection) return connection;
      connection = new Promise((resolve, reject) => {
        if (!indexedDB || typeof indexedDB.open !== 'function') { reject(sealError('KEY_STORAGE', 'Le stockage sécurisé de la clé de cet appareil est indisponible.')); return; }
        let settled = false, request;
        const timer = setTimeout(() => finish(sealError('KEY_STORAGE', 'Le stockage de la clé ne répond pas. Réessayez.')), timeoutMs);
        function finish(failure, value) { if (settled) { value?.close(); return; } settled = true; clearTimeout(timer); failure ? reject(failure) : resolve(value); }
        try { request = indexedDB.open(DB_NAME, 1); } catch (failure) { finish(failure); return; }
        request.onupgradeneeded = () => { if (!request.result.objectStoreNames.contains(STORE_NAME)) request.result.createObjectStore(STORE_NAME); };
        request.onsuccess = () => { request.result.onversionchange = () => { request.result.close(); connection = null; }; finish(null, request.result); };
        request.onerror = () => finish(request.error || sealError('KEY_STORAGE', 'Impossible d’ouvrir le stockage de la clé.'));
        request.onblocked = () => finish(sealError('KEY_STORAGE', 'Le stockage de la clé est bloqué par une autre fenêtre.'));
      }).catch(failure => { connection = null; throw failure; });
      return connection;
    }
    async function transaction(mode, operation) {
      const db = await open();
      return new Promise((resolve, reject) => {
        let finished = false, tx, request, result;
        const timer = setTimeout(() => { try { tx?.abort(); } catch (_) {} finish(sealError('KEY_STORAGE', 'L’enregistrement de la clé n’a pas été confirmé.')); }, timeoutMs);
        function finish(failure) { if (finished) return; finished = true; clearTimeout(timer); failure ? reject(failure) : resolve(result); }
        try {
          tx = db.transaction(STORE_NAME, mode); request = operation(tx.objectStore(STORE_NAME));
          request.onsuccess = () => { result = request.result; };
          request.onerror = () => finish(request.error || sealError('KEY_STORAGE', 'Le stockage de la clé a refusé l’opération.'));
          tx.oncomplete = () => finish();
          tx.onerror = () => finish(tx.error || request.error || sealError('KEY_STORAGE', 'Le stockage de la clé a échoué.'));
          tx.onabort = () => finish(tx.error || request.error || sealError('KEY_STORAGE', 'L’enregistrement de la clé a été annulé.'));
        } catch (failure) { finish(failure); }
      });
    }
    return { read: () => transaction('readonly', store => store.get(KEY_NAME)), add: record => transaction('readwrite', store => store.add(record, KEY_NAME)) };
  }
  function createSeal(options = {}) {
    const crypto = options.crypto || root.crypto;
    let identityTask = null, store = options.keyStore || null;
    const clock = () => { const value = typeof options.clock === 'function' ? options.clock() : options.clock?.now ? options.clock.now() : Date.now(); return value instanceof Date ? value.getTime() : Number(value); };
    function requireCrypto() {
      if (!crypto?.subtle?.digest || !crypto.subtle.importKey || !crypto.subtle.verify) throw sealError('CRYPTO_UNAVAILABLE', 'La vérification cryptographique nécessite un navigateur récent en contexte sécurisé.');
    }
    const digestBytes = async bytes => { requireCrypto(); return new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)); };
    const hashDocument = async input => hex(await digestBytes(new TextEncoder().encode(canonicalDocument(input))));
    function validTimestamp(value) { return Number.isSafeInteger(value) && value >= MIN_TIME && value < MAX_TIME; }
    function validateKey(key, type, usage) {
      return key && key.type === type && key.algorithm?.name === 'ECDSA' && key.algorithm.namedCurve === 'P-256' && Array.isArray(key.usages) && key.usages.length === 1 && key.usages[0] === usage && (type !== 'private' || key.extractable === false);
    }
    async function validateIdentity(record) {
      if (!record || record.version !== 1 || !validTimestamp(record.createdAt) || !validateKey(record.privateKey, 'private', 'sign') || !validateKey(record.publicKey, 'public', 'verify')) throw sealError('KEY_INVALID', 'La clé enregistrée sur cet appareil est invalide. Aucun sceau de remplacement n’a été créé.');
      const publicBytes = new Uint8Array(await crypto.subtle.exportKey('raw', record.publicKey));
      if (publicBytes.length !== 65 || publicBytes[0] !== 4) throw sealError('KEY_INVALID', 'Le format de la clé publique enregistrée est invalide.');
      const challenge = new TextEncoder().encode('SIGA courierRony device-seal identity check v1');
      const signature = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, record.privateKey, challenge);
      if (!await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, record.publicKey, signature, challenge)) throw sealError('KEY_INVALID', 'La paire de clés enregistrée est incohérente.');
      return { privateKey: record.privateKey, publicKey: record.publicKey, publicBytes, keyFingerprint: hex(await digestBytes(publicBytes)) };
    }
    function identity() {
      if (identityTask) return identityTask;
      identityTask = (async () => {
        requireCrypto();
        if (!crypto.subtle.generateKey || !crypto.subtle.sign || !crypto.subtle.exportKey || typeof crypto.getRandomValues !== 'function') throw sealError('CRYPTO_UNAVAILABLE', 'La création du sceau nécessite Web Crypto et un générateur aléatoire sécurisé.');
        store ||= createIndexedDBKeyStore(options.indexedDB || root.indexedDB, options.storageTimeoutMs || 8000);
        let record = await store.read();
        if (record) return validateIdentity(record);
        const createdAt = clock();
        if (!validTimestamp(createdAt)) throw sealError('CLOCK_INVALID', 'L’horloge de cet appareil ne permet pas de dater le document.');
        const pair = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign', 'verify']);
        record = { version: 1, privateKey: pair.privateKey, publicKey: pair.publicKey, createdAt };
        try { await store.add(record); }
        catch (failure) { if (failure?.name !== 'ConstraintError') throw sealError('KEY_STORAGE', 'La clé privée n’a pas pu être conservée sur cet appareil. Aucun document scellé n’a été émis.'); }
        // Read the committed winner after atomic add, including concurrent tabs.
        const committed = await store.read();
        if (!committed) throw sealError('KEY_STORAGE', 'L’enregistrement durable de la clé n’a pas été confirmé.');
        return validateIdentity(committed);
      })().catch(failure => { identityTask = null; throw failure; });
      return identityTask;
    }
    async function getPublicIdentity() {
      const key = await identity();
      return { publicKey: encode(key.publicBytes), keyFingerprint: key.keyFingerprint, algorithm: 'ECDSA P-256 / SHA-256' };
    }
    function qrImage(url) {
      const generator = options.qrGenerator;
      const library = options.qrcodegen || root.qrcodegen;
      const qr = generator ? generator(url) : library?.QrCode?.encodeText(url, library.QrCode.Ecc.MEDIUM);
      if (!qr || !Number.isInteger(qr.size) || qr.size < 21 || qr.size > 177 || typeof qr.getModule !== 'function') throw sealError('QR_UNAVAILABLE', 'Le générateur QR vérifiable est indisponible. Aucun motif simulé n’a été utilisé.');
      const border = 4, size = qr.size + border * 2, segments = [];
      for (let y = 0; y < qr.size; y++) for (let x = 0; x < qr.size; x++) if (qr.getModule(x, y)) segments.push(`M${x + border},${y + border}h1v1h-1z`);
      const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="32mm" height="32mm" viewBox="0 0 ${size} ${size}" shape-rendering="crispEdges"><rect width="${size}" height="${size}" fill="#fff"/><path d="${segments.join('')}" fill="#000"/></svg>`;
      return { qrSvg: svg, qrDataURL: 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg) };
    }
    async function issue(input) {
      const canonical = canonicalDocument(input), type = JSON.parse(canonical).type, issuedAt = clock();
      if (!validTimestamp(issuedAt)) throw sealError('CLOCK_INVALID', 'L’horloge de cet appareil ne permet pas de dater le document.');
      const key = await identity(), uuidBytes = crypto.getRandomValues(new Uint8Array(16));
      uuidBytes[6] = (uuidBytes[6] & 15) | 64; uuidBytes[8] = (uuidBytes[8] & 63) | 128;
      const uuid = uuidString(uuidBytes), digest = await digestBytes(new TextEncoder().encode(canonical)), bytes = new Uint8Array(TOKEN_BYTES);
      bytes[0] = FORMAT_VERSION; bytes[1] = TYPES[type]; bytes.set(uuidBytes, 2);
      new DataView(bytes.buffer).setBigUint64(18, BigInt(issuedAt), false); bytes.set(digest, 26); bytes.set(key.publicBytes, 58);
      const signature = new Uint8Array(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key.privateKey, bytes.subarray(0, PREFIX_BYTES)));
      if (signature.length !== 64) throw sealError('SIGNATURE_FORMAT', 'Le format de la signature cryptographique est invalide.');
      bytes.set(signature, 123);
      const token = encode(bytes), url = VERIFY_URL + '#s=' + token, qr = qrImage(url);
      return { uuid, oid: uuidToOID(uuid), type, typeCode: TYPES[type], sha256: hex(digest), token, url, issuedAt: new Date(issuedAt).toISOString(), keyFingerprint: key.keyFingerprint, ...qr, assurance: 'device-signature-only' };
    }
    async function verifyToken(token) {
      let metadata;
      try {
        requireCrypto();
        const bytes = decode(token), uuidBytes = bytes.slice(2, 18), timestamp = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength).getBigUint64(18, false);
        if (bytes[0] !== FORMAT_VERSION) throw sealError('TOKEN_VERSION', 'La version de ce code de contrôle n’est pas prise en charge.');
        if (!ownType(bytes[1])) throw sealError('TOKEN_TYPE', 'Le type de document du code de contrôle est invalide.');
        if ((uuidBytes[6] & 240) !== 64 || (uuidBytes[8] & 192) !== 128) throw sealError('TOKEN_UUID', 'L’identifiant du code de contrôle n’est pas un UUIDv4 valide.');
        if (timestamp > BigInt(Number.MAX_SAFE_INTEGER) || !validTimestamp(Number(timestamp))) throw sealError('TOKEN_TIME', 'La date déclarée dans le code de contrôle est invalide.');
        const publicBytes = bytes.slice(58, 123);
        if (publicBytes[0] !== 4) throw sealError('TOKEN_KEY', 'Le format de la clé publique du code de contrôle est invalide.');
        const uuid = uuidString(uuidBytes);
        const currentTime = clock(), timeWarning = !Number.isFinite(currentTime) ? 'L’horloge locale ne permet pas de contrôler la date déclarée.' : Number(timestamp) > currentTime + FUTURE_TOLERANCE ? 'La date déclarée se situe dans le futur : contrôlez les horloges des appareils.' : '';
        metadata = { type: TYPE_NAMES[bytes[1]], typeCode: bytes[1], uuid, oid: uuidToOID(uuid), issuedAt: new Date(Number(timestamp)).toISOString(), sha256: hex(bytes.slice(26, 58)), keyFingerprint: hex(await digestBytes(publicBytes)), timeWarning };
        let key;
        try { key = await crypto.subtle.importKey('raw', publicBytes, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']); }
        catch (_) { throw sealError('TOKEN_KEY', 'La clé publique du code de contrôle n’est pas une clé P-256 valide.'); }
        const valid = await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, key, bytes.slice(123), bytes.subarray(0, PREFIX_BYTES));
        if (!valid) throw sealError('TOKEN_SIGNATURE', 'La signature technique ne correspond pas au code de contrôle.');
        return { valid: true, ok: true, signatureValid: true, ...metadata, metadata, message: 'Signature technique vérifiée. La clé embarquée n’atteste aucune autorité institutionnelle.' + (timeWarning ? ' ' + timeWarning : ''), assurance: 'device-signature-only', institutionalAuthority: false };
      } catch (failure) {
        return { valid: false, ok: false, signatureValid: false, reason: failure.code || 'VERIFICATION_FAILED', message: failure.code ? failure.message : 'La vérification cryptographique n’a pas pu être effectuée.', ...(metadata ? { metadata } : {}), institutionalAuthority: false };
      }
    }
    async function verifyDocument(token, input) {
      const verified = await verifyToken(token);
      if (!verified.valid) return verified;
      try { const matchesContent = await hashDocument(input) === verified.sha256; return { ...verified, valid: matchesContent, ok: matchesContent, matchesContent, message: matchesContent ? 'Signature technique et contenu canonique concordants.' : 'Le contenu canonique fourni ne correspond pas à l’empreinte du sceau.' }; }
      catch (failure) { return { valid: false, ok: false, signatureValid: true, matchesContent: false, reason: failure.code || 'DOCUMENT_CONTENT', message: 'Le contenu fourni ne peut pas être comparé au sceau.' }; }
    }
    return Object.freeze({ issue, verifyToken, hashDocument, verifyDocument, getPublicIdentity });
  }
  function ownType(code) { return Object.prototype.hasOwnProperty.call(TYPE_NAMES, code); }
  const exports = { createSeal, createIndexedDBKeyStore, canonicalDocument, uuidToOID, TYPES, VERIFY_URL, DB_NAME, STORE_NAME, KEY_NAME };
  if (typeof module === 'object' && module.exports) module.exports = exports;
  else root.SigaDocumentSeal = Object.freeze({ ...createSeal(), ...exports });
})(typeof window !== 'undefined' ? window : globalThis);
