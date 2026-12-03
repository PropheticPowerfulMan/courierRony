/* Attendance is independent from correspondence and the personnel registry. */
(function (root) {
  'use strict';
  const KEY = 'siga_attendance_v1', SCHEMA = 'SIGA-ATTENDANCE';
  const clone = value => JSON.parse(JSON.stringify(value));
  const object = value => value && typeof value === 'object' && !Array.isArray(value);
  const own = (value, key) => Object.prototype.hasOwnProperty.call(value, key);
  const normalizeMat = value => String(value || '').normalize('NFKC').replace(/[^\p{L}\p{N}]/gu, '').toUpperCase();
  const text = (value, max = 300) => typeof value === 'string' && value.length <= max && !/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(value);
  const identity = value => typeof value === 'string' && /^[a-z0-9][a-z0-9:_-]{0,127}$/i.test(value);
  function validISO(value) {
    if (typeof value !== 'string' || !/^(19|20|21)\d\d-\d\d-\d\d$/.test(value)) return false;
    const date = new Date(value + 'T12:00:00Z');
    return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
  }
  const addDays = (iso, number) => new Date(new Date(iso + 'T12:00:00Z').getTime() + number * 86400000).toISOString().slice(0, 10);
  const monthValid = value => typeof value === 'string' && /^(19|20|21)\d\d-(0[1-9]|1[0-2])$/.test(value);
  function mondayFor(iso) { return addDays(iso, -((new Date(iso + 'T12:00:00Z').getUTCDay() + 6) % 7)); }
  function safeTree(value, depth = 0) {
    if (depth > 16) return false;
    if (!value || typeof value !== 'object') return true;
    return Object.keys(value).every(key => !['__proto__', 'constructor', 'prototype'].includes(key) && safeTree(value[key], depth + 1));
  }
  function createModel(options = {}) {
    const storage = options.storage, getUser = options.getUser || (() => null), getDirectory = options.getDirectory || (() => []), getReferenceRoster = options.getReferenceRoster || (() => []);
    const seed = options.seed || { rows: [], scopes: [] }, fields = ['noms', 'postnoms', 'prenoms', 'mat', 'grade', 'bureau'];
    const seedRows = clone(seed.rows || []), seedMap = new Map(seedRows.map(row => [row.id, row]));
    const scopes = (seed.scopes || []).map(scope => ({ key: scope.key, label: scope.label }));
    const scopeKeys = new Set(scopes.map(scope => scope.key));
    if (seedMap.size !== seedRows.length || scopes.some(scope => !identity(scope.key) || !text(scope.label) || !scope.label.trim()) || scopeKeys.size !== scopes.length) throw Error('Source de présence invalide.');
    let data, raw = null, readonly = false, error = '';
    const now = () => {
      const value = typeof options.clock === 'function' ? options.clock() : options.clock?.now ? options.clock.now() : Date.now();
      const timestamp = value instanceof Date ? value.getTime() : Number(value);
      if (!Number.isFinite(timestamp)) throw Error('Horloge indisponible.');
      return timestamp;
    };
    const authorized = () => { try { const user = getUser(); return Boolean(user && user.role === 'sec' && user.active !== false && (typeof options.isActive !== 'function' || options.isActive(user) === true)); } catch (_) { return false; } };
    function localParts(timestamp) {
      const parts = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Kinshasa', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' }).formatToParts(new Date(timestamp));
      const values = Object.fromEntries(parts.filter(part => part.type !== 'literal').map(part => [part.type, part.value]));
      return { iso: `${values.year}-${values.month}-${values.day}`, hour: +values.hour, minute: +values.minute, second: +values.second };
    }
    function deadline(friday) {
      const utc = new Date(friday + 'T16:00:00Z').getTime(), parts = localParts(utc);
      const localAsUTC = new Date(parts.iso + 'T' + String(parts.hour).padStart(2, '0') + ':' + String(parts.minute).padStart(2, '0') + ':' + String(parts.second).padStart(2, '0') + 'Z').getTime();
      return utc - (localAsUTC - utc);
    }
    function holiday(iso) {
      const value = options.getHolidays?.(iso);
      return value ? typeof value === 'string' ? value : 'Jour non ouvrable' : '';
    }
    function weekFor(value) {
      let date = value;
      if (date === undefined || date === null || date === '') {
        date = localParts(now()).iso;
        const day = new Date(date + 'T12:00:00Z').getUTCDay();
        if (day === 6 || day === 0) date = addDays(date, day === 6 ? 2 : 1);
      }
      if (!validISO(date)) return null;
      const key = mondayFor(date), friday = addDays(key, 4), cutoff = deadline(friday);
      const days = Array.from({ length: 5 }, (_, index) => {
        const iso = addDays(key, index), reason = holiday(iso), dateObject = new Date(iso + 'T12:00:00Z');
        return { date: iso, label: dateObject.toLocaleDateString('fr-FR', { weekday: 'long', timeZone: 'UTC' }), short: dateObject.toLocaleDateString('fr-FR', { weekday: 'short', timeZone: 'UTC' }), holiday: Boolean(reason), reason };
      });
      return { key, start: key, end: friday, friday, days, holidays: days.filter(day => day.holiday), deadlineISO: new Date(cutoff).toISOString(), canReceive: now() >= cutoff };
    }
    const fresh = () => ({ schema: SCHEMA, version: 1, revision: 0, rows: clone(seedRows), labels: {}, receipts: {}, months: {}, transmissions: [], audit: [] });
    function checkRow(row) {
      const source = object(row) && seedMap.get(row.id);
      return Boolean(source && row.scopeKey === source.scopeKey && row.number === source.number && row.page === source.page && row.scope === source.scope && scopeKeys.has(row.scopeKey) && fields.every(field => text(row[field] ?? '', field === 'mat' ? 80 : 300)));
    }
    function validReceipt(receipt, key) {
      return object(receipt) && validISO(receipt.weekKey) && mondayFor(receipt.weekKey) === receipt.weekKey && scopeKeys.has(receipt.scopeKey) && key === receipt.weekKey + '::' + receipt.scopeKey && Number.isFinite(receipt.receivedAt) && receipt.receivedAt >= 0 && text(receipt.receivedBy) && typeof receipt.simulated === 'boolean' && Array.isArray(receipt.people) && receipt.people.length <= seedRows.length && new Set(receipt.people.map(row => row.id)).size === receipt.people.length && receipt.people.every(row => checkRow(row) && row.scopeKey === receipt.scopeKey);
    }
    function validTransmission(record) {
      return object(record) && identity(record.id) && validISO(record.weekKey) && mondayFor(record.weekKey) === record.weekKey && scopeKeys.has(record.scopeKey) && text(record.scopeName) && text(record.recipientName) && record.recipientName.trim() && text(record.recipientRole) && record.recipientRole.trim() && text(record.channel, 100) && text(record.note, 3000) && Number.isFinite(record.at) && text(record.by) && record.status === 'À effectuer hors application';
    }
    function validate(candidate) {
      const check = (condition, message) => { if (!condition) throw Error(message); };
      check(object(candidate) && safeTree(candidate) && candidate.schema === SCHEMA && candidate.version === 1, 'Format du registre de présence invalide.');
      check(Number.isSafeInteger(candidate.revision) && candidate.revision >= 0, 'Version du registre invalide.');
      check(Array.isArray(candidate.rows) && candidate.rows.length === seedRows.length && new Set(candidate.rows.map(row => row?.id)).size === seedRows.length && candidate.rows.every(checkRow), 'Lignes de présence invalides ou numéros sources modifiés.');
      check(object(candidate.labels) && Object.entries(candidate.labels).every(([key, label]) => scopeKeys.has(key) && text(label) && label.trim()), 'Intitulés des listes invalides.');
      check(object(candidate.receipts) && Object.keys(candidate.receipts).length <= 20000 && Object.entries(candidate.receipts).every(([key, receipt]) => validReceipt(receipt, key)), 'Réceptions de présence invalides.');
      check(object(candidate.months) && Object.keys(candidate.months).length <= 3600, 'Registre mensuel invalide.');
      for (const [month, value] of Object.entries(candidate.months)) {
        check(monthValid(month) && object(value) && object(value.marks) && object(value.leaveDays), 'Mois de pointage invalide.');
        for (const [person, marks] of Object.entries(value.marks)) check(seedMap.has(person) && object(marks) && Object.entries(marks).every(([date, mark]) => validISO(date) && date.slice(0, 7) === month && new Date(date + 'T12:00:00Z').getUTCDay() % 6 !== 0 && mark === true && candidate.receipts[mondayFor(date) + '::' + seedMap.get(person).scopeKey]?.people.some(row => row.id === person)), 'Coches de pointage invalides ou sans liste reçue.');
        check(Object.entries(value.leaveDays).every(([person, value]) => seedMap.has(person) && Number.isInteger(value) && value >= 0 && value <= 31), 'Jours de congé informatifs invalides.');
      }
      check(Array.isArray(candidate.transmissions) && candidate.transmissions.length <= 10000 && candidate.transmissions.every(validTransmission) && new Set(candidate.transmissions.map(record => record.id)).size === candidate.transmissions.length, 'Bordereaux de transmission invalides.');
      check(Array.isArray(candidate.audit) && candidate.audit.length <= 2000 && candidate.audit.every(record => object(record) && Number.isFinite(record.at) && text(record.by) && text(record.action) && text(record.details, 3000)), 'Journal de présence invalide.');
      return candidate;
    }
    function reload() {
      if (!authorized()) return { ok: false, message: 'Espace réservé au Secrétariat actif.' };
      try {
        const next = storage?.getItem(KEY) ?? null;
        if (next !== null && (typeof next !== 'string' || next.length > 16000000)) throw Error('Registre trop volumineux ou illisible.');
        const loaded = next === null ? fresh() : validate(JSON.parse(next));
        data = loaded; raw = next; readonly = false; error = '';
        return { ok: true, message: 'Registre de présence chargé.' };
      } catch (failure) {
        if (!data) data = fresh();
        readonly = true; error = 'Le registre de présence ne peut pas être lu. Ses données brutes sont conservées : ' + failure.message;
        try { raw = storage?.getItem(KEY) ?? null; } catch (_) {}
        return { ok: false, message: error };
      }
    }
    function activePerson(person) {
      const mat = normalizeMat(person.mat);
      if (!mat) return true;
      const linked = (getDirectory() || []).filter(row => normalizeMat(row.mat) === mat);
      return !linked.some(row => row.active === false);
    }
    function viewPerson(person) {
      const mat = normalizeMat(person.mat), directory = mat ? (getDirectory() || []).find(row => normalizeMat(row.mat) === mat) : null, reference = mat ? (getReferenceRoster() || []).find(row => normalizeMat(row.mat) === mat) : null;
      const value = (candidates, fallback) => candidates.find(candidate => typeof candidate === 'string' && candidate.trim() && !['—', '-'].includes(candidate.trim()))?.trim() || fallback;
      const grade = String(person.grade || '').toUpperCase();
      return { ...clone(person), active: activePerson(person), sex: value([reference?.sex, directory?.sex], 'Non précisé'), fonction: value([directory?.function, directory?.fonction, reference?.function, reference?.fonction], 'Fonction non précisée'), phone: value([directory?.phone, directory?.tel, reference?.phone, reference?.tel], 'Non renseigné'), directoryCode: value([directory?.code, reference?.code], 'Inconnu'), gradeLabel: grade === 'CB' ? 'Chef de Bureau' : grade === 'CD' ? 'Chef de Division' : person.grade || 'Non précisé' };
    }
    const labelFor = key => data.labels[key] || scopes.find(scope => scope.key === key)?.label || key;
    const receiptView = receipt => receipt ? { ...clone(receipt), demo: receipt.simulated } : null;
    function getState() {
      if (!authorized()) return { authorized: false, readonly: true, error: 'Espace réservé au Secrétariat actif.', revision: null, rows: [], allRows: [], scopes: [], audit: [] };
      if (!data) reload();
      const allRows = data.rows.map(viewPerson);
      return { authorized: true, readonly, error, revision: data.revision, rows: allRows.filter(person => person.active), allRows, scopes: scopes.map(scope => ({ key: scope.key, label: labelFor(scope.key) })), audit: clone(data.audit) };
    }
    function mutate(action, details, operation) {
      if (!authorized()) return { ok: false, message: 'Action réservée au Secrétariat actif.' };
      if (!data) reload();
      if (readonly) return { ok: false, message: error || 'Registre en lecture seule.' };
      try {
        if ((storage?.getItem(KEY) ?? null) !== raw) return { ok: false, conflict: true, message: 'Le registre a changé dans un autre onglet. Votre saisie est conservée. Rechargez le registre avant de réessayer.' };
        const next = clone(data), result = operation(next);
        if (result?.ok === false) return result;
        if (!storage || typeof storage.setItem !== 'function') throw Error('Stockage indisponible.');
        next.revision++;
        const user = getUser();
        next.audit.push({ at: now(), by: String(user.name || user.id), action, details: String(details || '').slice(0, 3000) });
        next.audit = next.audit.slice(-2000);
        validate(next);
        const serialized = JSON.stringify(next);
        storage.setItem(KEY, serialized);
        data = next; raw = serialized; error = '';
        return { ok: true, message: result?.message || 'Opération enregistrée.', ...(result?.record ? { record: clone(result.record) } : {}) };
      } catch (failure) { error = 'Enregistrement impossible. Votre saisie reste ouverte : ' + failure.message; return { ok: false, message: error }; }
    }
    function findActive(next, id) {
      const person = next.rows.find(row => row.id === id);
      return person && activePerson(person) ? person : null;
    }
    function updatePerson(id, patch) {
      return mutate('Correction d’une ligne de présence', id, next => {
        const person = findActive(next, id);
        if (!person) return { ok: false, message: 'Cette personne ne figure plus dans les choix actifs.' };
        if (!object(patch) || !Object.keys(patch).length || Object.keys(patch).some(key => !fields.includes(key))) return { ok: false, message: 'Le numéro source, la division et l’identifiant ne peuvent pas être modifiés.' };
        if (Object.values(patch).some(value => !text(value) || /[\r\n]/.test(value))) return { ok: false, message: 'Vérifiez les champs de la fiche.' };
        const mat = normalizeMat(own(patch, 'mat') ? patch.mat : person.mat);
        if (mat && next.rows.some(row => row.id !== id && normalizeMat(row.mat) === mat)) return { ok: false, message: 'Ce matricule appartient déjà à une autre ligne de présence.' };
        for (const [key, value] of Object.entries(patch)) person[key] = value.trim();
        if (![person.noms, person.postnoms, person.prenoms].some(value => String(value || '').trim())) return { ok: false, message: 'Renseignez au moins un nom.' };
        return { record: person, message: 'Correction enregistrée ; le numéro source est conservé.' };
      });
    }
    function renameScope(key, label) {
      return mutate('Correction de l’intitulé d’une liste', key, next => {
        if (!scopeKeys.has(key) || !text(label) || !label.trim() || /[\r\n]/.test(label)) return { ok: false, message: 'Renseignez un intitulé valide.' };
        next.labels[key] = label.trim(); return { message: 'Intitulé de la liste enregistré.' };
      });
    }
    function transmit(input = {}) {
      return mutate('Préparation d’un bordereau local', input.scope, next => {
        const week = weekFor(input.week);
        if (!validISO(input.week) || !week || !scopeKeys.has(input.scope) || !text(input.recipientName) || !input.recipientName.trim() || !text(input.recipientRole) || !input.recipientRole.trim() || !text(input.channel, 100) || !input.channel.trim() || !text(input.note || '', 3000)) return { ok: false, message: 'Vérifiez la semaine, la liste et le destinataire.' };
        const at = now(), user = getUser(), record = { id: 'TX-' + (next.revision + 1), weekKey: week.key, scopeKey: input.scope, scopeName: labelFor(input.scope), recipientName: input.recipientName.trim(), recipientRole: input.recipientRole.trim(), channel: input.channel.trim(), note: (input.note || '').trim(), at, by: String(user.name || user.id), status: 'À effectuer hors application' };
        next.transmissions.unshift(record); return { record, message: 'Bordereau conservé localement. Aucun message externe n’a été envoyé.' };
      });
    }
    function receive(input = {}) {
      return mutate('Réception d’une liste de présence', input.scope, next => {
        const week = weekFor(input.week), simulated = input.simulated === true;
        if (!validISO(input.week) || !week || !scopeKeys.has(input.scope) || typeof input.simulated !== 'boolean') return { ok: false, message: 'Semaine ou liste invalide.' };
        if (!simulated && !week.canReceive) return { ok: false, message: 'La réception réelle est possible à partir du vendredi à 16 h, heure de Kinshasa.' };
        const key = week.key + '::' + input.scope, previous = next.receipts[key];
        if (previous && (!previous.simulated || simulated)) return { ok: false, message: 'Cette liste est déjà reçue pour cette semaine.' };
        const record = { weekKey: week.key, scopeKey: input.scope, receivedAt: now(), receivedBy: String(getUser().name || getUser().id), simulated, people: next.rows.filter(row => row.scopeKey === input.scope && activePerson(row)).map(clone) };
        next.receipts[key] = record; return { record: receiptView(record), message: simulated ? 'Réception simulée enregistrée — DÉMO.' : previous ? 'Réception réelle confirmée ; la simulation reste inscrite au journal.' : 'Réception réelle enregistrée.' };
      });
    }
    function setMark(input = {}) {
      return mutate('Mise à jour d’une coche de présence', `${input.person || ''} · ${input.date || ''}`, next => {
        const person = findActive(next, input.person), month = input.month || String(input.date || '').slice(0, 7);
        if (!person || !monthValid(month) || !validISO(input.date) || input.date.slice(0, 7) !== month || new Date(input.date + 'T12:00:00Z').getUTCDay() % 6 === 0 || holiday(input.date) || input.present !== undefined && typeof input.present !== 'boolean') return { ok: false, message: 'Cette personne ou cette date ouvrable ne peut pas être pointée.' };
        if (!next.receipts[mondayFor(input.date) + '::' + person.scopeKey]?.people.some(row => row.id === person.id)) return { ok: false, message: 'Recevez d’abord une liste de cette division contenant cette personne pour la semaine concernée.' };
        next.months[month] ||= { marks: {}, leaveDays: {} }; next.months[month].marks[person.id] ||= {};
        const marks = next.months[month].marks[person.id], present = input.present === undefined ? !marks[input.date] : input.present;
        if (present) marks[input.date] = true; else delete marks[input.date];
        return { message: present ? 'Présence cochée.' : 'Coche de présence retirée.' };
      });
    }
    function setLeave(input = {}) {
      return mutate('Jours de congé informatifs', input.person, next => {
        if (!findActive(next, input.person) || !monthValid(input.month) || input.value !== '' && (!['string', 'number'].includes(typeof input.value) || typeof input.value === 'string' && !/^(0|[1-9]\d?)$/.test(input.value) || !Number.isInteger(Number(input.value)) || Number(input.value) < 0 || Number(input.value) > 31)) return { ok: false, message: 'Indiquez un nombre entier de jours entre 0 et 31, ou laissez vide.' };
        next.months[input.month] ||= { marks: {}, leaveDays: {} };
        if (input.value === '') delete next.months[input.month].leaveDays[input.person]; else next.months[input.month].leaveDays[input.person] = Number(input.value);
        return { message: 'Champ informatif enregistré ; il ne modifie pas le calcul des présences.' };
      });
    }
    function getSheet(value, key) {
      if (!authorized()) return null;
      if (!data) reload();
      const week = weekFor(value);
      if (!week || !scopeKeys.has(key)) return null;
      const receipt = data.receipts[week.key + '::' + key];
      const rows = receipt ? receipt.people : data.rows.filter(row => row.scopeKey === key && activePerson(row));
      return { week, scope: { key, label: labelFor(key) }, rows: rows.map(viewPerson), receipt: receiptView(receipt), transmissions: clone(data.transmissions.filter(record => record.weekKey === week.key && record.scopeKey === key)) };
    }
    function getMonth(key, scope) {
      if (!authorized() || !monthValid(key) || scope !== undefined && scope !== '' && !scopeKeys.has(scope)) return null;
      if (!data) reload();
      const days = [];
      for (let date = key + '-01'; date.slice(0, 7) === key; date = addDays(date, 1)) if (new Date(date + 'T12:00:00Z').getUTCDay() % 6 !== 0 && !holiday(date)) days.push({ date, label: String(+date.slice(8)), short: new Date(date + 'T12:00:00Z').toLocaleDateString('fr-FR', { weekday: 'short', timeZone: 'UTC' }), holiday: false, reason: '' });
      const value = data.months[key] || { marks: {}, leaveDays: {} };
      const relevantWeeks = new Set(days.map(day => mondayFor(day.date))), historical = new Map();
      for (const receipt of Object.values(data.receipts)) if (relevantWeeks.has(receipt.weekKey) && (!scope || receipt.scopeKey === scope)) for (const person of receipt.people) {
        const previous = historical.get(person.id);
        if (!previous || receipt.receivedAt >= previous.at) historical.set(person.id, { person, at: receipt.receivedAt });
      }
      const people = data.rows.filter(person => (!scope || person.scopeKey === scope) && (activePerson(person) || historical.has(person.id) || own(value.marks, person.id) || own(value.leaveDays, person.id)));
      const rows = people.map(current => {
        const active = activePerson(current), person = active ? current : historical.get(current.id)?.person || current;
        const eligibleDates = days.filter(day => data.receipts[mondayFor(day.date) + '::' + person.scopeKey]?.people.some(row => row.id === person.id)).map(day => day.date);
        const marks = Object.fromEntries(Object.entries(value.marks[person.id] || {}).filter(([date]) => days.some(day => day.date === date)));
        const present = eligibleDates.filter(date => marks[date]).length, absent = eligibleDates.length - present, complete = eligibleDates.length === days.length && days.length > 0;
        return { ...viewPerson(person), active, marks, eligibleDates, canMark: !readonly && active, present, absent, eligibleDays: eligibleDates.length, rate: eligibleDates.length ? present / eligibleDates.length * 100 : null, status: eligibleDates.length === 0 ? 'À pointer' : !complete ? 'En cours' : absent > 15 ? 'Absence > 15 jours' : present > 15 ? 'Présence > 15 jours' : 'Normal', complete, leave: value.leaveDays[person.id] ?? '' };
      });
      const summary = items => {
        const pres = items.reduce((sum, row) => sum + row.present, 0), exposures = items.reduce((sum, row) => sum + row.eligibleDays, 0), coveredDates = new Set(items.flatMap(row => row.eligibleDates)).size;
        return { pres, abs: exposures - pres, exposures, rate: exposures ? pres / exposures * 100 : null, presOver: items.filter(row => row.present > 15).length, absOver: items.filter(row => row.absent > 15).length, totalAgents: items.length, daysTotal: days.length, coveredDates, due: coveredDates, complete: items.length > 0 && items.every(row => row.complete) };
      };
      const weeks = [...new Set(days.map(day => mondayFor(day.date)))].map(weekKey => ({ ...weekFor(weekKey), receipts: Object.fromEntries(scopes.filter(item => !scope || item.key === scope).map(item => [item.key, receiptView(data.receipts[weekKey + '::' + item.key])])) }));
      const groups = { divisions: scopes.filter(item => !scope || item.key === scope).map(item => ({ key: item.key, label: labelFor(item.key), ...summary(rows.filter(row => row.scopeKey === item.key)) })), bureaux: [...new Set(rows.map(row => row.bureau || 'Bureau non précisé'))].map(label => ({ key: label, label, ...summary(rows.filter(row => (row.bureau || 'Bureau non précisé') === label)) })) };
      return { key, days, weeks, rows, groups, totals: summary(rows) };
    }
    function exportData() {
      if (!authorized()) return null;
      if (!data) reload();
      return { schema: SCHEMA, version: 1, exportedAt: new Date(now()).toISOString(), data: clone(data), ...(readonly ? { readonly: true, error, rawBackup: raw } : {}) };
    }
    if (authorized()) reload();
    return { getState, getWeek: value => authorized() ? weekFor(value) : null, getMonth, getSheet, updatePerson, renameScope, transmit, receive, setMark, setLeave, exportData, reload };
  }
  const api = { KEY, createModel, normalizeMat };
  if (typeof module === 'object' && module.exports) module.exports = api; else root.SigaAttendanceModel = Object.freeze(api);
})(typeof window !== 'undefined' ? window : globalThis);
