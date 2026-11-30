const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');
const directory = path.resolve(__dirname, '../assets/icons');
fs.mkdirSync(directory, { recursive: true });
// Code-native Palatin mark: an envelope and a P seal, distinct from other apps.
const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><rect width="512" height="512" rx="110" fill="#0b0f14"/><rect x="40" y="40" width="432" height="432" rx="102" fill="#1a222d"/><rect x="61" y="61" width="390" height="390" rx="83" fill="none" stroke="#caa45e" stroke-width="2" opacity=".65"/><rect x="120" y="180" width="272" height="178" rx="22" fill="#fff8ec"/><path d="M124 191L256 286L388 191" fill="none" stroke="#1a222d" stroke-width="14" stroke-linecap="round" stroke-linejoin="round"/><path d="M131 345L211 270M381 345L301 270" fill="none" stroke="#caa45e" stroke-width="7" stroke-linecap="round"/><circle cx="256" cy="164" r="52" fill="#0b0f14" stroke="#dfc084" stroke-width="6"/><g fill="none" stroke="#dfc084" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"><path d="M243 185V143H258C280 143 280 171 258 171H243"/></g><rect x="216" y="404" width="80" height="6" rx="3" fill="#dfc084"/></svg>`;
fs.writeFileSync(path.join(directory, 'courier-rony.svg'), svg + '\n');
const hex = color => color.match(/\w\w/g).map(x => parseInt(x, 16));
const colors = { background:hex('0b0f14'), panel:hex('1a222d'), gold:hex('caa45e'), light:hex('fff8ec'), bright:hex('dfc084') };
const distanceToLine = (x,y,a,b) => {const dx=b[0]-a[0],dy=b[1]-a[1],u=Math.max(0,Math.min(1,((x-a[0])*dx+(y-a[1])*dy)/(dx*dx+dy*dy)));return Math.hypot(x-a[0]-u*dx,y-a[1]-u*dy)};
function rounded(x,y,l,t,w,h,r) {const dx=Math.max(l+r-x,0,x-(l+w-r)),dy=Math.max(t+r-y,0,y-(t+h-r));return dx*dx+dy*dy<=r*r&&x>=l&&x<=l+w&&y>=t&&y<=t+h}
const line = (color,width,points) => ({ color, hit:(x,y)=>points.slice(1).some((b,i)=>distanceToLine(x,y,points[i],b)<=width/2) });
const layers = [
 {color:colors.panel,hit:(x,y)=>rounded(x,y,40,40,432,432,102)},
 {color:colors.gold,hit:(x,y)=>rounded(x,y,60,60,392,392,84)&&!rounded(x,y,62,62,388,388,82)},
 {color:colors.light,hit:(x,y)=>rounded(x,y,120,180,272,178,22)},
 line(colors.panel,14,[[124,191],[256,286],[388,191]]),
 line(colors.gold,7,[[131,345],[211,270]]),line(colors.gold,7,[[381,345],[301,270]]),
 {color:colors.bright,hit:(x,y)=>Math.hypot(x-256,y-164)<=55},
 {color:colors.background,hit:(x,y)=>Math.hypot(x-256,y-164)<=49},
 line(colors.bright,6,[[243,185],[243,143],[258,143],[269,147],[274,153],[274,161],[269,168],[258,171],[243,171]]),
 {color:colors.bright,hit:(x,y)=>rounded(x,y,216,404,80,6,3)}
];
const table=Array.from({length:256},(_,n)=>{let c=n;for(let k=0;k<8;k++)c=c&1?0xedb88320^(c>>>1):c>>>1;return c>>>0});
function crc(data){let c=0xffffffff;for(const b of data)c=table[(c^b)&255]^(c>>>8);return(c^0xffffffff)>>>0}
function chunk(type,data){const name=Buffer.from(type),length=Buffer.alloc(4),check=Buffer.alloc(4);length.writeUInt32BE(data.length);check.writeUInt32BE(crc(Buffer.concat([name,data])));return Buffer.concat([length,name,data,check])}
function png(size,maskable=false){const stride=size*4+1,data=Buffer.alloc(stride*size);for(let py=0;py<size;py++){data[py*stride]=0;for(let px=0;px<size;px++){const sum=[0,0,0,0];for(const oy of [.25,.75])for(const ox of [.25,.75]){const x=(px+ox)*512/size,y=(py+oy)*512/size;let color=colors.background;let alpha=maskable||rounded(x,y,0,0,512,512,110)?255:0;for(const layer of layers)if(layer.hit(x,y))color=layer.color;for(let i=0;i<3;i++)sum[i]+=color[i];sum[3]+=alpha}const offset=py*stride+1+px*4;for(let i=0;i<4;i++)data[offset+i]=Math.round(sum[i]/4)}}const header=Buffer.alloc(13);header.writeUInt32BE(size,0);header.writeUInt32BE(size,4);header[8]=8;header[9]=6;return Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),chunk('IHDR',header),chunk('IDAT',zlib.deflateSync(data)),chunk('IEND',Buffer.alloc(0))])}
for(const [name,size,maskable] of [['icon-192.png',192,false],['icon-512.png',512,false],['maskable-512.png',512,true],['apple-touch-icon.png',180,true]])fs.writeFileSync(path.join(directory,name),png(size,maskable));
console.log('Icônes Palatin générées : SVG, 180, 192 et 512 px.');
