/* Real, local PDF composition. Dimensions are points on A4, never screen pixels. */
(function(root){
  'use strict';
  const CONTENT=typeof module==='object'&&module.exports?require('./print-content.js'):root.SigaPrintContent;
  const MM=72/25.4,LEFT=17*MM,TOP=112,BOTTOM=60;
  const base64=bytes=>{if(typeof Buffer!=='undefined')return Buffer.from(bytes).toString('base64');let value='';for(let i=0;i<bytes.length;i+=32768)value+=String.fromCharCode(...bytes.subarray(i,i+32768));return btoa(value);};
  async function fetchLocalBytes(fetcher,url,timeout=20000){
    const controller=typeof root.AbortController==='function'?new root.AbortController():null;let timer;
    const deadline=new Promise((_,reject)=>{timer=setTimeout(()=>{controller?.abort();reject(Error('Le chargement d’une ressource locale du PDF a dépassé le délai prévu.'));},timeout);});
    const request=Promise.resolve().then(()=>fetcher(url,{cache:'force-cache',...(controller?{signal:controller.signal}:{})})).then(response=>{if(!response.ok)throw Error('Une ressource locale du PDF n’est pas disponible.');return response.arrayBuffer();});
    return Promise.race([request,deadline]).finally(()=>clearTimeout(timer));
  }
  async function rasterizeQR(url){
    if(!root.qrcodegen?.QrCode||(!root.document&&!root.OffscreenCanvas))return null;
    const qr=root.qrcodegen.QrCode.encodeText(url,root.qrcodegen.QrCode.Ecc.MEDIUM),scale=6,size=(qr.size+8)*scale;
    const canvas=root.document?root.document.createElement('canvas'):new root.OffscreenCanvas(size,size);canvas.width=size;canvas.height=size;
    const context=canvas.getContext('2d');context.fillStyle='#fff';context.fillRect(0,0,size,size);context.fillStyle='#000';
    for(let y=0;y<qr.size;y++)for(let x=0;x<qr.size;x++)if(qr.getModule(x,y))context.fillRect((x+4)*scale,(y+4)*scale,scale,scale);
    if(canvas.toDataURL)return canvas.toDataURL('image/png');return'data:image/png;base64,'+base64(new Uint8Array(await(await canvas.convertToBlob({type:'image/png'})).arrayBuffer()));
  }
  function safeSVG(value){
    if(typeof value!=='string'||value.length>1500000||!/^\s*<svg\b/i.test(value)||/<\s*(script|foreignObject|iframe|image|use)\b|\bon\w+\s*=|\b(?:href|src)\s*=|url\s*\(/i.test(value))throw Error('Une illustration SVG ne peut pas être incorporée en toute sécurité.');
    return value.replace(/font-family\s*=\s*(["']).*?\1/gi,'font-family="SIGADocument"');
  }
  function createPDFRenderer(env){
    const pdfMake=env.pdfMake,asset=env.assetURL;
    if(!pdfMake?.createPdf||!CONTENT)throw Error('Le moteur PDF local est indisponible.');
    let prepared;
    const load=async path=>new Uint8Array(await env.loadBytes(asset(path)));
    function prepare(){
      return prepared||=(async()=>{
        const [regular,bold,emblem]=await Promise.all([load('assets/fonts/v9-source-sans-3-400.ttf'),load('assets/fonts/v9-source-sans-3-700.ttf'),load('assets/emblem-rdc.jpg')]);
        pdfMake.addVirtualFileSystem({'SIGA-Regular.ttf':base64(regular),'SIGA-Bold.ttf':base64(bold)});
        pdfMake.addFonts({SIGADocument:{normal:'SIGA-Regular.ttf',bold:'SIGA-Bold.ttf',italics:'SIGA-Regular.ttf',bolditalics:'SIGA-Bold.ttf'}});
        pdfMake.setUrlAccessPolicy?.(()=>false); // No URL in a print body can trigger a PDF-engine request.
        return{emblem:'data:image/jpeg;base64,'+base64(emblem)};
      })().catch(error=>{prepared=null;throw error;});
    }
    async function imagesFor(tree){
      const sources=new Set();
      function visit(node){if(node.text!==undefined)return;const a=node.attrs||{};if(Object.hasOwn(a,'hidden')||a['aria-hidden']==='true'||/display\s*:\s*none|visibility\s*:\s*hidden/i.test(a.style||'')||['script','style','template','form','input','textarea','select','button'].includes(node.tag))return;if(node.tag==='img'&&a.src)sources.add(a.src);for(const child of node.children||[])visit(child);}
      visit(tree);const images={};
      for(const source of sources){
        if(/^data:image\/(png|jpe?g);base64,/i.test(source)){images[source]=source;continue;}
        if(/^data:image\/webp;base64,/i.test(source)){if(!env.convertImage)throw Error('Cette image WebP ne peut pas être incorporée dans ce navigateur.');const raw=source.split(',')[1],bytes=typeof Buffer!=='undefined'?new Uint8Array(Buffer.from(raw,'base64')):Uint8Array.from(atob(raw),c=>c.charCodeAt(0));images[source]=await env.convertImage(bytes,'image/webp');continue;}
        if(/^data:image\/svg\+xml[;,]/i.test(source)){const comma=source.indexOf(','),part=source.slice(comma+1);images[source]={svg:safeSVG(source.slice(0,comma).includes(';base64')?typeof Buffer!=='undefined'?Buffer.from(part,'base64').toString('utf8'):atob(part):decodeURIComponent(part))};continue;}
        const url=new URL(source,asset('')),base=new URL(asset(''));
        if(url.origin!==base.origin||(!url.pathname.startsWith(base.pathname+'assets/')&&url.protocol!=='blob:')||!(/\.(png|jpe?g|webp)$/i.test(url.pathname)||url.protocol==='blob:'))throw Error('Une image externe du document doit être incorporée avant l’export PDF.');
        const bytes=new Uint8Array(await env.loadBytes(url.href));
        if(/\.webp$/i.test(url.pathname)){if(!env.convertImage)throw Error('Cette image WebP ne peut pas être incorporée dans ce navigateur.');images[source]=await env.convertImage(bytes,'image/webp');}
        else images[source]='data:image/'+(/\.png$/i.test(url.pathname)?'png':'jpeg')+';base64,'+base64(bytes);
      }
      return images;
    }
    function definition(options,content,assets){
      const landscape=options.orientation==='landscape',pageWidth=landscape?841.89:595.28,bodyWidth=pageWidth-LEFT*2,seal=options.documentSeal;
      const qrPNG=/^data:image\/png;base64,/i.test(seal?.qrPNG||'')?seal.qrPNG:null;
      let qr='';if(seal){if(!seal.oid||!seal.sha256||!seal.url)throw Error('Le sceau du PDF est incomplet.');if(!qrPNG)qr=safeSVG(seal.qrSvg||decodeURIComponent(String(seal.qrDataURL||'').split(',').slice(1).join(',')));}
      const heading=[];
      if(options.kicker)heading.push({text:String(options.kicker).toUpperCase(),fontSize:8,color:'#8b4b58',characterSpacing:1,margin:[0,0,0,5]});
      if(!options.omitTitle){heading.push({text:options.title||'Document SIGA',fontSize:20,bold:true,margin:[0,0,0,8],headlineLevel:1});if(options.subtitle)heading.push({text:String(options.subtitle),fontSize:10,color:'#536172',margin:[0,0,0,10]});}
      const footer=options.footer||'Édition locale de démonstration · SIGA / DANTIC';
      const date=new Date(seal?.issuedAt||options.createdAt||env.now?.()||Date.now());
      return{
        pageSize:'A4',pageOrientation:landscape?'landscape':'portrait',pageMargins:[LEFT,TOP,LEFT,BOTTOM],
        defaultStyle:{font:'SIGADocument',fontSize:10.5,lineHeight:1,color:'#1c2938'},
        info:{title:String(options.title||'Document SIGA'),author:'SIGA / DANTIC',subject:String(options.reference||''),creator:'SIGA — moteur PDF local',creationDate:date,modDate:date},
        images:{'rdc-emblem':assets.emblem,...(qrPNG?{'document-qr':qrPNG}:{})},
        background:(_page,size)=>({image:'rdc-emblem',width:115*MM,opacity:.045,absolutePosition:{x:(size.width-115*MM)/2,y:(size.height-115*MM)/2}}),
        header:(_page,_count,size)=>({margin:[LEFT,2,LEFT,0],stack:[{
          columns:[{image:'rdc-emblem',width:20*MM,height:20*MM,margin:[0,17,0,0]},{stack:[{text:'RÉPUBLIQUE DÉMOCRATIQUE DU CONGO',bold:true},{text:'PRÉSIDENCE DE LA RÉPUBLIQUE · SECRÉTARIAT GÉNÉRAL',bold:true},{text:'DANTIC',bold:true}],fontSize:8.5,lineHeight:1.35,margin:[0,22,0,0],width:'*'},seal?{width:32*MM,stack:[{...(qrPNG?{image:'document-qr'}:{svg:qr}),width:32*MM,height:32*MM},{text:'CONTRÔLE SIGA',fontSize:5.5,alignment:'right',link:seal.url}]}:{text:'SIGA\nGESTION\nADMINISTRATIVE',width:32*MM,fontSize:7,bold:true,alignment:'right',margin:[0,27,0,0]}],columnGap:10
        },{absolutePosition:{x:LEFT,y:101},canvas:[{type:'line',x1:0,y1:3,x2:(size.width-LEFT*2)/3,y2:3,lineWidth:.6,lineColor:'#426e98'},{type:'line',x1:(size.width-LEFT*2)/3,y1:3,x2:(size.width-LEFT*2)*2/3,y2:3,lineWidth:.6,lineColor:'#b69b55'},{type:'line',x1:(size.width-LEFT*2)*2/3,y1:3,x2:size.width-LEFT*2,y2:3,lineWidth:.6,lineColor:'#a04d5c'}]}]}),
        footer:(page,count)=>({margin:[LEFT,5,LEFT,0],columns:[{width:Math.max(180,bodyWidth-150),stack:[{text:footer},...(seal?[{text:'OID '+seal.oid},{text:'SHA-256 '+seal.sha256},{text:'Sceau technique local · Clé non certifiée par une autorité institutionnelle'}]:[])],fontSize:6.6,lineHeight:1.2,fontFeatures:['-liga'],color:'#536172'},{width:140,stack:[{text:String(options.reference||'')},{text:page+' / '+count,margin:[0,2,0,0]}],fontSize:6.6,alignment:'right',color:'#536172'}],columnGap:10}),
        content:[...heading,...content],
        pageBreakBefore:(node,container)=>node.headlineLevel===1&&container.getFollowingNodesOnPage().length===0,
        compress:true
      };
    }
    async function generate(options={}){
      if(options.documentSeal&&env.rasterizeQR&&!options.documentSeal.qrPNG){const png=await env.rasterizeQR(options.documentSeal.url);if(png)options={...options,documentSeal:{...options.documentSeal,qrPNG:png}};}
      const assets=await prepare(),tree=CONTENT.parseHTML(String(options.body||'')),images=await imagesFor(tree),converted=CONTENT.convertHTML(tree,{...options,images});
      const dd=definition(options,converted.content,assets),document=pdfMake.createPdf(dd);
      let timer;const result=await Promise.race([document.getBuffer(),new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('La composition du PDF a dépassé le délai autorisé.')),45000);})]).finally(()=>clearTimeout(timer));
      const bytes=new Uint8Array(result);
      if(bytes.length<500||String.fromCharCode(...bytes.subarray(0,5))!=='%PDF-')throw Error('Le fichier PDF produit n’est pas valide.');
      return{bytes,blob:new Blob([bytes],{type:'application/pdf'}),document,stats:converted.stats,definition:dd};
    }
    return Object.freeze({generate,prepare,definition});
  }
  function createWorkerRenderer(env){
    let queue=Promise.resolve();
    function generate(options){
      const task=queue.then(async()=>{
        if(options.documentSeal&&env.rasterizeQR&&!options.documentSeal.qrPNG){const png=await env.rasterizeQR(options.documentSeal.url);if(png)options={...options,documentSeal:{...options.documentSeal,qrPNG:png}};}
        if(!env.Worker)return env.fallback.generate(options);
        return new Promise((resolve,reject)=>{
          let worker,timer,settled=false;
          const finish=(error,value)=>{if(settled)return;settled=true;clearTimeout(timer);worker?.terminate();error?reject(error):resolve(value);};
          try{
            worker=new env.Worker(env.workerURL);
            timer=setTimeout(()=>finish(Error('Le PDF n’a pas pu être terminé dans le délai prévu. Réessayez avec une seule division.')),180000);
            worker.onmessage=event=>{try{if(event.data?.ok){const bytes=new Uint8Array(event.data.buffer);if(bytes.length<500||String.fromCharCode(...bytes.subarray(0,5))!=='%PDF-')throw Error('Le moteur local n’a pas renvoyé un PDF complet.');finish(null,{bytes,blob:new Blob([bytes],{type:'application/pdf'}),stats:event.data.stats});}else finish(Error(event.data?.message||'La composition locale du PDF a échoué.'));}catch(error){finish(error);}};
            worker.onerror=()=>finish(Error('Le moteur local du PDF ne peut pas être chargé. Rouvrez SIGA après son chargement complet.'));
            const snapshot={};for(const key of ['title','body','orientation','reference','footer','kicker','subtitle','omitTitle','seal','createdAt'])if(options[key]!==undefined)snapshot[key]=options[key];
            if(options.documentSeal)snapshot.documentSeal=Object.fromEntries(['oid','sha256','url','qrSvg','qrDataURL','qrPNG','issuedAt','token','uuid','keyFingerprint','type'].map(key=>[key,options.documentSeal[key]]));
            worker.postMessage(snapshot);
          }catch(error){
            if(!worker&&['SecurityError','NotSupportedError'].includes(error?.name)&&env.fallback){settled=true;clearTimeout(timer);Promise.resolve().then(()=>env.fallback.generate(options)).then(resolve,reject);}
            else finish(error);
          }
        });
      });
      queue=task.then(()=>undefined,()=>undefined);return task;
    }
    return Object.freeze({generate,prepare:()=>Promise.resolve()});
  }
  const api={createPDFRenderer,createWorkerRenderer,safeSVG,fetchLocalBytes,rasterizeQR};
  if(typeof module==='object'&&module.exports)module.exports=api;
  else{
    root.SigaPDFModule=Object.freeze(api);if(!root.document)return;
    const script=root.document.currentScript?.src||new URL('assets/print-pdf.js',root.document.baseURI).href,base=new URL('../',script);
    const fallback=createPDFRenderer({pdfMake:root.pdfMake,assetURL:path=>new URL(path,base).href,loadBytes:url=>fetchLocalBytes(root.fetch.bind(root),url),convertImage:async(bytes,mime)=>{const image=await createImageBitmap(new Blob([bytes],{type:mime})),canvas=root.document.createElement('canvas');canvas.width=image.width;canvas.height=image.height;canvas.getContext('2d').drawImage(image,0,0);image.close();return canvas.toDataURL('image/png');}});
    root.SigaPDF=createWorkerRenderer({Worker:root.Worker,workerURL:new URL('assets/print-pdf-worker.js',base).href,fallback,rasterizeQR});
  }
})(typeof window!=='undefined'?window:globalThis);
