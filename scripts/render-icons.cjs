/* Optional authoring tool: render the canonical vector icon using installed Chromium. */
const fs=require('node:fs'),path=require('node:path'),{spawn}=require('node:child_process');
const root=path.resolve(__dirname,'..'),out=path.join(root,'assets/icons');
const candidates=[process.argv[2],process.env.SIGA_BROWSER,process.env.PALATIN_BROWSER,'C:/Program Files/Google/Chrome/Application/chrome.exe','C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe','/usr/bin/google-chrome','/usr/bin/chromium','/usr/bin/chromium-browser'].filter(Boolean);
const executable=candidates.find(file=>fs.existsSync(file));
if(!executable)throw Error('Indiquez le chemin de Chromium avec SIGA_BROWSER ou en argument.');
const profile=path.join(root,'.preview','icon-render-'+process.pid+'-'+Date.now());
fs.mkdirSync(profile,{recursive:true});
const child=spawn(executable,['--headless=new','--disable-gpu','--no-sandbox','--disable-dev-shm-usage','--no-first-run','--no-default-browser-check','--remote-debugging-port=0','--user-data-dir='+profile,'about:blank'],{windowsHide:true,stdio:['ignore','ignore','pipe']});
let ws,seq=0,session,closing=false;const pending=new Map();
function call(method,params={},sid=session){return new Promise((resolve,reject)=>{if(ws.readyState!==WebSocket.OPEN){reject(Error('Connexion Chromium fermée : '+method));return}const id=++seq;pending.set(id,{resolve,reject,method});ws.send(JSON.stringify({id,method,params,...sid?{sessionId:sid}:{}}))})}
async function main(){
 const endpoint=await new Promise((resolve,reject)=>{let log='',done=false;const finish=url=>{if(done)return;done=true;clearTimeout(timer);clearInterval(poll);resolve(url)};const timer=setTimeout(()=>{if(!done){done=true;clearInterval(poll);reject(Error('Chromium ne démarre pas : '+log.slice(-300)))}},30000);const poll=setInterval(()=>{try{const lines=fs.readFileSync(path.join(profile,'DevToolsActivePort'),'utf8').trim().split(/\r?\n/);if(lines[1])finish('ws://127.0.0.1:'+lines[0]+lines[1])}catch{}},250);child.stderr.on('data',chunk=>{log+=chunk;const match=log.match(/DevTools listening on (ws:\/\/[^\s]+)/);if(match)finish(match[1])});child.once('error',reject)});
 ws=new WebSocket(endpoint);await new Promise((r,j)=>{ws.onopen=r;ws.onerror=j});ws.onclose=()=>{if(closing)return;for(const entry of pending.values())entry.reject(Error('Chromium a fermé la connexion : '+entry.method));pending.clear()};ws.onmessage=event=>{const result=JSON.parse(event.data);if(!result.id)return;const entry=pending.get(result.id);if(!entry)return;pending.delete(result.id);result.error?entry.reject(Error(JSON.stringify(result.error))):entry.resolve(result.result)};
 const {targetId}=await call('Target.createTarget',{url:'about:blank'},null);session=(await call('Target.attachToTarget',{targetId,flatten:true},null)).sessionId;await call('Runtime.enable');
 const source=fs.readFileSync(path.join(out,'siga-rdc.svg'),'utf8');
 for(const [name,size,opaque]of [['siga-rdc-192.png',192,false],['siga-rdc-512.png',512,false],['siga-rdc-maskable.png',512,true],['siga-rdc-apple.png',180,true]]){
  const svg=opaque?source.replace('width="512" height="512" rx="110"','width="512" height="512" rx="0"'):source;
  const dataURL='data:image/svg+xml;base64,'+Buffer.from(svg).toString('base64');
  const expression=`(async()=>{const image=new Image();image.src=${JSON.stringify(dataURL)};await image.decode();const canvas=document.createElement('canvas');canvas.width=${size};canvas.height=${size};const context=canvas.getContext('2d');context.drawImage(image,0,0,${size},${size});return canvas.toDataURL('image/png')})()`;
  const result=await call('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true});if(result.exceptionDetails)throw Error(result.exceptionDetails.exception?.description||result.exceptionDetails.text);
  const bytes=Buffer.from(result.result.value.split(',')[1],'base64');fs.writeFileSync(path.join(out,name),bytes);console.log(name+': '+size+' × '+size+' px');
 }
 closing=true;await call('Browser.close',{},null);
}
main().then(()=>process.exit(0)).catch(async error=>{console.error(error);try{await call('Browser.close',{},null)}catch{}child.kill();process.exit(1)});
