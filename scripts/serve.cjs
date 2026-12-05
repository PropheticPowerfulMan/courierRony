const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const port = Number(process.argv[2] || 4174);
const prefix = '/courierRony';
const mime = { '.html':'text/html; charset=utf-8', '.css':'text/css; charset=utf-8', '.js':'text/javascript; charset=utf-8', '.mjs':'text/javascript; charset=utf-8', '.jpg':'image/jpeg', '.png':'image/png', '.webp':'image/webp', '.svg':'image/svg+xml', '.json':'application/json', '.webmanifest':'application/manifest+json', '.ttf':'font/ttf', '.woff2':'font/woff2', '.pdf':'application/pdf' };
http.createServer((req, res) => {
  let url;
  try { url = decodeURIComponent(new URL(req.url, 'http://localhost').pathname); }
  catch { res.writeHead(400).end(); return; }
  if (url === prefix) { res.writeHead(302, {Location:prefix+'/'}).end(); return; }
  if (url.startsWith(prefix+'/')) url = url.slice(prefix.length);
  const file = path.resolve(root, '.' + (url.endsWith('/') ? url+'index.html' : url));
  if (!file.startsWith(root+path.sep) || file.includes(path.sep+'.') || file.includes(path.sep+'node_modules'+path.sep)) { res.writeHead(403).end(); return; }
  if (!['GET','HEAD'].includes(req.method)) { res.writeHead(405, {Allow:'GET, HEAD'}).end(); return; }
  fs.stat(file, (error, stat) => {
    if (error || !stat.isFile()) { res.writeHead(404).end('Introuvable'); return; }
    const headers = {'Content-Type':mime[path.extname(file)] || 'application/octet-stream', 'Cache-Control':'no-store', 'Accept-Ranges':'bytes'};
    let start=0,end=stat.size-1,status=200;
    if (req.headers.range) {
      const range=/^bytes=(\d*)-(\d*)$/.exec(req.headers.range);
      if (!range || !range[1]&&!range[2]) { res.writeHead(416, {'Content-Range':'bytes */'+stat.size}).end(); return; }
      if (!range[1]) start=Math.max(0,stat.size-Number(range[2]));
      else { start=Number(range[1]); if(range[2])end=Math.min(end,Number(range[2])); }
      if (!Number.isSafeInteger(start)||!Number.isSafeInteger(end)||start>end||start>=stat.size) { res.writeHead(416, {'Content-Range':'bytes */'+stat.size}).end(); return; }
      status=206; headers['Content-Range']=`bytes ${start}-${end}/${stat.size}`;
    }
    headers['Content-Length']=Math.max(0,end-start+1);
    res.writeHead(status,headers);
    if(req.method==='HEAD'||stat.size===0){res.end();return;}
    const stream=fs.createReadStream(file,{start,end});
    stream.on('error',()=>res.destroy());
    res.on('close',()=>stream.destroy());
    stream.pipe(res);
  });
}).listen(port, '127.0.0.1', () => console.log(`SIGA : http://127.0.0.1:${port}/courierRony/`));
