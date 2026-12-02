/* Browser-side, read-only audit. Keep this function self-contained: the runner
   sends auditContrast.toString() to Chromium without bundling dependencies. */
function auditContrast(options = {}) {
  function clamp(value, max = 1) { return Math.max(0, Math.min(max, value)); }
  function parseColor(input) {
    const value = String(input || '').trim().toLowerCase();
    if (value === 'transparent') return [0, 0, 0, 0];
    if (value === 'white') return [255, 255, 255, 1];
    if (value === 'black') return [0, 0, 0, 1];
    const hex = value.match(/^#([\da-f]{3,4}|[\da-f]{6}|[\da-f]{8})$/i);
    if (hex) {
      const s = hex[1].length < 5 ? [...hex[1]].map(x => x + x).join('') : hex[1];
      return [parseInt(s.slice(0, 2), 16), parseInt(s.slice(2, 4), 16), parseInt(s.slice(4, 6), 16), s.length === 8 ? parseInt(s.slice(6), 16) / 255 : 1];
    }
    const rgb = value.match(/^rgba?\((.*)\)$/);
    const srgb = value.match(/^color\(srgb\s+(.*)\)$/);
    if (!rgb && !srgb) return null;
    const parts = (rgb || srgb)[1].replace(/[,/]/g, ' ').trim().split(/\s+/);
    if (parts.length < 3 || parts.length > 4 || parts.some(x => !/^[+-]?(?:\d*\.)?\d+(?:e[+-]?\d+)?%?$/.test(x))) return null;
    const channel = x => clamp(parseFloat(x) * (x.endsWith('%') ? 2.55 : srgb ? 255 : 1), 255);
    const alpha = parts[3] === undefined ? 1 : clamp(parseFloat(parts[3]) / (parts[3].endsWith('%') ? 100 : 1));
    return [...parts.slice(0, 3).map(channel), alpha];
  }
  function composite(foreground, background) {
    const alpha = foreground[3] + background[3] * (1 - foreground[3]);
    if (!alpha) return [0, 0, 0, 0];
    return [0, 1, 2].map(i => (foreground[i] * foreground[3] + background[i] * background[3] * (1 - foreground[3])) / alpha).concat(alpha);
  }
  function luminance(color) {
    const linear = color.slice(0, 3).map(value => {
      const n = value / 255;
      return n <= .04045 ? n / 12.92 : ((n + .055) / 1.055) ** 2.4;
    });
    return linear[0] * .2126 + linear[1] * .7152 + linear[2] * .0722;
  }
  function contrastRatio(first, second) {
    const a = luminance(first), b = luminance(second);
    return (Math.max(a, b) + .05) / (Math.min(a, b) + .05);
  }
  if (options.helpersOnly) return { parseColor, composite, luminance, contrastRatio };
  const doc = options.document || document;
  const view = doc.defaultView;
  const root = options.root || doc.body;
  const report = { checked: 0, failures: [], unresolved: [] };
  const seen = new Set();
  const styles = new Map();
  const getStyle = element => {
    if (!styles.has(element)) styles.set(element, view.getComputedStyle(element));
    return styles.get(element);
  };
  const rects = element => Array.from(element.getClientRects());
  const hasArea = rect => rect.width > 0 && rect.height > 0;
  const escaped = text => view.CSS?.escape ? view.CSS.escape(text) : String(text).replace(/[^a-zA-Z0-9_-]/g, x => '\\' + x);
  function selector(element) {
    const parts = [];
    for (let node = element; node && node.nodeType === 1 && parts.length < 8; node = node.parentElement) {
      if (node.id) { parts.unshift('#' + escaped(node.id)); break; }
      let part = node.localName;
      const siblings = node.parentElement ? Array.from(node.parentElement.children).filter(x => x.localName === node.localName) : [];
      if (siblings.length > 1) part += ':nth-of-type(' + (siblings.indexOf(node) + 1) + ')';
      parts.unshift(part);
    }
    return parts.join(' > ');
  }
  function visible(element, textRects) {
    if (!element || element.closest('script,style,noscript,template,head,option,optgroup,[hidden],[aria-hidden="true"],[inert]')) return false;
    if (element.matches(':disabled') || element.closest('[aria-disabled="true"]')) return false;
    for (let node = element; node; node = node.parentElement) {
      const style = getStyle(node);
      if (style.display === 'none' || style.visibility === 'hidden' || style.visibility === 'collapse' || Number(style.opacity) === 0 || style.contentVisibility === 'hidden') return false;
      if (node.localName === 'dialog' && !node.open) return false;
      if (node.localName === 'details' && !node.open) {
        const summary = Array.from(node.children).find(x => x.localName === 'summary');
        if (!summary || !summary.contains(element)) return false;
      }
      // Screen-reader-only labels are deliberately clipped, not low-contrast UI.
      if (style.clipPath === 'inset(50%)' || /rect\(0(?:px)?[,\s]+0(?:px)?[,\s]+0(?:px)?[,\s]+0(?:px)?\)/.test(style.clip || '')) return false;
      const bounds = node.getBoundingClientRect();
      if ((style.overflow === 'hidden' || style.overflow === 'clip') && bounds.width <= 1 && bounds.height <= 1) return false;
      // A closed mobile drawer is fixed and translated beyond the viewport.
      // Ordinary scroll containers and below-the-fold content remain audited.
      if (style.position === 'fixed' && (bounds.right <= 0 || bounds.left >= view.innerWidth || bounds.bottom <= 0 || bounds.top >= view.innerHeight)) return false;
    }
    return (textRects || rects(element)).some(hasArea);
  }
  function format(color) { return 'rgb(' + color.slice(0, 3).map(x => Math.round(x)).join(', ') + ')'; }
  function inspect(element, text, kind, pseudoStyle) {
    text = String(text || '').replace(/\s+/g, ' ').trim();
    if (!text) return;
    const style = pseudoStyle || getStyle(element);
    const location = selector(element) + (kind.startsWith('::') ? kind : '');
    const key = [location, kind, text, style.color].join('|');
    if (seen.has(key)) return;
    seen.add(key);
    const detail = { selector: location, text: text.slice(0, 180), kind, sourceColor: style.color };
    let foreground = parseColor(style.color), background = [0, 0, 0, 0];
    if (!foreground) { report.unresolved.push({ ...detail, reason: 'unsupported-foreground-color' }); return; }
    const layers = [];
    if (pseudoStyle) layers.push({ element, style: pseudoStyle });
    for (let node = element; node; node = node.parentElement) layers.push({ element: node, style: getStyle(node) });
    let reason = null;
    for (const layer of layers) {
      const current = layer.style;
      // An opaque nearer surface hides the image on a more distant ancestor.
      if (background[3] < .999999 && current.backgroundImage && current.backgroundImage !== 'none') reason ||= 'background-image-or-gradient';
      if ((current.mixBlendMode && current.mixBlendMode !== 'normal') || (current.filter && current.filter !== 'none')) reason ||= 'blend-or-filter';
      const solid = parseColor(current.backgroundColor);
      if (!solid) { reason ||= 'unsupported-background-color'; continue; }
      foreground = composite(foreground, solid);
      background = composite(background, solid);
      const opacity = current.opacity === '' || current.opacity === undefined ? 1 : Number(current.opacity);
      foreground[3] *= opacity;
      background[3] *= opacity;
    }
    // The root normally provides an opaque app surface. If it does not, Canvas
    // depends on browser/OS color-scheme and is intentionally not guessed.
    if (background[3] < .999999) reason ||= 'transparent-browser-canvas';
    if (reason) { report.unresolved.push({ ...detail, reason }); return; }
    const size = parseFloat(style.fontSize);
    const weight = style.fontWeight === 'bold' ? 700 : Number(style.fontWeight) || 400;
    const required = size >= 24 || (size >= 18.666666 && weight >= 700) ? 3 : 4.5;
    const ratio = contrastRatio(foreground, background);
    report.checked++;
    if (ratio + 1e-7 < required) report.failures.push({ ...detail, ratio: Math.round(ratio * 1000) / 1000, required, color: format(foreground), background: format(background), fontSize: size, fontWeight: weight });
  }
  const walker = doc.createTreeWalker(root, 4);
  for (let text = walker.nextNode(); text; text = walker.nextNode()) {
    if (!text.nodeValue.trim()) continue;
    const parent = text.parentElement;
    if (!parent || parent.closest('textarea,select')) continue;
    const range = doc.createRange();
    range.selectNodeContents(text);
    if (visible(parent, Array.from(range.getClientRects()))) inspect(parent, text.nodeValue, 'text');
  }
  for (const element of [root, ...root.querySelectorAll('*')]) {
    if (!visible(element)) continue;
    if (element.matches('input,textarea,select')) {
      const type = (element.type || '').toLowerCase();
      if (!['hidden', 'checkbox', 'radio', 'range', 'color', 'file', 'submit', 'reset', 'button', 'image'].includes(type)) {
        const value = element.localName === 'select' ? Array.from(element.selectedOptions).map(x => x.textContent).join(' ') : type === 'password' && element.value ? '[mot de passe]' : element.value;
        if (value) inspect(element, value, 'value');
        else if (element.placeholder) inspect(element, element.placeholder, 'placeholder', view.getComputedStyle(element, '::placeholder'));
      } else if (['submit', 'reset', 'button'].includes(type)) inspect(element, element.value, 'value');
    }
    for (const pseudo of ['::before', '::after']) {
      const style = view.getComputedStyle(element, pseudo);
      const content = style.content;
      if (!content || content === 'none' || content === 'normal' || style.display === 'none' || style.visibility === 'hidden' || Number(style.opacity) === 0) continue;
      const strings = [...content.matchAll(/"((?:\\.|[^"\\])*)"|'((?:\\.|[^'\\])*)'/g)];
      if (strings.length) {
        const text = strings.map(x => x[1] ?? x[2]).join('').replace(/\\([\da-f]{1,6})(?:\s)?|\\(.)/gi, (_, hex, char) => hex ? String.fromCodePoint(Math.min(parseInt(hex, 16), 0x10ffff)) : char);
        if (text.trim()) inspect(element, text, pseudo, style);
      } else if (!/^url\(/.test(content)) report.unresolved.push({ selector: selector(element) + pseudo, text: content, kind: pseudo, reason: 'generated-content-not-resolved' });
    }
  }
  return report;
}

const { parseColor, composite, luminance, contrastRatio } = auditContrast({ helpersOnly: true });
module.exports = { auditContrast, parseColor, composite, luminance, contrastRatio };
