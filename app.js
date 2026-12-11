'use strict';
const PROJECT_URL = 'https://lnlaqrljtwrxtfsyotnn.supabase.co';
const PUBLISHABLE_KEY = "sb_publishable_wXilWOoEC4fEBswRNtnWAw_MRQ0AooI";
const get = (id) => document.getElementById(id);
let sb, refreshing = false, currentId = null, mayReviewAliases=false;
const modules = [
  {id:'ranking', title:'OPTSCH Ranking',symbol:'♠',description:'Ranglijsten, voorrondes, persoonlijke statistieken en de finale.',url:'./ranking/'},
  {id:'osc',title:'OSC',symbol:'♣',description:'Sit & Go-competitie, deelnemers, lotingen, speeldata, kwalificaties en uitslagen.',url:'./osc-spelers/'},
  {id:'ohc',title:'OPTSCH Heads-Up Cup',symbol:'♦',description:'De knock-out cup: loting, wedstrijden, toernooischema en archief.',url:'./ohc/'},
  {id:'supercup',title:'OPTSCH Supercup',symbol:'🏆',description:'De winnaars van OSC, Ranking en Rankingfinale spelen om de Supercup.',url:'./supercup/'}
];
function status(text){get('status').textContent=text||'';}
function show(name){for(const id of ['login-panel','pending','dashboard'])get(id).hidden=id!==name;}
function escapeHtml(text){return String(text??'').replace(/[&<>"']/g,(c)=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));}
function card(m){return '<article class="card"><span class="symbol" aria-hidden="true">'+m.symbol+'</span><h3>'+m.title+'</h3><p>'+m.description+'</p><a class="card-link" href="'+m.url+'">Open competitie</a></article>';}
async function load(){
  if(refreshing)return; refreshing=true;
  try {
    const {data:{session},error:sessionError}=await sb.auth.getSession();
    if(sessionError)throw sessionError;
    const user=session?.user;
    if(!user){mayReviewAliases=false;currentId=null;get('logout').hidden=true;get('session-name').textContent='';status('');show('login-panel');return;}
    currentId=user.id;
    get('session-name').textContent=user.email||'Ingelogd';
    get('logout').hidden=false;
    const {data:profile,error:profileError}=await sb.from('profiles')
      .select('role,display_name,player_id').eq('id',user.id).maybeSingle();
    if(profileError)throw profileError;
    const allowed=['admin','player'];
    if(!profile||!allowed.includes(profile.role)){mayReviewAliases=false;status('');show('pending');return;}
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
    const isRankingManager=hasModule('ranking');
    const isOscManager=hasModule('osc');
    const isOhcManager=hasModule('ohc');
    const isCashManager=hasModule('cashgame');
    const isGeneralManager=isHeadAdmin||Boolean(generalResult.data?.user_id);
    const mayReviewSeasons=!seasonApprovers.error&&Boolean(seasonApprovers.data?.length);
    get('season-management-shortcut').hidden=!mayReviewSeasons;
    get('general-management-shortcut').hidden=!isGeneralManager;
    mayReviewAliases=isRankingManager||isOscManager||isOhcManager;
    get('identity-management-shortcut').hidden=!(isGeneralManager||isCashManager);
    await loadNotificationNotice();
    // De Supercup is uitsluitend een actieve tegel als er een niet-gearchiveerde
    // editie bestaat. Afgesloten edities staan alleen onder Seizoensarchief.
    if(supercupResult.error)console.warn('Supercupseizoenen laden mislukt:',supercupResult.error.message);
    const cupEditions=supercupResult.error?[]:(supercupResult.data||[]);
    const hasActiveSupercup=cupEditions.some(e=>e.archived_at===null);
    const visible=modules.filter(m=>m.id!=='supercup'||hasActiveSupercup);
    get('competition-cards').innerHTML=visible.map(card).join('')+(isOscManager?'<article class="card"><span class="symbol" aria-hidden="true">♣</span><h3>OSC-beheer</h3><p>Beheer deelnemers, lotingen en uitslagen.</p><a class="card-link" href="./osc/">Open OSC-beheer</a></article>':'')+(isCashManager?
      '<article class="card"><span class="symbol" aria-hidden="true">♥</span><h3>Cashgamebeheer</h3><p>Het doorlopende cashgamebeheer met eigen toegangsrechten.</p><a class="card-link" href="https://barloss94.github.io/optschcg/">Open Cashgamebeheer</a></article>':'');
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
      '<a class="archive-link" href="./osc-spelers/">OSC-archief</a>'+
      '<a class="archive-link" href="./ohc/">OHC-archief</a>'+
      cupEditions.filter(e=>e.archived_at!==null).map(e=>
        '<a class="archive-link" href="./supercup/?jaar='+encodeURIComponent(String(e.year))+
        '">Supercup '+escapeHtml(e.year)+'</a>').join('');
    status(''); show('dashboard');
  }catch(error){status('Toegang kon niet worden gecontroleerd. '+(error?.message||'Probeer opnieuw.'));show('login-panel');}
  finally{refreshing=false;}
}
async function loadAliasNotice(){
  const section=get('identity-management-shortcut');
  if(!section)return;
  let notice=get('alias-notice');
  if(!notice){
    notice=document.createElement('a');notice.id='alias-notice';notice.href='./spelerbeheer/#alias-controle';
    notice.className='admin-link';notice.setAttribute('role','status');notice.style.cssText='display:block;margin-top:8px;font-weight:700;color:#e4c27a;';
    section.append(notice);
  }
  notice.hidden=true;
  if(!mayReviewAliases)return;
  const {data,error}=await sb.rpc('optsch_pending_alias_reviews');
  if(error){notice.textContent='Aliasmeldingen konden niet worden geladen · open spelersbeheer';notice.hidden=false;return;}
  const rows=Array.isArray(data)?data:[];
  if(rows.length){
    const pending=rows.filter(r=>r.status==='pending').length;
    const local=rows.length-pending;
    notice.textContent=(pending?pending+(pending===1?' mogelijke alias':' mogelijke aliassen')+' ter beoordeling':'')+(pending&&local?' · ':'')+(local?local+' lokale correctie(s) nodig':'')+' — bekijken';
    notice.hidden=false;
  }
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
  await load();
  document.addEventListener('visibilitychange',()=>{if(!document.hidden&&currentId&&!get('dashboard').hidden)void loadNotificationNotice();});
  window.setInterval(()=>{if(!document.hidden&&mayReviewAliases)void loadAliasNotice();},60000);
}
document.addEventListener('DOMContentLoaded',()=>{void start();});