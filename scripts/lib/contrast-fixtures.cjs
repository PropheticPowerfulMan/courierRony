/* TEST ONLY. Never import this in the application. The contrast runner invokes
   the serialized function before loading SIGA in a disposable browser context.
   It refuses to replace any existing local data. No real financial operation. */
function seedContrastFixtures(options = {}) {
  if (options.testContext !== true) throw Error('Contrast fixtures require an explicitly disposable test context.');
  const FINANCE_KEY = 'siga_finance_v1', OFFICE_KEY = 'siga_office_v1';
  let storage;
  try { storage = options.storage || localStorage; void storage.length; }
  catch { return { seeded: false, reason: 'storage-unavailable' }; }
  if (storage.length !== 0 || storage.getItem(FINANCE_KEY) !== null || storage.getItem(OFFICE_KEY) !== null) return { seeded: false, reason: 'context-not-empty' };
  const now = options.now === undefined ? Date.now() : Number(options.now);
  if (!Number.isFinite(now)) throw Error('Invalid fixture clock.');
  const date = offset => {
    const d = new Date(now); d.setDate(d.getDate() + offset);
    return [d.getFullYear(), String(d.getMonth() + 1).padStart(2, '0'), String(d.getDate()).padStart(2, '0')].join('-');
  };
  const today = date(0), month = today.slice(0, 7);
  if (!/^(19|20|21)\d{2}-\d{2}-\d{2}$/.test(today)) throw Error('Fixture clock is outside supported dates.');
  const scopes = [
    { owner: 'sec1', bureau: 'Secrétariat de Direction', name: 'Secrétariat fictif' },
    { owner: 'cb2', bureau: 'BUREAU ADMINISTRATION DES BASES DES DONNÉES', name: 'Hiérarchie fictive' }
  ];
  const currencies = ['CDF', 'USD'], statuses = ['brouillon', 'a_valider', 'valide', 'paye'];
  const finance = { version: 1, budgets: [], expenses: [] };
  for (const [bureauIndex, scope] of scopes.entries()) {
    for (const currency of currencies) {
      finance.budgets.push({ id: 'qa-contrast-budget-' + scope.owner + '-' + currency.toLowerCase(), bureau: scope.bureau, month, currency, amount: currency === 'CDF' ? (2000000 + bureauIndex * 500000) * 100 : (1000 + bureauIndex * 250) * 100, updatedAt: now });
      for (const [statusIndex, status] of statuses.entries()) {
        const log = [{ at: now - 3 * 86400000, by: scope.name, action: 'Fixture de contraste créée', note: 'TEST LOCAL — données fictives, aucune opération réelle.' }];
        if (statusIndex >= 1) log.push({ at: now - 2 * 86400000, by: scope.name, action: 'Soumise à la direction', note: '' });
        if (statusIndex >= 2) log.push({ at: now - 86400000, by: 'Direction fictive', action: 'Dépense validée · engagement budgétaire', note: 'Validation simulée de test.' });
        if (statusIndex >= 3) log.push({ at: now - 3600000, by: 'Secrétariat fictif', action: 'Paiement enregistré · simulation', note: 'Aucun paiement réel.' });
        finance.expenses.push({
          id: 'qa-contrast-' + scope.owner + '-' + currency.toLowerCase() + '-' + status,
          ref: 'QA/' + month.replace('-', '') + '/' + scope.owner.toUpperCase() + '/' + currency + '/' + statusIndex,
          bureau: scope.bureau, currency, amount: currency === 'CDF' ? (10000 + statusIndex * 2500 + bureauIndex * 1000) * 100 : (10 + statusIndex * 5 + bureauIndex) * 100,
          date: today, owner: scope.owner, category: ['Fournitures', 'Transport', 'Maintenance', 'Communication'][statusIndex], status,
          description: '[TEST CONTRASTE] Frais ' + status + ' en ' + currency + ' — bureau ' + scope.owner,
          vendor: 'Fournisseur fictif de vérification', receipt: 'PIÈCE-TEST-' + scope.owner + '-' + currency + '-' + statusIndex,
          note: 'Données de contrôle visuel uniquement. Aucun engagement ni mouvement bancaire réel. Échéance et justificatif fictifs.', updatedAt: now - statusIndex * 1000, log
        });
      }
    }
  }
  const office = { version: 1, users: {} };
  const accounts = ['agent1', 'cb1', 'cb2', 'cd', 'sec1', 'dir'];
  for (const owner of accounts) {
    const stamp = record => ({ ...record, createdAt: now - 3 * 86400000, updatedAt: now });
    office.users[owner] = {
      tasks: [
        stamp({ id: 'qa-task-urgent-' + owner, title: '[TEST] Préparer le dossier urgent', due: date(-1), priority: 'high', status: 'todo' }),
        stamp({ id: 'qa-task-active-' + owner, title: '[TEST] Vérifier les pièces du bureau', due: date(1), priority: 'normal', status: 'inprogress' }),
        stamp({ id: 'qa-task-done-' + owner, title: '[TEST] Classer le courrier traité', due: today, priority: 'low', status: 'done' })
      ],
      events: [
        stamp({ id: 'qa-event-today-' + owner, title: '[TEST] Réunion de coordination', date: today, time: '14:00', place: 'Salle fictive de coordination', note: 'Ordre du jour fictif : suivi des courriers et des moyens du bureau.' }),
        stamp({ id: 'qa-event-next-' + owner, title: '[TEST] Point de suivi technique', date: date(1), time: '09:30', place: 'Bureau de démonstration', note: 'Vérification du calendrier, des dates et des libellés.' })
      ],
      notes: [
        stamp({ id: 'qa-note-pinned-' + owner, title: '[TEST] Repères de la journée', body: 'Note fictive épinglée pour vérifier les textes longs, les accents et les chiffres.\n1. Préparer les dossiers du bureau.\n2. Vérifier les pièces justificatives.\n3. Consulter les échéances.\nMontants de test : 15 000 CDF et 25 USD, sans opération réelle.', pinned: true }),
        stamp({ id: 'qa-note-plain-' + owner, title: '[TEST] Compte rendu provisoire', body: 'Note personnelle de démonstration. Échanges, références et actions à compléter après la réunion fictive.', pinned: false })
      ]
    };
  }
  const expected = bureau => Object.fromEntries(currencies.map(currency => {
    const match = value => value.currency === currency && (!bureau || value.bureau === bureau);
    const allocated = finance.budgets.filter(match).reduce((n, value) => n + value.amount, 0);
    const paid = finance.expenses.filter(value => match(value) && value.status === 'paye').reduce((n, value) => n + value.amount, 0);
    const committed = finance.expenses.filter(value => match(value) && value.status === 'valide').reduce((n, value) => n + value.amount, 0);
    return [currency, { allocated, paid, committed, available: allocated - paid - committed }];
  }));
  const result = { seeded: true, testOnly: true, month, today, finance: { budgets: 4, expenses: 16, expectedGlobal: expected(''), expectedCb2: expected(scopes[1].bureau) }, office: { accounts, tasksPerUser: 3, eventsPerUser: 2, notesPerUser: 2 } };
  const values = [[FINANCE_KEY, JSON.stringify(finance)], [OFFICE_KEY, JSON.stringify(office)]];
  const written = [];
  try {
    for (const [key, value] of values) { storage.setItem(key, value); written.push(key); if (storage.getItem(key) !== value) throw Error('Fixture readback failed: ' + key); }
  } catch (error) {
    for (const key of written) storage.removeItem(key);
    throw error;
  }
  // Metadata only; production modules neither read nor depend on this marker.
  if (typeof window !== 'undefined') window.__SIGA_CONTRAST_FIXTURES__ = result;
  return result;
}

module.exports = { seedContrastFixtures };
