/* Browser regression tour. No application data leaves the disposable context. */
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { spawn } = require('node:child_process');
const assert = require('node:assert/strict');
const { auditContrast } = require('./lib/contrast-audit.cjs');
const { seedContrastFixtures } = require('./lib/contrast-fixtures.cjs');
const { webcrypto } = require('node:crypto');
const vm = require('node:vm');
const { createSeal } = require('../assets/document-seal.js');
const root = path.resolve(__dirname, '..');
const out = path.join(root, '.preview', 'contrast');
fs.mkdirSync(out, { recursive: true });
let ws, session, context, sequence = 0, browser, server, profile, trainingPDFRequests = 0;
const pending = new Map(), errors = [], results = [];
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
async function verificationFixtures() {
  // Isolated Node identity: no browser IndexedDB and no application business record.
  const qrContext = {};
  vm.runInNewContext(fs.readFileSync(path.join(root, 'assets/vendor/qrcodegen-v1.8.0.js'), 'utf8') + ';globalThis.qr=qrcodegen;', qrContext);
  let identity = null, now = Date.now();
  const seal = createSeal({ crypto:webcrypto, qrcodegen:qrContext.qr, clock:() => now, keyStore:{ read:async() => identity, add:async record => { identity = record; } } });
  const input = { type:'presence', title:'Contrôle de lisibilité du sceau', reference:'CI-VERIFY', orientation:'landscape', body:'<p>Contrôle automatisé sans donnée de personnel.</p>' };
  const valid = await seal.issue(input);
  now += 24 * 60 * 60 * 1000;
  const future = await seal.issue(input), invalid = Buffer.from(valid.token, 'base64url'); invalid[26] ^= 1;
  return { valid, future, invalid:invalid.toString('base64url') };
}
async function inspectPublicVerifier(url, widths, themes) {
  const fixtures = await verificationFixtures();
  const observer = await call('Page.addScriptToEvaluateOnNewDocument', { source:"window.__SIGA_VERIFY_IDB_OPENS__=0;if(globalThis.IDBFactory)IDBFactory.prototype.open=function(){window.__SIGA_VERIFY_IDB_OPENS__++;throw Error('Le lecteur public ne doit pas ouvrir IndexedDB.');};" });
  await evaluate(() => { window.__sigaContrastPreviousDocument = true; });
  await call('Page.navigate', { url:new URL('verify.html',url).href+'#s='+fixtures.valid.token });
  await waitFor(() => !window.__sigaContrastPreviousDocument && !!window.SigaVerifier && document.querySelector('#verify-form') && SigaVerifier.getState().state === 'valid', 'public document verifier');
  await evaluate(() => document.fonts.ready.then(() => true));
  assert.equal(await evaluate(() => document.querySelector('#verify-uuid').textContent.length),36,'QR fragment auto-verification');
  for (const width of widths) for (const theme of themes) {
    const prefix=width+'-'+theme+'-public-verifier';
    await call('Emulation.setDeviceMetricsOverride', { width, height:1000, deviceScaleFactor:1, mobile:width<600 });
    await evaluate(`CourierAppearance.setTheme('${theme}')`);
    await evaluate(() => SigaVerifier.reset());
    await audit(prefix+'-idle',true);
    await inspectHover(prefix+'-theme-hover','#verify-theme');
    assert.equal((await evaluate('SigaVerifier.run('+JSON.stringify(fixtures.valid.token)+')')).valid,true,'Signed fixture accepted');
    assert.equal(await evaluate(() => document.querySelector('#verify-details').hidden),false);
    await audit(prefix+'-valid',true);
    await evaluate(`(() => {document.querySelector('.verify-compare').open=true;document.querySelector('#verify-known-hash').value=${JSON.stringify(fixtures.valid.sha256)};document.querySelector('#verify-compare-form').requestSubmit();})()`);
    assert.equal(await evaluate(() => document.querySelector('#verify-comparison').dataset.match),'true');
    await audit(prefix+'-known-hash-match');
    await evaluate(() => { document.querySelector('#verify-known-hash').value='0'.repeat(64);document.querySelector('#verify-compare-form').requestSubmit(); });
    assert.equal(await evaluate(() => document.querySelector('#verify-comparison').dataset.match),'false');
    await audit(prefix+'-known-hash-mismatch');
    assert.equal((await evaluate('SigaVerifier.run('+JSON.stringify(fixtures.invalid)+')')).valid,false,'Tampered fixture rejected');
    assert.equal(await evaluate(() => document.querySelector('#verify-details').hidden),true);
    await audit(prefix+'-invalid',true);
    assert.equal((await evaluate('SigaVerifier.run('+JSON.stringify(fixtures.future.token)+')')).valid,true,'Future declared clock does not invalidate a coherent signature');
    assert.equal(await evaluate(() => document.querySelector('#verify-time-warning').hidden),false);
    await audit(prefix+'-future-clock',true);
    assert.equal(await evaluate(() => window.__SIGA_VERIFY_IDB_OPENS__),0,'Public reader never opens the device key database');
  }
  await call('Page.removeScriptToEvaluateOnNewDocument', { identifier:observer.identifier });
}
function call(method, params = {}, sid = session) {
  return new Promise((resolve, reject) => {
    const id = ++sequence;
    const timer = setTimeout(() => { pending.delete(id); reject(Error('CDP timeout: ' + method)); }, 25000);
    pending.set(id, { resolve: value => { clearTimeout(timer); resolve(value); }, reject: error => { clearTimeout(timer); reject(error); } });
    ws.send(JSON.stringify({ id, method, params, ...(sid ? { sessionId: sid } : {}) }));
  });
}
async function evaluate(fn, userGesture = false) {
  const result = await call('Runtime.evaluate', { expression: typeof fn === 'function' ? '(' + fn.toString() + ')()' : fn, awaitPromise: true, returnByValue: true, userGesture });
  if (result.exceptionDetails) throw Error(result.exceptionDetails.exception?.description || result.exceptionDetails.text);
  return result.result.value;
}
async function waitFor(test, label) {
  for (let i = 0; i < 150; i++) { if (await evaluate(test)) return; await sleep(100); }
  throw Error('Timeout: ' + label);
}
async function click(selector, userGesture = false) {
  await evaluate(`(() => { const el=document.querySelector(${JSON.stringify(selector)}); if(!el)throw Error('Missing '+${JSON.stringify(selector)}); el.click(); })()`, userGesture);
}
async function shot(name) {
  if (process.env.SIGA_QA_SCREENSHOTS === '0') return;
  const result = await call('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
  fs.writeFileSync(path.join(out, name.replace(/[^\w-]/g, '-') + '.png'), Buffer.from(result.data, 'base64'));
}
async function audit(name, screenshot = false) {
  await sleep(210);
  const result = await evaluate('(' + auditContrast.toString() + ')()');
  assert.ok(result.checked > 0, 'No rendered text audited: ' + name);
  const dimensions = await evaluate(() => ({ client: document.documentElement.clientWidth, scroll: document.documentElement.scrollWidth }));
  if (dimensions.scroll > dimensions.client + 1) result.failures.push({ selector: 'html', text: 'Débordement horizontal', ...dimensions });
  results.push({ name, ...result });
  fs.writeFileSync(path.join(out, 'progress.json'), JSON.stringify({ name, states: results.length, failures: results.flatMap(x=>x.failures.map(y=>({state:x.name,...y}))) }, null, 2));
  if (screenshot) await shot(name);
}
async function setInspectionTheme(theme) {
  // Render the requested test theme without saving an account preference.
  await evaluate(`(() => {const p=window.SigaAccountAuth?.getPreferences?.();if(p&&window.SigaAccountApplyPreferences)SigaAccountApplyPreferences({...p,theme:${JSON.stringify(theme)}});else CourierAppearance.setTheme(${JSON.stringify(theme)});})()`);
  assert.equal(await evaluate(() => document.documentElement.dataset.theme),theme,'Inspection theme is active');
}
async function signIn(id,theme) {
  await evaluate(`(() => {if(U) document.querySelector('[data-act=logout]').click(); const user=USERS.find(x=>x.id===${JSON.stringify(id)});document.querySelector('#lu').value=user.u;document.querySelector('#lp').value=user.p;document.querySelector('#lf').requestSubmit();})()`);
  await waitFor(() => document.body.classList.contains('authenticated'), 'login ' + id);
  assert.equal(await evaluate(() => U.id), id);
  if(theme)await setInspectionTheme(theme);
  assert.equal(await evaluate(() => SigaFeedback.getState().kind), 'success', 'Login result window');
  await audit('login-feedback-' + id + '-' + await evaluate(() => innerWidth + '-' + document.documentElement.dataset.theme));
  await evaluate(() => SigaFeedback.dismiss());
}
async function inspectNavigation(prefix, id) {
  const allowed = await evaluate(() => sigaAvailableModules());
  for (const [query,expected] of [['budget',id==='agent1'?[]:['finance']],['materiel',['resources']],['zzzintrouvable',[]]]) {
    await evaluate(`(() => {const input=document.querySelector('[data-nav-query]');input.value=${JSON.stringify(query)};input.dispatchEvent(new Event('input',{bubbles:true}));})()`);
    assert.deepEqual(await evaluate(() => SigaNavigation.getState().keys), expected, 'Authorized navigation matches');
    assert.equal(await evaluate(() => document.querySelector('[data-nav-empty]').hidden), expected.length!==0);
    await audit(prefix+'-'+id+'-menu-'+query);
  }
  await evaluate(() => SigaNavigation.setQuery('materiel'));
  await evaluate(() => document.querySelector('[data-nav-query]').dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true,cancelable:true})));
  assert.equal(await evaluate(() => SIGA_MOD),'resources');
  assert.equal(await evaluate(() => document.querySelector('[data-nav-query]').value),'materiel');
  assert.equal(await evaluate(() => document.activeElement.tagName),'H2');
  await click('[data-nav-clear]');
  assert.equal(await evaluate(() => SigaNavigation.getState().keys.length),allowed.length);
  await click('[data-siga="courrier"]');
}
async function inspectKeyboard(prefix, id) {
  await click('.workspace-topbar [data-keyboard-help]');
  await waitFor(() => document.querySelector('#keyboard-dialog')?.open,'keyboard help');
  assert.equal(await evaluate(() => document.querySelector('#app').contains(document.querySelector('#keyboard-dialog'))),false,'Keyboard help preserves the active business form');
  const rect=await evaluate(() => {const r=document.querySelector('#keyboard-dialog').getBoundingClientRect();return{x:r.x,y:r.y,width:r.width,height:r.height,w:innerWidth,h:innerHeight};});
  assert.ok(Math.abs(rect.x+rect.width/2-rect.w/2)<12&&Math.abs(rect.y+rect.height/2-rect.h/2)<12,'Keyboard help is centered');
  for(const tab of ['keys','exports']) {
    await click('#keyboard-dialog [data-keyboard-tab="'+tab+'"]');
    assert.equal(await evaluate(() => SigaKeyboard.getState().open),true);
    assert.equal(await evaluate(() => document.activeElement?.closest('#keyboard-dialog')!==null),true,'Replacing a keyboard tab keeps focus inside the dialog');
    await audit(prefix+'-'+id+'-keyboard-'+tab,tab==='keys'&&id==='agent1');
  }
  await evaluate(() => SigaKeyboard.close());
  assert.equal(await evaluate(() => document.querySelector('#keyboard-dialog').open),false);
}
async function inspectTraining(prefix, id) {
  const requestsBefore = trainingPDFRequests;
  const importsBefore = await evaluate(() => performance.getEntriesByType('resource').filter(item => item.name.includes('/vendor/pdfjs-')).length);
  await waitFor(() => SigaTraining.getState().status === 'ready' && SigaTraining.getState().catalogCount === 6, 'training catalog');
  assert.equal(await evaluate(() => document.querySelectorAll('[data-training-open]').length), 6, 'All approved manuals are offered');
  const downloads = await evaluate(() => [...document.querySelectorAll('[data-training-download]')].map(node => ({ href:node.href, download:node.getAttribute('download') })));
  assert.equal(downloads.length, 6, 'Each manual has its own native download');
  assert.equal(downloads.every(item => /\/assets\/docs\/training\/[^/?#]+\.pdf$/.test(item.href) && item.download?.endsWith('.pdf')), true);
  await audit(prefix+'-'+id+'-training-library', id === 'agent1');
  await evaluate(() => { const input=document.querySelector('#training-query');input.value='zzintrouvable';input.dispatchEvent(new Event('input',{bubbles:true})); });
  assert.match(await evaluate(() => document.querySelector('#training-volumes-results').textContent), /Aucun volume/);
  await audit(prefix+'-'+id+'-training-empty');
  await click('.training-search [data-training-action="clear-query"]');
  await evaluate(() => document.dispatchEvent(new KeyboardEvent('keydown',{key:'f',ctrlKey:true,bubbles:true,cancelable:true})));
  assert.equal(await evaluate(() => document.activeElement.id), 'training-query', 'Ctrl+F searches the training library');
  assert.equal(trainingPDFRequests, requestsBefore, 'Entering or searching Formation never requests a PDF');
  assert.equal(await evaluate(() => performance.getEntriesByType('resource').filter(item => item.name.includes('/vendor/pdfjs-')).length), importsBefore, 'PDF.js is not imported by the library');
  if (id !== 'agent1') return;
  // Exercise the real viewer error/fallback controls without transferring a large manual.
  // The CDP handler below fails only training-PDF requests, before response bytes arrive.
  assert.equal(await evaluate(() => SigaTraining.open('volume-1')), false, 'A failed PDF is never announced as loaded');
  await waitFor(() => SigaTraining.getState().view === 'reader' && SigaTraining.getState().status === 'error', 'training PDF error');
  assert.ok(trainingPDFRequests > requestsBefore, 'The explicit read action reached the intercepted PDF request');
  await evaluate(() => SigaFeedback.dismiss());
  assert.equal(await evaluate(() => document.querySelector('[data-training-external]').href.endsWith('/SIGA-manuel-utilisation-volume-1.pdf')), true);
  assert.equal(await evaluate(() => document.querySelector('[data-training-download]').getAttribute('download')), 'SIGA-manuel-utilisation-volume-1.pdf');
  await audit(prefix+'-'+id+'-training-reader-error', true);
  await click('[data-training-action="contents"]');
  assert.equal(await evaluate(() => document.querySelector('#training-contents').hidden), false);
  await audit(prefix+'-'+id+'-training-reader-contents');
  await click('[data-training-action="library"]');
  await waitFor(() => SigaTraining.getState().view === 'library' && !SigaTraining.getState().loaded, 'training viewer disposed');
  assert.equal(await evaluate(() => document.querySelectorAll('#training-root canvas').length), 0);
}
async function inspectAccount(prefix, id, allowed) {
  // Only DOM checker examples: no credential change or preference save in this tour.
  const before=await evaluate(() => localStorage.getItem(SigaAccountAuthModel.KEY));
  await click('.workspace-topbar [data-settings-open]');
  await waitFor(() => document.querySelector('#account-dialog')?.open,'account settings');
  assert.equal(await evaluate(() => SigaAccount.getState().userId),id);
  assert.equal(await evaluate(() => document.querySelector('#app').contains(document.querySelector('#account-dialog'))),false,'Secrets stay outside the business form');
  const rect=await evaluate(() => {const r=document.querySelector('#account-dialog').getBoundingClientRect();return{x:r.x,y:r.y,width:r.width,height:r.height,w:innerWidth,h:innerHeight};});
  assert.ok(Math.abs(rect.x+rect.width/2-rect.w/2)<12 && Math.abs(rect.y+rect.height/2-rect.h/2)<12,'Account window is centered');
  for (const tab of ['account','security','preferences','help']) {
    await click('#account-dialog [role="tab"][data-account-tab="'+tab+'"]');
    assert.equal(await evaluate(() => SigaAccount.getState().tab),tab);
    await audit(prefix+'-'+id+'-account-'+tab,tab==='account');
    if(tab==='security') {
      await evaluate(() => {const f=document.querySelector('#account-new-password');f.value='court';f.dispatchEvent(new Event('input',{bubbles:true}));});
      assert.equal(await evaluate(() => SigaAccountAuth.checkPassword(document.querySelector('#account-new-password').value).valid),false);
      await audit(prefix+'-'+id+'-account-checker-invalid');
      if(id==='agent1') {
        const examples=[
          ['upper','des lanternes près du fleuve 47!'],
          ['lower','DES LANTERNES PRÈS DU FLEUVE 47!'],
          ['number','Des lanternes près du fleuve !'],
          ['symbol','Des lanternes près du fleuve 47'],
          ['repeat','AzertyAzertyAzerty9!'],
          ['common','Administrateur2026!']
        ];
        for(const [missing,value] of examples) {
          await evaluate(`(() => {const f=document.querySelector('#account-new-password');f.value=${JSON.stringify(value)};f.dispatchEvent(new Event('input',{bubbles:true}));})()`);
          assert.equal(await evaluate(`SigaAccountAuth.checkPassword(document.querySelector('#account-new-password').value).checks.find(check=>check.key===${JSON.stringify(missing)}).passed`),false,'Specific password criterion remains visible');
          await audit(prefix+'-'+id+'-account-checker-'+missing);
        }
      }
      await evaluate(() => {const value='Des lanternes accompagnent la rivière paisible 47!';for(const key of ['account-new-password','account-confirmation']){const f=document.getElementById(key);f.value=value;f.dispatchEvent(new Event('input',{bubbles:true}));}});
      assert.equal(await evaluate(() => SigaAccountAuth.checkPassword(document.querySelector('#account-new-password').value).valid),true);
      assert.equal(await evaluate(() => document.querySelector('#account-password-match').dataset.match),'true');
      await audit(prefix+'-'+id+'-account-checker-valid');
      await click('#account-dialog [data-account-action="reveal"][data-account-target="account-new-password"]');
      assert.deepEqual(await evaluate(() => {const f=document.querySelector('#account-new-password');return{type:f.type,sensitive:f.hasAttribute('data-sensitive')};}),{type:'text',sensitive:true});
      const captures=await evaluate(() => JSON.stringify({account:SigaAccount.captureDraft(),correspondence:PalatinCorrespondence.captureDraft()}));
      assert.equal(captures.includes('Des lanternes accompagnent'),false,'Revealed password never enters draft capture');
      await audit(prefix+'-'+id+'-account-checker-revealed');
      await evaluate(() => SigaAccount.clearSecrets());
      assert.equal(await evaluate(() => SigaAccount.hasUnsaved()),false);
    }
    if(tab==='preferences') {
      const choices=await evaluate(() => [...document.querySelector('#account-preferences-form [name="homeModule"]').options].map(option=>option.value));
      assert.deepEqual(choices,allowed,'Account landing pages preserve module permissions');
      assert.equal(await evaluate(() => document.querySelectorAll('#account-preferences-form [name="theme"] option').length),3);
    }
    if(tab==='help') {
      await click('#account-dialog [data-account-action="diagnose"]');
      await audit(prefix+'-'+id+'-account-diagnostics');
    }
  }
  await evaluate(() => SigaAccount.close(true));
  assert.equal(await evaluate(() => localStorage.getItem(SigaAccountAuthModel.KEY)),before,'Account tour does not save credentials or preferences');
}
async function inspectPriorities(name) {
  await evaluate(() => {const f=document.querySelector('#hub-query');f.value='zzzintrouvable';f.dispatchEvent(new Event('input',{bubbles:true}));});
  assert.equal(await evaluate(() => document.querySelectorAll('#hub-results .hub-item').length),0);
  await audit(name+'-empty');
  await evaluate(() => {const f=document.querySelector('#hub-query');f.value='';f.dispatchEvent(new Event('input',{bubbles:true}));});
  for(const period of ['attention','today','week','all']) {
    await evaluate(`(() => {const f=document.querySelector('[data-hub-filter="period"]');f.value=${JSON.stringify(period)};f.dispatchEvent(new Event('change',{bubbles:true}));})()`);
    await audit(name+'-'+period);
  }
}
async function inspectGuides(name,id) {
  await evaluate(() => document.querySelectorAll('#guides-root details').forEach(node=>node.open=true));
  assert.ok(await evaluate(() => document.querySelectorAll('#guides-root details').length)>0,'Guides for the active role');
  if(id==='agent1')assert.equal(await evaluate(() => document.querySelector('#guide-finances')!==null),false,'Agent guide does not expose the financial module');
  if(id!=='sec1')assert.equal(await evaluate(() => document.querySelector('#guide-presences')!==null),false,'Attendance guide stays Secretariat only');
  await audit(name+'-all-open');
  await evaluate(() => {const f=document.querySelector('#hub-guide-query');f.value='zzzintrouvable';f.dispatchEvent(new Event('input',{bubbles:true}));});
  assert.equal(await evaluate(() => document.querySelectorAll('#guides-root details').length),0);
  await audit(name+'-empty');
  await evaluate(() => {const f=document.querySelector('#hub-guide-query');f.value='';f.dispatchEvent(new Event('input',{bubbles:true}));});
}
function writeReport(error) {
  const unique = new Map();
  for (const result of results) for (const failure of result.failures) {
    const key = [failure.selector, failure.color, failure.background, failure.kind].join('|');
    if (!unique.has(key)) unique.set(key, { state: result.name, ...failure });
  }
  const unresolved = results.flatMap(x => x.unresolved.map(y => ({ state: x.name, ...y })));
  const report = { states: results.length, checked: results.reduce((n, x) => n + x.checked, 0), failures: [...unique.values()], unresolved, errors, results, ...(error ? { aborted: String(error.stack || error) } : {}) };
  fs.writeFileSync(path.join(out, 'report.json'), JSON.stringify(report, null, 2));
  return report;
}
async function closeLetter() {
  await click('#correspondence-dialog [data-close-correspondence]');
  await waitFor(() => !document.querySelector('#correspondence-dialog[open]'), 'letter closed');
}
async function inspectHover(name, selector) {
  const documentNode = (await call('DOM.getDocument', { depth: 0 })).root.nodeId;
  const nodeId = (await call('DOM.querySelector', { nodeId: documentNode, selector })).nodeId;
  assert.ok(nodeId, 'Missing hover target: ' + selector);
  try {
    await call('CSS.forcePseudoState', { nodeId, forcedPseudoClasses: ['hover'] });
    await audit(name + '-hover');
  } finally { await call('CSS.forcePseudoState', { nodeId, forcedPseudoClasses: [] }); }
}
async function inspectRecord(recordId, screen, name, signatureAction) {
  await click('[data-siga="courrier"]');
  await click('#app [data-open="' + recordId + '"]');
  await waitFor(() => document.querySelector('#correspondence-dialog')?.open, name);
  assert.equal(await evaluate(() => V.screen), screen, name + ' route');
  assert.equal(await evaluate(() => V.id), recordId, name + ' record');
  await evaluate(() => document.querySelectorAll('#correspondence-dialog details').forEach(x => x.open = true));
  await audit(name, true);
  await click('#correspondence-dialog [data-editor-view="preview"]');
  assert.equal(await evaluate(() => document.body.dataset.editorView), 'preview');
  await audit(name + '-preview');
  await click('#correspondence-dialog [data-editor-view="form"]');
  if (signatureAction) {
    await click('#correspondence-dialog [data-act="' + signatureAction + '"]');
    await waitFor(() => document.querySelector('#modal')?.open && !document.querySelector('#modal').hidden, name + ' signature');
    await audit(name + '-signature', true);
    await click('#modal [data-act="closemodal"]');
    await waitFor(() => !document.querySelector('#modal').open, 'signature cancelled');
  }
  await closeLetter();
}
async function inspectPersonnel(name, id) {
  await evaluate(() => { const input = document.querySelector('#siga-staff-q'); input.value = '1408'; input.dispatchEvent(new Event('input', { bubbles: true })); });
  const actions = id === 'sec1' ? [['staff-edit-contact', 'staff-edit-cancel', '#siga-staff-name']] : [
    ['staff-edit-grade', 'staff-edit-cancel', '#siga-staff-grade'],
    ['staff-transfer-open', 'staff-transfer-cancel', '#siga-staff-destination'],
    ['staff-delete-open', 'staff-delete-cancel', '#siga-delete-reason']
  ];
  for (const [action, cancel, field] of actions) {
    await click('[data-mx="' + action + '"][data-id="1408"]');
    assert.ok(await evaluate('!!document.querySelector(' + JSON.stringify(field) + ')'), action + ' form');
    assert.ok(await evaluate(() => document.querySelector('#personnel-dialog')?.open), action + ' centered dialog');
    assert.ok(await evaluate(() => { const dialog=document.querySelector('#personnel-dialog'),box=dialog.getBoundingClientRect();return dialog.contains(document.activeElement)&&box.left>=0&&box.right<=innerWidth&&box.top>=0&&box.bottom<=innerHeight&&Math.abs(box.top+box.height/2-innerHeight/2)<12; }), action + ' visible with focus');
    await audit(name + '-' + action);
    await click('[data-mx="' + cancel + '"]');
    assert.equal(await evaluate('!!document.querySelector(' + JSON.stringify(field) + ')'), false, action + ' cancelled');
  }
  await click('[data-mx="person-add"]');
  assert.ok(await evaluate(() => !!document.querySelector('#siga-new-name')));
  assert.ok(await evaluate(() => document.querySelector('#personnel-dialog')?.open && document.activeElement.id === 'siga-new-name'));
  await audit(name + '-new-person');
  await click('[data-mx="staff-edit-cancel"]');
}
async function inspectAttendance(name) {
  assert.ok(await evaluate(() => !!document.querySelector('#attendance-root')),'Attendance module mounted');
  await evaluate(() => {
    for(const [key,value] of [['scope','documentation'],['week','2026-11-02'],['month','2026-11']]) {
      const input=document.querySelector('[data-att-filter="'+key+'"]');input.value=value;input.dispatchEvent(new Event('change',{bubbles:true}));
    }
  });
  for(const action of ['edit','rename','transmit']) {
    await click('[data-att-action="'+action+'"]');
    assert.ok(await evaluate(() => document.querySelector('#attendance-dialog')?.open && document.querySelector('#attendance-dialog').contains(document.activeElement)),action+' attendance dialog focus');
    await audit(name+'-'+action);
    await click('#attendance-dialog [data-att-action="close"]');
  }
  if(await evaluate(() => !document.querySelector('[data-att-action="receive-demo"]').disabled)) {
    await click('[data-att-action="receive-demo"]');
    await audit(name+'-receipt-confirmation');
    await evaluate(() => document.querySelector('#attendance-form').requestSubmit());
    assert.equal(await evaluate(() => SigaFeedback.getState().kind),'error');
    await audit(name+'-receipt-validation');
    await evaluate(() => SigaFeedback.dismiss());
    await evaluate(() => { const input=document.querySelector('#attendance-form [name="confirm"]');input.checked=true;input.dispatchEvent(new Event('change',{bubbles:true}));document.querySelector('#attendance-form').requestSubmit(); });
    assert.equal(await evaluate(() => SigaFeedback.getState().kind),'success');
    await evaluate(() => SigaFeedback.dismiss());
  }
  await audit(name+'-received-demo');
  await click('[data-att-action="tab"][data-att-view="grid"]');
  assert.ok(await evaluate(() => document.querySelectorAll('[data-att-mark]:not(:disabled)').length>0),'Received division unlocks marks');
  await audit(name+'-monthly-grid');
  await evaluate(() => document.querySelectorAll('#attendance-root .attendance-person details').forEach(node=>node.open=true));
  await audit(name+'-monthly-person-details');
  await click('[data-att-action="leave"]');
  await audit(name+'-informative-leave');
  await click('#attendance-dialog [data-att-action="close"]');
  await click('[data-att-action="tab"][data-att-view="summary"]');
  await audit(name+'-monthly-summary');
  await click('[data-att-action="tab"][data-att-view="lists"]');
}
async function main() {
  let url = process.env.SIGA_QA_URL;
  if (!url) {
    const port = 18000 + process.pid % 10000;
    server = spawn(process.execPath, [path.join(__dirname, 'serve.cjs'), String(port)], { cwd: root, stdio: 'pipe', windowsHide: true });
    await new Promise((resolve, reject) => {
      let stderr = '';
      const timer = setTimeout(() => finish(Error('Server startup timed out: ' + stderr)), 15000);
      const onError = error => finish(error);
      const onExit = code => finish(Error('Server exited before startup (' + code + '): ' + stderr));
      const onData = () => finish();
      const onStderr = chunk => { stderr = (stderr + chunk).slice(-2000); };
      function finish(error) {
        clearTimeout(timer); server.off('error', onError); server.off('exit', onExit); server.stdout.off('data', onData); server.stderr.off('data', onStderr);
        error ? reject(error) : resolve();
      }
      server.once('error', onError); server.once('exit', onExit); server.stdout.once('data', onData); server.stderr.on('data', onStderr);
    });
    url = `http://127.0.0.1:${port}/courierRony/`;
  }
  let endpoint = process.env.SIGA_CDP_ENDPOINT;
  if (!endpoint) {
    profile = fs.mkdtempSync(path.join(os.tmpdir(), 'siga-contrast-'));
    const chrome = process.env.CHROME_PATH || (process.platform === 'win32' ? path.join(process.env.ProgramFiles || 'C:/Program Files', 'Google', 'Chrome', 'Application', 'chrome.exe') : '/usr/bin/google-chrome');
    browser = spawn(chrome, ['--headless=new', '--disable-gpu', '--no-sandbox', '--disable-dev-shm-usage', '--no-first-run', '--disable-component-update', '--disable-background-networking', '--disable-sync', '--disable-default-apps', '--disk-cache-size=10485760', '--disable-features=OptimizationHints,OptimizationGuideOnDeviceModel,OptimizationGuideModelDownloading,MediaRouter', '--remote-debugging-port=0', '--user-data-dir=' + profile, 'about:blank'], { stdio: 'pipe', windowsHide: true });
    let launchLog = '', launchExit = null;
    const readLaunch = chunk => { launchLog = (launchLog + chunk).slice(-8000); endpoint ||= launchLog.match(/DevTools listening on (ws:\/\/\S+)/)?.[1]; };
    browser.stderr.on('data', readLaunch); browser.stdout.on('data', readLaunch);
    browser.once('exit', (code, signal) => { launchExit = {code, signal}; });
    browser.once('error', error => errors.push(String(error)));
    // Hosted runners may need more than 30 seconds to initialize Chromium.
    // This only extends startup; all screen and assertion checks remain mandatory.
    for (let i = 0; i < 900; i++) {
      if (endpoint || launchExit) break;
      try { const [port, suffix] = fs.readFileSync(path.join(profile, 'DevToolsActivePort'), 'utf8').trim().split(/\r?\n/); endpoint = 'ws://127.0.0.1:' + port + suffix; break; } catch {}
      await sleep(100);
    }
    assert.ok(endpoint, 'Chrome did not start: ' + JSON.stringify(launchExit) + '\n' + errors.join('\n') + '\n' + launchLog);
  }
  ws = new WebSocket(endpoint);
  await new Promise((resolve, reject) => { ws.onopen = resolve; ws.onerror = reject; });
  ws.onmessage = event => {
    const message = JSON.parse(event.data);
    if (message.id) { const waiter = pending.get(message.id); if (!waiter) return; pending.delete(message.id); message.error ? waiter.reject(Error(JSON.stringify(message.error))) : waiter.resolve(message.result); }
    else if (message.method === 'Runtime.exceptionThrown') errors.push(message.params.exceptionDetails.exception?.description || message.params.exceptionDetails.text);
    else if (message.method === 'Page.javascriptDialogOpening') call('Page.handleJavaScriptDialog', { accept: true }).catch(error => errors.push(String(error)));
    else if (message.method === 'Fetch.requestPaused') {
      if (/\/assets\/docs\/training\/[^/?#]+\.pdf(?:[?#]|$)/.test(message.params.request.url)) {
        trainingPDFRequests++;
        call('Fetch.failRequest', { requestId:message.params.requestId, errorReason:'InternetDisconnected' }).catch(error => errors.push(String(error)));
        return;
      }
      // Stable rate fixture: contrast checks must also work without the external provider.
      const body = Buffer.from(JSON.stringify({ result: 'success', base_code: 'USD', time_last_update_unix: Math.floor(Date.now()/1000), time_next_update_unix: Math.floor(Date.now()/1000)+86400, rates: { USD: 1, CDF: 2275 } })).toString('base64');
      call('Fetch.fulfillRequest', { requestId: message.params.requestId, responseCode: 200, responseHeaders: [{ name: 'Content-Type', value: 'application/json' }, { name: 'Access-Control-Allow-Origin', value: '*' }], body }).catch(error => errors.push(String(error)));
    }
  };
  context = (await call('Target.createBrowserContext', {}, null)).browserContextId;
  const target = await call('Target.createTarget', { url: 'about:blank', browserContextId: context }, null);
  session = (await call('Target.attachToTarget', { targetId: target.targetId, flatten: true }, null)).sessionId;
  await call('Page.enable'); await call('Runtime.enable'); await call('Network.enable');
  await call('DOM.enable'); await call('CSS.enable');
  await call('Network.setBypassServiceWorker', { bypass: true });
  await call('Fetch.enable', { patterns: [{ urlPattern: 'https://open.er-api.com/*' }, { urlPattern:'*/assets/docs/training/*.pdf*' }] });
  await call('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
  await call('Page.addScriptToEvaluateOnNewDocument', { source: `if(!localStorage.length) (${seedContrastFixtures.toString()})({testContext:true});` });
  await call('Page.navigate', { url });
  await waitFor(() => document.readyState === 'complete' && !!window.CourierExperience, 'application');
  await evaluate(() => document.fonts.ready.then(() => true));
  assert.equal(await evaluate(() => window.__SIGA_CONTRAST_FIXTURES__?.seeded), true, 'Representative fixtures loaded');
  const negativeControl = await evaluate(`(() => {
    const fixture=document.createElement('div'); fixture.dataset.qa='contrast-negative-control';
    fixture.style.cssText='position:fixed;inset:20px auto auto 20px;padding:20px;background:#fff;color:#fff;font:16px sans-serif;z-index:99999';
    fixture.textContent='Contrôle négatif de contraste'; document.body.append(fixture);
    try {return (${auditContrast.toString()})({root:fixture});} finally {fixture.remove();}
  })()`);
  assert.equal(negativeControl.checked, 1, 'Negative control was not inspected');
  assert.equal(negativeControl.failures.length, 1, 'Browser audit must detect white text on white');
  assert.equal(negativeControl.failures[0].ratio, 1);
  assert.deepEqual(negativeControl.unresolved, []);
  const registryBaseline = await evaluate(() => localStorage.getItem('siga_registry_v1'));
  const widths = process.env.SIGA_QA_WIDTHS ? process.env.SIGA_QA_WIDTHS.split(',').map(Number) : [1440, 768, 390];
  const themes = process.env.SIGA_QA_THEMES ? process.env.SIGA_QA_THEMES.split(',') : ['light', 'dark'];
  for (const width of widths) for (const theme of themes) {
    await call('Emulation.setDeviceMetricsOverride', { width, height: 1000, deviceScaleFactor: 1, mobile: width < 600 });
    await evaluate(`(() => {if(U) document.querySelector('[data-act=logout]').click();CourierAppearance.setTheme('${theme}');})()`);
    const prefix = width + '-' + theme;
    await audit(prefix + '-login', true);
    await inspectHover(prefix + '-login-primary', '.siga-login-submit');
    await evaluate(() => { document.querySelectorAll('details.siga-demo-accounts').forEach(x => x.open = true); });
    await audit(prefix + '-login-accounts');
    for (const id of ['agent1', 'cb1', 'cb2', 'sec1', 'dir']) {
      await signIn(id,theme);
      if (id === 'agent1') {
        const selector = width > 1100 ? '.siga-sidebar [data-menu-toggle]' : '.workspace-topbar [data-menu-toggle]';
        await click(selector);
        assert.equal(await evaluate(width > 1100 ? () => document.body.classList.contains('nav-collapsed') : () => document.body.classList.contains('mobile-nav-open')), true);
        await audit(prefix + (width > 1100 ? '-sidebar-collapsed' : '-drawer-open'), true);
        await click(width > 1100 ? '[data-nav-search-open]' : '.siga-sidebar [data-menu-toggle]');
        assert.equal(await evaluate(width > 1100 ? () => document.body.classList.contains('nav-collapsed') : () => document.body.classList.contains('mobile-nav-open')), false);
      }
      await inspectNavigation(prefix,id);
      await inspectKeyboard(prefix,id);
      const modules = await evaluate(() => sigaAvailableModules());
      const expected = (id === 'agent1' ? ['courrier','agent-bureau','office'] : ['cb1','cb2'].includes(id) ? ['courrier','organigramme','finance','office'] : ['courrier','personnel','organigramme','archives','workflow','reporting','administration','finance','office']).concat(['decisions','resources','pilotage','guides','training'],id==='sec1'?['attendance']:[]);
      assert.deepEqual(modules, expected, 'Module coverage: ' + id);
      await inspectAccount(prefix,id,modules);
      for (const module of modules) {
        await click('[data-siga="' + module + '"]');
        const name = prefix + '-' + id + '-' + module;
        await audit(name, id === 'agent1' && module === 'agent-bureau');
        if (module === 'training') await inspectTraining(prefix,id);
        if (module === 'finance') {
          const sections = await evaluate(() => [...document.querySelectorAll('[data-finance-jump]')].map(x=>x.dataset.financeJump));
          assert.equal(new Set(sections).size, 4, 'Financial section coverage');
          for (const section of sections) {
            await click('[data-finance-jump="' + section + '"]');
            assert.equal(await evaluate(`document.getElementById(${JSON.stringify(section)}).hidden`), false);
            await audit(name + '-' + section);
          }
        }
        if (module === 'courrier') {
          const tabs = await evaluate(() => [...document.querySelectorAll('#app [data-tab]')].map(x => x.dataset.tab));
          for (const tab of tabs) { await click('#app [data-tab="' + tab + '"]'); await audit(name + '-tab-' + tab); }
        }
        if (module === 'personnel' && ['sec1', 'dir'].includes(id)) await inspectPersonnel(name, id);
        if (module === 'attendance') await inspectAttendance(name);
        if (module === 'pilotage') await inspectPriorities(name);
        if (module === 'guides') await inspectGuides(name,id);
        if (module === 'administration') {
          const tabs = await evaluate(() => [...document.querySelectorAll('[data-mx="admin-tab"]')].map(x => x.dataset.v));
          assert.equal(tabs.length, 5, 'Administration coverage');
          for (const tab of tabs) { await click('[data-mx="admin-tab"][data-v="' + tab + '"]'); await audit(name + '-' + tab); }
        }
        if (module === 'organigramme' || module === 'agent-bureau') {
          await evaluate(() => document.querySelectorAll('#app details').forEach(x => x.open = true));
          await audit(name + '-expanded');
        }
        if (module === 'agent-bureau') {
          await click('#app [data-branch-guide]');
          await waitFor(() => document.querySelector('#branch-atlas-dialog')?.open, 'branch atlas');
          await audit(name + '-atlas', true);
          await evaluate(() => document.querySelectorAll('#branch-atlas-dialog details').forEach(node=>node.open=true));
          await audit(name + '-atlas-all-families');
          assert.ok(await evaluate(() => document.querySelectorAll('#branch-atlas-dialog .branch-atlas-card').length >= 15), 'Branch identity coverage');
          await evaluate(() => SigaBranches.close());
        }
        if (module === 'decisions') {
          const views = await evaluate(() => [...document.querySelectorAll('[data-decisions-view]')].map(node=>node.dataset.decisionsView));
          assert.equal(views.length, 2, 'Decision views covered');
          for (const view of views) { await click('[data-decisions-view="'+view+'"]'); await audit(name+'-'+view); }
          const record = await evaluate(() => document.querySelector('[data-decisions-open]')?.dataset.decisionsOpen);
          assert.ok(record, 'Decision sample within scope');
          await click('[data-decisions-open="'+record+'"]'); await audit(name+'-details', true);
          await evaluate(() => SigaDecisions.close(true));
          if (id === 'sec1') { await click('[data-decisions-new]'); await audit(name+'-create'); await evaluate(() => SigaDecisions.close(true)); }
        }
        if (module === 'resources') {
          const record = await evaluate(() => document.querySelector('[data-res-action="view"]')?.dataset.resId);
          assert.ok(record, 'Inventory sample within scope');
          await click('[data-res-action="view"][data-res-id="'+record+'"]'); await audit(name+'-details', true);
          if (id === 'sec1') {
            await click('#resources-dialog [data-res-action="print"]');
            await audit(name+'-handover-preview');
            await evaluate(() => {
              window.__sigaOriginalOpen=window.open;window.__sigaResourcePopup=null;
              window.open=function(...args){
                const popup=window.__sigaOriginalOpen.apply(window,args);window.__sigaResourcePopup=popup;
                return popup;
              };
            });
            try {
              await click('#resources-dialog [data-res-action="print-now"]',true);
              assert.equal(await evaluate(() => !!window.__sigaResourcePopup),true,'Handover popup opened');
              await waitFor(() => window.__sigaResourcePopup?.__SIGA_PRINT_READY__ === true || window.__sigaResourcePopup?.__SIGA_DOCUMENT_ERROR__ === true || window.__sigaResourcePopup?.closed === true,'Handover binary PDF ready');
              const printed = await evaluate(() => {
                const popup=window.__sigaResourcePopup;
                if(!popup||popup.closed)return null;
                const sheet=popup.document.querySelector('.resources-print-sheet'),paper=popup.document.querySelector('.siga-print-sheet'),seal=popup.__SIGA_DOCUMENT_SEAL__,bytes=popup.__SIGA_PDF_BYTES__;
                const links=['download','open'].map(action=>{const link=popup.document.querySelector('[data-pdf-'+action+']');return{action,href:link?.href||'',enabled:!!link&&!link.hasAttribute('data-pdf-pending')&&link.getAttribute('aria-disabled')!=='true'&&link.disabled!==true};});
                return{sheet:!!sheet,paper:!!paper,visibility:sheet&&popup.getComputedStyle(sheet).visibility,display:sheet&&popup.getComputedStyle(sheet).display,paperBackground:paper&&popup.getComputedStyle(paper).backgroundColor,ready:popup.__SIGA_PRINT_READY__===true,error:popup.__SIGA_DOCUMENT_ERROR__===true,blobType:popup.__SIGA_PDF_BLOB__?.type||'',byteLength:bytes?.length||0,prefix:bytes?Array.from(bytes.slice(0,5)):[],url:popup.__SIGA_PDF_URL__||'',links,seal:seal?{type:seal.type,uuid:seal.uuid,oid:seal.oid,sha256:seal.sha256,token:seal.token}:null};
              });
              assert.ok(printed?.sheet&&printed.paper, 'Handover document and A4 sheet exist');
              assert.equal(printed.error,false,'Binary PDF composition succeeded');assert.equal(printed.ready,true);assert.equal(printed.visibility,'visible');assert.notEqual(printed.display,'none');assert.equal(printed.paperBackground,'rgb(255, 255, 255)');
              assert.equal(printed.blobType,'application/pdf');assert.ok(printed.byteLength>1000,'Composed PDF has binary content');assert.deepEqual(printed.prefix,[37,80,68,70,45],'%PDF- signature');assert.match(printed.url,/^blob:/);
              for(const link of printed.links){assert.equal(link.enabled,true,link.action+' PDF link enabled');assert.equal(link.href,printed.url,link.action+' opens the generated PDF');}
              assert.equal(printed.seal?.type,'handover');assert.match(printed.seal.oid,/^2\.25\.[0-9]{1,39}$/);assert.match(printed.seal.uuid,/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/);assert.match(printed.seal.sha256,/^[a-f0-9]{64}$/);
              const checked=await evaluate('SigaDocumentSeal.verifyToken('+JSON.stringify(printed.seal.token)+')');
              assert.equal(checked.valid,true,'Handover popup carries a coherent signature');assert.equal(checked.oid,printed.seal.oid);assert.equal(checked.uuid,printed.seal.uuid);assert.equal(checked.sha256,printed.seal.sha256);
            } finally { await evaluate(() => {window.open=window.__sigaOriginalOpen;if(window.__sigaResourcePopup&&!window.__sigaResourcePopup.closed)window.__sigaResourcePopup.close();delete window.__sigaOriginalOpen;delete window.__sigaResourcePopup;}); }
            await evaluate(() => SigaResources.close(true));
            await click('[data-res-action="view"][data-res-id="'+record+'"]');
          }
          const actions = await evaluate(() => [...document.querySelectorAll('#resources-dialog [data-res-action]')].map(node=>node.dataset.resAction).filter(action=>['edit','move','verify','incident'].includes(action)));
          await evaluate(() => SigaResources.close(true));
          for (const action of actions) {
            await click('[data-res-action="view"][data-res-id="'+record+'"]');
            await click('#resources-dialog [data-res-action="'+action+'"]'); await audit(name+'-'+action);
            await evaluate(() => SigaResources.close(true));
          }
          if (id === 'sec1') { await click('[data-res-action="new"]'); await audit(name+'-create'); await evaluate(() => SigaResources.close(true)); }
        }
        if (module === 'office') {
          const tabs = await evaluate(() => [...document.querySelectorAll('[data-office-tab]')].map(x => x.dataset.officeTab));
          for (const tab of tabs) {
            await click('[data-office-tab="' + tab + '"]'); await audit(name + '-' + tab);
            if (tab === 'tasks') assert.equal(await evaluate(() => document.querySelectorAll('.office-task').length), 3, 'Nonempty tasks');
            if (tab === 'notes') assert.equal(await evaluate(() => document.querySelectorAll('.office-note').length), 2, 'Nonempty notes');
            if (id === 'sec1' && await evaluate(() => !!document.querySelector('[data-office-new]'))) {
              await click('[data-office-new]'); await audit(name + '-' + tab + '-dialog');
              await click('#office-dialog [data-office-close]');
            }
          }
        }
        if (module === 'finance' && id === 'sec1') {
          await waitFor(() => !!PalatinCurrency.getState().snapshot, 'Currency rate fixture');
          await call('Network.emulateNetworkConditions', { offline:true, latency:0, downloadThroughput:0, uploadThroughput:0 });
          await waitFor(() => !navigator.onLine, 'Offline rate status');
          await evaluate(() => PalatinCurrency.refreshUI());
          assert.equal(await evaluate(() => document.querySelector('[data-currency-state]').dataset.kind), 'cached');
          await audit(name + '-cached-rate');
          await call('Network.emulateNetworkConditions', { offline:false, latency:0, downloadThroughput:-1, uploadThroughput:-1 });
          for (const action of ['new-expense', 'new-budget']) {
            if (await evaluate(`!!document.querySelector('[data-finance-action="${action}"]')`)) {
              await click('[data-finance-action="' + action + '"]'); await audit(name + '-' + action);
              await click('#finance-dialog [data-finance-action="close"]');
              await waitFor(() => !document.querySelector('#finance-dialog').open && !CourierFinance.hasUnsaved(), 'finance form cancelled');
            }
          }
          await evaluate(() => SigaFocus.select('finance-expenses', document, false));
          const nextSelector = '[aria-label="Pagination des dépenses"] button:last-child';
          if (await evaluate('!!document.querySelector(' + JSON.stringify(nextSelector) + ')')) {
            await audit(name + '-expenses-page-1');
            await click(nextSelector); await audit(name + '-expenses-page-2');
          }
          const details = await evaluate(() => [...document.querySelectorAll('[data-finance-action="view"]')].map(x=>x.dataset.financeId));
          assert.ok(details.length >= 4, 'Nonempty financial states');
          for (const detail of details) {
            await click('[data-finance-action="view"][data-finance-id="' + detail + '"]');
            await audit(name + '-detail-' + detail);
            await click('#finance-dialog [data-finance-action="close"]');
          }
        }
      }
      if (id === 'agent1' || id === 'sec1') {
        await click('[data-siga="courrier"]'); await click('[data-go="new"]');
        await waitFor(() => document.querySelector('#correspondence-dialog')?.open, 'new letter');
        assert.equal(await evaluate(() => hasUnsaved()),false,'Opening a letter must not fabricate an unsaved change');
        await audit(prefix + '-' + id + '-letter-new', true);
        await inspectHover(prefix + '-' + id + '-letter-primary', '#correspondence-dialog [data-act="submit"]');
        await inspectHover(prefix + '-' + id + '-letter-secondary', '#correspondence-dialog [data-act="draft"]');
        const options = await evaluate(() => [...document.querySelector('[data-siga-template]').options].map(x => x.value));
        assert.equal(options.length, await evaluate(() => allowedDraftTypes().length), 'Letter template coverage is missing');
        assert.equal(options.includes('compterendu'), id === 'sec1');
        for (const tpl of options) {
          await evaluate(`(() => {const el=document.querySelector('[data-siga-template]');el.value=${JSON.stringify(tpl)};el.dispatchEvent(new Event('change',{bubbles:true}));clearTimeout(SIGA_draftTimer);})()`);
          assert.equal(await evaluate(() => E.tpl), tpl);
          await evaluate(() => document.querySelectorAll('#correspondence-dialog details').forEach(x=>x.open=true));
          await audit(prefix + '-' + id + '-template-' + tpl);
          if (tpl === 'conge') for (const [days, tone] of [[60, 'success'], [0, 'danger']]) {
            await evaluate(`(() => {const el=document.querySelector('#form [data-k="debut"]');el.value=iso(${days});el.dispatchEvent(new Event('input',{bubbles:true}));clearTimeout(SIGA_draftTimer);})()`);
            assert.equal(await evaluate(() => document.querySelector('#cinfo .cm')?.dataset.tone), tone);
            await audit(prefix + '-' + id + '-leave-dates-' + tone);
          }
        }
        await closeLetter();
      }
      if (id === 'agent1') {
        await inspectRecord(4, 'edit', prefix + '-letter-modify');
        await inspectRecord(8, 'view', prefix + '-letter-view');
        await inspectRecord(5, 'view', prefix + '-letter-final', 'agsign');
      }
      if (id === 'sec1') await inspectRecord(1, 'review', prefix + '-letter-secretary-review');
      if (id === 'cb2') await inspectRecord(6, 'review', prefix + '-letter-hierarchy-review', 'hierok');
      if (id === 'dir') await inspectRecord(2, 'review', prefix + '-letter-director-review', 'dirsign');
      if (id === 'sec1') {
        await evaluate(() => sigaCommand()); await audit(prefix + '-command');
        for (const [query,key] of [['decisions','decisions'],['materiel','resources']]) {
          await evaluate(`sigaCommandResults(${JSON.stringify(query)})`);
          assert.equal(await evaluate(`!!document.querySelector('#siga-command-results [data-command-module="${key}"]')`),true,'Accent-free module search');
          await audit(prefix+'-command-'+key);
        }
        await evaluate(() => document.querySelector('#siga-command-dialog').close());
        await click('[data-install-help]'); await audit(prefix + '-pwa-help');
        await evaluate(() => document.querySelector('#pwa-help-dialog').close());
      }
    }
    // The business tour above covers representative roles; account settings cover every account.
    const otherAccounts=await evaluate(() => USERS.filter(user=>!['agent1','cb1','cb2','sec1','dir'].includes(user.id)&&sigaIsActiveUser(user)).map(user=>user.id));
    for(const id of otherAccounts) {
      await signIn(id,theme);
      const allowed=await evaluate(() => sigaAvailableModules());
      await inspectAccount(prefix,id,allowed);
    }
    console.log('Inspected', prefix, results.length, 'states');
  }
  assert.equal(await evaluate(() => localStorage.getItem('siga_registry_v1')), registryBaseline, 'The inspection must not save business mutations');
  for (const width of widths) for (const theme of themes) for (const kind of ['success','error','warning','info']) {
    await call('Emulation.setDeviceMetricsOverride', { width, height:1000, deviceScaleFactor:1, mobile:width<600 });
    await setInspectionTheme(theme);
    assert.equal(await evaluate(`SigaFeedback.show({kind:'${kind}',title:'Résultat de l’opération',message:'Message de contrôle de lisibilité. Votre saisie et vos informations restent disponibles.',autoClose:false})`), true);
    assert.equal(await evaluate(() => document.querySelector('#siga-feedback-dialog')?.open), true);
    await audit(width + '-' + theme + '-feedback-' + kind, true);
    await evaluate(() => SigaFeedback.dismiss());
  }
  // Display-only fixtures for exceptional dialogs, using their actual renderers.
  // No account is revoked and no service worker is activated by this inspection.
  await evaluate(() => sigaLockRevokedSession());
  for (const width of widths) for (const theme of themes) {
    await call('Emulation.setDeviceMetricsOverride', { width, height:1000, deviceScaleFactor:1, mobile:width<600 });
    await setInspectionTheme(theme);
    await audit(width + '-' + theme + '-account-locked', true);
  }
  await evaluate(() => { const dialog=document.querySelector('#siga-account-dialog');dialog.close();dialog.remove(); });
  await evaluate(async () => {
    const source = await (await fetch('./assets/pwa.js', {cache:'no-store'})).text();
    const start = source.indexOf('function ensureUpdateDialog()');
    const end = source.indexOf('function syncUpdateDialog()', start);
    if(start<0 || end<start) throw Error('Update dialog renderer coverage missing');
    const ensure = new Function('const state={updateAvailable:false};const reloading=false;function syncUpdateDialog(){};' + source.slice(start,end) + ';return ensureUpdateDialog;')();
    ensure().showModal();
  });
  for (const width of widths) for (const theme of themes) {
    await call('Emulation.setDeviceMetricsOverride', { width, height:1000, deviceScaleFactor:1, mobile:width<600 });
    await setInspectionTheme(theme);
    await audit(width + '-' + theme + '-mandatory-update', true);
    await evaluate(() => { document.querySelector('[data-pwa-update-message]').textContent='La protection des brouillons a échoué. Réessayez ou exportez votre saisie.';document.querySelector('[data-pwa-export]').hidden=false; });
    await audit(width + '-' + theme + '-mandatory-update-error');
    await evaluate(() => { document.querySelector('[data-pwa-update-message]').textContent='';document.querySelector('[data-pwa-export]').hidden=true; });
  }
  await evaluate(() => document.querySelector('#pwa-update-dialog').close());
  await evaluate(() => { window.__sigaContrastPreviousDocument = true; });
  await call('Page.navigate', { url: new URL('offline.html', url).href });
  await waitFor(() => !window.__sigaContrastPreviousDocument && document.readyState === 'complete' && !!window.CourierAppearance, 'offline document');
  await evaluate(() => document.fonts.ready.then(() => true));
  for (const width of widths) for (const theme of themes) {
    await call('Emulation.setDeviceMetricsOverride', { width, height: 1000, deviceScaleFactor: 1, mobile: width < 600 });
    await evaluate(`CourierAppearance.setTheme('${theme}')`);
    assert.equal(await evaluate(() => document.documentElement.dataset.theme), theme);
    await audit(width + '-' + theme + '-offline', true);
    await inspectHover(width + '-' + theme + '-offline-retry', 'main > a');
  }
  await inspectPublicVerifier(url,widths,themes);
  const report = writeReport();
  console.log(JSON.stringify({ states: report.states, checked: report.checked, failures: report.failures, unresolved: report.unresolved.slice(0,20), errors }, null, 2));
  if (!process.env.SIGA_CONTRAST_REPORT_ONLY) { assert.deepEqual(report.failures, [], 'Insufficient contrast'); assert.deepEqual(report.unresolved, [], 'Unresolved painted backgrounds'); }
  assert.deepEqual(errors, [], 'Browser runtime errors');
}
main().catch(error => { console.error(error); writeReport(error); process.exitCode = 1; }).finally(async () => {
  if (context && ws?.readyState === 1) await call('Target.disposeBrowserContext', { browserContextId: context }, null).catch(()=>{});
  if (browser && ws?.readyState === 1) await call('Browser.close', {}, null).catch(()=>{});
  ws?.close(); browser?.kill(); server?.kill();
  if (profile) {
    await sleep(200);
    assert.equal(path.dirname(path.resolve(profile)), path.resolve(os.tmpdir()));
    assert.ok(path.basename(profile).startsWith('siga-contrast-'));
    fs.rmSync(profile, { recursive: true, force: true, maxRetries: 4, retryDelay: 250 });
  }
});
