const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.resolve(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
function requireAsset(asset) {
  const file = path.resolve(root, asset);
  if (!file.startsWith(root+path.sep) || !fs.existsSync(file)) throw new Error('Ressource manquante : '+asset);
}
for (const page of [html, fs.readFileSync(path.join(root,'verify.html'),'utf8')]) {
  for (const [,asset] of page.matchAll(/(?:src|href)="\.\/([^"#]+)"/g)) requireAsset(asset);
  const linkedScripts=[...page.matchAll(/<script[^>]+src="\.\/([^"]+)"/g)].map(match=>fs.readFileSync(path.join(root,match[1]),'utf8'));
  new vm.Script(linkedScripts.join('\n'),{filename:'page-scripts'});
}
for (const file of fs.readdirSync(path.join(root,'assets')).filter(file => file.endsWith('.js'))) new vm.Script(fs.readFileSync(path.join(root,'assets',file),'utf8'), {filename:file});
for (const file of fs.readdirSync(path.join(root,'assets')).filter(file => file.endsWith('.css'))) {
  const css = fs.readFileSync(path.join(root,'assets',file),'utf8');
  for (const [,asset] of css.matchAll(/url\(['"]?(\.\/[^'"\)]+)['"]?\)/g)) requireAsset(path.posix.join('assets',asset));
}
const scripts = [...html.matchAll(/<script[^>]+src="\.\/([^"]+)"/g)].map(match => fs.readFileSync(path.join(root,match[1]),'utf8'));
new vm.Script(scripts.join('\n'), {filename:'application'});
new vm.Script(fs.readFileSync(path.join(root,'sw.js'),'utf8'), {filename:'sw.js'});
const manifest = JSON.parse(fs.readFileSync(path.join(root,'manifest.webmanifest'),'utf8'));
if (manifest.id !== '/courierRony/' || manifest.scope !== './' || manifest.display !== 'standalone') throw new Error('Identité PWA SIGA incohérente.');
for (const icon of manifest.icons) requireAsset(icon.src);
requireAsset('offline.html');
console.log('JavaScript, polices, ressources et identité PWA vérifiés.');
