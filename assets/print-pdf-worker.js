/* One local composition per worker; termination releases fonts and document data. */
importScripts('vendor/pdfmake-0.3.15.min.js','print-content.js','print-pdf.js');
const sigaPDFBase=new URL('../',self.location.href);
const sigaWorkerPDF=SigaPDFModule.createPDFRenderer({
  pdfMake:self.pdfMake,
  assetURL:path=>new URL(path,sigaPDFBase).href,
  loadBytes:async url=>{
    const resource=new URL(url);
    if(resource.origin!==sigaPDFBase.origin||!resource.pathname.startsWith(sigaPDFBase.pathname+'assets/'))throw Error('Une ressource externe ne peut pas être chargée pour ce PDF.');
    return SigaPDFModule.fetchLocalBytes(self.fetch.bind(self),resource.href);
  },
  convertImage:async(bytes,mime)=>{
    const image=await createImageBitmap(new Blob([bytes],{type:mime})),canvas=new OffscreenCanvas(image.width,image.height);canvas.getContext('2d').drawImage(image,0,0);image.close();
    const png=new Uint8Array(await(await canvas.convertToBlob({type:'image/png'})).arrayBuffer());let binary='';for(let i=0;i<png.length;i+=32768)binary+=String.fromCharCode(...png.subarray(i,i+32768));return'data:image/png;base64,'+btoa(binary);
  }
});
self.onmessage=async event=>{
  try{const result=await sigaWorkerPDF.generate(event.data);self.postMessage({ok:true,buffer:result.bytes.buffer,stats:result.stats},[result.bytes.buffer]);}
  catch(error){self.postMessage({ok:false,message:error?.message||'La composition locale du PDF a échoué.'});}
};
