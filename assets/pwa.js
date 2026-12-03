/* Dedicated install, offline and mandatory safe-update lifecycle for SIGA. */
(() => {
  'use strict';
  const scriptURL = document.currentScript?.src || new URL('assets/pwa.js', document.baseURI).href;
  const baseURL = new URL('../', scriptURL);
  const standalone = window.matchMedia('(display-mode: standalone)');
  const state = { supported: 'serviceWorker' in navigator && window.isSecureContext, installable: false, installed: standalone.matches || navigator.standalone === true, updateAvailable: false, online: navigator.onLine !== false, offlineReady: false, updateBusy: false, updateError: '', updatePhase: 'idle' };
  let deferredInstall = null, registration = null, applyingUpdate = false, reloadPending = false, helpFocus = null;
  let updateTask = null, finalizeTask = null, activationTimer = null, reloading = false, fallbackExport = null;
  let hadController = Boolean(state.supported && appController()), lastUpdateCheck = 0;
  const UPDATE_CHECK_INTERVAL = 10 * 60000;
  function appController() {
    const controller = navigator.serviceWorker?.controller;
    if (!controller) return false;
    if (!controller.scriptURL) return true;
    try { const url = new URL(controller.scriptURL, baseURL); return url.origin === baseURL.origin && new URL('./', url).href === baseURL.href; } catch { return false; }
  }
  function notify(message) { if (typeof toast === 'function') toast(message); }
  function clearActivationTimer() { if (activationTimer !== null) { clearTimeout(activationTimer); activationTimer = null; } }

  function ensureUpdateDialog() {
    let dialog = document.querySelector('#pwa-update-dialog');
    if (!dialog && typeof document.createElement === 'function') {
      dialog = document.createElement('dialog');
      dialog.id = 'pwa-update-dialog'; dialog.className = 'pwa-update-dialog';
      dialog.setAttribute('aria-labelledby', 'pwa-update-title'); dialog.setAttribute('aria-describedby', 'pwa-update-description'); dialog.setAttribute('closedby', 'none');
      dialog.innerHTML = `<div class="pwa-update-content"><div class="pwa-update-symbol" aria-hidden="true"><svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3v12M7 10l5 5 5-5M4 16v5h16v-5"/></svg></div><p class="eyebrow">SIGA · MISE À JOUR</p><h2 id="pwa-update-title">Une nouvelle version est prête.</h2><p id="pwa-update-description">Installez cette mise à jour pour poursuivre avec la dernière version de SIGA.</p><div class="pwa-update-version">Version prête à installer</div><div class="pwa-update-work">Vos brouillons et votre espace sont protégés avant le rechargement.</div><p class="pwa-update-message" data-pwa-update-message role="alert"></p><div class="pwa-update-actions"><button class="btn pwa-update-primary" type="button" data-update><span class="pwa-update-spinner" data-pwa-update-spinner hidden aria-hidden="true"></span><span data-pwa-update-label>Installer la mise à jour</span></button><button class="btn alt" type="button" data-pwa-export hidden>Exporter les brouillons</button></div></div>`;
      document.body.append(dialog);
      dialog.addEventListener('cancel', event => { event.preventDefault(); event.stopPropagation(); });
      dialog.addEventListener('keydown', event => { if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); } }, true);
      dialog.addEventListener('click', event => { if (event.target === dialog) { event.preventDefault(); event.stopPropagation(); } });
      dialog.addEventListener('close', () => { if (state.updateAvailable && !reloading) Promise.resolve().then(syncUpdateDialog); });
    }
    return dialog;
  }
  function syncUpdateDialog() {
    let dialog = document.querySelector('#pwa-update-dialog');
    if (state.updateAvailable) dialog = ensureUpdateDialog();
    const native = Boolean(dialog && typeof dialog.showModal === 'function');
    const notice = document.querySelector('#pwa-update-notice');
    if (notice) notice.hidden = !state.updateAvailable || native;
    if (!dialog) return false;
    dialog.hidden = !native;
    if (!state.updateAvailable) { if (dialog.open && !reloading) dialog.close(); return native; }
    dialog.setAttribute('aria-busy', String(state.updateBusy));
    const error = dialog.querySelector('[data-pwa-update-message]'); if (error) error.textContent = state.updateError;
    const label = dialog.querySelector('[data-pwa-update-label]');
    if (label) label.textContent = state.updateBusy ? state.updatePhase === 'activating' ? 'Installation en cours…' : state.updatePhase === 'reloading' ? 'Rechargement…' : 'Protection de votre travail…' : 'Installer la mise à jour';
    const spinner = dialog.querySelector('[data-pwa-update-spinner]'); if (spinner) spinner.hidden = !state.updateBusy;
    const primary = dialog.querySelector('[data-update]'); if (primary) { primary.hidden = false; primary.disabled = state.updateBusy; }
    const exportButton = dialog.querySelector('[data-pwa-export]'); if (exportButton) { exportButton.hidden = !fallbackExport || !state.updateError; exportButton.disabled = state.updateBusy; }
    if (native && !dialog.open && !reloading) { try { dialog.showModal(); } catch { if (notice) notice.hidden = false; return false; } }
    return native;
  }
  function refreshUI() {
    document.querySelectorAll('[data-install], [data-pwa-install]').forEach(button => { button.hidden = !state.installable || state.installed; button.disabled = !deferredInstall; });
    const native = syncUpdateDialog();
    document.querySelectorAll('[data-update]').forEach(button => {
      const inDialog = Boolean(button.closest?.('#pwa-update-dialog'));
      button.hidden = !state.updateAvailable || (native && !inDialog); button.disabled = state.updateBusy;
    });
    document.querySelectorAll('[data-connection-status]').forEach(element => { element.textContent = state.online ? 'En ligne' : 'Hors ligne'; element.dataset.connection = state.online ? 'online' : 'offline'; element.title = state.online ? 'Les données restent enregistrées dans ce navigateur.' : 'Travail local : aucune synchronisation avec un serveur.'; });
    document.documentElement.dataset.connection = state.online ? 'online' : 'offline'; document.documentElement.dataset.standalone = String(state.installed);
    window.dispatchEvent(new CustomEvent('courier:pwa-state', { detail: { ...state } }));
  }
  async function install() {
    if (!deferredInstall || state.installed) return false;
    const prompt = deferredInstall; deferredInstall = null; state.installable = false; refreshUI();
    try { await prompt.prompt(); const result = await prompt.userChoice; if (result.outcome === 'accepted') notify('Installation demandée. Retrouvez SIGA parmi vos applications.'); return result.outcome === 'accepted'; }
    catch { notify('Vous pouvez installer SIGA depuis le menu de votre navigateur.'); return false; }
  }
  function editsOrDialogOpen() { return (typeof hasUnsaved === 'function' && hasUnsaved()) || Boolean(document.querySelector('#modal:not([hidden]), dialog[open]:not(#pwa-update-dialog)')); }
  async function prepareBackup() {
      if(window.SigaAccountAuth?.status?.().busy){state.updateError='Une vérification du compte est en cours. Patientez quelques secondes, puis réessayez la mise à jour.';return false;}
    const recovery = window.PalatinRecovery;
    if (!recovery || typeof recovery.prepare !== 'function') {
      if (editsOrDialogOpen()) { state.updateError = 'Votre travail doit être sauvegardé avant la mise à jour. La protection des brouillons est momentanément indisponible. Réessayez.'; return false; }
      return true;
    }
    let timer;
    try {
      const result = await Promise.race([Promise.resolve().then(() => recovery.prepare()), new Promise((resolve, reject) => { timer = setTimeout(() => reject(Error('La protection des brouillons prend trop de temps. Réessayez avant de recharger.')), 10000); })]);
      const exporter = result?.exportDrafts || recovery.exportDrafts;
      if (typeof exporter === 'function') fallbackExport = () => exporter.call(result?.exportDrafts ? result : recovery);
      if (result?.ok !== true) { state.updateError = result?.message || 'Impossible de protéger votre travail. Aucun rechargement n’a été effectué. Réessayez.'; return false; }
      return true;
    } catch (error) { state.updateError = error?.message || 'La protection de votre travail a échoué. Aucun rechargement n’a été effectué.'; return false; }
    finally { if (timer !== undefined) clearTimeout(timer); }
  }
  function finalizeReload() {
    if (finalizeTask) return finalizeTask;
    finalizeTask = Promise.resolve().then(async () => {
      state.updateBusy = true; state.updatePhase = 'preparing'; state.updateError = ''; refreshUI();
      if (!await prepareBackup()) { state.updateBusy = false; state.updatePhase = 'blocked'; refreshUI(); return false; }
      clearActivationTimer(); reloading = true; state.updatePhase = 'reloading'; refreshUI(); globalThis.PalatinReloadAuthorized = true; window.location.reload(); return true;
    }).finally(() => { finalizeTask = null; });
    return finalizeTask;
  }
  function update() {
    if (updateTask) return updateTask;
    if (applyingUpdate || reloading || !state.updateAvailable || (!reloadPending && !registration?.waiting)) return Promise.resolve(false);
    state.updateBusy = true; state.updatePhase = 'preparing'; state.updateError = ''; refreshUI();
    updateTask = Promise.resolve().then(async () => {
      if (!await prepareBackup()) { state.updateBusy = false; state.updatePhase = 'blocked'; refreshUI(); return false; }
      if (reloadPending) return finalizeReload();
      if (!registration?.waiting) { state.updateBusy = false; state.updatePhase = 'blocked'; state.updateError = 'La version à installer n’est plus disponible. Vérifiez la connexion et réessayez.'; refreshUI(); return false; }
      try {
        applyingUpdate = true; state.updatePhase = 'activating'; refreshUI(); registration.waiting.postMessage({ type: 'COURIER_RONY_ACTIVATE_UPDATE' });
        if (applyingUpdate) activationTimer = setTimeout(() => { activationTimer = null; if (!applyingUpdate || reloading) return; applyingUpdate = false; state.updateBusy = false; state.updatePhase = 'blocked'; state.updateError = 'L’installation prend plus de temps que prévu. Votre travail reste protégé. Réessayez.'; refreshUI(); }, 10000);
        return true;
      } catch { applyingUpdate = false; state.updateBusy = false; state.updatePhase = 'blocked'; state.updateError = 'Impossible d’activer la mise à jour. Votre travail reste ouvert. Réessayez.'; refreshUI(); return false; }
    }).finally(() => { updateTask = null; });
    return updateTask;
  }
  function help() {
    let dialog = document.querySelector('#pwa-help-dialog');
    if (!dialog) {
      dialog = document.createElement('dialog');
      dialog.id = 'pwa-help-dialog';
      dialog.className = 'pwa-help-dialog';
      dialog.setAttribute('aria-labelledby', 'pwa-help-title');
      dialog.innerHTML = `<div class="pwa-help-content"><div class="pwa-help-brand"><img src="${new URL('assets/icons/siga-rdc-192.png', baseURL).href}" alt="" width="56" height="56"><span>SIGA</span></div><h2 id="pwa-help-title">Votre application, à portée de main.</h2><p>Votre bureau administratif dans une application dédiée, avec vos espaces de travail accessibles hors ligne après une première ouverture connectée.</p><ol><li><b>Chrome ou Edge</b><span>Ouvrez le menu du navigateur et choisissez « Installer SIGA » ou « Installer cette application » lorsque cette option est proposée.</span></li><li><b>iPhone ou iPad</b><span>Ouvrez le menu Partager, puis « Ajouter à l’écran d’accueil ». L’intitulé dépend de votre navigateur.</span></li></ol><p class="note">L’installation ne synchronise pas les données entre appareils. Les courriers et signatures restent une démonstration dans ce navigateur.</p><div class="pwa-help-actions"><button class="btn" type="button" data-pwa-close>J’ai compris</button></div></div>`;
      document.body.append(dialog);
      dialog.addEventListener('close', () => { if (helpFocus?.isConnected) helpFocus.focus(); });
      dialog.addEventListener('click', event => {
        if (event.target !== dialog) return;
        const box = dialog.getBoundingClientRect();
        if (event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom) dialog.close();
      });
    }
    helpFocus = document.activeElement;
    if (typeof dialog.showModal === 'function') {
      if (!dialog.open) dialog.showModal();
    } else {
      window.alert('Installer SIGA : utilisez le menu de votre navigateur, ou Partager puis Ajouter à l’écran d’accueil sur iPhone et iPad.');
    }
  }

  function watchRegistration(value) {
    registration = value;
    function checkWaiting() {
      const waiting = registration.waiting;
      state.updateAvailable = reloadPending || applyingUpdate || state.updateBusy || Boolean(waiting && appController() && !['activating', 'activated', 'redundant'].includes(waiting.state));
      refreshUI();
    }
    checkWaiting();
    registration.addEventListener('updatefound', () => {
      const worker = registration.installing; if (!worker) return;
      worker.addEventListener('statechange', () => { if (worker.state === 'installed' || worker.state === 'activated') { state.offlineReady = true; checkWaiting(); } });
    });
  }
  async function checkForUpdate() {
    if (!registration || !state.online || document.visibilityState === 'hidden' || Date.now() - lastUpdateCheck < UPDATE_CHECK_INTERVAL) return;
    lastUpdateCheck = Date.now();
    try { await registration.update(); } catch {}
  }
  async function register() {
    if (!state.supported) return;
    try {
      const value = await navigator.serviceWorker.register(new URL('sw.js', baseURL).href, { scope: baseURL.href, updateViaCache: 'none' });
      lastUpdateCheck = Date.now(); watchRegistration(value);
      const ready = await navigator.serviceWorker.ready; if (ready.scope === baseURL.href) state.offlineReady = true; refreshUI();
    } catch { state.offlineReady = false; refreshUI(); }
  }
  window.addEventListener('beforeinstallprompt', event => { event.preventDefault(); deferredInstall = event; state.installable = true; refreshUI(); });
  window.addEventListener('appinstalled', () => { deferredInstall = null; state.installed = true; state.installable = false; refreshUI(); });
  standalone.addEventListener?.('change', event => { state.installed = event.matches || navigator.standalone === true; refreshUI(); });
  window.addEventListener('online', () => { state.online = true; refreshUI(); checkForUpdate(); });
  window.addEventListener('offline', () => { state.online = false; refreshUI(); });
  document.addEventListener('visibilitychange', () => { if (document.visibilityState !== 'hidden') checkForUpdate(); });
  if (state.supported) {
    window.setInterval?.(checkForUpdate, UPDATE_CHECK_INTERVAL);
    navigator.serviceWorker.addEventListener('controllerchange', async () => {
      const wasControlled = hadController; hadController = appController();
      if (!wasControlled || !hadController) { refreshUI(); return; }
      reloadPending = true; state.updateAvailable = true; clearActivationTimer();
      if (!applyingUpdate) { refreshUI(); return; }
      applyingUpdate = false; await finalizeReload();
    });
  }
  document.addEventListener('click', async event => {
    const button = event.target.closest('[data-install], [data-pwa-install], [data-update], [data-install-help], [data-pwa-close], [data-pwa-export]'); if (!button) return;
    event.preventDefault();
    if (button.hasAttribute('data-pwa-close')) document.querySelector('#pwa-help-dialog')?.close();
    else if (button.hasAttribute('data-update')) await update();
    else if (button.hasAttribute('data-pwa-export') && fallbackExport) { try { await fallbackExport(); } catch { state.updateError = 'L’export des brouillons a échoué. Aucun rechargement n’a été effectué.'; refreshUI(); } }
    else if (button.hasAttribute('data-install-help')) help();
    else await install();
  });
  window.CourierPWA = Object.freeze({ getState: () => ({ ...state }), refreshUI, install, update, help, checkForUpdate });
  refreshUI(); if (document.readyState === 'complete') register(); else window.addEventListener('load', register, { once: true });
})();
