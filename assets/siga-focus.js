/* Navigation financière par rubriques : conserver les nœuds et les saisies,
   montrer la bonne information sans dérouler toute la page. */
(function (global) {
  'use strict';
  function createFinanceFocus({ document: doc, actor = () => 'current', hash = () => '', reducedMotion = () => false, Observer = typeof MutationObserver === 'function' ? MutationObserver : null } = {}) {
    const pages = new WeakMap(), selections = new Map(), live = new Set();
    const pageSize = 8;
    const definitions = [
      ['finance-synthesis', 'Synthèse'], ['finance-expenses', 'Dépenses'],
      ['finance-budgets', 'Budgets'], ['finance-converter', 'Convertisseur']
    ];
    function paginate(state, container, rowSelector, noun) {
      if (!container) return;
      const pager = doc.createElement('nav'), previous = doc.createElement('button'), next = doc.createElement('button'), label = doc.createElement('span');
      pager.className = 'siga-finance-pager'; pager.setAttribute('aria-label', 'Pagination des ' + noun);
      previous.type = next.type = 'button'; previous.className = next.className = 'btn alt';
      previous.textContent = 'Précédent'; next.textContent = 'Suivant';
      label.setAttribute('aria-live', 'polite'); label.setAttribute('aria-atomic', 'true');
      pager.append(previous, label, next); container.after(pager);
      let page = 0, rows = [];
      function paint() {
        const count = rows.length, last = Math.max(0, Math.ceil(count / pageSize) - 1);
        page = Math.min(page, last);
        rows.forEach((row, index) => { row.hidden = index < page * pageSize || index >= (page + 1) * pageSize; });
        label.textContent = count ? `${page * pageSize + 1}–${Math.min((page + 1) * pageSize, count)} sur ${count} ${noun}` : `0 ${noun}`;
        previous.disabled = page === 0; next.disabled = page === last;
        pager.hidden = count <= pageSize;
      }
      function refresh() { rows = [...container.querySelectorAll(rowSelector)]; page = 0; paint(); }
      previous.addEventListener('click', () => { if (page > 0) { page--; paint(); container.scrollIntoView?.({ block: 'start', behavior: reducedMotion() ? 'auto' : 'smooth' }); } });
      next.addEventListener('click', () => { if ((page + 1) * pageSize < rows.length) { page++; paint(); container.scrollIntoView?.({ block: 'start', behavior: reducedMotion() ? 'auto' : 'smooth' }); } });
      if (Observer) {
        const observer = new Observer(refresh);
        // Les changements hidden des lignes ne sont pas observés : le filtre
        // métier remplace les enfants, la pagination ne modifie aucun modèle.
        observer.observe(container, { childList: true, subtree: true });
        state.observers.push(observer);
      }
      refresh();
    }
    function show(state, id, reveal = false) {
      const selected = state.items.find(item => item.id === id);
      if (!selected) return false;
      state.selected = id;
      selections.set(state.actor, id);
      for (const item of state.items) {
        const active = item === selected;
        item.panel.hidden = !active;
        item.panel.dataset.sigaFocusActive = String(active);
        item.tab.setAttribute('aria-selected', String(active));
        item.tab.setAttribute('tabindex', active ? '0' : '-1');
      }
      // Le mois et le bureau restent partagés entre synthèse, dépenses et budgets.
      // Ils n'interviennent pas dans le calcul USD/CDF et encombraient cette vue.
      const converter = id === 'finance-converter';
      if (state.scope) state.scope.hidden = converter;
      if (state.footnote) state.footnote.hidden = converter || id === 'finance-budgets';
      if (state.budgetCaption) {
        const currency = state.page.querySelector('[data-finance-filter="currency"]')?.value;
        state.budgetCaption.textContent = state.budgetCaptionText + (currency ? ' Filtre actif : ' + currency + ' (onglet Dépenses).' : '');
      }
      if (reveal) state.nav.scrollIntoView?.({ block: 'start', behavior: reducedMotion() ? 'auto' : 'smooth' });
      return true;
    }
    function mount(container = doc) {
      if (!container?.querySelectorAll) return;
      for (const state of live) if (state.page.isConnected === false) {
        state.observers.forEach(observer => observer.disconnect()); live.delete(state);
      }
      const found = [...container.querySelectorAll('.finance-page')];
      if (container.matches?.('.finance-page')) found.unshift(container);
      for (const page of found) {
        if (pages.has(page) || page.classList.contains('finance-access-denied')) continue;
        const nav = page.querySelector('.finance-quick-nav');
        if (!nav) continue;
        const state = { page, nav, actor: String(actor() || 'current'), selected: '', scope: page.querySelector('.finance-scope'), footnote: page.querySelector('.finance-footnote'), items: [], observers: [] };
        state.budgetCaption = page.querySelector('#finance-budgets .finance-section-heading > small');
        state.budgetCaptionText = state.budgetCaption?.textContent || '';
        for (const [id, label] of definitions) {
          const panel = page.querySelector('#' + id);
          if (!panel) continue;
          let tab = nav.querySelector('[data-finance-jump="' + id + '"]');
          if (!tab) { tab = doc.createElement('a'); tab.href = '#' + id; tab.dataset.financeJump = id; }
          tab.textContent = label;
          tab.id = 'siga-focus-tab-' + id;
          tab.setAttribute('role', 'tab'); tab.setAttribute('aria-controls', id);
          panel.setAttribute('role', 'tabpanel'); panel.setAttribute('aria-labelledby', tab.id);
          panel.dataset.sigaFocusPanel = '';
          nav.append(tab);
          state.items.push({ id, tab, panel });
        }
        if (state.items.length < 2) continue;
        nav.setAttribute('role', 'tablist'); nav.setAttribute('aria-label', 'Rubriques des frais de fonctionnement');
        nav.querySelector('span')?.setAttribute('aria-hidden', 'true');
        page.classList.add('siga-focus-finance');
        pages.set(page, state); live.add(state);
        const note = page.querySelector('.finance-demo-note');
        if (note && !note.parentElement?.classList.contains('siga-finance-notice')) {
          const disclosure = doc.createElement('details'), summary = doc.createElement('summary');
          disclosure.className = 'siga-finance-notice';
          summary.textContent = 'Démonstration locale · CDF et USD séparés';
          note.before(disclosure); disclosure.append(summary, note);
        }
        // Capturer au niveau de la navigation conserve les effets de clic du
        // document et évite le défilement de l'ancien gestionnaire d'ancres.
        nav.addEventListener('click', event => {
          const tab = event.target.closest('[data-finance-jump]');
          if (!tab || !nav.contains(tab)) return;
          event.preventDefault(); event.stopPropagation();
          if (show(state, tab.dataset.financeJump, true)) tab.focus({ preventScroll: true });
        });
        nav.addEventListener('keydown', event => {
          const index = state.items.findIndex(item => item.tab === event.target);
          if (index < 0) return;
          let next;
          if (event.key === 'ArrowRight' || event.key === 'ArrowDown') next = (index + 1) % state.items.length;
          else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') next = (index + state.items.length - 1) % state.items.length;
          else if (event.key === 'Home') next = 0;
          else if (event.key === 'End') next = state.items.length - 1;
          else if (event.key === ' ' || event.key === 'Enter') next = index;
          else return;
          event.preventDefault();
          const item = state.items[next]; show(state, item.id, true); item.tab.focus({ preventScroll: true });
        });
        const requested = String(hash() || '').replace(/^#/, '');
        const remembered = selections.get(state.actor);
        const initial = [requested, remembered].find(id => state.items.some(item => item.id === id));
        show(state, initial || state.items[0].id);
        paginate(state, page.querySelector('[data-finance-results]'), '.finance-expense-row', 'dépenses');
        paginate(state, page.querySelector('[data-finance-budgets]'), '.finance-budget-card', 'budgets');
      }
    }
    function select(id, container = doc, reveal = true) {
      const page = container.matches?.('.finance-page') ? container : container.querySelector?.('.finance-page');
      const state = page && pages.get(page);
      return state ? show(state, id, reveal) : false;
    }
    return Object.freeze({ mount, select });
  }
  if (typeof module !== 'undefined' && module.exports) module.exports = { createFinanceFocus };
  else global.SigaFocus = createFinanceFocus({ document: global.document,
    actor: () => typeof U !== 'undefined' ? U?.id : 'current',
    hash: () => global.location.hash,
    reducedMotion: () => global.matchMedia('(prefers-reduced-motion: reduce)').matches
  });
})(typeof window !== 'undefined' ? window : globalThis);
