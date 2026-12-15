'use strict';
const PROJECT_URL = 'https://lnlaqrljtwrxtfsyotnn.supabase.co';
const PUBLISHABLE_KEY = "sb_publishable_wXilWOoEC4fEBswRNtnWAw_MRQ0AooI";
const get = (id) => document.getElementById(id);
let sb, refreshing = false, currentId = null, recovering = false;
const initialRecovery=new URLSearchParams(location.hash.slice(1));
const recoveryRequested=initialRecovery.get('type')==='recovery'||initialRecovery.has('error_code');
const forgotRequested=new URL(location.href).searchParams.get('wachtwoord')==='vergeten';
const modules = [
  {id:'ranking', title:'OPTSCH Ranking',symbol:'♠',description:'Ranglijsten, voorrondes, persoonlijke statistieken en de finale.',url:'./ranking/'},
  {id:'osc',title:'OSC',symbol:'♣',description:'Sit & Go-competitie, deelnemers, lotingen, speeldata, kwalificaties en uitslagen.',url:'./osc/'},
  {id:'ohc',title:'OPTSCH Heads-Up Cup',symbol:'♦',description:'De knock-out cup: loting, wedstrijden, toernooischema en archief.',url:'./ohc/'},
  {id:'supercup',title:'OPTSCH Supercup',symbol:'🏆',description:'De winnaars van OSC, Ranking en Rankingfinale spelen om de Supercup.',url:'./supercup/'}
];
function status(text){get('status').textContent=text||'';}
function show(name){for(const id of ['login-panel','pending','dashboard','forgot-panel','recovery-panel'])get(id).hidden=id!==name;}
function escapeHtml(text){return String(text??'').replace(/[&<>"']/g,(c)=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));}
function card(m){return '<article class="card"><span class="symbol" aria-hidden="true">'+m.symbol+'</span><h3>'+m.title+'</h3><p>'+m.description+'</p><a class="card-link" href="'+m.url+'">Open competitie</a></article>';}
async function load(){
  if(refreshing||recovering)return; refreshing=true;
  try {
    const {data:{session},error:sessionError}=await sb.auth.getSession();
    if(sessionError)throw sessionError;
    const user=session?.user;
    if(!user){currentId=null;get('logout').hidden=true;get('session-name').textContent='';status('');show(forgotRequested?'forgot-panel':'login-panel');window.optschTestRoles?.mount(sb);return;}
    currentId=user.id;
    window.optschTestRoles?.mount(sb);
    get('session-name').textContent=user.email||'Ingelogd';
    get('logout').hidden=false;
    const {data:profile,error:profileError}=await sb.from('profiles')
      .select('role,display_name,player_id').eq('id',user.id).maybeSingle();
    if(profileError)throw profileError;
    const allowed=['admin','player'];
    if(!profile||!allowed.includes(profile.role)){status('');show('pending');return;}
    const isHeadAdmin=profile.role==='admin';
    // Functierechten staan per onderdeel in een eigen tabel en veranderen de
    // basisrol Speler niet. Alleen technische admin krijgt een globale override.
    const [modulesResult,generalResult,supercupResult,seasonApprovers]=await Promise.all([
      sb.from('optsch_module_managers').select('module').eq('user_id',user.id),
      sb.from('optsch_general_managers').select('user_id').eq('user_id',user.id).maybeSingle(),
      sb.from('supercup_editions').select('year,archived_at').order('year',{ascending:false}),
      sb.from('optsch_season_approvers').select('competition').eq('user_id',user.id)
    ]);
    if(modulesResult.error)throw modulesResult.error;
    if(generalResult.error)throw generalResult.error;
    const assigned=new Set((modulesResult.data||[]).map(entry=>entry.module));
    const hasModule=id=>isHeadAdmin||assigned.has(id);
    const isCashManager=hasModule('cashgame');
    const isGeneralManager=isHeadAdmin||Boolean(generalResult.data?.user_id);
    const mayReviewSeasons=!seasonApprovers.error&&Boolean(seasonApprovers.data?.length);
    get('season-management-shortcut').hidden=!mayReviewSeasons;
    get('general-management-shortcut').hidden=!isGeneralManager;
    get('identity-management-shortcut').hidden=!isGeneralManager;
    await loadNotificationNotice();
    // De Supercup is uitsluitend een actieve tegel als er een niet-gearchiveerde
    // editie bestaat. Afgesloten edities staan alleen onder Seizoensarchief.
    if(supercupResult.error)console.warn('Supercupseizoenen laden mislukt:',supercupResult.error.message);
    const cupEditions=supercupResult.error?[]:(supercupResult.data||[]);
    const hasActiveSupercup=cupEditions.some(e=>e.archived_at===null);
    const visible=modules.filter(m=>m.id!=='supercup'||hasActiveSupercup);
    get('competition-cards').innerHTML=visible.map(card).join('')+(isCashManager?
      '<article class="card"><span class="symbol" aria-hidden="true">♥</span><h3>Cashgame</h3><p>De afzonderlijke Cashgame-app met eigen toegangsrechten.</p><a class="card-link" href="https://barloss94.github.io/optschcg/">Open Cashgame</a></article>':'');
    const roleLabels=[
      isHeadAdmin?'Technisch admin':'Speler',
      ...(isGeneralManager?['Algemeen OPTSCH-beheer']:[]),
      ...(['ranking','osc','ohc','cashgame','supercup'].filter(id=>!isHeadAdmin&&assigned.has(id)).map(id=>({
        ranking:'Rankingbeheer',osc:'OSC-beheer',ohc:'OHC-beheer',cashgame:'Cashgamebeheer',supercup:'Supercupbeheer'
      })[id]))
    ];
    get('role-text').textContent=roleLabels.join(' · ');
    if(isGeneralManager)await loadGuests();
    get('archives').innerHTML='<a class="archive-link" href="./ranking/">Ranking 2026</a>'+
      '<a class="archive-link" href="./osc/">OSC-archief</a>'+
      '<a class="archive-link" href="./ohc/">OHC-archief</a>'+
      cupEditions.filter(e=>e.archived_at!==null).map(e=>
        '<a class="archive-link" href="./supercup/?jaar='+encodeURIComponent(String(e.year))+
        '">Supercup '+escapeHtml(e.year)+'</a>').join('');
    status(''); show('dashboard');
  }catch(error){status('Toegang kon niet worden gecontroleerd. '+(error?.message||'Probeer opnieuw.'));show('login-panel');}
  finally{refreshing=false;}
}
async function loadNotificationNotice(){
  const badge=get('notification-count'),summary=get('notification-summary');
  if(!badge||!summary)return;
  badge.hidden=true;
  const {data,error}=await sb.rpc('optsch_notifications_state');
  if(error){summary.textContent='Open het meldingencentrum om je instellingen te bekijken.';return;}
  const count=Number(data?.unread||0);
  badge.hidden=count===0;badge.textContent=String(count);
  summary.textContent=count?count+' ongelezen melding'+(count===1?'':'en')+'. Bekijk je berichten en openstaande acties.':'Bekijk je meldingen en algemene browserinstellingen.';
}
async function stopThisBrowserPush(){
  try{
    if(!('serviceWorker' in navigator)||localStorage.getItem('optsch-push-account')!==currentId)return;
    const reg=await navigator.serviceWorker.getRegistration(new URL('./',location.href).href);
    if(!reg||reg.scope!==new URL('./',location.href).href)return;
    const sub=await reg.pushManager.getSubscription();
    if(sub){try{await sb.rpc('optsch_notification_unsubscribe',{p_endpoint:sub.endpoint});}finally{await sub.unsubscribe();}}
    localStorage.removeItem('optsch-push-account');
  }catch(e){console.warn('Browserpush afmelden mislukt',e.message);}
}
async function loadGuests(){
  const target=get('pending-guests');
  target.textContent='Gasten laden…';
  const {data,error}=await sb.from('profiles')
    .select('id,email,display_name,created_at')
    .eq('role','viewer').order('created_at',{ascending:true});
  if(error){target.textContent='Gasten laden mislukt: '+error.message;return;}
  if(!data?.length){target.textContent='Er zijn geen gasten die op goedkeuring wachten.';return;}
  target.innerHTML=data.map(p=>
    '<div class="guest-row"><div><strong>'+escapeHtml(p.display_name||p.email||'Gast')+
    '</strong><p>'+escapeHtml(p.email||'')+'</p></div>'+
    '<button type="button" class="button primary" data-approve-guest="'+escapeHtml(p.id)+
    '">Goedkeuren als speler</button></div>'
  ).join('');
}
async function start(){
  if(!window.supabase?.createClient){status('De inlogmodule kon niet worden geladen. Controleer de internetverbinding.');return;}
  sb=window.supabase.createClient(PROJECT_URL,PUBLISHABLE_KEY);
  if(recoveryRequested){recovering=true;status('');show('recovery-panel');if(initialRecovery.has('error_code'))get('recovery-status').textContent='De herstellink is ongeldig of verlopen. Vraag een nieuwe link aan.';}
  sb.auth.onAuthStateChange((event,session)=>{
    if(event==='PASSWORD_RECOVERY'&&session?.user){
      recovering=true;status('');show('recovery-panel');get('recovery-form').hidden=false;get('recovery-status').textContent='';
    }
  });
  get('forgot-link').addEventListener('click',event=>{event.preventDefault();get('forgot-form').elements.email.value=get('login-form').elements.email.value;status('');show('forgot-panel');});
  get('forgot-form').addEventListener('submit',async event=>{
    event.preventDefault();const form=event.currentTarget,button=form.querySelector('button');button.disabled=true;get('forgot-status').textContent='';
    try{const email=String(new FormData(form).get('email')).trim();const {error}=await sb.auth.resetPasswordForEmail(email,{redirectTo:new URL('./',location.href).href});if(error)throw error;
      get('forgot-status').textContent='Als dit e-mailadres bij een account hoort, ontvang je een herstellink. Controleer ook je spammap.';
    }catch(error){get('forgot-status').textContent='Aanvragen is momenteel niet gelukt. Probeer het later opnieuw.';}finally{button.disabled=false;}
  });
  get('recovery-form').addEventListener('submit',async event=>{
    event.preventDefault();if(!recovering)return;const form=event.currentTarget,data=new FormData(form),password=String(data.get('password')),button=form.querySelector('button');
    if(password.length<8||password!==String(data.get('confirm'))){get('recovery-status').textContent='Gebruik minimaal 8 tekens en zorg dat beide wachtwoorden gelijk zijn.';return;}
    button.disabled=true;
    try{const {error}=await sb.auth.updateUser({password});if(error)throw error;form.reset();form.hidden=true;get('recovery-status').textContent='Je wachtwoord is gewijzigd. Je kunt opnieuw inloggen.';await sb.auth.signOut();history.replaceState(null,'',new URL('./',location.href).href);const a=document.createElement('a');a.href='./';a.textContent='Opnieuw inloggen';get('recovery-status').append(' ',a);}
    catch(error){get('recovery-status').textContent='Het wachtwoord kon niet worden gewijzigd. Vraag zo nodig een nieuwe herstellink aan.';}finally{button.disabled=false;}
  });
  get('login-form').addEventListener('submit',async(e)=>{
    e.preventDefault();get('login-error').textContent='';
    const data=new FormData(e.currentTarget);
    const button=e.currentTarget.querySelector('button');button.disabled=true;
    try{const response=await sb.auth.signInWithPassword({email:String(data.get('email')).trim(),password:String(data.get('password'))});
      if(response.error)throw response.error;await load();
    }catch(error){get('login-error').textContent=error.message||'Inloggen mislukt.';}finally{button.disabled=false;}
  });
  get('logout').addEventListener('click',async()=>{await stopThisBrowserPush();await sb.auth.signOut();await load();});
  get('pending-guests').addEventListener('click',async(event)=>{
    const button=event.target.closest('button[data-approve-guest]');
    if(!button||button.disabled)return;
    const id=button.dataset.approveGuest;
    if(!confirm('Dit gastaccount toelaten als OPTSCH-speler?'))return;
    button.disabled=true;
    const {error}=await sb.rpc('optsch_approve_guest',{p_guest_id:id});
    if(error){get('guest-message').textContent='Goedkeuren mislukt: '+error.message;button.disabled=false;return;}
    get('guest-message').textContent='Gast is goedgekeurd als speler.';
    await loadGuests();
  });
  sb.auth.onAuthStateChange((event,session)=>{const uid=session?.user?.id||null;
    if(event==='SIGNED_OUT'||(event==='SIGNED_IN'&&uid!==currentId))setTimeout(()=>{void load();},0);
  });
  if(!recovering)await load();
  document.addEventListener('visibilitychange',()=>{if(!document.hidden&&currentId&&!get('dashboard').hidden)void loadNotificationNotice();});
}
document.addEventListener('DOMContentLoaded',()=>{void start();});