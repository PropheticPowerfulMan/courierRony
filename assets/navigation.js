/* Menu search works only with the entries already authorized by the shell. */
(function (root) {
  'use strict';
  const fold = value => String(value ?? '').normalize('NFD').replace(/\p{M}/gu, '').toLocaleLowerCase('fr-FR').replace(/œ/g, 'oe').replace(/æ/g, 'ae').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
  function matches(query, label, keywords = '') {
    const words = fold(query).split(/\s+/).filter(Boolean), haystack = fold(label + ' ' + keywords);
    return words.every(word => haystack.includes(word));
  }
  function createNavigation(env) {
    const doc = env.document, mounted = new WeakSet();
    let actor = null, query = '', menu = null, visible = [];
    const input = () => menu?.querySelector('[data-nav-query]');
    function filter() {
      if (!menu || !input()) return;
      const buttons = [...menu.querySelectorAll('.siga-nav button[data-siga]')];
      visible = buttons.filter(button => {
        const found = matches(query, button.getAttribute('aria-label') || button.textContent, button.dataset.navKeywords || '');
        button.hidden = !found;
        return found;
      });
      for (const group of menu.querySelectorAll('[data-nav-group]')) {
        const any = [...group.querySelectorAll('button[data-siga]')].some(button => !button.hidden);
        group.hidden = !any;
        const heading = menu.querySelector('[data-nav-heading="' + group.dataset.navGroup + '"]');
        if (heading) heading.hidden = !any;
      }
      const clear = menu.querySelector('[data-nav-clear]'), count = menu.querySelector('[data-nav-count]'), empty = menu.querySelector('[data-nav-empty]');
      if (clear) clear.hidden = !query;
      if (count) count.textContent = `${visible.length} rubrique${visible.length === 1 ? '' : 's'} ${query ? 'trouvée' + (visible.length === 1 ? '' : 's') : 'disponible' + (visible.length === 1 ? '' : 's')}`;
      if (empty) empty.hidden = visible.length !== 0;
    }
    function setQuery(value) {
      query = String(value || '').slice(0, 120);
      if (input() && input().value !== query) input().value = query;
      filter();
    }
    function focusSearch() { env.reveal?.(); input()?.focus(); }
    function click(event) {
      if (event.target.closest('[data-nav-search-open]')) { event.preventDefault(); focusSearch(); }
      else if (event.target.closest('[data-nav-clear]')) { event.preventDefault(); setQuery(''); input()?.focus(); }
    }
    function keydown(event) {
      if (!event.target.matches('[data-nav-query]')) return;
      if (event.key === 'Escape' && query) {
        event.preventDefault(); event.stopPropagation(); setQuery(''); return;
      }
      if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        event.preventDefault(); (event.key === 'ArrowDown' ? visible[0] : visible.at(-1))?.focus();
      } else if (event.key === 'Enter') {
        event.preventDefault();
        if (visible[0] && env.activate?.(visible[0]) !== false) env.focusContent?.();
      }
    }
    function mount(container) {
      const nextActor = env.getUser?.()?.id || null;
      if (actor !== nextActor) { actor = nextActor; query = ''; }
      menu = container || doc.getElementById('roles');
      if (!menu || !input()) return;
      if (!mounted.has(menu)) {
        mounted.add(menu);
        menu.addEventListener('input', event => { if (event.target.matches('[data-nav-query]')) setQuery(event.target.value); });
        menu.addEventListener('search', event => { if (event.target.matches('[data-nav-query]')) setQuery(event.target.value); });
        menu.addEventListener('keydown', keydown);
        menu.addEventListener('click', click);
      }
      input().value = query; filter();
    }
    return { mount, setQuery, focusSearch, reset() { actor = null; query = ''; visible = []; }, getState: () => ({ userId: actor, query, keys: visible.map(button => button.dataset.siga) }) };
  }
  if (typeof module === 'object' && module.exports) module.exports = { fold, matches, createNavigation };
  else root.SigaNavigation = createNavigation({ document: root.document,
    getUser: () => typeof U !== 'undefined' ? U : null,
    reveal: () => root.CourierExperience?.revealMenu?.(),
    activate: button => typeof sigaNavigate === 'function' && sigaNavigate(button.dataset.siga) === true,
    focusContent: () => { const heading = root.document.querySelector('#app h2,#app h1'); if (heading) { heading.tabIndex = -1; heading.focus({preventScroll:true}); } }
  });
})(typeof window !== 'undefined' ? window : globalThis);
