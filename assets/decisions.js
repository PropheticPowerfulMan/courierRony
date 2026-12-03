/* Décisions et instructions : registre local de démonstration, indépendant des finances. */
(function (root) {
  'use strict';
  const KEY = 'siga_decisions_v1';
  const STATUS = Object.freeze({ a_engager: 'À engager', en_cours: 'En cours', a_verifier: 'À vérifier', cloturee: 'Clôturée', annulee: 'Annulée' });
  const PRIORITY = Object.freeze({ low: 'Basse', normal: 'Normale', high: 'Haute', urgent: 'Urgente' });
  const ACTIONS = ['create', 'edit', 'progress', 'verify', 'close', 'cancel', 'return'];
  const LIMITS = { title: 180, instruction: 3000, source: 200, issued: 10, due: 10, priority: 12, responsibleCode: 64, letterId: 80, note: 2000, proof: 500, status: 20, progress: 3 };
  const copy = value => JSON.parse(JSON.stringify(value));
  const clean = value => String(value ?? '').trim();
  const matKey = value => clean(value).replace(/\s+/g, '').toLowerCase();
  const orgKey = value => clean(value).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/^bureau\s+/, '').replace(/[^a-z0-9]/g, '');
  const ident = value => typeof value === 'string' && /^[a-z0-9_-]{1,80}$/i.test(value) && !['__proto__', 'constructor', 'prototype'].includes(value);
  const validDate = value => typeof value === 'string' && /^(19|20|21)\d{2}-\d{2}-\d{2}$/.test(value) && Number.isFinite(Date.parse(value + 'T12:00:00Z')) && new Date(value + 'T12:00:00Z').toISOString().slice(0, 10) === value;
  const stamp = value => Number.isSafeInteger(value) && value >= 0;
  const bounded = (value, min, max) => typeof value === 'string' && value.length >= min && value.length <= max && value.trim() === value;
  const terminal = record => ['cloturee', 'annulee'].includes(record.status);
  function normalize(value) {
    if (!value || value.version !== 1 || !stamp(value.revision) || !Array.isArray(value.decisions) || value.decisions.length > 2000) return null;
    const result = { version: 1, revision: value.revision, decisions: [] }, ids = new Set();
    for (const r of value.decisions) {
      if (!r || !ident(r.id) || ids.has(r.id) || !bounded(r.ref, 1, 100) || !bounded(r.title, 1, LIMITS.title) || !bounded(r.instruction, 1, LIMITS.instruction) || !bounded(r.source, 1, LIMITS.source) || !validDate(r.issued) || !validDate(r.due) || r.due < r.issued || !Object.hasOwn(PRIORITY, r.priority) || !Object.hasOwn(STATUS, r.status) || !Number.isInteger(r.progress) || r.progress < 0 || r.progress > 100 || !bounded(r.proof, 0, LIMITS.proof) || !bounded(r.letterId, 0, 80) || !stamp(r.createdAt) || !stamp(r.updatedAt) || r.updatedAt < r.createdAt || !Number.isSafeInteger(r.revision) || r.revision < 1 || typeof r.demo !== 'boolean') return null;
      const p = r.responsible;
      if (!p || !ident(p.code) || !bounded(p.mat, 1, 80) || !matKey(p.mat) || !bounded(p.name, 1, 180) || !bounded(p.bureau, 0, 250) || !bounded(p.division, 0, 250) || !(p.bureau || p.division)) return null;
      if ((r.status === 'a_verifier' || terminal(r)) && !r.proof || ['a_verifier', 'cloturee'].includes(r.status) && r.progress !== 100) return null;
      if (!Array.isArray(r.log) || !r.log.length || r.log.length > 500 || r.revision !== r.log.length) return null;
      let lastAt = r.createdAt;
      const log = [];
      for (let i = 0; i < r.log.length; i++) {
        const e = r.log[i];
        if (!e || e.seq !== i + 1 || !stamp(e.at) || e.at < lastAt || !ident(e.byId) || !bounded(e.by, 1, 180) || !ACTIONS.includes(e.action) || !bounded(e.note, 0, LIMITS.note) || !bounded(e.proof, 0, LIMITS.proof) || !Object.hasOwn(STATUS, e.status) || !Number.isInteger(e.progress) || e.progress < 0 || e.progress > 100 || i === 0 && (e.action !== 'create' || e.at !== r.createdAt)) return null;
        log.push({ seq: e.seq, at: e.at, byId: e.byId, by: e.by, action: e.action, note: e.note, proof: e.proof, status: e.status, progress: e.progress }); lastAt = e.at;
      }
      if (lastAt !== r.updatedAt || log.at(-1).status !== r.status || log.at(-1).progress !== r.progress) return null;
      ids.add(r.id);
      result.decisions.push({ id: r.id, ref: r.ref, title: r.title, instruction: r.instruction, source: r.source, issued: r.issued, due: r.due, priority: r.priority, responsible: { code: p.code, mat: p.mat, name: p.name, bureau: p.bureau, division: p.division }, letterId: r.letterId, status: r.status, progress: r.progress, proof: r.proof, demo: r.demo, revision: r.revision, createdAt: r.createdAt, updatedAt: r.updatedAt, log });
    }
    return result;
  }
  function createModel({ storage, getUser = () => null, getStaff = () => [], getLetters = () => [], isActive = () => true, clock = Date.now, seed = false } = {}) {
    let data = { version: 1, revision: 0, decisions: [] }, rawBase = null, issue = '', counter = 0;
    const staff = () => { const people = getStaff(); return Array.isArray(people) ? people : []; };
    const personFor = user => {
      if (!user) return null;
      const code = clean(user.staffCode || user.prof?.code), mat = matKey(user.prof?.mat || user.mat);
      return staff().find(p => (!code || String(p.code) === code) && mat && matKey(p.mat) === mat) || null;
    };
    const actor = () => { const u = getUser(); return u && ident(u.id) && ['agent', 'hier', 'sec', 'dir'].includes(u.role) && u.active !== false && personFor(u)?.active !== false && isActive(u) ? u : null; };
    const global = u => Boolean(u && ['sec', 'dir'].includes(u.role));
    const scope = (u, r) => {
      if (!u || !r) return false;
      if (global(u)) return true;
      const own = personFor(u), p = r.responsible;
      if (u.role === 'agent') return Boolean(own && String(own.code) === p.code && matKey(own.mat) === matKey(p.mat));
      const division = clean(u.prof?.division || own?.division), bureau = clean(u.prof?.bureau || own?.bureau);
      const divisionHead = u.me === 'cd' || /chef\s+de\s+division/i.test(u.prof?.fonction || '') || !bureau && Boolean(division);
      return Boolean(division && orgKey(division) === orgKey(p.division) && (divisionHead || bureau && orgKey(bureau) === orgKey(p.bureau)));
    };
    const assigned = (u, r) => { const p = personFor(u); return Boolean(u && p && p.active !== false && String(p.code) === r.responsible.code && matKey(p.mat) === matKey(r.responsible.mat)); };
    function permissions(record) {
      const u = actor(), visible = scope(u, record);
      return { read: visible, create: Boolean(global(u)), edit: Boolean(visible && global(u) && !terminal(record) && record.status !== 'a_verifier'), progress: Boolean(visible && assigned(u, record) && !terminal(record) && record.status !== 'a_verifier'), review: Boolean(visible && ['dir', 'hier'].includes(u?.role) && !terminal(record)), close: Boolean(visible && ['dir', 'hier'].includes(u?.role) && record.status === 'a_verifier'), cancel: Boolean(visible && ['dir', 'hier'].includes(u?.role) && !terminal(record)) };
    }
    function letters() { const rows = getLetters(); return Array.isArray(rows) ? rows.filter(r => r && String(r.id).length <= 80).map(r => ({ id: String(r.id), ref: clean(r.ref || r.v?.ref || 'Courrier n° ' + r.id).slice(0, 180), title: clean(r.title || r.v?.objet || r.tpl || '').slice(0, 180) })) : []; }
    function present(r) { const value = copy(r); if (value.letterId && !letters().some(l => l.id === value.letterId)) value.letterId = ''; return value; }
    function activeChoices() {
      if (!global(actor())) return [];
      return staff().filter(p => p.active !== false && ident(String(p.code)) && clean(p.mat) && clean(p.name) && (clean(p.bureau) || clean(p.division))).map(p => ({ code: String(p.code), mat: clean(p.mat), name: clean(p.name), bureau: clean(p.bureau), division: clean(p.division) })).sort((a, b) => a.name.localeCompare(b.name, 'fr'));
    }
    function reload() {
      try {
        const raw = storage?.getItem(KEY);
        if (raw !== null && typeof raw !== 'string') throw Error();
        const next = raw === null ? { version: 1, revision: 0, decisions: [] } : normalize(JSON.parse(raw));
        if (!next) throw Error();
        data = next; rawBase = raw; issue = ''; return true;
      } catch (_) { issue = 'Le registre des décisions ne peut pas être relu. Les données existantes sont conservées et toute écriture est bloquée.'; return false; }
    }
    function audit(r, u, action, note = '', proof = '') {
      if (r.log.length >= 500) throw Error('Le journal atteint sa limite de 500 opérations. Cette fiche est conservée.');
      const at = Math.max(r.updatedAt || 0, Number(clock()));
      if (!r.log.length) r.createdAt = at;
      r.updatedAt = at; r.revision++;
      r.log.push({ seq: r.revision, at, byId: u.id, by: clean(u.name || u.id).slice(0, 180), action, note, proof, status: r.status, progress: r.progress });
    }
    function transact(operation) {
      if (!actor()) return { ok: false, error: 'Aucun profil actif ne peut effectuer cette opération.' };
      if (issue) return { ok: false, error: issue };
      try {
        if (!storage?.setItem || storage.getItem(KEY) !== rawBase) throw Error('Le registre a changé dans un autre onglet. Votre saisie est conservée. Rechargez le registre avant de réessayer.');
        const next = copy(data), value = operation(next, actor()); next.revision++;
        const checked = normalize(next);
        if (!checked) throw Error('Les données de cette décision ne sont pas cohérentes.');
        const raw = JSON.stringify(checked);
        if (raw.length > 5_000_000) throw Error('Le registre dépasse sa capacité locale. Exportez les données avant de poursuivre.');
        if (storage.getItem(KEY) !== rawBase) throw Error('Le registre a changé dans un autre onglet. Aucune donnée n’a été écrasée.');
        try { storage.setItem(KEY, raw); } catch (_) { throw Error('Enregistrement impossible dans ce navigateur. Votre saisie et les données précédentes sont conservées.'); }
        data = checked; rawBase = raw; return { ok: true, value: present(value) };
      } catch (error) { return { ok: false, error: error.message || 'Enregistrement impossible.' }; }
    }
    function valueOf(input, key, min = 0) {
      if (typeof input?.[key] !== 'string') throw Error('Vérifiez le champ « ' + key + ' ».');
      const text = clean(input[key]); if (text.length < min || text.length > LIMITS[key]) throw Error('Vérifiez la longueur du champ « ' + key + ' ».'); return text;
    }
    function find(next, id, revision) {
      const r = next.decisions.find(item => item.id === id);
      if (!r || !scope(actor(), r)) throw Error('Cette décision n’est pas accessible à votre compte.');
      if (revision !== r.revision) throw Error('Cette décision a changé. Fermez puis rouvrez la fiche ; votre saisie est conservée.');
      return r;
    }
    function save(input, id = '', revision = null) {
      return transact((next, u) => {
        if (!global(u)) throw Error('La création et la modification sont réservées au secrétariat et à la direction.');
        const existing = id ? find(next, id, revision) : null;
        if (existing && !permissions(existing).edit) throw Error('Une décision à vérifier ou terminée ne peut plus être modifiée.');
        if (!existing && next.decisions.length >= 2000) throw Error('Le registre atteint sa limite de 2 000 décisions.');
        const title = valueOf(input, 'title', 1), instruction = valueOf(input, 'instruction', 1), source = valueOf(input, 'source', 1), issued = valueOf(input, 'issued', 1), due = valueOf(input, 'due', 1), priority = valueOf(input, 'priority', 1), responsibleCode = valueOf(input, 'responsibleCode', 1), letterId = valueOf(input, 'letterId');
        if (!validDate(issued) || !validDate(due) || due < issued) throw Error('Indiquez des dates valides ; l’échéance doit suivre la date de décision.');
        if (!Object.hasOwn(PRIORITY, priority)) throw Error('Choisissez une priorité valide.');
        const responsible = activeChoices().find(p => p.code === responsibleCode);
        if (!responsible) throw Error('Choisissez un responsable actif dans le répertoire du personnel.');
        if (letterId && !letters().some(l => l.id === letterId)) throw Error('Ce courrier ne figure pas dans votre périmètre autorisé.');
        const at = Number(clock());
        let recordId; do { recordId = 'd-' + at.toString(36) + '-' + (++counter).toString(36); } while (next.decisions.some(r => r.id === recordId));
        const r = existing || { id: recordId, ref: 'DEC/' + issued.slice(0, 4) + '/' + recordId.slice(2).toUpperCase(), status: 'a_engager', progress: 0, proof: '', demo: false, revision: 0, createdAt: at, updatedAt: at, log: [] };
        const reassigned = existing && (existing.responsible.code !== responsible.code || matKey(existing.responsible.mat) !== matKey(responsible.mat));
        Object.assign(r, { title, instruction, source, issued, due, priority, responsible, letterId });
        if (reassigned) { r.status = 'a_engager'; r.progress = 0; r.proof = ''; }
        audit(r, u, existing ? 'edit' : 'create', reassigned ? 'Responsable modifié ; suivi de réalisation réinitialisé, historique conservé.' : '');
        if (!existing) next.decisions.unshift(r);
        return r;
      });
    }
    function progress(id, input, revision) {
      return transact((next, u) => {
        const r = find(next, id, revision);
        if (!permissions(r).progress) throw Error('Seul le responsable actif peut renseigner la progression de cette décision.');
        const note = valueOf(input, 'note', 1), proof = valueOf(input, 'proof'), status = valueOf(input, 'status', 1), rawProgress = valueOf(input, 'progress', 1), amount = Number(rawProgress);
        if (!/^\d{1,3}$/.test(rawProgress) || amount > 100 || !['en_cours', 'a_verifier'].includes(status)) throw Error('Indiquez une progression entre 0 et 100 et un état de suivi valide.');
        if (status === 'a_verifier' && (amount !== 100 || !(proof || r.proof))) throw Error('La vérification demande une progression de 100 % et une référence de preuve documentaire.');
        r.progress = amount; r.status = status; if (proof) r.proof = proof;
        audit(r, u, status === 'a_verifier' ? 'verify' : 'progress', note, proof); return r;
      });
    }
    function transition(id, action, input, revision) {
      return transact((next, u) => {
        const r = find(next, id, revision), p = permissions(r);
        if (!['close', 'cancel', 'return'].includes(action) || !p.review || action === 'close' && !p.close || action === 'return' && r.status !== 'a_verifier') throw Error('Cette vérification est réservée à la direction ou au supérieur hiérarchique de ce périmètre.');
        const note = valueOf(input, 'note', 1), proof = valueOf(input, 'proof');
        if (action !== 'return' && !(proof || r.proof)) throw Error('Ajoutez une référence documentaire avant de clôturer ou annuler.');
        r.status = action === 'close' ? 'cloturee' : action === 'cancel' ? 'annulee' : 'en_cours';
        if (proof) r.proof = proof;
        audit(r, u, action, note, proof); return r;
      });
    }
    function list(filters = {}) {
      const u = actor(); if (!u) return [];
      const query = clean(filters.search).toLocaleLowerCase('fr'), date = new Date(Number(clock())).toISOString().slice(0, 10);
      return data.decisions.filter(r => scope(u, r) && (!filters.status || r.status === filters.status) && (!filters.responsible || r.responsible.code === filters.responsible) && (!filters.overdue || !terminal(r) && r.due < date) && (!query || [r.ref, r.title, r.instruction, r.source, r.responsible.name, r.responsible.bureau, r.responsible.division].join(' ').toLocaleLowerCase('fr').includes(query))).sort((a, b) => Number(terminal(a)) - Number(terminal(b)) || a.due.localeCompare(b.due) || b.updatedAt - a.updatedAt).map(present);
    }
    function getSummary() {
      const records = list(), today = new Date(Number(clock())).toISOString().slice(0, 10);
      return { total: records.length, open: records.filter(r => !terminal(r)).length, overdue: records.filter(r => !terminal(r) && r.due < today).length, toVerify: records.filter(r => r.status === 'a_verifier').length, closed: records.filter(r => r.status === 'cloturee').length };
    }
    function exportJSON(filters) { return JSON.stringify({ application: 'SIGA · Décisions et instructions', demonstration: true, exportedAt: new Date(Number(clock())).toISOString(), scope: 'Périmètre autorisé du compte actif et filtres sélectionnés', version: 1, decisions: list(filters) }, null, 2); }
    function exportCSV(filters) {
      const cell = value => { let s = String(value ?? ''); if (/^[\s\u0000-\u001f]*[=+@-]/.test(s)) s = "'" + s; return '"' + s.replace(/"/g, '""') + '"'; };
      const rows = [['Référence', 'Objet', 'Instruction', 'Émetteur / source', 'Date', 'Échéance', 'Priorité', 'Responsable', 'Code', 'Matricule', 'Bureau', 'Division', 'État', 'Progression (%)', 'Preuve documentaire', 'Courrier autorisé', 'Exemple fictif'], ...list(filters).map(r => [r.ref, r.title, r.instruction, r.source, r.issued, r.due, PRIORITY[r.priority], r.responsible.name, r.responsible.code, r.responsible.mat, r.responsible.bureau, r.responsible.division, STATUS[r.status], r.progress, r.proof, r.letterId, r.demo ? 'Oui' : 'Non'])];
      return '\uFEFF' + rows.map(row => row.map(cell).join(';')).join('\r\n');
    }
    reload();
    if (!issue && rawBase === null && seed && staff().length) {
      const preferred = Array.isArray(seed) ? seed.map(code => staff().find(p => String(p.code) === String(code))).filter(Boolean) : [];
      const people = [...preferred, ...staff()].filter((p, i, arr) => p.active !== false && ident(String(p.code)) && clean(p.mat) && clean(p.name) && (clean(p.bureau) || clean(p.division)) && arr.findIndex(x => x.code === p.code) === i).slice(0, 3);
      const at = Number(clock()), day = offset => { const d = new Date(at); d.setUTCDate(d.getUTCDate() + offset); return d.toISOString().slice(0, 10); };
      const titles = ['Préparer la synthèse des dossiers du bureau', 'Actualiser les références documentaires', 'Vérifier les actions du point de service'];
      people.forEach((p, i) => {
        const r = { id: 'demo-decision-' + (i + 1), ref: 'DÉMO/DEC/' + String(i + 1).padStart(3, '0'), title: titles[i], instruction: 'Exemple fictif : préparer une synthèse de démonstration et consigner sa référence dans le suivi.', source: 'Point de service fictif · démonstration', issued: day(-8), due: day(i === 0 ? -2 : i === 1 ? 3 : 7), priority: i === 0 ? 'high' : 'normal', responsible: { code: String(p.code), mat: clean(p.mat), name: clean(p.name), bureau: clean(p.bureau), division: clean(p.division) }, letterId: '', status: i === 1 ? 'en_cours' : 'a_engager', progress: i === 1 ? 40 : 0, proof: '', demo: true, revision: 1, createdAt: at, updatedAt: at, log: [] };
        r.log.push({ seq: 1, at, byId: 'demonstration', by: 'Démonstration SIGA', action: 'create', note: 'Exemple fictif sans instruction administrative réelle.', proof: '', status: r.status, progress: r.progress }); data.decisions.push(r);
      });
      const checked = normalize(data);
      if (checked) {
        const raw = JSON.stringify(checked);
        try { if (storage.getItem(KEY) !== null) throw Error(); storage.setItem(KEY, raw); rawBase = raw; data = checked; }
        catch (_) { issue = 'Les exemples sont consultables ; le registre local n’a pas pu être initialisé. Rechargez avant toute modification.'; }
      } else { data = { version: 1, revision: 0, decisions: [] }; issue = 'Les exemples n’ont pas pu être préparés.'; }
    }
    return Object.freeze({ list, get: id => { const r = data.decisions.find(x => x.id === id); return r && scope(actor(), r) ? present(r) : null; }, permissions: id => permissions(typeof id === 'string' ? data.decisions.find(r => r.id === id) : id), canCreate: () => Boolean(global(actor())), staffChoices: activeChoices, letterChoices: () => actor() ? letters() : [], save, progress, transition, getSummary, exportJSON, exportCSV, reload, getError: () => issue });
  }
  const domain = { KEY, STATUS, PRIORITY, normalize, createModel, validDate };
  if (typeof module === 'object' && module.exports) module.exports = domain;
  if (!root.document) return;
  let storage; try { storage = root.localStorage; } catch (_) {}
  const currentUser = () => typeof U !== 'undefined' ? U : null;
  const currentStaff = () => typeof DB !== 'undefined' && Array.isArray(DB.staffDirectory) ? DB.staffDirectory : [];
  const model = createModel({ storage, getUser: currentUser, getStaff: currentStaff, getLetters: () => typeof vis === 'function' ? vis() : [], isActive: user => typeof sigaIsActiveUser !== 'function' || sigaIsActiveUser(user), seed: (typeof USERS !== 'undefined' ? USERS : []).filter(u => u.role === 'agent').map(u => currentStaff().find(p => matKey(p.mat) === matKey(u.prof?.mat))?.code).filter(Boolean) });
  const state = { actor: '', search: '', status: '', responsible: '', overdue: false, view: 'table', page: 0 };
  let editing = null, baseline = '', returnFocus = null;
  const doc = root.document, $d = selector => doc.querySelector(selector);
  const safe = value => String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const tell = (message, options = {}) => { if (typeof toast === 'function') toast(message, options); };
  const dateLabel = value => validDate(value) ? new Date(value + 'T12:00:00').toLocaleDateString('fr-FR') : '—';
  const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
  const selected = (a, b) => a === b ? ' selected' : '';
  const statusTone = status => ({ a_engager: 'blue', en_cours: 'warning', a_verifier: 'blue', cloturee: 'success', annulee: 'muted' }[status]);
  const badge = (label, tone = 'blue') => `<span class="decisions-badge" data-tone="${tone}">${safe(label)}</span>`;
  const branchBadge = r => root.SigaBranches?.badge ? root.SigaBranches.badge({ bureau: r.responsible.bureau, division: r.responsible.division }, { compact: true }) : `<span class="decisions-branch">${safe(r.responsible.bureau || r.responsible.division)}</span>`;
  function permitted() { const u = currentUser(); return u && u.active !== false && (typeof sigaIsActiveUser !== 'function' || sigaIsActiveUser(u)); }
  function resetActor() { const id = currentUser()?.id || ''; if (state.actor !== id) { Object.assign(state, { actor: id, search: '', status: '', responsible: '', overdue: false, page: 0 }); close(true); } }
  function renderPage() {
    resetActor();
    if (!permitted()) return '<section id="decisions-root" class="decisions-page"><h2>Décisions et instructions</h2><p>Un profil actif est nécessaire pour ouvrir ce registre.</p></section>';
    const summary = model.getSummary(), people = [...new Map(model.list().map(r => [r.responsible.code, r.responsible])).values()].sort((a, b) => a.name.localeCompare(b.name, 'fr'));
    return `<section id="decisions-root" class="decisions-page"><header class="decisions-heading"><div><p class="eyebrow">PILOTAGE ADMINISTRATIF</p><h2 tabindex="-1">Décisions et instructions</h2><p>Reliez chaque instruction à un responsable, une échéance et une preuve de réalisation.</p></div>${badge('Démonstration locale')}</header><div class="decisions-kpis">${[['open', 'À suivre', 'blue'], ['overdue', 'En retard', 'danger'], ['toVerify', 'À vérifier', 'warning'], ['closed', 'Clôturées', 'success']].map(([key, label, tone]) => `<article data-tone="${tone}"><span>${label}</span><strong data-decisions-kpi="${key}">${summary[key]}</strong></article>`).join('')}</div><div class="decisions-actions"><div class="decisions-views" role="group" aria-label="Présentation des décisions"><button class="btn alt" type="button" data-decisions-view="table" aria-pressed="${state.view === 'table'}">Tableau</button><button class="btn alt" type="button" data-decisions-view="board" aria-pressed="${state.view === 'board'}">Par étape</button></div><div class="decisions-actions">${model.canCreate() ? '<button class="btn" type="button" data-decisions-new>Nouvelle décision</button>' : ''}<button class="btn alt" type="button" data-decisions-export="csv">Exporter CSV</button><button class="btn alt" type="button" data-decisions-export="json">Exporter JSON</button></div></div><form class="decisions-filters" aria-label="Filtres du registre"><label class="decisions-search">Rechercher<input type="search" data-decisions-filter="search" value="${safe(state.search)}" placeholder="Objet, référence, responsable…" maxlength="300"></label><label>État<select data-decisions-filter="status"><option value="">Tous les états</option>${Object.entries(STATUS).map(([key, label]) => `<option value="${key}"${selected(state.status, key)}>${label}</option>`).join('')}</select></label><label>Responsable<select data-decisions-filter="responsible"><option value="">Tous les responsables visibles</option>${people.map(p => `<option value="${safe(p.code)}"${selected(state.responsible, p.code)}>${safe(p.name)}</option>`).join('')}</select></label><label class="decisions-check"><input type="checkbox" data-decisions-filter="overdue"${state.overdue ? ' checked' : ''}> En retard seulement</label><button type="button" class="btn alt" data-decisions-reset>Réinitialiser</button></form><p class="decisions-error" data-decisions-store-error role="status">${safe(model.getError())}</p><div id="decisions-results" aria-live="polite">${resultsHTML()}</div><details class="decisions-notice"><summary>Comprendre ce registre de démonstration</summary><p>Les exemples portent la mention « Exemple fictif ». Les décisions et leurs journaux restent dans ce navigateur. Les vérifications et clôtures enregistrées ici sont simulées, sans signature officielle. Les exports respectent votre périmètre et les filtres actifs.</p><p>Le secrétariat et la direction créent les fiches. Le responsable renseigne la progression et propose une preuve à vérifier ; la direction ou le supérieur de son périmètre clôture la décision.</p></details></section>`;
  }
  function resultsHTML() {
    const records = model.list(state), count = records.length, last = Math.max(0, Math.ceil(count / 8) - 1); state.page = Math.min(state.page, last);
    const page = records.slice(state.page * 8, state.page * 8 + 8);
    const meta = r => `${badge(STATUS[r.status], statusTone(r.status))}${r.demo ? badge('Exemple fictif', 'muted') : ''}${!terminal(r) && r.due < today() ? badge('En retard', 'danger') : ''}`;
    const content = !count ? '<div class="decisions-empty"><h3>Aucune décision dans cette vue</h3><p>Les décisions de votre périmètre apparaissent ici. Ajustez les filtres ou créez une fiche si votre rôle le permet.</p></div>' : state.view === 'table' ? `<div class="decisions-table-scroll"><table class="decisions-table"><caption class="sr-only">Décisions accessibles au compte actif</caption><thead><tr><th scope="col">Décision</th><th scope="col">Responsable</th><th scope="col">Échéance</th><th scope="col">Suivi</th><th scope="col">Ouvrir</th></tr></thead><tbody>${page.map(r => `<tr><td><small>${safe(r.ref)}</small><strong>${safe(r.title)}</strong><div class="decisions-tags">${r.demo ? badge('Exemple fictif', 'muted') : ''}${badge(PRIORITY[r.priority], ['urgent', 'high'].includes(r.priority) ? 'danger' : 'muted')}</div></td><td><span>${safe(r.responsible.name)}</span>${branchBadge(r)}</td><td><span class="${!terminal(r) && r.due < today() ? 'decisions-overdue' : ''}">${dateLabel(r.due)}</span>${!terminal(r) && r.due < today() ? '<small class="decisions-overdue">En retard</small>' : ''}</td><td>${badge(STATUS[r.status], statusTone(r.status))}<div class="decisions-progress"><progress max="100" value="${r.progress}" aria-label="Progression de ${safe(r.title)}"></progress><b>${r.progress} %</b></div></td><td><button type="button" class="btn alt" data-decisions-open="${safe(r.id)}" aria-label="Consulter ${safe(r.title)}">Consulter</button></td></tr>`).join('')}</tbody></table></div>` : `<div class="decisions-board">${Object.entries(STATUS).map(([key, label]) => `<section class="decisions-column"><h3>${label} <span>${records.filter(r => r.status === key).length}</span></h3>${page.filter(r => r.status === key).map(r => `<article class="decisions-card"><small>${safe(r.ref)}</small><h4>${safe(r.title)}</h4><p>${safe(r.responsible.name)}</p><p>${dateLabel(r.due)} · ${r.progress} %</p><div class="decisions-tags">${meta(r)}</div><button class="btn alt" type="button" data-decisions-open="${safe(r.id)}">Consulter</button></article>`).join('') || '<p class="decisions-column-empty">Aucune fiche sur cette page</p>'}</section>`).join('')}</div>`;
    return `<div class="decisions-results-heading"><h3>${count} décision(s)</h3><span>Votre périmètre autorisé</span></div>${content}<nav class="decisions-pager" aria-label="Pagination des décisions"><span>${count ? state.page * 8 + 1 : 0}–${Math.min((state.page + 1) * 8, count)} sur ${count}</span><button class="btn alt" type="button" data-decisions-page="-1"${state.page === 0 ? ' disabled' : ''}>Précédent</button><button class="btn alt" type="button" data-decisions-page="1"${state.page === last ? ' disabled' : ''}>Suivant</button></nav>`;
  }
  function updateResults() {
    const target = $d('#decisions-results'); if (!target) return;
    target.innerHTML = resultsHTML();
    const summary = model.getSummary(); doc.querySelectorAll('[data-decisions-kpi]').forEach(node => { node.textContent = summary[node.dataset.decisionsKpi]; });
    const error = $d('[data-decisions-store-error]'); if (error) error.textContent = model.getError();
    const responsible = $d('[data-decisions-filter="responsible"]');
    if (responsible) {
      const people = [...new Map(model.list().map(r => [r.responsible.code, r.responsible])).values()].sort((a, b) => a.name.localeCompare(b.name, 'fr'));
      responsible.innerHTML = '<option value="">Tous les responsables visibles</option>' + people.map(p => `<option value="${safe(p.code)}"${selected(state.responsible, p.code)}>${safe(p.name)}</option>`).join('') + (state.responsible && !people.some(p => p.code === state.responsible) ? `<option value="${safe(state.responsible)}" selected>Responsable du filtre conservé</option>` : '');
    }
  }
  function formValues() {
    const result = {}, form = $d('#decisions-form'); if (!form) return result;
    for (const field of form.querySelectorAll('input[name],select[name],textarea[name]')) if (Object.hasOwn(LIMITS, field.name)) result[field.name] = String(field.value);
    return result;
  }
  function hasUnsaved() { return Boolean(editing && $d('#decisions-dialog')?.open && JSON.stringify(formValues()) !== baseline); }
  function close(force = false) {
    if (!force && hasUnsaved() && !root.confirm('Des modifications ne sont pas enregistrées. Fermer cette fiche ?')) return false;
    const dialog = $d('#decisions-dialog'); if (dialog?.open) dialog.close(); editing = null; baseline = ''; if (dialog) dialog.innerHTML = ''; return true;
  }
  function ensureDialog() {
    let dialog = $d('#decisions-dialog'); if (dialog) return dialog;
    dialog = doc.createElement('dialog'); dialog.id = 'decisions-dialog'; dialog.className = 'decisions-dialog'; dialog.setAttribute('aria-labelledby', 'decisions-dialog-title'); doc.body.append(dialog);
    dialog.addEventListener('cancel', event => { event.preventDefault(); close(); });
    dialog.addEventListener('close', () => { if (returnFocus?.isConnected) returnFocus.focus(); else $d('#decisions-root h2')?.focus({ preventScroll: true }); });
    dialog.addEventListener('click', event => { if (event.target !== dialog) return; const r = dialog.getBoundingClientRect(); if (event.clientX < r.left || event.clientX > r.right || event.clientY < r.top || event.clientY > r.bottom) close(); });
    return dialog;
  }
  const field = (name, label, value, type = 'text', attributes = '') => `<label for="decisions-${name}">${label}<input id="decisions-${name}" name="${name}" type="${type}" value="${safe(value)}" ${attributes}></label>`;
  function openEditor(kind, id = '') {
    if (!permitted() || !close()) return false;
    const r = id ? model.get(id) : null, p = model.permissions(id);
    if (kind === 'edit' && !(r ? p.edit : model.canCreate()) || kind === 'progress' && !p.progress || kind === 'review' && !p.review || kind === 'view' && !r) return false;
    const dialog = ensureDialog(), record = r || { title: '', instruction: '', source: '', issued: today(), due: '', priority: 'normal', responsible: { code: '' }, letterId: '' };
    editing = { kind, id, owner: currentUser().id, revision: r?.revision ?? null };
    const titles = { edit: r ? 'Modifier la décision' : 'Nouvelle décision', progress: 'Renseigner la progression', review: 'Vérifier la réalisation', view: 'Détail de la décision' };
    let body = '', actions = '';
    if (kind === 'edit') {
      body = `${field('title', 'Objet de la décision', record.title, 'text', 'required maxlength="180"')}<label for="decisions-instruction">Action attendue<textarea id="decisions-instruction" name="instruction" rows="4" maxlength="3000" required>${safe(record.instruction)}</textarea></label>${field('source', 'Autorité émettrice ou source (réunion, instruction…)', record.source, 'text', 'required maxlength="200"')}<div class="decisions-form-grid">${field('issued', 'Date de la décision', record.issued, 'date', 'required')}${field('due', 'Échéance', record.due, 'date', 'required')}</div><div class="decisions-form-grid"><label for="decisions-priority">Priorité<select id="decisions-priority" name="priority">${Object.entries(PRIORITY).map(([key, label]) => `<option value="${key}"${selected(record.priority, key)}>${label}</option>`).join('')}</select></label><label for="decisions-responsibleCode">Responsable actif<select id="decisions-responsibleCode" name="responsibleCode" required><option value="">Choisir dans le répertoire</option>${model.staffChoices().map(person => `<option value="${safe(person.code)}"${selected(record.responsible.code, person.code)}>${safe(person.name)} · ${safe(person.mat)}</option>`).join('')}</select></label></div><label for="decisions-letterId">Courrier lié (facultatif)<select id="decisions-letterId" name="letterId"><option value="">Aucun courrier associé</option>${model.letterChoices().map(letter => `<option value="${safe(letter.id)}"${selected(record.letterId, letter.id)}>${safe(letter.ref)}${letter.title ? ' · ' + safe(letter.title) : ''}</option>`).join('')}</select></label><p class="decisions-help">Seuls les courriers que votre profil peut consulter sont proposés. Changer le responsable réinitialise la progression en conservant le journal.</p>`;
      actions = '<button class="btn" type="submit">Enregistrer la décision</button>';
    } else if (kind === 'progress' || kind === 'review') {
      body = `<div class="decisions-context"><strong>${safe(r.title)}</strong><p>${safe(r.ref)} · ${safe(r.responsible.name)}</p></div>`;
      if (kind === 'progress') body += `<div class="decisions-form-grid">${field('progress', 'Progression (%)', String(r.progress), 'number', 'required min="0" max="100" step="1"')}<label for="decisions-status">État du suivi<select id="decisions-status" name="status"><option value="en_cours">En cours</option><option value="a_verifier">À vérifier (100 % et preuve)</option></select></label></div>`;
      body += `<label for="decisions-note">${kind === 'review' ? 'Observation de vérification' : 'Point de progression'}<textarea id="decisions-note" name="note" rows="4" maxlength="2000" required></textarea></label>${field('proof', 'Référence de preuve documentaire', r.proof, 'text', 'maxlength="500"')}<p class="decisions-help">Indiquez par exemple la référence du compte rendu, du rapport ou de la pièce conservée. Une preuve est nécessaire pour proposer une vérification, clôturer ou annuler. Cette validation est simulée, sans signature officielle.</p>`;
      actions = kind === 'progress' ? '<button class="btn" type="submit">Enregistrer le suivi</button>' : `${p.close ? '<button class="btn" type="submit" data-decisions-review="close">Clôturer</button><button class="btn alt" type="submit" data-decisions-review="return">Demander un complément</button>' : ''}<button class="btn alt decisions-danger" type="submit" data-decisions-review="cancel">Annuler la décision</button>`;
    } else {
      const linked = model.letterChoices().find(l => l.id === r.letterId);
      body = `<div class="decisions-tags">${badge(STATUS[r.status], statusTone(r.status))}${badge(PRIORITY[r.priority], ['high', 'urgent'].includes(r.priority) ? 'danger' : 'muted')}${r.demo ? badge('Exemple fictif', 'muted') : ''}</div><h3 class="decisions-detail-title">${safe(r.title)}</h3><p class="decisions-detail-text">${safe(r.instruction)}</p><dl class="decisions-detail-grid"><div><dt>Référence</dt><dd>${safe(r.ref)}</dd></div><div><dt>Source</dt><dd>${safe(r.source)}</dd></div><div><dt>Responsable</dt><dd>${safe(r.responsible.name)}<small>Code ${safe(r.responsible.code)} · Mat. ${safe(r.responsible.mat)}</small>${branchBadge(r)}</dd></div><div><dt>Échéance</dt><dd>${dateLabel(r.due)}<small>Décision du ${dateLabel(r.issued)}</small></dd></div><div><dt>Progression</dt><dd class="decisions-detail-number">${r.progress} %</dd></div><div><dt>Preuve documentaire</dt><dd>${safe(r.proof || 'À renseigner')}</dd></div></dl>${linked ? `<div class="decisions-context"><p>Courrier autorisé lié : ${safe(linked.ref)}${linked.title ? ' · ' + safe(linked.title) : ''}</p><button class="btn alt" type="button" data-decisions-letter="${safe(linked.id)}">Consulter le courrier</button></div>` : ''}<details class="decisions-journal"><summary>Journal conservé · ${r.log.length} opération(s)</summary><ol>${r.log.slice().reverse().map(e => `<li><div><b>${safe({ create: 'Création', edit: 'Modification', progress: 'Progression', verify: 'Soumise à vérification', close: 'Clôture simulée', cancel: 'Annulation', return: 'Complément demandé' }[e.action])}</b><span>${new Date(e.at).toLocaleString('fr-FR')} · ${safe(e.by)}</span></div>${e.note ? `<p>${safe(e.note)}</p>` : ''}${e.proof ? `<p>Preuve : ${safe(e.proof)}</p>` : ''}<small>${safe(STATUS[e.status])} · ${e.progress} %</small></li>`).join('')}</ol></details>`;
      actions = `${p.edit ? `<button class="btn alt" type="button" data-decisions-edit="${safe(id)}">Modifier</button>` : ''}${p.progress ? `<button class="btn" type="button" data-decisions-progress="${safe(id)}">Renseigner le suivi</button>` : ''}${p.review ? `<button class="btn alt" type="button" data-decisions-review-open="${safe(id)}">${p.close ? 'Vérifier / clôturer' : 'Annuler la décision'}</button>` : ''}`;
    }
    dialog.innerHTML = `<form id="decisions-form" novalidate><div class="decisions-dialog-heading"><p class="eyebrow">DÉCISIONS · DÉMONSTRATION</p><button class="btn alt decisions-close" type="button" data-decisions-close aria-label="Fermer la fenêtre">×</button></div><h2 id="decisions-dialog-title">${titles[kind]}</h2>${body}<p id="decisions-form-error" class="decisions-error" role="alert"></p><div class="decisions-dialog-actions"><button class="btn alt" type="button" data-decisions-close>${kind === 'view' ? 'Fermer' : 'Annuler la saisie'}</button>${actions}</div></form>`;
    returnFocus = doc.activeElement; baseline = JSON.stringify(formValues());
    if (typeof dialog.showModal !== 'function') { editing = null; tell('Ce navigateur ne prend pas en charge les fenêtres de saisie.'); return false; }
    dialog.showModal(); (dialog.querySelector('input,textarea,select') || dialog.querySelector('[data-decisions-close]'))?.focus(); return true;
  }
  function captureDraft() {
    // Une révocation peut survenir pendant une saisie : sa copie brute reste exportable.
    if (!currentUser() || !editing || editing.owner !== currentUser().id || !$d('#decisions-dialog')?.open || editing.kind === 'view') return null;
    const active = doc.activeElement;
    return { version: 1, userId: currentUser().id, context: copy(editing), fields: formValues(), baseline, filters: copy(state), focus: active && Object.hasOwn(LIMITS, active.name) ? { name: active.name, start: active.selectionStart, end: active.selectionEnd } : null, scrollTop: $d('#decisions-dialog').scrollTop || 0 };
  }
  function restoreDraft(snapshot) {
    const fail = message => ({ ok: false, message });
    if (!permitted() || !snapshot || snapshot.version !== 1 || snapshot.userId !== currentUser().id || snapshot.context?.owner !== currentUser().id) return fail('Cette saisie n’appartient pas au profil actif.');
    const context = snapshot.context, allowed = context.kind === 'edit' ? ['title', 'instruction', 'source', 'issued', 'due', 'priority', 'responsibleCode', 'letterId'] : context.kind === 'progress' ? ['progress', 'status', 'note', 'proof'] : context.kind === 'review' ? ['note', 'proof'] : [];
    if (!allowed.length || typeof context.id !== 'string' || context.id && !ident(context.id) || typeof snapshot.baseline !== 'string' || snapshot.baseline.length > 30000 || !snapshot.fields || typeof snapshot.fields !== 'object' || Array.isArray(snapshot.fields) || Object.keys(snapshot.fields).length !== allowed.length) return fail('La saisie de décision sauvegardée n’est pas valide.');
    for (const [key, value] of Object.entries(snapshot.fields)) if (!allowed.includes(key) || typeof value !== 'string' || value.length > Math.max(LIMITS[key] * 2, 100)) return fail('Un champ de la saisie sauvegardée n’est pas valide.');
    const r = context.id ? model.get(context.id) : null, p = model.permissions(context.id);
    if (context.id && (!r || r.revision !== context.revision) || context.kind === 'edit' && !(r ? p.edit : model.canCreate()) || context.kind === 'progress' && !p.progress || context.kind === 'review' && !p.review) return fail('La décision ou vos droits ont changé. Votre saisie reste sauvegardée pour export.');
    if (editing?.owner === snapshot.userId && editing.kind === context.kind && editing.id === context.id && JSON.stringify(formValues()) === JSON.stringify(snapshot.fields)) return { ok: true };
    if (hasUnsaved()) return fail('Une autre saisie de décision est ouverte. Elle est conservée.');
    const filters = snapshot.filters;
    if (filters && typeof filters === 'object') {
      for (const key of ['search', 'status', 'responsible']) if (typeof filters[key] === 'string' && filters[key].length <= 300) state[key] = filters[key];
      if (typeof filters.overdue === 'boolean') state.overdue = filters.overdue;
      if (['table', 'board'].includes(filters.view)) state.view = filters.view;
      if (Number.isInteger(filters.page) && filters.page >= 0 && filters.page <= 250) state.page = filters.page;
      state.actor = currentUser().id;
    }
    close(true);
    if (!openEditor(context.kind, context.id)) return fail('Le formulaire n’a pas pu être rouvert.');
    const dialog = $d('#decisions-dialog'), form = $d('#decisions-form');
    for (const [key, value] of Object.entries(snapshot.fields)) {
      const node = form.elements.namedItem(key); if (!node) return fail('Le formulaire a changé. La sauvegarde reste disponible.');
      if (node.tagName === 'SELECT' && value && ![...node.options].some(option => option.value === value)) { const option = doc.createElement('option'); option.value = value; option.textContent = 'Valeur conservée · à vérifier : ' + value; node.append(option); }
      node.value = value;
      if (node.value !== value) return fail('Un champ ne peut pas être restauré tel quel. La sauvegarde reste disponible.');
    }
    editing.revision = context.revision; baseline = snapshot.baseline; dialog.scrollTop = Number.isFinite(snapshot.scrollTop) ? Math.max(0, snapshot.scrollTop) : 0;
    const focus = snapshot.focus && form.elements.namedItem(snapshot.focus.name); focus?.focus({ preventScroll: true });
    try { if (Number.isInteger(snapshot.focus?.start) && Number.isInteger(snapshot.focus?.end)) focus?.setSelectionRange(snapshot.focus.start, snapshot.focus.end); } catch (_) {}
    updateResults(); return { ok: true };
  }
  function mount() { resetActor(); if (!permitted()) close(true); }
  doc.addEventListener('submit', event => {
    if (event.target.matches?.('.decisions-filters')) { event.preventDefault(); return; }
    if (event.target.id !== 'decisions-form') return;
    event.preventDefault();
    if (!editing || editing.kind === 'view') return;
    let result;
    if (!permitted() || editing.owner !== currentUser()?.id) result = { ok: false, error: 'Le profil actif a changé. La saisie ne peut pas être enregistrée.' };
    else {
      const fields = formValues();
      result = editing.kind === 'edit' ? model.save(fields, editing.id, editing.revision) : editing.kind === 'progress' ? model.progress(editing.id, fields, editing.revision) : model.transition(editing.id, event.submitter?.dataset.decisionsReview || '', fields, editing.revision);
    }
    if (!result.ok) { $d('#decisions-form-error').textContent = result.error; tell(result.error, { kind: 'error', title: 'Décision non enregistrée', returnFocus: event.submitter || doc.activeElement }); return; }
    close(true); updateResults(); tell('Décision enregistrée dans le registre local.', { kind: 'success', title: 'Suivi enregistré' });
  });
  doc.addEventListener('click', event => {
    const button = event.target.closest?.('button'); if (!button) return;
    const d = button.dataset;
    if (button.hasAttribute('data-decisions-close')) return close();
    if (!permitted() || !$d('#decisions-root')) return;
    if (button.hasAttribute('data-decisions-new')) return openEditor('edit');
    if (d.decisionsOpen) return openEditor('view', d.decisionsOpen);
    if (d.decisionsEdit) return openEditor('edit', d.decisionsEdit);
    if (d.decisionsProgress) return openEditor('progress', d.decisionsProgress);
    if (d.decisionsReviewOpen) return openEditor('review', d.decisionsReviewOpen);
    if (d.decisionsLetter) {
      if (!model.letterChoices().some(letter => letter.id === d.decisionsLetter) || !/^\d+$/.test(d.decisionsLetter)) return tell('Ce courrier ne figure plus dans votre périmètre.', { kind: 'error' });
      if (!close() || typeof V === 'undefined' || typeof SIGA_MOD === 'undefined' || typeof render !== 'function') return;
      SIGA_MOD = 'courrier'; V.screen = 'view'; V.id = Number(d.decisionsLetter); render(); return;
    }
    if (d.decisionsPage) { state.page = Math.max(0, state.page + Number(d.decisionsPage)); updateResults(); return; }
    if (d.decisionsView) { state.view = d.decisionsView; doc.querySelectorAll('[data-decisions-view]').forEach(node => node.setAttribute('aria-pressed', String(node.dataset.decisionsView === state.view))); updateResults(); return; }
    if (button.hasAttribute('data-decisions-reset')) {
      Object.assign(state, { search: '', status: '', responsible: '', overdue: false, page: 0 });
      doc.querySelectorAll('[data-decisions-filter]').forEach(node => { if (node.dataset.decisionsFilter === 'overdue') node.checked = false; else node.value = ''; });
      updateResults(); return;
    }
    if (d.decisionsExport) {
      const format = d.decisionsExport, value = format === 'csv' ? model.exportCSV(state) : model.exportJSON(state), url = root.URL.createObjectURL(new Blob([value], { type: format === 'csv' ? 'text/csv;charset=utf-8' : 'application/json;charset=utf-8' }));
      const a = doc.createElement('a'); a.href = url; a.download = 'SIGA-decisions-' + today() + '.' + format; a.click(); root.setTimeout(() => root.URL.revokeObjectURL(url), 1000); tell('Export limité aux résultats autorisés de cette vue.', { kind: 'success' });
    }
  });
  function filterChange(event) {
    const key = event.target.dataset?.decisionsFilter; if (!key || !permitted()) return;
    state[key] = key === 'overdue' ? event.target.checked : event.target.value; state.page = 0; updateResults();
  }
  doc.addEventListener('input', event => { if (event.target.dataset?.decisionsFilter === 'search') filterChange(event); });
  doc.addEventListener('change', event => { if (event.target.dataset?.decisionsFilter !== 'search') filterChange(event); });
  root.addEventListener('storage', event => {
    if (event.key !== KEY) return;
    model.reload(); updateResults();
    if (editing && $d('#decisions-dialog')?.open) tell('Le registre a changé dans un autre onglet. Votre saisie reste ouverte ; rouvrez la fiche avant de l’enregistrer.', { kind: 'warning' });
  });
  function getWorkItems() {
    if (!permitted() || typeof sigaActiveSession === 'function' && !sigaActiveSession()) return [];
    return model.list().filter(record => !terminal(record)).map(record => ({ id: record.id, title: record.title, reference: record.ref, due: record.due, status: STATUS[record.status], priority: record.priority === 'urgent' ? 'high' : record.priority, done: false }));
  }
  root.SigaDecisions = Object.freeze({ render: renderPage, mount, afterRender: mount, hasUnsaved, close, captureDraft, restoreDraft, getWorkItems, getSummary: () => permitted() ? model.getSummary() : null, exportJSON: filters => model.exportJSON(filters), exportCSV: filters => model.exportCSV(filters), reload: () => { const result = model.reload(); updateResults(); return result; } });
})(typeof window === 'object' ? window : globalThis);
