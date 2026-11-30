const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const root=path.resolve(__dirname,'..'),html=fs.readFileSync(path.join(root,'index.html'),'utf8');
for(const [,asset]of html.matchAll(/(?:src|href)="\.\/([^"#]+)"/g))if(!fs.existsSync(path.join(root,asset)))throw new Error('Asset manquant : '+asset);
for(const f of fs.readdirSync(path.join(root,'assets')).filter(f=>f.endsWith('.js')))new vm.Script(fs.readFileSync(path.join(root,'assets',f),'utf8'),{filename:f});
const scripts=[...html.matchAll(/<script[^>]+src="\.\/([^"]+)"/g)].map(m=>fs.readFileSync(path.join(root,m[1]),'utf8'));
new vm.Script(scripts.join('\n'),{filename:'application'});
console.log('Syntaxe JavaScript, ordre des scripts et ressources vérifiés.');
