const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { parseColor, composite, contrastRatio } = require('../scripts/lib/contrast-audit.cjs');
const css = fs.readFileSync(path.join(__dirname, '../assets/siga-design.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
function palette(theme) {
  const result = {};
  for (const [, selector, declarations] of css.matchAll(/([^{}]+)\{([^{}]+)\}/g)) {
    if (selector.trim() !== ':root' && !(theme === 'dark' && selector.trim() === 'html[data-theme="dark"]')) continue;
    for (const [, name, color] of declarations.matchAll(/--([\w-]+):\s*(#[\da-f]{3,8})\s*;/gi)) result[name] = parseColor(color);
  }
  return result;
}
for (const theme of ['light', 'dark']) {
  test(theme + ': semantic text pairs remain readable on every workbench surface', () => {
    const p = palette(theme);
    for (const text of ['ink', 'mut', 'blue-text', 'warning-text', 'success-text', 'danger-text']) {
      for (const surface of ['desk', 'surface', 'surface-raised', 'surface-soft', 'surface-hover', 'blue-soft', 'warning-soft', 'success-soft', 'danger-soft']) {
        assert.ok(p[text] && p[surface], 'Missing token: ' + text + '/' + surface);
        const ratio = contrastRatio(p[text], p[surface]);
        assert.ok(ratio >= 4.5, `${theme} ${text}/${surface}: ${ratio.toFixed(2)} < 4.5`);
      }
    }
    for (const state of ['blue', 'warning', 'success', 'danger']) {
      const ratio = contrastRatio(p[state + '-text'], p[state + '-soft']);
      assert.ok(ratio >= 4.5, `${theme} ${state}: ${ratio.toFixed(2)} < 4.5`);
    }
  });
  test(theme + ': text keeps its contrast under the maximum watermark opacity', () => {
    const p = palette(theme);
    // Conservative bound: the whole watermark pixel is black/white, with no
    // attenuation from the glass surface above it (82% / 88% opaque in the UI).
    const watermark = theme === 'dark' ? [255, 255, 255, .05] : [0, 0, 0, .06];
    for (const text of ['ink', 'mut', 'blue-text', 'warning-text', 'success-text', 'danger-text']) {
      for (const surface of ['desk', 'surface', 'surface-raised', 'surface-soft', 'surface-hover']) {
        const ratio = contrastRatio(p[text], composite(watermark, p[surface]));
        assert.ok(ratio >= 4.5, `${theme} watermark ${text}/${surface}: ${ratio.toFixed(2)} < 4.5`);
      }
    }
  });
}
