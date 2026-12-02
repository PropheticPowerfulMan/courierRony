/* Presentation only: results never retry, save, submit, or discard business data. */
(function (root, factory) {
  const exported = factory();
  if (typeof module === 'object' && module.exports) module.exports = exported;
  if (root?.document) root.SigaFeedback = Object.freeze(exported.createFeedback(root));
})(typeof window === 'undefined' ? globalThis : window, function () {
  'use strict';
  const titles = { success: 'Opération réussie', error: 'Opération impossible', warning: 'Vérification nécessaire', info: 'Information' };
  function inferKind(message) {
    const text = String(message).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
    if (/impossible|echou|erreur|indisponible|invalide|incorrect|introuvable|incompatible|non autoris|refus|insuffisant|ne (?:peut|peuvent|pouvez)|n['’](?:est|a|ont).*pas/.test(text)) return 'error';
    if (/^(?:indiquez|choisissez|selectionnez|ecrivez|terminez|renseignez|verifiez)|reserv[eé]|seul[es]? |circuit a configurer|aucun|deja|limite|depasse|attention|en cours|a change|ont change|reste ouverte|reste ouvert|doit |doivent /.test(text)) return 'warning';
    if (/enregistr|mis a jour|mise a jour|modifie|corrige|supprime|transmis|envoye|signe|valide|desactive|copie|exporte|ajoute|annule|cloture|reinitialise|sauvegarde|restaure|recupere|retire|classe|termine|rouvert|epingle|installation demandee/.test(text)) return 'success';
    return 'info';
  }
  function normalizeFeedback(input, options = {}) {
    const source = input && typeof input === 'object' ? input : { message: input };
    const value = { ...source, ...options };
    const message = String(value.message ?? '').trim();
    const kind = Object.hasOwn(titles, value.kind) ? value.kind : inferKind(message);
    let timeout = kind === 'success' && value.autoClose !== false ? 6000 : 0;
    if (kind === 'success' && Number.isFinite(value.timeout)) timeout = value.timeout <= 0 ? 0 : Math.max(2000, Math.min(15000, value.timeout));
    if (value.autoClose === false || kind !== 'success') timeout = 0;
    return { message, kind, title: String(value.title || titles[kind]).trim(), timeout, returnFocus: value.returnFocus || null, count: 1, paused: false };
  }
  function createFeedback(env) {
    const doc = env.document;
    const setTimer = (env.setTimeout || setTimeout).bind(env), cancelTimer = (env.clearTimeout || clearTimeout).bind(env);
    let dialog = null, current = null, timer = null, scheduled = false, destroyed = false, invalidScheduled = false;
    const queue = [];
    const invalidFields = [];
    const paths = { success: '<path d="m6 12 4 4 8-9"/>', error: '<path d="m8 8 8 8M16 8l-8 8"/>', warning: '<path d="M12 7v6M12 17h.01"/>', info: '<path d="M12 11v6M12 7h.01"/>' };
    function blocked() {
      return Boolean(env.CourierPWA?.getState?.().updateAvailable || doc.querySelector('#pwa-update-dialog[open],#siga-account-dialog[open]'));
    }
    function schedule() {
      if (scheduled || destroyed) return;
      scheduled = true;
      Promise.resolve().then(() => { scheduled = false; pump(); });
    }
    function clearTimer() { if (timer !== null) cancelTimer(timer); timer = null; }
    function pause() {
      if (!current) return;
      current.paused = true; clearTimer();
      const progress = dialog?.querySelector('[data-feedback-timer]'); if (progress) progress.hidden = true;
    }
    function ensureDialog() {
      if (dialog?.isConnected) return dialog;
      if (!doc.body) return null;
      const node = doc.createElement('dialog');
      if (typeof node.showModal !== 'function') return null;
      node.id = 'siga-feedback-dialog'; node.className = 'siga-feedback-dialog';
      node.setAttribute('aria-labelledby', 'siga-feedback-title'); node.setAttribute('aria-describedby', 'siga-feedback-message siga-feedback-repeat'); node.setAttribute('aria-modal', 'true');
      node.setAttribute('closedby', 'closerequest');
      node.innerHTML = '<div class="siga-feedback-content"><div class="siga-feedback-top"><span class="siga-feedback-kicker">SIGA · RÉSULTAT</span><button type="button" class="siga-feedback-close" data-feedback-close aria-label="Fermer le résultat">×</button></div><span class="siga-feedback-symbol" data-feedback-symbol aria-hidden="true"></span><h2 id="siga-feedback-title"></h2><p id="siga-feedback-message"></p><p id="siga-feedback-repeat" class="siga-feedback-repeat" hidden></p><p class="siga-feedback-queue" data-feedback-queue hidden></p><div class="siga-feedback-actions"><button type="button" class="btn" data-feedback-ack autofocus>Compris</button></div><div class="siga-feedback-timer" data-feedback-timer aria-hidden="true" hidden></div></div>';
      node.addEventListener('click', event => { event.stopPropagation(); if (event.target.closest?.('[data-feedback-close],[data-feedback-ack]')) dismiss(); });
      node.addEventListener('cancel', event => { event.preventDefault(); event.stopPropagation(); dismiss(); });
      node.addEventListener('keydown', event => { if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); dismiss(); } else pause(); });
      node.addEventListener('pointerdown', pause);
      node.addEventListener('close', () => { if (current && !node.open) finish(true); });
      doc.body.append(node); dialog = node;
      return node;
    }
    function paint() {
      if (!current || !dialog) return;
      dialog.dataset.kind = current.kind;
      dialog.setAttribute('role', current.kind === 'error' || current.kind === 'warning' ? 'alertdialog' : 'dialog');
      dialog.querySelector('#siga-feedback-title').textContent = current.title;
      dialog.querySelector('#siga-feedback-message').textContent = current.message;
      dialog.querySelector('[data-feedback-symbol]').innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/>' + paths[current.kind] + '</svg>';
      const repeated = dialog.querySelector('#siga-feedback-repeat'); repeated.hidden = current.count < 2; repeated.textContent = current.count > 1 ? 'Ce résultat a été signalé ' + current.count + ' fois.' : '';
      const pending = dialog.querySelector('[data-feedback-queue]'); pending.hidden = !queue.length; pending.textContent = queue.length ? queue.length + ' autre(s) résultat(s) à consulter.' : '';
    }
    function restoreFocus(item) {
      if (!item || blocked()) return;
      const active = doc.activeElement;
      if (active && active !== doc.body && active !== dialog && !dialog?.contains(active) && active !== item.opener) return;
      const target = item.returnFocus || item.opener;
      if (target?.isConnected && !target.disabled && !target.closest?.('[inert]')) {
        try { target.focus({ preventScroll: true }); } catch (_) { /* A removed control does not block acknowledgment. */ }
      }
    }
    function finish(restore) {
      if (!current) return;
      clearTimer();
      const previous = current; current = null;
      if (dialog?.open) dialog.close();
      if (restore && !queue.length) restoreFocus(previous);
      schedule();
    }
    function dismiss() { finish(true); }
    function yieldPriority() {
      if (!current) return;
      clearTimer(); queue.unshift(current); current = null;
      if (dialog?.open) dialog.close();
    }
    function pump() {
      if (destroyed) return;
      if (blocked()) { yieldPriority(); return; }
      if (current || !queue.length) return;
      if (!ensureDialog()) return;
      current = queue.shift(); if (doc.hidden) current.paused = true; paint();
      const progress = dialog.querySelector('[data-feedback-timer]');
      progress.hidden = !current.timeout || current.paused;
      dialog.style.setProperty('--siga-feedback-duration', current.timeout + 'ms');
      try { dialog.showModal(); }
      catch (_) { queue.unshift(current); current = null; return; }
      // Some browsers choose the close icon despite autofocus on a reused dialog.
      dialog.querySelector('[data-feedback-ack]').focus({ preventScroll: true });
      if (blocked()) { yieldPriority(); return; }
      if (current.timeout && !current.paused && !doc.hidden) timer = setTimer(() => finish(true), current.timeout);
    }
    function show(input, options) {
      if (options?.quiet === true || input && typeof input === 'object' && input.quiet === true) return true;
      if (destroyed || !ensureDialog()) return false;
      const item = normalizeFeedback(input, options);
      if (!item.message) return false;
      item.opener = doc.activeElement;
      const duplicate = [current, ...queue].find(value => value && value.kind === item.kind && value.message === item.message && value.title === item.title);
      if (duplicate) { duplicate.count++; paint(); }
      else queue.push(item);
      schedule(); return true;
    }
    function priorityChanged() { if (blocked()) yieldPriority(); schedule(); }
    function visibilityChanged() { if (doc.hidden) pause(); }
    function invalidField(event) {
      const field = event.target;
      if (!field?.form || field.disabled || field.closest?.('#pwa-update-dialog,#siga-account-dialog,#siga-feedback-dialog') || blocked()) return;
      if (!invalidFields.includes(field)) invalidFields.push(field);
      if (invalidScheduled) return;
      invalidScheduled = true;
      Promise.resolve().then(() => {
        invalidScheduled = false;
        const fields = invalidFields.splice(0).filter(value => value.isConnected && !value.disabled);
        if (!fields.length || destroyed) return;
        const lines = fields.map(value => {
          const label = value.getAttribute?.('aria-label') || value.labels?.[0]?.textContent?.trim().replace(/\s+/g, ' ').slice(0, 100) || value.name || value.id || 'Champ du formulaire';
          const validity = value.validity || {};
          const reason = validity.valueMissing ? 'Ce champ est obligatoire.' : validity.typeMismatch ? 'Vérifiez le format de la valeur.' : validity.rangeUnderflow ? 'La valeur minimale est ' + value.min + '.' : validity.rangeOverflow ? 'La valeur maximale est ' + value.max + '.' : value.validationMessage || 'Complétez ou corrigez ce champ.';
          return '• ' + label + ' : ' + reason;
        });
        show({ kind: 'warning', title: 'Formulaire à compléter', message: lines.join('\n'), returnFocus: fields[0] });
      });
      // Keep native constraint validation and its focus/error semantics intact.
      // In particular do not preventDefault(), submit(), or requestSubmit().
    }
    env.addEventListener('courier:pwa-state', priorityChanged);
    doc.addEventListener('visibilitychange', visibilityChanged);
    doc.addEventListener('invalid', invalidField, true);
    // The account lock may be opened without a PWA state event. Observe only
    // dialog lifecycle attributes; no application model or form is inspected.
    const observer = typeof env.MutationObserver === 'function' ? new env.MutationObserver(priorityChanged) : null;
    if (doc.body) observer?.observe(doc.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['open'] });
    return { show, dismiss, getState: () => ({ open: Boolean(dialog?.open), kind: current?.kind || null, message: current?.message || '', pending: queue.length, count: current?.count || 0 }), destroy() {
      destroyed = true; clearTimer(); queue.length = 0; invalidFields.length = 0; current = null; observer?.disconnect();
      env.removeEventListener('courier:pwa-state', priorityChanged); doc.removeEventListener('visibilitychange', visibilityChanged);
      doc.removeEventListener('invalid', invalidField, true);
      if (dialog?.open) dialog.close(); dialog?.remove(); dialog = null;
    } };
  }
  return { normalizeFeedback, inferKind, createFeedback };
});
