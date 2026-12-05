'use strict';
/* Real training/PDF.js regression tour. All browser storage is disposable.
 * Run --plan to inspect coverage without starting a browser or server.
 * SIGA_CDP_ENDPOINT / SIGA_QA_URL may reuse explicitly coordinated helpers.
 */
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const { createHash } = require('node:crypto');
const { auditContrast } = require('./lib/contrast-audit.cjs');
const root = path.resolve(__dirname, '..');
const out = path.join(root, '.preview', 'training-qa');
const catalog = JSON.parse(fs.readFileSync(path.join(root, 'assets/docs/training/catalog.json'), 'utf8'));
const roles = ['agent1', 'sec1', 'cb1', 'cd', 'dir'];
const devices = [{ name:'desktop', width:1440, height:900 }, { name:'tablet', width:960, height:720 }, { name:'mobile', width:390, height:844 }];
const plan = ['HTTP HEAD: local modules JavaScript MIME and six PDF lengths', 'HTTP Range: 206, Content-Range and exact %PDF- bytes', 'Five profiles; six complete/volume cards; zero PDF requests before Read', 'Guide, account-help, keyboard-help and dashboard navigation', 'Desktop/tablet/mobile light/dark: library and real PDF canvas, no page overflow', 'Real 220-page manual and volume; next/page form/outline/internal links/zoom', 'Original download URL, denied download to avoid writing a second PDF', 'Back/menu/logout destroy canvas and PDF workers; cancellation during loading', 'Network failure/retry; service-worker offline library without cached PDF bytes'];
const readerOnly = process.argv.includes('--reader-only');
let socket, session, context, browser, server, profile, sequence = 0, url;
let blockPDF = false, holdPDF = false, screenshotCount = 0, currentPhase = '';
const pending = new Map(), held = new Set(), requests = [], responses = [], exceptions = [], downloads = [], states = [];
const screenshotFiles = [];
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const digest = file => createHash('sha256').update(fs.readFileSync(path.join(root, file))).digest('hex');
const isPDF = value => /\/assets\/docs\/training\/[^/?]+\.pdf(?:$|[?#])/.test(value);
function report(error) {
  fs.mkdirSync(out, { recursive:true });
  const result = { ok:!error, coverage:readerOnly?'reader-only':'all', phase:currentPhase, error:error ? String(error.stack || error) : null, states, runtimeExceptions:exceptions,
    pdfRequests:requests.filter(item => isPDF(item.url)), pdfResponses:responses.filter(item => isPDF(item.url)), downloads,
    screenshots:screenshotCount, screenshotFiles, isolatedBrowserContext:true, ownership:{ browser:!!browser, server:!!server, browserPID:browser?.pid, serverPID:server?.pid, profile } };
  fs.writeFileSync(path.join(out, 'report.json'), JSON.stringify(result, null, 2) + '\n');
  return result;
}
async function phase(name, run) {
  const start = Date.now(); currentPhase=name; console.log(JSON.stringify({ phase:name, status:'running' }));
  const value = await run(); states.push({ name, milliseconds:Date.now()-start, ...(value || {}) });
  report(); console.log(JSON.stringify({ phase:name, status:'passed', milliseconds:Date.now()-start }));
}
function call(method, params = {}, sid = session, timeout = 25000) {
  return new Promise((resolve, reject) => {
    const id = ++sequence, timer = setTimeout(() => { pending.delete(id); reject(Error('CDP timeout: ' + method)); }, timeout);
    pending.set(id, { resolve:value => { clearTimeout(timer); resolve(value); }, reject:error => { clearTimeout(timer); reject(error); } });
    socket.send(JSON.stringify({ id, method, params, ...(sid ? { sessionId:sid } : {}) }));
  });
}
async function evaluate(value) {
  const result = await call('Runtime.evaluate', { expression:typeof value === 'function' ? '(' + value.toString() + ')()' : value, returnByValue:true, awaitPromise:true, userGesture:true });
  if (result.exceptionDetails) throw Error(result.exceptionDetails.exception?.description || result.exceptionDetails.text);
  return result.result.value;
}
async function waitFor(test, label, timeout = 45000) {
  const end = Date.now() + timeout;
  while (Date.now() < end) { if (await evaluate(test)) return; await sleep(120); }
  const state = await evaluate(() => ({ title:document.title, text:document.body?.innerText.slice(0,700), training:window.SigaTraining?.getState?.() })).catch(() => null);
  throw Error('Timeout: ' + label + ' ' + JSON.stringify(state));
}
async function click(selector) {
  await evaluate(`(() => {const node=document.querySelector(${JSON.stringify(selector)});if(!node)throw Error('Missing control '+${JSON.stringify(selector)});if(node.disabled)throw Error('Disabled control '+${JSON.stringify(selector)});node.click();})()`);
}
async function ready() { await waitFor(() => !window.__trainingQaOldDocument && (!!document.querySelector('#lf') || document.body?.classList.contains('authenticated')) && !!window.SigaTraining && !!window.CourierExperience && typeof USERS !== 'undefined', 'application APIs'); }
async function dismiss() { await evaluate(() => { if (window.SigaFeedback?.getState?.().open || window.SigaFeedback?.getState?.().kind) window.SigaFeedback.dismiss(); }); }
async function signIn(id) {
  if (await evaluate(() => typeof U !== 'undefined' && !!U)) await click('[data-act="logout"]');
  await waitFor(() => !!document.querySelector('#lf'), 'login form');
  await evaluate(`(() => {const user=USERS.find(row=>row.id===${JSON.stringify(id)});if(!user)throw Error('Unknown test profile');document.querySelector('#lu').value=user.u;document.querySelector('#lp').value=user.p;document.querySelector('#lf').requestSubmit();})()`);
  await waitFor(`document.body.classList.contains('authenticated') && U?.id === ${JSON.stringify(id)}`, 'login ' + id);
  await dismiss();
}
async function setView(device, theme) {
  await call('Emulation.setDeviceMetricsOverride', { width:device.width, height:device.height, deviceScaleFactor:1, mobile:device.name==='mobile' });
  await evaluate(`(() => {const p=window.SigaAccountAuth?.getPreferences?.();if(p&&window.SigaAccountApplyPreferences)SigaAccountApplyPreferences({...p,theme:${JSON.stringify(theme)}});else CourierAppearance.setTheme(${JSON.stringify(theme)});})()`);
  await sleep(220);
  assert.equal(await evaluate(() => document.documentElement.dataset.theme), theme);
}
async function screenshot(name) {
  if (process.env.SIGA_QA_SCREENSHOTS === '0' || screenshotCount >= 3) return;
  const value = await call('Page.captureScreenshot', { format:'jpeg', quality:82, captureBeyondViewport:false });
  fs.writeFileSync(path.join(out, name + '.jpg'), Buffer.from(value.data, 'base64')); screenshotCount++; screenshotFiles.push(name+'.jpg');
}
async function inspect(name) {
  const railChecks = await evaluate(async () => {
    const rail=document.querySelector('.training-volume-grid');if(!rail)return [];
    const previous=[],windowX=scrollX,windowY=scrollY;
    for(let node=rail;node;node=node.parentElement)previous.push({node,left:node.scrollLeft,top:node.scrollTop});
    const controls=[...rail.querySelectorAll('button,a,input')].filter(node=>node.getClientRects().length&&!node.closest('[hidden]'));
    const results=[];
    for(const node of controls){
      node.scrollIntoView({block:'nearest',inline:'nearest',behavior:'instant'});
      await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
      const r=node.getBoundingClientRect(),box=rail.getBoundingClientRect();
      const bounds={left:Math.max(0,box.left),right:Math.min(innerWidth,box.right),top:Math.max(0,box.top),bottom:Math.min(innerHeight,box.bottom)};
      results.push({text:node.textContent.trim().slice(0,50),left:r.left,right:r.right,top:r.top,bottom:r.bottom,bounds,
        reachable:r.left>=bounds.left-2&&r.right<=bounds.right+2&&r.top>=bounds.top-2&&r.bottom<=bounds.bottom+2});
    }
    for(const item of previous){item.node.scrollLeft=item.left;item.node.scrollTop=item.top;}rail.scrollLeft=0;window.scrollTo(windowX,windowY);
    return results;
  });
  assert.deepEqual(railChecks.filter(item=>!item.reachable),[],name+': every rail command is reachable after native scrolling');
  const geometry = await evaluate(() => {
    const page=document.documentElement, root=document.querySelector('#training-root'), r=root?.getBoundingClientRect();
    const controls=[...document.querySelectorAll('#training-root button,#training-root input,#training-root a')].filter(node=>node.getClientRects().length && !node.closest('[hidden]'));
    return { client:page.clientWidth, scroll:page.scrollWidth, left:r?.left, right:r?.right, rootWidth:r?.width,
      controls:controls.length, outside:controls.filter(node=>{const r=node.getBoundingClientRect();return !node.closest('#training-reader-stage,#training-contents,.training-volume-grid')&&(r.left < -1 || r.right > innerWidth+1);}).map(node=>{const r=node.getBoundingClientRect();return {text:node.textContent.trim().slice(0,60),left:r.left,right:r.right,width:r.width};}) };
  });
  assert.ok(geometry.controls > 0, name + ': visible controls');
  assert.ok(geometry.scroll <= geometry.client + 1, name + ': horizontal page overflow ' + JSON.stringify(geometry));
  assert.deepEqual(geometry.outside, [], name + ': controls exceed viewport');
  const contrast = await evaluate(`(${auditContrast.toString()})({root:document.querySelector('#training-root')})`);
  assert.ok(contrast.checked > 0, name + ': rendered text audited');
  assert.deepEqual(contrast.failures, [], name + ': text contrast');
  assert.deepEqual(contrast.unresolved, [], name + ': unresolved text background');
  return { name, geometry, checkedText:contrast.checked, railCommandsVerified:railChecks.length };
}
async function library() {
  await click('.siga-nav [data-siga="training"]');
  await waitFor(() => SIGA_MOD === 'training' && SigaTraining.getState().catalogCount === 6 && document.querySelectorAll('[data-training-document]').length === 6, 'six-document library');
  const links = await evaluate(() => [...document.querySelectorAll('[data-training-download]')].map(node=>({ id:node.dataset.trainingDownload, href:node.href, download:node.download })));
  assert.equal(links.length, 6);
  for (const item of links) {
    const expected = catalog.documents.find(row => row.id === item.id);
    assert.equal(item.href, new URL(expected.href, url).href); assert.equal(item.download, path.basename(expected.href));
  }
  assert.equal(await evaluate(() => document.querySelector('.training-featured [data-training-open]')?.dataset.trainingOpen), 'manuel-complet');
}
async function painted(page) {
  await waitFor(`SigaTraining.getState().rendered && SigaTraining.getState().page===${page} && document.querySelector('#training-canvas')?.dataset.pdfPage===${JSON.stringify(String(page))}`, 'real canvas page ' + page, 90000);
  const result = await evaluate(() => {
    const canvas=document.querySelector('#training-canvas'), image=canvas.getContext('2d').getImageData(0,0,canvas.width,canvas.height).data;
    let ink=0; for(let i=0;i<image.length;i+=64) if(image[i]<220||image[i+1]<220||image[i+2]<220) ink++;
    return { width:canvas.width,height:canvas.height,ink,iframes:document.querySelectorAll('#training-root iframe').length };
  });
  assert.ok(result.width>100 && result.height>100 && result.ink>20, 'Real PDF content painted, not a blank placeholder');
  assert.equal(result.iframes, 0, 'PDF.js canvas does not depend on the native PDF iframe');
}
async function openPDF(id, pages) {
  await click('[data-training-open="' + id + '"]');
  await painted(1); assert.equal(await evaluate(() => SigaTraining.getState().pages), pages);
  await waitFor(() => document.querySelector('#training-page-text')?.textContent.includes('SIGA'), 'extracted PDF text');
}
async function rememberCanvas() { await evaluate(() => { window.__trainingQa.previousCanvas=document.querySelector('#training-canvas'); }); }
async function destroyed(label) {
  await waitFor(() => !SigaTraining.getState().loaded && !SigaTraining.getState().rendered && window.__trainingQa.activeWorkers === 0, label + ': worker/document destroyed', 15000);
  assert.equal(await evaluate(() => !window.__trainingQa.previousCanvas || window.__trainingQa.previousCanvas.width===0), true, label + ': canvas memory released');
}
async function back() { await rememberCanvas(); await click('[data-training-action="library"]'); await destroyed('back'); }
async function checkHeaders() {
  for (const filename of ['pdf.mjs','pdf.worker.mjs']) {
    const response=await fetch(new URL('assets/vendor/pdfjs-6.5.438/'+filename,url),{method:'HEAD'});
    assert.equal(response.status,200);assert.match(response.headers.get('content-type'),/(?:javascript|ecmascript)/i);
  }
  for (const item of catalog.documents) {
    const response=await fetch(new URL(item.href,url),{method:'HEAD'});
    assert.equal(response.status,200);assert.match(response.headers.get('content-type'),/^application\/pdf/i);
    assert.equal(Number(response.headers.get('content-length')),item.bytes);assert.equal(response.headers.get('accept-ranges'),'bytes');
  }
  const item=catalog.documents[0],response=await fetch(new URL(item.href,url),{headers:{Range:'bytes=0-1023'}});
  assert.equal(response.status,206);assert.equal(response.headers.get('content-range'),'bytes 0-1023/'+item.bytes);
  const bytes=Buffer.from(await response.arrayBuffer());assert.equal(bytes.length,1024);assert.equal(bytes.subarray(0,5).toString('ascii'),'%PDF-');
  return { moduleMIME:true,pdfHEAD:6,rangeBytes:bytes.length,status206:true };
}
async function start() {
  fs.mkdirSync(out,{recursive:true});
  url=process.env.SIGA_QA_URL;
  if (!url) {
    const port=28000+process.pid%10000;
    server=spawn(process.execPath,[path.join(__dirname,'serve.cjs'),String(port)],{cwd:root,stdio:'pipe',windowsHide:true});
    await new Promise((resolve,reject)=>{const timer=setTimeout(()=>reject(Error('Server startup timed out')),15000);server.once('error',reject);server.stdout.once('data',()=>{clearTimeout(timer);resolve();});});
    url=`http://127.0.0.1:${port}/courierRony/`;
  }
  await phase('HTTP MIME and byte ranges',checkHeaders);
  let endpoint=process.env.SIGA_CDP_ENDPOINT;
  if (!endpoint) {
    profile=fs.mkdtempSync(path.join(out,'profile-'));
    const chrome=process.env.CHROME_PATH || (process.platform==='win32'?path.join(process.env.ProgramFiles||'C:/Program Files','Google/Chrome/Application/chrome.exe'):'/usr/bin/google-chrome');
    browser=spawn(chrome,['--headless=new','--disable-gpu','--no-sandbox','--disable-dev-shm-usage','--no-first-run','--disable-component-update','--disable-background-networking','--disable-sync','--disable-default-apps','--disk-cache-size=1048576','--js-flags=--max-old-space-size=192','--disable-features=OptimizationHints,OptimizationGuideOnDeviceModel,OptimizationGuideModelDownloading,MediaRouter','--remote-debugging-port=0','--user-data-dir='+profile,'about:blank'],{stdio:'pipe',windowsHide:true});
    let log='',ended=null;const data=chunk=>{log=(log+chunk).slice(-6000);endpoint ||= log.match(/DevTools listening on (ws:\/\/\S+)/)?.[1];};
    browser.stderr.on('data',data);browser.stdout.on('data',data);browser.once('error',error=>{ended=String(error);});browser.once('exit',code=>{ended=String(code);});
    for(let i=0;i<900&&!endpoint&&ended===null;i++){try{const [port,suffix]=fs.readFileSync(path.join(profile,'DevToolsActivePort'),'utf8').trim().split(/\r?\n/);endpoint='ws://127.0.0.1:'+port+suffix;}catch{}await sleep(100);}
    assert.ok(endpoint,'Chromium startup failed: '+ended+' '+log);
  }
  socket=new WebSocket(endpoint);await new Promise((resolve,reject)=>{socket.onopen=resolve;socket.onerror=reject;});
  socket.onmessage=event=>{
    const message=JSON.parse(event.data);
    if(message.id){const waiter=pending.get(message.id);if(!waiter)return;pending.delete(message.id);message.error?waiter.reject(Error(JSON.stringify(message.error))):waiter.resolve(message.result);return;}
    const p=message.params;
    if(message.method==='Runtime.exceptionThrown')exceptions.push(p.exceptionDetails.exception?.description||p.exceptionDetails.text);
    if(message.method==='Network.requestWillBeSent')requests.push({url:p.request.url,method:p.request.method,range:p.request.headers.Range||p.request.headers.range||null});
    if(message.method==='Network.responseReceived')responses.push({url:p.response.url,status:p.response.status,fromServiceWorker:!!p.response.fromServiceWorker});
    if(message.method==='Browser.downloadWillBegin')downloads.push({url:p.url,filename:p.suggestedFilename});
    if(message.method==='Page.javascriptDialogOpening')call('Page.handleJavaScriptDialog',{accept:true}).catch(()=>{});
    if(message.method==='Fetch.requestPaused'){
      if(holdPDF){held.add(p.requestId);return;}
      call(blockPDF?'Fetch.failRequest':'Fetch.continueRequest',{requestId:p.requestId,...(blockPDF?{errorReason:'InternetDisconnected'}:{})}).catch(()=>{});
    }
  };
  context=(await call('Target.createBrowserContext',{},null)).browserContextId;
  const target=await call('Target.createTarget',{url:'about:blank',browserContextId:context},null);
  session=(await call('Target.attachToTarget',{targetId:target.targetId,flatten:true},null)).sessionId;
  await call('Page.enable');await call('Runtime.enable');await call('Network.enable');
  await call('Network.setCacheDisabled',{cacheDisabled:true});await call('Network.setBypassServiceWorker',{bypass:true});
  await call('Browser.setDownloadBehavior',{behavior:'deny',eventsEnabled:true,browserContextId:context},null);
  await call('Emulation.setTimezoneOverride',{timezoneId:'Africa/Kinshasa'});
  await call('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]});
  await call('Page.addScriptToEvaluateOnNewDocument',{source:`(() => {const Native=window.Worker;window.__trainingQa={activeWorkers:0,createdWorkers:[],previousCanvas:null};window.Worker=class extends Native{constructor(...args){super(...args);window.__trainingQa.activeWorkers++;window.__trainingQa.createdWorkers.push(String(args[0]));let alive=true;const terminate=this.terminate.bind(this);this.terminate=()=>{if(alive){alive=false;window.__trainingQa.activeWorkers--;}return terminate();};}};})()`});
  await call('Page.navigate',{url});await ready();
}
async function tour() {
  const libraryStates=[];
  if(!readerOnly) await phase('Five profiles and library without PDF loading',async()=>{
    for(const id of roles){
      await signIn(id);assert.equal(await evaluate(()=>sigaAvailableModules().includes('training')),true);
      assert.ok(await evaluate(()=>document.querySelectorAll('.siga-overview [data-siga="training"]').length)>0,'Dashboard training shortcut');
      await library();
      for(const device of devices)for(const theme of ['light','dark']){await setView(device,theme);libraryStates.push(await inspect(id+'-'+device.name+'-'+theme+'-library'));if(id==='agent1'&&device.name==='desktop'&&theme==='light')await screenshot('desktop-light-library');}
      await evaluate(()=>{const input=document.querySelector('#training-query');input.value='frais';input.dispatchEvent(new Event('input',{bubbles:true}));});
      assert.equal(await evaluate(()=>document.querySelectorAll('.training-volume').length),1);await click('[data-training-action="clear-query"]');
      await click('.siga-nav [data-siga="guides"]');await waitFor(()=>!!document.querySelector('[data-hub-route="training"]'),'guide training link');await click('[data-hub-route="training"]');
      await click('.workspace-topbar [data-settings-open]');await click('#account-dialog [data-account-tab="help"]');await click('#account-dialog [data-account-action="training"]');
      await waitFor(()=>SIGA_MOD==='training'&&!document.querySelector('#account-dialog')?.open,'settings training link');
      await click('.workspace-topbar [data-keyboard-help]');await click('[data-keyboard-training]');await waitFor(()=>SIGA_MOD==='training'&&!document.querySelector('#keyboard-dialog')?.open,'keyboard training link');
      assert.equal(requests.filter(item=>isPDF(item.url)).length,0,'No PDF requested before explicit Read');
      console.log(JSON.stringify({phase:'library profile',profile:id,responsiveStates:6,pdfRequests:0}));
    }
    return { profiles:roles,responsiveStates:libraryStates };
  });
  await signIn('agent1');await setView(devices[0],'light');await library();
  await phase('Real manual, page links, outline and zoom',async()=>{
    await openPDF('manuel-complet',220);await click('[data-training-action="next"]');await painted(2);
    await waitFor(()=>document.querySelectorAll('[data-training-link]').length>0,'clickable PDF table of contents');await click('[data-training-link]');
    await waitFor(()=>SigaTraining.getState().rendered&&SigaTraining.getState().page!==2,'internal PDF destination');
    await click('[data-training-action="contents"]');await waitFor(()=>document.querySelectorAll('[data-training-destination]').length>0,'PDF outline');
    await evaluate(()=>[...document.querySelectorAll('[data-training-destination]')].at(-1).click());await painted(220);
    await evaluate(()=>{document.querySelector('#training-page-input').value='2';document.querySelector('#training-page-form').requestSubmit();});await painted(2);
    const width=await evaluate(()=>document.querySelector('#training-canvas').width);await click('[data-training-action="zoom-in"]');
    await waitFor(()=>SigaTraining.getState().rendered&&SigaTraining.getState().zoom===1.25,'zoom in');assert.ok(await evaluate(()=>document.querySelector('#training-canvas').width)>width);
    await click('[data-training-action="fit"]');await painted(2);
    assert.ok(requests.some(item=>isPDF(item.url)),'Real PDF bytes requested');assert.ok(await evaluate(()=>window.__trainingQa.createdWorkers.some(value=>value.includes('pdf.worker.mjs'))),'Local real PDF.js worker');
    return { manualPages:220,outline:true,internalLinks:true,zoom:true };
  });
  await phase('Real reader on desktop tablet mobile in both themes',async()=>{
    const results=[];
    for(const device of devices)for(const theme of ['light','dark']){
      await setView(device,theme);await waitFor(()=>{const c=document.querySelector('#training-canvas'),s=document.querySelector('#training-reader-stage');return SigaTraining.getState().rendered&&Math.abs(parseFloat(c.style.width)-Math.max(180,s.clientWidth-32))<3;},'reader fit after resize');
      results.push(await inspect(device.name+'-'+theme+'-reader'));if(device.name==='tablet'&&theme==='light')await screenshot('tablet-light-reader');
    }
    return {responsiveStates:results};
  });
  await phase('Mobile screenshot page at 500 percent with bounded canvas',async()=>{
    await setView(devices[2],'dark');
    await evaluate(()=>{document.querySelector('#training-page-input').value='49';document.querySelector('#training-page-form').requestSubmit();});await painted(49);
    for(let step=0;step<16;step++){await click('[data-training-action="zoom-in"]');await painted(49);}
    assert.equal(await evaluate(()=>SigaTraining.getState().zoom),5,'Zoom reaches 500 percent');
    assert.equal(await evaluate(()=>document.querySelector('[data-training-action="zoom-in"]').disabled),true,'Zoom is capped at 500 percent');
    await evaluate(()=>document.querySelector('[data-training-action="zoom-in"]').click());assert.equal(await evaluate(()=>SigaTraining.getState().zoom),5,'Disabled zoom cannot exceed the bound');
    const dimensions=await evaluate(()=>{const canvas=document.querySelector('#training-canvas'),stage=document.querySelector('#training-reader-stage');stage.scrollLeft=(stage.scrollWidth-stage.clientWidth)*.65;stage.scrollTop=(stage.scrollHeight-stage.clientHeight)*.28;return {canvasPixels:canvas.width*canvas.height,width:canvas.width,height:canvas.height,stageWidth:stage.clientWidth,stageScrollWidth:stage.scrollWidth,stageLeft:stage.scrollLeft,documentWidth:document.documentElement.clientWidth,documentScrollWidth:document.documentElement.scrollWidth};});
    assert.ok(dimensions.canvasPixels<=6e6,'Canvas remains within six million pixels');assert.ok(dimensions.stageScrollWidth>dimensions.stageWidth&&dimensions.stageLeft>0,'Zoom scroll stays inside the document stage');assert.ok(dimensions.documentScrollWidth<=dimensions.documentWidth+1,'No horizontal application overflow at 500 percent');
    await inspect('mobile-dark-reader-500');await screenshot('mobile-dark-reader-500');await click('[data-training-action="fit"]');await painted(49);assert.equal(await evaluate(()=>SigaTraining.getState().zoom),1,'Fit restores 100 percent');
    return dimensions;
  });
  await phase('Volume reading original download and navigation cleanup',async()=>{
    await back();await openPDF('volume-1',62);await click('[data-training-action="next"]');await painted(2);
    const count=downloads.length;await click('[data-training-download="volume-1"]');
    const end=Date.now()+10000;while(downloads.length===count&&Date.now()<end)await sleep(100);
    assert.equal(downloads.at(-1)?.url,new URL(catalog.documents[1].href,url).href,'Download uses the original PDF URL');
    await rememberCanvas();await click('.siga-nav [data-siga="courrier"]');await destroyed('menu navigation');
    assert.equal(await evaluate(()=>SIGA_MOD),'courrier');return {volumePages:62,downloadDeniedWithoutDiskCopy:true};
  });
  await phase('Network failure and real retry',async()=>{
    await library();await call('Fetch.enable',{patterns:[{urlPattern:'*assets/docs/training/*.pdf',requestStage:'Request'}]});blockPDF=true;
    await click('[data-training-open="volume-2"]');await waitFor(()=>SigaTraining.getState().status==='error','PDF network error');await dismiss();
    assert.equal(await evaluate(()=>document.querySelector('#training-reader-error').hidden),false);blockPDF=false;
    await click('[data-training-action="retry"]');await painted(1);assert.equal(await evaluate(()=>SigaTraining.getState().pages),49);await back();
  });
  await phase('Pending-load cancellation and logout destroy tasks',async()=>{
    holdPDF=true;await click('[data-training-open="volume-4"]');const end=Date.now()+20000;while(!held.size&&Date.now()<end)await sleep(100);assert.ok(held.size,'Paused real PDF fetch');
    await rememberCanvas();await click('.siga-nav [data-siga="courrier"]');holdPDF=false;for(const requestId of held){await call('Fetch.continueRequest',{requestId}).catch(()=>{});}held.clear();await destroyed('pending navigation');
    await library();await openPDF('volume-1',62);await rememberCanvas();await click('[data-act="logout"]');await waitFor(()=>!document.body.classList.contains('authenticated'),'logout');await destroyed('logout');
    assert.equal(await evaluate(()=>SigaTraining.getState().authorized),false);await call('Fetch.disable');
  });
  await phase('Offline service-worker library excludes PDF files',async()=>{
    await signIn('agent1');await library();await call('Network.setBypassServiceWorker',{bypass:false});
    await evaluate(()=>navigator.serviceWorker.register(new URL('sw.js',document.baseURI).href).then(()=>true));
    await waitFor(()=>navigator.serviceWorker.getRegistration().then(value=>!!value?.active),'active service worker');
    const cached=await evaluate(async()=>{const names=await caches.keys();const rows=await Promise.all(names.map(async name=>({name,urls:(await(await caches.open(name)).keys()).map(request=>request.url)})));return rows;});
    const urls=cached.flatMap(row=>row.urls);for(const file of ['assets/training.js','assets/training.css','assets/docs/training/catalog.json','assets/docs/training/covers/manuel-complet.webp','assets/vendor/pdfjs-6.5.438/pdf.mjs'])assert.ok(urls.includes(new URL(file,url).href),'Offline shell caches '+file);
    assert.equal(urls.some(value=>/\.pdf(?:$|[?#])/.test(value)),false,'No PDF bytes in service-worker cache');
    await evaluate(()=>{window.__trainingQaOldDocument=true;});
    await call('Network.emulateNetworkConditions',{offline:true,latency:0,downloadThroughput:0,uploadThroughput:0});await call('Page.navigate',{url:new URL('?section=training',url).href});await ready();
    if(!await evaluate(()=>document.body.classList.contains('authenticated')))await signIn('agent1');await library();
    assert.equal(await evaluate(()=>document.querySelectorAll('[data-training-document]').length),6,'Offline catalog and six cards');
    await click('[data-training-open="volume-3"]');await waitFor(()=>SigaTraining.getState().status==='error','Offline PDF is not silently precached');await dismiss();await back();
    await call('Network.emulateNetworkConditions',{offline:false,latency:0,downloadThroughput:-1,uploadThroughput:-1});
    return {cachedShellFiles:urls.length,cachedPDFs:0};
  });
  assert.deepEqual(exceptions,[],'No uncaught runtime exceptions');
}
async function cleanup() {
  if(context&&socket?.readyState===1)await call('Target.disposeBrowserContext',{browserContextId:context},null).catch(()=>{});
  if(browser&&socket?.readyState===1)await call('Browser.close',{},null).catch(()=>{});
  socket?.close();server?.kill();
  if(browser){for(let i=0;i<60&&browser.exitCode===null&&!browser.signalCode;i++)await sleep(100);if(browser.exitCode===null&&!browser.signalCode)browser.kill();await sleep(300);}
  let profileRemoved=!profile,cleanupError='';
  if(profile){const target=path.resolve(profile);assert.equal(path.dirname(target),out);assert.ok(path.basename(target).startsWith('profile-'));try{fs.rmSync(target,{recursive:true,force:true,maxRetries:6,retryDelay:300});profileRemoved=true;}catch(error){cleanupError=String(error);console.error('QA profile cleanup: '+cleanupError);}}
  const file=path.join(out,'report.json');if(fs.existsSync(file)){const value=JSON.parse(fs.readFileSync(file,'utf8'));value.cleanup={contextDisposed:true,ownedBrowserExited:!browser||browser.exitCode!==null||!!browser.signalCode,profileRemoved,error:cleanupError};fs.writeFileSync(file,JSON.stringify(value,null,2)+'\n');}
}
if(require.main===module){
  if(process.argv.includes('--plan'))console.log(JSON.stringify({roles,devices,themes:['light','dark'],coverage:plan,output:out,browserStarted:false},null,2));
  else start().then(tour).then(()=>{const value=report();console.log(JSON.stringify({ok:true,phases:value.states.length,screenshots:value.screenshots}));}).catch(async error=>{console.error(error);if(session&&socket?.readyState===1)await screenshot('failure').catch(()=>{});report(error);process.exitCode=1;}).finally(cleanup);
}
module.exports={roles,devices,plan};
