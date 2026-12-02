const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const root = path.resolve(__dirname, '..');
const directory = path.join(root, 'assets/icons');
fs.mkdirSync(directory, { recursive: true });
const emblem = fs.readFileSync(path.join(root,'assets/emblem-rdc.jpg')).toString('base64');
// The S and architectural frame are vector paths. The original RDC seal is
// embedded without retouching; all essential artwork fits the maskable safe zone.
const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" role="img" aria-label="SIGA, gestion administrative, et emblème de la RDC">
  <title>SIGA · RDC</title>
  <defs><clipPath id="rdc-seal"><circle cx="347" cy="347" r="62"/></clipPath></defs>
  <rect width="512" height="512" rx="110" fill="#15171b"/>
  <rect x="28" y="28" width="456" height="456" rx="88" fill="none" stroke="#34373d" stroke-width="2"/>
  <path d="M125 157L256 106L387 157M125 179V354M387 179V273M125 377H266" fill="none" stroke="#56565c" stroke-width="7" stroke-linecap="square" stroke-linejoin="miter"/>
  <path d="M326 180H218C190 180 173 196 173 220S190 258 218 258H264C292 258 309 275 309 298S292 336 264 336H164" fill="none" stroke="#f3f0e8" stroke-width="37" stroke-linecap="square"/>
  <path d="M173 409H258" stroke="#a9434b" stroke-width="9"/>
  <circle cx="347" cy="347" r="70" fill="#15171b"/>
  <circle cx="347" cy="347" r="65" fill="#f7f7f7" stroke="#79746c" stroke-width="3"/>
  <image x="285" y="285" width="124" height="124" href="data:image/jpeg;base64,${emblem}" clip-path="url(#rdc-seal)"/>
</svg>`;
fs.writeFileSync(path.join(directory, 'siga-rdc.svg'), svg+'\n');
if (!process.argv.includes('--svg-only')) {
  const result = spawnSync(process.execPath,[path.join(root,'scripts/render-icons.cjs'),...process.argv.slice(2)],{cwd:root,stdio:'inherit',windowsHide:true});
  if(result.error)throw result.error;
  if(result.status!==0)process.exit(result.status||1);
}
console.log('Source SVG SIGA avec emblème RDC générée.');
