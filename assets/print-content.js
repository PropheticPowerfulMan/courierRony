/* The document body is converted directly, never a screenshot of the application.
 * This deliberately small HTML subset belongs to SIGA's own print renderers. */
(function(root){
  'use strict';
  const MM=72/25.4;
  const entities={amp:'&',lt:'<',gt:'>',quot:'"',apos:"'",nbsp:'\u00a0',ensp:'\u2002',emsp:'\u2003',ndash:'–',mdash:'—',hellip:'…',bull:'•',deg:'°',times:'×',copy:'©',eacute:'é',egrave:'è',ecirc:'ê',agrave:'à',acirc:'â',ccedil:'ç',ugrave:'ù',ucirc:'û',icirc:'î',iuml:'ï',ocirc:'ô',oelig:'œ'};
  function decode(value){return String(value||'').replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi,(match,name)=>{if(name[0]==='#'){const number=parseInt(name.slice(name[1].toLowerCase()==='x'?2:1),name[1].toLowerCase()==='x'?16:10);return number>0&&number<=0x10ffff?String.fromCodePoint(number):'�';}return entities[name]??match;});}
  function parseHTML(html){
    if(typeof html!=='string'||html.length>5000000)throw Error('Le corps du document est invalide ou trop volumineux.');
    const document={tag:'root',attrs:{},children:[]},stack=[document],voids=new Set(['br','hr','img','input','meta','link','wbr','source']);
    const tokens=html.match(/<!--[\s\S]*?-->|<![^>]*>|<\/?[a-z][a-z0-9:-]*\b(?:[^>"']|"[^"]*"|'[^']*')*>|[^<]+|</gi)||[];
    for(const token of tokens){
      if(/^<!/.test(token))continue;
      if(/^<\//.test(token)){const tag=token.match(/^<\/\s*([^\s>]+)/)?.[1].toLowerCase();for(let i=stack.length-1;i>0;i--)if(stack[i].tag===tag){stack.length=i;break;}continue;}
      if(token[0]!=='<'||token==='<'){stack.at(-1).children.push({text:decode(token)});continue;}
      const match=token.match(/^<([a-z][a-z0-9:-]*)\b([\s\S]*?)\/?\s*>$/i);if(!match)continue;
      const node={tag:match[1].toLowerCase(),attrs:{},children:[]};
      const attribute=/([^\s=<>/"']+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+)))?/g;let found;
      while((found=attribute.exec(match[2])))node.attrs[found[1].toLowerCase()]=decode(found[2]??found[3]??found[4]??'');
      stack.at(-1).children.push(node);if(!voids.has(node.tag)&&!token.endsWith('/>'))stack.push(node);
    }
    return document;
  }
  const hasClass=(node,name)=>(node.attrs?.class||'').split(/\s+/).includes(name);
  const style=node=>Object.fromEntries(String(node.attrs?.style||'').split(';').map(part=>{const i=part.indexOf(':');return i<0?[]:[part.slice(0,i).trim().toLowerCase(),part.slice(i+1).trim()];}).filter(pair=>pair.length===2));
  const hidden=node=>['script','style','template','form','input','textarea','select','button','noscript'].includes(node.tag)||Object.hasOwn(node.attrs||{},'hidden')||node.attrs?.['aria-hidden']==='true'||/^(none)$/i.test(style(node).display||'')||/^hidden$/i.test(style(node).visibility||'');
  function plain(node){if(node.text!==undefined)return node.text;if(hidden(node))return '';if(node.tag==='br')return '\n';return(node.children||[]).map(plain).join('');}
  function length(value,fallback=0){const match=String(value??'').trim().match(/^(-?\d+(?:\.\d+)?)\s*(pt|px|mm|cm|in)?$/i);if(!match)return fallback;return Number(match[1])*({pt:1,px:.75,mm:MM,cm:MM*10,in:72}[match[2]?.toLowerCase()||'px']);}
  function color(value){if(/^#[\da-f]{3}(?:[\da-f]{3})?$/i.test(value||''))return value;const rgb=String(value||'').match(/^rgb\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*\)$/i);return rgb?'#'+rgb.slice(1).map(n=>Math.min(255,Number(n)).toString(16).padStart(2,'0')).join(''):undefined;}
  function attrs(node){
    const css=style(node),result={};if(color(css.color))result.color=color(css.color);
    if(/bold|[6-9]00/i.test(css['font-weight']||''))result.bold=true;else if(/normal|[1-5]00/i.test(css['font-weight']||''))result.bold=false;
    if(/italic/i.test(css['font-style']||''))result.italics=true;if(/underline/.test(css['text-decoration']||''))result.decoration='underline';if(/line-through/.test(css['text-decoration']||''))result.decoration='lineThrough';
    if(/^(left|center|right|justify)$/.test(css['text-align']||node.attrs?.align||''))result.alignment=css['text-align']||node.attrs.align;
    const font=css['font-size']||css.font?.match(/\d+(?:\.\d+)?(?:pt|px)/)?.[0];if(font)result.fontSize=Math.max(6,Math.min(36,length(font,10.5)));return result;
  }
  function cleanText(value){return value.replace(/[\t\r\n ]+/g,' ');}
  function svgMarkup(node){
    const names={svg:'svg',g:'g',path:'path',rect:'rect',circle:'circle',ellipse:'ellipse',line:'line',polyline:'polyline',polygon:'polygon',text:'text',tspan:'tspan',defs:'defs',clippath:'clipPath'};
    const attributes=new Set('xmlns viewbox x y x1 y1 x2 y2 width height d fill stroke stroke-width opacity fill-opacity stroke-opacity transform font-size font-family text-anchor dominant-baseline points r rx ry cx cy'.split(' '));
    const quote=value=>String(value).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/"/g,'&quot;');
    function serialize(part){if(part.text!==undefined)return quote(part.text);if(!names[part.tag])throw Error('Une illustration du document contient un élément SVG non pris en charge.');const values=[];for(const [key,value]of Object.entries(part.attrs||{})){if(/^on/i.test(key)||/url\s*\(|javascript:|https?:/i.test(value)&&key!=='xmlns')throw Error('Une illustration du document contient une référence externe.');if(attributes.has(key))values.push((key==='viewbox'?'viewBox':key)+'="'+quote(key==='font-family'?'SIGADocument':value)+'"');}return'<'+names[part.tag]+(values.length?' '+values.join(' '):'')+'>'+part.children.map(serialize).join('')+'</'+names[part.tag]+'>';}
    return serialize(node);
  }
  function inline(node,inherited={}){
    if(node.text!==undefined)return[{text:cleanText(node.text),...inherited}];if(hidden(node))return[];
    if(node.tag==='br')return[{text:'\n',...inherited}];
    const next={...inherited,...attrs(node)};
    if(['b','strong','th'].includes(node.tag))next.bold=true;if(['em','i'].includes(node.tag))next.italics=true;if(node.tag==='u')next.decoration='underline';
    if(['small','sup','sub'].includes(node.tag))next.fontSize=node.tag==='small'?8:6.5;if(node.tag==='small')next.sigaSmall=true;
    if(hasClass(node,'sg')){next.fontSize=17;next.sigaSignature=true;}
    if(node.tag==='a'&&/^(https?:|mailto:)/i.test(node.attrs.href||''))next.link=node.attrs.href;
    return(node.children||[]).flatMap(child=>inline(child,next));
  }
  // pdfmake multiplies the font's natural ascent/descent, rather than CSS font-size.
  // Source Sans 3 at factor 1 already has approximately 1.25 CSS line spacing.
  function textNode(runs,extra={}){if(!runs.some(run=>String(run.text||'').trim()))return null;return{text:runs,lineHeight:1,margin:[0,0,0,6],...extra};}
  function convertHTML(html,options={}){
    const tree=typeof html==='string'?parseHTML(html):html;
    const pageWidth=options.orientation==='landscape'?841.89:595.28,width=pageWidth-34*MM,letter=options.seal===false||options.letter===true;
    const stats={tables:0,rows:0,images:0,textCharacters:0};let seenPage=false;
    const identity=options.images||{};
    function formatInline(node){return inline(node).map(run=>{const value={...run};if(letter)value.fontSize=value.sigaSignature?17:value.sigaSmall?8.5:10.5;delete value.sigaSignature;delete value.sigaSmall;return value;});}
    function image(node){
      const source=node.attrs.src||'',resolved=identity[source]||source;
      if(resolved?.svg){stats.images++;return{svg:resolved.svg,fit:[Math.min(width,length(style(node).width||node.attrs.width,150)),length(style(node).height||node.attrs.height,180)],margin:[0,2,0,4]};}
      if(!/^data:image\/(png|jpe?g);base64,[a-z\d+/=\s]+$/i.test(resolved))throw Error('Une image du document ne peut pas être incorporée localement.');
      stats.images++;const css=style(node),w=length(css.width||node.attrs.width,Math.min(width,150)),h=length(css.height||node.attrs.height,180);
      return{image:resolved,fit:[Math.min(width,Math.max(12,w)),Math.max(12,Math.min(450,h))],margin:[0,2,0,4]};
    }
    function table(node,context){
      const rowNodes=[];
      for(const child of node.children||[]){if(child.tag==='tr')rowNodes.push({node:child,head:false});else if(['thead','tbody','tfoot'].includes(child.tag))for(const row of child.children||[])if(row.tag==='tr')rowNodes.push({node:row,head:child.tag==='thead'});}
      if(!rowNodes.length)return null;
      const columnCount=Math.max(...rowNodes.map(({node:row})=>(row.children||[]).filter(cell=>['td','th'].includes(cell.tag)).reduce((sum,cell)=>sum+Math.max(1,Math.min(64,Number(cell.attrs.colspan)||1)),0)));
      if(columnCount>64)throw Error('Le tableau dépasse la largeur documentaire autorisée.');
      const body=[],occupied=new Map();let headerRows=0;
      for(let rowIndex=0;rowIndex<rowNodes.length;rowIndex++){
        const row=rowNodes[rowIndex],cells=(row.node.children||[]).filter(cell=>['td','th'].includes(cell.tag)),out=Array.from({length:columnCount},()=>({}));let column=0;
        for(const cell of cells){while(occupied.get(column)>rowIndex)column++;if(column>=columnCount)throw Error('La structure des colonnes du document est incohérente.');
          const span=Math.max(1,Math.min(columnCount-column,Number(cell.attrs.colspan)||1)),rowSpan=Math.max(1,Math.min(rowNodes.length-rowIndex,Number(cell.attrs.rowspan)||1));
          const parts=blocks(cell.children,{...context,cell:true}),value=parts.length?{stack:parts}:{text:''},css=style(cell);
          Object.assign(value,attrs(cell),{margin:[0,0,0,0]});if(cell.tag==='th')value.bold=true;
          if(row.head&&(context.weekly&&column>=6||context.pointage&&column>=2&&column<columnCount-4))value.fontSize=7.5;
          if(hasClass(row.node,'group'))value.fontSize=7.5;
          if(row.head||hasClass(row.node,'group'))value.fillColor='#e8edf1';
          if(color(css.background)||color(css['background-color']))value.fillColor=color(css.background)||color(css['background-color']);
          if(hasClass(cell,'calendar-weekend'))value.fillColor='#eef1f3';if(hasClass(cell,'calendar-holiday')){value.fillColor='#f1e4e6';value.color='#7c2638';value.bold=true;}
          if(hasClass(cell,'calendar-empty'))value.fillColor='#f7f8f9';
          if(span>1)value.colSpan=span;if(rowSpan>1)value.rowSpan=rowSpan;out[column]=value;
          for(let offset=0;offset<span;offset++)if(rowSpan>1)occupied.set(column+offset,rowIndex+rowSpan);column+=span;
        }
        body.push(out);if(row.head&&headerRows===rowIndex)headerRows++;
      }
      stats.tables++;stats.rows+=body.length;
      let widths=Array(columnCount).fill('*'),fontSize=context.calendar?8:context.weekly?8.5:context.pointage?8.5:letter?10.5:9;
      const usableWidth=width-columnCount*6-(columnCount+1)*.45;
      if(context.weekly&&columnCount===11)widths=[.04,.17,.16,.13,.12,.06,.064,.064,.064,.064,.064].map(n=>n*usableWidth);
      else if(context.pointage){const dayCount=columnCount-6,fixed=[.04,.43,...Array(dayCount).fill(.28/Math.max(1,dayCount)),.055,.055,.07,.07];widths=fixed.map(n=>n*usableWidth);}
      else if(!context.calendar){
        const first=(rowNodes[0].node.children||[]).filter(cell=>['td','th'].includes(cell.tag));
        if(first.length===columnCount)widths=first.map(cell=>{const value=style(cell).width||cell.attrs.width;if(value?.endsWith('%'))return Math.max(10,width*parseFloat(value)/100-columnCount*4);const numeric=length(value,0);return numeric>0?Math.min(width,numeric):'*';});
      }
      const borderless=letter&&!rowNodes.some(({node:row})=>(row.children||[]).some(cell=>/border/.test(cell.attrs?.style||'')));
      const padding=context.calendar?1.2:letter?2:context.weekly?2.25:3;
      const vertical=row=>context.calendar?1:context.weekly&&body[row]?.[0]?.colSpan===columnCount?1.25:padding;
      return{table:{headerRows,widths,body,dontBreakRows:true,keepWithHeaderRows:headerRows?1:0},fontSize,lineHeight:context.calendar?.9:1,margin:letter?[0,0,0,Math.min(14,length(style(node)['margin-bottom'],0))]:[0,context.calendar?0:4,0,context.calendar?0:8],layout:{hLineWidth:()=>borderless?0:.45,vLineWidth:()=>borderless?0:.45,hLineColor:()=>'#b8c4cf',vLineColor:()=>'#b8c4cf',paddingLeft:()=>padding,paddingRight:()=>padding,paddingTop:vertical,paddingBottom:vertical}};
    }
    function block(node,context={}){
      if(node.text!==undefined)return textNode(formatInline(node),{margin:[0,0,0,context.cell||letter?0:4]});
      if(hidden(node))return null;
      if(node.tag==='img')return image(node);
      if(node.tag==='svg'){stats.images++;return{svg:svgMarkup(node),fit:[Math.min(width,length(node.attrs.width,150)),length(node.attrs.height,150)],margin:[0,2,0,4]};}
      if(node.tag==='table')return table(node,context);
      if(node.tag==='hr')return{canvas:[{type:'line',x1:0,y1:0,x2:width,y2:0,lineWidth:.5,lineColor:'#b8c4cf'}],margin:[0,4,0,4]};
      if(node.tag==='br')return{text:' ',margin:[0,0,0,3]};
      if(['ul','ol'].includes(node.tag)){const items=(node.children||[]).filter(child=>child.tag==='li').map(child=>({stack:blocks(child.children,context),margin:[0,0,0,4]}));return items.length?{[node.tag]:items,margin:[0,3,0,7]}:null;}
      if(hasClass(node,'calendar-legend')){
        const parts=(node.children||[]).filter(child=>child.tag==='span');
        return{columns:parts.map((child,index)=>({text:inline(child),fontSize:8.5,width:'*',alignment:index?'right':'left'})),columnGap:12,margin:[0,0,0,8]};
      }
      if(hasClass(node,'calendar-months')){
        const months=(node.children||[]).filter(child=>hasClass(child,'calendar-month')),rows=[];
        for(let i=0;i<months.length;i+=4)rows.push(Array.from({length:4},(_,offset)=>months[i+offset]?{stack:blocks(months[i+offset].children,{calendar:true}),margin:[3,3,3,5]}:{text:''}));
        return{table:{widths:['*','*','*','*'],body:rows,dontBreakRows:true},layout:'noBorders',margin:[0,4,0,0]};
      }
      const next={...context,weekly:context.weekly||hasClass(node,'attendance-print-weekly'),pointage:context.pointage||hasClass(node,'attendance-print-grid')};
      const isPage=hasClass(node,'attendance-print-page')||hasClass(node,'print-page');
      let pageBreak;if(isPage){if(seenPage)pageBreak='before';seenPage=true;}
      const css=style(node),extra={...attrs(node)};
      if(letter&&node.tag==='div'&&css['line-height']){
        const leading=Number(css['line-height']);
        // Match the known legacy CSS leading using the pinned font's natural metrics.
        if(Number.isFinite(leading)&&leading>0)next.leading=Math.min(1.25,leading)/1.326;
      }
      if(node.attrs.id==='visaslot'||node.attrs.id==='dirslot'||node.attrs.id==='agslot'&&css['min-height']){
        const contents=blocks(node.children,next),height=Math.max(18,length(css['min-height'],36));
        return{table:{widths:['*'],heights:height,body:[[{stack:contents.length?contents:[{text:''}]}]],dontBreakRows:true},layout:{hLineWidth:()=>0,vLineWidth:()=>0,paddingLeft:()=>0,paddingRight:()=>0,paddingTop:()=>0,paddingBottom:()=>0}};
      }
      const heading=/^h[1-6]$/.test(node.tag);
      if(heading){const size=context.calendar?10.5:node.tag==='h1'?letter?18:17:node.tag==='h2'?12:11;return textNode(inline(node).map(run=>({...run,fontSize:size})),{...extra,fontSize:size,bold:true,headlineLevel:1,margin:[0,context.calendar?0:5,0,context.calendar?3:5]});}
      if(node.tag==='p'){
        if(letter)extra.fontSize=10.5;
        if(css['text-indent']&&letter)extra.leadingIndent=8*MM;
        if(css['margin-left'])extra.margin=[Math.min(width*.55,length(css['margin-left'])),0,0,7];
        return textNode(formatInline(node),{margin:[0,0,0,context.cell?0:7],...extra});
      }
      const childBlocks=blocks(node.children,next);if(!childBlocks.length)return null;
      const result={stack:childBlocks,...extra};if(pageBreak)result.pageBreak=pageBreak;
      if(css['margin-left']||css['margin-top'])result.margin=[Math.min(width*.55,length(css['margin-left'])),Math.min(30,length(css['margin-top'])),0,0];
      if(node.children?.some(child=>child.attrs?.id==='visaslot')||hasClass(node,'attendance-print-signoff'))result.unbreakable=true;
      return result;
    }
    function blocks(children,context={}){
      const output=[];let runs=[];
      const flush=()=>{const paragraph=textNode(runs,{lineHeight:context.calendar?.9:context.leading||1,margin:[0,0,0,context.cell||letter?0:5]});if(paragraph)output.push(paragraph);runs=[];};
      const inlineTags=new Set(['span','b','strong','em','i','u','a','small','sup','sub','br','s','del','code']);
      for(const node of children||[]){if(node.text!==undefined||inlineTags.has(node.tag)){if(!hidden(node))runs.push(...formatInline(node));continue;}flush();const value=block(node,context);if(value)output.push(value);}flush();return output;
    }
    const content=blocks(tree.children||[]);
    if(!content.length)throw Error('Le document ne comporte aucun contenu imprimable.');
    stats.textCharacters=plain(tree).trim().length;
    return{content,stats};
  }
  const api={parseHTML,convertHTML,plain,decode,length,MM};
  if(typeof module==='object'&&module.exports)module.exports=api;else root.SigaPrintContent=Object.freeze(api);
})(typeof window!=='undefined'?window:globalThis);
