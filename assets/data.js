
const $=s=>document.querySelector(s);
const esc=s=>String(s??'').replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
const KG=s=>s.replace(/Kinshasa\/Gombe/g,'<u>Kinshasa/Gombe</u>');
const lines=s=>String(s||'').split('\n').map(x=>x.trim()).filter(Boolean);
const nl=s=>esc(s).replace(/\n/g,'<br>');
const D=i=>new Date(i+'T12:00:00');
const fmtW=i=>i?D(i).toLocaleDateString('fr-FR',{weekday:'long',day:'numeric',month:'long',year:'numeric'}).replace(/ 1 /,' 1er '):'………………';
const fmtH=i=>{if(!i)return'……';const d=D(i),m=d.toLocaleDateString('fr-FR',{month:'long'});return String(d.getDate()).padStart(2,'0')+' '+m[0].toUpperCase()+m.slice(1)+' '+d.getFullYear()};
const hr=t=>t?t.replace(':','h'):'……h……';
const dateISO=d=>`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
const validDate=s=>typeof s==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(s)&&Number.isFinite(D(s).getTime())&&dateISO(D(s))===s;
const work=(a,b)=>{if(!validDate(a)||!validDate(b)||a>b)return null;const start=D(a),end=D(b),utc=d=>Date.UTC(d.getFullYear(),d.getMonth(),d.getDate()),days=Math.round((utc(end)-utc(start))/864e5)+1;let n=Math.floor(days/7)*5;for(let i=0;i<days%7;i++){const day=(start.getDay()+i)%7;if(day>0&&day<6)n++}return n};
const NU=['zéro','un','deux','trois','quatre','cinq','six','sept','huit','neuf','dix','onze','douze','treize','quatorze','quinze','seize'];
function nw(n){n=+n;if(n<17)return NU[n];if(n<20)return'dix-'+NU[n-10];const T={20:'vingt',30:'trente',40:'quarante',50:'cinquante'};
 if(n<60){const t=n-n%10,u=n%10;return T[t]+(u?(u===1?' et un':'-'+NU[u]):'')}
 if(n<80){const r=n-60;return'soixante'+(r===0?'':r===1?' et un':r===11?' et onze':'-'+nw(r))}
 if(n===80)return'quatre-vingts';if(n<100)return'quatre-vingt-'+nw(n-80);return String(n)}
const NUM=n=>(n===null||n===''||isNaN(n))?'…… (……)':`${nw(n)} (${n})`;
const Y=new Date().getFullYear();

const T={
conge:{l:'Demande de congé',f:[
 ['type','Type de congé','select',['annuel','de circonstance','de maladie','de maternité','de paternité','sans solde']],
 ['exercice','Exercice (année)','number'],['debut','Premier jour de congé','date'],
 ['jours','Nombre de jours ouvrables (laisser vide : 30, ou 45 si cumul)','number'],
 ['fin','Dernier jour de congé (pour les congés non annuels)','date'],
 ['cumul','Cumuler les congés de l’exercice précédent','check'],
 ['pecule','Mentionner le pécule de congé','check'],
 ['motif','Motif (facultatif)','area'],['interim','Intérim assuré par (facultatif)','text'],['adresse','Adresse pendant le congé (facultatif)','text']],
 c:v=>`Demande de congé ${v.type||'annuel'}`,
 b:v=>{const ty=v.type||'annuel',ex=+v.exercice||Y;
  const n=v.jours?+v.jours:ty==='annuel'?(v.cumul?45:30):work(v.debut,v.fin);const N=NUM(n);
  const p1=`J’ai l’honneur de soumettre à votre haute appréciation la présente demande de congé ${esc(ty)} de ${N} jours ouvrables${ty==='annuel'?`, au titre de l’exercice ${ex}`:''}. À cet effet, je sollicite votre autorisation afin de bénéficier dudit congé à compter du ${fmtW(v.debut)}, pour une période de ${N} jours ouvrables, excluant les samedis et dimanches, conformément aux modalités administratives applicables.`;
  const p2=ty==='annuel'?`Cette demande se fonde sur les articles 26, 27 et 31 de la Loi n°16/013 du 15 juillet 2016 portant statut des agents de carrière des services publics de l’État${v.cumul?` : n’ayant bénéficié d’aucun congé au titre de l’exercice ${ex-1}, je sollicite le cumul des congés de reconstitution des exercices ${ex-1} et ${ex} (2 × 30 jours ouvrables), ce cumul pouvant s’étendre sur les trois quarts au moins de la durée due, soit quarante-cinq (45) jours ouvrables`:''}.${v.pecule?` Je ne sollicite le pécule de congé (articles 51, point 9, et 63 de ladite loi) que pour autant qu’il soit applicable ; à défaut, la présente demande demeure inchangée.`:''}`:'';
  return[p1,p2,v.motif?`Cette demande est motivée par ce qui suit : ${nl(v.motif)}`:'',
  `Je demeure naturellement disposé à prendre toutes les dispositions nécessaires en vue d’assurer, avant mon départ, la transmission des dossiers relevant de mes attributions ainsi que la continuité des activités de mon service, dans le respect des exigences de fonctionnement de l’administration.${v.interim?` Durant mon absence, l’intérim sera assuré par ${esc(v.interim)}.`:''}${v.adresse?` Pendant cette période, je serai joignable à l’adresse suivante : ${esc(v.adresse)}.`:''}`]}},
sortie:{l:'Autorisation de sortie',f:[
 ['dateS','Date de la sortie','date'],['hs','Heure de sortie','time'],['hr','Heure de retour prévue','time'],
 ['motif','Motif','select',['raison personnelle','rendez-vous médical','démarche administrative','raison familiale','autre raison']],
 ['prec','Précision (facultatif)','text']],
 c:()=>'Demande d’autorisation de sortie',
 b:v=>[`J’ai l’honneur de soumettre à votre haute appréciation la présente demande d’autorisation de sortie. À cet effet, je sollicite votre autorisation afin de m’absenter du service le ${fmtW(v.dateS)}, de ${hr(v.hs)} à ${hr(v.hr)}, pour ${esc(v.motif||'raison personnelle')}${v.prec?' ('+esc(v.prec)+')':''}.`,
  `Je demeure disposé à reprendre mon service dès mon retour et à assurer la continuité des activités relevant de mes attributions.`]},
etat:{l:'État de besoin',f:[['items','Articles demandés (désignation et quantité)','items'],['just','Justification (facultatif)','area']],
 c:()=>'État de besoin',
 b:(v,S)=>[`J’ai l’honneur de soumettre à votre haute appréciation l’état de besoin ci-dessous, nécessaire au bon fonctionnement ${v.bureau?'du bureau '+esc(v.bureau):'de mon bureau'}${v.just?' : '+esc(v.just):''}.`,tableau(S.items)]},
aide:{l:'Demande d’aide sociale',f:[
 ['nature','Nature de l’aide','select',['frais médicaux','décès d’un proche','mariage','naissance','frais scolaires','sinistre','autre situation']],
 ['sit','Exposé de la situation','area'],['montant','Montant sollicité (facultatif)','text']],
 c:v=>`Demande d’aide sociale (${v.nature||'frais médicaux'})`,
 b:v=>[`J’ai l’honneur de soumettre à votre haute appréciation la présente demande d’aide sociale au titre de ${esc(v.nature||'frais médicaux')}.`,
  nl(v.sit||'………………………………………………………………'),
  v.montant?`Le montant sollicité s’élève à ${esc(v.montant)}.`:'']},
absence:{l:'Justification d’absence',f:[
 ['debut','Premier jour d’absence','date'],['fin','Dernier jour d’absence','date'],
 ['motif','Cause de l’absence','select',['maladie','deuil','raison familiale','empêchement majeur','autre cause']],
 ['det','Précisions (facultatif)','area']],
 c:()=>'Justification d’absence',
 b:v=>[`J’ai l’honneur de porter à votre haute attention que je me suis absenté(e) du service du ${fmtW(v.debut)} au ${fmtW(v.fin)}, pour cause de ${esc(v.motif||'maladie')}.`,
  v.det?nl(v.det):'',`Je vous prie de bien vouloir considérer cette absence comme justifiée.`]},
attest:{l:'Demande d’attestation',f:[
 ['att','Document demandé','select',['attestation de service','attestation de travail','attestation de prise de service']],
 ['usage','Usage prévu (facultatif)','text']],
 c:v=>`Demande d’${v.att||'attestation de service'}`,
 b:v=>[`J’ai l’honneur de soumettre à votre haute appréciation la présente demande de délivrance d’une ${esc(v.att||'attestation de service')}${v.usage?', destinée à '+esc(v.usage):''}.`]}
};
function tableau(it){const r=(it||[]).filter(x=>x[0]);if(!r.length)r.push(['………………','…']);
 return `<table class="tb" border="1" cellspacing="0" cellpadding="4" style="border-collapse:collapse;width:100%;font-style:normal;margin-bottom:12pt"><tr><th>N°</th><th>Désignation</th><th>Quantité</th></tr>${r.map((x,i)=>`<tr><td>${i+1}</td><td>${esc(x[0])}</td><td>${esc(x[1])}</td></tr>`).join('')}</table>`}

/* ===== Données fictives ===== */
let S,E,DB,V={role:'agent',screen:'list',tab:0,id:null,me:'cb1'};
const KEY='courier_rony_v1';
const AG={civ:'Mme',nom:'TSHIBOLA Grace',mat:'1.402.318',grade:'ATA 1',fonction:'Développeuse d’applications',bureau:'Base de données et études et développement des applications',division:'Systèmes d’information',tel:'+243 81 234 5678',co:'DANTIC'};
const COPY='Monsieur le Directeur de la Direction de la Documentation, Archives et Nouvelles Technologies de l’Information et de la Communication « DANTIC », au Secrétariat Général auprès du Président de la République\nAu Palais de la Nation à Kinshasa/Gombe';
const BASE={dest:'Monsieur le Secrétaire Général auprès du Président de la République',destAdr:'Palais de la Nation\nà Kinshasa/Gombe',adr:'Secrétariat Général auprès du Président de la République\nPalais de la Nation\nKinshasa/Gombe',ville:'Kinshasa',pecule:true,exercice:Y,copies:COPY,annexe:'',sal:'',qual:'',items:[['','']]};
const iso=(d=0)=>{const x=new Date();x.setDate(x.getDate()+d);return dateISO(x)};
const mkV=o=>JSON.parse(JSON.stringify({...BASE,...AG,date:iso(0),...o}));
const ago=h=>Date.now()-h*3600e3,Lg=(h,who,a,n)=>({t:ago(h),who,a,n});
const PERS={cb1:{n:'Mr Eric Kalala',t:'Chef de Bureau'},cb2:{n:'Mme Marie Nsimba',t:'Chef de Bureau'},cd:{n:'Mr Albert Mputu',t:'Chef de Division'}};
const DIR={by:'Dr Joseph Mbuyi'};
const OTH={cb1:'cb2',cb2:'cb1'};
function resolve(c){const P=DB.pres;if(c==='cd')return{id:'cd'};if(present(c))return{id:c};const o=OTH[c];if(P[c].dele&&present(o))return{id:o,dele:c};return{id:'cd',fall:c}}
const wNote=x=>x.dele?`en délégation de ${PERS[x.dele].n}`:x.fall?`en l’absence de ${PERS[x.fall].n} et de son suppléant`:'';
const fin=(id,owner,chef,h0,v)=>{const P=PERS[chef],nm=v.nom||AG.nom;return{id,tpl:'conge',owner,chef,status:'imprime',visa:{by:P.n,t:P.t,note:'',at:ago(h0-36)},sig:{by:DIR.by,at:ago(h0-60)},agsig:{at:ago(h0-70)},v:mkV(v),log:[Lg(h0,nm,'Création du courrier'),Lg(h0-1,nm,'Envoyé au secrétariat'),Lg(h0-6,'Secrétariat','Vérifié – transmis pour visa'),Lg(h0-36,P.n,'Visa hiérarchique apposé'),Lg(h0-60,DIR.by,'Signé électroniquement – transmis au secrétariat'),Lg(h0-62,'Secrétariat','Envoyé à l’agent pour signature finale'),Lg(h0-70,nm,'Signature finale apposée – retour au secrétariat pour impression'),Lg(h0-72,'Secrétariat','Imprimé et remis')]}};
function seed(){const A={at:ago(6)};return{n:11,pres:{cb1:{in:true,dele:false},cb2:{in:true,dele:false},cd:{in:true}},list:[
 {id:1,tpl:'conge',owner:'grace',chef:'cb1',status:'soumis',v:mkV({debut:iso(14),jours:'5',date:iso(-1)}),log:[Lg(26,'Agent','Création du courrier'),Lg(25,'Agent','Envoyé au secrétariat')]},
 {id:2,tpl:'sortie',owner:'patrick',chef:'cb2',status:'verifie',visa:{by:PERS.cb2.n,t:'Chef de Bureau',note:'',at:ago(6)},v:mkV({civ:'Mr',nom:'ILUNGA Patrick',mat:'1.388.052',grade:'ATA 2',fonction:'Analyste cybersécurité',bureau:'Sécurité informatique et cybersécurité',division:'Systèmes d’information',tel:'+243 99 111 2233',dateS:iso(2),hs:'10:00',hr:'14:00',motif:'rendez-vous médical'}),log:[Lg(30,'Patrick Ilunga','Création du courrier'),Lg(29,'Patrick Ilunga','Envoyé au secrétariat'),Lg(12,'Secrétariat','Vérifié et transmis pour visa','Orthographe corrigée.'),Lg(6,PERS.cb2.n,'Visa hiérarchique apposé')]},
 {id:3,tpl:'etat',owner:'joel',chef:'cd',status:'soumis',v:mkV({civ:'Mr',nom:'KASONGO Joël',mat:'1.351.774',grade:'ATA 2',fonction:'Chef de Bureau',bureau:'Administration et logistique',division:'Administration et Finances',tel:'+243 99 444 5566',qual:'Le Chef de Bureau',just:'renouvellement des consommables du bureau',items:[['Rames de papier A4','20'],['Cartouches d’encre','6'],['Câbles réseau RJ45 (5 m)','10']]}),log:[Lg(5,'Joël Kasongo','Création du courrier'),Lg(4,'Joël Kasongo','Envoyé au secrétariat')]},
 {id:4,tpl:'aide',owner:'grace',chef:'cb1',status:'retourne',comment:'Merci d’ajouter le justificatif des frais en annexe, puis de renvoyer.',v:mkV({nature:'frais scolaires',sit:'Mes enfants doivent régler la deuxième tranche des frais scolaires avant les examens, et ma situation actuelle ne me permet pas de la couvrir à temps.',montant:'300 USD'}),log:[Lg(52,'Agent','Création du courrier'),Lg(51,'Agent','Envoyé au secrétariat'),Lg(8,'Secrétariat','Renvoyé à l’agent','Merci d’ajouter le justificatif des frais en annexe, puis de renvoyer.')]},
 {id:5,tpl:'attest',owner:'grace',chef:'cb1',status:'agsign',visa:{by:PERS.cb1.n,t:'Chef de Bureau',note:'',at:ago(40)},sig:{by:DIR.by,at:ago(20)},v:mkV({att:'attestation de travail',usage:'un dossier de crédit bancaire'}),log:[Lg(70,'Agent','Création du courrier'),Lg(69,'Agent','Envoyé au secrétariat'),Lg(60,'Secrétariat','Vérifié et transmis pour visa'),Lg(40,PERS.cb1.n,'Visa hiérarchique apposé'),Lg(20,DIR.by,'Signé électroniquement – transmis au secrétariat'),Lg(10,'Secrétariat','Envoyé à l’agent pour signature finale')]},
 {id:6,tpl:'conge',owner:'dieudonne',chef:'cb1',status:'visa',v:mkV({civ:'Mr',nom:'BANZA Dieudonné',mat:'1.299.640',grade:'ATA 1',fonction:'Analyste programmeur',tel:'+243 99 777 8899',debut:iso(10),cumul:true}),log:[Lg(9,'Dieudonné Banza','Création du courrier'),Lg(8,'Dieudonné Banza','Envoyé au secrétariat'),Lg(2,'Secrétariat','Vérifié et transmis pour visa')]},
 {id:7,tpl:'attest',owner:'patrick',chef:'cb2',status:'signe',visa:{by:PERS.cb2.n,t:'Chef de Bureau',note:'',at:ago(9)},sig:{by:DIR.by,at:ago(2)},v:mkV({civ:'Mr',nom:'ILUNGA Patrick',mat:'1.388.052',grade:'ATA 2',fonction:'Analyste cybersécurité',bureau:'Sécurité informatique et cybersécurité',division:'Systèmes d’information',tel:'+243 99 111 2233',att:'attestation de service',usage:'une demande de bourse'}),log:[Lg(20,'Patrick Ilunga','Création du courrier'),Lg(19,'Patrick Ilunga','Envoyé au secrétariat'),Lg(14,'Secrétariat','Vérifié et transmis pour visa'),Lg(9,PERS.cb2.n,'Visa hiérarchique apposé'),Lg(2,DIR.by,'Signé électroniquement – transmis au secrétariat')]},
 fin(8,'grace','cb1',2400,{type:'annuel',jours:'10',debut:iso(-100),exercice:Y}),
 fin(9,'cb2','cd',90,{civ:'Mme',nom:'NSIMBA Marie',mat:'1.215.980',grade:'ATA 1',fonction:'Chef de Bureau',bureau:'Sécurité informatique et cybersécurité',tel:'+243 99 300 4002',type:'annuel',jours:'5',debut:iso(7),exercice:Y}),
 fin(10,'patrick','cb2',100,{civ:'Mr',nom:'ILUNGA Patrick',mat:'1.388.052',grade:'ATA 2',fonction:'Analyste cybersécurité',bureau:'Sécurité informatique et cybersécurité',division:'Systèmes d’information',tel:'+243 99 111 2233',type:'de maladie',debut:iso(-1),fin:iso(3)})
]}}
const USERS=[
 {id:'grace',u:'grace.tshibola',p:'Agent#2026',role:'agent',name:'Mme Grace Tshibola',chef:'cb1',prof:AG},
 {id:'patrick',u:'patrick.ilunga',p:'Agent#2027',role:'agent',name:'Mr Patrick Ilunga',chef:'cb2',prof:{civ:'Mr',nom:'ILUNGA Patrick',mat:'1.388.052',grade:'ATA 2',fonction:'Analyste cybersécurité',bureau:'Sécurité informatique et cybersécurité',division:'Systèmes d’information',tel:'+243 99 111 2233',co:'DANTIC'}},
 {id:'dieudonne',u:'dieudonne.banza',p:'Agent#2028',role:'agent',name:'Mr Dieudonné Banza',chef:'cb1',prof:{civ:'Mr',nom:'BANZA Dieudonné',mat:'1.299.640',grade:'ATA 1',fonction:'Analyste programmeur',bureau:'Base de données et études et développement des applications',division:'Systèmes d’information',tel:'+243 99 777 8899',co:'DANTIC'}},
 {id:'joel',u:'joel.kasongo',p:'Agent#2029',role:'agent',name:'Mr Joël Kasongo',chef:'cd',prof:{civ:'Mr',nom:'KASONGO Joël',mat:'1.351.774',grade:'ATA 2',fonction:'Chef de Bureau',bureau:'Administration et logistique',division:'Administration et Finances',tel:'+243 99 444 5566',co:'DANTIC'}},
 {id:'sec1',u:'clarisse.mavungu',p:'Secret#2026',role:'sec',name:'Clarisse Mavungu (Secrétariat)'},
 {id:'sec2',u:'rachel.tuta',p:'Secret#2027',role:'sec',name:'Rachel Tuta (Secrétariat)'},
 {id:'cb1',u:'eric.kalala',p:'Kalala#2026',role:'hier',me:'cb1',name:'Mr Eric Kalala',chef:'cd',prof:{civ:'Mr',nom:'KALALA Eric',mat:'1.201.455',grade:'ATA 1',fonction:'Chef de Bureau',bureau:'Base de données et études et développement des applications',division:'Systèmes d’information',tel:'+243 99 300 4001',co:'DANTIC'}},
 {id:'cb2',u:'marie.nsimba',p:'Nsimba#2026',role:'hier',me:'cb2',name:'Mme Marie Nsimba',chef:'cd',prof:{civ:'Mme',nom:'NSIMBA Marie',mat:'1.215.980',grade:'ATA 1',fonction:'Chef de Bureau',bureau:'Sécurité informatique et cybersécurité',division:'Systèmes d’information',tel:'+243 99 300 4002',co:'DANTIC'}},
 {id:'cd',u:'albert.mputu',p:'Mputu#2026',role:'hier',me:'cd',name:'Mr Albert Mputu'},
 {id:'dir',u:'directeur.mbuyi',p:'Mbuyi#2026',role:'dir',name:'Dr Joseph Mbuyi'}];
let U=null;try{U=USERS.find(x=>x.id===sessionStorage.getItem('courier_rony_user_v1'))||null}catch(e){}
if(U)V={role:U.role,screen:'list',tab:0,id:null,me:U.me||'cb1'};
function normalizeDB(value){
 if(!value||typeof value!=='object'||!Array.isArray(value.list)||!value.pres)return null;
 const statuses=['brouillon','soumis','visa','verifie','signe','agsign','pret','imprime','retourne'],seen=new Set();
 for(const r of value.list){
  if(!r||!Number.isSafeInteger(r.id)||r.id<1||seen.has(r.id)||!T[r.tpl]||!statuses.includes(r.status)||typeof r.owner!=='string'||!PERS[r.chef]||!r.v||typeof r.v.nom!=='string'||!Array.isArray(r.log))return null;
  seen.add(r.id);if(!Array.isArray(r.v.items))r.v.items=[['','']];
  if(r.v.items.some(x=>!Array.isArray(x)||x.length<2))return null;
  if(r.log.some(x=>!x||!Number.isFinite(x.t)||typeof x.a!=='string'||typeof x.who!=='string'))return null;
  const first=r.log[0];r.year=Number.isInteger(r.year)&&r.year>=1900&&r.year<=9999?r.year:first?new Date(first.t).getFullYear():validDate(r.v.date)?Number(r.v.date.slice(0,4)):Y;
 }
 for(const key of Object.keys(PERS))if(!value.pres[key]||typeof value.pres[key].in!=='boolean')return null;
 value.n=Math.max(Number.isSafeInteger(value.n)?value.n:1,1,...value.list.map(r=>r.id+1));return value;
}
let initialRegistry;
try{initialRegistry=localStorage.getItem(KEY);DB=normalizeDB(JSON.parse(initialRegistry))}catch(e){}
if(!DB){DB=normalizeDB(seed());if(initialRegistry===null){try{localStorage.setItem(KEY,JSON.stringify(DB))}catch(e){}}}
let savedState=JSON.stringify(DB);
const save=()=>{try{const state=JSON.stringify(DB);localStorage.setItem(KEY,state);savedState=state;return true}catch(e){DB=JSON.parse(savedState);return false}};
const byId=id=>DB.list.find(r=>r.id===id),refOf=r=>`DANTIC/${String(r.id).padStart(4,'0')}/${r.year||Y}`,lastOf=r=>r.log[r.log.length-1]||{t:Date.now()};
const when=t=>new Date(t).toLocaleString('fr-FR',{day:'2-digit',month:'short',hour:'2-digit',minute:'2-digit'});
const lg=(r,who,a,n)=>r.log.push({t:Date.now(),who,a,n:n||''});
const ST={brouillon:['Brouillon','#e9edf3','#33415c'],soumis:['Chez le secrétariat','#fff2bf','#5c4700'],visa:['Chez le supérieur','#e7def8','#43208f'],verifie:['Chez le Directeur','#dbe9fb','#14407a'],signe:['Signé · chez le secrétariat','#d9f2df','#17582b'],agsign:['Chez l’agent · signature','#ffe8cc','#7a3e00'],pret:['Prêt à imprimer','#d9f2df','#17582b'],imprime:['Imprimé et remis','#e9edf3','#33415c'],retourne:['À corriger','#fbdcdc','#8a1020']};
const chip=s=>`<span class="chip" style="background:${ST[s][1]};color:${ST[s][2]}">${ST[s][0]}</span>`;
const ROLES={agent:{n:'Agent',s:'Grace Tshibola',c:'var(--sky)',t:'#fff'},sec:{n:'Secrétariat DANTIC',s:'Vérif. et impression',c:'var(--sun)',t:'#14213d'},hier:{n:'Supérieur hiérarchique',s:'CB / CD',c:'#7a4fc9',t:'#fff'},dir:{n:'Directeur DANTIC',s:'Signature',c:'var(--red)',t:'#fff'}};
const cnt=k=>k==='agent'?DB.list.filter(r=>r.owner===(U&&U.id)&&['retourne','agsign'].includes(r.status)).length:k==='sec'?DB.list.filter(r=>['soumis','signe','pret'].includes(r.status)).length:k==='hier'?DB.list.filter(r=>(r.status==='visa'&&resolve(r.chef||'cb1').id===V.me)||(r.owner===U.id&&['retourne','agsign'].includes(r.status))).length:DB.list.filter(r=>r.status==='verifie'&&!r.saved).length;
