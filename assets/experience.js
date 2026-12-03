/* Apparence, navigation adaptative et interactions, sans recréer les formulaires. */
(function () {
  const desktop = window.matchMedia('(min-width: 1101px)');
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const key = 'courier-rony:sidebar-collapsed';
  let collapsed = false, drawerOpen = false, opener = null, density = 'compact', paperObserver = null;
  let feedbackLayer = null;
  const feedbackEffects = new Map();
  try { collapsed = localStorage.getItem(key) === 'true'; density = localStorage.getItem('courier-rony:density') === 'comfortable' ? 'comfortable' : 'compact'; } catch (_) {}
  const nav = () => document.getElementById('roles');
  const topToggle = () => document.querySelector('.workspace-topbar [data-menu-toggle]');
  function themeControls() {
    const dark = document.documentElement.dataset.theme === 'dark';
    document.querySelectorAll('[data-theme-toggle]').forEach(button => {
      button.setAttribute('aria-pressed', String(dark));
      button.setAttribute('aria-label', dark ? 'Activer le mode clair' : 'Activer le mode sombre');
      button.title = dark ? 'Activer le mode clair' : 'Activer le mode sombre';
      const label = button.querySelector('.theme-label');
      if (label) label.textContent = dark ? 'Mode clair' : 'Mode sombre';
    });
  }
  function syncMenu() {
    const signedIn = document.body.classList.contains('authenticated');
    const mobileOpen = signedIn && !desktop.matches && drawerOpen;
    document.body.classList.toggle('nav-collapsed', collapsed);
    document.body.classList.toggle('mobile-nav-open', mobileOpen);
    const menu = nav(), backdrop = document.getElementById('nav-backdrop');
    if (menu) {
      menu.inert = !signedIn || (!desktop.matches && !mobileOpen);
      if (mobileOpen) { menu.setAttribute('role', 'dialog'); menu.setAttribute('aria-modal', 'true'); }
      else { menu.removeAttribute('role'); menu.removeAttribute('aria-modal'); }
    }
    for (const selector of ['#app', '.site-footer', '#pwa-update-notice']) {
      const element = document.querySelector(selector);
      if (element) element.inert = mobileOpen;
    }
    if (backdrop) backdrop.hidden = !mobileOpen;
    document.querySelectorAll('[data-menu-toggle]').forEach(button => {
      const expanded = desktop.matches ? !collapsed : mobileOpen;
      button.setAttribute('aria-expanded', String(expanded));
      button.setAttribute('aria-controls', 'roles');
      button.setAttribute('aria-label', expanded ? (desktop.matches ? 'Réduire le menu' : 'Fermer le menu') : 'Ouvrir le menu');
      button.title = button.getAttribute('aria-label');
    });
  }
  function closeDrawer(restore = true) {
    const wasOpen = drawerOpen;
    drawerOpen = false;
    syncMenu();
    if (restore && wasOpen) (opener?.isConnected ? opener : topToggle())?.focus();
  }
  function toggleMenu(button) {
    if (desktop.matches) {
      collapsed = !collapsed;
      try { localStorage.setItem(key, String(collapsed)); } catch (_) {}
      syncMenu();
      setTimeout(() => typeof fit === 'function' && fit(), (reducedMotion.matches || document.body.dataset.accountReduceMotion === 'true') ? 0 : 260);
      return;
    }
    if (drawerOpen) return closeDrawer();
    opener = button;
    drawerOpen = true;
    syncMenu();
    nav()?.querySelector('.sidebar-collapse')?.focus();
  }
  function densityControls() {
    document.body.dataset.density = density;
    document.querySelectorAll('[data-density-toggle]').forEach(button => {
      const compact = density === 'compact';
      button.setAttribute('aria-pressed', String(compact));
      button.setAttribute('aria-label', compact ? 'Activer l’affichage aéré' : 'Activer l’affichage compact');
      button.title = button.getAttribute('aria-label');
      const label = button.querySelector('.control-label');
      if (label) label.textContent = compact ? 'Affichage aéré' : 'Affichage compact';
    });
  }
  function transferLoginGlow(state) {
    if (!state.login || (reducedMotion.matches || document.body.dataset.accountReduceMotion === 'true')) return;
    const target = document.querySelector('.workspace-topbar') || document.querySelector('.siga-login-card');
    if (target === state.glow) return;
    state.glow?.classList.remove('siga-activation-glow');
    state.glow = target;
    state.glow?.classList.add('siga-activation-glow');
  }
  function refreshUI() {
    const hadDrawer = drawerOpen;
    closeDrawer(false);
    themeControls();
    densityControls();
    // A pointer may be held long enough for its first frame to precede submit.
    // Transfer the still-active login cue when authentication replaces the card.
    for (const state of feedbackEffects.values()) transferLoginGlow(state);
    paperObserver?.disconnect();
    const stage = document.querySelector('.pstage');
    if (stage && 'ResizeObserver' in window) { let width = -1; paperObserver = new ResizeObserver(entries => { const next = entries[0].contentRect.width; if (next > 0 && Math.abs(next - width) > .5) { width = next; if (typeof fit === 'function') fit(); } }); paperObserver.observe(stage); }
    window.CourierPWA?.refreshUI();
    if (hadDrawer) document.getElementById('app')?.focus({ preventScroll: true });
  }
  function clearFeedback(effect) {
    const state = feedbackEffects.get(effect);
    if (!state) return;
    clearTimeout(state.timer);
    state.circle.remove(); effect.remove(); state.glow?.classList.remove('siga-activation-glow');
    feedbackEffects.delete(effect);
    if (!feedbackEffects.size && feedbackLayer) {
      try { feedbackLayer.hidePopover?.(); } catch (_) {}
      feedbackLayer.hidden = true;
    }
  }
  function raiseFeedback() {
    if (!feedbackLayer || !feedbackEffects.size || (reducedMotion.matches || document.body.dataset.accountReduceMotion === 'true')) return;
    if (typeof feedbackLayer.showPopover !== 'function') {
      const surface = [...document.querySelectorAll('dialog[open]')].at(-1) || document.body;
      if (feedbackLayer.parentNode !== surface) surface.appendChild(feedbackLayer);
    }
    feedbackLayer.hidden = false;
    // A manual popover stays above native dialogs, without taking focus or
    // intercepting input. The fallback is a fixed, pointer-transparent layer.
    try {
      if (feedbackLayer.matches(':popover-open')) feedbackLayer.hidePopover();
      feedbackLayer.showPopover?.();
    } catch (_) {}
  }
  function wave(button, x, y) {
    if (button.disabled || button.closest('[aria-disabled="true"]') || (reducedMotion.matches || document.body.dataset.accountReduceMotion === 'true') || button.closest('.paper')) return;
    const rect = button.getBoundingClientRect(), circle = document.createElement('span');
    if (!rect.width || !rect.height) return;
    circle.className = 'button-wave';
    circle.setAttribute('aria-hidden', 'true');
    circle.style.setProperty('--wave-x', (x ?? rect.width / 2) + 'px');
    circle.style.setProperty('--wave-y', (y ?? rect.height / 2) + 'px');
    button.appendChild(circle);
    if (!feedbackLayer) {
      feedbackLayer = document.createElement('div');
      feedbackLayer.id = 'siga-feedback-layer';
      feedbackLayer.setAttribute('aria-hidden', 'true');
      feedbackLayer.setAttribute('popover', 'manual');
      feedbackLayer.inert = true;
      document.body.appendChild(feedbackLayer);
    }
    while (feedbackEffects.size >= 8) clearFeedback(feedbackEffects.keys().next().value);
    const effect = document.createElement('span');
    effect.className = 'siga-feedback-effect';
    effect.style.setProperty('--feedback-x', (rect.left + (x ?? rect.width / 2)) + 'px');
    effect.style.setProperty('--feedback-y', (rect.top + (y ?? rect.height / 2)) + 'px');
    effect.style.setProperty('--feedback-left', rect.left + 'px');
    effect.style.setProperty('--feedback-top', rect.top + 'px');
    effect.style.setProperty('--feedback-width', rect.width + 'px');
    effect.style.setProperty('--feedback-height', rect.height + 'px');
    feedbackLayer.appendChild(effect);
    const state = { circle, timer: setTimeout(() => clearFeedback(effect), 760), glow: null,
      login: Boolean(button.closest('#lf') && (button.type === 'submit' || button.classList.contains('siga-login-submit'))) };
    feedbackEffects.set(effect, state);
    raiseFeedback();
    window.requestAnimationFrame(() => {
      if (!feedbackEffects.has(effect) || (reducedMotion.matches || document.body.dataset.accountReduceMotion === 'true')) return;
      // Business handlers may already have replaced the button or opened a
      // dialog. Keep the feedback at its viewport coordinates after rendering.
      raiseFeedback();
      transferLoginGlow(state);
    });
  }
  window.addEventListener('pointerdown', event => {
    const button = event.target.closest('button');
    if (!button || event.button !== 0) return;
    const rect = button.getBoundingClientRect();
    wave(button, event.clientX - rect.left, event.clientY - rect.top);
  }, true);
  // Window capture runs before route handlers which may replace the target or
  // stop propagation. Keyboard and assistive activation have no pointerdown.
  window.addEventListener('click', event => {
    const button = event.target.closest('button');
    if (button && event.detail === 0) wave(button);
  }, true);
  reducedMotion.addEventListener('change', () => {
    if ((reducedMotion.matches || document.body.dataset.accountReduceMotion === 'true')) for (const effect of [...feedbackEffects.keys()]) clearFeedback(effect);
  });
  document.addEventListener('click', event => {
    const button = event.target.closest('button');
    if (!button) return;
    if (button.hasAttribute('data-menu-toggle')) return toggleMenu(button);
    if (button.hasAttribute('data-menu-close')) return closeDrawer();
    if (button.hasAttribute('data-theme-toggle')) {
      window.CourierAppearance?.setTheme(document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark');
      return;
    }
    if (button.hasAttribute('data-density-toggle')) { density = density === 'compact' ? 'comfortable' : 'compact'; try { localStorage.setItem('courier-rony:density', density); } catch (_) {} densityControls(); window.dispatchEvent(new CustomEvent('courier:densitychange',{detail:{density}})); if (typeof fit === 'function') fit(); return; }
    if (button.hasAttribute('data-editor-view')) {
      document.body.dataset.editorView = button.dataset.editorView;
      document.querySelectorAll('button[data-editor-view]').forEach(control => control.setAttribute('aria-pressed', String(control === button)));
      if (typeof fit === 'function') fit();
    }
  });
  document.addEventListener('keydown', event => {
    if (!drawerOpen || desktop.matches || !document.getElementById('modal').hidden || document.querySelector('dialog[open]')) return;
    if (event.key === 'Escape') { event.preventDefault(); closeDrawer(); return; }
    if (event.key !== 'Tab') return;
    const controls = [...nav().querySelectorAll('a[href],button:not(:disabled),input:not(:disabled),select:not(:disabled),textarea:not(:disabled),summary')].filter(element => !element.hidden && element.getClientRects().length);
    const first = controls[0], last = controls[controls.length - 1];
    if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); }
    else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
  });
  desktop.addEventListener('change', () => { const focusInMenu = nav()?.contains(document.activeElement); closeDrawer(false); if (!desktop.matches && focusInMenu) topToggle()?.focus(); if (typeof fit === 'function') fit(); });
  window.addEventListener('courier:themechange', themeControls);
  window.addEventListener('storage', event => { if (event.key === key) { collapsed = event.newValue === 'true'; syncMenu(); } });
  window.CourierExperience = { refreshUI, closeMenu: closeDrawer, setDensity(value) { if(!['comfortable','compact'].includes(value))return;density=value;try{localStorage.setItem('courier-rony:density',density);}catch(_){}densityControls(); }, getDensity:()=>density, revealMenu() { if (desktop.matches ? collapsed : !drawerOpen) toggleMenu(topToggle()); } };
  refreshUI();
})();
