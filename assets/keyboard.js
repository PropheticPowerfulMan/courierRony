/* Contextual keyboard actions reuse existing transactions; no field value is read here. */
(function(root){
  'use strict';
  const SHORTCUTS=Object.freeze([
    ['Ctrl / ⌘ + S','Enregistrer la saisie ouverte','Brouillon de courrier, formulaire compatible ou réglages du compte.'],
    ['Ctrl / ⌘ + F','Rechercher dans la rubrique','Place le curseur dans sa recherche ; sinon la recherche du navigateur reste disponible.'],
    ['Ctrl / ⌘ + K','Accéder à une rubrique','Ouvre la recherche générale de SIGA, selon vos droits.'],
    ['Ctrl / ⌘ + P','Préparer le document disponible','Utilise le PDF existant ; plusieurs documents donnent lieu à un choix. Sans document, le navigateur conserve son raccourci.'],
    ['Ctrl / ⌘ + Maj + S','Choisir un export','Présente les formats réellement disponibles dans la fenêtre courante.'],
    ['F1 · Ctrl / ⌘ + /','Afficher cette aide','Retrouver les raccourcis et les manuels utilisateur.'],
    ['Échap','Fermer la fenêtre active','Les confirmations et la protection des saisies restent appliquées.'],
    ['Ctrl / ⌘ + A, C, X, V, Z, Y','Sélectionner, copier, couper, coller, annuler, rétablir','Les commandes natives de votre système et de l’éditeur sont conservées.'],
    ['Ctrl / ⌘ + B, I, U','Mise en forme native','Dans une zone de texte enrichi, le navigateur garde ses commandes.']
  ].map(Object.freeze));
  const escape=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const ignored=(event,includeRepeat=true)=>Boolean(event.defaultPrevented||event.isComposing||event.keyCode===229||includeRepeat&&event.repeat||event.altKey||event.getModifierState?.('AltGraph')||(event.ctrlKey&&event.metaKey));
  const sensitive=node=>Boolean(node?.closest?.('[data-sensitive]')||node?.type==='password'||[node?.id,node?.name].some(value=>/password|passwd|passphrase|^pin$/i.test(String(value||'')))||/(?:current|new)-password/.test(String(node?.autocomplete||'')));
  function resolveSave(context){
    const has=context.has||(()=>false),surface=context.surfaceId;
    if(surface==='account-dialog')return{id:'account-save',api:'account',label:'Enregistrer mes réglages'};
    if(surface==='correspondence-dialog'&&context.screen==='edit'&&has('[data-act="draft"]'))return{id:'letter-draft',api:'letter-draft',label:'Enregistrer le brouillon'};
    if(surface==='office-dialog'&&has('#office-form'))return{id:'office-save',form:'#office-form',label:'Enregistrer dans mon bureau'};
    if(surface==='finance-dialog'&&has('#finance-form')&&['sec','hier','dir'].includes(context.role))return{id:'finance-draft',form:'#finance-form',label:'Enregistrer le budget ou le brouillon'};
    if(surface==='decisions-dialog'&&has('#decisions-form')&&has('[name="instruction"]')&&['sec','dir'].includes(context.role))return{id:'decision-save',form:'#decisions-form',label:'Enregistrer la fiche de décision'};
    if(surface==='resources-dialog'&&has('#resources-form')&&!has('[name="action"]')&&!has('[name="result"]')){
      if(has('[name="inventory"]')&&['sec','dir'].includes(context.role)||!has('[name="inventory"]')&&context.role==='agent'&&has('[name="reason"]'))return{id:'resource-save',form:'#resources-form',label:'Enregistrer la fiche ou le signalement'};
    }
    if(surface==='attendance-dialog'&&context.role==='sec'&&has('#attendance-form')&&!has('[name="confirm"]')&&!has('[name="recipient"]')&&(has('[name="noms"]')||has('[name="label"]')||has('[name="value"]')))return{id:'attendance-save',form:'#attendance-form',label:'Enregistrer la correction de présence'};
    if(surface==='personnel-dialog'&&['sec','dir'].includes(context.role)){
      if(has('[data-staff-panel="create"] [data-mx="person-save"]'))return{id:'person-create',selector:'[data-mx="person-save"]',label:'Créer la fiche du personnel'};
      if(context.role==='sec'&&has('[data-staff-panel="contact"] [data-mx="staff-save-contact"]'))return{id:'person-contact',selector:'[data-mx="staff-save-contact"]',label:'Enregistrer les coordonnées'};
    }
    if(surface==='app'&&['sec','dir'].includes(context.role)){
      if(context.role==='sec'&&context.module==='courrier'&&has('[data-df]')&&has('[data-act="docadd"]'))return{id:'library-document',selector:'[data-act="docadd"]',label:'Enregistrer la pièce du secrétariat'};
      if(context.module==='workflow'&&has('#siga-wfsteps')&&has('[data-mx="workflow-save"]'))return{id:'workflow-proposal',selector:'[data-mx="workflow-save"]',label:'Enregistrer le circuit proposé'};
      if(context.module==='administration'&&has('#siga-setting-name')&&has('[data-mx="settings-save"]'))return{id:'administration-settings',selector:'[data-mx="settings-save"]',label:'Enregistrer les paramètres'};
      if(context.module==='administration'&&has('#siga-hdate')&&has('[data-mx="holiday-add"]'))return{id:'holiday-save',selector:'[data-mx="holiday-add"]',label:'Enregistrer le jour chômé'};
    }
    return null;
  }
  const EXPORTS=Object.freeze([
    ['letter-pdf','Courrier · PDF','[data-print-correspondence]','pdf'],['letter-ready-pdf','Courrier prêt · PDF','[data-act="print"]','pdf'],
    ['handover-pdf','Fiche de remise · PDF','[data-res-action="print-now"]','pdf'],['handover-preview','Préparer la fiche de remise','[data-res-action="print"]','pdf'],
    ['presence-pdf','Liste de présence sélectionnée · PDF','[data-att-action="print-list"]','pdf'],['presence-pack-pdf','Toutes les listes de présence · PDF','[data-att-action="print-pack"]','pdf'],['attendance-pdf','Pointage mensuel · PDF','[data-att-action="print-month"]','pdf'],
    ['organigramme-pdf','Organigramme · PDF','[data-mx="org-print"]','pdf'],['calendar-pdf','Calendrier annuel · PDF','[data-mx="annual-print"]','pdf'],
    ['personnel-csv','Personnel · CSV','[data-mx="person-csv"]','csv'],['organigramme-csv','Répertoire de l’organigramme · CSV','[data-mx="org-roster-csv"]','csv'],['archives-csv','Archives · CSV','[data-mx="archive-csv"]','csv'],['registry-csv','Registre des courriers · CSV','[data-mx="csv-export"]','csv'],['business-backup','Sauvegarde administrative · JSON','[data-mx="backup-export"]','json'],
    ['finance-csv','Frais de fonctionnement · CSV','[data-finance-action="export"]','csv'],['decisions-csv','Décisions visibles · CSV','[data-decisions-export="csv"]','csv'],['decisions-json','Décisions visibles · JSON','[data-decisions-export="json"]','json'],['resources-csv','Matériel visible · CSV','[data-res-action="csv"]','csv'],['resources-json','Matériel visible · JSON','[data-res-action="json"]','json'],['attendance-json','Registre des présences · JSON','[data-att-action="export"]','json'],['priorities-csv','Priorités visibles · CSV','[data-hub-export]','csv']
  ].map(Object.freeze));
  function exportSpecs(context){
    if(!context.active)return[];
    if(context.surfaceId==='correspondence-dialog'&&context.canPrintLetter&&context.has('#paper'))return[{id:'letter-pdf',label:'Courrier ouvert · PDF',format:'pdf',api:'letter-print'}];
    return EXPORTS.filter(([, ,selector])=>context.has(selector)).filter(([id])=>!(id==='letter-ready-pdf'&&context.has('[data-print-correspondence]'))).filter(([id])=>!(/^finance-/.test(id)&&!['sec','hier','dir'].includes(context.role)||/^(presence-|attendance-)/.test(id)&&context.role!=='sec'||['organigramme-pdf','calendar-pdf','personnel-csv','organigramme-csv','archives-csv','registry-csv','business-backup'].includes(id)&&!['sec','dir'].includes(context.role))).map(([id,label,selector,format])=>({id,label,selector,format}));
  }
  function createKeyboard(env){
    const doc=env.document,$=selector=>doc?.querySelector(selector);
    let busy=false,lastAction='',dialog=null,origin=null,opener=null,tab='keys',scheduled=false;
    const active=()=>env.isActive?.()===true;
    const visible=node=>Boolean(node&&!node.hidden&&!node.disabled&&!node.closest?.('[hidden],[inert],[aria-disabled="true"]')&&(env.isVisible?env.isVisible(node):node.getClientRects?.().length&&env.getComputedStyle?.(node).visibility!=='hidden'));
    function inspect(){
      if(env.inspect)return env.inspect();
      const route=env.getRoute?.()||{},user=env.getUser?.(),open=[...(doc.querySelectorAll('dialog[open]')||[])];
      const priority=open.find(node=>['pwa-update-dialog','siga-account-dialog'].includes(node.id));
      const focused=doc.activeElement?.closest?.('dialog[open]');
      const surface=priority||focused||open.at(-1)||$('#app');
      const surfaceId=surface?.id||'',has=selector=>[...(surface?.querySelectorAll(selector)||[])].some(visible);
      return{surface,surfaceId,has,module:route.module||'courrier',screen:route.screen||'list',role:user?.role||'',userId:user?.id||'',active:active(),priority:Boolean(priority),sensitive:sensitive(doc.activeElement),protectedPrint:open.some(node=>['account-dialog','modal','pwa-update-dialog','siga-account-dialog','siga-feedback-dialog'].includes(node.id)),canPrintLetter:env.canPrintLetter?env.canPrintLetter():typeof env.printLetter==='function'};
    }
    function inform(message,context,kind='info'){
      if(context?.surface&&context.surfaceId!=='app'&&['pwa-update-dialog','siga-account-dialog','siga-feedback-dialog','modal'].includes(context.surfaceId)){
        let note=context.surface.querySelector('[data-keyboard-message]');if(!note){note=doc.createElement('p');note.className='keyboard-inline-hint';note.dataset.keyboardMessage='';note.setAttribute('role','status');context.surface.append(note);}note.textContent=message;return;
      }
      env.notify?.(message,{kind,title:kind==='error'?'Raccourci non effectué':'Raccourcis clavier'});
    }
    function refusal(context){
      if(context.priority)return'Terminez la mise à jour ou reconnectez-vous avant cette action. Votre saisie reste conservée.';
      if(!context.active)return'Connectez-vous à un compte actif pour enregistrer une saisie dans SIGA.';
      if(context.surfaceId==='modal')return'Une signature ou un code PIN doit être confirmé avec sa commande dédiée.';
      if(context.surfaceId==='siga-feedback-dialog')return'Fermez le résultat de l’opération avant d’enregistrer une autre saisie.';
      if(['decisions-dialog','attendance-dialog','resources-dialog','personnel-dialog'].includes(context.surfaceId))return'Cette opération exige son bouton explicite. Le raccourci ne valide, ne transmet et ne retire aucun élément.';
      return'Aucune saisie compatible à enregistrer ici. Ouvrez un brouillon ou un formulaire ; votre rubrique reste disponible.';
    }
    function close(){if(dialog?.open)dialog.close();if(opener?.isConnected)opener.focus({preventScroll:true});opener=null;return true;}
    function draw(){
      const choices=origin?.active?exportSpecs(origin):[];
      dialog.innerHTML=`<header class="keyboard-heading"><div><p class="eyebrow">SIGA · VOTRE CLAVIER</p><h2 id="keyboard-title">Chaque geste, plus simple.</h2><p>Des raccourcis familiers, adaptés à la fenêtre ouverte.</p></div><button type="button" class="icon-button" data-keyboard-close aria-label="Fermer l’aide des raccourcis">×</button></header><div class="keyboard-tabs" role="tablist" aria-label="Aide clavier">${[['keys','Raccourcis'],['exports','Exporter cette vue']].map(([id,label])=>`<button type="button" role="tab" id="keyboard-tab-${id}" data-keyboard-tab="${id}" aria-controls="keyboard-panel-${id}" tabindex="${tab===id?0:-1}" aria-selected="${tab===id}">${label}${id==='exports'?` <span>${choices.length}</span>`:''}</button>`).join('')}</div><section id="keyboard-panel-keys" role="tabpanel" aria-labelledby="keyboard-tab-keys" class="keyboard-panel" tabindex="0"${tab==='keys'?'':' hidden'}><div class="keyboard-list">${SHORTCUTS.map(([keys,title,detail])=>`<article><kbd>${escape(keys)}</kbd><div><h3>${escape(title)}</h3><p>${escape(detail)}</p></div></article>`).join('')}</div><p class="keyboard-note">Enregistrer conserve les validations du formulaire et ses contrôles de droits. Aucun raccourci n’approuve un dossier, ne signe, ne paie, ne clôture et ne supprime un élément. Les saisies et les mots de passe restent dans leur fenêtre.</p></section><section id="keyboard-panel-exports" role="tabpanel" aria-labelledby="keyboard-tab-exports" class="keyboard-panel" tabindex="0"${tab==='exports'?'':' hidden'}><p class="keyboard-note">Choisissez un format disponible dans la fenêtre d’origine. Les filtres, les droits et les périodes restent ceux de cette vue.</p><div class="keyboard-exports">${choices.map(choice=>`<button class="btn alt" type="button" data-keyboard-export="${choice.id}"><span>${escape(choice.label)}</span><b>${choice.format.toUpperCase()}</b></button>`).join('')||'<p class="keyboard-empty">Aucun export n’est proposé dans cette fenêtre. Ouvrez un document ou une rubrique disposant d’un bouton d’export.</p>'}</div></section><footer class="keyboard-footer"><button class="btn alt" type="button" data-keyboard-training>Ouvrir les manuels utilisateur</button><button class="btn" type="button" data-keyboard-close>Reprendre ma saisie</button></footer>`;
    }
    function focusTab(){dialog?.querySelector('[role="tab"][aria-selected="true"]')?.focus({preventScroll:true});}
    function openHelp(options={}){
      const context=inspect();if(context.priority){inform(refusal(context),context);return false;}
      if(!dialog){dialog=doc.createElement('dialog');dialog.id='keyboard-dialog';dialog.className='keyboard-dialog';dialog.setAttribute('aria-labelledby','keyboard-title');doc.body.append(dialog);dialog.addEventListener('cancel',event=>{event.preventDefault();close();});}
      if(!dialog.open){origin=context;opener=doc.activeElement;}
      tab=options.tab==='exports'?'exports':'keys';draw();if(!dialog.open)dialog.showModal();focusTab();return true;
    }
    async function execute(spec,context){
      if(busy){inform('Un enregistrement est déjà en cours. Attendez son résultat.',context);return{handled:true,busy:true};}
      if(!active()||env.getUser?.()?.id!==context.userId){inform('Le compte ou la session a changé. Votre saisie reste ouverte.',context);return{handled:true,denied:true};}
      busy=true;lastAction=spec.id;
      try{
        if(env.perform)return await env.perform(spec,context);
        if(spec.api==='account'){
          const result=await env.account?.()?.saveCurrent?.();
          if(!result?.ok&&!result?.notified)inform(result?.message||'Les réglages ne peuvent pas être enregistrés dans cette fenêtre.',context);
          return{handled:true,delegated:true,ok:result?.ok===true};
        }
        if(spec.api==='letter-draft'){
          if(typeof env.saveLetter!=='function')throw Error('draft unavailable');const result=await env.saveLetter();
          if(result===true)env.notify?.('Le brouillon est enregistré. Vous pouvez poursuivre la rédaction.',{kind:'success',title:'Brouillon enregistré'});
          else if(!$('#siga-feedback-dialog[open]'))inform('Le brouillon ne peut pas être enregistré dans son état actuel. Votre saisie reste ouverte.',context,'error');
          return{handled:true,delegated:true,ok:result===true};
        }
        if(spec.api==='letter-print'){if(typeof env.printLetter!=='function')throw Error('print unavailable');await env.printLetter();return{handled:true,delegated:true};}
        const candidates=[...(context.surface?.querySelectorAll(spec.form||spec.selector)||[])].filter(visible);
        if(candidates.length!==1){inform('La commande n’est plus disponible ou plusieurs actions sont possibles. Utilisez le bouton souhaité.',context);return{handled:true,denied:true};}
        const target=candidates[0];
        if(spec.form){
          const buttons=[...target.querySelectorAll('button[type="submit"],input[type="submit"]')].filter(visible);
          if(buttons.length!==1){inform('Choisissez explicitement l’action du formulaire.',context);return{handled:true,denied:true};}
          if(!target.noValidate&&typeof target.reportValidity==='function'&&!target.reportValidity()){inform('Complétez les champs obligatoires indiqués dans le formulaire.',context,'error');return{handled:true,denied:true};}
          target.requestSubmit(buttons[0]);
        }else target.click();
        // The existing handler owns validation, persistence and the result window.
        return{handled:true,delegated:true};
      }catch(_){inform('Le raccourci n’a pas pu effectuer cette action. Votre saisie reste ouverte.',context,'error');return{handled:true,denied:true};}
      finally{busy=false;}
    }
    async function save(){const context=inspect();if(context.priority||!context.active||context.sensitive&&context.surfaceId!=='account-dialog'){inform(refusal(context),context);return{handled:true,denied:true};}const spec=resolveSave(context);if(!spec){inform(refusal(context),context);return{handled:true,denied:true};}return execute(spec,context);}
    function searchField(context){
      if(!context.active||context.priority||context.sensitive)return false;
      const preferred={courrier:'input[data-q]',personnel:'#siga-staff-q',office:'[data-office-search]',finance:'[data-finance-filter="search"]',decisions:'[data-decisions-filter="search"]',resources:'[data-res-filter="query"]',pilotage:'#hub-query',guides:'#hub-guide-query',training:'#training-query'}[context.module];
      let fields=preferred?[...(context.surface?.querySelectorAll(preferred)||[])].filter(visible):[];
      if(fields.length!==1)fields=[...(context.surface?.querySelectorAll('input[type="search"]')||[])].filter(visible);
      return fields.length===1?fields[0]:null;
    }
    function canUseGlobalShortcut(event){const context=inspect();return!ignored(event)&&!context.priority&&!context.sensitive&&context.surfaceId==='app';}
    async function handle(event){
      if(ignored(event,false))return false;
      const key=String(event.key||'').toLowerCase(),primary=event.ctrlKey||event.metaKey;
      if(event.repeat){const context=inspect(),owned=key==='f1'&&!primary||primary&&(['s','/','?','k'].includes(key)||key==='f'&&searchField(context)||key==='p'&&(context.priority||context.sensitive||context.protectedPrint||['account-dialog','modal','siga-feedback-dialog'].includes(context.surfaceId)||exportSpecs(context).some(choice=>choice.format==='pdf')));if(owned){event.preventDefault();event.stopPropagation?.();return true;}return false;}
      if(!primary&&!event.shiftKey){const button=event.target?.closest?.('[data-keyboard-tab]');if(dialog?.open&&button&&['arrowleft','arrowright','home','end'].includes(key)){event.preventDefault();tab=key==='home'?'keys':key==='end'?'exports':tab==='keys'?'exports':'keys';draw();focusTab();return true;}}
      if(key==='f1'&&!primary||primary&&['/','?'].includes(key)){event.preventDefault();event.stopPropagation?.();openHelp();return true;}
      if(!primary)return false;
      if(key==='s'){
        event.preventDefault();event.stopPropagation?.();if(event.shiftKey)openHelp({tab:'exports'});else await save();return true;
      }
      const context=inspect();
      if(event.shiftKey){if(key==='p'&&(context.priority||context.sensitive||context.protectedPrint||['account-dialog','modal','siga-feedback-dialog'].includes(context.surfaceId))){event.preventDefault();inform('Fermez la fenêtre protégée avant d’imprimer un document.',context);return true;}return false;}
      if(key==='k'&&!canUseGlobalShortcut(event)){event.preventDefault();event.stopPropagation?.();inform('Fermez la fenêtre courante avant d’utiliser la recherche générale.',context);return true;}
      const field=key==='f'?searchField(context):null;if(field){event.preventDefault();field.focus({preventScroll:false});field.select?.();return true;}
      if(key==='p'){
        if(context.priority||context.sensitive||context.protectedPrint||['account-dialog','modal','siga-feedback-dialog'].includes(context.surfaceId)){event.preventDefault();inform('Fermez la fenêtre protégée avant d’imprimer un document.',context);return true;}
        const choices=exportSpecs(context).filter(choice=>choice.format==='pdf');if(!choices.length)return false;
        event.preventDefault();event.stopPropagation?.();if(choices.length===1)await execute(choices[0],context);else openHelp({tab:'exports'});return true;
      }
      return false;
    }
    function refresh(){
      scheduled=false;if(!doc)return;const context=inspect(),spec=context.active?resolveSave(context):null;
      if(spec){const target=context.surface?.querySelector(spec.api==='account'?'[data-account-save]':spec.api==='letter-draft'?'[data-act="draft"]':spec.form?spec.form+' button[type="submit"]':spec.selector);if(visible(target)){target.setAttribute('aria-keyshortcuts','Control+s Meta+s');if(!target.dataset.keyboardTitle){target.dataset.keyboardTitle='true';target.title=(target.title||target.textContent.trim())+' · Ctrl / ⌘ + S';}}}
    }
    doc?.addEventListener('keydown',handle,true);
    doc?.addEventListener('click',event=>{
      const button=event.target.closest?.('[data-keyboard-help],[data-keyboard-close],[data-keyboard-tab],[data-keyboard-export],[data-keyboard-training]');if(!button)return;
      if(button.hasAttribute('data-keyboard-help'))return openHelp();if(button.hasAttribute('data-keyboard-close'))return close();
      if(button.hasAttribute('data-keyboard-training')){const context=inspect();if(!active())return inform('Connectez-vous pour ouvrir les manuels de votre espace.',context);close();if(typeof env.openTraining!=='function')return inform('Le centre Formation est momentanément indisponible.',context);return Promise.resolve().then(()=>env.openTraining()).catch(()=>inform('Les manuels ne peuvent pas être ouverts. Votre saisie reste conservée.',context));}
      if(button.dataset.keyboardTab){tab=button.dataset.keyboardTab;draw();focusTab();return;}
      if(button.dataset.keyboardExport){const original=origin,choice=exportSpecs(original||{active:false}).find(item=>item.id===button.dataset.keyboardExport);close();const current=inspect();if(!choice||current.userId!==original?.userId||current.module!==original?.module||current.surface!==original?.surface||!exportSpecs(current).some(item=>item.id===choice.id))return inform('La vue ou les droits ont changé. Rouvrez le choix des exports.',current);execute(choice,current);}
    });
    if(env.MutationObserver&&doc?.body)new env.MutationObserver(()=>{if(!scheduled){scheduled=true;(env.requestAnimationFrame||setTimeout)(refresh);}}).observe(doc.body,{childList:true,subtree:true});
    refresh();
    return Object.freeze({openHelp,openExports:()=>openHelp({tab:'exports'}),close,saveCurrent:save,handle,refresh,canUseGlobalShortcut,getState:()=>({open:Boolean(dialog?.open),tab,busy,lastAction,module:origin?.module||env.getRoute?.()?.module||'courrier',exports:origin?exportSpecs(origin).map(({id,label,format})=>({id,label,format})):[]})});
  }
  if(typeof module==='object'&&module.exports)module.exports={SHORTCUTS,ignored,sensitive,resolveSave,exportSpecs,createKeyboard};
  else root.SigaKeyboard=createKeyboard({document:root.document,getUser:()=>typeof U==='undefined'?null:U,isActive:()=>typeof sigaActiveSession==='function'&&sigaActiveSession(),getRoute:()=>({module:typeof SIGA_MOD==='undefined'?'courrier':SIGA_MOD,screen:typeof V==='undefined'?'list':V.screen}),account:()=>root.SigaAccount,openTraining:()=>root.SigaTraining?.open?.(),saveLetter:()=>{if(typeof SIGA_draftTimer!=='undefined')clearTimeout(SIGA_draftTimer);return typeof sigaAutoSaveDraft==='function'?sigaAutoSaveDraft():false;},printLetter:()=>root.SigaPrintLetter?.(),canPrintLetter:()=>typeof root.SigaPrintLetter==='function',notify:(message,options)=>{if(typeof toast==='function')toast(message,options);},getComputedStyle:node=>root.getComputedStyle(node),MutationObserver:root.MutationObserver,requestAnimationFrame:callback=>root.requestAnimationFrame(callback)});
})(typeof window!=='undefined'?window:globalThis);
