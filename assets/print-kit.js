/* One print identity for every SIGA document. Bodies come from escaped app renderers. */
(function(root){
  'use strict';
  const escape=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  function configureMargins(doc,config){
    const quote=value=>'"'+String(value??'').replace(/\\/g,'\\\\').replace(/"/g,'\\"').replace(/[\r\n\f]/g,' ')+'"';
    try{
      const probe=doc.createElement('style');probe.textContent='@page{@top-left{content:"SIGA"}}';doc.head.append(probe);
      const supported=Boolean(probe.sheet?.cssRules?.[0]?.cssRules?.length);probe.remove();if(!supported)return false;
      let style=doc.getElementById('siga-page-margins');if(!style){style=doc.createElement('style');style.id='siga-page-margins';doc.head.append(style);}
      const width=config.orientation==='landscape'?'197mm':'110mm';
      const qr=config.qrDataURL?'url('+quote(config.qrDataURL)+') "\\A CONTRÔLE SIGA"':'"SIGA\\A GESTION\\A ADMINISTRATIVE"';
      const footer=config.footer.split('\n').map(quote).join(' "\\A" ');
      style.textContent='@page{margin:37mm 17mm 20mm;@top-left{content:url('+quote(config.logo)+');width:26mm;vertical-align:middle;text-align:left;border-bottom:.5mm solid #426e98}@top-center{content:"RÉPUBLIQUE DÉMOCRATIQUE DU CONGO\\A PRÉSIDENCE DE LA RÉPUBLIQUE · SECRÉTARIAT GÉNÉRAL\\A DANTIC";white-space:pre;vertical-align:middle;text-align:left;width:'+width+';font:700 9pt/1.5 SIGADocument,Arial,sans-serif;color:#1c2938;border-bottom:.5mm solid #b69b55}@top-right{content:'+qr+';white-space:pre;vertical-align:middle;text-align:right;width:36mm;font:700 6pt/1.1 SIGADocument,Arial,sans-serif;color:#536172;border-bottom:.5mm solid #a04d5c}@bottom-left{content:'+footer+';white-space:pre;font:7pt/1.3 SIGADocument,Arial,sans-serif;font-variant-ligatures:none;font-feature-settings:"liga" 0;color:#536172;vertical-align:middle;width:'+(config.orientation==='landscape'?'205mm':'128mm')+'}@bottom-right{content:'+quote(config.reference?config.reference+' · ':'')+' counter(page) " / " counter(pages);font:7pt/1.4 SIGADocument,Arial,sans-serif;color:#536172;vertical-align:middle}}';
      doc.documentElement.classList.add('siga-margin-brand');if(doc.defaultView)doc.defaultView.__SIGA_PAGE_MARGINS__=true;return true;
    }catch(_){return false;}
  }
  function createPrintKit(env){
    const asset=path=>env.assetURL(path);
    const footerText=options=>[options.footer||'Édition locale de démonstration · SIGA / DANTIC',...(options.documentSeal?['OID '+options.documentSeal.oid,'SHA-256 '+options.documentSeal.sha256,'Sceau technique local · Clé non certifiée par une autorité institutionnelle']:[])].join('\n');
    function branding(options={}){
      const control=options.documentSeal?`<a class="siga-document-qr" href="${escape(options.documentSeal.url)}"><img src="${escape(options.documentSeal.qrDataURL)}" alt="QR de contrôle du sceau technique"><span>CONTRÔLE SIGA</span></a>`:'<small>SIGA<br>GESTION ADMINISTRATIVE</small>';
      return `<div class="siga-document-watermark" aria-hidden="true"><img src="${escape(asset('assets/emblem-rdc.jpg'))}" alt=""></div><header class="siga-document-letterhead"><img src="${escape(asset('assets/emblem-rdc.jpg'))}" alt="Emblème de la République démocratique du Congo"><div><strong>RÉPUBLIQUE DÉMOCRATIQUE DU CONGO</strong><span>PRÉSIDENCE DE LA RÉPUBLIQUE · SECRÉTARIAT GÉNÉRAL</span><b>DANTIC</b></div>${control}</header><footer class="siga-document-footer"><span>${escape(footerText(options))}</span><span>${escape(options.reference||'JUSTICE · PAIX · TRAVAIL')}</span></footer>`;
    }
    function documentHTML(options={}){
      const orientation=options.orientation==='landscape'?'landscape':'portrait';
      const readyScript=options.autoPrint===false?'':`<script>(()=>{let printed=false;async function ready(){if(printed)return;printed=true;try{if(document.fonts)await Promise.all([document.fonts.load('400 11pt SIGADocument'),document.fonts.load('700 11pt SIGADocument'),document.fonts.ready]);await Promise.all([...document.images].map(image=>image.decode?image.decode().catch(()=>{}):Promise.resolve()));}catch(_){}await new Promise(resolve=>setTimeout(resolve,100));window.__SIGA_PRINT_READY__=true;window.print();}if(document.readyState==='complete')ready();else addEventListener('load',ready,{once:true});})();<\/script>`;
      const heading=options.omitTitle?'':`<div class="siga-document-title"><h1>${escape(options.title||'Document SIGA')}</h1>${options.reference?`<span>${escape(options.reference)}</span>`:''}</div>${options.subtitle?`<p class="siga-document-subtitle">${escape(options.subtitle)}</p>`:''}`;
      const brand=branding(options),watermark=brand.slice(0,brand.indexOf('<header')),header=brand.slice(brand.indexOf('<header'),brand.indexOf('<footer')),footer=brand.slice(brand.indexOf('<footer'));
      const config={orientation,logo:asset('assets/print-emblem.svg'),footer:footerText(options),reference:options.reference||'',qrDataURL:options.documentSeal?.qrDataURL||''};
      const metadata=options.documentSeal?Object.fromEntries(['token','url','uuid','oid','sha256','issuedAt','keyFingerprint','type'].map(key=>[key,options.documentSeal[key]])):null;
      const setup='<script>window.__SIGA_DOCUMENT_SEAL__='+JSON.stringify(metadata).replace(/</g,'\\u003c')+';('+configureMargins.toString()+')(document,'+JSON.stringify(config).replace(/</g,'\\u003c')+');<\/script>';
      return `<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="color-scheme" content="light"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${escape(options.title||'Document SIGA')}</title><link rel="stylesheet" href="${escape(asset('assets/print-documents.css'))}"><style>@page{size:A4 ${orientation};margin:12mm 17mm 16mm}${String(options.extraCSS||'')}</style>${setup}</head><body class="siga-document ${orientation}"><img src="${escape(config.logo)}" alt="" hidden>${watermark}${header}<main class="siga-document-content">${options.kicker?`<p class="siga-document-kicker">${escape(options.kicker)}</p>`:''}${heading}${String(options.body||'')}</main>${footer}${readyScript}</body></html>`;
    }
    function open(options={}){
      const popup=env.openWindow?.();if(!popup)return null;
      const write=html=>{popup.document.open?.();popup.document.write(html);popup.document.close();};
      if(options.seal===false||!env.sealIssuer){write(documentHTML(options));return popup;}
      // Keep the popup in the original click gesture; never print an incomplete seal.
      const snapshot={...options};
      write(documentHTML({title:'Préparation du document',autoPrint:false,body:'<p role="status">Création du QR de contrôle et du sceau technique…</p>'}));
      popup.__SIGA_DOCUMENT_PROMISE__=Promise.resolve().then(()=>env.sealIssuer(snapshot)).then(seal=>{
        if(!seal?.oid||!seal?.sha256||!seal?.qrDataURL||!seal?.token)throw Error('Le sceau technique est incomplet.');
        if(popup.closed)return false;
        write(documentHTML({...snapshot,documentSeal:seal}));return true;
      }).catch(error=>{
        if(!popup.closed){write(documentHTML({title:'Document non produit',autoPrint:false,body:'<p role="alert">Le contrôle du document n’a pas pu être créé. Aucun document n’a été imprimé. Vérifiez le stockage autorisé dans votre navigateur, puis réessayez.</p>'}));popup.__SIGA_DOCUMENT_ERROR__=true;}
        env.onError?.(error);return false;
      });
      return popup;
    }
    function decorateNative(paper,options={}){
      if(!paper?.parentElement)return null;
      let node=paper.closest('.siga-native-print-frame');if(node)return node;
      node=paper.ownerDocument.createElement('div');node.className='siga-native-print-frame';
      const brand=branding(options),watermark=brand.slice(0,brand.indexOf('<header')),header=brand.slice(brand.indexOf('<header'),brand.indexOf('<footer')),footer=brand.slice(brand.indexOf('<footer'));
      node.innerHTML=watermark+header+'<div data-native-letter></div>'+footer;
      configureMargins(paper.ownerDocument,{orientation:'portrait',logo:asset('assets/print-emblem.svg'),footer:options.footer||'Édition locale de démonstration · SIGA / DANTIC',reference:options.reference||''});
      paper.before(node);node.querySelector('[data-native-letter]').append(paper);return node;
    }
    return Object.freeze({open,documentHTML,branding,decorateNative});
  }
  if(typeof module==='object'&&module.exports)module.exports={createPrintKit,escape};
  else {const script=root.document.currentScript?.src||new URL('assets/print-kit.js',root.document.baseURI).href,base=new URL('../',script);root.SigaPrint=createPrintKit({assetURL:path=>new URL(path,base).href,openWindow:()=>root.open('','_blank'),sealIssuer:options=>{if(!root.SigaDocumentSeal)throw Error('Moteur de contrôle indisponible.');return root.SigaDocumentSeal.issue({type:options.sealType,title:options.title||'Document SIGA',reference:options.reference||'',orientation:options.orientation==='landscape'?'landscape':'portrait',body:String(options.body||'')});},onError:()=>{if(typeof root.toast==='function')root.toast('Le document n’a pas été produit : création du sceau technique impossible.','error');}});}
})(typeof window!=='undefined'?window:globalThis);
