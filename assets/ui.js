/* Interactions de présentation, communes à tous les rôles. */
document.addEventListener('click',event=>{
 const button=event.target.closest('button');if(!button)return;
 if(button.hasAttribute('data-password')){const field=$('#lp'),shown=field.type==='password';field.type=shown?'text':'password';button.setAttribute('aria-pressed',String(shown));button.setAttribute('aria-label',shown?'Masquer le mot de passe':'Afficher le mot de passe');return}
 if(button.dataset.fill){document.querySelectorAll('.role-options button').forEach(x=>{const selected=x.dataset.fill===button.dataset.fill;x.classList.toggle('selected',selected);x.setAttribute('aria-pressed',String(selected))});$('#lu')?.focus();return}
 if(button.dataset.nav){if(!confirmLeave())return;reviewDirty=false;V.screen=['finance','office'].includes(button.dataset.nav)?button.dataset.nav:'list';V.id=null;V.tab=button.dataset.nav==='search'?searchTab():button.dataset.nav==='dashboard'?3:0;render();return}
 if(button.hasAttribute('data-export')){
  const field=attr=>document.querySelector('['+attr+']')?.value||'',q=field('data-q').trim().toLowerCase(),type=field('data-qt'),status=field('data-qs'),bureau=field('data-qb');
  const records=vis().filter(r=>(!type||r.tpl===type)&&(!status||r.status===status)&&(!bureau||ownerBureau(r)===bureau)&&(!q||`${r.v.nom} ${refOf(r)} ${T[r.tpl].l} ${r.v.bureau||''}`.toLowerCase().includes(q)));
  const cell=value=>{let text=String(value??'');if(/^\s*[=+\-@]|^[\t\r\n]/.test(text))text="'"+text;return '"'+text.replace(/"/g,'""')+'"'};
  const rows=[['Référence','Type','Agent','Bureau','Statut','Dernière activité'],...records.map(r=>[refOf(r),T[r.tpl].l,r.v.nom,ownerBureau(r),ST[r.status][0],new Date(lastOf(r).t).toISOString()])];
  const blob=new Blob(['\ufeff'+rows.map(row=>row.map(cell).join(';')).join('\r\n')],{type:'text/csv;charset=utf-8;'}),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download='palatin-'+todayS()+'.csv';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);toast(`${records.length} courrier(s) exporté(s).`);
 }
});
document.addEventListener('keydown',event=>{if(event.target.id==='vn'&&event.key==='Enter'){event.preventDefault();verify()}});
