/* Pagination locale : filtres natifs conservés, listes longues sans page interminable. */
(function () {
  const pages = new Map(), SIZE = 12;
  function mount(container) {
    container.querySelectorAll('.siga-table').forEach((table, index) => {
      const body = table.tBodies[0]; if (!body) return;
      const rows = [...body.rows].filter(row => !row.querySelector('th'));
      if (rows.length <= SIZE) return;
      const key = (typeof SIGA_MOD === 'string' ? SIGA_MOD : 'courrier') + ':' + index;
      let page = Math.min(pages.get(key) || 0, Math.ceil(rows.length / SIZE) - 1);
      const pager = document.createElement('div'); pager.className = 'siga-pagination';
      pager.setAttribute('aria-label', 'Pagination du tableau');
      const label = document.createElement('span'), previous = document.createElement('button'), next = document.createElement('button');
      previous.className = next.className = 'btn alt'; previous.type = next.type = 'button';
      previous.textContent = 'Précédent'; next.textContent = 'Suivant';
      function paint() {
        pages.set(key, page);
        rows.forEach((row, rowIndex) => { row.hidden = rowIndex < page * SIZE || rowIndex >= (page + 1) * SIZE; });
        label.textContent = `${page * SIZE + 1}–${Math.min((page + 1) * SIZE, rows.length)} sur ${rows.length}`;
        previous.disabled = page === 0; next.disabled = (page + 1) * SIZE >= rows.length;
      }
      previous.addEventListener('click', () => { if (page > 0) { page--; paint(); } });
      next.addEventListener('click', () => { if ((page + 1) * SIZE < rows.length) { page++; paint(); } });
      pager.append(label, previous, next); table.closest('.siga-table-scroll').after(pager); paint();
    });
  }
  window.SigaTables = Object.freeze({ mount });
})();
