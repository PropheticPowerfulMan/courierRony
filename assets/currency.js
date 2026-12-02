/* Palatin: indicative USD/CDF conversion from a public daily-rate feed. */
(function () {
  'use strict';
  const ENDPOINT = 'https://open.er-api.com/v6/latest/USD';
  const STORAGE_KEY = 'palatin_fx_usd_cdf_v1';
  const DAY = 24 * 60 * 60 * 1000;
  class RateError extends Error { constructor(code, message) { super(message); this.code = code; } }
  function validRate(value) { return typeof value === 'number' && Number.isFinite(value) && value > 0 && value <= 1e12; }
  function validateSnapshot(value, now = Date.now()) {
    if (!value || value.version !== 1 || value.base !== 'USD' || value.quote !== 'CDF' || !validRate(value.rate)) return null;
    const { updatedAt, nextUpdateAt, fetchedAt } = value;
    if (![updatedAt, nextUpdateAt, fetchedAt].every(Number.isSafeInteger) || updatedAt <= 0 || fetchedAt <= 0 || updatedAt > now + 5 * 60000 || fetchedAt > now + 5 * 60000 || nextUpdateAt <= updatedAt || nextUpdateAt > updatedAt + 7 * DAY) return null;
    return { version: 1, base: 'USD', quote: 'CDF', rate: value.rate, updatedAt, nextUpdateAt, fetchedAt };
  }
  function validatePayload(payload, now = Date.now()) {
    if (!payload || payload.result !== 'success' || payload.base_code !== 'USD' || payload.rates?.USD !== 1 || !validRate(payload.rates?.CDF)) throw new RateError('invalid-response', 'Le fournisseur n’a pas retourné un taux USD/CDF valide.');
    const snapshot = validateSnapshot({ version: 1, base: 'USD', quote: 'CDF', rate: payload.rates.CDF, updatedAt: payload.time_last_update_unix * 1000, nextUpdateAt: payload.time_next_update_unix * 1000, fetchedAt: now }, now);
    if (!snapshot || !Number.isSafeInteger(payload.time_last_update_unix) || !Number.isSafeInteger(payload.time_next_update_unix)) throw new RateError('invalid-response', 'La date du taux reçu n’est pas valide.');
    if (Number.isFinite(payload.time_eol_unix) && payload.time_eol_unix > 0 && payload.time_eol_unix * 1000 <= now) throw new RateError('expired-endpoint', 'Le service de taux doit être mis à jour.');
    return snapshot;
  }
  const expiresAt = snapshot => snapshot ? Math.min(snapshot.nextUpdateAt, snapshot.fetchedAt + DAY) : 0;
  const isFresh = (snapshot, now = Date.now()) => Boolean(snapshot && now < expiresAt(snapshot));
  function parseAmount(value) {
    const raw = String(value ?? '').trim();
    const plain = /^\d{1,14}(?:[.,]\d{0,2})?$/.test(raw);
    const grouped = /^[1-9]\d{0,2}(?:[ \u00a0\u202f]\d{3})+(?:[.,]\d{0,2})?$/.test(raw);
    const normalized = raw.replace(/[ \u00a0\u202f]/g, '');
    if ((!plain && !grouped) || normalized.split(/[.,]/)[0].length > 14) throw Error('Saisissez un montant positif, avec deux décimales maximum et des groupes de trois chiffres.');
    const amount = Number(normalized.replace(',', '.'));
    if (!Number.isFinite(amount) || amount < 0 || !Number.isSafeInteger(Math.round(amount * 100))) throw Error('Le montant saisi est trop élevé.');
    return amount;
  }
  function convert(amount, from, rate) {
    if (!Number.isFinite(amount) || amount < 0 || !validRate(rate) || !['USD', 'CDF'].includes(from)) throw Error('Conversion indisponible pour ces valeurs.');
    const result = from === 'USD' ? amount * rate : amount / rate;
    if (!Number.isFinite(result) || result < 0 || result * 100 > Number.MAX_SAFE_INTEGER) throw Error('Le montant converti est trop élevé.');
    return result;
  }
  function createRateClient({ fetcher, storage, now = Date.now, isOnline = () => true, AbortCtor = globalThis.AbortController, setTimer = setTimeout, clearTimer = clearTimeout, onChange = () => {} }) {
    let snapshot = null, loading = false, error = null, inFlight = null, retryAt = 0, source = 'none', failedAttempts = 0;
    try { snapshot = validateSnapshot(JSON.parse(storage.getItem(STORAGE_KEY)), now()); if (snapshot) source = 'cache'; } catch {}
    function getState() {
      return { snapshot: snapshot ? { ...snapshot } : null, loading, error: error ? { ...error } : null, online: isOnline(), stale: Boolean(snapshot && !isFresh(snapshot, now())), fresh: isFresh(snapshot, now()), expiresAt: expiresAt(snapshot), retryAt, source };
    }
    const emit = () => onChange(getState());
    function refresh({ force = false } = {}) {
      if (inFlight) return inFlight.then(getState);
      if (!isOnline()) { error = { code: 'offline', message: snapshot ? 'Connexion indisponible : le dernier taux mémorisé est utilisé.' : 'Connectez-vous pour obtenir le premier taux USD/CDF.' }; emit(); return Promise.resolve(getState()); }
      if (!force && isFresh(snapshot, now())) { emit(); return Promise.resolve(getState()); }
      if (now() < retryAt) { emit(); return Promise.resolve(getState()); }
      loading = true; error = null; emit();
      inFlight = Promise.resolve().then(async () => {
        let timer;
        try {
          const controller = new AbortCtor();
          timer = setTimer(() => controller.abort(), 8000);
          // This URL never includes a user's amount, bureau, document or account.
          const response = await fetcher(ENDPOINT, { method: 'GET', mode: 'cors', credentials: 'omit', referrerPolicy: 'no-referrer', cache: 'no-store', signal: controller.signal });
          if (!response.ok) throw new RateError(response.status === 429 ? 'rate-limit' : 'http', response.status === 429 ? 'Le fournisseur limite temporairement les demandes. Le dernier taux reste disponible.' : 'Le service de taux est momentanément indisponible.');
          const payload = await response.json();
          snapshot = validatePayload(payload, now()); source = 'network'; retryAt = 0; failedAttempts = 0;
          try { storage.setItem(STORAGE_KEY, JSON.stringify(snapshot)); } catch {}
        } catch (failure) {
          const code = failure instanceof RateError ? failure.code : failure?.name === 'AbortError' ? 'timeout' : 'network';
          const message = failure instanceof RateError ? failure.message : code === 'timeout' ? 'Le fournisseur ne répond pas assez vite. Réessayez dans un instant.' : 'Impossible de joindre le fournisseur de taux. Réessayez lorsque la connexion est disponible.';
          failedAttempts++;
          const backoff = code === 'rate-limit' ? 20 * 60000 : Math.min(30 * 60000, 60000 * (2 ** Math.min(failedAttempts - 1, 5)));
          error = { code, message }; retryAt = now() + backoff; source = snapshot ? 'cache' : 'none';
        } finally { if (timer !== undefined) clearTimer(timer); }
      }).finally(() => { loading = false; inFlight = null; emit(); });
      return inFlight.then(getState);
    }
    return Object.freeze({ getState, refresh });
  }
  const domain = { ENDPOINT, STORAGE_KEY, DAY, validateSnapshot, validatePayload, expiresAt, isFresh, parseAmount, convert, createRateClient };
  if (typeof module !== 'undefined' && module.exports && typeof window === 'undefined') { module.exports = domain; return; }
  let amount = '100', from = 'USD', timer = null;
  const format = (value, digits = 2) => new Intl.NumberFormat('fr-FR', { minimumFractionDigits: digits, maximumFractionDigits: digits }).format(value);
  const safe = value => String(value ?? '').replace(/[&<>"']/g, character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[character]));
  const formatDate = value => new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'UTC' }).format(new Date(value)) + ' UTC';
  const targetCurrency = () => from === 'USD' ? 'CDF' : 'USD';
  const widget = () => document.querySelector('[data-currency-widget]');
  const client = createRateClient({ fetcher: (url, options) => window.fetch(url, options), storage: { getItem: key => localStorage.getItem(key), setItem: (key, value) => localStorage.setItem(key, value) }, isOnline: () => navigator.onLine !== false, onChange: () => { refreshUI(); schedule(); } });
  function calculation() {
    const state = client.getState();
    if (!String(amount).trim()) return { result: null, message: '' };
    try {
      const value = parseAmount(amount);
      return { result: state.snapshot ? convert(value, from, state.snapshot.rate) : null, message: '' };
    } catch (error) { return { result: null, message: error.message }; }
  }
  function statusText(state) {
    if (state.loading) return ['loading', 'Actualisation du taux…'];
    if (!state.snapshot) return ['unavailable', state.error ? 'Taux indisponible' : 'Taux en attente'];
    if (!state.online) return ['cached', state.stale ? 'Hors ligne · taux ancien' : 'Hors ligne · taux mémorisé'];
    if (state.stale) return ['stale', 'Taux ancien · à actualiser'];
    if (state.error || state.source === 'cache') return ['cached', 'Taux mémorisé'];
    return ['ready', 'Taux en ligne'];
  }
  function renderCurrency() {
    const state = client.getState(), value = calculation(), [kind, label] = statusText(state);
    return `<section class="currency-widget" id="finance-converter" data-currency-widget tabindex="-1" aria-labelledby="currency-heading"><div class="currency-heading"><div><p class="eyebrow">USD · CDF</p><h3 id="currency-heading">Conversion indicative</h3><p>Taux en ligne actualisé chaque jour. Les comptes restent dans leur devise d’origine.</p></div><button type="button" class="btn alt currency-refresh" data-currency-action="refresh"${state.loading ? ' disabled' : ''}>Actualiser le taux</button></div><div class="currency-converter"><div class="currency-entry"><label for="currency-amount">Montant à convertir</label><div class="currency-input-row"><input id="currency-amount" data-currency-amount type="text" inputmode="decimal" maxlength="24" value="${safe(amount)}" aria-describedby="currency-input-error" autocomplete="off"><select id="currency-from" data-currency-from aria-label="Devise du montant saisi"><option value="USD"${from === 'USD' ? ' selected' : ''}>USD</option><option value="CDF"${from === 'CDF' ? ' selected' : ''}>CDF</option></select></div></div><button type="button" class="currency-swap" data-currency-action="swap" aria-label="Inverser les devises USD et CDF">Inverser</button><div class="currency-result-card" data-currency="${targetCurrency()}"><span>Équivalent en <b data-currency-target>${targetCurrency()}</b></span><output id="currency-result" aria-live="polite">${value.result === null ? '—' : format(value.result)}<small data-currency-result-code>${targetCurrency()}</small></output></div></div><p class="currency-input-error" id="currency-input-error" role="status">${safe(value.message)}</p><div class="currency-rate-line"><span data-currency-rate>${state.snapshot ? '1 USD = ' + format(state.snapshot.rate, 4) + ' CDF' : 'Le premier taux sera demandé à l’ouverture de cet espace.'}</span><span class="currency-state" data-currency-state data-kind="${kind}" role="status">${label}</span></div><p class="currency-service-message" data-currency-message>${safe(state.error?.message || '')}</p><div class="currency-source"><span><b>Taux du fournisseur :</b> <time data-currency-updated>${state.snapshot ? formatDate(state.snapshot.updatedAt) : 'en attente'}</time></span><a href="https://www.exchangerate-api.com" target="_blank" rel="noopener noreferrer" referrerpolicy="no-referrer">Rates By Exchange Rate API</a></div><p class="currency-privacy">Calcul effectué sur cet appareil : aucun montant, courrier ou budget n’est envoyé au fournisseur.</p></section>`;
  }
  function refreshUI() {
    const element = widget(); if (!element) return;
    const state = client.getState(), value = calculation(), [kind, label] = statusText(state);
    const input = element.querySelector('[data-currency-amount]');
    if (document.activeElement !== input && input.value !== amount) input.value = amount;
    input.setAttribute('aria-invalid', String(Boolean(value.message)));
    element.querySelector('[data-currency-from]').value = from;
    element.querySelector('[data-currency-target]').textContent = targetCurrency();
    element.querySelector('.currency-result-card').dataset.currency = targetCurrency();
    const output = element.querySelector('#currency-result');
    output.replaceChildren(document.createTextNode(value.result === null ? '—' : format(value.result)));
    const code = document.createElement('small'); code.dataset.currencyResultCode = ''; code.textContent = targetCurrency(); output.append(code);
    element.querySelector('#currency-input-error').textContent = value.message;
    element.querySelector('[data-currency-rate]').textContent = state.snapshot ? '1 USD = ' + format(state.snapshot.rate, 4) + ' CDF' : 'Aucun taux réel n’est encore disponible.';
    const status = element.querySelector('[data-currency-state]'); status.dataset.kind = kind; status.textContent = label;
    element.querySelector('[data-currency-message]').textContent = state.error?.message || '';
    const updated = element.querySelector('[data-currency-updated]'); updated.textContent = state.snapshot ? formatDate(state.snapshot.updatedAt) : 'en attente';
    if (state.snapshot) updated.dateTime = new Date(state.snapshot.updatedAt).toISOString(); else updated.removeAttribute('datetime');
    const button = element.querySelector('[data-currency-action=refresh]'); button.disabled = state.loading; button.textContent = state.loading ? 'Actualisation…' : 'Actualiser le taux';
  }
  function schedule() {
    if (timer !== null) { clearTimeout(timer); timer = null; }
    const state = client.getState();
    if (!widget() || state.loading || !state.online || document.visibilityState === 'hidden') return;
    const now = Date.now(), next = state.fresh ? state.expiresAt + 1000 : Math.max(now + 60000, state.retryAt);
    timer = setTimeout(() => { timer = null; if (widget()) client.refresh(); }, Math.min(DAY, Math.max(1000, next - now)));
  }
  function mount() {
    if (!widget()) return Promise.resolve(client.getState());
    refreshUI(); schedule();
    return client.refresh();
  }
  function refresh(options) { return client.refresh(options); }
  document.addEventListener('input', event => { if (event.target.matches('[data-currency-amount]')) { amount = event.target.value; refreshUI(); } });
  document.addEventListener('change', event => { if (event.target.matches('[data-currency-from]')) { from = event.target.value === 'CDF' ? 'CDF' : 'USD'; refreshUI(); } });
  document.addEventListener('click', async event => {
    const button = event.target.closest('[data-currency-action]'); if (!button) return;
    if (button.dataset.currencyAction === 'swap') {
      const value = calculation();
      if (value.result !== null) amount = value.result.toFixed(2);
      from = targetCurrency(); refreshUI();
    } else if (button.dataset.currencyAction === 'refresh') {
      const state = await client.refresh({ force: true });
      // Only a deliberate refresh gets a result window. Mounting, scheduled
      // refreshes and live amount changes remain quiet and keep their inline UI.
      if (typeof toast === 'function') {
        if (state.error) toast(state.error.message, { kind: 'error', title: 'Taux non actualisé', returnFocus: button });
        else if (state.snapshot && state.fresh) toast('Le taux USD/CDF a été actualisé. Les budgets et dépenses conservent leur devise d’origine.', { kind: 'success', title: 'Taux actualisé', returnFocus: button });
        else toast('Le fournisseur a retourné un taux ancien. Vérifiez sa date avant de l’utiliser.', { kind: 'warning', title: 'Taux à vérifier', returnFocus: button });
      }
    }
  });
  window.addEventListener('online', () => { if (widget()) client.refresh(); });
  window.addEventListener('offline', () => { refreshUI(); schedule(); });
  document.addEventListener('visibilitychange', () => { if (widget() && document.visibilityState !== 'hidden') client.refresh(); else schedule(); });
  window.PalatinCurrency = Object.freeze({ render: renderCurrency, mount, refreshUI, refresh, getState: client.getState });
})();
