const toast=m=>{const t=$('#toast');t.textContent=m;t.hidden=false;clearTimeout(toast.h);toast.h=setTimeout(()=>t.hidden=true,6500)};
let editBaseline='',reviewDirty=false,lastFocus=null;
const hasUnsaved=()=>Boolean((V.screen==='edit'&&E&&JSON.stringify(E)!==editBaseline)||reviewDirty||globalThis.CourierFinance?.hasUnsaved?.()||globalThis.CourierOffice?.hasUnsaved?.());
const confirmLeave=()=>!hasUnsaved()||confirm('Des modifications ne sont pas enregistrées. Quitter cet écran ?');
const clearApprovals=r=>{delete r.visa;delete r.sig;delete r.agsig;delete r.saved};
const done=m=>{if(!save()){toast('Enregistrement impossible. Vos modifications ne sont pas sauvegardées. Vérifiez le stockage du navigateur, puis réessayez.');return false}reviewDirty=false;editBaseline='';V.screen='list';V.tab=0;V.id=null;render();toast(m);return true};
function validateLetter(r){
 const v=r.v,fail=(key,message)=>({key,message});
 if(!String(v.nom||'').trim())return fail('nom','Indiquez votre nom dans « Mes informations ».');
 if(!String(v.mat||'').trim())return fail('mat','Indiquez votre matricule.');
 if(!validDate(v.date))return fail('date','Indiquez une date de lettre valide.');
 if(!String(v.dest||'').trim())return fail('dest','Indiquez le destinataire du courrier.');
 if(r.tpl==='conge'){
  if(!validDate(v.debut))return fail('debut','Indiquez le premier jour du congé.');
  if(!Number.isInteger(Number(v.exercice))||Number(v.exercice)<1900||Number(v.exercice)>Y+2)return fail('exercice','Indiquez un exercice valide.');
  if(v.jours&&!validDays(v.jours))return fail('jours','Le nombre de jours doit être un entier entre 1 et 366.');
  if((v.type||'annuel')!=='annuel'){
   if(!v.jours&&!validDate(v.fin))return fail('fin','Indiquez le dernier jour de congé ou sa durée.');
   if(v.fin&&(!validDate(v.fin)||v.fin<v.debut))return fail('fin','La fin du congé doit être une date valide après son début.');
   if(v.jours&&v.fin&&Number(v.jours)!==work(v.debut,v.fin))return fail('jours','La durée doit correspondre aux jours ouvrables entre les dates indiquées.');
  }
  if(!validDays(nd(v)))return fail('jours','La période doit compter entre 1 et 366 jours ouvrables.');
 }
 if(r.tpl==='absence'){
  if(!validDate(v.debut))return fail('debut','Indiquez le premier jour de votre absence.');
  if(!validDate(v.fin)||v.fin<v.debut)return fail('fin','La fin de l’absence doit être une date valide après son début.');
 }
 if(r.tpl==='sortie'){
  if(!validDate(v.dateS))return fail('dateS','Indiquez la date de votre sortie.');
  const time=s=>/^([01]\d|2[0-3]):[0-5]\d$/.test(s||'');
  if(!time(v.hs))return fail('hs','Indiquez une heure de sortie valide.');
  if(!time(v.hr)||v.hr<=v.hs)return fail('hr','Le retour doit être prévu après l’heure de sortie.');
 }
 if(r.tpl==='etat'){
  const items=(v.items||[]).filter(x=>String(x[0]||'').trim()||String(x[1]||'').trim());
  if(!items.length)return fail('items','Ajoutez au moins un article à votre état de besoin.');
  if(items.length>100||items.some(x=>!String(x[0]||'').trim()||!Number.isInteger(Number(x[1]))||Number(x[1])<1||Number(x[1])>100000))return fail('items','Chaque article doit avoir une désignation et une quantité entière entre 1 et 100 000.');
 }
 if(r.tpl==='aide'&&!String(v.sit||'').trim())return fail('sit','Décrivez la situation qui motive votre demande d’aide.');
 return null;
}
function commit(sub){
 if(!U||!E||E.owner!==U.id)return;
 const error=sub?validateLetter(E):!String(E.v.nom||'').trim()?{key:'nom',message:'Indiquez votre nom dans « Mes informations ».'}:null;
 if(error){toast(error.message);const field=error.key==='items'?$('[data-i="0"]'):$(`[data-k="${error.key}"]`);if(field){field.setAttribute('aria-invalid','true');const section=field.closest?.('details');if(section)section.open=true;field.focus()}return}
 const record=JSON.parse(JSON.stringify(E));
 if(record.id==null){record.id=DB.n++;record.year=Y;DB.list.unshift(record);lg(record,U.name,'Création du courrier')}
 else{const index=DB.list.findIndex(x=>x.id===record.id&&x.owner===U.id&&['brouillon','retourne'].includes(x.status));if(index<0)return toast('Ce courrier ne peut plus être modifié. Rechargez la page.');DB.list[index]=record}
 delete record.html;clearApprovals(record);
 if(sub){record.status='soumis';record.from='';record.comment='';lg(record,U.name,'Envoyé au secrétariat')}else{if(record.status!=='retourne')record.status='brouillon';lg(record,U.name,'Brouillon enregistré')}
 done(sub?'Courrier envoyé au secrétariat.':'Brouillon enregistré.');
}
function closeModal(){const modal=$('#modal');modal.hidden=true;document.body.classList.remove('modal-open');if(lastFocus?.isConnected)lastFocus.focus()}
function openSign(k){
 V.kind=k;const r=byId(V.id),n=k==='dir'?sg(DIR.by):k==='agent'?sgA(r.v.nom):sg(PERS[V.me].n);
 const labels={dir:['Approbation de la direction','j’approuve ce courrier'],hier:['Visa hiérarchique','j’apporte mon visa'],agent:['Signature finale','je confirme cette version du courrier']}[k];
 lastFocus=document.activeElement;
 $('#modal').innerHTML=`<div class="mod" role="dialog" aria-modal="true" aria-labelledby="sign-title"><span class="eyebrow">Validation de démonstration</span><h3 id="sign-title">${labels[0]}</h3><p class="note">Cette signature est simulée et reste dans ce navigateur.</p><div class="sigprev"><span class="sg">${esc(n)}</span></div><label class="ck"><input type="checkbox" id="sgck"> J’ai relu ce courrier et ${labels[1]}.</label><label style="margin-top:10px">Code PIN de démonstration<input id="pin" type="password" inputmode="numeric" maxlength="4" placeholder="1234" autocomplete="off" aria-describedby="pin-help"></label><p class="note" id="pin-help">Utilisez le code 1234.</p><p class="err" id="perr" role="alert"></p><div class="row2"><button class="btn alt" data-act="closemodal">Annuler</button><button class="btn" data-act="dosign">Confirmer la validation</button></div></div>`;
 $('#modal').hidden=false;document.body.classList.add('modal-open');$('#sgck').focus();
}
const canAct=(action,r)=>{
 if(!U||!r)return false;
 const sec=['secok','secback'].includes(action)?r.status==='soumis':['toagent'].includes(action)?r.status==='signe':['printed','print'].includes(action)?r.status==='pret':false;
 if(sec)return U.role==='sec';
 if(['hierok','hierback'].includes(action))return U.role==='hier'&&r.status==='visa'&&resolve(r.chef||'cb1').id===U.me;
 if(['dirsign','dirhold','dirback'].includes(action))return U.role==='dir'&&r.status==='verifie';
 if(action==='agsign')return r.owner===U.id&&r.status==='agsign';
 return false;
};
function act(a){
 const r=V.id?byId(V.id):null,c=$('[data-c]'),note=c?c.value.trim():'';
 if(a==='verify')return verify();
 if(a==='closemodal')return closeModal();
 if(a==='logout'){if(!confirmLeave())return;globalThis.CourierFinance?.close?.(true);globalThis.CourierOffice?.close?.(true);U=null;try{sessionStorage.removeItem('courier_rony_user_v1')}catch(e){}reviewDirty=false;V={role:'agent',screen:'list',tab:0,id:null,me:'cb1'};closeModal();return render()}
 if(a==='draft'||a==='submit')return commit(a==='submit');
 if(a==='reset'){
  if(!confirm('Réinitialiser les courriers de démonstration ? Les courriers locaux seront remplacés par les exemples. Les frais et outils du bureau sont conservés.'))return;
  DB=normalizeDB(seed());if(!save())return toast('Réinitialisation impossible : le stockage du navigateur est indisponible.');reviewDirty=false;editBaseline='';V={role:V.role,screen:'list',tab:0,id:null,me:V.me};render();return toast('Démonstration réinitialisée.');
 }
 if(a==='dosign'){
  const expected={dir:'dirsign',agent:'agsign',hier:'hierok'}[V.kind];if(!expected||!canAct(expected,r))return toast('Cette validation n’est plus disponible.');
  const e=$('#perr');if(!$('#sgck').checked)return e.textContent='Confirmez la lecture du courrier.';if($('#pin').value!=='1234')return e.textContent='Code incorrect. Utilisez le code de démonstration 1234.';
  if(V.kind==='dir'){r.sig={by:DIR.by,at:Date.now()};r.status='signe';r.saved=false;lg(r,DIR.by,'Signé électroniquement – transmis au secrétariat')}
  else if(V.kind==='agent'){r.agsig={at:Date.now()};r.status='pret';lg(r,r.v.nom,'Signature finale apposée – retour au secrétariat pour impression')}
  else{const n=wNote(resolve(r.chef||'cb1'));r.visa={by:PERS[V.me].n,t:PERS[V.me].t,note:n,at:Date.now()};r.status='verifie';lg(r,PERS[V.me].n,'Visa hiérarchique apposé',n)}
  closeModal();return done('Validation enregistrée. Le courrier passe à l’étape suivante.');
 }
 if(!canAct(a,r))return;
 if(a==='secok'){
  if([...document.querySelectorAll('[data-chk]')].some(x=>!x.checked))return toast('Terminez les trois contrôles avant de transmettre le courrier.');
  r.html=sanitizeLetterHTML($('#paper').innerHTML);clearApprovals(r);r.status='visa';r.from='';lg(r,U.name,'Vérifié – transmis pour visa à '+PERS[resolve(r.chef||'cb1').id].n,note);r.comment='';return done('Courrier transmis au supérieur hiérarchique.');
 }
 if(a==='secback'){if(!note)return toast('Écrivez une remarque pour l’agent.');delete r.html;clearApprovals(r);r.status='retourne';r.comment=note;lg(r,U.name,'Renvoyé à l’agent',note);return done('Courrier renvoyé à l’agent.')}
 if(a==='hierback'||a==='dirback'){const d=a==='dirback';if(!note)return toast('Écrivez une remarque pour le secrétariat.');clearApprovals(r);r.status='soumis';r.from=d?'le Directeur':'le supérieur hiérarchique';r.comment=note;lg(r,d?DIR.by:PERS[V.me].n,'Renvoyé au secrétariat',note);return done('Courrier renvoyé au secrétariat.')}
 if(a==='hierok')return openSign('hier');
 if(a==='dirsign')return openSign('dir');
 if(a==='dirhold'){r.saved=!r.saved;lg(r,DIR.by,r.saved?'Mis de côté pour signature ultérieure':'Remis dans « À signer »');return done(r.saved?'Courrier mis de côté.':'Courrier remis dans « À signer ».')}
 if(a==='toagent'){r.status='agsign';lg(r,U.name,'Envoyé à l’agent pour signature finale');return done('Courrier envoyé à l’agent pour sa signature finale.')}
 if(a==='agsign')return openSign('agent');
 if(a==='printed'){r.status='imprime';lg(r,U.name,'Imprimé et remis');return done('Courrier marqué comme imprimé et remis.')}
 if(a==='print')return typeof printLetter==='function'?printLetter():print();
}
function startEditor(record){E=JSON.parse(JSON.stringify(record));S=E.v;editBaseline=JSON.stringify(E);reviewDirty=false;V.screen='edit';render()}
document.addEventListener('click',e=>{
 const t=e.target.closest('button');if(!t)return;const d=t.dataset;
 if((d.go||d.tab!==undefined||d.open)&&!confirmLeave())return;
 if(d.tab!==undefined){reviewDirty=false;V.tab=+d.tab;render()}
 else if(d.go==='new'){if(!U?.prof)return;globalThis.PalatinCorrespondence?.begin();return startEditor({id:null,year:Y,tpl:'conge',owner:U.id,chef:U.chef,status:'brouillon',v:mkV(U.prof),log:[]})}
 else if(d.go==='list'){reviewDirty=false;V.screen='list';V.id=null;render()}
 else if(d.open){const r=byId(+d.open);if(!r||!U||!vis().some(x=>x.id===r.id))return;globalThis.PalatinCorrespondence?.begin();reviewDirty=false;V.id=r.id;
  if(r.owner===U.id&&['brouillon','retourne'].includes(r.status))return startEditor(r);
  V.screen=(U.role==='sec'&&r.status==='soumis')||(U.role==='hier'&&r.status==='visa'&&resolve(r.chef||'cb1').id===V.me)||(U.role==='dir'&&r.status==='verifie')?'review':'view';render();
 }
 else if(d.t&&T[d.t]&&V.screen==='edit'){E.tpl=d.t;buildForm();fillPaper(E)}
 else if(t.id==='add'&&S){if(S.items.length>=100)return toast('Vous pouvez ajouter jusqu’à 100 articles.');S.items.push(['','']);buildForm()}
 else if(d.del!==undefined&&S){S.items.splice(Number(d.del),1);if(!S.items.length)S.items=[['','']];buildForm();fillPaper(E)}
 else if(d.fill){const x=USERS.find(a=>a.id===d.fill);if(!x)return;$('#lu').value=x.u;$('#lp').value=x.p;$('#lu').focus()}
 else if(d.act)act(d.act);
});
document.addEventListener('submit',e=>{if(e.target.id!=='lf')return;e.preventDefault();const u=$('#lu').value.trim().toLowerCase(),pw=$('#lp').value,x=USERS.find(a=>a.u===u&&a.p===pw);if(!x){$('#lerr').textContent='Identifiant ou mot de passe incorrect.';return}U=x;try{sessionStorage.setItem('courier_rony_user_v1',x.id)}catch(e){}V={role:x.role,screen:'list',tab:0,id:null,me:x.me||'cb1'};render()});
document.addEventListener('input',e=>{
 const t=e.target;
 if(t.dataset.k&&S){t.removeAttribute('aria-invalid');S[t.dataset.k]=t.type==='checkbox'?t.checked:t.value;fillPaper(E);updBal()}
 else if(t.dataset.i!==undefined&&S){S.items[t.dataset.i][t.dataset.j]=t.value;fillPaper(E)}
 else if(t.dataset.q!==undefined||t.dataset.qt!==undefined||t.dataset.qs!==undefined||t.dataset.qb!==undefined){$('#sres').innerHTML=resHTML()}
 else if(t.dataset.chk!==undefined){reviewDirty=true;const b=$('#okbtn');if(b)b.disabled=[...document.querySelectorAll('[data-chk]')].some(x=>!x.checked)}
 else if(t.hasAttribute('data-c'))reviewDirty=true;
 else if(t.closest('#paper[contenteditable="true"]'))reviewDirty=true;
});
document.addEventListener('change',e=>{const t=e.target;if(t.dataset.p&&U?.role==='hier'&&['in','dele'].includes(t.dataset.p)){const p=DB.pres[V.me];p[t.dataset.p]=t.checked;if(t.dataset.p==='in'&&t.checked)p.dele=false;if(!save())toast('La présence n’a pas pu être enregistrée.');render()}});
document.addEventListener('keydown',e=>{
 if(document.querySelector('#pwa-update-dialog[open]'))return;
 if(e.key==='Enter'&&e.target.id==='vn'){e.preventDefault();verify()}
 const modal=$('#modal');if(modal.hidden)return;
 if(e.key==='Escape'){e.preventDefault();closeModal();return}
 if(e.key==='Tab'){const controls=[...modal.querySelectorAll('button,input')].filter(x=>!x.disabled),first=controls[0],last=controls[controls.length-1];if(e.shiftKey&&document.activeElement===first){e.preventDefault();last.focus()}else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first.focus()}}
});
addEventListener('beforeunload',e=>{if(hasUnsaved()&&!globalThis.PalatinReloadAuthorized){e.preventDefault();e.returnValue=''}});
addEventListener('resize',fit);
render();
