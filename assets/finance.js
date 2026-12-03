/* Frais de fonctionnement de démonstration. Montants stockés en centimes, devises séparées. */
(function () {
  'use strict';
  const KEY = 'siga_finance_v1';
  const CURRENCIES = ['CDF', 'USD'];
  const CATEGORIES = ['Fournitures', 'Transport', 'Communication', 'Maintenance', 'Énergie', 'Entretien', 'Autre'];
  const STATUS = { brouillon: 'Brouillon', a_valider: 'À valider', valide: 'Validée', paye: 'Payée · simulation' };
  const MAX_AMOUNT = 999999999999;
  const ACCESS_MESSAGE = 'Accès réservé au secrétariat, à la hiérarchie et à la direction.';
  const copy = value => JSON.parse(JSON.stringify(value));
  const text = (value, length = 200) => String(value ?? '').trim().slice(0, length);
  const dateValid = value => { if (typeof value !== 'string' || !/^(19|20|21)\d{2}-\d{2}-\d{2}$/.test(value)) return false; const date = new Date(value + 'T12:00:00Z'); return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value; };
  const monthValid = value => typeof value === 'string' && /^(19|20|21)\d{2}-(0[1-9]|1[0-2])$/.test(value);
  function parseMoney(value) {
    const raw = String(value ?? '').trim();
    if (!/^\d{1,12}(?:[.,]\d{1,2})?$/.test(raw)) throw Error('Indiquez un montant positif avec au plus deux décimales.');
    const [whole, decimal = ''] = raw.replace(',', '.').split('.');
    const amount = Number(whole) * 100 + Number(decimal.padEnd(2, '0'));
    if (!Number.isSafeInteger(amount) || amount <= 0 || amount > MAX_AMOUNT) throw Error('Le montant doit être positif et inférieur à 10 milliards.');
    return amount;
  }
  const canAccess = user => Boolean(user && ['hier', 'sec', 'dir'].includes(user.role));
  const globalAccess = user => Boolean(user && ['sec', 'dir'].includes(user.role));
  const userBureau = user => text(user?.prof?.bureau, 250);
  const canSee = (user, record) => Boolean(canAccess(user) && record && (globalAccess(user) || (userBureau(user) && record.bureau === userBureau(user))));
  const canBudget = user => Boolean(user && ['sec', 'dir'].includes(user.role));
  const canEdit = (user, record) => Boolean(record && record.status === 'brouillon' && canSee(user, record) && (globalAccess(user) || record.owner === user.id));
  function amounts(state, { month, bureau = '', currency }) {
    const matches = item => item.currency === currency && (!bureau || item.bureau === bureau);
    const allocated = state.budgets.filter(item => item.month === month && matches(item)).reduce((sum, item) => sum + item.amount, 0);
    const expenses = state.expenses.filter(item => item.date.slice(0, 7) === month && matches(item));
    const paid = expenses.filter(item => item.status === 'paye').reduce((sum, item) => sum + item.amount, 0);
    const committed = expenses.filter(item => item.status === 'valide').reduce((sum, item) => sum + item.amount, 0);
    return { allocated, paid, committed, available: allocated - paid - committed };
  }
  function getSummary(state, user, { month, bureau = '' } = {}) {
    if (!canAccess(user) || !monthValid(month)) return null;
    const scope = globalAccess(user) ? bureau : userBureau(user);
    const allowed = { budgets: state.budgets.filter(item => canSee(user, item)), expenses: state.expenses.filter(item => canSee(user, item)) };
    return Object.fromEntries(CURRENCIES.map(currency => [currency, amounts(allowed, { month, bureau: scope, currency })]));
  }
  function normalize(value, bureaus, userIds) {
    if (!value || value.version !== 1 || !Array.isArray(value.budgets) || !Array.isArray(value.expenses) || value.budgets.length > 1200 || value.expenses.length > 2000) return null;
    const ids = new Set(), tuples = new Set();
    const base = record => record && typeof record.id === 'string' && /^[a-z0-9_-]{1,80}$/i.test(record.id) && !ids.has(record.id) && bureaus.includes(record.bureau) && CURRENCIES.includes(record.currency) && Number.isSafeInteger(record.amount) && record.amount > 0 && record.amount <= MAX_AMOUNT;
    const result = { version: 1, budgets: [], expenses: [] };
    for (const item of value.budgets) {
      if (!base(item) || !monthValid(item.month)) return null;
      const tuple = [item.month, item.bureau, item.currency].join('|');
      if (tuples.has(tuple)) return null;
      tuples.add(tuple); ids.add(item.id);
      result.budgets.push({ id: item.id, bureau: item.bureau, month: item.month, currency: item.currency, amount: item.amount, updatedAt: Number.isFinite(item.updatedAt) ? item.updatedAt : 0 });
    }
    for (const item of value.expenses) {
      if (!base(item) || !dateValid(item.date) || !Object.hasOwn(STATUS, item.status) || !CATEGORIES.includes(item.category) || !userIds.includes(item.owner) || !text(item.description) || !Array.isArray(item.log) || item.log.length > 300) return null;
      if (item.log.some(entry => !entry || !Number.isFinite(entry.at) || typeof entry.action !== 'string' || typeof entry.by !== 'string')) return null;
      ids.add(item.id);
      result.expenses.push({ id: item.id, ref: text(item.ref, 80) || item.id, bureau: item.bureau, currency: item.currency, amount: item.amount, date: item.date, owner: item.owner, category: item.category, status: item.status, description: text(item.description, 300), vendor: text(item.vendor), receipt: text(item.receipt), note: text(item.note, 1500), updatedAt: Number.isFinite(item.updatedAt) ? item.updatedAt : 0, log: item.log.map(entry => ({ at: entry.at, by: text(entry.by), action: text(entry.action), note: text(entry.note, 1000) })) });
    }
    return result;
  }
  const newId = prefix => prefix + '-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 9);
  function audit(record, user, action, note = '') {
    record.updatedAt = Math.max(Date.now(), (record.updatedAt || 0) + 1);
    record.log.push({ at: record.updatedAt, by: user.name || user.id, action, note: text(note, 1000) });
  }
  function saveBudget(state, user, input, bureaus, id) {
    if (!canBudget(user)) throw Error('Seuls le secrétariat et la direction peuvent gérer les budgets.');
    const bureau = text(input.bureau, 250), month = text(input.month), currency = text(input.currency), amount = parseMoney(input.amount);
    if (!bureaus.includes(bureau) || !monthValid(month) || !CURRENCIES.includes(currency)) throw Error('Vérifiez le bureau, le mois et la devise du budget.');
    const existing = id ? state.budgets.find(item => item.id === id) : null;
    if (id && !existing) throw Error('Ce budget n’existe plus.');
    if (state.budgets.some(item => item.id !== id && item.bureau === bureau && item.month === month && item.currency === currency)) throw Error('Un budget existe déjà pour ce bureau, ce mois et cette devise. Modifiez-le.');
    if (existing) {
      const used = amounts(state, existing).paid + amounts(state, existing).committed;
      if (used && (existing.bureau !== bureau || existing.month !== month || existing.currency !== currency)) throw Error('Un budget engagé ne peut plus changer de bureau, de mois ou de devise.');
      if (amount < used) throw Error('Le budget ne peut pas être inférieur aux montants déjà engagés et payés.');
    }
    const budget = { id: existing?.id || newId('b'), bureau, month, currency, amount, updatedAt: Math.max(Date.now(), (existing?.updatedAt || 0) + 1) };
    if (existing) state.budgets[state.budgets.indexOf(existing)] = budget;
    else state.budgets.push(budget);
    return budget;
  }
  function deleteBudget(state, user, id) {
    if (!canBudget(user)) throw Error('Vous ne pouvez pas supprimer ce budget.');
    const budget = state.budgets.find(item => item.id === id);
    if (!budget) throw Error('Ce budget n’existe plus.');
    const used = amounts(state, budget);
    if (used.paid || used.committed) throw Error('Ce budget est lié à des dépenses validées ou payées. Il doit être conservé.');
    state.budgets = state.budgets.filter(item => item.id !== id);
  }
  function saveExpense(state, user, input, bureaus, id) {
    if (!canAccess(user)) throw Error(ACCESS_MESSAGE);
    const existing = id ? state.expenses.find(item => item.id === id) : null;
    if (id && !canEdit(user, existing)) throw Error('Seuls les brouillons autorisés peuvent être modifiés.');
    const bureau = globalAccess(user) ? text(input.bureau, 250) : userBureau(user);
    const date = text(input.date), currency = text(input.currency), category = text(input.category), description = text(input.description, 300), amount = parseMoney(input.amount);
    if (!bureaus.includes(bureau)) throw Error('Votre compte doit être associé à un bureau valide.');
    if (!dateValid(date)) throw Error('Indiquez une date de dépense valide.');
    if (!CURRENCIES.includes(currency) || !CATEGORIES.includes(category) || !description) throw Error('Renseignez l’objet, la catégorie et la devise de la dépense.');
    const expense = existing || { id: newId('f'), owner: user.id, status: 'brouillon', log: [] };
    Object.assign(expense, { bureau, date, currency, category, description, amount, vendor: text(input.vendor), receipt: text(input.receipt), note: text(input.note, 1500) });
    if (!expense.ref) expense.ref = 'FR/' + date.slice(0, 7).replace('-', '') + '/' + expense.id.slice(-5).toUpperCase();
    audit(expense, user, existing ? 'Brouillon modifié' : 'Dépense créée');
    if (!existing) state.expenses.unshift(expense);
    return expense;
  }
  function transition(state, user, id, action, remark = '') {
    const expense = state.expenses.find(item => item.id === id);
    if (!expense || !canSee(user, expense)) throw Error('Cette dépense n’est pas accessible.');
    if (action === 'submit') {
      if (!canEdit(user, expense)) throw Error('Ce brouillon ne peut pas être soumis par votre compte.');
      expense.status = 'a_valider'; audit(expense, user, 'Soumise à la direction');
    } else if (action === 'approve') {
      if (user.role !== 'dir' || expense.status !== 'a_valider') throw Error('Seule la direction peut valider une dépense en attente.');
      const available = amounts(state, { month: expense.date.slice(0, 7), bureau: expense.bureau, currency: expense.currency }).available;
      if (expense.amount > available) throw Error('Le budget disponible de ce bureau, de ce mois et de cette devise est insuffisant.');
      expense.status = 'valide'; audit(expense, user, 'Dépense validée · engagement budgétaire', remark);
    } else if (action === 'return') {
      if (user.role !== 'dir' || expense.status !== 'a_valider' || !text(remark)) throw Error('La direction doit indiquer une remarque pour renvoyer une dépense.');
      expense.status = 'brouillon'; audit(expense, user, 'Renvoyée en brouillon', remark);
    } else if (action === 'pay') {
      if (user.role !== 'sec' || expense.status !== 'valide') throw Error('Le secrétariat peut simuler le paiement après validation uniquement.');
      expense.status = 'paye'; audit(expense, user, 'Paiement enregistré · simulation', remark);
    } else throw Error('Action de validation inconnue.');
    return expense;
  }
  function deleteExpense(state, user, id) {
    const expense = state.expenses.find(item => item.id === id);
    if (!canEdit(user, expense)) throw Error('Seul un brouillon autorisé peut être supprimé.');
    state.expenses = state.expenses.filter(item => item.id !== id);
  }
  function createStore(storage, seed, bureaus, userIds) {
    let issue = '', data = copy(seed), raw = null;
    function reload() {
      let observed;
      try { observed = storage.getItem(KEY) ?? null; }
      catch { issue = 'Le stockage financier local est indisponible. La dernière vue reste consultable ; aucune écriture n’est autorisée.'; return false; }
      try {
        const parsed = observed === null ? copy(seed) : normalize(JSON.parse(observed), bureaus, userIds);
        if (!parsed) throw Error('Invalid finance data');
        data = parsed; raw = observed; issue = ''; return true;
      } catch { issue = 'Les données financières locales sont invalides. La dernière vue reste consultable ; le contenu original est conservé et aucune écriture n’est autorisée.'; return false; }
    }
    reload();
    return { read: () => data, issue: () => issue, reload, transact(operation) {
      try {
        if (issue) throw Error(issue);
        let observed;
        try { observed = storage.getItem(KEY) ?? null; }
        catch { throw Error('Le stockage financier ne peut pas être relu. Votre saisie est conservée.'); }
        if (observed !== raw) {
          reload();
          throw Error(issue || 'Le registre financier a changé dans un autre onglet. Votre saisie reste ouverte ; relisez la fiche avant de réessayer.');
        }
        const candidate = copy(data);
        const value = operation(candidate);
        const safe = normalize(candidate, bureaus, userIds);
        if (!safe) throw Error('Les données financières ne sont pas cohérentes.');
        const serialized = JSON.stringify(safe);
        try { storage.setItem(KEY, serialized); } catch { throw Error('Enregistrement local impossible. Vérifiez le stockage du navigateur, puis réessayez.'); }
        data = safe; raw = serialized; issue = '';
        return { ok: true, value };
      } catch (error) { return { ok: false, error: error.message || 'Enregistrement impossible. Vérifiez le stockage de ce navigateur.' }; }
    } };
  }
  const domain = { KEY, CURRENCIES, CATEGORIES, STATUS, parseMoney, dateValid, monthValid, normalize, amounts, canAccess, canSee, canBudget, canEdit, getSummary, saveBudget, deleteBudget, saveExpense, deleteExpense, transition, createStore };
  if (typeof module !== 'undefined' && module.exports && typeof window === 'undefined') { module.exports = domain; return; }
  const bureaus = [...new Set(USERS.map(user => user.prof?.bureau).filter(Boolean))];
  const money = (amount, currency) => new Intl.NumberFormat('fr-FR', { minimumFractionDigits: 0, maximumFractionDigits: 2 }).format(amount / 100) + ' ' + currency;
  const moneyInput = amount => (amount / 100).toFixed(2);
  const balanceSign = amount => amount < 0 ? 'negative' : amount > 0 ? 'positive' : 'zero';
  const today = () => { const date = new Date(); return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`; };
  const monthLabel = month => new Date(month + '-01T12:00:00').toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' });
  const actorName = id => USERS.find(user => user.id === id)?.name || id;
  function seedFinance() {
    const month = today().slice(0, 7), budgets = [], expenses = [];
    bureaus.forEach((bureau, index) => {
      budgets.push({ id: 'seed-b-cdf-' + index, bureau, month, currency: 'CDF', amount: (3000000 + index * 500000) * 100, updatedAt: Date.now() });
      budgets.push({ id: 'seed-b-usd-' + index, bureau, month, currency: 'USD', amount: (1200 + index * 300) * 100, updatedAt: Date.now() });
    });
    const examples = [
      [0, 'Fournitures', 'Papeterie et consommables du bureau', 'CDF', 185000, 'paye', 'Maison Démo Papier'],
      [0, 'Communication', 'Abonnement internet du bureau', 'USD', 120, 'valide', 'Réseau Démonstration'],
      [0, 'Maintenance', 'Maintenance préventive des postes', 'CDF', 240000, 'brouillon', 'Atelier Démo'],
      [1, 'Transport', 'Déplacement pour une intervention technique', 'CDF', 95000, 'a_valider', 'Transport Démo'],
      [2, 'Énergie', 'Consommables pour la continuité du service', 'USD', 85, 'a_valider', 'Fournisseur Démo']
    ];
    examples.forEach(([bureauIndex, category, description, currency, amount, status, vendor], index) => {
      const bureau = bureaus[bureauIndex] || bureaus[0], owner = USERS.find(user => user.role === 'hier' && user.prof?.bureau === bureau)?.id || USERS.find(globalAccess)?.id || USERS[0].id;
      const log = [{ at: Date.now() - (index + 3) * 86400000, by: actorName(owner), action: 'Exemple fictif créé', note: 'Données de démonstration.' }];
      if (status !== 'brouillon') log.push({ at: Date.now() - 2 * 86400000, by: actorName(owner), action: 'Soumise à la direction', note: '' });
      if (['valide', 'paye'].includes(status)) log.push({ at: Date.now() - 86400000, by: actorName('dir'), action: 'Dépense validée · engagement budgétaire', note: '' });
      if (status === 'paye') log.push({ at: Date.now() - 3600000, by: actorName('sec1'), action: 'Paiement enregistré · simulation', note: '' });
      expenses.push({ id: 'seed-f-' + index, ref: 'FR/' + month.replace('-', '') + '/' + String(index + 1).padStart(3, '0'), date: month + '-' + String(index + 2).padStart(2, '0'), bureau, owner, category, description, currency, amount: amount * 100, status, vendor, receipt: 'PIÈCE-DÉMO-' + (index + 1), note: 'Exemple fictif, aucune opération bancaire.', updatedAt: Date.now(), log });
    });
    return { version: 1, budgets, expenses };
  }
  const store = createStore({ getItem: key => localStorage.getItem(key), setItem: (key, value) => localStorage.setItem(key, value) }, seedFinance(), bureaus, USERS.map(user => user.id));
  const filters = { month: today().slice(0, 7), bureau: '', currency: '', category: '', status: '', search: '' };
  let dialogMode = '', dialogId = null, dialogBaseline = '', dialogVersion = null, opener = null;
  const notify = (message, options) => { if (typeof toast === 'function') toast(message, options); };
  const currentAccess = () => canAccess(U) && (typeof sigaIsActiveUser !== 'function' || sigaIsActiveUser(U));
  const escape = value => esc(value);
  const smallIcon = name => typeof icon === 'function' ? icon(name, 19) : '';
  const scopeBureau = () => globalAccess(U) ? filters.bureau : userBureau(U);
  const visibleBudgets = () => store.read().budgets.filter(item => canSee(U, item) && item.month === filters.month && (!scopeBureau() || item.bureau === scopeBureau()));
  const visibleExpenses = () => store.read().expenses.filter(item => canSee(U, item) && item.date.slice(0, 7) === filters.month && (!scopeBureau() || item.bureau === scopeBureau()) && (!filters.currency || item.currency === filters.currency) && (!filters.category || item.category === filters.category) && (!filters.status || item.status === filters.status) && (!filters.search || `${item.description} ${item.vendor} ${item.ref} ${item.bureau} ${item.receipt}`.toLocaleLowerCase('fr').includes(filters.search.toLocaleLowerCase('fr')))).sort((a, b) => b.date.localeCompare(a.date) || b.updatedAt - a.updatedAt);
  function summary() {
    return currentAccess() ? getSummary(store.read(), U, { month: filters.month, bureau: scopeBureau() }) : null;
  }
  const statusBadge = status => `<span class="finance-status finance-status-${status}">${STATUS[status]}</span>`;
  function summaryHTML() {
    const values = summary();
    if (!values) return '';
    return CURRENCIES.map(currency => {
      const value = values[currency], used = value.paid + value.committed, percent = value.allocated ? Math.min(100, Math.round(used / value.allocated * 100)) : 0;
      return `<article class="finance-currency-card" data-currency="${currency}"><div class="finance-currency-top"><span class="finance-currency-tag">${currency}</span><small>${currency === 'CDF' ? 'Franc congolais' : 'Dollar américain'}</small><span class="finance-percent">${percent} % engagés</span></div><p class="finance-kpi-label">Budget alloué</p><strong class="finance-main-amount">${money(value.allocated, currency)}</strong><div class="finance-budget-track" role="progressbar" aria-label="Part du budget engagée en ${currency}" aria-valuenow="${percent}" aria-valuemin="0" aria-valuemax="100"><span style="width:${percent}%"></span></div><dl class="finance-kpis"><div><dt>Payé · simulation</dt><dd>${money(value.paid, currency)}</dd></div><div><dt>Engagements validés</dt><dd>${money(value.committed, currency)}</dd></div><div class="finance-available"><dt>Disponible</dt><dd data-sign="${balanceSign(value.available)}">${money(value.available, currency)}</dd></div></dl></article>`;
    }).join('');
  }
  function expenseHTML() {
    const expenses = visibleExpenses();
    if (!expenses.length) return `<div class="finance-empty">${smallIcon('mail')}<h3>Aucune dépense dans cette sélection</h3><p>Adaptez les filtres ou enregistrez un nouveau brouillon.</p></div>`;
    return `<div class="finance-list-heading" aria-hidden="true"><span>Dépense</span><span>Montant</span><span>Statut</span><span>Suivi</span></div>` + expenses.map(item => `<article class="finance-expense-row" data-currency="${item.currency}"><div class="finance-expense-main"><span class="finance-expense-icon">${smallIcon(item.category === 'Transport' ? 'grid' : 'file')}</span><div><span class="finance-ref">${escape(item.ref)} · ${new Date(item.date + 'T12:00:00').toLocaleDateString('fr-FR')}</span><h3>${escape(item.description)}</h3><p>${escape(item.category)}${item.vendor ? ' · ' + escape(item.vendor) : ''}</p><small>${escape(item.bureau)}</small></div></div><strong class="finance-row-amount">${money(item.amount, item.currency)}</strong><div class="finance-row-status">${statusBadge(item.status)}</div><div class="finance-row-actions"><button class="btn alt" type="button" data-finance-action="view" data-finance-id="${escape(item.id)}" aria-label="Détail de ${escape(item.description)}">Détail</button></div></article>`).join('');
  }
  function budgetsHTML() {
    const budgets = visibleBudgets().filter(item => !filters.currency || item.currency === filters.currency);
    if (!budgets.length) return `<div class="finance-empty"><h3>Aucune enveloppe pour ce mois</h3><p>Le secrétariat ou la direction peut allouer un budget pour chaque bureau et chaque devise.</p></div>`;
    return `<div class="finance-budget-grid">${budgets.map(item => { const totals = amounts(store.read(), item); return `<article class="finance-budget-card" data-currency="${item.currency}"><div><span class="finance-currency-tag">${item.currency}</span><h4>${escape(item.bureau)}</h4><strong>${money(item.amount, item.currency)}</strong><p>Disponible : <b data-sign="${balanceSign(totals.available)}">${money(totals.available, item.currency)}</b></p></div>${canBudget(U) ? `<div class="finance-budget-actions"><button class="ghost" type="button" data-finance-action="edit-budget" data-finance-id="${escape(item.id)}">Modifier</button><button class="finance-delete" type="button" data-finance-action="delete-budget" data-finance-id="${escape(item.id)}" aria-label="Supprimer le budget ${item.currency} de ${escape(item.bureau)}">Supprimer</button></div>` : ''}</article>`; }).join('')}</div>`;
  }
  function renderFinance() {
    if (!U) return '';
    if (!currentAccess()) return `<section class="page finance-page finance-access-denied"><h2>Frais de fonctionnement</h2><p role="status">${ACCESS_MESSAGE}</p></section>`;
    const canCreate = globalAccess(U) || Boolean(userBureau(U));
    return `<section class="page finance-page"><header class="finance-header"><div><p class="eyebrow">PILOTAGE DES MOYENS</p><h2>Frais de fonctionnement</h2><p>Budgets, dépenses et engagements du bureau, dans un même espace.</p></div><div class="finance-header-actions"><button class="btn alt" type="button" data-finance-action="export">${smallIcon('download')} Exporter</button>${canBudget(U) ? '<button class="btn alt" type="button" data-finance-action="new-budget">Allouer un budget</button>' : ''}${canCreate ? `<button class="btn" type="button" data-finance-action="new-expense">${smallIcon('plus')} Nouvelle dépense</button>` : ''}</div></header><nav class="finance-quick-nav" aria-label="Accès rapide aux finances"><span>Accès rapide</span><a href="#finance-synthesis" data-finance-jump="finance-synthesis">Synthèse</a><a href="#finance-converter" data-finance-jump="finance-converter">Convertir</a><a href="#finance-expenses" data-finance-jump="finance-expenses">Dépenses</a>${canBudget(U) ? '<a href="#finance-budgets" data-finance-jump="finance-budgets">Budgets</a>' : ''}</nav><div class="finance-demo-note">${smallIcon('shield')}<span>Données fictives et paiements simulés. Les budgets et dépenses en CDF et en USD restent séparés. Le convertisseur est indicatif.</span></div>${store.issue() ? `<p class="finance-storage-error" role="status">${escape(store.issue())}</p>` : ''}${!canCreate ? '<p class="note">Aucun bureau n’est associé à ce compte pour saisir des frais. Utilisez un compte de la hiérarchie, du secrétariat ou de la direction.</p>' : ''}<div class="finance-scope"><label>Mois de suivi<input type="month" data-finance-filter="month" value="${filters.month}"></label>${globalAccess(U) ? `<label>Bureau<select data-finance-filter="bureau"><option value="">Tous les bureaux</option>${bureaus.map(bureau => `<option value="${escape(bureau)}"${filters.bureau === bureau ? ' selected' : ''}>${escape(bureau)}</option>`).join('')}</select></label>` : `<div class="finance-own-bureau"><span>VOTRE BUREAU</span><b>${escape(userBureau(U) || 'Non attribué')}</b></div>`}<div class="finance-period-label"><b data-finance-month-label>${escape(monthLabel(filters.month))}</b><small>Les indicateurs suivent le mois et le bureau.</small></div></div><div class="finance-summary" id="finance-synthesis" tabindex="-1" aria-label="Synthèse financière" data-finance-summary>${summaryHTML()}</div>${window.PalatinCurrency?.render() || ''}<section class="finance-register" id="finance-expenses" tabindex="-1" aria-label="Registre des dépenses"><div class="finance-section-heading"><div><p class="eyebrow">REGISTRE DES DÉPENSES</p><h3>Chaque engagement, à sa place.</h3></div><span data-finance-count>${visibleExpenses().length} dépense(s)</span></div><div class="finance-filters"><label class="finance-search">Rechercher<input type="search" data-finance-filter="search" placeholder="Objet, fournisseur, référence…" value="${escape(filters.search)}"></label><label>Devise<select data-finance-filter="currency"><option value="">CDF et USD</option>${CURRENCIES.map(currency => `<option${filters.currency === currency ? ' selected' : ''}>${currency}</option>`).join('')}</select></label><label>Catégorie<select data-finance-filter="category"><option value="">Toutes</option>${CATEGORIES.map(category => `<option${filters.category === category ? ' selected' : ''}>${category}</option>`).join('')}</select></label><label>Statut<select data-finance-filter="status"><option value="">Tous</option>${Object.entries(STATUS).map(([key, label]) => `<option value="${key}"${filters.status === key ? ' selected' : ''}>${label}</option>`).join('')}</select></label></div><div data-finance-results>${expenseHTML()}</div></section><section class="finance-envelopes" id="finance-budgets" tabindex="-1" aria-label="Budgets du mois"><div class="finance-section-heading"><div><p class="eyebrow">ENVELOPPES PAR BUREAU</p><h3>Les budgets du mois</h3></div><small>Une enveloppe par devise et par bureau.</small></div><div data-finance-budgets>${budgetsHTML()}</div></section><p class="finance-footnote">Circuit : brouillon → soumission → validation de la direction → paiement simulé par le secrétariat. Aucune opération bancaire n’est exécutée.</p></section>`;
  }
  function refreshPanels() {
    if (!currentAccess()) return;
    const page = document.querySelector('.finance-page');
    if (!page) return;
    page.querySelector('[data-finance-summary]').innerHTML = summaryHTML();
    page.querySelector('[data-finance-results]').innerHTML = expenseHTML();
    page.querySelector('[data-finance-budgets]').innerHTML = budgetsHTML();
    page.querySelector('[data-finance-count]').textContent = visibleExpenses().length + ' dépense(s)';
    page.querySelector('[data-finance-month-label]').textContent = monthLabel(filters.month);
  }
  function afterMutation(message) {
    closeDialog(true);
    if (typeof render === 'function' && V.screen === 'finance') render();
    else refreshPanels();
    notify(message, { kind: 'success' });
  }
  function formSnapshot() {
    const dialog = document.querySelector('#finance-dialog');
    return dialog ? JSON.stringify([...dialog.querySelectorAll('input,select,textarea')].map(field => [field.name, field.value])) : '';
  }
  function hasUnsavedFinance() {
    if (!currentAccess()) return false;
    const dialog = document.querySelector('#finance-dialog');
    return Boolean(dialog?.open && dialogBaseline !== formSnapshot());
  }
  function closeDialog(force = false) {
    const dialog = document.querySelector('#finance-dialog');
    if (!dialog?.open) return true;
    if (!force && hasUnsavedFinance() && !window.confirm('Fermer ce formulaire et abandonner les modifications non enregistrées ?')) return false;
    dialog.close(); dialogMode = ''; dialogId = null; dialogBaseline = ''; dialogVersion = null;
    if (opener?.isConnected) opener.focus();
    return true;
  }
  function dialogElement() {
    let dialog = document.querySelector('#finance-dialog');
    if (!dialog) {
      dialog = document.createElement('dialog'); dialog.id = 'finance-dialog'; dialog.className = 'finance-dialog';
      dialog.setAttribute('aria-labelledby', 'finance-dialog-title'); document.body.append(dialog);
      dialog.addEventListener('cancel', event => { event.preventDefault(); closeDialog(); });
      dialog.addEventListener('click', event => {
        if (event.target !== dialog) return;
        const rect = dialog.getBoundingClientRect();
        if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) closeDialog();
      });
    }
    return dialog;
  }
  const bureauSelect = value => `<label>Bureau<select name="bureau" required>${bureaus.map(bureau => `<option value="${escape(bureau)}"${value === bureau ? ' selected' : ''}>${escape(bureau)}</option>`).join('')}</select></label>`;
  const currencySelect = value => `<label>Devise<select name="currency" required>${CURRENCIES.map(currency => `<option${value === currency ? ' selected' : ''}>${currency}</option>`).join('')}</select></label>`;
  function openForm(mode, id) {
    if (!currentAccess()) return notify(ACCESS_MESSAGE);
    const existing = id ? (mode === 'budget' ? store.read().budgets : store.read().expenses).find(item => item.id === id) : null;
    if (mode === 'budget' && !canBudget(U)) return notify('Vous ne pouvez pas modifier les budgets.');
    if (mode === 'expense' && existing && !canEdit(U, existing)) return notify('Cette dépense ne peut plus être modifiée.');
    if (mode === 'expense' && !globalAccess(U) && !userBureau(U)) return notify('Aucun bureau n’est associé à votre compte.');
    const dialog = dialogElement();
    dialogMode = mode; dialogId = id || null; dialogVersion = existing?.updatedAt ?? null; opener = document.activeElement;
    const values = existing || { bureau: scopeBureau() || bureaus[0], currency: filters.currency || 'CDF', month: filters.month, date: filters.month === today().slice(0, 7) ? today() : filters.month + '-01', category: 'Fournitures', description: '', vendor: '', receipt: '', note: '' };
    const title = mode === 'budget' ? existing ? 'Modifier une enveloppe' : 'Allouer un budget' : existing ? 'Modifier la dépense' : 'Nouvelle dépense';
    dialog.innerHTML = `<form id="finance-form"><div class="finance-dialog-heading"><div><p class="eyebrow">${mode === 'budget' ? 'BUDGET DE FONCTIONNEMENT' : 'BROUILLON DE DÉPENSE'}</p><h2 id="finance-dialog-title">${title}</h2></div><button type="button" class="finance-close" data-finance-action="close" aria-label="Fermer le formulaire">×</button></div><p class="note">${mode === 'budget' ? 'Une enveloppe pour un bureau, un mois et une devise.' : 'La dépense sera enregistrée en brouillon avant soumission à la direction.'}</p><div class="finance-form-grid">${mode === 'budget' || globalAccess(U) ? bureauSelect(values.bureau) : `<div class="finance-form-bureau"><span>Bureau</span><b>${escape(userBureau(U))}</b></div>`}${mode === 'budget' ? `<label>Mois<input name="month" type="month" value="${values.month}" required></label>` : `<label>Date de la dépense<input name="date" type="date" value="${values.date}" required></label>`}${currencySelect(values.currency)}<label>Montant<input name="amount" inputmode="decimal" type="text" value="${existing ? moneyInput(existing.amount) : ''}" placeholder="Ex. 150000 ou 120,50" maxlength="16" required aria-describedby="finance-amount-help"></label>${mode === 'expense' ? `<label class="finance-full">Objet de la dépense<input name="description" value="${escape(values.description)}" maxlength="300" placeholder="Ex. Consommables pour le bureau" required></label><label>Catégorie<select name="category" required>${CATEGORIES.map(category => `<option${values.category === category ? ' selected' : ''}>${category}</option>`).join('')}</select></label><label>Fournisseur ou bénéficiaire (facultatif)<input name="vendor" value="${escape(values.vendor)}" maxlength="200"></label><label class="finance-full">Référence de la pièce justificative (facultatif)<input name="receipt" value="${escape(values.receipt)}" maxlength="200" placeholder="Ex. Facture DÉMO-001"></label><label class="finance-full">Remarque (facultatif)<textarea name="note" maxlength="1500">${escape(values.note)}</textarea></label>` : ''}</div><p class="note" id="finance-amount-help">Montant positif, deux décimales maximum. La devise sera conservée sans conversion.</p><p class="finance-form-error" id="finance-error" role="alert"></p><div class="finance-dialog-actions"><button class="btn alt" type="button" data-finance-action="close">Annuler</button><button class="btn" type="submit">Enregistrer ${mode === 'budget' ? 'le budget' : 'le brouillon'}</button></div></form>`;
    dialogBaseline = formSnapshot();
    if (!dialog.open) dialog.showModal();
    dialog.querySelector('input,select')?.focus();
  }
  function openDetail(id) {
    if (!currentAccess()) return notify(ACCESS_MESSAGE);
    const expense = store.read().expenses.find(item => item.id === id);
    if (!expense || !canSee(U, expense)) return notify('Cette dépense n’est pas accessible.');
    const dialog = dialogElement(); dialogMode = 'view'; dialogId = id; dialogVersion = expense.updatedAt; opener = document.activeElement;
    const editing = canEdit(U, expense), director = U.role === 'dir' && expense.status === 'a_valider', payment = U.role === 'sec' && expense.status === 'valide';
    dialog.innerHTML = `<div class="finance-dialog-heading"><div><p class="eyebrow">${escape(expense.ref)}</p><h2 id="finance-dialog-title">${escape(expense.description)}</h2></div><button class="finance-close" type="button" data-finance-action="close" aria-label="Fermer le détail">×</button></div><div class="finance-detail-amount" data-currency="${expense.currency}"><strong>${money(expense.amount, expense.currency)}</strong>${statusBadge(expense.status)}</div><dl class="finance-detail-grid"><div><dt>Bureau</dt><dd>${escape(expense.bureau)}</dd></div><div><dt>Date et catégorie</dt><dd>${new Date(expense.date + 'T12:00:00').toLocaleDateString('fr-FR')} · ${escape(expense.category)}</dd></div><div><dt>Enregistrée par</dt><dd>${escape(actorName(expense.owner))}</dd></div><div><dt>Fournisseur / bénéficiaire</dt><dd>${escape(expense.vendor || 'Non renseigné')}</dd></div><div><dt>Pièce justificative</dt><dd>${escape(expense.receipt || 'Non renseignée')}</dd></div></dl>${expense.note ? `<p class="finance-detail-note">${escape(expense.note)}</p>` : ''}${director || payment ? '<label>Remarque de suivi (obligatoire pour renvoyer)<textarea name="financeRemark" maxlength="1000" placeholder="Votre remarque pour le journal de suivi"></textarea></label>' : ''}<p class="finance-form-error" id="finance-error" role="alert"></p><div class="finance-dialog-actions">${editing ? `<button class="btn alt" type="button" data-finance-action="edit-expense" data-finance-id="${id}">Modifier</button><button class="finance-delete" type="button" data-finance-action="delete-expense" data-finance-id="${id}">Supprimer le brouillon</button><button class="btn" type="button" data-finance-action="submit" data-finance-id="${id}">Soumettre à la direction</button>` : ''}${director ? `<button class="btn alt" type="button" data-finance-action="return" data-finance-id="${id}">Renvoyer en brouillon</button><button class="btn" type="button" data-finance-action="approve" data-finance-id="${id}">Valider l’engagement</button>` : ''}${payment ? `<button class="btn" type="button" data-finance-action="pay" data-finance-id="${id}">Enregistrer le paiement simulé</button>` : ''}</div><section class="finance-audit"><h3>Journal de la dépense</h3><ol>${[...expense.log].reverse().map(entry => `<li><b>${escape(entry.action)}</b><span>${escape(entry.by)} · ${new Date(entry.at).toLocaleString('fr-FR')}</span>${entry.note ? `<p>${escape(entry.note)}</p>` : ''}</li>`).join('')}</ol></section><p class="note">Démonstration : aucun paiement réel et aucune transmission bancaire.</p>`;
    dialogBaseline = formSnapshot(); if (!dialog.open) dialog.showModal();
  }
  function displayError(message) {
    refreshPanels();
    const error = document.querySelector('#finance-error');
    if (error) { error.textContent = message; error.scrollIntoView({ block: 'nearest' }); }
    notify(message, { kind: 'error', title: 'Opération financière non effectuée', returnFocus: document.activeElement });
  }
  function submitForm(form) {
    if (!currentAccess()) return displayError(ACCESS_MESSAGE);
    if (!['budget', 'expense'].includes(dialogMode)) return;
    const input = Object.fromEntries(new FormData(form).entries());
    const collection = dialogMode === 'budget' ? 'budgets' : 'expenses';
    if (dialogId && store.read()[collection].find(item => item.id === dialogId)?.updatedAt !== dialogVersion) return displayError('Cette fiche a changé. Fermez le formulaire et rouvrez sa dernière version.');
    const result = store.transact(state => dialogMode === 'budget' ? saveBudget(state, U, input, bureaus, dialogId) : saveExpense(state, U, input, bureaus, dialogId));
    if (!result.ok) return displayError(result.error);
    afterMutation(dialogMode === 'budget' ? 'Budget enregistré dans ce navigateur.' : 'Brouillon de dépense enregistré.');
  }
  function requireDialogVersion(state, collection, id) {
    if (id === dialogId && state[collection].find(item => item.id === id)?.updatedAt !== dialogVersion) throw Error('Cette fiche a changé. Votre saisie est conservée ; fermez la fiche et rouvrez sa dernière version.');
  }
  function exportCSV() {
    if (!currentAccess()) return notify(ACCESS_MESSAGE);
    const cell = value => { let string = String(value ?? ''); if (/^\s*[=+\-@]|^[\t\r\n]/.test(string)) string = "'" + string; return '"' + string.replace(/"/g, '""') + '"'; };
    const records = visibleExpenses();
    const rows = [['Référence', 'Date', 'Bureau', 'Objet', 'Catégorie', 'Fournisseur', 'Montant', 'Devise', 'Statut', 'Pièce justificative'], ...records.map(item => [item.ref, item.date, item.bureau, item.description, item.category, item.vendor, moneyInput(item.amount).replace('.', ','), item.currency, STATUS[item.status], item.receipt])];
    const blob = new Blob(['\ufeff' + rows.map(row => row.map(cell).join(';')).join('\r\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob), link = document.createElement('a'); link.href = url; link.download = `siga-frais-${filters.month}.csv`; link.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
    notify(`${records.length} dépense(s) exportée(s), devises conservées séparément.`);
  }
  document.addEventListener('click', event => {
    const jump = event.target.closest('[data-finance-jump]');
    if (jump) {
      if (!currentAccess()) { event.preventDefault(); return notify(ACCESS_MESSAGE); }
      const target = document.getElementById(jump.dataset.financeJump);
      if (target) {
        event.preventDefault();
        target.focus({ preventScroll: true });
        target.scrollIntoView({ block: 'start', behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
      }
      return;
    }
    const button = event.target.closest('[data-finance-action]'); if (!button) return;
    const action = button.dataset.financeAction, id = button.dataset.financeId;
    if (action === 'close') return closeDialog();
    if (!currentAccess()) return notify(ACCESS_MESSAGE);
    if (action === 'new-budget') return openForm('budget');
    if (action === 'edit-budget') return openForm('budget', id);
    if (action === 'new-expense') return openForm('expense');
    if (action === 'edit-expense') return openForm('expense', id);
    if (action === 'view') return openDetail(id);
    if (action === 'export') return exportCSV();
    if (['delete-budget', 'delete-expense'].includes(action)) {
      if (!window.confirm(action === 'delete-budget' ? 'Supprimer cette enveloppe budgétaire sans engagement ?' : 'Supprimer définitivement ce brouillon de dépense ?')) return;
      const result = store.transact(state => { requireDialogVersion(state, action === 'delete-budget' ? 'budgets' : 'expenses', id); return action === 'delete-budget' ? deleteBudget(state, U, id) : deleteExpense(state, U, id); });
      return result.ok ? afterMutation('Élément supprimé du registre local.') : displayError(result.error);
    }
    if (['submit', 'approve', 'return', 'pay'].includes(action)) {
      const remark = document.querySelector('#finance-dialog [name="financeRemark"]')?.value || '';
      const result = store.transact(state => { requireDialogVersion(state, 'expenses', id); return transition(state, U, id, action, remark); });
      if (!result.ok) return displayError(result.error);
      afterMutation({ submit: 'Dépense soumise à la direction.', approve: 'Engagement validé et réservé sur le budget.', return: 'Dépense renvoyée en brouillon.', pay: 'Paiement simulé enregistré. Aucune opération bancaire.' }[action]);
    }
  });
  document.addEventListener('submit', event => { if (event.target.id === 'finance-form') { event.preventDefault(); submitForm(event.target); } });
  function handleFilter(event) {
    if (!currentAccess()) return;
    const field = event.target, key = field.dataset.financeFilter;
    if (!key || !(key in filters)) return;
    if (key === 'month' && !monthValid(field.value)) return;
    filters[key] = field.value; refreshPanels();
  }
  document.addEventListener('input', event => { if (event.target.dataset.financeFilter === 'search') handleFilter(event); });
  document.addEventListener('change', handleFilter);
  window.addEventListener('storage', event => {
    if (event.key !== KEY && event.key !== null) return;
    store.reload(); refreshPanels();
    if (document.querySelector('#finance-dialog')?.open) notify('Le registre financier a changé dans un autre onglet. Votre saisie reste ouverte ; relisez la fiche avant de l’enregistrer.', { kind: 'warning' });
  });
  const recoveryFields = { bureau: 250, month: 16, date: 24, currency: 12, amount: 80, description: 600, category: 100, vendor: 400, receipt: 400, note: 4000, financeRemark: 4000 };
  function draftFields() {
    const dialog = document.querySelector('#finance-dialog'), fields = {};
    if (!dialog) return fields;
    for (const field of dialog.querySelectorAll('input,select,textarea')) {
      if (!Object.hasOwn(recoveryFields, field.name) || ['password', 'file'].includes(field.type)) continue;
      fields[field.name] = String(field.value);
    }
    return fields;
  }
  function captureDraft() {
    if (!currentAccess()) return null;
    const dialog = document.querySelector('#finance-dialog');
    if (!U || !dialog?.open || !['budget', 'expense', 'view'].includes(dialogMode)) return null;
    const active = document.activeElement, focus = active && dialog.contains(active) && Object.hasOwn(recoveryFields, active.name) ? { name: active.name, start: active.selectionStart, end: active.selectionEnd } : null;
    return { version: 1, userId: U.id, context: { mode: dialogMode, id: dialogId, recordVersion: dialogVersion }, fields: draftFields(), baseline: dialogBaseline, filters: copy(filters), focus, scrollTop: dialog.scrollTop || 0 };
  }
  function restoreDraft(snapshot) {
    const fail = message => ({ ok: false, message });
    if (!currentAccess()) return fail(ACCESS_MESSAGE);
    if (!U || !snapshot || snapshot.version !== 1 || snapshot.userId !== U.id || !snapshot.context || !['budget', 'expense', 'view'].includes(snapshot.context.mode)) return fail('Le brouillon financier appartient à un autre compte ou n’est pas valide.');
    const { mode, id, recordVersion } = snapshot.context;
    if (id !== null && (typeof id !== 'string' || !/^[a-z0-9_-]{1,80}$/i.test(id))) return fail('Référence du brouillon financier invalide.');
    if (!snapshot.fields || typeof snapshot.fields !== 'object' || Array.isArray(snapshot.fields) || typeof snapshot.baseline !== 'string' || snapshot.baseline.length > 30000) return fail('Les champs du brouillon financier ne sont pas valides.');
    for (const [name, value] of Object.entries(snapshot.fields)) if (!Object.hasOwn(recoveryFields, name) || typeof value !== 'string' || value.length > recoveryFields[name]) return fail('Un champ du brouillon financier dépasse sa limite.');
    const collection = mode === 'budget' ? 'budgets' : 'expenses', record = id ? store.read()[collection].find(item => item.id === id) : null;
    if (id && (!record || record.updatedAt !== recordVersion)) return fail('La fiche financière a changé. La sauvegarde du brouillon est conservée pour export.');
    if (mode === 'budget' && !canBudget(U) || mode === 'expense' && (id ? !canEdit(U, record) : !globalAccess(U) && !userBureau(U)) || mode === 'view' && (!id || !canSee(U, record))) return fail('Votre compte ne peut plus rouvrir cette fiche financière.');
    const current = document.querySelector('#finance-dialog');
    if (current?.open && dialogMode === mode && dialogId === id && JSON.stringify(draftFields()) === JSON.stringify(snapshot.fields)) return { ok: true };
    if (hasUnsavedFinance()) return fail('Une autre saisie financière est ouverte. Elle est conservée.');
    const recoveredFilters = snapshot.filters;
    if (recoveredFilters && typeof recoveredFilters === 'object' && !Array.isArray(recoveredFilters)) {
      if (monthValid(recoveredFilters.month)) filters.month = recoveredFilters.month;
      for (const key of ['bureau', 'currency', 'category', 'status', 'search']) if (typeof recoveredFilters[key] === 'string' && recoveredFilters[key].length <= 400) filters[key] = recoveredFilters[key];
    }
    closeDialog(true);
    if (typeof render === 'function' && typeof V !== 'undefined' && V.screen === 'finance') render();
    if (mode === 'view') openDetail(id); else openForm(mode, id);
    const dialog = document.querySelector('#finance-dialog');
    if (!dialog?.open) return fail('Le formulaire financier n’a pas pu être rouvert.');
    for (const [name, value] of Object.entries(snapshot.fields)) {
      const field = [...dialog.querySelectorAll('input,select,textarea')].find(element => element.name === name && !['password', 'file'].includes(element.type));
      if (!field) return fail('La structure du formulaire a changé. Le brouillon reste sauvegardé.');
      field.value = value;
      if (field.value !== value) return fail('Un champ ne peut plus être affiché tel quel. Le brouillon reste sauvegardé.');
    }
    dialogBaseline = snapshot.baseline;
    dialog.scrollTop = Number.isFinite(snapshot.scrollTop) ? Math.max(0, snapshot.scrollTop) : 0;
    if (snapshot.focus && typeof snapshot.focus.name === 'string') {
      const field = [...dialog.querySelectorAll('input,select,textarea')].find(element => element.name === snapshot.focus.name);
      field?.focus({ preventScroll: true });
      try { if (Number.isInteger(snapshot.focus.start) && Number.isInteger(snapshot.focus.end)) field?.setSelectionRange(snapshot.focus.start, snapshot.focus.end); } catch (_) {}
    }
    return { ok: true };
  }
  function getWorkItems() {
    if (!currentAccess() || U.active === false || typeof sigaActiveSession === 'function' && !sigaActiveSession()) return [];
    return store.read().expenses.filter(item => canSee(U, item) && (item.owner === U.id && item.status === 'brouillon' || U.role === 'dir' && item.status === 'a_valider' || U.role === 'sec' && item.status === 'valide')).map(item => {
      const returned = item.status === 'brouillon' && item.log.at(-1)?.action === 'Renvoyée en brouillon';
      return { id: item.id, title: item.description, reference: item.ref, due: '', status: returned ? 'Brouillon à reprendre' : STATUS[item.status], priority: returned ? 'high' : 'normal', done: false, followUp: returned };
    });
  }
  window.CourierFinance = Object.freeze({ render: renderFinance, getWorkItems, afterRender: () => {
    if (!currentAccess()) { closeDialog(true); const dialog = document.querySelector('#finance-dialog'); if (dialog) dialog.innerHTML = ''; return; }
    window.PalatinCurrency?.mount();
  }, hasUnsaved: hasUnsavedFinance, close: closeDialog, captureDraft, restoreDraft, getSummary: () => currentAccess() ? { month: filters.month, ...summary() } : null });
})();
