/* Local demonstration accounts. This does not replace a server authentication service. */
(function(root){
  'use strict';
  let applying=false;
  const modules=user=>typeof sigaAvailableModules==='function'?sigaAvailableModules(user):['courrier'];
  function applyPreferences(preferences){
    if(!preferences)return;
    applying=true;
    try{
      root.CourierAppearance?.setTheme(preferences.theme);
      if(root.CourierExperience?.setDensity)root.CourierExperience.setDensity(preferences.density);
      else{document.body.dataset.density=preferences.density;try{localStorage.setItem('courier-rony:density',preferences.density);}catch(_){}}
      document.body.dataset.accountReduceMotion=String(preferences.reduceMotion===true);
      root.dispatchEvent(new CustomEvent('siga:preferences-applied',{detail:{...preferences}}));
    }finally{applying=false;}
  }
  root.SigaAccountApplyPreferences=applyPreferences;
  root.SigaAccountModules=()=>modules(typeof U==='undefined'?null:U);
  root.SigaAccountModuleNames=()=>typeof sigaModuleNames==='undefined'?{}:{...sigaModuleNames};
  function invalidated(){
    root.SigaAccount?.clearSecrets?.('La session a changé. Les champs de mot de passe ont été effacés.');
    if(typeof U!=='undefined'&&U&&typeof sigaLockRevokedSession==='function')sigaLockRevokedSession();
  }
  let storage,sessionStorage;try{storage=root.localStorage;}catch(_){}try{sessionStorage=root.sessionStorage;}catch(_){}
  const auth=root.SigaAccountAuthModel?.createAuth({
    storage,sessionStorage,crypto:root.crypto,
    getAccounts:()=>USERS,isActive:user=>sigaIsActiveUser(user),getUser:()=>U,
    seedVerifiers:root.SigaAccountSeeds,getAllowedModules:modules,onInvalidated:invalidated
  });
  root.SigaAccountAuth=auth;
  const restored=auth?.restoreSession();
  U=restored?.ok?USERS.find(user=>user.id===restored.userId)||null:null;
  if(U){
    V={role:U.role,screen:'list',tab:0,id:null,me:U.me||'cb1'};const preferences=auth.getPreferences();applyPreferences(preferences);
    if(!new URLSearchParams(location.search).get('section')&&preferences?.homeModule&&modules(U).includes(preferences.homeModule)){
      SIGA_MOD=preferences.homeModule;V.screen=sigaServiceKeys.includes(SIGA_MOD)?SIGA_MOD:'list';
    }
  }
  else{try{sessionStorage.removeItem('siga_user_v1');}catch(_){}}
  root.addEventListener('storage',event=>{
    if(event.key!==root.SigaAccountAuthModel?.KEY&&event.key!==null)return;
    auth?.reload();
    if(U&&!auth?.isSessionValid(U.id))return invalidated();
    if(U)applyPreferences(auth.getPreferences());
  });
  root.addEventListener('courier:themechange',event=>{
    if(event.detail?.source&&event.detail.source!=='user')return;
    if(applying||!U||!auth?.isSessionValid(U.id))return;
    const result=auth.savePreferences({theme:root.CourierAppearance.getPreference()});
    if(!result.ok&&typeof toast==='function')toast(result.message,{kind:'error',title:'Préférence non enregistrée'});
  });
  root.addEventListener('courier:densitychange',event=>{
    if(applying||!U||!auth?.isSessionValid(U.id))return;
    const result=auth.savePreferences({density:event.detail.density});
    if(!result.ok&&typeof toast==='function')toast(result.message,{kind:'error',title:'Préférence non enregistrée'});
  });
  root.addEventListener('siga:authenticated',()=>{
    root.SigaAccount?.close?.(true);
    const preferences=auth?.getPreferences();applyPreferences(preferences);
    const requested=new URLSearchParams(location.search).get('section');
    if(!requested&&preferences?.homeModule&&modules(U).includes(preferences.homeModule)){
      SIGA_MOD=preferences.homeModule;V.screen=typeof sigaServiceKeys!=='undefined'&&sigaServiceKeys.includes(SIGA_MOD)?SIGA_MOD:'list';
    }
  });
  root.addEventListener('courier:pwa-state',event=>{
    if(event.detail?.updateAvailable)root.SigaAccount?.clearSecrets?.('Une mise à jour est prête. Les mots de passe saisis sont effacés et ne sont jamais sauvegardés.');
  });
  const checkSession=()=>{if(U&&!auth?.isSessionValid(U.id))invalidated();};
  root.addEventListener('focus',checkSession);
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)checkSession();});
})(window);
