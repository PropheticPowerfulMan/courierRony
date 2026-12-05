const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { createHash } = require('node:crypto');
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
requireAsset('assets/docs/SIGA-guide-autonomie.pdf');
requireAsset('docs/guide-SIGA-autonomie.md');
requireAsset('docs/guide-SIGA-edition.json');
if (fs.readFileSync(path.join(root,'assets/docs/SIGA-guide-autonomie.pdf')).subarray(0,5).toString('ascii') !== '%PDF-') throw new Error('Le manuel de formation doit être un véritable PDF.');
const guideEdition = JSON.parse(fs.readFileSync(path.join(root,'docs/guide-SIGA-edition.json'),'utf8'));
for (const [field,file] of [['sourceSha256','docs/guide-SIGA-autonomie.md'],['pdfSha256','assets/docs/SIGA-guide-autonomie.pdf']]) {
  const digest = createHash('sha256').update(fs.readFileSync(path.join(root,file))).digest('hex');
  if (guideEdition[field] !== digest) throw new Error('Le manuel et ses sources ont changé : régénérez et vérifiez le PDF avant publication.');
}
require('./training-check.cjs').verifyTraining({root}).then(result => {
  console.log('JavaScript, polices, ressources et identité PWA vérifiés ; '+result.documents+' manuels contrôlés en flux, sans précache PDF.');
}).catch(error => { console.error(error.message); process.exitCode = 1; });
