'use strict';
const PROJECT_URL = 'https://lnlaqrljtwrxtfsyotnn.supabase.co';
const PUBLISHABLE_KEY = "sb_publishable_wXilWOoEC4fEBswRNtnWAw_MRQ0AooI";
const get = (id) => document.getElementById(id);
let sb, refreshing = false, currentId = null;
const modules = [
  {id:'ranking', title:'OPTSCH Ranking',symbol:'♠',description:'Ranglijsten, voorrondes, persoonlijke statistieken en de finale.',url:'./ranking/'},
  {id:'osc',title:'OSC',symbol:'♣',description:'Sit & Go-competitie, indelingen, kwalificaties, finales en beheer.',url:'./osc/'},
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
    if(!user){currentId=null;get('logout').hidden=true;get('session-name').textContent='';status('');show('login-panel');return;}
    currentId=user.id;
    get('session-name').textContent=user.email||'Ingelogd';
    get('logout').hidden=false;
    const {data:profile,error:profileError}=await sb.from('profiles')
      .select('role,display_name,player_id').eq('id',user.id).maybeSingle();
    if(profileError)throw profileError;
    const allowed=['admin','host','player'];
    if(!profile||!allowed.includes(profile.role)){status('');show('pending');return;}
    const isHeadAdmin=profile.role==='admin';
    const [oscResult,ohcResult,cashResult,supercupResult,seasonApprovers]=await Promise.all([
      sb.from('osc_app_users').select('id,role').eq('user_id',user.id).eq('active',true).maybeSingle(),
      sb.rpc('ohc_is_admin'),
      // Hoofdbeheerder ziet altijd alle onderdelen; overige gebruikers hebben
      // een expliciete cashgamebeheerdersrol nodig om de Cashgame-app te zien.
      sb.from('cashgame_host_access')
        .select('user_id')
        .eq('user_id',user.id)
        .maybeSingle(),
      sb.from('supercup_editions').select('year,archived_at').order('year',{ascending:false}),
      sb.from('optsch_season_approvers').select('competition').eq('user_id',user.id)
    ]);
    const isOscManager=isHeadAdmin||Boolean(oscResult.data?.id);
    const isOhcManager=isHeadAdmin||ohcResult.data===true;
    const isCashManager=isHeadAdmin||(!cashResult.error&&cashResult.data?.user_id===user.id);
    // Per competitie aangewezen goedkeurders, onafhankelijk van technische adminrollen.
    // Ranking: Barry/Jordi, OSC: Daniël, Supercup: Barry/Jordi/Daniël.
    const mayReviewSeasons=!seasonApprovers.error&&Boolean(seasonApprovers.data?.length);
    get('season-management-shortcut').hidden=!mayReviewSeasons;
    get('ohc-management-shortcut').hidden=!isOhcManager;
    // De Supercup is uitsluitend een actieve tegel als er een niet-gearchiveerde
    // editie bestaat. Afgesloten edities staan alleen onder Seizoensarchief.
    if(supercupResult.error)console.warn('Supercupseizoenen laden mislukt:',supercupResult.error.message);
    const cupEditions=supercupResult.error?[]:(supercupResult.data||[]);
    const hasActiveSupercup=cupEditions.some(e=>e.archived_at===null);
    const visible=modules.filter(m=>(m.id!=='osc'||isOscManager)
      &&(m.id!=='supercup'||hasActiveSupercup));
    get('competition-cards').innerHTML=visible.map(card).join('')+(isCashManager?
      '<article class="card"><span class="symbol" aria-hidden="true">♥</span><h3>Cashgamebeheer</h3><p>De zelfstandige hostapp, toegankelijk met je OPTSCH-account.</p><a class="card-link" href="https://barloss94.github.io/optschcg/">Open Cashgamebeheer</a></article>':'');
    get('role-text').textContent=(isHeadAdmin?'Hoofdbeheerder':profile.role==='host'?'Rankinghost':'Speler')+
      (isOscManager&&!isHeadAdmin?' · OSC-beheer':'')+(isOhcManager&&!isHeadAdmin?' · OHC-beheer':'')+(isCashManager?' · Cashgamebeheerder':'');
    get('archives').innerHTML='<a class="archive-link" href="./ranking/">Ranking 2026</a>'+
      (isOscManager?'<a class="archive-link" href="./osc/">OSC 2026</a>':'')+
      '<a class="archive-link" href="./ohc/">OHC-archief</a>'+
      cupEditions.filter(e=>e.archived_at!==null).map(e=>
        '<a class="archive-link" href="./supercup/?jaar='+encodeURIComponent(String(e.year))+
        '">Supercup '+escapeHtml(e.year)+'</a>').join('');
    status(''); show('dashboard');
  }catch(error){status('Toegang kon niet worden gecontroleerd. '+(error?.message||'Probeer opnieuw.'));show('login-panel');}
  finally{refreshing=false;}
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
  get('logout').addEventListener('click',async()=>{await sb.auth.signOut();await load();});
  sb.auth.onAuthStateChange((event,session)=>{const uid=session?.user?.id||null;
    if(event==='SIGNED_OUT'||(event==='SIGNED_IN'&&uid!==currentId))setTimeout(()=>{void load();},0);
  });
  await load();
}
document.addEventListener('DOMContentLoaded',()=>{void start();});