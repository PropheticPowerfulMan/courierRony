const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const port = Number(process.argv[2] || 4174);
const prefix = '/courierRony';
const mime = { '.html':'text/html; charset=utf-8', '.css':'text/css; charset=utf-8', '.js':'text/javascript; charset=utf-8', '.jpg':'image/jpeg', '.png':'image/png', '.svg':'image/svg+xml', '.json':'application/json', '.webmanifest':'application/manifest+json', '.ttf':'font/ttf', '.woff2':'font/woff2', '.pdf':'application/pdf' };
http.createServer((req, res) => {
  let url;
  try { url = decodeURIComponent(new URL(req.url, 'http://localhost').pathname); }
  catch { res.writeHead(400).end(); return; }
  if (url === prefix) { res.writeHead(302, {Location:prefix+'/'}).end(); return; }
  if (url.startsWith(prefix+'/')) url = url.slice(prefix.length);
  const file = path.resolve(root, '.' + (url.endsWith('/') ? url+'index.html' : url));
  if (!file.startsWith(root+path.sep) || file.includes(path.sep+'.') || file.includes(path.sep+'node_modules'+path.sep)) { res.writeHead(403).end(); return; }
  fs.readFile(file, (error, data) => {
    if (error) { res.writeHead(404).end('Introuvable'); return; }
    res.writeHead(200, {'Content-Type':mime[path.extname(file)] || 'application/octet-stream', 'Cache-Control':'no-store'}).end(data);
  });
}).listen(port, '127.0.0.1', () => console.log(`SIGA : http://127.0.0.1:${port}/courierRony/`));
