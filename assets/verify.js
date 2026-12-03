/* Public reader only: no registry, private-key storage, upload or network request. */
(function(root){
  'use strict';
  const CANONICAL='https://propheticpowerfulman.github.io/courierRony/verify.html';
  const TYPES=Object.freeze({presence:'Liste hebdomadaire de présence','presence-pack':'Jeu de listes de présence',pointage:'Pointage mensuel',organigramme:'Organigramme',calendar:'Calendrier administratif',handover:'Fiche de remise de matériel'});
  const HEX=/^[a-f0-9]{64}$/i;
  function readHash(hash){
    if(typeof hash!=='string'||!hash)return {ok:false,empty:true,message:'Collez le lien d’un QR SIGA ou son jeton.'};
    const value=hash.startsWith('#')?hash.slice(1):hash;
    if(value.length>500||!/^s=[A-Za-z0-9_-]+$/.test(value))return {ok:false,message:'Le fragment du lien est invalide. Un seul jeton de sceau SIGA est attendu.'};
    return {ok:true,token:value.slice(2)};
  }
  function extractToken(raw,currentURL=CANONICAL){
    if(typeof raw!=='string')return {ok:false,message:'Collez le lien d’un QR SIGA ou son jeton.'};
    const value=raw.trim();
    if(!value)return {ok:false,message:'Collez le lien d’un QR SIGA ou son jeton.'};
    if(value.length>800)return {ok:false,message:'Le lien est trop long pour un sceau SIGA.'};
    if(/^[A-Za-z0-9_-]{1,500}$/.test(value))return {ok:true,token:value};
    if(value.startsWith('#'))return readHash(value);
    try{
      const url=new URL(value),canonical=new URL(CANONICAL),current=new URL(currentURL);
      const known=url.origin===canonical.origin&&url.pathname===canonical.pathname||url.origin===current.origin&&url.pathname===current.pathname;
      if(!['https:','http:'].includes(url.protocol)||url.username||url.password||url.search||!known)return {ok:false,message:'Utilisez le lien de vérification SIGA indiqué sur le QR ou collez uniquement son jeton.'};
      return readHash(url.hash);
    }catch(_){return {ok:false,message:'Ce texte n’est pas un lien de vérification ni un jeton SIGA valide.'};}
  }
  function metadataOf(result){
    if(result?.valid!==true||result.signatureValid!==true)return null;
    const value=result.metadata||result;
    if(!value||typeof value.uuid!=='string'||!/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(value.uuid)||typeof value.oid!=='string'||!/^2\.25\.[0-9]{1,39}$/.test(value.oid)||typeof value.sha256!=='string'||typeof value.keyFingerprint!=='string'||!HEX.test(value.sha256)||!HEX.test(value.keyFingerprint)||typeof value.issuedAt!=='string'||!Number.isFinite(Date.parse(value.issuedAt))||typeof value.type!=='string'||!value.type||value.type.length>100)return null;
    try{if(value.oid!=='2.25.'+BigInt('0x'+value.uuid.replace(/-/g,'')).toString())return null;}catch(_){return null;}
    return {type:TYPES[value.type]||value.type,uuid:value.uuid.toLowerCase(),oid:value.oid,issuedAt:new Date(value.issuedAt).toISOString(),sha256:value.sha256.toLowerCase(),keyFingerprint:value.keyFingerprint.toLowerCase()};
  }
  function createVerifier(env){
    const doc=env.document,$=id=>doc.getElementById(id);
    let sequence=0,metadata=null,state='idle';
    const text=(id,value)=>{const node=$(id);if(node)node.textContent=value;};
    function clearMetadata(){metadata=null;for(const id of ['verify-type','verify-issued','verify-uuid','verify-oid','verify-sha256','verify-key-fingerprint','verify-comparison','verify-time-warning'])text(id,'');$('verify-details').hidden=true;$('verify-time-warning').hidden=true;$('verify-known-hash').value='';$('verify-comparison').removeAttribute?.('data-match');}
    function paint(next,message){
      state=next;$('verify-result').dataset.state=next;$('verify-form').setAttribute('aria-busy',String(next==='checking'));$('verify-submit').disabled=next==='checking';$('verify-spinner').hidden=next!=='checking';
      const labels={idle:['○','LECTURE DU SCEAU','Un sceau à vérifier'],checking:['↻','VÉRIFICATION LOCALE','Lecture du sceau…'],valid:['✓','SIGNATURE DES MÉTADONNÉES','Sceau technique cohérent'],invalid:['×','VÉRIFICATION NON VALIDÉE','Sceau invalide'],unavailable:['!','VÉRIFICATION INDISPONIBLE','Lecture impossible ici']};
      const label=labels[next];text('verify-result-symbol',label[0]);text('verify-result-kicker',label[1]);text('verify-result-title',label[2]);text('verify-result-message',message);text('verify-submit-label',next==='checking'?'Vérification en cours…':'Vérifier le sceau');
    }
    async function run(value=$('verify-input').value){
      const ticket=++sequence;clearMetadata();const parsed=extractToken(value,env.currentURL);
      if(!parsed.ok){paint('invalid',parsed.message);return {valid:false};}
      paint('checking','La signature et les métadonnées sont examinées dans ce navigateur.');
      let result;try{result=await env.verifyToken(parsed.token);}catch(_){if(ticket===sequence)paint('unavailable','Ce navigateur ne permet pas de terminer la vérification. Réessayez dans un navigateur récent avec une adresse HTTPS.');return {valid:false};}
      if(ticket!==sequence)return {valid:false,stale:true};
      const accepted=metadataOf(result);
      if(!accepted){const unavailable=/unavailable|unsupported|crypto|context/i.test(String(result?.reason||''));paint(unavailable?'unavailable':'invalid',result?.message||'La signature ou les métadonnées du sceau ne sont pas cohérentes.');return {valid:false};}
      metadata=accepted;text('verify-type',accepted.type);text('verify-issued',new Date(accepted.issuedAt).toLocaleString('fr-FR',{timeZone:'UTC',day:'2-digit',month:'2-digit',year:'numeric',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'})+' UTC');
      const timeWarning=typeof result.timeWarning==='string'?result.timeWarning:typeof result.metadata?.timeWarning==='string'?result.metadata.timeWarning:'';
      if(timeWarning){text('verify-time-warning',timeWarning.slice(0,1000));$('verify-time-warning').hidden=false;}
      for(const [id,value]of [['verify-uuid',accepted.uuid],['verify-oid',accepted.oid],['verify-sha256',accepted.sha256],['verify-key-fingerprint',accepted.keyFingerprint]])text(id,value);
      $('verify-details').hidden=false;paint('valid','La signature correspond à la clé publique embarquée. Ce résultat établit une cohérence technique, sans certifier l’identité institutionnelle de l’émetteur.');return {valid:true};
    }
    function reset(clearAddress=false){sequence++;clearMetadata();$('verify-input').value='';paint('idle','Scannez un QR SIGA ou collez son lien pour afficher le résultat.');if(clearAddress)try{env.clearHash?.();}catch(_){};}
    function loadHash(){const hash=env.getHash?.()||'';if(!hash){reset();return Promise.resolve({valid:false,empty:true});}const parsed=readHash(hash);if(!parsed.ok){reset();paint('invalid',parsed.message);return Promise.resolve({valid:false});}$('verify-input').value=parsed.token;return run(parsed.token);}
    function compare(){const input=$('verify-known-hash').value.trim();if(!metadata)return false;const message=$('verify-comparison');if(!HEX.test(input)){message.dataset.match='invalid';message.textContent='Indiquez exactement 64 caractères hexadécimaux, de 0 à 9 et de a à f.';return false;}const match=input.toLowerCase()===metadata.sha256;message.dataset.match=String(match);message.textContent=match?'Empreinte identique à celle signée dans ce QR.':'L’empreinte saisie diffère de celle signée dans ce QR.';return match;}
    function theme(){const current=env.getTheme?.()||doc.documentElement?.dataset.theme||'light';text('verify-theme-label',current==='dark'?'Mode clair':'Mode sombre');$('verify-theme').setAttribute('aria-label',current==='dark'?'Passer en mode clair':'Passer en mode sombre');}
    $('verify-form').addEventListener('submit',event=>{event.preventDefault();run();});
    $('verify-input').addEventListener('input',()=>{sequence++;clearMetadata();paint('idle','Le texte a changé. Lancez la vérification pour examiner ce sceau.');});
    $('verify-clear').addEventListener('click',()=>{reset(true);$('verify-input').focus();});
    $('verify-compare-form').addEventListener('submit',event=>{event.preventDefault();compare();});
    $('verify-known-hash').addEventListener('input',()=>{text('verify-comparison','');$('verify-comparison').removeAttribute?.('data-match');});
    $('verify-theme').addEventListener('click',()=>{env.setTheme?.((env.getTheme?.()||'light')==='dark'?'light':'dark');theme();});
    env.onHashChange?.(loadHash);env.onThemeChange?.(theme);theme();
    return Object.freeze({start:loadHash,run,reset,getState:()=>({state,hasMetadata:Boolean(metadata)})});
  }
  if(typeof module==='object'&&module.exports)module.exports={CANONICAL,readHash,extractToken,metadataOf,createVerifier};
  else{
    const api=createVerifier({document:root.document,currentURL:root.location.href,getHash:()=>root.location.hash,clearHash:()=>root.history.replaceState(null,'',root.location.pathname),onHashChange:listener=>root.addEventListener('hashchange',listener),verifyToken:token=>root.SigaDocumentSeal?.verifyToken(token)||Promise.resolve({valid:false,reason:'crypto_unavailable',message:'Le lecteur cryptographique n’est pas disponible dans ce navigateur.'}),getTheme:()=>root.CourierAppearance?.getTheme?.()||root.document.documentElement.dataset.theme,setTheme:value=>root.CourierAppearance?.setTheme?.(value),onThemeChange:listener=>root.addEventListener('courier:themechange',listener)});
    root.SigaVerifier=api;api.start();
  }
})(typeof window!=='undefined'?window:globalThis);
