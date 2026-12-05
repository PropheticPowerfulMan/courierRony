/* SIGA training library. Metadata is light; PDF.js and PDF bytes load only after open(id). */
(function (root, factory) {
  'use strict';
  const exported = factory();
  if (typeof module === 'object' && module.exports) module.exports = exported;
  else {
    const script = root.document.currentScript?.src || new URL('assets/training.js', root.document.baseURI).href;
    const baseURL = new URL('../', script).href;
    root.SigaTraining = exported.createTraining({
      document: root.document, baseURL, fetch: root.fetch?.bind(root),
      getUser: () => typeof U !== 'undefined' ? U : null,
      isActive: user => (typeof sigaIsActiveUser !== 'function' || sigaIsActiveUser(user)) && root.SigaAccountAuth?.isSessionValid?.(user.id) === true,
      getModule: () => typeof SIGA_MOD !== 'undefined' ? SIGA_MOD : '',
      navigate: () => { if (typeof sigaNavigate === 'function') sigaNavigate('training'); return typeof SIGA_MOD !== 'undefined' && SIGA_MOD === 'training'; },
      renderApp: () => { if (typeof render === 'function') render(); },
      notify: (message, options) => { if (typeof toast === 'function') toast(message, options); },
      loadPDFJS: () => import(new URL('assets/vendor/pdfjs-6.5.438/pdf.mjs', baseURL).href),
      ResizeObserver: root.ResizeObserver, devicePixelRatio: () => root.devicePixelRatio || 1
    });
  }
})(typeof window !== 'undefined' ? window : globalThis, function () {
  'use strict';
  const escape = value => String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));
  const normalizeQuery = value => String(value ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim().slice(0, 120);
  const formatBytes = value => {
    const n = Number(value); if (!Number.isFinite(n) || n < 0) return '—';
    const unit = n >= 1e9 ? ['Go', 1e9] : n >= 1e6 ? ['Mo', 1e6] : ['ko', 1e3];
    return new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 1 }).format(n / unit[1]) + ' ' + unit[0];
  };
  const text = (value, max, label) => { if (typeof value !== 'string' || !value.trim() || value.length > max || /[\u0000-\u001f\u007f]/.test(value)) throw Error(label + ' invalide.'); return value.trim(); };
  function validateCatalog(raw) {
    if (!raw || typeof raw !== 'object' || raw.schemaVersion !== 1 || !Array.isArray(raw.documents) || raw.documents.length !== 6) throw Error('Le catalogue doit réunir le manuel complet et les cinq volumes.');
    const ids = new Set(), volumes = new Set(); let complete = 0;
    const documents = raw.documents.map(source => {
      if (!source || typeof source !== 'object') throw Error('Manuel invalide.');
      const id = text(source.id, 50, 'Identifiant');
      if (!/^[a-z0-9][a-z0-9-]*$/.test(id) || ids.has(id)) throw Error('Identifiant dupliqué ou invalide.'); ids.add(id);
      if (!['complete', 'volume'].includes(source.kind)) throw Error('Type de manuel invalide.');
      if (source.kind === 'complete') { complete++; if (source.volume !== null || source.featured !== true) throw Error('Le manuel complet doit être mis en avant.'); }
      else if (!Number.isInteger(source.volume) || source.volume < 1 || source.volume > 5 || volumes.has(source.volume) || source.featured !== false) throw Error('Volume invalide.');
      if (source.kind === 'volume') volumes.add(source.volume);
      const expectedId = source.kind === 'complete' ? 'manuel-complet' : 'volume-' + source.volume;
      const expectedFile = source.kind === 'complete' ? 'SIGA-manuel-utilisation-detaille.pdf' : 'SIGA-manuel-utilisation-volume-' + source.volume + '.pdf';
      if (id !== expectedId || source.href !== 'assets/docs/training/' + expectedFile || source.cover !== 'assets/docs/training/covers/' + expectedId + '.webp') throw Error('Le document ne correspond pas au volume annoncé.');
      if (!Number.isSafeInteger(source.pages) || source.pages < 1 || source.pages > 5000 || !Number.isSafeInteger(source.bytes) || source.bytes < 1 || source.bytes > 200e6) throw Error('Dimensions du manuel invalides.');
      if (typeof source.sha256 !== 'string' || !/^[a-f0-9]{64}$/.test(source.sha256)) throw Error('Empreinte du manuel invalide.');
      if (typeof source.href !== 'string' || !/^assets\/docs\/training\/[A-Za-z0-9_-]+\.pdf$/.test(source.href)) throw Error('Chemin du PDF non autorisé.');
      if (typeof source.cover !== 'string' || !/^assets\/docs\/training\/covers\/[a-z0-9-]+\.webp$/.test(source.cover)) throw Error('Chemin de couverture non autorisé.');
      if (!Array.isArray(source.sectionLabels) || source.sectionLabels.length > 24) throw Error('Rubriques invalides.');
      return { id, kind: source.kind, volume: source.volume, featured: source.kind === 'complete', title: text(source.title, 180, 'Titre'), description: text(source.description, 700, 'Description'), href: source.href, cover: source.cover, pages: source.pages, bytes: source.bytes, sha256: source.sha256, sectionLabels: source.sectionLabels.map(label => text(label, 180, 'Rubrique')) };
    });
    if (complete !== 1 || volumes.size !== 5) throw Error('Le manuel complet et les cinq volumes sont requis.');
    documents.sort((a, b) => (a.kind === 'complete' ? -1 : b.kind === 'complete' ? 1 : a.volume - b.volume));
    return { schemaVersion: 1, version: text(raw.version, 30, 'Version'), editionDate: /^\d{4}-\d{2}-\d{2}$/.test(raw.editionDate || '') ? raw.editionDate : '', documents };
  }
  const paths = {
    book: '<path d="M12 6c-3-2-6-2-9-1v15c3-1 6-1 9 1m0-15c3-2 6-2 9-1v15c-3-1-6-1-9 1V6Z"/>',
    arrow: '<path d="M5 12h14m-6-6 6 6-6 6"/>', back: '<path d="M19 12H5m6-6-6 6 6 6"/>',
    download: '<path d="M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5"/>', external: '<path d="M14 3h7v7m0-7L10 14M10 3H3v18h18v-7"/>',
    search: '<circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 5 5"/>', list: '<path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/>',
    minus: '<path d="M5 12h14"/>', plus: '<path d="M5 12h14M12 5v14"/>', fit: '<path d="M3 8V3h5M16 3h5v5M21 16v5h-5M8 21H3v-5M8 12h8"/>',
    shield: '<path d="m12 3 8 3v6c0 4-4 7-8 9-4-2-8-5-8-9V6l8-3Z"/><path d="m8 12 3 3 5-6"/>', close: '<path d="m6 6 12 12M18 6 6 18"/>'
  };
  const icon = name => '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">' + (paths[name] || paths.book) + '</svg>';
  function createTraining(env = {}) {
    const doc = env.document, $ = selector => doc?.querySelector?.(selector), baseURL = new URL(env.baseURL || 'http://localhost/').href;
    const state = { owner: '', view: 'library', selectedId: '', query: '', status: 'idle', page: 1, pages: 0, zoom: 1, error: '', loaded: false, rendered: false, contentsOpen: false };
    let catalog = null, catalogPromise = null, pdfModule = null, modulePromise = null, request = 0, renderSequence = 0, renderBarrier = Promise.resolve(), loadingTask = null, pdf = null, renderTask = null, pageProxy = null, resizeObserver = null, resizeTimer = null, lastWidth = 0, outline = [], destinations = [], links = [];
    const user = () => env.getUser?.() || null;
    const permitted = () => { const current = user(); return Boolean(current && typeof current.id === 'string' && ['agent', 'sec', 'hier', 'dir'].includes(current.role) && current.active !== false && env.isActive?.(current) !== false); };
    const active = () => permitted() && state.owner === user()?.id && (!env.getModule || env.getModule() === 'training');
    const url = path => new URL(path, baseURL).href;
    const selected = () => catalog?.documents.find(item => item.id === state.selectedId) || null;
    const tell = (message, kind = 'info') => env.notify?.(message, { kind, title: kind === 'error' ? 'Lecture indisponible' : 'Formation du personnel' });
    const safeDestroy = target => { try { const result = target?.destroy?.(); result?.catch?.(() => {}); } catch (_) {} };
    function stopReader() {
      request++; renderSequence++; resizeObserver?.disconnect?.(); resizeObserver = null; clearTimeout(resizeTimer); resizeTimer = null;
      try { renderTask?.cancel?.(); } catch (_) {} renderTask = null;
      try { pageProxy?.cleanup?.(); } catch (_) {} pageProxy = null;
      const task = loadingTask, document = pdf; loadingTask = null; pdf = null;
      if (task) safeDestroy(task); else safeDestroy(document);
      outline = []; destinations = []; links = []; lastWidth = 0; state.loaded = false; state.rendered = false;
      const canvas = $('#training-canvas'); if (canvas) { canvas.width = 0; canvas.height = 0; }
    }
    function close() { stopReader(); state.view = 'library'; state.selectedId = ''; state.page = 1; state.pages = 0; state.zoom = 1; state.error = ''; state.contentsOpen = false; state.status = catalog ? 'ready' : 'idle'; return true; }
    function actorCheck() { const id = permitted() ? user().id : ''; if (state.owner !== id) { close(); state.owner = id; state.query = ''; } return Boolean(id); }
    function paint() { if (active()) env.renderApp?.(); }
    async function ensureCatalog() {
      if (catalog) return catalog;
      if (catalogPromise) return catalogPromise;
      if (!permitted()) return null;
      state.status = 'catalog-loading';
      catalogPromise = Promise.resolve().then(async () => {
        if (typeof env.fetch !== 'function') throw Error('Catalogue indisponible.');
        const response = await env.fetch(url('assets/docs/training/catalog.json'), { credentials: 'same-origin', cache: 'no-cache' });
        if (!response?.ok) throw Error('Catalogue indisponible.');
        const source = await response.json(); catalog = validateCatalog(source);
        if (state.view === 'library') state.status = 'ready'; state.error = ''; return catalog;
      }).catch(() => { if (permitted()) { state.status = 'error'; state.error = 'Le catalogue ne peut pas être ouvert. Vérifiez la connexion puis réessayez.'; } return null; }).finally(() => { catalogPromise = null; });
      return catalogPromise;
    }
    const docMeta = item => `<span class="training-pages"><b>${item.pages}</b> pages</span><span>${formatBytes(item.bytes)}</span><span>PDF</span>`;
    const download = (item, label = 'Télécharger le PDF', primary = false) => `<a class="btn ${primary ? '' : 'alt '}training-download" href="${escape(url(item.href))}" download="${escape(item.href.split('/').pop())}" data-training-download="${escape(item.id)}">${icon('download')}<span>${label}</span></a>`;
    function loadingHTML() { return `<div class="training-loading" role="status"><span class="training-spinner" aria-hidden="true"></span><h3>Votre bibliothèque se prépare.</h3><p>Les titres et les couvertures arrivent. Aucun PDF n’est chargé à cette étape.</p></div>`; }
    function errorHTML() { return `<div class="training-empty" role="alert">${icon('book')}<h3>La bibliothèque est momentanément indisponible.</h3><p>${escape(state.error)}</p><button type="button" class="btn" data-training-action="catalog-retry">Réessayer</button></div>`; }
    function volumeHTML(item) { const title = item.title.replace(/^Volume\s+\d+\s*[-–—]\s*/i, ''); return `<article class="training-volume" data-training-document="${escape(item.id)}"><div class="training-volume-top"><span class="training-volume-number">${String(item.volume).padStart(2, '0')}</span><img src="${escape(url(item.cover))}" alt="Couverture du volume ${item.volume}" width="85" height="120" loading="lazy" decoding="async"></div><div class="training-volume-copy"><p class="training-volume-kicker">VOLUME ${item.volume}</p><h4>${escape(title)}</h4><p>${escape(item.description)}</p><div class="training-doc-meta">${docMeta(item)}</div><div class="training-volume-actions"><button type="button" class="btn alt" data-training-open="${escape(item.id)}" aria-label="Lire le volume ${item.volume} dans SIGA">${icon('book')}<span>Lire ce volume</span>${icon('arrow')}</button>${download(item, 'Télécharger')}</div></div></article>`; }
    function volumesHTML() {
      const query = normalizeQuery(state.query), rows = catalog.documents.filter(item => item.kind === 'volume' && (!query || normalizeQuery(item.title + ' ' + item.description + ' ' + item.sectionLabels.join(' ')).includes(query)));
      return `<div class="training-result-count" role="status">${rows.length} volume${rows.length > 1 ? 's' : ''}${query ? ' pour cette recherche' : ' pour approfondir un sujet'}</div><div class="training-volume-grid">${rows.map(volumeHTML).join('') || '<div class="training-empty"><h4>Aucun volume ne correspond.</h4><p>Essayez « courrier », « frais », « matériel » ou effacez la recherche.</p><button class="btn alt" type="button" data-training-action="clear-query">Effacer la recherche</button></div>'}</div>`;
    }
    function libraryHTML() {
      const heading = `<div class="training-heading"><div><p class="eyebrow">SIGA · APPRENDRE ET PRATIQUER</p><h2 id="training-title" tabindex="-1">Formation du personnel<span>.</span></h2><p>Le bon guide, au bon moment. Prenez vos repères puis avancez à votre rythme.</p></div><span class="training-library-mark">${icon('shield')}<span>Pour tous les profils<small>Une bibliothèque de référence</small></span></span></div>`;
      if (!catalog) return heading + (state.status === 'error' ? errorHTML() : loadingHTML());
      const item = catalog.documents.find(item => item.kind === 'complete');
      return heading + `<article class="training-featured" data-training-document="${escape(item.id)}"><div class="training-featured-copy"><span class="training-start">${icon('book')}Commencer ici · Manuel complet</span><h3>${escape(item.title)}</h3><p>${escape(item.description)}</p><div class="training-doc-meta training-featured-meta">${docMeta(item)}</div><div class="training-featured-actions"><button class="btn training-primary" type="button" data-training-open="${escape(item.id)}">${icon('book')}<span>Lire le manuel dans SIGA</span>${icon('arrow')}</button>${download(item, 'Télécharger le manuel')}</div><p class="training-on-demand">Le PDF de ${formatBytes(item.bytes)} s’ouvre uniquement lorsque vous choisissez de le lire ou de le télécharger.</p></div><div class="training-featured-art"><div class="training-book-spine" aria-hidden="true"></div><img src="${escape(url(item.cover))}" alt="Couverture du manuel complet SIGA" width="170" height="240" decoding="async"><span class="training-book-caption">LE MANUEL DE RÉFÉRENCE<b>${item.pages} pages · sommaire cliquable</b></span></div></article><section class="training-volumes" aria-labelledby="training-volumes-title"><div class="training-volume-heading"><div><p class="eyebrow">DES PARCOURS PLUS CIBLÉS</p><h3 id="training-volumes-title">Les <span>${catalog.documents.filter(item => item.kind === 'volume').length}</span> volumes thématiques</h3><p>Ils reprennent les chapitres du manuel complet, par sujet.</p></div><label class="training-search" for="training-query"><span class="sr-only">Rechercher un volume ou un thème</span>${icon('search')}<input id="training-query" type="search" maxlength="120" value="${escape(state.query)}" placeholder="Un thème : courrier, frais, compte…" autocomplete="off"><button type="button" data-training-action="clear-query" aria-label="Effacer la recherche" ${state.query ? '' : 'hidden'}>${icon('close')}</button></label></div><div id="training-volumes-results">${volumesHTML()}</div></section><div class="training-library-note">${icon('shield')}<p>Des supports de formation pour la démonstration SIGA. Les fonctions disponibles dans l’application dépendent de votre profil ; ces manuels ne modifient pas vos droits.</p><span>Édition ${escape(catalog.editionDate || catalog.version)}</span></div>`;
    }
    function readerHTML() {
      const item = selected();
      if (!item) return state.status === 'error' ? `<div class="training-reader-heading"><button class="training-back" type="button" data-training-action="library">${icon('back')}Retour à la bibliothèque</button></div><div class="training-empty" role="alert"><h2>Le manuel ne peut pas être préparé.</h2><p>${escape(state.error)}</p><button type="button" class="btn" data-training-action="retry">Réessayer</button></div>` : loadingHTML();
      return `<div class="training-reader-heading"><div><button class="training-back" type="button" data-training-action="library">${icon('back')}Retour à la bibliothèque</button><p class="eyebrow">${item.kind === 'complete' ? 'MANUEL COMPLET · COMMENCER ICI' : 'VOLUME ' + item.volume + ' · PARCOURS THÉMATIQUE'}</p><h2 id="training-reader-title" tabindex="-1">${escape(item.title)}</h2><div class="training-doc-meta">${docMeta(item)}</div></div><div class="training-reader-file-actions"><a class="btn alt" href="${escape(url(item.href))}" target="_blank" rel="noopener noreferrer" data-training-external>${icon('external')}<span>Ouvrir le PDF</span></a>${download(item, 'Télécharger')}</div></div><section class="training-reader" id="training-reader" aria-label="Lecteur du manuel" aria-busy="${!state.rendered}"><div class="training-reader-toolbar"><button class="training-tool" data-training-action="contents" type="button" aria-label="Afficher le sommaire" aria-expanded="${state.contentsOpen}" aria-controls="training-contents">${icon('list')}<span>Sommaire</span></button><div class="training-page-controls"><button class="training-tool" data-training-action="previous" type="button" aria-label="Page précédente" ${!state.loaded || state.page <= 1 ? 'disabled' : ''}>${icon('back')}</button><form id="training-page-form" novalidate><label for="training-page-input">Page</label><input id="training-page-input" type="number" min="1" max="${state.pages || item.pages}" value="${state.page}" inputmode="numeric" aria-label="Numéro de la page à lire" ${state.loaded ? '' : 'disabled'}><span>/ <b data-training-page-total>${state.pages || item.pages}</b></span><button class="training-tool" type="submit" aria-label="Aller à cette page" ${state.loaded ? '' : 'disabled'}>${icon('arrow')}</button></form><button class="training-tool" data-training-action="next" type="button" aria-label="Page suivante" ${!state.loaded || state.page >= state.pages ? 'disabled' : ''}>${icon('arrow')}</button></div><div class="training-zoom-controls"><button class="training-tool" data-training-action="zoom-out" type="button" aria-label="Réduire la page" ${!state.loaded || state.zoom <= .75 ? 'disabled' : ''}>${icon('minus')}</button><output id="training-zoom" aria-label="Niveau de zoom">${Math.round(state.zoom * 100)} %</output><button class="training-tool" data-training-action="zoom-in" type="button" aria-label="Agrandir la page" ${!state.loaded || state.zoom >= 5 ? 'disabled' : ''}>${icon('plus')}</button><button class="training-tool" data-training-action="fit" type="button" aria-label="Adapter à la largeur" ${state.loaded ? '' : 'disabled'}>${icon('fit')}<span>Adapter</span></button></div></div><div class="training-reader-body"><aside id="training-contents" class="training-contents" ${state.contentsOpen ? '' : 'hidden'} aria-label="Sommaire du PDF"><h3>Dans ce document</h3><div data-training-outline>${contentsHTML()}</div></aside><div class="training-reader-main"><div class="training-reader-status" id="training-reader-status" role="status">${state.error ? '' : '<span class="training-spinner" aria-hidden="true"></span><span>Ouverture du document…</span>'}</div><div class="training-reader-error" id="training-reader-error" role="alert" ${state.error ? '' : 'hidden'}><h3>Cette page ne peut pas être affichée.</h3><p>${escape(state.error)}</p><button class="btn alt" type="button" data-training-action="retry">Réessayer la lecture</button><p>Vous pouvez aussi ouvrir ou télécharger le PDF avec les liens ci-dessus.</p></div><div class="training-reader-stage" id="training-reader-stage" tabindex="0" role="region" aria-label="Page du manuel. Page précédente ou suivante avec Page haut et Page bas."><div class="training-sheet" id="training-sheet"><canvas id="training-canvas" role="img" aria-label="${escape(item.title)} · page ${state.page}" ${state.rendered ? '' : 'hidden'}></canvas><div id="training-page-links" class="training-page-links"></div></div></div><details class="training-text"><summary>Lire le texte de cette page</summary><div id="training-page-text">Le texte sera disponible après l’affichage de la page.</div></details></div></div><p class="training-reader-help">Une page à la fois pour garder la lecture fluide. Sur téléphone, utilisez le zoom et le défilement dans le document ; « Ouvrir le PDF » et « Télécharger » restent disponibles.</p></section>`;
    }
    function render() { if (!actorCheck()) return '<section class="training-page" id="training-root"><p>Connectez-vous pour ouvrir les formations de votre espace.</p></section>'; return `<section class="training-page" id="training-root" data-training-view="${state.view}">${state.view === 'reader' ? readerHTML() : libraryHTML()}</section>`; }
    function contentsHTML() { return outline.length ? `<ol>${outline.map((item, index) => `<li data-depth="${Math.min(item.depth, 3)}"><button type="button" data-training-destination="${index}">${escape(item.title)}</button></li>`).join('')}</ol>` : `<p>${state.loaded ? 'Ce PDF ne propose pas de signets. Utilisez le sommaire de ses premières pages ou le numéro de page.' : 'Les signets apparaîtront après l’ouverture du PDF.'}</p>`; }
    function syncReader() {
      const reader = $('#training-reader'); if (!reader) return;
      reader.setAttribute('aria-busy', String(['pdf-loading', 'rendering'].includes(state.status)));
      const input = $('#training-page-input'); if (input) { if (doc.activeElement !== input) input.value = String(state.page); input.max = String(state.pages); input.disabled = !state.loaded; }
      const total = $('[data-training-page-total]'); if (total) total.textContent = String(state.pages || selected()?.pages || '—');
      const zoom = $('#training-zoom'); if (zoom) zoom.textContent = Math.round(state.zoom * 100) + ' %';
      for (const node of reader.querySelectorAll('[data-training-action]')) { const action = node.dataset.trainingAction; if (['previous', 'next', 'zoom-out', 'zoom-in', 'fit'].includes(action)) node.disabled = !state.loaded || action === 'previous' && state.page <= 1 || action === 'next' && state.page >= state.pages || action === 'zoom-out' && state.zoom <= .75 || action === 'zoom-in' && state.zoom >= 5; }
      const submit = $('#training-page-form button'); if (submit) submit.disabled = !state.loaded;
      const status = $('#training-reader-status'); if (status) { status.hidden = !['pdf-loading', 'rendering'].includes(state.status); if (!status.hidden) status.innerHTML = '<span class="training-spinner" aria-hidden="true"></span><span>' + (state.status === 'pdf-loading' ? 'Ouverture du document…' : 'Affichage de la page ' + state.page + '…') + '</span>'; }
      const error = $('#training-reader-error'); if (error) { error.hidden = !state.error; const paragraph = error.querySelector('p'); if (paragraph) paragraph.textContent = state.error; }
    }
    async function open(id) {
      // This async entry point is the only path allowed to import PDF.js/getDocument.
      if (!actorCheck()) return false;
      if (id !== undefined && (typeof id !== 'string' || !/^[a-z0-9][a-z0-9-]{0,49}$/.test(id))) return false;
      if (env.getModule && env.getModule() !== 'training' && env.navigate?.('training') === false) return false;
      if (env.getModule && env.getModule() !== 'training') return false;
      if (!id) { close(); paint(); return true; }
      if (catalog && !catalog.documents.some(item => item.id === id)) { tell('Ce document ne fait pas partie de la bibliothèque.', 'error'); return false; }
      stopReader(); state.view = 'reader'; state.selectedId = id; state.page = 1; state.pages = 0; state.zoom = 1; state.error = ''; state.status = 'pdf-loading'; state.contentsOpen = false;
      const ticket = request; paint();
      const metadata = await ensureCatalog();
      if (ticket !== request || !active()) return false;
      const item = metadata?.documents.find(item => item.id === id);
      if (!item) { state.status = 'error'; state.error = 'Le document demandé ne peut pas être retrouvé dans la bibliothèque.'; paint(); return false; }
      state.pages = item.pages; state.status = 'pdf-loading'; paint();
      try {
        if (!pdfModule) {
          if (!modulePromise) modulePromise = Promise.resolve().then(() => env.loadPDFJS ? env.loadPDFJS() : import(url('assets/vendor/pdfjs-6.5.438/pdf.mjs'))).then(value => { pdfModule = value; return value; }).finally(() => { modulePromise = null; });
          await modulePromise;
        }
        if (ticket !== request || !active()) return false;
        if (typeof pdfModule?.getDocument !== 'function') throw Error('Lecteur indisponible.');
        if (pdfModule.GlobalWorkerOptions) pdfModule.GlobalWorkerOptions.workerSrc = url('assets/vendor/pdfjs-6.5.438/pdf.worker.mjs');
        loadingTask = pdfModule.getDocument({ url: url(item.href), isEvalSupported: false, useWasm: false, useSystemFonts: true, enableXfa: false, disableAutoFetch: true, disableStream: true, rangeChunkSize: 262144, enableHWA: false, canvasMaxAreaInBytes: 24e6 });
        const task = loadingTask, loaded = await task.promise;
        if (ticket !== request || !active()) { safeDestroy(loaded); return false; }
        if (!Number.isSafeInteger(loaded.numPages) || loaded.numPages !== item.pages) throw Error('Le nombre de pages ne correspond pas au catalogue.');
        pdf = loaded; state.pages = loaded.numPages; state.loaded = true; state.status = 'rendering'; state.error = '';
        paint(); if (!env.renderApp) afterRender();
        Promise.resolve(pdf.getOutline?.()).then(items => { if (ticket !== request || !active()) return; outline = []; destinations = []; const add = (rows, depth) => { for (const row of rows || []) { if (outline.length >= 350) break; if (row.dest) { outline.push({ title: String(row.title || 'Rubrique').slice(0, 300), depth }); destinations.push(row.dest); } if (depth < 6) add(row.items, depth + 1); } }; add(items, 0); const box = $('[data-training-outline]'); if (box) box.innerHTML = contentsHTML(); }).catch(() => {});
        return true;
      } catch (_) {
        if (ticket !== request || !active()) return false;
        safeDestroy(loadingTask); loadingTask = null; pdf = null; state.status = 'error'; state.error = 'Le PDF n’a pas pu être ouvert. Vérifiez votre connexion et réessayez, ou ouvrez le fichier avec votre lecteur habituel.'; state.loaded = false; syncReader(); tell(state.error, 'error'); return false;
      }
    }
    async function destination(value) {
      const current = pdf, ticket = request; if (!current || !active()) return;
      try { let target = typeof value === 'string' ? await current.getDestination(value) : value; if (!Array.isArray(target) || !target[0] && target[0] !== 0) return; const page = Number.isInteger(target[0]) ? target[0] + 1 : (await current.getPageIndex(target[0])) + 1; if (ticket === request && current === pdf) move(page); } catch (_) { tell('Ce repère ne peut pas être ouvert. Utilisez le numéro de page.', 'warning'); }
    }
    function move(value) { if (!active() || !pdf || !Number.isInteger(value) || value < 1 || value > state.pages) return false; state.page = value; state.error = ''; state.contentsOpen = false; const panel = $('#training-contents'); if (panel) panel.hidden = true; $('[data-training-action="contents"]')?.setAttribute('aria-expanded', 'false'); drawPage(); return true; }
    function drawPage() {
      if (!active() || !pdf || state.view !== 'reader' || !$('#training-canvas')) return Promise.resolve();
      const sequence = ++renderSequence, document = pdf, ticket = request;
      try { renderTask?.cancel?.(); } catch (_) {}
      // A canvas cannot participate in two PDF.js render tasks, even during cancellation.
      renderBarrier = renderBarrier.catch(() => {}).then(() => renderPage(sequence, document, ticket));
      return renderBarrier;
    }
    async function renderPage(sequence, document, ticket) {
      if (sequence !== renderSequence || ticket !== request || !active()) return;
      state.status = 'rendering'; state.rendered = false; syncReader();
      const canvas = $('#training-canvas'), stage = $('#training-reader-stage'), sheet = $('#training-sheet'), linkLayer = $('#training-page-links'); if (!canvas || !stage || !sheet) return;
      canvas.hidden = true; if (linkLayer) linkLayer.innerHTML = ''; links = []; const textBox = $('#training-page-text'); if (textBox) textBox.textContent = 'Le texte de la page se prépare.';
      try {
        try { pageProxy?.cleanup?.(); } catch (_) {} pageProxy = null;
        const page = await document.getPage(state.page); if (sequence !== renderSequence || ticket !== request || !active()) return;
        pageProxy = page; const natural = page.getViewport({ scale: 1 }), width = Math.max(180, (stage.clientWidth || 700) - 32); lastWidth = stage.clientWidth;
        const viewport = page.getViewport({ scale: width / natural.width * state.zoom }), density = Math.min(2, Math.max(1, Number(typeof env.devicePixelRatio === 'function' ? env.devicePixelRatio() : env.devicePixelRatio) || 1));
        const outputScale = Math.min(density, Math.sqrt(6e6 / (viewport.width * viewport.height)));
        canvas.width = Math.max(1, Math.floor(viewport.width * outputScale)); canvas.height = Math.max(1, Math.floor(viewport.height * outputScale)); canvas.style.width = Math.floor(viewport.width) + 'px'; canvas.style.height = Math.floor(viewport.height) + 'px'; sheet.style.width = Math.floor(viewport.width) + 'px'; sheet.style.height = Math.floor(viewport.height) + 'px';
        const context = canvas.getContext('2d', { alpha: false }); if (!context) throw Error('Canvas indisponible.');
        const task = page.render({ canvas, canvasContext: context, viewport, transform: outputScale === 1 ? undefined : [outputScale, 0, 0, outputScale, 0, 0], background: 'rgb(255,255,255)' }); renderTask = task;
        await task.promise; if (sequence !== renderSequence || ticket !== request || !active()) return;
        renderTask = null; state.status = 'ready'; state.rendered = true; state.error = ''; canvas.hidden = false; canvas.setAttribute('aria-label', selected().title + ' · page ' + state.page + ' sur ' + state.pages); canvas.dataset.pdfPage = String(state.page); syncReader();
        Promise.resolve(page.getTextContent?.()).then(content => { if (sequence !== renderSequence || ticket !== request || !active()) return; const target = $('#training-page-text'); if (target) target.textContent = (content?.items || []).map(item => typeof item.str === 'string' ? item.str : '').join(' ').slice(0, 100000) || 'Cette page est composée principalement d’illustrations. Ouvrez le PDF original pour utiliser les fonctions de votre lecteur.'; }).catch(() => {});
        Promise.resolve(page.getAnnotations?.({ intent: 'display' })).then(items => {
          if (sequence !== renderSequence || ticket !== request || !active()) return;
          const layer = $('#training-page-links'); if (!layer) return;
          links = []; const buttons = [];
          for (const item of items || []) {
            if (!item.dest || !Array.isArray(item.rect) || item.rect.length !== 4 || !item.rect.every(Number.isFinite) || typeof viewport.convertToViewportPoint !== 'function') continue;
            const first = viewport.convertToViewportPoint(item.rect[0], item.rect[1]);
            const last = viewport.convertToViewportPoint(item.rect[2], item.rect[3]);
            const rect = [...first, ...last]; if (rect.length !== 4 || !rect.every(Number.isFinite)) continue;
            const x = Math.max(0, Math.min(rect[0], rect[2])), y = Math.max(0, Math.min(rect[1], rect[3]));
            const w = Math.min(viewport.width, Math.max(rect[0], rect[2])) - x, h = Math.min(viewport.height, Math.max(rect[1], rect[3])) - y;
            if (w < 1 || h < 1) continue;
            const index = links.push(item.dest) - 1;
            buttons.push(`<button type="button" data-training-link="${index}" style="left:${x}px;top:${y}px;width:${w}px;height:${h}px" aria-label="Ouvrir le renvoi ${index + 1} de cette page"></button>`);
          }
          layer.innerHTML = buttons.join('');
        }).catch(() => {});
      } catch (error) { if (sequence !== renderSequence || ticket !== request || !active() || error?.name === 'RenderingCancelledException') return; state.status = 'error'; state.error = 'Cette page ne peut pas être affichée. Réessayez, choisissez une autre page, ou utilisez le PDF original.'; state.rendered = false; canvas.hidden = true; syncReader(); }
    }
    function afterRender() {
      if (!actorCheck() || !active()) return;
      if (state.view === 'library') { if (!catalog && state.status !== 'error') ensureCatalog().then(() => { if (active() && state.view === 'library') paint(); }); return; }
      const stage = $('#training-reader-stage'); resizeObserver?.disconnect?.(); resizeObserver = null;
      if (stage && env.ResizeObserver) { resizeObserver = new env.ResizeObserver(() => { if (Math.abs(stage.clientWidth - lastWidth) < 2 || !pdf) return; clearTimeout(resizeTimer); resizeTimer = setTimeout(() => drawPage(), 140); }); resizeObserver.observe(stage); }
      if (pdf) drawPage(); else syncReader();
    }
    doc?.addEventListener?.('click', event => {
      const node = event.target.closest?.('[data-training-open],[data-training-action],[data-training-destination],[data-training-link],[data-training-download],[data-training-external]'); if (!node) return;
      if (!actorCheck()) { event.preventDefault(); return; }
      if (node.hasAttribute('data-training-download') || node.hasAttribute('data-training-external')) return;
      if (node.hasAttribute('data-training-open')) { event.preventDefault(); open(node.dataset.trainingOpen); return; }
      if (!active()) return;
      if (node.hasAttribute('data-training-destination')) { destination(destinations[Number(node.dataset.trainingDestination)]); return; }
      if (node.hasAttribute('data-training-link')) { destination(links[Number(node.dataset.trainingLink)]); return; }
      const action = node.dataset.trainingAction;
      if (action === 'library') { close(); paint(); $('#training-title')?.focus({ preventScroll: true }); }
      else if (action === 'catalog-retry') { state.error = ''; state.status = 'idle'; paint(); afterRender(); }
      else if (action === 'clear-query') { state.query = ''; const field = $('#training-query'); if (field) field.value = ''; const results = $('#training-volumes-results'); if (results && catalog) results.innerHTML = volumesHTML(); field?.focus(); }
      else if (action === 'previous') move(state.page - 1);
      else if (action === 'next') move(state.page + 1);
      else if (action === 'retry') { if (pdf) drawPage(); else open(state.selectedId); }
      else if (action === 'contents') { state.contentsOpen = !state.contentsOpen; const panel = $('#training-contents'); if (panel) panel.hidden = !state.contentsOpen; node.setAttribute('aria-expanded', String(state.contentsOpen)); if (state.contentsOpen) panel?.querySelector('button')?.focus(); }
      else if (['zoom-in', 'zoom-out', 'fit'].includes(action) && pdf) { state.zoom = action === 'fit' ? 1 : Math.min(5, Math.max(.75, state.zoom + (action === 'zoom-in' ? .25 : -.25))); drawPage(); }
    });
    doc?.addEventListener?.('input', event => { if (event.target.id !== 'training-query' || !active()) return; state.query = event.target.value.slice(0, 120); const results = $('#training-volumes-results'); if (results && catalog) results.innerHTML = volumesHTML(); const clear = $('.training-search [data-training-action="clear-query"]'); if (clear) clear.hidden = !state.query; });
    doc?.addEventListener?.('submit', event => { if (event.target.id !== 'training-page-form') return; event.preventDefault(); if (!active()) return; const input = $('#training-page-input'), value = Number(input?.value); if (!move(value)) { input?.setAttribute('aria-invalid', 'true'); tell('Choisissez une page entière entre 1 et ' + state.pages + '.', 'warning'); input?.focus(); } else input?.removeAttribute('aria-invalid'); });
    doc?.addEventListener?.('keydown', event => { if (!active() || !pdf || event.target.id !== 'training-reader-stage' || event.isComposing || event.ctrlKey || event.metaKey || event.altKey) return; const amount = ['PageDown', 'ArrowRight'].includes(event.key) ? 1 : ['PageUp', 'ArrowLeft'].includes(event.key) ? -1 : 0; if (amount || ['Home', 'End'].includes(event.key)) { event.preventDefault(); move(event.key === 'Home' ? 1 : event.key === 'End' ? state.pages : Math.max(1, Math.min(state.pages, state.page + amount))); } });
    return Object.freeze({ render, afterRender, open, close, hasUnsaved: () => false, getState() { const authorized = actorCheck(); return { authorized, owner: authorized ? state.owner : '', view: state.view, selectedId: state.selectedId, query: state.query, status: state.status, page: state.page, pages: state.pages, zoom: state.zoom, error: state.error, loaded: state.loaded, rendered: state.rendered, catalogCount: authorized ? catalog?.documents.length || 0 : 0 }; } });
  }
  return { createTraining, validateCatalog, formatBytes, normalizeQuery };
});
