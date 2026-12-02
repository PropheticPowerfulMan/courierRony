/* Fenêtre dédiée aux courriers et reprise locale des saisies après une mise à jour. */
(function () {
  'use strict';
  let active = false, origin = null, opener = null;
  const clone = value => JSON.parse(JSON.stringify(value));
  const screens = ['edit', 'review', 'view'];
  const revision = record => record ? JSON.stringify([record.status, record.log.length, record.log.at(-1)?.t || 0]) : null;
  function begin() {
    if (active) return;
    origin = { ...V, screen: ['finance', 'office'].includes(V.screen) ? V.screen : 'list', id: null };
    opener = document.activeElement;
    active = true;
  }
  function dismiss() {
    const dialog = document.getElementById('correspondence-dialog');
    for (const id of ['modal', 'toast']) {
      const node = document.getElementById(id);
      if (node && dialog?.contains(node)) document.body.appendChild(node);
    }
    if (dialog) { if (dialog.open) dialog.close(); dialog.remove(); }
    document.body.classList.remove('correspondence-open');
    active = false;
  }
  function close() {
    if (document.querySelector('#pwa-update-dialog[open]')) return;
    if (typeof confirmLeave === 'function' && !confirmLeave()) return;
    const route = origin && U ? { ...origin, role: U.role, me: U.me || 'cb1' } : { ...V, screen: 'list', id: null };
    const focus = opener;
    reviewDirty = false; editBaseline = ''; E = null; S = null;
    dismiss(); V = route; render();
    if (focus?.isConnected) focus.focus({ preventScroll: true });
    else document.querySelector('[data-go="new"], .page h2, #app')?.focus({ preventScroll: true });
  }
  function paint(markup) {
    let dialog = document.getElementById('correspondence-dialog');
    if (!dialog) {
      dialog = document.createElement('dialog');
      dialog.id = 'correspondence-dialog'; dialog.className = 'correspondence-dialog siga-record-dialog';
      dialog.setAttribute('aria-labelledby', 'correspondence-title');
      dialog.setAttribute('closedby', 'closerequest');
      dialog.addEventListener('cancel', event => {
        event.preventDefault();
        if (!document.getElementById('modal').hidden) { closeModal(); return; }
        close();
      });
      document.body.appendChild(dialog);
    }
    for (const id of ['modal', 'toast']) {
      const node = document.getElementById(id);
      if (dialog.contains(node)) document.body.appendChild(node);
    }
    const record = V.screen === 'edit' ? E : byId(V.id);
    const title = V.screen === 'edit' ? 'Rédiger le courrier' : V.screen === 'review' ? 'Examiner le courrier' : 'Détail du courrier';
    dialog.innerHTML = `<header class="correspondence-dialog-header"><div><p class="eyebrow">${record?.id ? esc(refOf(record)) : 'NOUVEAU COURRIER'}</p><h2 id="correspondence-title">${title}</h2></div><div class="correspondence-dialog-tools">${themeButton()}<button class="icon-button" data-close-correspondence aria-label="Fermer la fenêtre du courrier" autofocus>${icon('close')}</button></div></header><div class="correspondence-dialog-body">${markup}</div>`;
    for (const id of ['modal', 'toast']) dialog.appendChild(document.getElementById(id));
    document.body.classList.add('correspondence-open');
    if (!dialog.open) dialog.showModal();
    return dialog;
  }
  function captureDraft() {
    if (!U || !screens.includes(V.screen)) return null;
    const record = V.screen === 'edit' ? E : byId(V.id), stored = record?.id ? byId(record.id) : null;
    if (!record) throw Error('Le courrier ouvert ne peut pas être sauvegardé.');
    const dialog = document.getElementById('correspondence-dialog');
    const field = document.activeElement;
    const focus = dialog?.contains(field) ? { k: field.dataset.k, i: field.dataset.i, j: field.dataset.j, note: field.hasAttribute('data-c'), start: field.selectionStart, end: field.selectionEnd } : null;
    return { version: 1, userId: U.id, view: { ...V }, origin: origin ? { ...origin } : { ...V, screen: 'list', id: null }, revision: revision(stored),
      editor: V.screen === 'edit' ? clone(E) : null, baseline: V.screen === 'edit' ? editBaseline : '',
      review: V.screen === 'review' ? { html: U.role === 'sec' ? sanitizeLetterHTML(document.getElementById('paper').innerHTML) : null, note: document.querySelector('[data-c]')?.value || '', checks: [...document.querySelectorAll('[data-chk]')].map(node => node.checked), dirty: reviewDirty } : null,
      sections: [...document.querySelectorAll('#form details')].map(node => node.open), editorView: document.body.dataset.editorView,
      scrollTop: dialog?.querySelector('.correspondence-dialog-body')?.scrollTop || 0, focus };
  }
  function restoreDraft(snapshot) {
    try {
      if (U && typeof sigaIsActiveUser === 'function' && !sigaIsActiveUser(U)) throw Error('Ce profil n’est plus actif. La copie du courrier est conservée pour export.');
      if (!U || snapshot?.version !== 1 || snapshot.userId !== U.id || !screens.includes(snapshot.view?.screen)) throw Error('Ce brouillon n’appartient pas au compte actif.');
      const screen = snapshot.view.screen, id = screen === 'edit' ? snapshot.editor?.id : snapshot.view.id;
      if (id !== null && id !== undefined && (!Number.isSafeInteger(id) || id < 1)) throw Error('La référence du brouillon est invalide.');
      if (screen === 'edit') {
        const draft = snapshot.editor, values = draft?.v;
        if (!values || typeof values !== 'object' || Array.isArray(values) || !Array.isArray(draft.log) || !Array.isArray(values.items) || values.items.length > 100 || values.items.some(row => !Array.isArray(row) || row.length !== 2 || row.some(value => typeof value !== 'string' && typeof value !== 'number')) || Object.entries(values).some(([key, value]) => key !== 'items' && !['string', 'number', 'boolean'].includes(typeof value))) throw Error('La structure du brouillon est invalide. Votre copie est conservée pour export.');
      }
      if (screen === 'review') {
        const review = snapshot.review;
        if (!review || typeof review.note !== 'string' || review.html !== null && typeof review.html !== 'string' || !Array.isArray(review.checks) || review.checks.length > 3 || review.checks.some(value => typeof value !== 'boolean') || typeof review.dirty !== 'boolean') throw Error('La structure du contrôle est invalide. Votre copie est conservée pour export.');
      }
      const record = id ? byId(id) : null;
      if (id && (!record || !vis().some(item => item.id === id) || revision(record) !== snapshot.revision)) throw Error('Ce courrier a changé depuis la sauvegarde. Votre copie est conservée pour export.');
      if (screen === 'edit' && (!snapshot.editor || !Object.hasOwn(T, snapshot.editor.tpl) || snapshot.editor.owner !== U.id || !['brouillon', 'retourne'].includes(snapshot.editor.status) || record && (record.owner !== U.id || !['brouillon', 'retourne'].includes(record.status)))) throw Error('La rédaction de ce courrier ne peut pas être reprise.');
      const expectedReview = record && ((U.role === 'sec' && record.status === 'soumis') || (U.role === 'hier' && record.status === 'visa' && resolve(record.chef || 'cb1').id === U.me) || (U.role === 'dir' && record.status === 'verifie'));
      if (screen === 'review' && !expectedReview) throw Error('Ce contrôle n’est plus disponible pour ce compte.');
      if (screen !== 'edit' && !record) throw Error('Ce courrier est introuvable.');
      dismiss();
      if (typeof SIGA_MOD !== 'undefined') SIGA_MOD = 'courrier';
      V = { role: U.role, me: U.me || 'cb1', screen: ['finance', 'office'].includes(snapshot.origin?.screen) ? snapshot.origin.screen : 'list', tab: Number.isInteger(snapshot.origin?.tab) && snapshot.origin.tab >= 0 && snapshot.origin.tab <= 20 ? snapshot.origin.tab : 0, id: null };
      render(); begin();
      V = { ...V, screen, id: id || null };
      if (screen === 'edit') { E = clone(snapshot.editor); S = E.v; editBaseline = typeof snapshot.baseline === 'string' ? snapshot.baseline : ''; }
      reviewDirty = false; render();
      if (screen === 'edit') editBaseline = typeof snapshot.baseline === 'string' ? snapshot.baseline : '';
      if (screen === 'review' && snapshot.review) {
        const note = document.querySelector('[data-c]'); if (note) note.value = String(snapshot.review.note || '');
        document.querySelectorAll('[data-chk]').forEach((node, index) => { node.checked = snapshot.review.checks?.[index] === true; });
        const button = document.getElementById('okbtn'); if (button) button.disabled = [...document.querySelectorAll('[data-chk]')].some(node => !node.checked);
        if (U.role === 'sec' && typeof snapshot.review.html === 'string') document.getElementById('paper').innerHTML = sanitizeLetterHTML(snapshot.review.html);
        reviewDirty = Boolean(snapshot.review.dirty || snapshot.review.note || snapshot.review.checks?.some(Boolean));
      }
      document.querySelectorAll('#form details').forEach((node, index) => { if (typeof snapshot.sections?.[index] === 'boolean') node.open = snapshot.sections[index]; });
      if (['form', 'preview'].includes(snapshot.editorView)) {
        document.body.dataset.editorView = snapshot.editorView;
        document.querySelectorAll('[data-editor-view]').forEach(node => node.setAttribute('aria-pressed', String(node.dataset.editorView === snapshot.editorView)));
      }
      const dialog = document.getElementById('correspondence-dialog');
      const focus = snapshot.focus;
      const field = focus?.note ? dialog.querySelector('[data-c]') : focus?.k ? [...dialog.querySelectorAll('[data-k]')].find(node => node.dataset.k === focus.k) : focus?.i !== undefined ? [...dialog.querySelectorAll('[data-i]')].find(node => node.dataset.i === focus.i && node.dataset.j === focus.j) : null;
      if (field) { field.focus({ preventScroll: true }); try { field.setSelectionRange(focus.start, focus.end); } catch (_) {} }
      dialog.querySelector('.correspondence-dialog-body').scrollTop = Number(snapshot.scrollTop) || 0;
      fit(); return { ok: true };
    } catch (error) { return { ok: false, message: error.message }; }
  }
  document.addEventListener('click', event => { if (event.target.closest('[data-close-correspondence]')) close(); });
  window.PalatinCorrespondence = Object.freeze({ begin, paint, dismiss, close, captureDraft, restoreDraft, isActive: () => active });
})();
