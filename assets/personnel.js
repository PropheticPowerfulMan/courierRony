/* Personnel: keep the original form nodes in #app for safe PWA recovery. */
(function (root) {
  'use strict';
  function createPersonnelDialog(env) {
    const doc = env.document;
    let dialog = null, panel = null, baseline = '', recordStamp = '', returnTo = null;
    const snapshot = () => JSON.stringify([...(panel?.querySelectorAll('input,select,textarea') || [])].map(field => [field.id, field.value, Boolean(field.checked)]));
    const active = () => Boolean(dialog?.isConnected && dialog.open);
    const hasUnsaved = () => active() && snapshot() !== baseline;
    function confirmClose() { return !hasUnsaved() || env.confirmDiscard(); }
    function close() {
      if (!confirmClose()) return false;
      env.close();
      return true;
    }
    function mount(container) {
      const nextPanel = container.querySelector('[data-staff-panel]');
      if (!nextPanel) {
        const previous = returnTo;
        dialog = panel = null; baseline = recordStamp = ''; returnTo = null;
        if (previous) {
          const target = [...container.querySelectorAll('button[data-mx]')].find(button => button.dataset.mx === previous.action && button.dataset.id === previous.id);
          (target || container.querySelector('[data-mx="person-add"]'))?.focus({ preventScroll: true });
        }
        return;
      }
      if (nextPanel === panel && active()) return;
      panel = nextPanel;
      dialog = doc.createElement('dialog'); dialog.id = 'personnel-dialog'; dialog.className = 'siga-personnel-dialog';
      dialog.setAttribute('aria-labelledby', panel.getAttribute('aria-labelledby'));
      dialog.setAttribute('closedby', 'closerequest');
      const tools = doc.createElement('div'); tools.className = 'siga-personnel-tools';
      const context = doc.createElement('span'); context.textContent = 'SIGA · PERSONNEL';
      const button = doc.createElement('button'); button.type = 'button'; button.className = 'icon-button';
      button.setAttribute('aria-label', 'Fermer la fenêtre du personnel'); button.dataset.personnelClose = ''; button.textContent = '×';
      tools.append(context, button); dialog.append(tools, panel); container.append(dialog);
      baseline = snapshot(); recordStamp = env.getRecordStamp();
      dialog.addEventListener('cancel', event => { event.preventDefault(); event.stopPropagation(); close(); });
      button.addEventListener('click', close);
      dialog.showModal();
      (panel.querySelector('input:not([disabled]),select:not([disabled]),textarea:not([disabled])') || button).focus({ preventScroll: true });
      dialog.scrollTop = 0;
    }
    function remember(button) {
      if (button?.dataset.mx && /^(staff-edit-contact|staff-edit-grade|staff-transfer-open|staff-delete-open|person-add)$/.test(button.dataset.mx)) returnTo = { action: button.dataset.mx, id: button.dataset.id };
    }
    function verifyCurrent() {
      if (!active() || recordStamp === env.getRecordStamp()) return true;
      env.conflict(); return false;
    }
    return { mount, remember, hasUnsaved, confirmClose, close, verifyCurrent };
  }
  if (typeof module === 'object' && module.exports) module.exports = { createPersonnelDialog };
  else root.SigaPersonnel = createPersonnelDialog({ document: root.document,
    confirmDiscard: () => root.confirm('Des modifications de cette fiche ne sont pas enregistrées. Fermer cette fenêtre ?'),
    close: () => { sigaCloseStaffActions(); render(); },
    getRecordStamp: () => { const code = SIGA_STAFF_TRANSFER_ID || SIGA_STAFF_DELETE_ID || SIGA_STAFF_EDIT_ID; return JSON.stringify((DB.staffDirectory || []).find(person => String(person.code) === String(code)) || null); },
    conflict: () => toast('Cette fiche a changé dans un autre onglet. Votre saisie reste ouverte. Fermez puis rouvrez la fiche pour consulter sa dernière version.', { kind: 'error', title: 'Fiche modifiée' })
  });
})(typeof window !== 'undefined' ? window : globalThis);
