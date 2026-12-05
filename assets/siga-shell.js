/* SIGA : espace de travail, navigation et intégration du prototype v8. */
let editBaseline = '', reviewDirty = false, sigaTrackedEditor = null;
let sigaRevokedUser = null, sigaRevokedBackup = null;
const sigaActiveSession = () => Boolean(U && (typeof sigaIsActiveUser !== 'function' || sigaIsActiveUser(U)) && window.SigaAccountAuth?.isSessionValid(U.id));
const sigaServiceKeys = ['finance', 'office', 'decisions', 'resources', 'attendance', 'training'];
const sigaService = key => ({ finance: window.CourierFinance, office: window.CourierOffice, decisions: window.SigaDecisions, resources: window.SigaResources, attendance: window.SigaAttendance, training: window.SigaTraining })[key];
const sigaCloseServices = () => { sigaServiceKeys.forEach(key => sigaService(key)?.close?.(true)); window.SigaAccount?.close(true); };
async function sigaPrintLetter() {
  const paper=document.querySelector('#correspondence-dialog[open] #paper');
  if(window.SigaPrint && paper && sigaActiveSession()) {
    const record=V.screen==='edit'?E:byId(V.id), title=T[record?.tpl]?.l || 'Courrier administratif';
    const popup=window.SigaPrint.open({title,seal:false,omitTitle:true,reference:record?refOf(record):'',subtitle:'DANTIC · Correspondance administrative',body:'<section class="siga-letter">'+paper.innerHTML+'</section>',extraCSS:'.siga-letter{font-family:SIGADocument,Arial,sans-serif;font-size:10.5pt;font-style:normal;line-height:1.38}.siga-letter *{font-family:inherit!important;font-style:normal}.siga-letter p{line-height:1.35!important}.siga-letter p[style*="text-indent"]{text-indent:8mm!important}.siga-letter table{border:0;margin:0}.siga-letter td,.siga-letter th{border:0;padding:0}.siga-letter table:has(#visaslot),.siga-letter div:has(>b + #agslot){break-inside:avoid}.siga-letter .sg{font-family:"Segoe Script",cursive!important;font-size:17pt}.siga-letter h1{font-size:18pt;line-height:1.3}.siga-letter h3{font-size:11pt;break-after:avoid}'});
    if(!popup)toast('Autorisez la fenêtre d’impression dans le navigateur.',{kind:'error',title:'Impression indisponible'});
    return Boolean(popup);
  }
  if (document.fonts) { try { await Promise.all([document.fonts.load('400 11pt "Source Sans 3 Print"'), document.fonts.load('700 11pt "Source Sans 3 Print"')]); await document.fonts.ready; } catch (_) {} }
  print();
}
window.SigaPrintLetter = sigaPrintLetter;
window.addEventListener('beforeprint',()=>{const paper=document.querySelector('#correspondence-dialog[open] #paper');if(paper&&window.SigaPrint){const record=V.screen==='edit'?E:byId(V.id);window.SigaPrint.decorateNative(paper,{reference:record?refOf(record):''});}});
window.addEventListener('afterprint',()=>{document.querySelectorAll('.siga-native-print-frame').forEach(node=>{const paper=node.querySelector('#paper');if(paper)node.replaceWith(paper);else node.remove();});document.getElementById('siga-page-margins')?.remove();document.documentElement.classList.remove('siga-margin-brand');});
const sigaScreenFit = fit;
// Print CSS owns A4 dimensions; zooming the preview during print can create a resize loop.
fit = function () { if (window.matchMedia('print').matches) return; sigaScreenFit(); };
window.removeEventListener('resize', sigaScreenFit);
window.addEventListener('resize', fit);
const themeButton = () => `<button class="theme-toggle icon-button" data-theme-toggle type="button" aria-label="Changer le thème" aria-pressed="false"><span class="theme-moon">${icon('moon')}</span><span class="theme-sun">${icon('sun')}</span><span class="theme-label">Apparence</span></button>`;
const sigaEditSnapshot = record => JSON.stringify(record, (key, value) => key === '_snapJson' ? undefined : value);
const hasUnsaved = () => Boolean(V.screen === 'edit' && E && sigaEditSnapshot(E) !== editBaseline || reviewDirty || window.SigaPersonnel?.hasUnsaved?.() || window.SigaAccount?.hasUnsaved?.() || sigaServiceKeys.some(key => sigaService(key)?.hasUnsaved?.()));
const confirmLeave = () => !hasUnsaved() || confirm('Des modifications ne sont pas enregistrées. Quitter cette fenêtre ?');
function closeModal() { const modal = document.getElementById('modal'); if (!modal) return; modal.hidden = true; if (modal.open) modal.close(); }
const sigaModuleNames = { courrier: 'Courriers', personnel: 'Personnel', organigramme: 'Organigramme', 'agent-bureau': 'Mon bureau', archives: 'Archives', workflow: 'Circuits de validation', reporting: 'Rapports & activité', administration: 'Administration', finance: 'Frais de fonctionnement', office: 'Organisation du bureau', decisions: 'Décisions et instructions', resources: 'Matériel et dotations', attendance: 'Présences et pointage', pilotage:'Priorités & échéances', guides:'Guides pratiques', training:'Formation du personnel' };
const sigaModuleIcons = { courrier: 'mail', personnel: 'user', organigramme: 'grid', 'agent-bureau': 'grid', archives: 'file', workflow: 'shield', reporting: 'chart', administration: 'grid', finance: 'wallet', office: 'briefcase', decisions: 'check', resources: 'briefcase', attendance: 'calendar', pilotage:'clock', guides:'help', training:'book' };
function sigaAvailableModules(user=U) {
  if(!user||!['agent','sec','hier','dir'].includes(user.role)||user.active===false||typeof sigaIsActiveUser==='function'&&!sigaIsActiveUser(user))return [];
  const common = user?.role === 'agent' ? ['courrier', 'agent-bureau'] : user?.role === 'hier' ? ['courrier', 'organigramme'] : ['courrier', 'personnel', 'organigramme', 'archives', 'workflow', 'reporting', 'administration'];
  return common.concat(['sec', 'hier', 'dir'].includes(user?.role) ? ['finance', 'office'] : ['office'], ['decisions', 'resources', 'pilotage', 'guides', 'training'], user?.role === 'sec' ? ['attendance'] : []);
}
const sigaInitials = () => U.name.replace(/^(Mr|Mme|Dr)\s+/, '').split(/\s+/).filter(Boolean).slice(0, 2).map(word => word[0]).join('');
const sigaNavKeywords = {courrier:'lettre dossier demande',personnel:'agents equipe contacts grades',organigramme:'structure divisions services hierarchie','agent-bureau':'structure equipe service',archives:'documents classement',workflow:'circuit visa signature processus',reporting:'rapport activite statistiques bilan',administration:'parametres sauvegarde configuration referentiel',finance:'budgets depenses fonctionnement cdf usd',office:'taches agenda calendrier rendez-vous notes annuaire contacts',decisions:'instruction suivi action responsable',resources:'materiel equipements dotations inventaire patrimoine',attendance:'presence pointage listes emargement assiduite reception semaine mensuel',pilotage:'priorites echeances relances action tache urgent',guides:'aide assistance procedures reglage securite',training:'formation personnel manuel handbook documentation pdf apprentissage volumes tutoriel utilisation' };
function sigaNavSearchHTML() { return '<div class="siga-nav-search"><button class="siga-nav-search-toggle" type="button" data-nav-search-open aria-label="Rechercher dans le menu">'+icon('search',18)+'</button><label for="siga-nav-query">Retrouver une rubrique</label><div class="siga-nav-search-field">'+icon('search',16)+'<input id="siga-nav-query" data-nav-query type="search" maxlength="120" placeholder="Un module, un outil…" aria-controls="siga-nav-admin siga-nav-tools siga-nav-learning" aria-describedby="siga-nav-count" autocomplete="off" spellcheck="false"><button class="siga-nav-clear" type="button" data-nav-clear aria-label="Effacer la recherche du menu" hidden>×</button></div><p id="siga-nav-count" class="siga-nav-search-count" data-nav-count role="status" aria-live="polite"></p></div>'; }
function sigaSidebar() {
  const module = sigaServiceKeys.includes(V.screen) ? V.screen : SIGA_MOD;
  const button = key => !sigaAvailableModules().includes(key) ? '' : `<button class="${key === 'training' ? 'siga-training-nav' : ''}" data-siga="${key}" data-nav-keywords="${esc(sigaNavKeywords[key]||'')}" title="${sigaModuleNames[key]}" aria-label="${sigaModuleNames[key]}" ${module === key ? 'aria-current="page"' : ''}>${icon(sigaModuleIcons[key])}<span>${sigaModuleNames[key]}${key === 'training' ? '<small>Manuels & parcours</small>' : ''}</span>${key === 'courrier' && cnt(U.role) ? `<b class="siga-nav-count">${cnt(U.role)}</b>` : ''}</button>`;
  return `<div class="siga-sidebar sidebar"><div class="siga-logo"><img src="./assets/emblem-rdc.jpg" alt="Emblème de la RDC" width="44" height="44"><span><strong>SIGA<span class="siga-logo-dot">.</span></strong><small>DANTIC · ADMINISTRATION</small></span><button class="sidebar-collapse icon-button" data-menu-toggle aria-label="Réduire le menu" aria-controls="roles">${icon('menu')}</button></div>${sigaNavSearchHTML()}<p class="siga-nav-label" data-nav-heading="admin">ESPACE ADMINISTRATIF</p><nav id="siga-nav-admin" class="siga-nav" data-nav-group="admin" aria-label="Modules SIGA">${sigaAvailableModules().filter(key => (!sigaServiceKeys.includes(key) || key === 'attendance')).map(button).join('')}</nav><p class="siga-nav-label" data-nav-heading="tools">MON QUOTIDIEN</p><nav id="siga-nav-tools" class="siga-nav" data-nav-group="tools" aria-label="Outils du bureau">${button('finance')}${button('office')}${button('decisions')}${button('resources')}</nav><p class="siga-nav-label" data-nav-heading="learning">FORMATION</p><nav id="siga-nav-learning" class="siga-nav" data-nav-group="learning" aria-label="Formation du personnel">${button('training')}</nav><p class="siga-nav-empty" data-nav-empty hidden>Aucune rubrique trouvée. Essayez un autre mot ou effacez la recherche.</p><div class="siga-sidebar-bottom"><div class="siga-side-tools">${themeButton()}<button class="icon-button" data-install-help aria-label="Installer SIGA" title="Installer SIGA">${icon('download')}</button></div><div class="siga-local-note">${icon('shield', 16)}<span>Espace de démonstration<small>Données conservées sur cet appareil</small></span></div><div class="siga-profile branch-profile" ${window.SigaBranches?.attributes(U.prof||{})||''}><span class="siga-avatar">${esc(sigaInitials())}</span><span><b>${esc(U.name.replace(/^(Mr|Mme|Dr)\s+/, ''))}</b><small>${esc(ROLES[U.role].n)}</small><button class="siga-profile-settings" type="button" data-settings-open>Réglages de mon compte</button><button class="siga-profile-branch" type="button" data-branch-guide aria-label="Comprendre les couleurs et symboles des services">${window.SigaBranches?.badge(U.prof||{}, {compact:true})||'Atlas des services'}</button></span><button class="icon-button" data-act="logout" title="Se déconnecter" aria-label="Se déconnecter">${icon('logout')}</button></div></div></div>`;
}
function sigaTopbar() {
  const module = sigaServiceKeys.includes(V.screen) ? V.screen : SIGA_MOD;
  return `<div class="siga-topbar workspace-topbar"><div class="siga-topbar-leading"><button class="menu-toggle icon-button" data-menu-toggle aria-controls="roles" aria-label="Ouvrir le menu">${icon('menu')}</button><span class="siga-breadcrumb"><span class="siga-breadcrumb-context">Espace DANTIC</span><span aria-hidden="true">/</span><b>${sigaModuleNames[module] || 'Courriers'}</b></span></div><button class="siga-search-launch" data-command-open>${icon('search', 18)}<span>Rechercher ou accéder à un module</span><kbd>Ctrl K</kbd></button><div class="siga-topbar-tools"><span class="connection-pill" data-connection-status>En ligne</span><button class="icon-button siga-settings-button" type="button" data-settings-open title="Réglages de mon espace" aria-label="Réglages de mon espace">${icon('settings')}<span class="siga-settings-label">Réglages</span></button><button class="icon-button siga-shortcuts-button" type="button" data-keyboard-help title="Raccourcis clavier · F1" aria-label="Raccourcis clavier (F1)" aria-keyshortcuts="F1">${icon('help')}<span class="siga-shortcuts-label">Raccourcis</span></button>${themeButton()}<button class="icon-button" data-install-help title="Installer SIGA" aria-label="Installer SIGA">${icon('download')}</button><span class="siga-avatar" aria-hidden="true">${esc(sigaInitials())}</span></div></div>`;
}
function sigaWelcome() {
  const records = vis(), pending = cnt(U.role), drafts = records.filter(r => ['brouillon', 'retourne'].includes(r.status)).length, completed = records.filter(r => SIGNED.includes(r.status)).length;
  const first = U.prof?.nom?.split(/\s+/).at(-1) || U.name.replace(/^(Mr|Mme|Dr)\s+/, '').split(/\s+/).at(-1);
  const metrics = [['mail', records.length, 'Courriers suivis', 'Dans votre périmètre'], ['clock', pending, 'Actions en attente', 'À traiter dans votre rôle'], ['file', drafts, 'Brouillons & retours', 'Prêts à reprendre'], ['check', completed, 'Courriers validés', 'Signature de direction reçue']];
  return `<section class="siga-overview"><div class="siga-overview-copy"><p class="eyebrow">VOTRE ESPACE DE TRAVAIL</p><h1>Bonjour, ${esc(first)}<span>.</span></h1><p>Les bons dossiers, au bon endroit. Retrouvez l’essentiel de votre activité administrative.</p><div class="siga-quick-actions">${U.prof && U.role !== 'dir' ? `<button class="btn" data-go="new">${icon('plus', 18)} Nouveau courrier</button>` : ''}<button class="btn alt" data-route-search>${icon('search', 18)} Rechercher un dossier</button><button class="btn alt siga-training-shortcut" type="button" data-siga="training">${icon('book', 18)} Formation du personnel</button></div></div><aside class="siga-overview-aside"><span class="siga-date">${icon('calendar', 18)}${new Date().toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' })}</span><strong>Une vue claire.<br>Une action à la fois.</strong><span class="siga-role-pill">${esc(ROLES[U.role].n)}</span><span class="siga-overview-art" aria-hidden="true"></span></aside></section><section class="siga-metrics" aria-label="Indicateurs de votre espace">${metrics.map(([name, value, label, hint], index) => `<article class="siga-metric" data-tone="${['blue', 'red', 'gold', 'green'][index]}"><span class="siga-metric-label">${label}${icon(name, 18)}</span><b>${String(value).padStart(2, '0')}</b><small>${hint}</small></article>`).join('')}</section>`;
}
function sigaLogin() {
  const loginUsers = USERS.filter(user => typeof sigaIsActiveUser !== 'function' || sigaIsActiveUser(user));
  const defaultUser = loginUsers[0] || USERS[0];
  return `<div class="siga-login"><section class="siga-login-intro"><img class="siga-login-watermark" src="./assets/emblem-rdc.jpg" alt="" aria-hidden="true"><div class="siga-login-brand"><img src="./assets/emblem-rdc.jpg" alt="Emblème de la République démocratique du Congo" width="60" height="60"><span><strong>SIGA<span>.</span></strong><small>DANTIC</small></span></div><p class="eyebrow">SYSTÈME INTÉGRÉ DE GESTION ADMINISTRATIVE</p><h1>L’administration,<br>en <em>clair.</em></h1><p class="siga-login-description">Courriers, personnel et ressources du bureau. Un espace cohérent pour organiser le travail et suivre chaque dossier.</p><div class="siga-login-preview" aria-hidden="true"><div><span>VOTRE BUREAU, CONNECTÉ</span><i>Démo</i></div><strong>Chaque dossier<br>trouve sa place.</strong><div class="siga-preview-lines"><span></span><span></span><span></span></div><div class="siga-preview-modules"><b>${icon('mail', 19)} Courriers</b><b>${icon('grid', 19)} Personnel</b><b>${icon('wallet', 19)} Ressources</b></div></div><div class="siga-login-motto"><span>JUSTICE</span><span>PAIX</span><span>TRAVAIL</span></div></section><section class="siga-login-main"><div class="siga-login-utilities">${themeButton()}<button class="icon-button" data-install-help title="Installer SIGA" aria-label="Installer SIGA">${icon('download')}</button></div><div class="siga-login-card"><p class="eyebrow">BIENVENUE DANS SIGA</p><h2>Ouvrir mon espace</h2><p>Choisissez un profil pour découvrir son espace de travail.</p><div class="siga-role-options">${[['agent', 'Agent', 'user'], ['sec', 'Secrétariat', 'mail'], ['hier', 'Supérieur', 'shield'], ['dir', 'Direction', 'briefcase']].flatMap(([role, label, name]) => { const account = loginUsers.find(user => user.role === role); return account ? [[account.id, label, name]] : []; }).map(([id, label, name], i) => `<button type="button" data-fill="${id}" aria-pressed="${i === 0}">${icon(name, 19)}<span>${label}</span></button>`).join('')}</div><form id="lf"><label for="lu">Identifiant de démonstration<input id="lu" value="${defaultUser.u}" autocomplete="username" autocapitalize="none" spellcheck="false" required></label><label for="lp">Mot de passe<span class="siga-password"><input id="lp" value="${window.SigaAccountAuth?.canUseDemo(defaultUser.id)===true?defaultUser.p:''}" type="password" data-sensitive autocomplete="current-password" required><button type="button" data-password aria-label="Afficher le mot de passe">${icon('eye', 18)}</button></span></label><p class="err" id="lerr" role="alert"></p><button class="btn siga-login-submit" type="submit">Accéder à mon espace</button></form><div class="siga-login-notice">${icon('shield', 18)}<p><b>Une démonstration à explorer.</b><br>Identifiants de test uniquement. Courriers, signatures et paiements simulés ; données locales à ce navigateur.</p></div><details class="siga-demo-accounts"><summary>Tous les profils de démonstration</summary><div>${loginUsers.map(u => `<article><span><b>${esc(u.name)}</b><small>${esc(ROLES[u.role].n)}</small><code>${u.u}</code></span><button class="btn alt" data-fill="${u.id}">Utiliser</button></article>`).join('')}</div></details></div><span class="siga-login-footer">RÉPUBLIQUE DÉMOCRATIQUE DU CONGO · DANTIC</span></section></div>`;
}
function sigaEditorSwitch() { return `<div class="editor-view-switch" role="group" aria-label="Affichage du courrier"><button data-editor-view="form" aria-pressed="${V.screen !== 'view'}">${icon('file', 17)} ${V.screen === 'edit' ? 'Rédaction' : 'Suivi & contrôles'}</button><button data-editor-view="preview" aria-pressed="${V.screen === 'view'}">${icon('eye', 17)} Aperçu A4</button></div>`; }
function sigaLibraryStatus() {
  const input = document.querySelector('[data-dfile]'); if (!input) return;
  let status = document.getElementById('siga-file-status');
  if (!status) { status = document.createElement('p'); status.id = 'siga-file-status'; status.className = 'note'; status.setAttribute('role', 'status'); input.after(status); }
  status.textContent = LIBF.loading ? 'Lecture de la pièce en cours…' : LIBF.loadError ? LIBF.loadError : LIBF.data && LIBF.name ? 'Pièce prête à enregistrer : ' + LIBF.name : '';
}
window.SigaLibraryStatus = sigaLibraryStatus;
function sigaLegacyData() {
  const records = {};
  try {
    for (const key of ['courier_rony_v1', 'courier_rony_finance_v1', 'courier_rony_office_v1']) { const raw = localStorage.getItem(key); if (raw) { try { records[key] = JSON.parse(raw); } catch (_) { records[key] = raw; } } }
    const pending = sessionStorage.getItem('palatin_update_recovery_v1'); if (pending) { try { records.pendingDraft = JSON.parse(pending); } catch (_) { records.pendingDraft = pending; } }
  } catch (_) {}
  return records;
}
function sigaPostProcess(container) {
  container.querySelectorAll('.siga-table').forEach(table => { if (!table.parentElement.classList.contains('siga-table-scroll')) { const wrapper = document.createElement('div'); wrapper.className = 'siga-table-scroll'; table.before(wrapper); wrapper.append(table); } });
  container.querySelectorAll('.card').forEach(card => { const button = card.querySelector('[data-open]'); if (button) { const record = byId(Number(button.dataset.open)); if (record) { card.dataset.status = record.status; const label = card.querySelector('.ct > b'); if (label) label.insertAdjacentHTML('afterbegin', `<span class="siga-document-icon">${icon(record.tpl === 'conge' ? 'calendar' : 'file', 19)}</span>`); } } });
  container.querySelectorAll('iframe').forEach(frame => { frame.title ||= 'Aperçu du document'; frame.setAttribute('sandbox', 'allow-same-origin'); });
  window.SigaTables?.mount(container);
  window.SigaFocus?.mount(container);
  window.SigaBranches?.mount(container, { getRoster: () => [...(DB.staffDirectory || []).filter(person => person.active !== false), ...(typeof DANTIC_OFFCADRE !== 'undefined' ? DANTIC_OFFCADRE : [])] });
  if (container.id === 'app') window.SigaPersonnel?.mount(container);
  sigaLibraryStatus();
  if (SIGA_MOD === 'administration' && SIGA_ADMIN_TAB === 'cadre') container.querySelectorAll('.siga-page > fieldset').forEach(fieldset => {
    const section = document.createElement('details'), summary = document.createElement('summary');
    section.className = 'siga-form-section'; summary.textContent = fieldset.querySelector('legend')?.textContent || 'Référentiel';
    fieldset.before(section); section.append(summary, fieldset);
  });
  if (SIGA_MOD === 'administration' && SIGA_ADMIN_TAB === 'backup' && Object.keys(sigaLegacyData()).length) container.querySelector('.siga-page')?.insertAdjacentHTML('beforeend', '<fieldset><legend>Votre ancienne version</legend><p>Les données de Palatin sont conservées séparément sur cet appareil. Téléchargez-les pour les récupérer sans les mélanger aux nouvelles identités SIGA.</p><button class="btn alt" data-export-legacy>Exporter les données de Palatin</button></fieldset>');
  if (SIGA_MOD === 'administration' && SIGA_ADMIN_TAB === 'backup' && ['sec', 'dir'].includes(U?.role)) container.querySelector('.siga-page')?.insertAdjacentHTML('beforeend', '<fieldset><legend>Saisies financières conservées</legend><p>Les anciennes saisies dont l’accès a été retiré sont conservées séparément pour le secrétariat et la direction.</p><button class="btn alt" data-export-restricted-history>Exporter les saisies conservées</button></fieldset>');
}
const sigaOriginalBuildForm = buildForm;
buildForm = function () {
  sigaOriginalBuildForm();
  const tabs = document.getElementById('tabs');
  if (tabs) tabs.innerHTML = `<label class="siga-template-label">Type de courrier<select data-siga-template>${allowedDraftTypes().map(key => `<option value="${key}"${E.tpl === key ? ' selected' : ''}>${T[key].l}</option>`).join('')}</select></label>`;
  document.querySelectorAll('#form > fieldset').forEach((fieldset, index) => { const detail = document.createElement('details'); detail.className = 'siga-form-section form-section'; detail.open = index === 0; const title = fieldset.querySelector('legend')?.textContent || 'Informations'; const summary = document.createElement('summary'); summary.textContent = title; fieldset.before(detail); detail.append(summary, fieldset); });
};
const sigaOriginalAutoSave = sigaAutoSaveDraft;
sigaAutoSaveDraft = function () { const result = sigaOriginalAutoSave(); if (result !== false && E && V.screen === 'edit') { editBaseline = sigaEditSnapshot(E); const badge = document.querySelector('[data-draft-status]'); if (badge) badge.textContent = 'Brouillon enregistré'; } return result; };
render = function () {
  if (U && !sigaActiveSession()) { sigaLockRevokedSession(); return; }
  sigaRevokedUser = null; sigaRevokedBackup = null;
  const allowed = sigaAvailableModules();
  if (U && !allowed.includes(SIGA_MOD)) SIGA_MOD = 'courrier';
  if (U && !window.sigaLaunchHandled) { const requested = new URLSearchParams(location.search).get('section'); if (sigaServiceKeys.includes(requested) && allowed.includes(requested)) { SIGA_MOD = requested; V.screen = requested; } window.sigaLaunchHandled = true; }
  document.body.classList.toggle('authenticated', Boolean(U));
  document.body.dataset.sigaModule = SIGA_MOD;
  if (!U) { window.SigaNavigation?.reset(); window.PalatinCorrespondence?.dismiss(); document.getElementById('roles').innerHTML = ''; document.getElementById('app').className = ''; document.getElementById('app').innerHTML = sigaLogin(); document.title = 'SIGA · DANTIC'; window.CourierExperience?.refreshUI(); window.CourierPWA?.refreshUI(); return; }
  if (sigaServiceKeys.includes(V.screen)) {
    if (allowed.includes(V.screen)) SIGA_MOD = V.screen;
    else { SIGA_MOD = 'courrier'; V.screen = 'list'; V.id = null; V.tab = 0; }
  }
  document.getElementById('roles').innerHTML = sigaSidebar();
  window.SigaNavigation?.mount(document.getElementById('roles'));
  const inRecord = SIGA_MOD === 'courrier' && ['edit', 'view', 'review'].includes(V.screen);
  if (inRecord && !window.PalatinCorrespondence?.isActive()) window.PalatinCorrespondence?.begin();
  if (inRecord) {
    if (V.screen === 'edit' && E !== sigaTrackedEditor) { sigaTrackedEditor = E; editBaseline = sigaEditSnapshot(E); reviewDirty = false; }
    const content = { agent: vAgent, sec: vSec, hier: vHier, dir: vDir }[U.role]();
    const dialog = window.PalatinCorrespondence.paint(content); dialog.classList.add('siga-record-dialog');
    document.body.dataset.editorView = V.screen === 'view' ? 'preview' : 'form';
    dialog.querySelector('.bar')?.insertAdjacentHTML('afterend', sigaEditorSwitch());
    if (V.screen === 'edit') { buildForm(); fillPaper(E); dialog.querySelector('.correspondence-dialog-tools')?.insertAdjacentHTML('afterbegin', '<small data-draft-status>Brouillon local</small>'); } else fillPaper(byId(V.id));
    sigaPostProcess(dialog);
    document.title = (V.screen === 'edit' ? 'Rédaction du courrier' : T[byId(V.id).tpl].l) + ' · SIGA';
  } else {
    window.PalatinCorrespondence?.dismiss(); reviewDirty = false; editBaseline = ''; sigaTrackedEditor = null;
    const content = SIGA_MOD === 'pilotage' ? window.SigaPriorities?.render() : SIGA_MOD === 'guides' ? window.SigaGuides?.render() : sigaServiceKeys.includes(SIGA_MOD) ? sigaService(SIGA_MOD)?.render() : SIGA_MOD === 'courrier' ? { agent: vAgent, sec: vSec, hier: vHier, dir: vDir }[U.role]() : sigaRenderModule();
    const app = document.getElementById('app'); app.className = 'siga-workspace'; app.innerHTML = sigaTopbar() + `<div class="siga-workspace-content">${SIGA_MOD === 'courrier' && V.tab === 0 ? sigaWelcome() : ''}${content || '<div class="page"><p>Cet espace n’est pas disponible.</p></div>'}</div>`;
    sigaPostProcess(app);
    if (sigaServiceKeys.includes(SIGA_MOD)) { const api = sigaService(SIGA_MOD); if (api?.afterRender) api.afterRender(); else api?.mount?.(app); }
    document.title = (sigaModuleNames[SIGA_MOD] || 'Bureau administratif') + ' · SIGA';
    scrollTo(0, 0);
  }
  window.CourierExperience?.refreshUI(); window.CourierPWA?.refreshUI();
};
function sigaNavigate(module, search = false) {
  if (!sigaActiveSession() || !sigaAvailableModules().includes(module) || !confirmLeave()) return;
  clearTimeout(SIGA_draftTimer); closeModal(); sigaCloseServices(); window.PalatinCorrespondence?.dismiss();
  sigaCloseStaffActions();
  SIGA_MOD = module; V.screen = sigaServiceKeys.includes(module) ? module : 'list'; V.id = null; V.tab = 0; reviewDirty = false;
  if (module === 'administration') SIGA_ADMIN_TAB = 'cadre';
  render();
  if (search) [...document.querySelectorAll('.page [data-tab]')].find(button => /recherche/i.test(button.textContent))?.click();
  return true;
}
function sigaCommand(query = '') {
  if (!sigaActiveSession()) return;
  let dialog = document.getElementById('siga-command-dialog');
  if (!dialog) { dialog = document.createElement('dialog'); dialog.id = 'siga-command-dialog'; dialog.className = 'siga-command-dialog'; dialog.setAttribute('aria-labelledby', 'siga-command-title'); dialog.innerHTML = `<div class="siga-command-head"><h2 id="siga-command-title">Accès rapide</h2><button class="icon-button" data-command-close aria-label="Fermer">${icon('close')}</button></div><label class="sr-only" for="siga-command-input">Rechercher un module ou un courrier</label><input id="siga-command-input" placeholder="Un module, un nom, une référence…" autocomplete="off"><div id="siga-command-results"></div><small>Échap pour fermer · Accès limité à votre périmètre</small>`; document.body.append(dialog); dialog.addEventListener('click', event => { if (event.target.closest('[data-command-close]')) dialog.close(); }); dialog.querySelector('input').addEventListener('input', event => sigaCommandResults(event.target.value)); }
  dialog.querySelector('input').value = query; sigaCommandResults(query); if (!dialog.open) dialog.showModal(); dialog.querySelector('input').focus();
}
const sigaSearchKey = value => String(value ?? '').normalize('NFD').replace(/\p{M}/gu, '').toLocaleLowerCase('fr-FR');
function sigaCommandResults(query) {
  const q = sigaSearchKey(query.trim());
  const modules = sigaAvailableModules().filter(key => !q || sigaSearchKey(sigaModuleNames[key] + ' ' + (sigaNavKeywords[key] || '')).includes(q));
  const records = q ? vis().filter(r => sigaSearchKey(`${refOf(r)} ${T[r.tpl].l} ${r.v.nom}`).includes(q)).slice(0, 6) : [];
  document.getElementById('siga-command-results').innerHTML = modules.map(key => `<button data-command-module="${key}">${icon(sigaModuleIcons[key])}<span>${sigaModuleNames[key]}</span><small>Module</small></button>`).join('') + records.map(r => `<button data-command-record="${r.id}">${icon('file')}<span>${esc(T[r.tpl].l)}<small>${esc(refOf(r))} · ${esc(r.v.nom)}</small></span></button>`).join('') + (!modules.length && !records.length ? '<p>Aucun résultat dans votre espace.</p>' : '');
}
document.addEventListener('click', event => {
  const button = event.target.closest('button'); if (!button) return;
  const d = button.dataset;
  if (d.mx) {
    window.SigaPersonnel?.remember(button);
    if (['staff-edit-cancel', 'staff-transfer-cancel', 'staff-delete-cancel'].includes(d.mx) && window.SigaPersonnel?.confirmClose() === false || ['staff-save-contact', 'staff-save-grade', 'staff-transfer-save', 'staff-delete-confirm'].includes(d.mx) && window.SigaPersonnel?.verifyCurrent() === false) { event.preventDefault(); event.stopImmediatePropagation(); return; }
  }
  if (button.hasAttribute('data-export-restricted-history')) { event.preventDefault(); event.stopImmediatePropagation(); if (!sigaActiveSession() || !['sec', 'dir'].includes(U.role)) return; const result = window.PalatinRecovery?.exportRestrictedDrafts?.(); if (!result?.ok) toast(result?.message || 'Aucune saisie conservée à exporter.'); return; }
  if (U && !sigaActiveSession()) {
    if (button.hasAttribute('data-export-revoked')) { event.preventDefault(); event.stopImmediatePropagation(); const result = window.PalatinRecovery?.exportDrafts(); if (result && !result.ok) toast(result.message); return; }
    if (d.act === 'logout') { event.preventDefault(); event.stopImmediatePropagation(); if (!sigaRevokedBackup?.ok && !confirmLeave()) return; window.SigaAccountAuth?.logout(); window.SigaAccount?.close(true); U = null; try { sessionStorage.removeItem('siga_user_v1'); } catch (_) {} document.getElementById('siga-account-dialog')?.remove(); closeModal(); sigaCloseServices(); window.PalatinCorrespondence?.dismiss(); V = { role: 'agent', screen: 'list', tab: 0, id: null, me: 'cb1' }; E = null; S = null; reviewDirty = false; SIGA_MOD = 'courrier'; render(); return; }
    event.preventDefault(); event.stopImmediatePropagation(); sigaLockRevokedSession(); return;
  }
  if (button.hasAttribute('data-export-legacy')) { event.stopImmediatePropagation(); if (!U || !['sec', 'dir'].includes(U.role)) return; sigaDownload('SIGA_ancienne_version_' + todayS() + '.json', JSON.stringify({ application: 'Palatin', exportedAt: new Date().toISOString(), data: sigaLegacyData() }, null, 2)); return; }
  if (d.siga) { event.stopImmediatePropagation(); sigaNavigate(d.siga); return; }
  if (button.hasAttribute('data-route-search')) { event.stopImmediatePropagation(); sigaNavigate('courrier', true); return; }
  if (button.hasAttribute('data-command-open')) { event.stopImmediatePropagation(); sigaCommand(); return; }
  if (d.commandModule || d.commandRecord) { event.stopImmediatePropagation(); document.getElementById('siga-command-dialog').close(); if (d.commandModule) sigaNavigate(d.commandModule); else { if (!sigaNavigate('courrier')) return; const record = byId(Number(d.commandRecord)); if (record) { const trigger = document.createElement('button'); trigger.dataset.open = record.id; document.body.append(trigger); trigger.click(); trigger.remove(); } } return; }
  if (button.hasAttribute('data-password')) { const input = document.getElementById('lp'), showing = input.type === 'password'; input.type = showing ? 'text' : 'password'; button.setAttribute('aria-pressed', showing); button.setAttribute('aria-label', showing ? 'Masquer le mot de passe' : 'Afficher le mot de passe'); return; }
  if (d.fill) { document.querySelectorAll('.siga-role-options button').forEach(control => control.setAttribute('aria-pressed', String(control === button))); }
  if (d.go || d.open || d.tab !== undefined || d.act === 'logout') {
    if (!confirmLeave()) { event.preventDefault(); event.stopImmediatePropagation(); return; }
    clearTimeout(SIGA_draftTimer);
    if (d.open || d.go && !['list', 'report-request'].includes(d.go)) { if (sigaServiceKeys.includes(V.screen)) { SIGA_MOD = 'courrier'; V.screen = 'list'; render(); } window.PalatinCorrespondence?.begin(); }
    if (d.act === 'logout') { sigaCloseStaffActions(); sigaCloseServices(); closeModal(); window.PalatinCorrespondence?.dismiss(); SIGA_MOD = 'courrier'; reviewDirty = false; }
  }
}, true);
document.addEventListener('submit', event => { if (event.target.id !== 'lf' && U && !sigaActiveSession()) { event.preventDefault(); event.stopImmediatePropagation(); sigaLockRevokedSession(); } }, true);
function sigaLockRevokedSession() {
  const retired=U&&(typeof sigaIsActiveUser==='function'&&!sigaIsActiveUser(U));
  window.SigaAccount?.clearSecrets('La session n’est plus autorisée.');
  clearTimeout(SIGA_draftTimer);
  if (sigaRevokedUser !== U?.id) {
    sigaRevokedUser = U?.id;
    Promise.resolve(window.PalatinRecovery?.prepare?.() || { ok: false }).then(result => {
      sigaRevokedBackup = result;
      const status = document.querySelector('[data-account-status]');
      if (status) status.textContent = result.ok ? 'Votre saisie est conservée sur cet appareil. Vous pouvez l’exporter avant de vous déconnecter.' : 'Votre fenêtre reste ouverte pour conserver la saisie. Exportez-la avant de vous déconnecter.';
    }).catch(() => { sigaRevokedBackup = { ok: false }; });
  }
  let dialog = document.getElementById('siga-account-dialog');
  if (!dialog) {
    dialog = document.createElement('dialog'); dialog.id = 'siga-account-dialog'; dialog.className = 'pwa-update-dialog'; dialog.setAttribute('aria-labelledby', 'siga-account-title'); dialog.setAttribute('closedby', 'none');
    dialog.innerHTML = '<p class="eyebrow">SIGA · COMPTE</p><h2 id="siga-account-title">'+(retired?'Ce profil n’est plus actif.':'Reconnectez-vous à votre compte.')+'</h2><p>'+(retired?'Le directeur a retiré ce compte du référentiel actif. Les opérations sont désormais bloquées ; votre historique est conservé.':'La session a expiré ou les réglages de sécurité ont changé dans un autre onglet. Vos opérations sont bloquées jusqu’à la reconnexion.')+'</p><p data-account-status role="status">Protection de la saisie en cours…</p><div class="pwa-update-actions"><button class="btn alt" data-export-revoked>Exporter ma saisie</button><button class="btn" data-act="logout">Se déconnecter</button></div>';
    document.body.append(dialog); dialog.addEventListener('cancel', event => event.preventDefault()); dialog.addEventListener('keydown', event => { if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); } }, true);
  }
  if (!dialog.open) dialog.showModal();
}
window.addEventListener('storage', event => {
  if (event.key !== KEY || !event.newValue) return;
  try {
    const candidate = sigaValidateBackup(JSON.parse(event.newValue)), dirty = hasUnsaved();
    DB = candidate; sigaEnsure(); sigaInitStaffDirectory(); sigaSyncUsers();
    if (typeof sigaAcceptStoredState === 'function') sigaAcceptStoredState(event.newValue);
    if (U && !sigaActiveSession()) return sigaLockRevokedSession();
    if (dirty) { toast('Le référentiel a changé dans un autre onglet. Votre saisie est conservée ; son affectation sera vérifiée à l’enregistrement.'); return; }
    if (U) render();
  } catch (_) { if (U) toast('La modification reçue d’un autre onglet est incompatible. Votre saisie reste ouverte.'); }
});
document.addEventListener('input', event => { if (event.target.hasAttribute('data-c') || event.target.hasAttribute('data-chk') || event.target.closest('#paper[contenteditable="true"]')) reviewDirty = true; });
document.addEventListener('change', event => { if (event.target.hasAttribute('data-siga-template') && E && allowedDraftTypes().includes(event.target.value)) { E.tpl = event.target.value; buildForm(); fillPaper(E); clearTimeout(SIGA_draftTimer); SIGA_draftTimer = setTimeout(sigaAutoSaveDraft, 650); } });
document.addEventListener('keydown', event => {
  if(event.defaultPrevented||event.isComposing||event.keyCode===229||event.repeat||event.altKey||event.getModifierState?.('AltGraph')||document.querySelector('#pwa-update-dialog[open]'))return;
  const opened=[...document.querySelectorAll('dialog[open]')],focused=event.target?.closest?.('dialog[open]')||document.activeElement?.closest?.('dialog[open]');
  if((event.ctrlKey||event.metaKey)&&!event.shiftKey&&event.key.toLowerCase()==='k'&&U&&!opened.length&&window.SigaKeyboard?.canUseGlobalShortcut?.(event)!==false){event.preventDefault();sigaCommand();}
  const modal=document.getElementById('modal');
  if(event.key==='Escape'&&modal&&!modal.hidden&&(focused===modal||!focused&&opened.every(node=>node===modal))){event.preventDefault();closeModal();}
});
window.addEventListener('beforeunload', event => { if (hasUnsaved() && !window.PalatinReloadAuthorized) { event.preventDefault(); event.returnValue = ''; } });
window.addEventListener('courier:pwa-state', event => { if (event.detail.updateAvailable) clearTimeout(SIGA_draftTimer); });
const sigaModal = document.getElementById('modal');
new MutationObserver(() => {
  if (sigaModal.hidden) { if (sigaModal.open) sigaModal.close(); return; }
  const title = sigaModal.querySelector('h3'); if (title) { title.id = 'siga-modal-title'; sigaModal.setAttribute('aria-labelledby', title.id); }
  sigaPostProcess(sigaModal);
  if (!sigaModal.open) sigaModal.showModal();
}).observe(sigaModal, { attributes: true, attributeFilter: ['hidden'], childList: true });
sigaModal.addEventListener('close', () => { sigaModal.hidden = true; });
const icon=(name,size=20)=>{const paths={book:'M12 5c-3-2-6-2-9-1v15c3-1 6-1 9 1 3-2 6-2 9-1V4c-3-1-6-1-9 1z M12 5v15 M6 8h3 M15 8h3 M6 12h3 M15 12h3',settings:'M9 3h6l1 3 3 1 2 5-2 5-3 1-1 3H9l-1-3-3-1-2-5 2-5 3-1z M16 12a4 4 0 1 1-8 0 4 4 0 0 1 8 0',wallet:'M3 6h17v14H3z M3 6V4h14v2 M15 11h6v5h-6z',briefcase:'M3 7h18v14H3z M8 7V3h8v4 M3 12h18 M10 12v3h4v-3',density:'M4 5h16 M4 10h16 M4 15h16 M4 20h16',sun:'M12 2v2 M12 20v2 M2 12h2 M20 12h2 M5 5l1.5 1.5 M17.5 17.5L19 19 M5 19l1.5-1.5 M17.5 6.5L19 5 M16 12a4 4 0 1 1-8 0 4 4 0 0 1 8 0',moon:'M20.8 13.1A9 9 0 0 1 10.9 3.2 9 9 0 1 0 20.8 13.1Z',close:'M6 6l12 12 M6 18L18 6',grid:'M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z',file:'M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z M14 2v6h6 M8 13h8 M8 17h5',mail:'M3 5h18v14H3z M3 6l9 7 9-7',search:'M21 21l-5-5 M18 10a8 8 0 1 1-16 0 8 8 0 0 1 16 0',check:'M20 6L9 17l-5-5',clock:'M12 8v4l3 2 M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0',plus:'M12 5v14 M5 12h14',download:'M12 3v12 M7 10l5 5 5-5 M4 16v5h16v-5',user:'M20 21v-2a7 7 0 0 0-14 0v2 M16 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0',shield:'M12 2l9 4v6c0 6-9 10-9 10S3 18 3 12V6z M8 12l3 3 5-5',logout:'M9 21H4V3h5 M14 8l5 4-5 4 M8 12h11',chart:'M4 3v18h17 M8 16v-4 M13 16V8 M18 16V5',eye:'M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z M15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0',help:'M9.1 9a3 3 0 0 1 5.8 1c0 2-3 3-3 3 M12 17h.01 M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0',calendar:'M8 2v4 M16 2v4 M3 10h18 M5 4h14a2 2 0 0 1 2 2v14H3V6a2 2 0 0 1 2-2',menu:'M4 6h16 M4 12h16 M4 18h16'};return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${(paths[name]||paths.file).split(' M').map((x,i)=>`<path d="${i?'M':''}${x}"/>`).join('')}</svg>`};
