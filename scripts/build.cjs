const fs=require('node:fs'),path=require('node:path');
const root=path.resolve(__dirname,'..'),out=path.join(root,'dist');
if(path.dirname(out)!==root || path.basename(out)!=='dist')throw Error('Dossier de build invalide.');
fs.rmSync(out,{recursive:true,force:true});
fs.mkdirSync(out,{recursive:true});
for(const f of ['index.html','.nojekyll','manifest.webmanifest','sw.js','offline.html','verify.html'])fs.copyFileSync(path.join(root,f),path.join(out,f));
fs.cpSync(path.join(root,'assets'),path.join(out,'assets'),{recursive:true});
console.log('Site statique prêt dans dist/.');
