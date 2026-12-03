/* Atlas des services: presentation-only identities, independent of grades and rights. */
(function (root, factory) {
  'use strict';
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root?.document) root.SigaBranches = Object.freeze(api.createBranches(root));
})(typeof window === 'undefined' ? globalThis : window, function () {
  'use strict';
  const escape = value => String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const normalize = value => String(value ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim().replace(/^(?:division|bureau)\s+/, '');
  const matchesQuery = (text, query) => {
    const value = normalize(text), search = normalize(query);
    return !search || value.includes(search) || value.replace(/\s/g, '').includes(search.replace(/\s/g, ''));
  };
  const familyData = [
    ['direction', 'Direction & coordination', 'Direction DANTIC', 'Ambre · coordonner', 'compass', ['DANTIC', 'DIRECTION DANTIC']],
    ['documentation', 'Documentation & archives', 'DIVISION DOCUMENTATION ET ARCHIVES', 'Bleus · transmettre la mémoire', 'layers', ['DOCUMENTATION ET ARCHIVES']],
    ['reseaux', 'Réseaux & infrastructure', 'DIVISION ADMINISTRATION RESEAUX', 'Verts · relier et protéger', 'network', ['ADMINISTRATION RESEAUX', 'ADMINISTRATION DES RESEAUX']],
    ['applications', 'Données & applications', 'DIVISION BASE DE DONNÉES ET DÉVELOPPEMENT DES APPLICATIONS', 'Prunes · concevoir et accompagner', 'grid', ['BASE DE DONNEES ET DEVELOPPEMENT DES APPLICATIONS']],
    ['externe', 'Hors cadre · Secrétariat général', 'Hors cadre — Secrétariat Général', 'Ardoise · rattachement extérieur', 'satellite', ['HORS CADRE SECRETARIAT GENERAL']]
  ];
  const families = Object.freeze(familyData.map(([id, label, division, caption, glyph, aliases]) => Object.freeze({ id, label, division, caption, glyph, aliases: aliases.map(normalize) })));
  // Each pair has a unique, readable ink. Symbols and codes also distinguish
  // branches when the user cannot distinguish the colors.
  const entries = [
    ['direction', 'direction', 'DIR', 'Direction DANTIC', 'Ambre', 'compass', '#765418', '#f1e7d1', '#e3cb90', '#352e1e', ['Direction', 'Direction DANTIC']],
    ['secretariat', 'direction', 'SEC', 'Secrétariat de Direction', 'Cuivre', 'envelope', '#85502d', '#f3e4d8', '#e9bd99', '#372a22', ['SECRETARIAT DE DIRECTION']],
    ['documentation-direct', 'documentation', 'DOC·00', 'Rattachement direct · Documentation & archives', 'Bleu minéral', 'layers', '#2e587a', '#e0eaf2', '#adcde4', '#202e3a', []],
    ['archives', 'documentation', 'DOC·01', 'Archives', 'Bleu encre', 'archive', '#254f70', '#dfeaf0', '#a5c6df', '#1d2c38', ['Archives']],
    ['bibliotheque', 'documentation', 'DOC·02', 'Bibliothèque, Photothèque et Filmothèque', 'Indigo', 'book', '#354c8a', '#e3e7f5', '#b6c6f3', '#262c42', ['Bibliotheque Phototheque et Filmotheque']],
    ['publication', 'documentation', 'DOC·03', 'Production et Publication', 'Bleu iris', 'publication', '#544b86', '#e9e5f4', '#c8bceb', '#2d2940', ['Production et Publication']],
    ['reseaux-direct', 'reseaux', 'RÉS·00', 'Rattachement direct · Administration réseaux', 'Jade', 'network', '#23624f', '#deeee5', '#a9dcc4', '#20332b', []],
    ['reseaux-internet', 'reseaux', 'RÉS·01', 'Réseaux et Site Internet', 'Sarcelle', 'globe', '#14616b', '#dbedf0', '#9bd8df', '#1c3137', ['Reseaux et Site Internet']],
    ['maintenance', 'reseaux', 'RÉS·02', 'Maintenance des équipements informatiques', 'Vert forêt', 'wrench', '#3d6136', '#e4eddf', '#bad4aa', '#293324', ['Maintenance des Equipements Informatiques']],
    ['securite', 'reseaux', 'RÉS·03', 'Sécurité informatique', 'Pétrole', 'shield', '#285368', '#e0eaf0', '#a9cdda', '#21313b', ['Securite Informatique']],
    ['applications-direct', 'applications', 'APP·00', 'Rattachement direct · Données & applications', 'Prune', 'grid', '#65418c', '#ebe1f3', '#d0b5ec', '#31253d', []],
    ['bases-donnees', 'applications', 'APP·01', 'Administration des bases des données', 'Améthyste', 'database', '#594191', '#e9e2f5', '#c6b9ef', '#2c263e', ['Administration des Bases des Donnees']],
    ['developpement', 'applications', 'APP·02', 'Études et Développement des applications', 'Mûre', 'code', '#833f72', '#f1e0eb', '#e0afd2', '#392536', ['Etudes et Developpement des Applications']],
    ['support', 'applications', 'APP·03', 'Exploitation des applications et Support', 'Bois de rose', 'headset', '#76485e', '#f0e3e9', '#dcb7c8', '#352830', ['Exploitation des Applications et Support']],
    ['hors-cadre', 'externe', 'EXT', 'Hors cadre · Secrétariat général', 'Ardoise', 'satellite', '#525d6a', '#e7ebee', '#bdc9d7', '#2b3038', ['Hors cadre']]
  ];
  const catalog = Object.freeze(entries.map(([id, familyId, code, label, colorName, glyph, color, soft, darkColor, darkSoft, aliases]) => Object.freeze({ id, familyId, code, label, colorName, glyph, color, soft, darkColor, darkSoft, known: true, familyLabel: families.find(f => f.id === familyId).label, aliases: aliases.map(normalize) })));
  const paths = Object.freeze({
    compass: '<path d="m12 2 8 10-8 10-8-10Z M8 12h8 M12 7v10"/>',
    envelope: '<rect x="3" y="5" width="18" height="14" rx="3"/><path d="m4 7 8 6 8-6 M3 16l5-4 M21 16l-5-4"/>',
    layers: '<path d="m12 3 9 5-9 5-9-5Z M3 12l9 5 9-5 M3 16l9 5 9-5"/>',
    archive: '<rect x="4" y="7" width="16" height="14" rx="2"/><path d="M3 3h18v4H3z M9 12h6 M10 16h4"/>',
    book: '<path d="M12 6c-3-3-7-3-10-2v15c4-1 7 0 10 2 3-2 6-3 10-2V4c-3-1-7-1-10 2Z M12 6v15 M5 8l4 1 M15 9l4-1"/>',
    publication: '<path d="M4 4h9v5h6v12H4Z M13 4l6 5 M8 14h7 M8 17h5 M16 3l4 4"/>',
    network: '<rect x="9" y="2" width="6" height="6" rx="1"/><rect x="2" y="16" width="6" height="6" rx="1"/><rect x="16" y="16" width="6" height="6" rx="1"/><path d="M12 8v4H5v4 M12 12h7v4"/>',
    globe: '<circle cx="12" cy="12" r="10"/><ellipse cx="12" cy="12" rx="4" ry="10"/><path d="M2 12h20 M4 6h16 M4 18h16"/>',
    wrench: '<path d="M14 5a6 6 0 0 0-7 7L2 17a3 3 0 0 0 5 5l5-5a6 6 0 0 0 7-8l-4 4-4-4 4-4Z"/>',
    shield: '<path d="m12 2 8 3v6c0 5-4 9-8 11-4-2-8-6-8-11V5Z"/><rect x="8" y="10" width="8" height="7" rx="1"/><path d="M10 10V8a2 2 0 0 1 4 0v2"/>',
    grid: '<rect x="2" y="2" width="7" height="7" rx="1"/><rect x="15" y="2" width="7" height="7" rx="1"/><rect x="2" y="15" width="7" height="7" rx="1"/><rect x="15" y="15" width="7" height="7" rx="1"/><path d="M9 5h6 M5 9v6 M19 9v6 M9 19h6"/>',
    database: '<ellipse cx="12" cy="5" rx="9" ry="3"/><path d="M3 5v14c0 4 18 4 18 0V5 M3 12c0 4 18 4 18 0"/>',
    code: '<path d="m7 6-6 6 6 6 M17 6l6 6-6 6 M14 3l-4 18"/>',
    headset: '<path d="M3 13v-2a9 9 0 0 1 18 0v5a4 4 0 0 1-4 4h-3"/><rect x="2" y="11" width="5" height="8" rx="2"/><rect x="17" y="11" width="5" height="8" rx="2"/><path d="M11 21h4"/>',
    satellite: '<circle cx="12" cy="12" r="4"/><ellipse cx="12" cy="12" rx="11" ry="6" transform="rotate(-35 12 12)"/><path d="m4 3 2 1 M19 20l2 1"/>',
    close: '<path d="m6 6 12 12 M18 6 6 18"/>',
    unknown: '<path d="m12 2 10 10-10 10L2 12Z M9 9a3 3 0 0 1 6 0c0 2-3 2-3 4 M12 17h.01"/>'
  });
  const symbol = glyph => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths[glyph] || paths.unknown}</svg>`;
  const directNames = new Set(['', 'rattachement direct a la division']);
  function resolve(input) {
    if (input?.id && input?.known) { const canonical = catalog.find(item => item.id === input.id); if (canonical) return canonical; }
    const p = input?.prof || input || {}, division = normalize(p.division), bureau = normalize(p.bureau);
    const external = p.section === 'off' || division === 'hors cadre secretariat general' || bureau === 'hors cadre';
    const family = external ? families.find(f => f.id === 'externe') : families.find(f => f.aliases.includes(division));
    if (family) {
      const choices = catalog.filter(item => item.familyId === family.id);
      const exact = choices.find(item => item.aliases.includes(bureau));
      if (exact) return exact;
      if (directNames.has(bureau) && family.id !== 'direction') return choices[0];
      if (family.id === 'direction' && directNames.has(bureau)) return choices[0];
    }
    return { id: 'non-cartographie:' + division.slice(0, 120) + ':' + bureau.slice(0, 120), familyId: 'non-cartographie', familyLabel: 'Rattachement à préciser', code: 'À CL.', label: String(p.bureau || p.division || 'Branche non renseignée').slice(0, 180), colorName: 'Gris neutre', glyph: 'unknown', color: '#56616e', soft: '#e9ecee', darkColor: '#bec9d5', darkSoft: '#2a3038', known: false };
  }
  function attributes(input) {
    const item = input?.known !== undefined && input?.id ? input : resolve(input);
    // Only canonical palette values enter styles; arbitrary input never supplies CSS.
    const canonical = catalog.find(x => x.id === item.id) || resolve({});
    return `data-branch-id="${escape(item.id)}" data-branch-family="${escape(item.familyId)}" style="--branch-light:${canonical.color};--branch-light-soft:${canonical.soft};--branch-dark:${canonical.darkColor};--branch-dark-soft:${canonical.darkSoft}"`;
  }
  function badge(input, options = {}) {
    const item = resolve(input), full = item.familyLabel + ' — ' + item.label;
    return `<span class="branch-badge${options.compact ? ' branch-badge-compact' : ''}" ${attributes(item)} title="${escape(full)}"><span class="branch-mark">${symbol(item.glyph)}</span><span class="branch-badge-copy"><span class="branch-code">${escape(item.code)}</span><span class="${options.compact ? 'branch-label-sr' : 'branch-label'}">${escape(item.label)}</span></span></span>`;
  }
  function legendHTML(roster = []) {
    const unknown = new Map();
    if (Array.isArray(roster)) for (const p of roster) { if (p?.active === false) continue; const identity = resolve(p); if (!identity.known) unknown.set(identity.id, identity); }
    const groups = families.map((family, index) => {
      const items = catalog.filter(item => item.familyId === family.id);
      const cards = items.map(item => `<article class="branch-atlas-card" ${attributes(item)} data-branch-search="${escape(normalize(family.label + ' ' + item.label + ' ' + item.code + ' ' + item.colorName))}"><span class="branch-atlas-symbol">${symbol(item.glyph)}</span><div><span class="branch-atlas-code">${escape(item.code)} · ${escape(item.colorName)}</span><h3>${escape(item.label)}</h3><p>${item.code.endsWith('00') ? 'Responsable et experts directement rattachés à la division.' : item.familyId === 'externe' ? 'Aucun rattachement hiérarchique DANTIC n’est attribué à ce groupe.' : 'Ce symbole et cette couleur suivent les personnes de ce service.'}</p></div></article>`).join('');
      return `<details class="branch-atlas-family" data-branch-family-group="${family.id}" data-default-open="${index === 0}"${index === 0 ? ' open' : ''}><summary><span>${symbol(family.glyph)}<span><b>${escape(family.label)}</b><small>${escape(family.caption)}</small></span></span><span class="branch-atlas-count">${items.length} repère${items.length===1?'':'s'}</span></summary><div class="branch-atlas-grid">${cards}</div></details>`;
    }).join('');
    const unmapped = unknown.size ? `<details class="branch-atlas-family" data-branch-family-group="non-cartographie"><summary><span>${symbol('unknown')}<span><b>À cartographier</b><small>Les rattachements non reconnus restent neutres, sans affectation supposée.</small></span></span><span class="branch-atlas-count">${unknown.size}</span></summary><div class="branch-atlas-grid">${[...unknown.values()].sort((a, b) => a.label.localeCompare(b.label, 'fr')).map(item => `<article class="branch-atlas-card" ${attributes(item)} data-branch-search="${escape(normalize(item.label))}"><span class="branch-atlas-symbol">${symbol('unknown')}</span><div><span class="branch-atlas-code">À CL. · Gris neutre</span><h3>${escape(item.label)}</h3><p>Rattachement à préciser dans le référentiel.</p></div></article>`).join('')}</div></details>` : '';
    return `<header class="branch-atlas-header"><div><p class="branch-atlas-eyebrow">SIGA · REPÈRES ADMINISTRATIFS</p><h2 id="branch-atlas-title">L’atlas des services<span>.</span></h2><p>Une couleur, un symbole, un service : retrouvez le sens de chaque repère.</p></div><button type="button" class="icon-button" data-branch-close aria-label="Fermer l’atlas">${symbol('close')}</button></header><div class="branch-atlas-tools"><label for="branch-atlas-search">Rechercher une branche, un bureau ou un code<input id="branch-atlas-search" type="search" data-branch-query placeholder="Ex. Archives, APP·02, Sécurité…" autocomplete="off"></label><p class="branch-atlas-result" data-branch-result role="status">${catalog.length + unknown.size} identités visuelles</p></div><div class="branch-atlas-body"><p class="branch-atlas-note"><b>Comment lire les repères ?</b> La famille annonce la division ; le symbole, la nuance et le code identifient le bureau. Ce sont des repères de service : ils n’indiquent ni le grade, ni les droits d’accès. Le libellé reste toujours disponible pour lire sans dépendre de la couleur.</p>${groups}${unmapped}<p class="branch-atlas-empty" data-branch-empty hidden>Aucune branche ne correspond. Essayez le nom de la division ou du bureau.</p></div>`;
  }
  function createBranches(env) {
    const doc = env.document;
    let getRoster = () => [], mounted = false, dialog = null, opener = null;
    function filter() {
      if (!dialog) return;
      const query = normalize(dialog.querySelector('[data-branch-query]')?.value);
      let count = 0;
      for (const group of dialog.querySelectorAll('[data-branch-family-group]')) {
        let visible = 0;
        for (const card of group.querySelectorAll('[data-branch-search]')) { card.hidden = !matchesQuery(card.dataset.branchSearch, query); if (!card.hidden) visible++; }
        group.hidden = !visible; group.open = query ? Boolean(visible) : group.dataset.defaultOpen === 'true'; count += visible;
      }
      dialog.querySelector('[data-branch-result]').textContent = `${count} identité${count === 1 ? '' : 's'} ${query ? 'trouvée' + (count === 1 ? '' : 's') : 'visuelle' + (count === 1 ? '' : 's')}`;
      dialog.querySelector('[data-branch-empty]').hidden = count !== 0;
    }
    function close() { if (dialog?.open) dialog.close(); if (opener?.isConnected) opener.focus(); }
    function open(button) {
      if (doc.querySelector('#pwa-update-dialog[open],#siga-account-dialog[open]')) return false;
      opener = button || doc.activeElement;
      if (!dialog) {
        dialog = doc.createElement('dialog'); dialog.id = 'branch-atlas-dialog'; dialog.className = 'branch-atlas-dialog'; dialog.setAttribute('aria-labelledby', 'branch-atlas-title');
        doc.body.append(dialog);
        dialog.addEventListener('cancel', event => { event.preventDefault(); close(); });
        dialog.addEventListener('click', event => { if (event.target === dialog || event.target.closest('[data-branch-close]')) close(); });
        dialog.addEventListener('input', event => { if (event.target.matches('[data-branch-query]')) filter(); });
      }
      let roster = []; try { roster = getRoster() || []; } catch (_) {}
      dialog.innerHTML = legendHTML(roster);
      dialog.scrollTop = 0;
      if (!dialog.open) dialog.showModal();
      dialog.querySelector('[data-branch-query]')?.focus();
      return true;
    }
    function mount(container, options = {}) {
      if (typeof options.getRoster === 'function') getRoster = options.getRoster;
      if (!mounted) {
        mounted = true;
        doc.addEventListener('click', event => { const button = event.target.closest('[data-branch-guide]'); if (button) { event.preventDefault(); open(button); } });
      }
    }
    return { resolve, badge, attributes, legendHTML, mount, open, close, catalog, families };
  }
  return { normalize, matchesQuery, resolve, badge, attributes, legendHTML, createBranches, catalog, families };
});
