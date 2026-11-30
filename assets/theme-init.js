/* Thème appliqué avant la première peinture. Préférences propres à Courier Rony. */
(function () {
  const key = 'courier-rony:theme';
  const system = window.matchMedia('(prefers-color-scheme: dark)');
  let preference;
  try { preference = localStorage.getItem(key); } catch (_) {}
  const current = () => ['light', 'dark'].includes(preference) ? preference : system.matches ? 'dark' : 'light';
  function apply() {
    const theme = current();
    document.documentElement.dataset.theme = theme;
    document.documentElement.style.colorScheme = theme;
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.content = theme === 'dark' ? '#0b0f14' : '#161b22';
    window.dispatchEvent(new CustomEvent('courier:themechange', { detail: { theme } }));
  }
  window.CourierAppearance = {
    getTheme: current,
    setTheme(theme) {
      if (!['light', 'dark'].includes(theme)) return;
      preference = theme;
      try { localStorage.setItem(key, theme); } catch (_) {}
      apply();
    }
  };
  system.addEventListener('change', () => { if (!['light', 'dark'].includes(preference)) apply(); });
  window.addEventListener('storage', event => { if (event.key === key) { preference = event.newValue; apply(); } });
  apply();
})();
