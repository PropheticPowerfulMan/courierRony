/* Reprise des formulaires SIGA : copie de saisie uniquement, sans écriture métier. */
(function () {
  'use strict';
  const base = window.PalatinCorrespondence;
  if (!base || base.sigaModuleDrafts) return;
  const recordScreens = ['edit', 'review', 'view'];
  const adminTabs = ['cadre', 'settings', 'backup', 'holidays', 'audit'];
  const clone = value => JSON.parse(JSON.stringify(value));
  const text = (value, max = 100000) => typeof value === 'string' && value.length <= max;
  const identity = value => text(value, 128) && /^[a-z0-9_:-]+$/i.test(value);
  const app = () => document.getElementById('app');
  function fieldKey(node) {
    if (['password', 'file'].includes(String(node.type).toLowerCase()) || node.hasAttribute?.('data-sensitive') || [node.id,node.name].some(value=>/password|passwd|passphrase|(?:^|[-_])(?:pin|secret)(?:$|[-_])/i.test(String(value||''))) || /(?:current|new)-password/.test(String(node.autocomplete||''))) return null;
    if (node.id) return { kind: 'id', key: node.id };
    if (node.dataset.df !== undefined) return { kind: 'df', key: node.dataset.df };
    if (node.dataset.dg !== undefined) return { kind: 'dg', key: node.dataset.dg };
    if (node.dataset.dall !== undefined) return { kind: 'dall', key: '' };
    return null;
  }
  const fields = () => [...(app()?.querySelectorAll('input, textarea, select') || [])].filter(node => fieldKey(node));
  function validFile(data) {
    if (data === null) return true;
    if (!text(data, 2000200)) return false;
    const match = data.match(/^data:(application\/pdf|image\/jpeg|image\/png);base64,([a-z0-9+/]+={0,2})$/i);
    if (!match || match[2].length % 4 !== 0 || match[2].length * .75 - (match[2].endsWith('==') ? 2 : match[2].endsWith('=') ? 1 : 0) > 1500000) return false;
    if (typeof sigaValidDocumentData === 'function') return sigaValidDocumentData(data);
    return match[1] === 'application/pdf' ? match[2].startsWith('JVBERi') : match[1] === 'image/png' ? match[2].startsWith('iVBORw0KGgo') : match[2].startsWith('/9j/');
  }
  function libraryDraft(value) {
    if (!value || value.loading === true || value.loadError !== undefined && !text(value.loadError, 500) || !text(value.type, 200) || !text(value.ref, 5000) || !text(value.date, 32) || !text(value.name, 500) || typeof value.all !== 'boolean' || !Array.isArray(value.agents) || value.agents.length > 600 || value.agents.some(id => !identity(id)) || !validFile(value.data)) throw Error('La pièce en cours ne peut pas être protégée. Attendez la fin du chargement ou sélectionnez de nouveau un fichier valide.');
    return { type: value.type, ref: value.ref, date: value.date, name: value.name, all: value.all, agents: [...value.agents], data: value.data, loadError: value.loadError || '' };
  }
  function captureDraft() {
    if (recordScreens.includes(V.screen)) return base.captureDraft();
    if (!U || ['finance', 'office', 'decisions', 'resources', 'attendance'].includes(V.screen)) return null;
    const module = typeof SIGA_MOD === 'string' ? SIGA_MOD : 'courrier';
    if (module === 'absences' || !sigaAvailableModules().includes(module)) throw Error('Cet espace SIGA ne peut pas être sauvegardé pour le compte actif.');
    const nodes = fields();
    if (nodes.length > 600) throw Error('Ce formulaire dépasse la capacité de protection des saisies.');
    const values = nodes.map(node => {
      if (!text(node.value)) throw Error('Une saisie dépasse la capacité de protection automatique.');
      return { ...fieldKey(node), value: node.value, checked: Boolean(node.checked), type: String(node.type || '').toLowerCase() };
    });
    const workflowType = module === 'workflow' ? values.find(field => field.kind === 'id' && field.key === 'siga-wftype')?.value ?? (typeof SIGA_WORKFLOW_TYPE === 'string' ? SIGA_WORKFLOW_TYPE : 'conge') : null;
    if (workflowType !== null && (typeof T === 'undefined' || !Object.hasOwn(T, workflowType))) throw Error('Le type de circuit sélectionné est inconnu.');
    const selectedFile = app()?.querySelector('input[data-dfile]')?.files?.[0];
    if (selectedFile && (typeof LIBF === 'undefined' || !LIBF.data || LIBF.name !== selectedFile.name)) throw Error('Attendez la fin du chargement de la pièce avant la mise à jour.');
    const focusIndex = nodes.indexOf(document.activeElement);
    const focus = focusIndex < 0 ? null : { index: focusIndex, start: nodes[focusIndex].selectionStart, end: nodes[focusIndex].selectionEnd };
    return {
      version: 1, kind: 'siga-module', userId: U.id, module,
      ...(module === 'workflow' ? { workflowType } : {}),
      adminTab: adminTabs.includes(SIGA_ADMIN_TAB) ? SIGA_ADMIN_TAB : 'cadre',
      staffEditId: SIGA_STAFF_EDIT_ID === null ? null : String(SIGA_STAFF_EDIT_ID),
      staffTransferId: typeof SIGA_STAFF_TRANSFER_ID === 'undefined' || SIGA_STAFF_TRANSFER_ID === null ? null : String(SIGA_STAFF_TRANSFER_ID),
      staffDeleteId: typeof SIGA_STAFF_DELETE_ID === 'undefined' || SIGA_STAFF_DELETE_ID === null ? null : String(SIGA_STAFF_DELETE_ID),
      tab: Number.isInteger(V.tab) && V.tab >= 0 && V.tab <= 20 ? V.tab : 0,
      library: U.role === 'sec' && typeof LIBF !== 'undefined' ? libraryDraft(LIBF) : null,
      fields: values, sections: [...(app()?.querySelectorAll('details') || [])].map(node => node.open),
      focus, scrollY: Math.max(0, Number(window.scrollY) || 0), scrollTop: Math.max(0, Number(app()?.scrollTop) || 0)
    };
  }
  function restoreDraft(snapshot) {
    if (U && typeof sigaIsActiveUser === 'function' && !sigaIsActiveUser(U)) return { ok: false, message: 'Ce profil n’est plus actif. La sauvegarde est conservée pour export.' };
    if (snapshot?.kind !== 'siga-module') return base.restoreDraft(snapshot);
    try {
      if (!U || snapshot.version !== 1 || snapshot.userId !== U.id || !identity(snapshot.module) || snapshot.module === 'absences' || ['finance', 'office', 'decisions', 'resources', 'attendance'].includes(snapshot.module) || !sigaAvailableModules().includes(snapshot.module)) throw Error('Ce brouillon SIGA ne correspond pas au compte ou au module autorisé.');
      if (!adminTabs.includes(snapshot.adminTab) || !Number.isInteger(snapshot.tab) || snapshot.tab < 0 || snapshot.tab > 20 || snapshot.staffEditId !== null && !identity(snapshot.staffEditId)) throw Error('La vue SIGA sauvegardée est invalide.');
      const transferId = snapshot.staffTransferId ?? null, deleteId = snapshot.staffDeleteId ?? null;
      if ([transferId, deleteId].some(id => id !== null && !identity(id)) || [snapshot.staffEditId, transferId, deleteId].filter(id => id !== null).length > 1 || (transferId !== null || deleteId !== null) && (U.role !== 'dir' || snapshot.module !== 'personnel')) throw Error('La fiche de mouvement du personnel n’est pas autorisée.');
      if (!Array.isArray(snapshot.fields) || snapshot.fields.length > 600 || snapshot.fields.some(field => !field || !['id', 'df', 'dg', 'dall'].includes(field.kind) || !text(field.key, 128) || field.kind !== 'dall' && !identity(field.key) || !text(field.value) || typeof field.checked !== 'boolean' || !text(field.type, 40) || ['password', 'file'].includes(field.type)) || !Array.isArray(snapshot.sections) || snapshot.sections.length > 600 || snapshot.sections.some(open => typeof open !== 'boolean')) throw Error('La structure des saisies SIGA est invalide.');
      const workflowField = snapshot.fields.find(field => field.kind === 'id' && field.key === 'siga-wftype');
      const workflowType = snapshot.module === 'workflow' ? snapshot.workflowType === undefined ? workflowField?.value ?? 'conge' : snapshot.workflowType : null;
      if (snapshot.workflowType !== undefined && snapshot.module !== 'workflow' || snapshot.module === 'workflow' && (typeof workflowType !== 'string' || typeof T === 'undefined' || !Object.hasOwn(T, workflowType) || workflowField && workflowField.value !== workflowType)) throw Error('Le type de circuit sauvegardé est inconnu ou incohérent.');
      if (snapshot.library && U.role !== 'sec') throw Error('La pièce sauvegardée est réservée au secrétariat.');
      const library = snapshot.library ? libraryDraft(snapshot.library) : null;
      const addingPerson = snapshot.fields.some(field => field.kind === 'id' && field.key === 'siga-new-name');
      if (addingPerson && (snapshot.module !== 'personnel' || !['sec', 'dir'].includes(U.role))) throw Error('La création de fiche n’est pas disponible dans cet espace.');
      base.dismiss();
      SIGA_MOD = snapshot.module; SIGA_ADMIN_TAB = snapshot.adminTab; SIGA_STAFF_EDIT_ID = snapshot.staffEditId;
      if (workflowType !== null && typeof SIGA_WORKFLOW_TYPE !== 'undefined') SIGA_WORKFLOW_TYPE = workflowType;
      if (typeof SIGA_STAFF_TRANSFER_ID !== 'undefined') SIGA_STAFF_TRANSFER_ID = transferId;
      if (typeof SIGA_STAFF_DELETE_ID !== 'undefined') SIGA_STAFF_DELETE_ID = deleteId;
      V = { ...V, role: U.role, me: U.me || 'cb1', screen: 'list', tab: snapshot.tab, id: null };
      if (library) LIBF = clone(library);
      render();
      if (addingPerson && !document.getElementById('siga-new-name')) sigaHandleMx({ dataset: { mx: 'person-add' } });
      const available = fields();
      const targets = snapshot.fields.map(field => available.find(node => { const key = fieldKey(node); return key.kind === field.kind && key.key === field.key && String(node.type || '').toLowerCase() === field.type; }));
      if (targets.some(node => !node)) throw Error('Un champ SIGA n’est plus disponible. La sauvegarde reste conservée pour export.');
      snapshot.fields.forEach((field, index) => { targets[index].value = field.value; if (targets[index].value !== field.value) throw Error('Un champ ne peut plus être restauré tel quel. Votre sauvegarde est conservée.'); if (['checkbox', 'radio'].includes(field.type)) targets[index].checked = field.checked; });
      window.SigaLibraryStatus?.();
      const sections = [...(app()?.querySelectorAll('details') || [])];
      snapshot.sections.forEach((open, index) => { if (sections[index]) sections[index].open = open; });
      const focus = snapshot.focus;
      if (focus && Number.isInteger(focus.index) && focus.index >= 0 && focus.index < targets.length) {
        const node = targets[focus.index]; node.focus({ preventScroll: true });
        if (Number.isInteger(focus.start) && Number.isInteger(focus.end) && focus.start >= 0 && focus.end >= focus.start && focus.end <= node.value.length) { try { node.setSelectionRange(focus.start, focus.end); } catch (_) {} }
      }
      if (app()) app().scrollTop = Number.isFinite(snapshot.scrollTop) ? Math.max(0, snapshot.scrollTop) : 0;
      window.scrollTo?.(0, Number.isFinite(snapshot.scrollY) ? Math.max(0, snapshot.scrollY) : 0);
      return { ok: true };
    } catch (error) { return { ok: false, message: error.message || 'La reprise des saisies SIGA a échoué. La sauvegarde est conservée.' }; }
  }
  window.PalatinCorrespondence = Object.freeze({ ...base, captureDraft, restoreDraft, sigaModuleDrafts: true });
})();
