/* Matériel et dotations : registre local de démonstration, indépendant des finances. */
(function (root) {
  'use strict';
  const KEY = 'siga_resources_v1';
  const STATUS = { disponible: 'Disponible', affecte: 'En dotation', pret: 'En prêt', maintenance: 'En maintenance', reforme: 'Réformé' };
  const CONDITIONS = { bon: 'Bon état', usage: 'Usure normale', reparer: 'À réparer', hors_service: 'Hors service' };
  const ACTIONS = { creation: 'Entrée au registre', modification: 'Fiche corrigée', dotation: 'Dotation', pret: 'Prêt', retour: 'Retour', transfert: 'Transfert', maintenance: 'Mise en maintenance', remise_service: 'Remise en service', reforme: 'Réforme logique', verification: 'Vérification physique', incident: 'Incident signalé' };
  const CATEGORIES = ['Informatique', 'Mobilier', 'Équipement de bureau', 'Communication', 'Autre'];
  const clone = value => JSON.parse(JSON.stringify(value));
  const clean = value => String(value ?? '').trim();
  const identity = value => clean(value).replace(/\s+/g, '').toLocaleLowerCase('fr');
  const org = value => clean(value).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('fr').replace(/^bureau\s+/, '').replace(/\s+/g, ' ');
  const validId = value => typeof value === 'string' && /^[a-z0-9_-]{1,80}$/i.test(value);
  const validDate = value => typeof value === 'string' && /^(19|20|21)\d{2}-\d{2}-\d{2}$/.test(value) && Number.isFinite(Date.parse(value + 'T12:00:00Z')) && new Date(value + 'T12:00:00Z').toISOString().slice(0, 10) === value;
  const empty = () => ({ version: 1, revision: 0, assets: [] });
  const fail = (error, key) => ({ ok: false, error, message: error, ...(key ? { key } : {}) });
  const bounded = (value, max, required = false) => typeof value === 'string' && value.length <= max && (!required || !!value.trim());
  function validateAsset(input) {
    if (!input || typeof input !== 'object') return fail('La fiche est invalide.');
    const limits = { inventory: 60, label: 160, serial: 120, location: 180 };
    for (const [key, max] of Object.entries(limits)) if (!bounded(input[key] ?? '', max, ['inventory', 'label', 'location'].includes(key))) return fail('Vérifiez le champ « ' + ({ inventory: 'Numéro d’inventaire', label: 'Désignation', serial: 'N° de série', location: 'Lieu' })[key] + ' ».', key);
    if (!/^[\p{L}\p{N}][\p{L}\p{N} ._/-]*$/u.test(clean(input.inventory))) return fail('Le numéro d’inventaire contient des caractères non admis.', 'inventory');
    if (!CATEGORIES.includes(input.category)) return fail('Choisissez une catégorie.', 'category');
    if (!Object.hasOwn(CONDITIONS, input.condition)) return fail('Choisissez un état matériel.', 'condition');
    if (input.acquisitionDate && !validDate(input.acquisitionDate)) return fail('La date d’acquisition est invalide.', 'acquisitionDate');
    return { ok: true, value: { inventory: clean(input.inventory), label: clean(input.label), serial: clean(input.serial), location: clean(input.location), category: input.category, condition: input.condition, acquisitionDate: input.acquisitionDate || '' } };
  }
  const custody = record => ({ status: record.status, assigneeCode: record.assigneeCode, assigneeMat: record.assigneeMat, assigneeName: record.assigneeName, bureau: record.bureau, division: record.division, location: record.location });
  function normalize(value) {
    if (!value || value.version !== 1 || !Number.isSafeInteger(value.revision) || value.revision < 0 || !Array.isArray(value.assets) || value.assets.length > 2000) return null;
    const result = empty(), ids = new Set(), numbers = new Set(); result.revision = value.revision;
    for (const record of value.assets) {
      const checked = validateAsset(record);
      if (!checked.ok || !validId(record.id) || ids.has(record.id) || numbers.has(identity(record.inventory)) || !Object.hasOwn(STATUS, record.status) || !Number.isSafeInteger(record.revision) || record.revision < 1 || !Number.isFinite(record.createdAt) || !Number.isFinite(record.updatedAt) || record.updatedAt < record.createdAt || typeof record.demo !== 'boolean') return null;
      if (!['assigneeCode', 'assigneeMat', 'assigneeName', 'bureau', 'division'].every(key => bounded(record[key], key === 'assigneeCode' ? 80 : 300))) return null;
      if (record.assigneeCode && (!validId(record.assigneeCode) || !record.assigneeMat || !record.assigneeName) || !record.assigneeCode && [record.assigneeMat, record.assigneeName, record.bureau, record.division].some(Boolean) || ['affecte', 'pret'].includes(record.status) && !record.assigneeCode || record.status === 'disponible' && record.assigneeCode) return null;
      if (!Array.isArray(record.log) || !record.log.length || record.log.length > 1000 || record.log.length !== record.revision) return null;
      const log = []; let lastAt = record.createdAt;
      for (const entry of record.log) {
        if (!entry || !Object.hasOwn(ACTIONS, entry.action) || !Number.isFinite(entry.at) || entry.at < lastAt || !bounded(entry.by, 80, true) || !bounded(entry.actor, 300, true) || !bounded(entry.note, 1200, true)) return null;
        if (entry.action === 'verification' ? !['present', 'absent', 'ecart'].includes(entry.result) : entry.result !== undefined) return null;
        const item = { at: entry.at, by: entry.by, actor: entry.actor, action: entry.action, note: entry.note };
        if (entry.result) item.result = entry.result;
        for (const key of ['before', 'after']) {
          const snapshot = entry[key];
          if (!snapshot || !Object.hasOwn(STATUS, snapshot.status) || !['assigneeCode', 'assigneeMat', 'assigneeName', 'bureau', 'division', 'location'].every(name => bounded(snapshot[name], name === 'location' ? 180 : 300))) return null;
          item[key] = custody(snapshot);
        }
        if (log.length && JSON.stringify(item.before) !== JSON.stringify(log.at(-1).after)) return null;
        log.push(item); lastAt = entry.at;
      }
      if (log[0].action !== 'creation' || log[0].at !== record.createdAt || lastAt !== record.updatedAt || JSON.stringify(log.at(-1).after) !== JSON.stringify(custody(record))) return null;
      ids.add(record.id); numbers.add(identity(record.inventory));
      result.assets.push({ id: record.id, ...checked.value, status: record.status, assigneeCode: record.assigneeCode, assigneeMat: record.assigneeMat, assigneeName: record.assigneeName, bureau: record.bureau, division: record.division, demo: record.demo, revision: record.revision, createdAt: record.createdAt, updatedAt: record.updatedAt, log });
    }
    return result;
  }
  function createModel(options = {}) {
    const storage = options.storage, clock = options.clock || Date.now;
    let db = empty(), raw = null, issue = '', counter = 0;
    const directory = () => options.getDirectory ? options.getDirectory() : options.directory || [];
    const people = () => directory().filter(person => person && validId(String(person.code)) && identity(person.mat));
    const personFor = user => people().find(person => identity(user?.prof?.mat) && identity(person.mat) === identity(user.prof.mat));
    const canonical = user => { const users = options.getUsers ? options.getUsers() : options.users; return users ? users.find(item => item.id === user?.id) : user; };
    function active(user) {
      if (!user || !validId(user.id) || !['agent', 'hier', 'sec', 'dir'].includes(user.role) || user.active === false || personFor(user)?.active === false || options.isActive && !options.isActive(user)) return false;
      const users = options.getUsers ? options.getUsers() : options.users;
      const known = canonical(user);
      return (!users || !!known && known.active !== false && known.role === user.role && identity(known.prof?.mat) === identity(user.prof?.mat)) && (user.role !== 'agent' || !!personFor(user));
    }
    const manager = user => active(user) && ['sec', 'dir'].includes(user.role);
    function currentCustody(record) {
      const person = people().find(item => String(item.code) === record.assigneeCode && identity(item.mat) === identity(record.assigneeMat));
      return person ? { ...custody(record), assigneeName: clean(person.name), bureau: clean(person.bureau), division: clean(person.division), assigneeActive: person.active !== false } : { ...custody(record), assigneeActive: !record.assigneeCode };
    }
    function canSee(user, record) {
      if (!active(user) || !record) return false;
      user = canonical(user);
      if (manager(user)) return true;
      if (user.role === 'agent') return !!record.assigneeCode && !!identity(user.prof?.mat) && identity(user.prof.mat) === identity(record.assigneeMat) && (!user.staffCode || String(user.staffCode) === record.assigneeCode);
      const person = personFor(user), bureau = person?.bureau || user.prof?.bureau || '', division = person?.division || user.prof?.division || '', current = currentCustody(record);
      const divisionHead = user.me === 'cd' || /chef\s+de\s+division/i.test(user.prof?.grade || '') || !bureau;
      return divisionHead ? !!division && org(division) === org(current.division) : !!bureau && org(bureau) === org(current.bureau) && !!division && org(division) === org(current.division);
    }
    function reload() {
      try {
        const nextRaw = storage?.getItem(KEY) ?? null;
        const parsed = nextRaw === null ? empty() : normalize(JSON.parse(nextRaw));
        if (!parsed) throw Error('Invalid resources data');
        db = parsed; raw = nextRaw; issue = ''; return true;
      } catch (_) { issue = 'Le registre matériel est illisible ou inaccessible. Son contenu original est conservé ; aucune écriture n’est autorisée.'; return false; }
    }
    reload();
    function transact(user, mutate, system = false) {
      if (!system && !active(user)) return fail('Ce compte n’est plus actif.');
      if (issue) return fail(issue);
      try {
        const observed = storage?.getItem(KEY) ?? null;
        if (observed !== raw) { reload(); return fail('Le registre a changé dans un autre onglet. Votre saisie reste ouverte ; relisez la fiche avant de réessayer.'); }
      } catch (_) { return fail('Le stockage ne peut pas être relu. Votre saisie est conservée.'); }
      const next = clone(db), result = mutate(next);
      if (!result.ok) return result;
      next.revision++;
      if (!normalize(next)) return fail('La cohérence du registre n’a pas pu être vérifiée. Aucune donnée n’a été modifiée.');
      const serialized = JSON.stringify(next);
      try { if (!storage?.setItem) throw Error('Unavailable'); storage.setItem(KEY, serialized); }
      catch (_) { return fail('Enregistrement impossible : stockage indisponible ou plein. Votre saisie et le registre précédent sont conservés.'); }
      db = next; raw = serialized; return clone(result);
    }
    function log(record, user, action, note, before, result) {
      const at = Math.max(Number(clock()), record.updatedAt || 0);
      record.updatedAt = at; record.revision++;
      record.log.push({ at, by: user.id, actor: clean(user.name || user.id), action, note: clean(note), before, after: custody(record), ...(result ? { result } : {}) });
    }
    function assign(record, code) {
      const person = people().find(item => String(item.code) === String(code) && item.active !== false);
      if (!person) return fail('Choisissez un détenteur actif dans le référentiel du personnel.', 'assigneeCode');
      Object.assign(record, { assigneeCode: String(person.code), assigneeMat: clean(person.mat), assigneeName: clean(person.name), bureau: clean(person.bureau), division: clean(person.division) });
      return { ok: true };
    }
    const clearCustody = record => Object.assign(record, { assigneeCode: '', assigneeMat: '', assigneeName: '', bureau: '', division: '' });
    function locate(next, user, id, expected) {
      const record = next.assets.find(item => item.id === id);
      if (!canSee(user, record)) return fail('Cette fiche n’est pas accessible dans votre périmètre.');
      if (!Number.isSafeInteger(expected) || record.revision !== expected) return fail('Cette fiche a changé. Votre saisie est conservée ; rouvrez la fiche après relecture.');
      if (record.log.length >= 1000) return fail('La limite de 1 000 événements de cette fiche est atteinte. Exportez le registre.');
      return { ok: true, record };
    }
    function createInto(next, user, input, demo = false) {
      const checked = validateAsset(input);
      if (!checked.ok) return checked;
      if (input.reason !== undefined && !bounded(input.reason, 1200)) return fail('Limitez le motif d’entrée à 1 200 caractères.', 'reason');
      if (next.assets.length >= 2000) return fail('La limite de 2 000 biens est atteinte.');
      if (next.assets.some(item => identity(item.inventory) === identity(checked.value.inventory))) return fail('Ce numéro d’inventaire existe déjà.', 'inventory');
      let id; do { id = 'mat-' + Number(clock()).toString(36) + '-' + (++counter).toString(36); } while (next.assets.some(item => item.id === id));
      const record = { id, ...checked.value, status: 'disponible', assigneeCode: '', assigneeMat: '', assigneeName: '', bureau: '', division: '', demo, revision: 0, createdAt: Number(clock()), updatedAt: 0, log: [] };
      const before = custody(record);
      if (input.assigneeCode) { const assigned = assign(record, input.assigneeCode); if (!assigned.ok) return assigned; record.status = 'affecte'; }
      record.updatedAt = record.createdAt;
      log(record, user, 'creation', demo ? 'Exemple fictif initialisé par SIGA.' : clean(input.reason) || 'Entrée au registre de démonstration.', before);
      record.createdAt = record.log[0].at;
      next.assets.push(record); return { ok: true, value: record };
    }
    const exposed = record => ({ ...clone(record), ...currentCustody(record) });
    function list(user) { return active(user) ? db.assets.filter(record => canSee(user, record)).map(exposed) : []; }
    function summary(user) {
      if (!active(user)) return null;
      const records = list(user), counts = Object.fromEntries(Object.keys(STATUS).map(status => [status, records.filter(item => item.status === status).length]));
      return { total: records.length, ...counts, incidents: records.filter(item => item.log.findLastIndex(entry => entry.action === 'incident') > item.log.findLastIndex(entry => entry.action === 'verification')).length, verified: records.filter(item => item.log.some(entry => entry.action === 'verification')).length };
    }
    return Object.freeze({
      reload, issue: () => issue, canAccess: active, canManage: manager, canSee,
      list, get: (user, id) => list(user).find(item => item.id === id) || null,
      getSummary: summary,
      assignees: user => manager(user) ? clone(people().filter(person => person.active !== false)) : [],
      create(user, input) { if (!manager(user)) return fail('Seuls le secrétariat et la direction peuvent inscrire un bien.'); return transact(user, next => createInto(next, user, input)); },
      edit(user, id, input, expected) {
        if (!manager(user)) return fail('Seuls le secrétariat et la direction peuvent corriger une fiche.');
        const checked = validateAsset(input); if (!checked.ok) return checked;
        if (!bounded(input.reason, 1200, true)) return fail('Indiquez le motif de la correction.', 'reason');
        return transact(user, next => {
          const found = locate(next, user, id, expected); if (!found.ok) return found;
          const record = found.record;
          if (record.status === 'reforme') return fail('Une fiche réformée est conservée en lecture seule.');
          if (next.assets.some(item => item.id !== id && identity(item.inventory) === identity(checked.value.inventory))) return fail('Ce numéro d’inventaire existe déjà.', 'inventory');
          if (input.assigneeCode !== undefined && input.assigneeCode !== record.assigneeCode || input.status !== undefined && input.status !== record.status) return fail('Utilisez un mouvement pour modifier la dotation.');
          const before = custody(record); Object.assign(record, checked.value); log(record, user, 'modification', input.reason, before); return { ok: true, value: record };
        });
      },
      move(user, id, input, expected) {
        if (!manager(user)) return fail('Seuls le secrétariat et la direction peuvent enregistrer un mouvement.');
        if (!input || !['dotation', 'pret', 'retour', 'transfert', 'maintenance', 'remise_service', 'reforme'].includes(input.action)) return fail('Choisissez un mouvement valide.', 'action');
        if (!bounded(input.reason, 1200, true)) return fail('Indiquez le motif du mouvement.', 'reason');
        if (input.location !== undefined && !bounded(input.location, 180, true)) return fail('Indiquez un lieu de 1 à 180 caractères.', 'location');
        return transact(user, next => {
          const found = locate(next, user, id, expected); if (!found.ok) return found;
          const record = found.record, before = custody(record), action = input.action;
          if (record.status === 'reforme') return fail('Ce bien est réformé ; son historique est conservé.');
          if (['dotation', 'pret'].includes(action) && record.status !== 'disponible' || ['retour', 'transfert'].includes(action) && !['affecte', 'pret'].includes(record.status) || action === 'maintenance' && record.status === 'maintenance' || action === 'remise_service' && record.status !== 'maintenance') return fail('Ce mouvement ne convient pas au statut actuel du bien.', 'action');
          if (['dotation', 'pret', 'transfert'].includes(action)) {
            if (action === 'transfert' && String(input.assigneeCode) === record.assigneeCode) return fail('Choisissez un autre détenteur pour le transfert.', 'assigneeCode');
            const assigned = assign(record, input.assigneeCode); if (!assigned.ok) return assigned;
            record.status = action === 'pret' ? 'pret' : 'affecte';
          } else if (action === 'retour') { clearCustody(record); record.status = 'disponible'; }
          else if (action === 'remise_service') {
            const previousStatus = record.log.findLast(entry => entry.action === 'maintenance')?.before.status;
            record.status = record.assigneeCode ? previousStatus === 'pret' ? 'pret' : 'affecte' : 'disponible';
          }
          else record.status = action;
          if (input.location) record.location = clean(input.location);
          log(record, user, action, input.reason, before); return { ok: true, value: record };
        });
      },
      verify(user, id, input, expected) {
        if (!active(user) || !['hier', 'sec', 'dir'].includes(user.role)) return fail('La vérification physique est réservée aux responsables de ce périmètre.');
        if (!input || !['present', 'absent', 'ecart'].includes(input.result)) return fail('Choisissez le constat physique.', 'result');
        if (!bounded(input.reason, 1200, true)) return fail('Décrivez le constat de vérification.', 'reason');
        return transact(user, next => { const found = locate(next, user, id, expected); if (!found.ok) return found; const record = found.record; log(record, user, 'verification', input.reason, custody(record), input.result); return { ok: true, value: record }; });
      },
      incident(user, id, input, expected) {
        if (!active(user) || user.role !== 'agent') return fail('Le signalement personnel est réservé au détenteur Agent.');
        if (!input || !bounded(input.reason, 1200, true)) return fail('Décrivez l’incident sans dépasser 1 200 caractères.', 'reason');
        return transact(user, next => { const found = locate(next, user, id, expected); if (!found.ok) return found; const record = found.record; if (record.status === 'reforme') return fail('Ce bien est réformé.'); log(record, user, 'incident', input.reason, custody(record)); return { ok: true, value: record }; });
      },
      exportJSON(user) { if (!active(user) || issue) return fail(issue || 'Ce compte n’est plus actif.'); const normalized = normalize({ version: 1, revision: db.revision, assets: db.assets.filter(record => canSee(user, record)).map(clone) }); return normalized ? { ok: true, value: { ...normalized, scope: user.id, exportedAt: Number(clock()), demo: true } } : fail('Le registre ne peut pas être exporté.'); },
      exportCSV(user) {
        if (!active(user) || issue) return fail(issue || 'Ce compte n’est plus actif.');
        const cell = value => { const text = String(value ?? ''); return '"' + (/^\s*[=+@\-\t\r]/.test(text) ? "'" + text : text).replace(/"/g, '""') + '"'; };
        const rows = [['Inventaire', 'Désignation', 'Catégorie', 'N° de série', 'État', 'Statut', 'Lieu', 'Code détenteur', 'Détenteur', 'Bureau', 'Division', 'Acquisition', 'Exemple fictif'], ...list(user).map(record => [record.inventory, record.label, record.category, record.serial, CONDITIONS[record.condition], STATUS[record.status], record.location, record.assigneeCode, record.assigneeName, record.bureau, record.division, record.acquisitionDate, record.demo ? 'Oui' : 'Démonstration locale'])];
        return { ok: true, value: '\uFEFF' + rows.map(row => row.map(cell).join(';')).join('\r\n') };
      },
      seedDemo() {
        if (issue || raw !== null || db.assets.length) return { ok: true, seeded: false };
        const candidates = people().filter(person => person.active !== false), users = options.getUsers ? options.getUsers() : options.users || [];
        const preferred = users.filter(user => user.role === 'agent').map(personFor).filter(person => person?.active !== false && person);
        const chosen = [...new Map([...preferred, ...candidates].map(person => [String(person.code), person])).values()];
        if (!chosen.length) return { ok: true, seeded: false };
        return transact(null, next => {
          for (const [index, label] of ['Ordinateur portable · exemple', 'Écran de bureau · exemple', 'Fauteuil de travail · exemple'].entries()) {
            const result = createInto(next, { id: 'demo', name: 'SIGA · données fictives' }, { inventory: 'DEMO-MAT-00' + (index + 1), label, category: index === 2 ? 'Mobilier' : 'Informatique', condition: index === 1 ? 'usage' : 'bon', serial: '', location: 'Bureau · exemple fictif', acquisitionDate: '', assigneeCode: String(chosen[index % chosen.length].code) }, true);
            if (!result.ok) return result;
          }
          return { ok: true, seeded: true };
        }, true);
      }
    });
  }
  if (typeof module === 'object' && module.exports) module.exports = { KEY, STATUS, CONDITIONS, ACTIONS, CATEGORIES, validDate, validateAsset, normalize, createModel };
  if (!root.document) return;

  let storage; try { storage = root.localStorage; } catch (_) {}
  const actor = () => typeof U !== 'undefined' ? U : null;
  const model = createModel({ storage, getDirectory: () => typeof DB !== 'undefined' ? DB.staffDirectory || [] : [], getUsers: () => typeof USERS !== 'undefined' ? USERS : [], isActive: user => typeof sigaIsActiveUser !== 'function' || sigaIsActiveUser(user) });
  const filters = { query: '', status: '', assignee: '', bureau: '', page: 1 };
  let owner = '', context = null, baseline = '', returnFocus = null;
  const $ = selector => root.document.querySelector(selector);
  const safe = value => String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));
  const selected = (value, match) => value === match ? ' selected' : '';
  const tell = (message, options = {}) => { if (typeof toast === 'function') toast(message, { kind: 'error', ...options }); };
  const dateLabel = timestamp => new Date(timestamp).toLocaleString('fr-FR', { dateStyle: 'medium', timeStyle: 'short' });
  const statusClass = status => status === 'maintenance' ? 'warning' : status === 'reforme' ? 'danger' : status === 'disponible' ? 'success' : 'blue';
  const badge = record => `<span class="resources-tag resources-${statusClass(record.status)}">${safe(STATUS[record.status])}</span>`;
  const branch = record => root.SigaBranches?.badge ? root.SigaBranches.badge({ bureau: record.bureau, division: record.division }, { compact: true }) : safe(record.bureau || 'À attribuer');
  const button = (action, label, id = '', primary = false) => `<button type="button" class="${primary ? 'btn' : 'btn alt'}" data-res-action="${action}"${id ? ` data-res-id="${safe(id)}"` : ''}>${label}</button>`;
  function matching() {
    const query = filters.query.toLocaleLowerCase('fr');
    return model.list(actor()).filter(record => (!filters.status || filters.status === record.status) && (!filters.assignee || filters.assignee === record.assigneeCode) && (!filters.bureau || filters.bureau === record.bureau) && (!query || [record.inventory, record.label, record.serial, record.assigneeName, record.location, record.bureau, record.division].join(' ').toLocaleLowerCase('fr').includes(query))).sort((a, b) => b.updatedAt - a.updatedAt || a.inventory.localeCompare(b.inventory, 'fr'));
  }
  function resultsHTML() {
    const records = matching(), pages = Math.max(1, Math.ceil(records.length / 8)); filters.page = Math.min(pages, Math.max(1, filters.page));
    const page = records.slice((filters.page - 1) * 8, filters.page * 8);
    return `<div class="resources-results-title"><h3>Registre des biens</h3><span>${records.length} résultat(s)</span></div>${page.length ? `<div class="resources-grid">${page.map(record => { const verification = record.log.findLast(entry => entry.action === 'verification'); return `<article class="resources-card"><div class="resources-card-top"><span class="resources-inventory">${safe(record.inventory)}</span>${badge(record)}</div><h4>${safe(record.label)}</h4><p>${safe(record.category)} · ${safe(CONDITIONS[record.condition])}</p><dl><div><dt>Détenteur</dt><dd>${safe(record.assigneeName || 'Réserve · sans détenteur')}${record.assigneeCode && !record.assigneeActive ? ' <span class="resources-tag resources-warning">Profil inactif</span>' : ''}</dd></div><div><dt>Service</dt><dd>${branch(record)}<small>${safe(record.division)}</small></dd></div><div><dt>Lieu</dt><dd>${safe(record.location)}</dd></div></dl><p class="resources-check">${verification ? `Dernier constat : ${safe({ present: 'présent', absent: 'absent', ecart: 'écart constaté' }[verification.result])} · ${safe(dateLabel(verification.at))}` : 'Vérification physique à réaliser'}</p><div class="resources-card-footer">${record.demo ? '<span class="resources-demo-tag">Exemple fictif</span>' : '<span class="resources-demo-tag">Démonstration locale</span>'}${button('view', 'Ouvrir la fiche', record.id)}</div></article>`; }).join('')}</div>` : '<div class="resources-empty"><h4>Aucun bien dans cette vue</h4><p>Ajustez les filtres ou inscrivez un bien dans le registre.</p></div>'}<div class="resources-pagination">${button('previous', 'Page précédente')}<span>Page ${filters.page} / ${pages}</span>${button('next', 'Page suivante')}</div>`;
  }
  function updateResults() { const host = $('[data-res-results]'); if (host) host.innerHTML = resultsHTML(); const previous = $('[data-res-action="previous"]'), next = $('[data-res-action="next"]'); if (previous) previous.disabled = filters.page <= 1; if (next) next.disabled = filters.page * 8 >= matching().length; }
  function renderResources() {
    const user = actor();
    if (!model.canAccess(user)) return '<section class="page resources-page"><h2>Matériel & dotations</h2><p role="status">Ce compte n’est plus actif.</p></section>';
    if (owner !== user.id) { owner = user.id; Object.assign(filters, { query: '', status: '', assignee: '', bureau: '', page: 1 }); close(true); }
    model.seedDemo();
    const records = model.list(user), summary = model.getSummary(user), assignees = [...new Map(records.filter(item => item.assigneeCode).map(item => [item.assigneeCode, item.assigneeName])).entries()].sort((a, b) => a[1].localeCompare(b[1], 'fr'));
    const bureaux = [...new Set(records.map(item => item.bureau).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'fr'));
    return `<section class="page resources-page" id="resources-root"><div class="resources-heading"><div><p class="eyebrow">MOYENS & PATRIMOINE</p><h2>Matériel & dotations</h2><p>Retrouvez les biens confiés, leurs mouvements et les constats de terrain.</p></div><div class="resources-actions">${button('csv', 'Exporter CSV')}${button('json', 'Sauvegarde JSON')}${model.canManage(user) ? button('new', 'Inscrire un bien', '', true) : ''}</div></div><p class="resources-notice">Registre de démonstration · données locales · aucun document ni mouvement n’a de valeur officielle. ${user.role === 'agent' ? 'Votre vue contient uniquement les biens qui vous sont confiés.' : user.role === 'hier' ? 'Votre vue suit les biens de votre bureau ou de votre division.' : 'Les montants d’achat restent dans le module financier.'}</p>${model.issue() ? `<p class="resources-alert" role="alert">${safe(model.issue())}</p>` : ''}<div class="resources-kpis">${[['Biens visibles', summary.total, 'blue', 'Dans votre périmètre'], ['En dotation ou prêt', summary.affecte + summary.pret, 'success', `${summary.disponible} disponible(s)`], ['Maintenance', summary.maintenance, 'warning', `${summary.reforme} réformé(s)`], ['Incidents à revoir', summary.incidents, 'danger', `${summary.verified} bien(s) vérifié(s)`]].map(([label, count, color, note]) => `<div class="resources-kpi resources-${color}"><span>${label}</span><strong>${count}</strong><small>${note}</small></div>`).join('')}</div><div class="resources-toolbar"><label class="resources-search">Rechercher<input type="search" data-res-filter="query" value="${safe(filters.query)}" placeholder="Inventaire, matériel, lieu…" autocomplete="off"></label><label>Statut<select data-res-filter="status"><option value="">Tous les statuts</option>${Object.entries(STATUS).map(([key, label]) => `<option value="${key}"${selected(filters.status, key)}>${label}</option>`).join('')}</select></label>${user.role !== 'agent' ? `<label>Détenteur<select data-res-filter="assignee"><option value="">Tous les détenteurs</option>${assignees.map(([code, name]) => `<option value="${safe(code)}"${selected(filters.assignee, code)}>${safe(name)}</option>`).join('')}</select></label><label>Bureau<select data-res-filter="bureau"><option value="">Tous les bureaux</option>${bureaux.map(bureau => `<option value="${safe(bureau)}"${selected(filters.bureau, bureau)}>${safe(bureau)}</option>`).join('')}</select></label>` : ''}</div><div data-res-results>${resultsHTML()}</div><p class="resources-footnote">Les corrections, mouvements, signalements et vérifications sont ajoutés au journal. Les biens réformés restent consultables. Exportez régulièrement le JSON de votre périmètre.</p></section>`;
  }
  function refresh() { if (typeof render === 'function' && typeof V !== 'undefined' && V.screen === 'resources') render(); else { const page = $('#resources-root'); if (page) { page.outerHTML = renderResources(); mount(); } } }
  function fields() { const result = {}, form = $('#resources-form'); if (form) for (const element of form.querySelectorAll('input,select,textarea')) if (element.name && !['password', 'file'].includes(element.type)) result[element.name] = String(element.value); return result; }
  function hasUnsaved() { return Boolean(model.canAccess(actor()) && context && context.owner === actor()?.id && $('#resources-dialog')?.open && context.mode !== 'view' && JSON.stringify(fields()) !== baseline); }
  function close(force = false) { if (!force && hasUnsaved()) { tell('Votre saisie est conservée. Enregistrez-la ou utilisez « Abandonner la saisie ».', { kind: 'warning' }); return false; } const dialog = $('#resources-dialog'); if (dialog?.open) dialog.close(); dialog?.remove(); context = null; baseline = ''; returnFocus?.focus?.({ preventScroll: true }); return true; }
  const textField = (name, label, value, limit, required = false) => `<label>${label}<input type="text" name="${name}" value="${safe(value)}" maxlength="${limit}"${required ? ' required' : ''}></label>`;
  const selectField = (name, label, value, options) => `<label>${label}<select name="${name}">${options.map(([key, title]) => `<option value="${safe(key)}"${selected(value, key)}>${safe(title)}</option>`).join('')}</select></label>`;
  function assigneeOptions(value = '') { const options = [['', 'Réserve · sans détenteur'], ...model.assignees(actor()).sort((a, b) => a.name.localeCompare(b.name, 'fr')).map(person => [String(person.code), `${person.name} · ${person.mat} · ${person.bureau || person.division || 'Service non renseigné'}`])]; if (value && !options.some(([key]) => key === value)) options.push([value, 'Détenteur précédent · profil inactif']); return options; }
  function showDialog(title, body, ctx, form = false) {
    if (hasUnsaved()) { tell('Une saisie du matériel est déjà ouverte et reste conservée.', { kind: 'warning' }); return false; }
    close(true); returnFocus = root.document.activeElement;
    const dialog = root.document.createElement('dialog'); dialog.id = 'resources-dialog'; dialog.className = 'resources-dialog'; dialog.setAttribute('aria-labelledby', 'resources-dialog-title');
    dialog.innerHTML = `<div class="resources-dialog-heading"><p class="eyebrow">MATÉRIEL & DOTATIONS</p>${button('close', 'Fermer')}</div><h2 id="resources-dialog-title">${safe(title)}</h2><p class="resources-dialog-note">Démonstration locale · aucune valeur officielle.</p>${form ? '<form id="resources-form">' : ''}${body}${form ? `<p class="resources-inline-error" role="alert" data-res-error hidden></p><div class="resources-form-actions">${button('discard', 'Abandonner la saisie')}<button class="btn" type="submit">Enregistrer</button></div></form>` : ''}`;
    root.document.body.append(dialog); context = { owner: actor().id, ...ctx }; dialog.showModal(); baseline = JSON.stringify(fields()); dialog.addEventListener('cancel', event => { event.preventDefault(); close(); }); return true;
  }
  function openForm(mode, id = '', overrideVersion) {
    const user = actor(), record = id ? model.get(user, id) : null;
    if (!model.canAccess(user) || id && !record) return tell('Cette fiche n’est plus accessible.');
    if (mode === 'asset' && (!model.canManage(user) || record?.status === 'reforme') || mode === 'move' && (!model.canManage(user) || record?.status === 'reforme') || mode === 'verify' && user.role === 'agent' || mode === 'incident' && (user.role !== 'agent' || record?.status === 'reforme')) return tell('Votre rôle ne permet pas cette opération.');
    let body = '', title = '';
    if (mode === 'asset') {
      const value = record || { inventory: '', label: '', category: 'Informatique', serial: '', condition: 'bon', location: '', assigneeCode: '', acquisitionDate: '' };
      title = record ? 'Corriger la fiche du bien' : 'Inscrire un bien';
      body = `<div class="resources-form-grid">${textField('inventory', 'Numéro d’inventaire unique', value.inventory, 60, true)}${selectField('category', 'Catégorie', value.category, CATEGORIES.map(item => [item, item]))}</div>${textField('label', 'Désignation', value.label, 160, true)}<div class="resources-form-grid">${textField('serial', 'N° de série · facultatif', value.serial, 120)}${selectField('condition', 'État matériel', value.condition, Object.entries(CONDITIONS))}</div>${textField('location', 'Lieu physique', value.location, 180, true)}${record ? `<p class="resources-readonly">Détenteur : <b>${safe(value.assigneeName || 'Réserve')}</b><br>Un changement de détenteur se consigne dans « Mouvement ».</p>` : selectField('assigneeCode', 'Détenteur · le service sera déduit du personnel', value.assigneeCode, assigneeOptions())}${textField('acquisitionDate', 'Date d’acquisition · facultatif, AAAA-MM-JJ', value.acquisitionDate, 10)}<label>Motif ${record ? 'de correction' : 'd’entrée'}<textarea name="reason" rows="3" maxlength="1200"${record ? ' required' : ''}></textarea></label>`;
    } else if (mode === 'move') {
      title = 'Consigner un mouvement';
      const allowed = record.status === 'disponible' ? ['dotation', 'pret', 'maintenance', 'reforme'] : record.status === 'maintenance' ? ['remise_service', 'reforme'] : ['retour', 'transfert', 'maintenance', 'reforme'];
      body = `<p class="resources-readonly">${safe(record.inventory)} · ${safe(record.label)} ${badge(record)}</p>${selectField('action', 'Mouvement', allowed[0], allowed.map(action => [action, ACTIONS[action]]))}<div data-res-target>${selectField('assigneeCode', 'Nouveau détenteur · dotation, prêt ou transfert', '', assigneeOptions())}</div>${textField('location', 'Lieu après le mouvement', record.location, 180, true)}<label>Motif du mouvement<textarea name="reason" rows="4" maxlength="1200" required></textarea></label><p class="resources-dialog-note">La réforme conserve la fiche et son journal ; elle bloque les mouvements ultérieurs.</p>`;
    } else {
      title = mode === 'verify' ? 'Vérifier physiquement le bien' : 'Signaler un incident';
      body = `<p class="resources-readonly">${safe(record.inventory)} · ${safe(record.label)}<br>${safe(record.location)} · ${safe(record.assigneeName || 'Réserve')}</p>${mode === 'verify' ? selectField('result', 'Constat sur place', 'present', [['present', 'Bien présent'], ['absent', 'Bien absent'], ['ecart', 'Écart à examiner']]) : '<p class="resources-dialog-note">Le signalement informe les responsables et conserve votre dotation actuelle.</p>'}<label>${mode === 'verify' ? 'Précisions du constat' : 'Description de l’incident'}<textarea name="reason" rows="5" maxlength="1200" required></textarea></label>`;
    }
    const opened = showDialog(title, body, { mode, id, recordVersion: overrideVersion ?? record?.revision ?? null }, true); if (opened) movementTarget(); return opened;
  }
  function movementTarget() { const form = $('#resources-form'), host = $('[data-res-target]'); if (form && host) { const needed = ['dotation', 'pret', 'transfert'].includes(form.elements.namedItem('action')?.value); host.hidden = !needed; const field = form.elements.namedItem('assigneeCode'); if (field) field.required = needed; } }
  function openDetail(id) {
    const user = actor(), record = model.get(user, id); if (!record) return tell('Cette fiche n’est plus accessible.');
    const verification = record.log.findLast(entry => entry.action === 'verification');
    const actions = `${model.canManage(user) && record.status !== 'reforme' ? button('edit', 'Corriger', id) + button('move', 'Mouvement', id, true) : ''}${user.role !== 'agent' ? button('verify', 'Vérifier sur place', id) : record.status !== 'reforme' ? button('incident', 'Signaler un incident', id, true) : ''}${button('print', 'Fiche de remise', id)}`;
    showDialog(record.label, `<div class="resources-detail-top"><b>${safe(record.inventory)}</b>${badge(record)}</div><dl class="resources-detail"><div><dt>Catégorie / état</dt><dd>${safe(record.category)} · ${safe(CONDITIONS[record.condition])}</dd></div><div><dt>N° de série</dt><dd>${safe(record.serial || 'Non renseigné')}</dd></div><div><dt>Détenteur</dt><dd>${safe(record.assigneeName || 'Réserve · sans détenteur')}${record.assigneeCode ? ` · code ${safe(record.assigneeCode)} · ${safe(record.assigneeMat)}` : ''}</dd></div><div><dt>Service actuel du détenteur</dt><dd>${branch(record)}<br>${safe(record.division)}</dd></div><div><dt>Lieu</dt><dd>${safe(record.location)}</dd></div><div><dt>Acquisition</dt><dd>${safe(record.acquisitionDate || 'Date non renseignée')}</dd></div><div><dt>Dernier constat</dt><dd>${verification ? safe({ present: 'Présent', absent: 'Absent', ecart: 'Écart constaté' }[verification.result]) + ' · ' + safe(dateLabel(verification.at)) : 'À réaliser'}</dd></div></dl><div class="resources-actions">${actions}</div><h3 class="resources-journal-title">Journal conservé · ${record.log.length} événement(s)</h3><ol class="resources-journal">${[...record.log].reverse().map(entry => `<li><div><strong>${safe(ACTIONS[entry.action])}</strong><time>${safe(dateLabel(entry.at))}</time></div><p>${safe(entry.note)}</p><small>${safe(entry.actor)}${entry.before.assigneeCode !== entry.after.assigneeCode ? ` · ${safe(entry.before.assigneeName || 'Réserve')} → ${safe(entry.after.assigneeName || 'Réserve')}` : ''}${entry.result ? ` · ${safe({ present: 'Présent', absent: 'Absent', ecart: 'Écart constaté' }[entry.result])}` : ''}</small></li>`).join('')}</ol>`, { mode: 'view', id, recordVersion: record.revision });
  }
  function printRecord(id) {
    const record = model.get(actor(), id); if (!record) return tell('Cette fiche n’est plus accessible.');
    showDialog('Fiche de remise · aperçu', `<div class="resources-print-sheet"><p>DÉMONSTRATION · MODÈLE SANS VALEUR OFFICIELLE</p><h3>Fiche de remise de matériel</h3><dl class="resources-detail"><div><dt>Inventaire</dt><dd>${safe(record.inventory)}</dd></div><div><dt>Bien / N° de série</dt><dd>${safe(record.label)} · ${safe(record.serial || 'Non renseigné')}</dd></div><div><dt>État / statut</dt><dd>${safe(CONDITIONS[record.condition])} · ${safe(STATUS[record.status])}</dd></div><div><dt>Détenteur</dt><dd>${safe(record.assigneeName || 'Sans détenteur')} · ${safe(record.assigneeMat)}</dd></div><div><dt>Service / lieu</dt><dd>${safe(record.bureau)} · ${safe(record.division)}<br>${safe(record.location)}</dd></div><div><dt>Fiche éditée</dt><dd>${safe(dateLabel(Date.now()))}</dd></div></dl><p>Ce modèle restitue la situation locale du registre. Il ne constitue ni une décharge signée, ni un acte administratif, ni une preuve de propriété.</p><p>Observations lors de la remise : ___________________________________</p><p>Remettant : __________________ Détenteur : __________________</p><p>Espaces manuscrits de démonstration · Aucune signature institutionnelle.</p></div><div class="resources-actions resources-print-actions">${button('print-now', 'Imprimer ce modèle', '', true)}</div>`, { mode: 'view', id, recordVersion: record.revision });
  }
  function download(name, content, type) { const url = URL.createObjectURL(new Blob([content], { type })), anchor = root.document.createElement('a'); anchor.href = url; anchor.download = name; anchor.click(); root.setTimeout(() => URL.revokeObjectURL(url), 1000); }
  function mount() { if (!model.canAccess(actor())) { close(true); return; } updateResults(); }
  root.document.addEventListener('click', event => {
    const target = event.target.closest?.('[data-res-action]'); if (!target) return;
    const action = target.dataset.resAction, id = target.dataset.resId || '';
    if (['close', 'discard'].includes(action)) { close(action === 'discard'); return; }
    if (!model.canAccess(actor())) return;
    if (action === 'new') openForm('asset');
    else if (action === 'view') openDetail(id);
    else if (action === 'edit') openForm('asset', id);
    else if (['move', 'verify', 'incident'].includes(action)) openForm(action, id);
    else if (action === 'print') printRecord(id);
    else if (action === 'print-now') { const dialog = $('#resources-dialog'),sheet=dialog?.querySelector('.resources-print-sheet'); if (!sheet) return; if(root.SigaPrint){const popup=root.SigaPrint.open({title:'Fiche de remise de matériel',sealType:'handover',kicker:'Patrimoine et dotations',body:'<section class="resources-print-sheet">'+sheet.innerHTML+'</section>',extraCSS:'.resources-detail{margin:7mm 0}.resources-detail>div{display:grid;grid-template-columns:45mm 1fr;border-bottom:.5pt solid #c5ced8;padding:3mm 0;break-inside:avoid}.resources-detail dt{font-weight:700;color:#4c5d70}.resources-detail dd{margin:0}.resources-print-sheet h3{display:none}'});if(!popup)tell('Autorisez la fenêtre d’impression dans le navigateur.',{kind:'error'});return;} root.document.body.classList.add('resources-printing'); try { root.print(); } finally { root.document.body.classList.remove('resources-printing'); } }
    else if (action === 'previous' || action === 'next') { filters.page += action === 'next' ? 1 : -1; updateResults(); }
    else if (action === 'json' || action === 'csv') { const result = action === 'json' ? model.exportJSON(actor()) : model.exportCSV(actor()); if (!result.ok) return tell(result.error); download(`siga-materiel-${actor().id}.${action}`, action === 'json' ? JSON.stringify(result.value, null, 2) : result.value, action === 'json' ? 'application/json' : 'text/csv;charset=utf-8'); tell('Export de votre périmètre préparé.', { kind: 'success' }); }
  });
  root.document.addEventListener('input', event => { if (event.target.dataset?.resFilter === 'query') { filters.query = event.target.value; filters.page = 1; updateResults(); } if (event.target.closest?.('#resources-form')) event.target.removeAttribute('aria-invalid'); });
  root.document.addEventListener('change', event => { const name = event.target.dataset?.resFilter; if (['status', 'assignee', 'bureau'].includes(name)) { filters[name] = event.target.value; filters.page = 1; updateResults(); } if (event.target.name === 'action' && event.target.closest?.('#resources-form')) movementTarget(); });
  root.document.addEventListener('submit', event => {
    if (event.target.id !== 'resources-form') return; event.preventDefault();
    if (!context || context.owner !== actor()?.id) return;
    const input = fields(), { mode, id, recordVersion } = context;
    const result = mode === 'asset' ? id ? model.edit(actor(), id, input, recordVersion) : model.create(actor(), input) : model[mode](actor(), id, input, recordVersion);
    if (!result.ok) { const error = $('[data-res-error]'); if (error) { error.textContent = result.error; error.hidden = false; } const field = event.target.elements.namedItem(result.key); field?.setAttribute('aria-invalid', 'true'); tell(result.error, { kind: 'error', returnFocus: field || event.target }); return; }
    close(true); refresh(); tell('Le registre matériel a été enregistré.', { kind: 'success' });
  });
  root.addEventListener('storage', event => { if (event.key !== KEY) return; model.reload(); if ($('#resources-dialog')?.open) tell('Le registre a changé dans un autre onglet. Votre saisie reste ouverte et ne sera pas écrasée.', { kind: 'warning', quiet: true }); else refresh(); });
  const RECOVERY_FIELDS = { asset: { inventory: 300, label: 600, category: 120, serial: 500, condition: 120, location: 700, assigneeCode: 100, acquisitionDate: 100, reason: 5000 }, move: { action: 100, assigneeCode: 100, location: 700, reason: 5000 }, verify: { result: 100, reason: 5000 }, incident: { reason: 5000 } };
  function captureDraft() {
    const user = actor(), dialog = $('#resources-dialog');
    if (!user || !dialog?.open || !context || context.owner !== user.id || !Object.hasOwn(RECOVERY_FIELDS, context.mode)) return null;
    const active = root.document.activeElement;
    const focus = active && dialog.contains(active) && Object.hasOwn(RECOVERY_FIELDS[context.mode], active.name) ? { name: active.name, start: active.selectionStart, end: active.selectionEnd } : null;
    return { version: 1, userId: user.id, context: clone(context), fields: fields(), baseline, filters: clone(filters), focus, scrollTop: dialog.scrollTop || 0 };
  }
  function restoreDraft(snapshot) {
    const user = actor(), invalid = message => ({ ok: false, message });
    if (!model.canAccess(user) || !snapshot || snapshot.version !== 1 || snapshot.userId !== user.id || snapshot.context?.owner !== user.id || !Object.hasOwn(RECOVERY_FIELDS, snapshot.context?.mode || '')) return invalid('Le brouillon matériel n’appartient pas au compte actif.');
    const { mode, id, recordVersion } = snapshot.context;
    if (typeof id !== 'string' || id && !validId(id) || id && !Number.isSafeInteger(recordVersion) || !id && (mode !== 'asset' || recordVersion !== null) || !snapshot.fields || typeof snapshot.fields !== 'object' || Array.isArray(snapshot.fields) || typeof snapshot.baseline !== 'string' || snapshot.baseline.length > 20000) return invalid('La structure du brouillon matériel est invalide.');
    const limits = RECOVERY_FIELDS[mode];
    for (const [name, value] of Object.entries(snapshot.fields)) if (!Object.hasOwn(limits, name) || typeof value !== 'string' || value.length > limits[name]) return invalid('Un champ du brouillon matériel dépasse ses limites.');
    const record = id ? model.get(user, id) : null;
    if (id && (!record || record.revision !== recordVersion)) return invalid('Cette fiche matériel a changé. Le brouillon reste sauvegardé pour export.');
    if (['asset', 'move'].includes(mode) && !model.canManage(user) || mode === 'verify' && user.role === 'agent' || mode === 'incident' && user.role !== 'agent' || record?.status === 'reforme' && mode !== 'verify') return invalid('Votre rôle ne permet plus de rouvrir ce brouillon matériel.');
    if ($('#resources-dialog')?.open && context?.owner === user.id && context?.mode === mode && context?.id === id && JSON.stringify(fields()) === JSON.stringify(snapshot.fields)) return { ok: true };
    if (hasUnsaved()) return invalid('Une autre saisie du matériel est ouverte et reste conservée.');
    const savedFilters = snapshot.filters;
    if (savedFilters && typeof savedFilters === 'object') { for (const name of ['query', 'status', 'assignee', 'bureau']) if (typeof savedFilters[name] === 'string' && savedFilters[name].length <= 500) filters[name] = savedFilters[name]; if (Number.isInteger(savedFilters.page) && savedFilters.page > 0 && savedFilters.page <= 10000) filters.page = savedFilters.page; }
    close(true); openForm(mode, id, recordVersion);
    const dialog = $('#resources-dialog'), form = $('#resources-form'); if (!dialog?.open || !form) return invalid('Le formulaire matériel n’a pas pu être rouvert.');
    for (const [name, value] of Object.entries(snapshot.fields)) {
      const field = form.elements.namedItem(name); if (!field) return invalid('La structure du formulaire a changé. Le brouillon reste sauvegardé.');
      if (field.tagName === 'SELECT' && ![...field.options].some(option => option.value === value)) { const option = root.document.createElement('option'); option.value = value; option.textContent = value ? value + ' · saisie à revoir' : 'Saisie vide à revoir'; field.append(option); }
      field.value = value; if (field.value !== value) return invalid('Un champ brut ne peut pas être restitué. Le brouillon reste sauvegardé.');
    }
    baseline = snapshot.baseline; movementTarget(); dialog.scrollTop = Number.isFinite(snapshot.scrollTop) ? Math.max(0, snapshot.scrollTop) : 0;
    const focus = snapshot.focus;
    if (focus && Object.hasOwn(limits, focus.name)) { const field = form.elements.namedItem(focus.name); field?.focus({ preventScroll: true }); try { if (Number.isInteger(focus.start) && Number.isInteger(focus.end)) field?.setSelectionRange(focus.start, focus.end); } catch (_) {} }
    return { ok: true };
  }
  function getWorkItems() {
    const user = actor();
    if (!user || user.active === false || typeof sigaActiveSession === 'function' && !sigaActiveSession()) return [];
    return model.list(user).filter(record => record.status !== 'reforme').flatMap(record => {
      const incident = record.log.findLastIndex(entry => entry.action === 'incident') > record.log.findLastIndex(entry => entry.action === 'verification');
      if (!incident && record.status !== 'maintenance') return [];
      return [{ id: record.id, title: record.inventory + ' · ' + record.label, reference: record.inventory, due: '', status: incident ? 'Incident à vérifier' + (record.status === 'maintenance' ? ' · En maintenance' : '') : STATUS[record.status], priority: incident ? 'high' : 'normal', done: false, followUp: incident }];
    });
  }
  root.SigaResources = Object.freeze({ render: renderResources, mount, afterRender: mount, hasUnsaved, close, captureDraft, restoreDraft, getWorkItems, getSummary: () => model.getSummary(actor()) });
})(typeof window === 'object' ? window : globalThis);
