const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const root = path.resolve(__dirname, '..');
const directory = path.join(root, 'assets/icons');
fs.mkdirSync(directory, { recursive: true });
const emblem = fs.readFileSync(path.join(root,'assets/emblem-rdc.jpg')).toString('base64');
// Canonical vector source; original RDC emblem is embedded unchanged as a medallion.
const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" role="img" aria-label="Palatin et emblème de la RDC"><title>Palatin · RDC</title><defs><clipPath id="rdc-medallion"><circle cx="352" cy="334" r="48"/></clipPath></defs><rect width="512" height="512" rx="110" fill="#0b0f14"/><rect x="40" y="40" width="432" height="432" rx="102" fill="#1a222d"/><rect x="61" y="61" width="390" height="390" rx="83" fill="none" stroke="#caa45e" stroke-width="2" opacity=".65"/><rect x="120" y="180" width="272" height="178" rx="22" fill="#fff8ec"/><path d="M124 191L256 286L388 191" fill="none" stroke="#1a222d" stroke-width="14" stroke-linecap="round" stroke-linejoin="round"/><path d="M131 345L211 270M381 345L301 270" fill="none" stroke="#caa45e" stroke-width="7" stroke-linecap="round"/><circle cx="256" cy="164" r="52" fill="#0b0f14" stroke="#dfc084" stroke-width="6"/><path d="M243 185V143H258C280 143 280 171 258 171H243" fill="none" stroke="#dfc084" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"/><circle cx="352" cy="334" r="52" fill="#fff8ec" stroke="#caa45e" stroke-width="5"/><image x="302" y="284" width="100" height="100" href="data:image/jpeg;base64,${emblem}" clip-path="url(#rdc-medallion)"/><rect x="216" y="404" width="80" height="6" rx="3" fill="#dfc084"/></svg>`;
fs.writeFileSync(path.join(directory, 'palatin-rdc.svg'), svg+'\n');
if (!process.argv.includes('--svg-only')) {
  const result = spawnSync(process.execPath,[path.join(root,'scripts/render-icons.cjs'),...process.argv.slice(2)],{cwd:root,stdio:'inherit',windowsHide:true});
  if(result.error)throw result.error;
  if(result.status!==0)process.exit(result.status||1);
}
console.log('Source SVG Palatin avec emblème RDC générée.');
