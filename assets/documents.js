/* Ne conserver que le formatage utile aux lettres, même après un collage. */
function sanitizeLetterHTML(html){
 const template=document.createElement('template');template.innerHTML=html;
 const tags=new Set(['DIV','P','SPAN','TABLE','THEAD','TBODY','TFOOT','TR','TH','TD','B','STRONG','I','EM','U','BR','UL','OL','LI','IMG','SMALL']);
 const styles=new Set(['margin','margin-top','margin-bottom','margin-left','margin-right','padding','padding-top','padding-bottom','padding-left','padding-right','width','height','min-height','font','font-family','font-size','font-style','font-weight','line-height','text-align','text-indent','vertical-align','border','border-top','border-collapse','color','display','gap','align-items','object-fit']);
 for(const element of [...template.content.querySelectorAll('*')]){
  if(!tags.has(element.tagName)){element.remove();continue}
  const css=[];for(const property of element.style){const value=element.style.getPropertyValue(property);if(styles.has(property)&&!/url\s*\(|expression\s*\(/i.test(value))css.push(property+':'+value)}
  const source=element.tagName==='IMG'&&element.getAttribute('src')==='./assets/emblem-rdc.jpg';
  if(element.tagName==='IMG'&&!source){element.remove();continue}
  const id=element.id;for(const attribute of [...element.attributes])element.removeAttribute(attribute.name);
  if(source){element.setAttribute('src','./assets/emblem-rdc.jpg');element.setAttribute('alt','Emblème de la RDC')}
  if(css.length)element.setAttribute('style',css.join(';'));
  if(['agslot','dirslot','visaslot'].includes(id)){element.id=id;element.innerHTML=''}
 }
 return template.innerHTML;
}
/* ===== Lettre ===== */
const ME=[['nom','Nom, post-nom, prénom','Ex. MUKENDI KALONU Hervé'],['mat','Matricule'],['grade','Grade'],['fonction','Fonction'],['bureau','Bureau'],['division','Division'],['tel','Téléphone'],['co','C/o (direction d’affectation)']];
const deriveSal=d=>String(d||'').replace(/\s+(auprès|de la|du|de l’|au).*$/i,'')||'Monsieur le Directeur';
const p=(t,st='')=>`<p style="margin:0 0 12pt;text-align:justify;line-height:1.15;${st}">${t}</p>`;
const sl=t=>`<p style="margin:0;line-height:1.08">${t}</p>`;
function letterHTML(v,k){const t=T[k],sal=esc(v.sal||deriveSal(v.dest));
 const head=`<div class="letter-identity" style="text-align:center;margin:0 0 18pt;font:normal 8pt/1.35 Arial,sans-serif"><img src="./assets/emblem-rdc.jpg" alt="Emblème de la RDC" style="width:62px;height:62px;object-fit:contain"><div><b>RÉPUBLIQUE DÉMOCRATIQUE DU CONGO</b><br>PRÉSIDENCE DE LA RÉPUBLIQUE · DANTIC</div><small>DÉMONSTRATION · DOCUMENT SANS VALEUR OFFICIELLE</small></div><table style="width:100%;border-collapse:collapse"><tr><td style="width:7.25cm;padding:0;vertical-align:top"><b>${esc(v.civ||'Mr')} ${esc((v.nom||'NOM POST-NOM PRÉNOM').toUpperCase())}</b></td><td style="padding:0;vertical-align:top">${esc(v.ville||'Kinshasa')}, le ${fmtH(v.date)}</td></tr></table>`;
 const L=(l,x)=>x?sl(`${l}\u00a0: ${esc(x)}`):'';
 const sender=head+L('Matricule',v.mat)+L('Grade',v.grade)+L('Fonction',v.fonction)+L('Bureau',v.bureau)+L('Division',v.division)+L('Téléphone',v.tel)+L('C/o',v.co)+lines(v.adr).map(x=>sl(KG(esc(x)))).join('');
 const cp=lines(v.copies);
 const right=`<div style="margin:12pt 0 0 7.5cm;text-align:left;line-height:1.15">${cp.length?`<b><u>Transmis copie pour information</u> à\u00a0:</b>${cp.map(x=>`<div>${KG(esc(x))}</div>`).join('')}<div style="border-top:1px dashed #000;margin:6pt 0 12pt"></div>`:''}<b>À ${esc(v.dest||'Monsieur le Secrétaire Général')}${lines(v.destAdr).map(x=>'<br>'+KG(esc(x))).join('')}</b></div>`;
 const conc=`<p style="margin:12pt 0;line-height:1.15"><b>Concerne\u00a0:</b> <u>${esc(t.c(v))}</u></p>`;
 const salut=`<p style="margin:0 0 12pt 7.5cm"><b>${sal},</b></p>`;
 const body=t.b(v,v).filter(Boolean).map((x,i)=>x.startsWith('<table')?x:p(x,i===0?'text-indent:7.5cm':'')).join('');
 const close=p(`Au regard de ce qui précède, je vous saurais gré de bien vouloir réserver une suite favorable à la présente requête. Je vous prie d’agréer, ${sal}, l’expression de ma très haute considération.`);
 const sig=`<div style="margin:18pt 0 0 10.5cm;line-height:1.15">${v.qual?esc(v.qual)+'<br>':''}<b>${esc(v.nom||'Nom, post-nom, prénom')}</b><div id="agslot" style="min-height:32pt"></div></div>`;
 const an=lines(v.annexe);
 const visa=`<table style="width:100%;margin-top:20pt"><tr><td style="width:50%;vertical-align:top;padding:0"><u>Visa hiérarchique</u><div id="visaslot" style="min-height:40pt"></div></td><td style="vertical-align:top;padding:0"><u>Visa du Directeur</u><div id="dirslot" style="min-height:40pt"></div></td></tr></table>${an.length?'<div style="height:14pt"></div>':''}`;
 const annex=an.length?`<p style="margin:0"><b><u>Annexe${an.length>1?'s':''}</u>\u00a0:</b><br>${an.map(esc).join('<br>')}</p>`:'';
 return sender+right+conc+salut+body+close+sig+visa+annex}
const sg=n=>n.replace(/^(Mr|Mme|Dr)\s+/,'').replace(/^(\S)\S*\s/,'$1. ');
const sgA=n=>{const w=n.trim().split(/\s+/),f=w[0][0]+w[0].slice(1).toLowerCase();return w.length>1?w[w.length-1][0].toUpperCase()+'. '+f:f};
const dt=t=>new Date(t).toLocaleString('fr-FR',{day:'2-digit',month:'long',year:'numeric',hour:'2-digit',minute:'2-digit'});
const sgb=(txt,sub)=>`<div style="font-style:normal"><span class="sg" style="display:inline-block;margin:0 0 0 6pt;font-size:21px;line-height:24px">${esc(txt)}</span><div style="font:normal 7.5pt/1.25 Arial,sans-serif">${sub}</div></div>`;
function fillPaper(r){const el=$('#paper');if(!el)return;
 el.innerHTML=r.html?sanitizeLetterHTML(r.html):letterHTML(r.v,r.tpl);
 const vs=el.querySelector('#visaslot'),ds=el.querySelector('#dirslot'),as=el.querySelector('#agslot');
 if(r.visa&&vs)vs.innerHTML=sgb(sg(r.visa.by),`${esc(r.visa.t)}${r.visa.note?' ('+esc(r.visa.note)+')':''}<br>le ${dt(r.visa.at)}`);
 if(r.sig&&ds)ds.innerHTML=sgb(sg(r.sig.by),`Directeur DANTIC<br>le ${dt(r.sig.at)}`);
 if(r.agsig&&as)as.innerHTML=sgb(sgA(r.v.nom),`le ${dt(r.agsig.at)}`);
 if(r.sig)el.insertAdjacentHTML('beforeend',`<div style="margin-top:14pt;border:1px solid #555;padding:8px;font:normal 8pt/1.35 Arial,sans-serif;color:#333"><b>Suivi de démonstration · DANTIC</b><br>Référence : ${refOf(r)}<br>Visa hiérarchique : ${esc(r.visa?r.visa.by:'—')}<br>Direction : ${esc(r.sig.by)}, ${dt(r.sig.at)}<br>Signature de l’agent : ${r.agsig?dt(r.agsig.at):'en attente'}<br>Données locales · signatures simulées · sans valeur officielle</div>`);
 fit()}
function fit(){const st=$('.pstage'),pp=$('#paper');if(st&&pp)pp.style.zoom=Math.min(1,(st.clientWidth-20)/794)}

/* ===== Formulaire de l'agent ===== */
const inp=(k,l,t,ph,list,ro)=>`<label>${l}${ro?' (défini par l’administration)':''}<input data-k="${k}" type="${t||'text'}" value="${esc(S[k]||'')}" placeholder="${esc(ph||'')}"${list?` list="${list}"`:''}${ro?' readonly style="background:#eee"':''}></label>`;
const area=(k,l,ph)=>`<label>${l}<textarea data-k="${k}" placeholder="${esc(ph||'')}">${esc(S[k]||'')}</textarea></label>`;
const ck=(k,l)=>`<label class="ck"><input type="checkbox" data-k="${k}" ${S[k]?'checked':''}>${l}</label>`;
function fld(f){const[k,l,t,o]=f;
 if(t==='select')return `<label>${l}<select data-k="${k}">${o.map(x=>`<option${S[k]===x?' selected':''}>${x}</option>`).join('')}</select></label>`;
 if(t==='area')return area(k,l);if(t==='check')return ck(k,l);
 if(t==='items')return `<div class="items">${l}<div style="height:6px"></div>${S.items.map((x,i)=>`<div class="it"><input data-i="${i}" data-j="0" placeholder="Désignation" value="${esc(x[0])}"><input data-i="${i}" data-j="1" placeholder="Qté" value="${esc(x[1])}"><button class="x" data-del="${i}" aria-label="Retirer">×</button></div>`).join('')}<button class="ghost" id="add">Ajouter un article</button></div>`;
 return inp(k,l,t)}
function buildForm(){
 const previousSections=new Set([...$('#form').querySelectorAll('details[open]')].map(x=>x.dataset.formSection));
 $('#tabs').innerHTML=Object.entries(T).map(([x,t])=>`<button class="tab" data-t="${x}" aria-pressed="${x===E.tpl}">${t.l}</button>`).join('');
 $('#form').innerHTML=`${E.tpl==='conge'?`<div id="bal">${balHTML()}</div>`:''}<fieldset><legend>Contenu de la lettre</legend>${T[E.tpl].f.map(fld).join('')}</fieldset>
 <fieldset><legend>Destinataire et copie</legend>${inp('dest','Destinataire','text','','dl')}${area('destAdr','Adresse du destinataire')}${area('copies','Transmis copie pour information à (un par ligne)')}${inp('qual','Qualité du signataire (facultatif)','text','Ex. Le Chef de Bureau')}</fieldset>
 <fieldset><legend>Annexes et visa</legend>${area('annexe','Annexes (une par ligne)','Ex. Facture des frais')}</fieldset>
 <fieldset><legend>Mes informations</legend>${ME.map(m=>inp(m[0],m[1],'text',m[2],null,['bureau','division'].includes(m[0]))).join('')}${inp('date','Date de la lettre','date')}</fieldset>`;
 const labels=['Contenu de la lettre','Destinataire et copie','Annexes et visa','Mes informations'];
 const hints=['Votre demande et ses dates','Adresses et transmission','Pièces et informations utiles',S.nom||'Identité et coordonnées'];
 [...$('#form').querySelectorAll(':scope > fieldset')].forEach((fieldset,index)=>{
  const details=document.createElement('details');details.className='form-section';details.dataset.formSection=String(index);details.open=previousSections.size?previousSections.has(String(index)):index===0;
  const summary=document.createElement('summary');summary.innerHTML='<span>'+labels[index]+'</span><small>'+esc(hints[index])+'</small>';fieldset.before(details);details.append(summary,fieldset);
 });
}

async function printLetter(){
 if(document.fonts){try{await Promise.all([document.fonts.load('400 11pt "Manrope Print"'),document.fonts.load('700 11pt "Manrope Print"')]);await document.fonts.ready}catch(_){}}
 print();
}
