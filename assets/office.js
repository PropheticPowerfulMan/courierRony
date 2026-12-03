/* Bureau personnel : stockage local indépendant, sans synchronisation serveur. */
(function (root) {
  'use strict';
  const KEY = 'siga_office_v1';
  const KINDS = ['tasks', 'events', 'notes'];
  const emptyDB = () => ({ version: 1, users: {} });
  const clone = value => JSON.parse(JSON.stringify(value));
  const validDate = value => /^\d{4}-\d{2}-\d{2}$/.test(value || '') && Number.isFinite(Date.parse(value + 'T00:00:00Z')) && new Date(value + 'T00:00:00Z').toISOString().slice(0, 10) === value;
  const clean = value => String(value ?? '').trim();
  function validateRecord(kind, input) {
    if (!KINDS.includes(kind)) return { ok: false, error: 'Rubrique inconnue.' };
    const title = clean(input.title);
    if (!title || title.length > 140) return { ok: false, key: 'title', error: 'Indiquez un titre de 1 à 140 caractères.' };
    if (kind === 'tasks') {
      if (input.due && !validDate(input.due)) return { ok: false, key: 'due', error: 'Indiquez une échéance valide.' };
      if (!['low', 'normal', 'high'].includes(input.priority)) return { ok: false, key: 'priority', error: 'Choisissez une priorité.' };
      if (!['todo', 'inprogress', 'done'].includes(input.status)) return { ok: false, key: 'status', error: 'Choisissez un état de tâche.' };
      return { ok: true, value: { title, due: input.due || '', priority: input.priority, status: input.status } };
    }
    if (kind === 'events') {
      if (!validDate(input.date)) return { ok: false, key: 'date', error: 'Indiquez une date valide pour ce rendez-vous.' };
      if (input.time && !/^([01]\d|2[0-3]):[0-5]\d$/.test(input.time)) return { ok: false, key: 'time', error: 'Indiquez une heure valide.' };
      if (clean(input.place).length > 180) return { ok: false, key: 'place', error: 'Limitez le lieu à 180 caractères.' };
      if (clean(input.note).length > 2000) return { ok: false, key: 'note', error: 'Limitez les précisions à 2 000 caractères.' };
      return { ok: true, value: { title, date: input.date, time: input.time || '', place: clean(input.place), note: clean(input.note) } };
    }
    if (!clean(input.body) || clean(input.body).length > 12000) return { ok: false, key: 'body', error: 'Écrivez une note de 1 à 12 000 caractères.' };
    return { ok: true, value: { title, body: clean(input.body), pinned: Boolean(input.pinned) } };
  }
  function normalizeDB(value) {
    if (!value || value.version !== 1 || !value.users || typeof value.users !== 'object' || Array.isArray(value.users)) return null;
    const result = emptyDB();
    for (const [userId, content] of Object.entries(value.users)) {
      if (!/^[a-zA-Z0-9_-]{1,64}$/.test(userId) || userId === '__proto__' || !content || typeof content !== 'object') return null;
      result.users[userId] = {};
      for (const kind of KINDS) {
        if (!Array.isArray(content[kind]) || content[kind].length > 1000) return null;
        const ids = new Set();
        result.users[userId][kind] = [];
        for (const record of content[kind]) {
          const checked = record && validateRecord(kind, record);
          if (!checked?.ok || typeof record.id !== 'string' || !/^[a-zA-Z0-9_-]{1,80}$/.test(record.id) || ids.has(record.id) || !Number.isFinite(record.createdAt) || !Number.isFinite(record.updatedAt)) return null;
          ids.add(record.id);
          result.users[userId][kind].push({ id: record.id, ...checked.value, createdAt: record.createdAt, updatedAt: record.updatedAt });
        }
      }
    }
    return result;
  }
  function createOfficeStore(storage, clock = Date.now) {
    let db = emptyDB(), readError = '', counter = 0, raw = null;
    function reload() {
      try {
        const observed = storage?.getItem(KEY) ?? null;
        const parsed = observed === null ? emptyDB() : normalizeDB(JSON.parse(observed));
        if (!parsed) throw Error('Invalid office data');
        db = parsed; raw = observed; readError = ''; return true;
      } catch (_) { readError = 'Les données du bureau n’ont pas pu être relues. Elles restent inchangées dans le navigateur.'; return false; }
    }
    reload();
    const getUser = id => clone(Object.hasOwn(db.users, id) ? db.users[id] : { tasks: [], events: [], notes: [] });
    function transact(id, mutate) {
      if (!/^[a-zA-Z0-9_-]{1,64}$/.test(id || '') || id === '__proto__') return { ok: false, error: 'Aucun compte actif pour cette opération.' };
      if (readError) return { ok: false, error: readError };
      try {
        if ((storage?.getItem(KEY) ?? null) !== raw) {
          reload();
          return { ok: false, error: readError || 'Le bureau a changé dans un autre onglet. Votre saisie reste ouverte ; relisez l’élément avant de réessayer.' };
        }
      } catch (_) { return { ok: false, error: 'Le stockage du bureau ne peut pas être relu. Votre saisie est conservée.' }; }
      const next = clone(db);
      if (!Object.hasOwn(next.users, id)) next.users[id] = { tasks: [], events: [], notes: [] };
      const result = mutate(next.users[id]);
      if (!result.ok) return result;
      const serialized = JSON.stringify(next);
      try {
        if (!storage?.setItem) throw Error('Storage unavailable');
        storage.setItem(KEY, serialized);
      } catch (_) { return { ok: false, error: 'Enregistrement impossible. Vérifiez le stockage du navigateur puis réessayez ; vos données précédentes sont conservées.' }; }
      db = next; raw = serialized;
      return result;
    }
    return {
      getUser, reload, getError: () => readError,
      upsert(id, kind, input, expectedVersion = input.updatedAt) {
        const checked = validateRecord(kind, input);
        if (!checked.ok) return checked;
        return transact(id, user => {
          const index = input.id ? user[kind].findIndex(record => record.id === input.id) : -1;
          if (input.id && index < 0) return { ok: false, error: 'Cet élément n’est plus disponible dans votre espace.' };
          if (index >= 0 && expectedVersion !== undefined && user[kind][index].updatedAt !== expectedVersion) return { ok: false, error: 'Cet élément du bureau a changé. Votre saisie est conservée ; fermez la fiche et rouvrez sa dernière version.' };
          if (index < 0 && user[kind].length >= 1000) return { ok: false, error: 'Cette rubrique contient déjà 1 000 éléments. Supprimez les éléments devenus inutiles.' };
          const existing = index < 0 ? null : user[kind][index], now = Math.max(clock(), (existing?.updatedAt || 0) + 1);
          let recordId = existing?.id;
          if (!recordId) do { recordId = 'o' + now.toString(36) + '-' + (++counter).toString(36); } while (user[kind].some(item => item.id === recordId));
          const record = { id: recordId, ...checked.value, createdAt: existing?.createdAt ?? now, updatedAt: now };
          if (index < 0) user[kind].unshift(record); else user[kind][index] = record;
          return { ok: true, value: clone(record) };
        });
      },
      remove(id, kind, recordId) {
        if (!KINDS.includes(kind)) return { ok: false, error: 'Rubrique inconnue.' };
        return transact(id, user => {
          const index = user[kind].findIndex(record => record.id === recordId);
          if (index < 0) return { ok: false, error: 'Cet élément n’est plus disponible.' };
          user[kind].splice(index, 1);
          return { ok: true };
        });
      }
    };
  }
  if (typeof module === 'object' && module.exports) module.exports = { KEY, validateRecord, normalizeDB, createOfficeStore };
  if (!root.document) return;
  let storage;
  try { storage = root.localStorage; } catch (_) {}
  const store = createOfficeStore(storage);
  const state = { tab: 'tasks', query: '', filter: 'all', bureau: '', month: new Date().getMonth(), year: new Date().getFullYear(), day: '' };
  let actorId = '', editing = null, baseline = '', dialogFocus = null;
  const $office = selector => document.querySelector(selector);
  const safe = value => typeof esc === 'function' ? esc(value) : String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));
  const symbol = name => typeof icon === 'function' ? icon(name, 19) : '';
  const actor = () => typeof U !== 'undefined' && U && (typeof sigaIsActiveUser !== 'function' || sigaIsActiveUser(U)) ? U : null;
  const today = () => { const date = new Date(); return [date.getFullYear(), String(date.getMonth() + 1).padStart(2, '0'), String(date.getDate()).padStart(2, '0')].join('-'); };
  const dateLabel = value => validDate(value) ? new Date(value + 'T12:00:00').toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' }) : 'Sans échéance';
  const tell = (message, options) => { if (typeof toast === 'function') toast(message, options); };
  const priorityLabels = { low: 'Basse', normal: 'Normale', high: 'Haute' };
  const statusLabels = { todo: 'À faire', inprogress: 'En cours', done: 'Terminée' };
  const roleLabels = { agent: 'Agent', sec: 'Secrétariat', hier: 'Supérieur hiérarchique', dir: 'Direction' };
  function refresh() { if (typeof V !== 'undefined' && V.screen === 'office' && typeof render === 'function') render(); }
  function selected(value, expected) { return value === expected ? ' selected' : ''; }
  function controls(kind, id, extra = '') { return `<div class="office-record-actions">${extra}<button class="office-icon-button" type="button" data-office-edit="${kind}" data-office-id="${safe(id)}" aria-label="Modifier" title="Modifier">${symbol('file')}<span>Modifier</span></button><button class="office-icon-button office-danger" type="button" data-office-delete="${kind}" data-office-id="${safe(id)}" aria-label="Supprimer" title="Supprimer"><span aria-hidden="true">×</span><span>Supprimer</span></button></div>`; }
  function blank(title, message) { return `<div class="office-empty">${symbol('file')}<h3>${title}</h3><p>${message}</p></div>`; }
  function taskResults(data) {
    const query = state.query.toLocaleLowerCase('fr-FR');
    const rank = { high: 0, normal: 1, low: 2 };
    const tasks = data.tasks.filter(record => (!query || record.title.toLocaleLowerCase('fr-FR').includes(query)) && (state.filter === 'all' || record.status === state.filter) && (!state.priority || state.priority === 'all' || record.priority === state.priority)).sort((a, b) => (a.status === 'done') - (b.status === 'done') || (a.due || '9999').localeCompare(b.due || '9999') || rank[a.priority] - rank[b.priority]);
    return `<div class="office-results-heading"><h3>Mes tâches</h3><span>${tasks.length} résultat(s)</span></div>${tasks.length ? `<div class="office-task-list">${tasks.map(task => `<article class="office-task ${task.status === 'done' ? 'is-done' : ''}"><button class="office-task-check" data-office-complete="${safe(task.id)}" type="button" aria-label="${task.status === 'done' ? 'Rouvrir' : 'Terminer'} la tâche : ${safe(task.title)}" aria-pressed="${task.status === 'done'}">${task.status === 'done' ? symbol('check') : '<span></span>'}</button><div class="office-task-content"><h4>${safe(task.title)}</h4><div class="office-record-meta"><span class="office-priority priority-${task.priority}">Priorité ${priorityLabels[task.priority].toLowerCase()}</span><span class="${task.due && task.due < today() && task.status !== 'done' ? 'office-overdue' : ''}">${task.due ? 'Échéance : ' + dateLabel(task.due) : 'Sans échéance'}</span></div></div>${controls('tasks', task.id, `<label class="office-status-control"><span class="sr-only">État de ${safe(task.title)}</span><select data-office-status="${safe(task.id)}">${Object.entries(statusLabels).map(([key, label]) => `<option value="${key}"${selected(task.status, key)}>${label}</option>`).join('')}</select></label>`)}</article>`).join('')}</div>` : blank('Aucune tâche dans cette vue', 'Ajoutez une tâche ou ajustez vos filtres pour préparer votre journée.')}`;
  }
  function calendarHTML(data) {
    const first = new Date(state.year, state.month, 1), offset = (first.getDay() + 6) % 7, total = new Date(state.year, state.month + 1, 0).getDate();
    const heading = first.toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' });
    const dateOf = day => `${state.year}-${String(state.month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    return `<div class="office-calendar"><div class="office-calendar-heading"><button type="button" class="office-icon-button" data-office-month="-1" aria-label="Mois précédent">‹</button><h3>${safe(heading)}</h3><button type="button" class="office-icon-button" data-office-month="1" aria-label="Mois suivant">›</button><button class="office-text-button" type="button" data-office-today>Aujourd’hui</button></div><div class="office-calendar-grid" aria-label="Calendrier du mois">${['Lun.', 'Mar.', 'Mer.', 'Jeu.', 'Ven.', 'Sam.', 'Dim.'].map(day => `<span class="office-weekday">${day}</span>`).join('')}${Array.from({ length: offset }, () => '<span class="office-calendar-empty" aria-hidden="true"></span>').join('')}${Array.from({ length: total }, (_, index) => { const day = index + 1, date = dateOf(day), count = data.events.filter(event => event.date === date).length; return `<button type="button" class="office-calendar-day ${date === today() ? 'is-today' : ''}" data-office-day="${date}" aria-label="${dateLabel(date)}, ${count} rendez-vous" aria-pressed="${state.day === date}" ${date === today() ? 'aria-current="date"' : ''}><span>${day}</span>${count ? `<small>${count}</small>` : ''}</button>`; }).join('')}</div></div>`;
  }
  function agendaResults(data) {
    const query = state.query.toLocaleLowerCase('fr-FR'), now = today(), weekEndDate = new Date(now + 'T12:00:00'); weekEndDate.setDate(weekEndDate.getDate() + 7);
    const weekEnd = [weekEndDate.getFullYear(), String(weekEndDate.getMonth() + 1).padStart(2, '0'), String(weekEndDate.getDate()).padStart(2, '0')].join('-');
    const events = data.events.filter(event => (!query || [event.title, event.place, event.note].join(' ').toLocaleLowerCase('fr-FR').includes(query)) && (!state.day || event.date === state.day) && (state.day || state.filter === 'all' || event.date >= now && (state.filter !== 'week' || event.date <= weekEnd))).sort((a, b) => a.date.localeCompare(b.date) || a.time.localeCompare(b.time));
    return `<div class="office-results-heading"><h3>${state.day ? dateLabel(state.day) : 'Rendez-vous personnels'}</h3><span>${events.length} résultat(s)</span>${state.day ? '<button type="button" class="office-text-button" data-office-clear-day>Retirer le filtre du jour</button>' : ''}</div>${events.length ? `<div class="office-agenda-list">${events.map(event => `<article class="office-agenda-entry"><div class="office-agenda-date"><b>${new Date(event.date + 'T12:00:00').getDate()}</b><span>${new Date(event.date + 'T12:00:00').toLocaleDateString('fr-FR', { month: 'short' })}</span><small>${event.time || 'Journée'}</small></div><div class="office-agenda-content"><h4>${safe(event.title)}</h4><p class="office-record-meta">${dateLabel(event.date)}${event.place ? ' · ' + safe(event.place) : ''}</p>${event.note ? `<p class="office-record-text">${safe(event.note)}</p>` : ''}</div>${controls('events', event.id)}</article>`).join('')}</div>` : blank('Aucun rendez-vous dans cette vue', 'Planifiez un rendez-vous personnel ou sélectionnez un autre jour du calendrier.')}`;
  }
  function noteResults(data) {
    const query = state.query.toLocaleLowerCase('fr-FR');
    const notes = data.notes.filter(note => (!query || [note.title, note.body].join(' ').toLocaleLowerCase('fr-FR').includes(query)) && (state.filter !== 'pinned' || note.pinned)).sort((a, b) => Number(b.pinned) - Number(a.pinned) || b.updatedAt - a.updatedAt);
    return `<div class="office-results-heading"><h3>Mes notes</h3><span>${notes.length} résultat(s)</span></div>${notes.length ? `<div class="office-notes-grid">${notes.map(note => `<article class="office-note"><div class="office-note-heading"><h4>${safe(note.title)}</h4><button class="office-pin ${note.pinned ? 'is-pinned' : ''}" data-office-pin="${safe(note.id)}" type="button" aria-pressed="${note.pinned}" aria-label="${note.pinned ? 'Désépingler' : 'Épingler'} : ${safe(note.title)}" title="${note.pinned ? 'Désépingler' : 'Épingler'}">${symbol('plus')}</button></div><p class="office-note-body">${safe(note.body)}</p><div class="office-note-footer"><small>Modifiée le ${new Date(note.updatedAt).toLocaleDateString('fr-FR')}</small>${note.pinned ? '<span class="office-pin-label">Épinglée</span>' : ''}</div>${controls('notes', note.id)}</article>`).join('')}</div>` : blank('Votre espace de notes est prêt', 'Conservez vos repères et épinglez les notes utiles au quotidien.')}`;
  }
  function directoryResults() {
    const query = state.query.toLocaleLowerCase('fr-FR');
    const contacts = (typeof USERS !== 'undefined' ? USERS : []).filter(person => (typeof sigaIsActiveUser !== 'function' || sigaIsActiveUser(person)) && (state.filter === 'all' || person.role === state.filter) && (!state.bureau || person.prof?.bureau === state.bureau) && (!query || [person.name, roleLabels[person.role], person.prof?.bureau, person.prof?.division].filter(Boolean).join(' ').toLocaleLowerCase('fr-FR').includes(query))).sort((a, b) => a.name.localeCompare(b.name, 'fr'));
    return `<div class="office-results-heading"><h3>Annuaire de démonstration</h3><button class="btn alt" type="button" data-branch-guide>◈ Atlas des services</button><span>${contacts.length} contact(s)</span></div><p class="office-directory-notice">Ces contacts sont les comptes fictifs déjà présents dans SIGA.</p>${contacts.length ? `<div class="office-directory-grid">${contacts.map(person => `<article class="office-contact branch-panel" ${globalThis.SigaBranches?.attributes(person.prof||{})||''}><span class="office-contact-avatar" aria-hidden="true">${safe(person.name.replace(/^(Mr|Mme|Dr)\s+/, '').split(' ').slice(0, 2).map(name => name[0]).join(''))}</span><div class="office-contact-content"><h4>${safe(person.name)}</h4><span class="office-role">${safe(roleLabels[person.role] || person.role)}</span>${globalThis.SigaBranches?.badge(person.prof||{}, {compact:true})||''}<p>${safe(person.prof?.bureau || 'Bureau non renseigné')}${person.prof?.division ? '<br>' + safe(person.prof.division) : ''}</p>${person.prof?.tel ? `<div class="office-contact-phone"><a href="tel:${safe(person.prof.tel.replace(/[^\d+]/g, ''))}">${safe(person.prof.tel)}</a><button type="button" class="office-text-button" data-office-copy="${safe(person.id)}" aria-label="Copier le téléphone de ${safe(person.name)}">Copier</button></div>` : '<small>Téléphone non renseigné</small>'}</div></article>`).join('')}</div>` : blank('Aucun contact trouvé', 'Ajustez le nom, le rôle ou le bureau recherché.')}`;
  }
  function resultsHTML(data) { return state.tab === 'tasks' ? taskResults(data) : state.tab === 'events' ? agendaResults(data) : state.tab === 'notes' ? noteResults(data) : directoryResults(); }
  function toolbarHTML() {
    const kinds = { tasks: 'tâches', events: 'rendez-vous', notes: 'notes', directory: 'contacts' };
    let options = '';
    if (state.tab === 'tasks') options = `<label>État<select data-office-filter><option value="all">Tous les états</option>${Object.entries(statusLabels).map(([value, label]) => `<option value="${value}"${selected(state.filter, value)}>${label}</option>`).join('')}</select></label><label>Priorité<select data-office-priority><option value="all">Toutes</option>${Object.entries(priorityLabels).map(([value, label]) => `<option value="${value}"${selected(state.priority, value)}>${label}</option>`).join('')}</select></label>`;
    if (state.tab === 'events') options = `<label>Période<select data-office-filter><option value="all"${selected(state.filter, 'all')}>Toutes les dates</option><option value="upcoming"${selected(state.filter, 'upcoming')}>À venir</option><option value="week"${selected(state.filter, 'week')}>Les 7 prochains jours</option></select></label>`;
    if (state.tab === 'notes') options = `<label>Affichage<select data-office-filter><option value="all">Toutes les notes</option><option value="pinned"${selected(state.filter, 'pinned')}>Notes épinglées</option></select></label>`;
    if (state.tab === 'directory') {
      const bureaux = [...new Set((typeof USERS !== 'undefined' ? USERS : []).filter(person => typeof sigaIsActiveUser !== 'function' || sigaIsActiveUser(person)).map(person => person.prof?.bureau).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'fr'));
      options = `<label>Rôle<select data-office-filter><option value="all">Tous les rôles</option>${Object.entries(roleLabels).map(([value, label]) => `<option value="${value}"${selected(state.filter, value)}>${label}</option>`).join('')}</select></label><label>Bureau<select data-office-bureau><option value="">Tous les bureaux</option>${bureaux.map(bureau => `<option${selected(state.bureau, bureau)}>${safe(bureau)}</option>`).join('')}</select></label>`;
    }
    return `<div class="office-toolbar"><label class="office-search">Rechercher dans les ${kinds[state.tab]}<input type="search" data-office-search value="${safe(state.query)}" placeholder="Un mot-clé, un nom…" autocomplete="off"></label>${options}</div>`;
  }
  function renderOffice() {
    const user = actor();
    if (!user) return '';
    if (actorId !== user.id) { actorId = user.id; state.tab = 'tasks'; state.query = ''; state.filter = 'all'; state.priority = 'all'; state.bureau = ''; state.day = ''; }
    const data = store.getUser(user.id), now = today(), end = new Date(now + 'T12:00:00'); end.setDate(end.getDate() + 7);
    const endDate = [end.getFullYear(), String(end.getMonth() + 1).padStart(2, '0'), String(end.getDate()).padStart(2, '0')].join('-');
    const counts = { tasks: data.tasks.filter(task => task.status !== 'done').length, events: data.events.filter(event => event.date >= now && event.date <= endDate).length, notes: data.notes.length };
    return `<section class="page office-page" id="office-root"><div class="office-heading"><div><p class="eyebrow">BUREAU & COORDINATION</p><h2 tabindex="-1">Organisation du bureau</h2><p>Préparez votre journée, vos rendez-vous et vos repères de travail.</p></div><span class="office-local-badge">Espace personnel · données locales</span></div>${store.getError() ? `<p class="office-error" role="alert">${safe(store.getError())}</p>` : ''}<div class="office-kpis"><div><span>${symbol('check')} Tâches ouvertes</span><b>${counts.tasks}</b><small>À faire ou en cours</small></div><div><span>${symbol('calendar')} Rendez-vous à venir</span><b>${counts.events}</b><small>Dans les 7 prochains jours</small></div><div><span>${symbol('file')} Notes personnelles</span><b>${counts.notes}</b><small>${data.notes.filter(note => note.pinned).length} épinglée(s)</small></div></div><div class="office-section-bar"><div class="office-tabs" aria-label="Rubriques du bureau">${[['tasks', 'Tâches', 'check'], ['events', 'Agenda', 'calendar'], ['notes', 'Notes', 'file'], ['directory', 'Annuaire', 'user']].map(([key, label, pictogram]) => `<button type="button" class="${state.tab === key ? 'active' : ''}" data-office-tab="${key}" aria-pressed="${state.tab === key}">${symbol(pictogram)} ${label}</button>`).join('')}</div>${state.tab !== 'directory' ? `<button class="btn" type="button" data-office-new="${state.tab}">${symbol('plus')} ${state.tab === 'tasks' ? 'Nouvelle tâche' : state.tab === 'events' ? 'Nouveau rendez-vous' : 'Nouvelle note'}</button>` : ''}</div>${toolbarHTML()}${state.tab === 'events' ? calendarHTML(data) : ''}<div id="office-results">${resultsHTML(data)}</div><p class="office-storage-note">Vos tâches, rendez-vous et notes restent propres à votre compte de démonstration dans ce navigateur. Ils ne sont pas partagés entre appareils.</p></section>`;
  }
  function formValues() {
    const form = $office('#office-form');
    if (!form) return {};
    const value = name => form.elements.namedItem(name)?.value || '';
    return editing?.kind === 'tasks' ? { title: value('title'), due: value('due'), priority: value('priority'), status: value('status') } : editing?.kind === 'events' ? { title: value('title'), date: value('date'), time: value('time'), place: value('place'), note: value('note') } : { title: value('title'), body: value('body'), pinned: Boolean(form.elements.namedItem('pinned')?.checked) };
  }
  function hasUnsaved() { return Boolean($office('#office-dialog')?.open && editing && JSON.stringify(formValues()) !== baseline); }
  function close(force = false) {
    const dialog = $office('#office-dialog');
    if (!dialog?.open) return true;
    if (!force && hasUnsaved() && !root.confirm('Abandonner les modifications de cet élément du bureau ?')) return false;
    editing = null; baseline = '';
    dialog.close();
    return true;
  }
  function field(name, label, type, value, attributes = '') { return `<label for="office-${name}">${label}<input id="office-${name}" name="${name}" type="${type}" value="${safe(value)}" ${attributes}></label>`; }
  function openEditor(kind, id) {
    const user = actor();
    if (!user || !KINDS.includes(kind) || !close()) return;
    const record = id ? store.getUser(user.id)[kind].find(item => item.id === id) : null;
    if (id && !record) return tell('Cet élément n’est plus disponible.');
    const value = record || { title: '', due: '', priority: 'normal', status: 'todo', date: state.day || today(), time: '', place: '', note: '', body: '', pinned: false };
    editing = { kind, id: id || '', owner: user.id, version: record?.updatedAt ?? null };
    let dialog = $office('#office-dialog');
    if (!dialog) {
      dialog = document.createElement('dialog'); dialog.id = 'office-dialog'; dialog.className = 'office-dialog'; dialog.setAttribute('aria-labelledby', 'office-dialog-title');
      document.body.append(dialog);
      dialog.addEventListener('cancel', event => { event.preventDefault(); close(); });
      dialog.addEventListener('close', () => { if (dialogFocus?.isConnected) dialogFocus.focus(); else $office('#office-root h2')?.focus({ preventScroll: true }); });
      dialog.addEventListener('click', event => { if (event.target !== dialog) return; const box = dialog.getBoundingClientRect(); if (event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom) close(); });
    }
    const titles = { tasks: ['Nouvelle tâche', 'Modifier la tâche'], events: ['Nouveau rendez-vous', 'Modifier le rendez-vous'], notes: ['Nouvelle note', 'Modifier la note'] };
    let details = '';
    if (kind === 'tasks') details = `<div class="office-form-two">${field('due', 'Échéance (facultatif)', 'date', value.due)}<label for="office-priority">Priorité<select id="office-priority" name="priority">${Object.entries(priorityLabels).map(([key, label]) => `<option value="${key}"${selected(value.priority, key)}>${label}</option>`).join('')}</select></label></div><label for="office-status">État<select id="office-status" name="status">${Object.entries(statusLabels).map(([key, label]) => `<option value="${key}"${selected(value.status, key)}>${label}</option>`).join('')}</select></label>`;
    if (kind === 'events') details = `<div class="office-form-two">${field('date', 'Date', 'date', value.date, 'required')}${field('time', 'Heure (facultatif)', 'time', value.time)}</div>${field('place', 'Lieu (facultatif)', 'text', value.place, 'maxlength="180"')}<label for="office-note">Précisions (facultatif)<textarea id="office-note" name="note" maxlength="2000" rows="4">${safe(value.note)}</textarea></label>`;
    if (kind === 'notes') details = `<label for="office-body">Contenu<textarea id="office-body" name="body" maxlength="12000" rows="8" required>${safe(value.body)}</textarea></label><label class="office-checkbox"><input name="pinned" type="checkbox"${value.pinned ? ' checked' : ''}> Épingler cette note</label>`;
    dialog.innerHTML = `<form id="office-form" novalidate><div class="office-dialog-heading"><p class="eyebrow">MON BUREAU</p><button class="office-icon-button" type="button" data-office-close aria-label="Fermer la fenêtre">×</button></div><h2 id="office-dialog-title">${titles[kind][record ? 1 : 0]}</h2><p class="office-dialog-description">Cet élément reste personnel à votre compte dans ce navigateur.</p>${field('title', 'Titre', 'text', value.title, 'required maxlength="140" autocomplete="off"')}${details}<p class="office-error" id="office-form-error" role="alert"></p><div class="office-dialog-actions"><button class="btn alt" data-office-close type="button">Annuler</button><button class="btn" type="submit">Enregistrer</button></div></form>`;
    dialogFocus = document.activeElement;
    baseline = JSON.stringify(formValues());
    if (typeof dialog.showModal !== 'function') { editing = null; return tell('Votre navigateur ne prend pas en charge cet éditeur. Utilisez une version récente.'); }
    dialog.showModal(); $office('#office-title')?.focus();
  }
  function resultUpdate() { const user = actor(), results = $office('#office-results'); if (user && results) results.innerHTML = resultsHTML(store.getUser(user.id)); document.querySelectorAll('[data-office-day]').forEach(button => button.setAttribute('aria-pressed', String(button.dataset.officeDay === state.day))); }
  document.addEventListener('submit', event => {
    if (event.target.id !== 'office-form') return;
    event.preventDefault();
    const user = actor(), error = $office('#office-form-error');
    if (!user || !editing || user.id !== editing.owner) { error.textContent = 'Le compte actif a changé. Fermez cette fenêtre puis réessayez.'; tell(error.textContent, { kind: 'error', title: 'Enregistrement non effectué' }); return; }
    const result = store.upsert(user.id, editing.kind, { ...formValues(), id: editing.id }, editing.version);
    if (!result.ok) { error.textContent = result.error; const target = result.key && event.target.elements.namedItem(result.key); if (target) { target.setAttribute('aria-invalid', 'true'); target.focus(); } tell(result.error, { kind: 'error', title: 'Enregistrement non effectué', returnFocus: target || document.activeElement }); return; }
    close(true); refresh(); tell('Élément enregistré dans votre bureau.');
  });
  document.addEventListener('click', async event => {
    const button = event.target.closest('button');
    if (!button) return;
    const data = button.dataset, user = actor();
    if (button.hasAttribute('data-office-close')) return close();
    if (!user || !$office('#office-root')) return;
    if (data.officeTab) {
      if (!['tasks', 'events', 'notes', 'directory'].includes(data.officeTab)) return;
      state.tab = data.officeTab; state.query = ''; state.filter = state.tab === 'events' ? 'upcoming' : 'all'; state.priority = 'all'; state.bureau = ''; state.day = ''; refresh(); return;
    }
    if (data.officeNew) return openEditor(data.officeNew);
    if (data.officeEdit) return openEditor(data.officeEdit, data.officeId);
    if (data.officeDelete) {
      const label = data.officeDelete === 'tasks' ? 'cette tâche' : data.officeDelete === 'events' ? 'ce rendez-vous' : 'cette note';
      if (!root.confirm(`Supprimer ${label} de votre bureau personnel ?`)) return;
      const result = store.remove(user.id, data.officeDelete, data.officeId);
      if (!result.ok) { refresh(); return tell(result.error); }
      refresh(); return tell('Élément supprimé de votre bureau.');
    }
    if (data.officeComplete) {
      const task = store.getUser(user.id).tasks.find(item => item.id === data.officeComplete);
      if (!task) return;
      const result = store.upsert(user.id, 'tasks', { ...task, status: task.status === 'done' ? 'todo' : 'done' });
      if (!result.ok) { refresh(); return tell(result.error); }
      refresh(); return tell(task.status === 'done' ? 'Tâche rouverte.' : 'Tâche terminée.', { kind: 'success' });
    }
    if (data.officePin) {
      const note = store.getUser(user.id).notes.find(item => item.id === data.officePin);
      if (!note) return;
      const result = store.upsert(user.id, 'notes', { ...note, pinned: !note.pinned });
      if (!result.ok) { refresh(); return tell(result.error); }
      refresh(); return tell(note.pinned ? 'Note désépinglée.' : 'Note épinglée.', { kind: 'success' });
    }
    if (data.officeDay) { state.day = data.officeDay; state.filter = 'all'; refresh(); return; }
    if (data.officeMonth) { const month = new Date(state.year, state.month + Number(data.officeMonth), 1); state.year = month.getFullYear(); state.month = month.getMonth(); state.day = ''; refresh(); return; }
    if (button.hasAttribute('data-office-today')) { const now = new Date(); state.year = now.getFullYear(); state.month = now.getMonth(); state.day = today(); state.filter = 'all'; refresh(); return; }
    if (button.hasAttribute('data-office-clear-day')) { state.day = ''; refresh(); return; }
    if (data.officeCopy) {
      const contact = (typeof USERS !== 'undefined' ? USERS : []).find(item => item.id === data.officeCopy && (typeof sigaIsActiveUser !== 'function' || sigaIsActiveUser(item)));
      if (!contact?.prof?.tel) return;
      try { await navigator.clipboard.writeText(contact.prof.tel); tell('Téléphone copié.'); } catch (_) { tell('Copie indisponible. Vous pouvez sélectionner le téléphone dans l’annuaire.'); }
    }
  });
  document.addEventListener('input', event => {
    if (event.target.closest('#office-form')) event.target.removeAttribute('aria-invalid');
    if (event.target.hasAttribute('data-office-search')) { state.query = event.target.value; resultUpdate(); }
  });
  document.addEventListener('change', event => {
    const target = event.target, user = actor();
    if (!user) return;
    if (target.hasAttribute('data-office-filter')) { state.filter = target.value; state.day = ''; resultUpdate(); }
    else if (target.hasAttribute('data-office-priority')) { state.priority = target.value; resultUpdate(); }
    else if (target.hasAttribute('data-office-bureau')) { state.bureau = target.value; resultUpdate(); }
    else if (target.dataset.officeStatus) {
      const task = store.getUser(user.id).tasks.find(item => item.id === target.dataset.officeStatus);
      if (!task) return;
      const result = store.upsert(user.id, 'tasks', { ...task, status: target.value });
      if (!result.ok) tell(result.error);
      refresh();
    }
  });
  root.addEventListener('storage', event => {
    if (event.key !== KEY && event.key !== null) return;
    store.reload();
    if (hasUnsaved()) tell('Le bureau a changé dans un autre onglet. Votre saisie reste ouverte.'); else refresh();
  });
  const recoveryLimits = { title: 400, due: 24, priority: 24, status: 24, date: 24, time: 24, place: 600, note: 6000, body: 20000 };
  function captureDraft() {
    const user = typeof U !== 'undefined' ? U : null, dialog = $office('#office-dialog');
    if (!user || !dialog?.open || !editing || editing.owner !== user.id) return null;
    const active = document.activeElement, focus = active && dialog.contains(active) && Object.hasOwn(recoveryLimits, active.name) ? { name: active.name, start: active.selectionStart, end: active.selectionEnd } : null;
    return { version: 1, userId: user.id, context: clone(editing), fields: formValues(), baseline, state: clone(state), focus, scrollTop: dialog.scrollTop || 0 };
  }
  function restoreDraft(snapshot) {
    const user = actor(), fail = message => ({ ok: false, message });
    if (!user || !snapshot || snapshot.version !== 1 || snapshot.userId !== user.id || !snapshot.context || snapshot.context.owner !== user.id || !KINDS.includes(snapshot.context.kind)) return fail('Le brouillon du bureau n’appartient pas au compte actif.');
    const { kind, id, version } = snapshot.context;
    if (typeof id !== 'string' || id && !/^[a-z0-9_-]{1,80}$/i.test(id) || !snapshot.fields || typeof snapshot.fields !== 'object' || Array.isArray(snapshot.fields) || typeof snapshot.baseline !== 'string' || snapshot.baseline.length > 40000) return fail('Le brouillon du bureau n’est pas valide.');
    const allowed = kind === 'tasks' ? ['title', 'due', 'priority', 'status'] : kind === 'events' ? ['title', 'date', 'time', 'place', 'note'] : ['title', 'body', 'pinned'];
    for (const [name, value] of Object.entries(snapshot.fields)) {
      if (!allowed.includes(name) || (name === 'pinned' ? typeof value !== 'boolean' : typeof value !== 'string' || value.length > recoveryLimits[name])) return fail('Un champ du brouillon du bureau n’est pas valide.');
    }
    const record = id ? store.getUser(user.id)[kind].find(item => item.id === id) : null;
    if (id && (!record || record.updatedAt !== version)) return fail('Cet élément du bureau a changé. Votre brouillon reste sauvegardé pour export.');
    if ($office('#office-dialog')?.open && editing?.owner === user.id && editing.kind === kind && editing.id === id && JSON.stringify(formValues()) === JSON.stringify(snapshot.fields)) return { ok: true };
    if (hasUnsaved()) return fail('Une autre saisie du bureau est ouverte. Elle est conservée.');
    const saved = snapshot.state;
    if (saved && typeof saved === 'object' && !Array.isArray(saved)) {
      if (['tasks', 'events', 'notes', 'directory'].includes(saved.tab)) state.tab = saved.tab;
      for (const key of ['query', 'filter', 'priority', 'bureau', 'day']) if (typeof saved[key] === 'string' && saved[key].length <= 500) state[key] = saved[key];
      if (Number.isInteger(saved.year) && saved.year >= 1900 && saved.year <= 2200) state.year = saved.year;
      if (Number.isInteger(saved.month) && saved.month >= 0 && saved.month < 12) state.month = saved.month;
      actorId = user.id;
    }
    close(true); refresh(); openEditor(kind, id || undefined);
    const form = $office('#office-form'), dialog = $office('#office-dialog');
    if (!form || !dialog?.open) return fail('Le formulaire du bureau n’a pas pu être rouvert.');
    for (const [name, value] of Object.entries(snapshot.fields)) {
      const field = form.elements.namedItem(name);
      if (!field || ['password', 'file'].includes(field.type)) return fail('La structure du formulaire a changé. La sauvegarde est conservée.');
      if (name === 'pinned') field.checked = value; else { field.value = value; if (field.value !== value) return fail('Un champ ne peut plus être affiché tel quel. La sauvegarde est conservée.'); }
    }
    baseline = snapshot.baseline;
    dialog.scrollTop = Number.isFinite(snapshot.scrollTop) ? Math.max(0, snapshot.scrollTop) : 0;
    if (snapshot.focus && typeof snapshot.focus.name === 'string') {
      const field = form.elements.namedItem(snapshot.focus.name); field?.focus({ preventScroll: true });
      try { if (Number.isInteger(snapshot.focus.start) && Number.isInteger(snapshot.focus.end)) field?.setSelectionRange(snapshot.focus.start, snapshot.focus.end); } catch (_) {}
    }
    return { ok: true };
  }
  function getWorkItems() {
    const user = actor();
    if (!user || user.active === false || !['agent', 'sec', 'hier', 'dir'].includes(user.role) || typeof sigaActiveSession === 'function' && !sigaActiveSession()) return [];
    const data = store.getUser(user.id), date = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Kinshasa', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
    return [
      ...data.tasks.filter(item => item.status !== 'done').map(item => ({ id: 'task:' + item.id, title: item.title, due: item.due, status: statusLabels[item.status], priority: item.priority, done: false, owner: user.id })),
      ...data.events.filter(item => item.date >= date).map(item => ({ id: 'event:' + item.id, title: item.title, due: item.date, status: 'Rendez-vous personnel', priority: 'normal', done: false, kind: 'event', owner: user.id }))
    ];
  }
  root.CourierOffice = Object.freeze({ render: renderOffice, hasUnsaved, close, captureDraft, restoreDraft, getWorkItems, afterRender() {} });
})(typeof window === 'object' ? window : globalThis);
