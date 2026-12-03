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
    function attachPDFViewer(popup,result,options){
      const doc=popup.document,bar=doc.querySelector('[data-pdf-toolbar]');if(!bar)return;
      const url=popup.URL.createObjectURL(result.blob),filename=('SIGA_'+(options.reference||options.title||'document')).replace(/[^a-z0-9_-]+/gi,'_').slice(0,110)+'.pdf';
      popup.__SIGA_PDF_URL__=url;popup.__SIGA_PDF_BYTES__=result.bytes;popup.__SIGA_PDF_BLOB__=result.blob;
      const download=bar.querySelector('[data-pdf-download]'),open=bar.querySelector('[data-pdf-open]');download.href=url;download.download=filename;open.href=url;
      for(const control of bar.querySelectorAll('[data-pdf-pending]')){control.removeAttribute('aria-disabled');control.disabled=false;control.removeAttribute('data-pdf-pending');}
      const status=bar.querySelector('[data-pdf-status]');status.textContent='PDF prêt · A4 '+(options.orientation==='landscape'?'paysage':'portrait');
      bar.querySelector('[data-pdf-print]').addEventListener('click',()=>{
        const target=popup.open('','_blank');if(!target){status.textContent='Autorisez l’ouverture du PDF, ou utilisez Télécharger PDF.';return;}
        target.addEventListener('load',()=>{try{target.focus();target.print();}catch(_){}},{once:true});target.location.href=url;
        status.textContent='Le PDF est ouvert. L’icône Imprimer de son lecteur reste disponible.';
      });
      const sheet=doc.querySelector('.siga-print-sheet'),canvas=doc.querySelector('.siga-print-canvas'),label=bar.querySelector('[data-pdf-zoom-label]');let zoom=1;
      const setZoom=value=>{zoom=Math.max(.25,Math.min(2,value));sheet.style.setProperty('--print-zoom',String(zoom));label.textContent=Math.round(zoom*100)+' %';};
      bar.querySelector('[data-pdf-zoom-out]').addEventListener('click',()=>setZoom(zoom-.1));bar.querySelector('[data-pdf-zoom-in]').addEventListener('click',()=>setZoom(zoom+.1));
      bar.querySelector('[data-pdf-fit]').addEventListener('click',()=>setZoom((canvas.clientWidth-32)/(options.orientation==='landscape'?297:210)*25.4/96));
      popup.addEventListener('pagehide',()=>popup.URL.revokeObjectURL(url),{once:true});
    }
    const footerText=options=>[options.footer||'Édition locale de démonstration · SIGA / DANTIC',...(options.documentSeal?['OID '+options.documentSeal.oid,'SHA-256 '+options.documentSeal.sha256,'Sceau technique local · Clé non certifiée par une autorité institutionnelle']:[])].join('\n');
    function branding(options={}){
      const control=options.documentSeal?`<a class="siga-document-qr" href="${escape(options.documentSeal.url)}"><img src="${escape(options.documentSeal.qrDataURL)}" alt="QR de contrôle du sceau technique"><span>CONTRÔLE SIGA</span></a>`:'<small>SIGA<br>GESTION ADMINISTRATIVE</small>';
      return `<div class="siga-document-watermark" aria-hidden="true"><img src="${escape(asset('assets/emblem-rdc.jpg'))}" alt=""></div><header class="siga-document-letterhead"><img src="${escape(asset('assets/emblem-rdc.jpg'))}" alt="Emblème de la République démocratique du Congo"><div><strong>RÉPUBLIQUE DÉMOCRATIQUE DU CONGO</strong><span>PRÉSIDENCE DE LA RÉPUBLIQUE · SECRÉTARIAT GÉNÉRAL</span><b>DANTIC</b></div>${control}</header><footer class="siga-document-footer"><span>${escape(footerText(options))}</span><span>${escape(options.reference||'JUSTICE · PAIX · TRAVAIL')}</span></footer>`;
    }
    function documentHTML(options={}){
      const orientation=options.orientation==='landscape'?'landscape':'portrait';
      const readyScript=(options.autoPrint===false&&!options.binaryPDF)?'':`<script>(()=>{let printed=false;async function ready(){if(printed)return;printed=true;try{if(document.fonts)await Promise.all([document.fonts.load('400 11pt SIGADocument'),document.fonts.load('700 11pt SIGADocument'),document.fonts.ready]);await Promise.all([...document.images].map(image=>image.decode?image.decode().catch(()=>{}):Promise.resolve()));if(window.__SIGA_PDF_PROMISE__){const result=await window.__SIGA_PDF_PROMISE__;window.__SIGA_ATTACH_PDF__?.(result);}}catch(_){if(window.__SIGA_PDF_PROMISE__)return;}await new Promise(resolve=>setTimeout(resolve,100));window.__SIGA_PRINT_READY__=true;if(!window.__SIGA_PDF_PROMISE__)window.print();}if(document.readyState==='complete')ready();else addEventListener('load',ready,{once:true});})();<\/script>`;
      const heading=options.omitTitle?'':`<div class="siga-document-title"><h1>${escape(options.title||'Document SIGA')}</h1>${options.reference?`<span>${escape(options.reference)}</span>`:''}</div>${options.subtitle?`<p class="siga-document-subtitle">${escape(options.subtitle)}</p>`:''}`;
      const brand=branding(options),watermark=brand.slice(0,brand.indexOf('<header')),header=brand.slice(brand.indexOf('<header'),brand.indexOf('<footer')),footer=brand.slice(brand.indexOf('<footer'));
      const config={orientation,logo:asset('assets/print-emblem.svg'),footer:footerText(options),reference:options.reference||'',qrDataURL:options.documentSeal?.qrDataURL||''};
      const metadata=options.documentSeal?Object.fromEntries(['token','url','uuid','oid','sha256','issuedAt','keyFingerprint','type'].map(key=>[key,options.documentSeal[key]])):null;
      const setup='<script>window.__SIGA_DOCUMENT_SEAL__='+JSON.stringify(metadata).replace(/</g,'\\u003c')+';('+configureMargins.toString()+')(document,'+JSON.stringify(config).replace(/</g,'\\u003c')+');<\/script>';
      const toolbar=options.binaryPDF?`<nav class="siga-pdf-toolbar" data-pdf-toolbar aria-label="Actions du document PDF"><div class="siga-pdf-description"><strong>${escape(options.title||'Document SIGA')}</strong><span role="status" data-pdf-status>Composition du fichier PDF…</span></div><div class="siga-pdf-actions"><a class="siga-pdf-primary" data-pdf-download data-pdf-pending aria-disabled="true">Télécharger PDF</a><a data-pdf-open data-pdf-pending aria-disabled="true" target="_blank" rel="noopener">Ouvrir PDF</a><button type="button" data-pdf-print data-pdf-pending disabled>Imprimer le PDF</button></div><div class="siga-pdf-zoom" aria-label="Zoom de l’aperçu"><button type="button" data-pdf-zoom-out data-pdf-pending disabled aria-label="Réduire le zoom">−</button><output data-pdf-zoom-label>100 %</output><button type="button" data-pdf-zoom-in data-pdf-pending disabled aria-label="Augmenter le zoom">+</button><button type="button" data-pdf-fit data-pdf-pending disabled>Adapter l’aperçu</button></div></nav>`:'';
      return `<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="color-scheme" content="light"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${escape(options.title||'Document SIGA')}</title><link rel="stylesheet" href="${escape(asset('assets/print-documents.css'))}"><style>@page{size:A4 ${orientation};margin:12mm 17mm 16mm}${String(options.extraCSS||'')}</style>${setup}</head><body class="siga-document ${orientation}">${toolbar}<div class="siga-print-canvas" role="region" aria-label="Aperçu A4 du document" tabindex="0"><article class="siga-print-sheet"><img src="${escape(config.logo)}" alt="" hidden>${watermark}${header}<main class="siga-document-content">${options.kicker?`<p class="siga-document-kicker">${escape(options.kicker)}</p>`:''}${heading}${String(options.body||'')}</main>${footer}</article></div>${readyScript}</body></html>`;
    }
    function open(options={}){
      const popup=env.openWindow?.();if(!popup)return null;
      const write=html=>{popup.document.open?.();popup.document.write(html);popup.document.close();};
      const produce=final=>{
        if(!env.pdfGenerator){write(documentHTML(final));return Promise.resolve(true);}
        popup.__SIGA_PDF_PROMISE__=Promise.resolve().then(()=>env.pdfGenerator(final));
        popup.__SIGA_ATTACH_PDF__=result=>attachPDFViewer(popup,result,final);
        write(documentHTML({...final,binaryPDF:true}));return popup.__SIGA_PDF_PROMISE__.then(()=>true);
      };
      const failure=error=>{if(!popup.closed){write(documentHTML({title:'Document non produit',autoPrint:false,body:'<p role="alert">Le document PDF n’a pas pu être composé. Vérifiez les ressources locales et le stockage autorisé, puis réessayez. Aucun document incomplet n’a été imprimé.</p>'}));popup.__SIGA_DOCUMENT_ERROR__=true;}env.onError?.(error);return false;};
      if(options.seal===false||!env.sealIssuer){popup.__SIGA_DOCUMENT_PROMISE__=produce(options).catch(failure);return popup;}
      // Keep the popup in the original click gesture; never print an incomplete seal.
      const snapshot={...options};
      write(documentHTML({title:'Préparation du document',autoPrint:false,body:'<p role="status">Création du QR de contrôle et du sceau technique…</p>'}));
      popup.__SIGA_DOCUMENT_PROMISE__=Promise.resolve().then(()=>env.sealIssuer(snapshot)).then(seal=>{
        if(!seal?.oid||!seal?.sha256||!seal?.qrDataURL||!seal?.token)throw Error('Le sceau technique est incomplet.');
        if(popup.closed)return false;
        return produce({...snapshot,documentSeal:seal});
      }).catch(failure);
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
  else {const script=root.document.currentScript?.src||new URL('assets/print-kit.js',root.document.baseURI).href,base=new URL('../',script);root.SigaPrint=createPrintKit({assetURL:path=>new URL(path,base).href,openWindow:()=>root.open('','_blank'),pdfGenerator:options=>{if(!root.SigaPDF)throw Error('Moteur PDF local indisponible.');return root.SigaPDF.generate(options);},sealIssuer:options=>{if(!root.SigaDocumentSeal)throw Error('Moteur de contrôle indisponible.');return root.SigaDocumentSeal.issue({type:options.sealType,title:options.title||'Document SIGA',reference:options.reference||'',orientation:options.orientation==='landscape'?'landscape':'portrait',body:String(options.body||'')});},onError:()=>{if(typeof root.toast==='function')root.toast('Le fichier PDF n’a pas pu être créé. Vérifiez le chargement complet de SIGA, puis réessayez.','error');}});}
})(typeof window!=='undefined'?window:globalThis);
