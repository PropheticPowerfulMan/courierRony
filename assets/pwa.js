/* Dedicated install, offline and update lifecycle for Palatin. */
(() => {
  'use strict';
  const scriptURL = document.currentScript?.src || new URL('assets/pwa.js', document.baseURI).href;
  const baseURL = new URL('../', scriptURL);
  const standalone = window.matchMedia('(display-mode: standalone)');
  const state = {
    supported: 'serviceWorker' in navigator && window.isSecureContext,
    installable: false,
    installed: standalone.matches || navigator.standalone === true,
    updateAvailable: false,
    online: navigator.onLine !== false,
    offlineReady: false
  };
  let deferredInstall = null;
  let registration = null;
  let applyingUpdate = false;
  let reloadPending = false;
  let helpFocus = null;

  function notify(message) {
    if (typeof toast === 'function') toast(message);
  }

  function refreshUI() {
    document.querySelectorAll('[data-install], [data-pwa-install]').forEach(button => {
      button.hidden = !state.installable || state.installed;
      button.disabled = !deferredInstall;
    });
    const updateNotice = document.querySelector('#pwa-update-notice');
    if (updateNotice) updateNotice.hidden = !state.updateAvailable;
    document.querySelectorAll('[data-update]').forEach(button => {
      button.hidden = !state.updateAvailable;
    });
    document.querySelectorAll('[data-connection-status]').forEach(element => {
      element.textContent = state.online ? 'En ligne' : 'Hors ligne';
      element.dataset.connection = state.online ? 'online' : 'offline';
      element.title = state.online
        ? 'Les courriers restent enregistrés dans ce navigateur.'
        : 'Travail local : aucune synchronisation avec un serveur.';
    });
    document.documentElement.dataset.connection = state.online ? 'online' : 'offline';
    document.documentElement.dataset.standalone = String(state.installed);
    window.dispatchEvent(new CustomEvent('courier:pwa-state', { detail: { ...state } }));
  }

  async function install() {
    if (!deferredInstall || state.installed) return false;
    const prompt = deferredInstall;
    deferredInstall = null;
    state.installable = false;
    refreshUI();
    try {
      await prompt.prompt();
      const result = await prompt.userChoice;
      if (result.outcome === 'accepted') notify('Installation demandée. Retrouvez Palatin parmi vos applications.');
      return result.outcome === 'accepted';
    } catch {
      notify('Vous pouvez installer Palatin depuis le menu de votre navigateur.');
      return false;
    }
  }

  function editsOrDialogOpen() {
    return (typeof hasUnsaved === 'function' && hasUnsaved()) ||
      Boolean(document.querySelector('#modal:not([hidden]), dialog[open]'));
  }

  function update() {
    if (editsOrDialogOpen()) {
      notify('Enregistrez vos modifications et fermez la fenêtre ouverte avant la mise à jour.');
      return false;
    }
    if (reloadPending) {
      window.location.reload();
      return true;
    }
    if (!state.updateAvailable || !registration?.waiting) return false;
    applyingUpdate = true;
    registration.waiting.postMessage({ type: 'COURIER_RONY_ACTIVATE_UPDATE' });
    return true;
  }

  function help() {
    let dialog = document.querySelector('#pwa-help-dialog');
    if (!dialog) {
      dialog = document.createElement('dialog');
      dialog.id = 'pwa-help-dialog';
      dialog.className = 'pwa-help-dialog';
      dialog.setAttribute('aria-labelledby', 'pwa-help-title');
      dialog.innerHTML = `<div class="pwa-help-content"><div class="pwa-help-brand"><img src="${new URL('assets/icons/palatin-rdc-192.png', baseURL).href}" alt="" width="56" height="56"><span>PALATIN</span></div><h2 id="pwa-help-title">Votre application, à portée de main.</h2><p>Une icône graphite et or, un espace distinct, et vos espaces de travail accessibles hors ligne après une première ouverture connectée.</p><ol><li><b>Chrome ou Edge</b><span>Ouvrez le menu du navigateur et choisissez « Installer Palatin » ou « Installer cette application » lorsque cette option est proposée.</span></li><li><b>iPhone ou iPad</b><span>Ouvrez le menu Partager, puis « Ajouter à l’écran d’accueil ». L’intitulé dépend de votre navigateur.</span></li></ol><p class="note">L’installation ne synchronise pas les données entre appareils. Les courriers et signatures restent une démonstration dans ce navigateur.</p><div class="pwa-help-actions"><button class="btn" type="button" data-pwa-close>J’ai compris</button></div></div>`;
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
      window.alert('Installer Palatin : utilisez le menu de votre navigateur, ou Partager puis Ajouter à l’écran d’accueil sur iPhone et iPad.');
    }
  }

  function watchRegistration(value) {
    registration = value;
    function checkWaiting() {
      const waiting=registration.waiting;
      state.updateAvailable = reloadPending || Boolean(waiting && navigator.serviceWorker.controller && !['activating','activated','redundant'].includes(waiting.state));
      refreshUI();
    }
    checkWaiting();
    registration.addEventListener('updatefound', () => {
      const worker = registration.installing;
      if (!worker) return;
      worker.addEventListener('statechange', () => {
        if (worker.state === 'installed' || worker.state === 'activated') {
          state.offlineReady = true;
          checkWaiting();
        }
      });
    });
  }

  async function register() {
    if (!state.supported) return;
    try {
      const value = await navigator.serviceWorker.register(new URL('sw.js', baseURL).href, {
        scope: baseURL.href,
        updateViaCache: 'none'
      });
      watchRegistration(value);
      const ready = await navigator.serviceWorker.ready;
      if (ready.scope === baseURL.href) state.offlineReady = true;
      refreshUI();
    } catch {
      // Installation remains optional. A denied service worker never blocks the app.
      state.offlineReady = false;
      refreshUI();
    }
  }

  window.addEventListener('beforeinstallprompt', event => {
    event.preventDefault();
    deferredInstall = event;
    state.installable = true;
    refreshUI();
  });
  window.addEventListener('appinstalled', () => {
    deferredInstall = null;
    state.installed = true;
    state.installable = false;
    refreshUI();
  });
  standalone.addEventListener?.('change', event => {
    state.installed = event.matches || navigator.standalone === true;
    refreshUI();
  });
  window.addEventListener('online', () => {
    state.online = true;
    refreshUI();
    registration?.update().catch(() => {});
  });
  window.addEventListener('offline', () => { state.online = false; refreshUI(); });
  if (state.supported) navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!applyingUpdate) return;
    applyingUpdate = false;
    reloadPending = true;
    state.updateAvailable = true;
    if (editsOrDialogOpen()) {
      notify('La mise à jour est prête. Enregistrez votre travail avant de recharger.');
      refreshUI();
    } else window.location.reload();
  });
  document.addEventListener('click', event => {
    const button = event.target.closest('[data-install], [data-pwa-install], [data-update], [data-install-help], [data-pwa-close]');
    if (!button) return;
    event.preventDefault();
    if (button.hasAttribute('data-pwa-close')) document.querySelector('#pwa-help-dialog')?.close();
    else if (button.hasAttribute('data-update')) update();
    else if (button.hasAttribute('data-install-help')) help();
    else install();
  });
  window.CourierPWA = Object.freeze({ getState: () => ({ ...state }), refreshUI, install, update, help });
  refreshUI();
  if (document.readyState === 'complete') register();
  else window.addEventListener('load', register, { once: true });
})();
