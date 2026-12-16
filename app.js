'use strict';
const PROJECT_URL = 'https://lnlaqrljtwrxtfsyotnn.supabase.co';
const PUBLISHABLE_KEY = "sb_publishable_wXilWOoEC4fEBswRNtnWAw_MRQ0AooI";
const get = (id) => document.getElementById(id);
let sb, refreshing = false, currentId = null, recovering = false;
const initialRecovery=new URLSearchParams(location.hash.slice(1));
const recoveryRequested=initialRecovery.get('type')==='recovery'||initialRecovery.has('error_code');
const emailChangeRequested=initialRecovery.get('type')==='email_change';
const forgotRequested=new URL(location.href).searchParams.get('wachtwoord')==='vergeten';
const modules = [
  {id:'ranking', title:'OPTSCH Ranking',logo:'./ranking/ranking-season-2.png',description:'Ranglijsten, voorrondes, persoonlijke statistieken en de finale.',url:'./ranking/'},
  {id:'osc',title:'OSC',logo:'./osc/logo.png',description:'Sit & Go-competitie, deelnemers, lotingen, speeldata, kwalificaties en uitslagen.',url:'./osc/'},
  {id:'ohc',title:'OPTSCH Heads-Up Cup',logo:'./ohc/assets/ohc-logo.avif',description:'De knock-out cup: loting, wedstrijden, toernooischema en archief.',url:'./ohc/'},
  {id:'supercup',title:'OPTSCH Supercup',logo:'./supercup/assets/season-logos/supercup-logo.png',description:'Kampioenen van de aangesloten competities strijden om de Supercup. Bekijk de kwalificaties, speeldata en eerdere edities.',url:'./supercup/'}
];
function recoveryError(error,stage='save'){
  const code=error?.code;
  const genericRequest='Als dit e-mailadres bij een account hoort, ontvang je een herstellink. Controleer ook je spammap.';
  // Do not disclose whether a particular account exists on the public request form.
  if(stage==='request'&&['user_not_found','email_not_confirmed','user_banned','invalid_credentials'].includes(code))return genericRequest;
  if(code==='weak_password'||error?.name==='AuthWeakPasswordError'){
    const reasons=Array.isArray(error?.reasons)?error.reasons:[];
    const details=[];
    if(reasons.includes('length'))details.push('het wachtwoord is te kort');
    if(reasons.includes('characters'))details.push('het wachtwoord bevat niet alle vereiste soorten tekens');
    if(reasons.includes('pwned'))details.push('het wachtwoord is bekend uit een datalek');
    return details.length?'Kies een sterker wachtwoord: '+details.join('; ')+'.':'Je wachtwoord voldoet niet aan de beveiligingseisen. Kies een langer, uniek wachtwoord met letters, cijfers en speciale tekens.';
  }
  switch(code){
    case 'current_password_required': case 'current_password_mismatch': return 'De inlogserver herkent deze sessie niet als wachtwoordherstel. Vraag een nieuwe herstellink aan; je oude wachtwoord is niet nodig voor een geldige herstelsessie.';
    case 'same_password': return 'Je nieuwe wachtwoord is hetzelfde als je huidige wachtwoord. Kies een ander wachtwoord.';
    case 'email_address_invalid': return 'Dit e-mailadres of e-maildomein wordt niet geaccepteerd. Controleer het adres.';
    case 'email_address_not_authorized': return 'De mailserver mag geen herstelmail naar dit adres versturen. Neem contact op met een beheerder.';
    case 'email_provider_disabled': case 'otp_disabled': case 'provider_disabled': return 'Wachtwoordherstel via e-mail is niet beschikbaar. Neem contact op met een beheerder.';
    case 'email_send_failed': return 'Het versturen van de herstelmail is mislukt. Probeer het opnieuw of neem contact op met een beheerder.';
    case 'otp_expired': case 'flow_state_expired': return 'De herstellink is verlopen. Vraag een nieuwe link aan.';
    case 'flow_state_not_found': case 'bad_code_verifier': return 'De herstellink hoort niet bij deze herstelsessie of is al gebruikt. Vraag een nieuwe link aan en open die in dezelfde browser.';
    case 'session_expired': return 'Je herstelsessie is verlopen. Vraag een nieuwe herstellink aan.';
    case 'session_not_found': case 'refresh_token_not_found': case 'refresh_token_already_used': case 'bad_jwt': case 'no_authorization': return 'Je herstelsessie is niet meer geldig. Vraag een nieuwe herstellink aan.';
    case 'reauthentication_needed': case 'reauthentication_not_valid': return 'Een aanvullende beveiligingsverificatie is vereist of mislukt. Vraag een nieuwe herstellink aan. Blijft dit gebeuren, neem contact op met een beheerder.';
    case 'insufficient_aal': return 'Aanvullende tweestapsverificatie is vereist. Neem contact op met een beheerder als je deze niet kunt uitvoeren.';
    case 'over_email_send_rate_limit': return 'Er zijn te veel herstelmails aangevraagd. Wacht enkele minuten voordat je opnieuw een link aanvraagt.';
    case 'over_request_rate_limit': case 'over_sms_send_rate_limit': return 'Er zijn te veel aanvragen gedaan. Probeer het over enkele minuten opnieuw.';
    case 'captcha_failed': return 'De beveiligingscontrole tegen bots is mislukt. Probeer opnieuw.';
    case 'request_timeout': return 'De inlogserver reageert niet op tijd. Probeer opnieuw.';
    case 'conflict': return 'Er wordt tegelijkertijd een andere wijziging verwerkt. Probeer opnieuw.';
    case 'user_banned': return 'Je account is geblokkeerd. Neem contact op met een beheerder.';
    case 'user_not_found': return 'Het account bij deze herstellink is niet meer beschikbaar. Neem contact op met een beheerder.';
    case 'user_sso_managed': return 'Dit account wordt via een externe inlogdienst beheerd. Wijzig je wachtwoord via die dienst.';
    case 'email_not_confirmed': return 'Je e-mailadres is nog niet bevestigd. Bevestig het eerst.';
    case 'invalid_credentials': return 'De herstelsessie wordt niet geaccepteerd. Vraag een nieuwe herstellink aan.';
    case 'validation_failed': return stage==='request'?'De ingevoerde gegevens worden niet geaccepteerd. Controleer het e-mailadres.':'De ingevoerde gegevens voldoen niet aan de eisen. Controleer je wachtwoord.';
    case 'hook_timeout': case 'hook_timeout_after_retry': return 'Een beveiligingscontrole van de inlogserver reageert niet. Probeer het later opnieuw.';
    case 'bad_json': case 'hook_payload_invalid_content_type': case 'hook_payload_over_size_limit': return 'De inlogserver kan de aanvraag niet verwerken door een technisch probleem. Neem contact op met een beheerder.';
    case 'unexpected_failure': return 'De inlogserver meldt een onverwachte storing. Probeer het later opnieuw.';
  }
  if(error?.name==='AuthSessionMissingError'||error?.status===401)return 'Je herstelsessie ontbreekt of is verlopen. Vraag een nieuwe herstellink aan.';
  if(error?.name==='AuthRetryableFetchError'||error?.name==='TypeError'||error?.status===0)return 'De verbinding met de inlogserver is mislukt. Controleer je internetverbinding en probeer opnieuw.';
  if(error?.status===429)return 'Er zijn te veel aanvragen gedaan. Probeer het over enkele minuten opnieuw.';
  if(error?.status===403)return 'De inlogserver staat deze handeling niet toe. Neem contact op met een beheerder.';
  if(error?.status>=500)return 'Er is een technische storing bij de inlogserver. Probeer het later opnieuw.';
  const reference=typeof code==='string'&&/^[a-z0-9_]{1,60}$/.test(code)?' (foutcode: '+code+')':Number.isInteger(error?.status)?' (HTTP '+error.status+')':'';
  return 'De inlogserver of browser geeft een onbekende fout'+reference+'. Neem contact op met een beheerder als de fout blijft optreden.';
}
function status(text){get('status').textContent=text||'';}
function competitionReturn(href){
  const home=new URL('./',href);
  const next=new URL(href).searchParams.get('next');
  if(!next)return null;
  try{
    const target=new URL(next,home);
    const allowed=['osc/','ohc/'].map(path=>new URL(path,home).pathname);
    if(target.origin!==home.origin||target.username||target.password||!allowed.includes(target.pathname))return null;
    return target.href;
  }catch{return null;}
}
function show(name){for(const id of ['login-panel','pending','dashboard','forgot-panel','recovery-panel'])get(id).hidden=id!==name;}
function escapeHtml(text){return String(text??'').replace(/[&<>"']/g,(c)=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));}
const cashgameModule={id:'cashgame',title:'C-game',description:'De afzonderlijke C-game-app met eigen toegangsrechten.',url:'https://barloss94.github.io/optschcg/',button:'Open C-game'};
function card(m){
 const logo=m.logo?'<img class="competition-logo" src="'+escapeHtml(m.logo)+'" alt="" width="144" height="144">':'<div class="cashgame-wordmark" aria-hidden="true"><span>GAME</span><strong>TRACKER</strong></div>';
 return '<article class="card competition-card competition-'+escapeHtml(m.id)+'"><div class="competition-brand">'+logo+'</div><h3>'+escapeHtml(m.title)+'</h3><p>'+escapeHtml(m.description)+'</p><a class="card-link" href="'+escapeHtml(m.url)+'">'+escapeHtml(m.button||'Open competitie')+'</a></article>';
}
function competitionCards(isCashManager){return [...modules,...(isCashManager?[cashgameModule]:[])].map(card).join('');}
async function load(){
  if(refreshing||recovering)return; refreshing=true;
  try {
    const {data:{session},error:sessionError}=await sb.auth.getSession();
    if(sessionError)throw sessionError;
    const user=session?.user;
    // Email verification policy is determined on the server, not from client role flags.
    if(user&&!forgotRequested){
      const {data:policy,error:policyError}=await sb.rpc('optsch_email_policy');
      if(policyError)throw policyError;
      if(policy&&(policy.mandatory||policy.optional_enabled)&&!policy.verified){
        const target=new URL('./email-verificatie-test/',location.href);
        target.searchParams.set('return','login');
        if(competitionReturn(location.href))target.searchParams.set('next',competitionReturn(location.href));
        location.replace(target.href);return;
      }
    }
    if(forgotRequested){status('');show('forgot-panel');return;}
    if(!user){currentId=null;get('logout').hidden=true;get('session-name').textContent='';status('');show(forgotRequested?'forgot-panel':'login-panel');window.optschTestRoles?.mount(sb);return;}
    currentId=user.id;
    window.optschTestRoles?.mount(sb);
    get('session-name').textContent=user.email||'Ingelogd';
    get('logout').hidden=false;
    const {data:profile,error:profileError}=await sb.from('profiles')
      .select('role,display_name,player_id').eq('id',user.id).maybeSingle();
    if(profileError)throw profileError;
    const {data:registration,error:registrationError}=await sb.rpc('optsch_my_registration_status');
    if(registrationError)throw registrationError;
    if(registration==='rejected'){
      const rejection=await sb.rpc('optsch_my_registration_rejection');
      if(rejection.error)throw rejection.error;
      get('pending-title').textContent='Registratie geweigerd';
      get('pending-description').textContent='Een algemene OPTSCH-beheerder heeft je registratie geweigerd. Het bijbehorende spelersprofiel is verwijderd. Om opnieuw toegang aan te vragen moet je je opnieuw registreren.';
      get('pending-rejection-reason').textContent='Reden: '+(rejection.data?.reason||'Geen reden beschikbaar.');
      get('pending-rejection-reason').hidden=false;
      get('pending-profile-link').hidden=true;
      get('rejected-registration-actions').hidden=false;
      status('');show('pending');return;
    }
    // Return here first so guest approval and name preferences still run before deep links.
    const returnUrl=competitionReturn(location.href);
    if(!await OPTSCHTerms.require(sb,returnUrl?'/?next='+encodeURIComponent(returnUrl):'/'))return;
    window.optschTestRoles?.mount(sb);
    const allowed=['admin','player'];
    if(!profile||!allowed.includes(profile.role)){
      get('pending-title').textContent='Account in behandeling';
      get('pending-description').textContent='Je kunt al inloggen, maar een algemene OPTSCH-beheerder moet je account nog goedkeuren. Tot die tijd zijn de competities niet toegankelijk.';
      get('pending-profile-link').hidden=false;
      get('rejected-registration-actions').hidden=true;
      status('');show('pending');return;
    }
    if(['optsch.eu','www.optsch.eu'].includes(location.hostname)){
    const {data:privacy,error:privacyError}=await sb.rpc('optsch_my_name_privacy');
    if(privacyError)throw privacyError;
    if(privacy?.needs_choice){const target=new URL('privacy/',location.href);if(returnUrl)target.searchParams.set('next',returnUrl);location.replace(target.href);return;}}
    if(returnUrl){location.replace(returnUrl);return;}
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
    // All four competitions remain accessible between seasons.
    if(supercupResult.error)console.warn('Supercupseizoenen laden mislukt:',supercupResult.error.message);
    const cupEditions=supercupResult.error?[]:(supercupResult.data||[]);
    get('competition-cards').innerHTML=competitionCards(isCashManager);
    const roleLabels=[
      isHeadAdmin?'Technisch admin':'Speler',
      ...(isGeneralManager?['Algemeen OPTSCH-beheer']:[]),
      ...(['ranking','osc','ohc','cashgame','supercup'].filter(id=>!isHeadAdmin&&assigned.has(id)).map(id=>({
        ranking:'Rankingbeheer',osc:'OSC-beheer',ohc:'OHC-beheer',cashgame:'C-gamebeheer',supercup:'Supercupbeheer'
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
function renderGuestRows(data,rejected=false){
  return data.map(p=>
    '<div class="guest-row"><div><strong>'+escapeHtml(p.display_name||p.email||'Gast')+
    '</strong><p>'+escapeHtml(p.email||'')+'</p></div><div class="guest-actions">'+
    (rejected?'<div><p class="hint">Profiel verwijderd · speler moet opnieuw registreren</p><p><strong>Reden:</strong> '+escapeHtml(p.reason||'Geen reden beschikbaar.')+'</p></div>':
      '<button type="button" class="button primary" data-approve-guest="'+escapeHtml(p.id)+'">Goedkeuren als speler</button>'+
      '<button type="button" class="button guest-reject" data-reject-guest="'+escapeHtml(p.id)+'">Weigeren</button>')+
    '</div></div>'
  ).join('');
}
async function loadGuests(){
  const target=get('pending-guests'),refused=get('rejected-guests');
  target.textContent='Gasten laden…';refused.textContent='Geweigerde registraties laden…';
  const [pending,rejected]=await Promise.all([sb.rpc('optsch_pending_verified_guests'),sb.rpc('optsch_rejected_guests')]);
  if(pending.error)target.textContent='Gasten laden mislukt: '+pending.error.message;
  else if(!pending.data?.length)target.textContent='Er zijn geen gasten die op goedkeuring wachten.';
  else target.innerHTML=renderGuestRows(pending.data);
  if(rejected.error)refused.textContent='Geweigerde registraties laden mislukt: '+rejected.error.message;
  else if(!rejected.data?.length)refused.textContent='Geen geweigerde registraties.';
  else refused.innerHTML=renderGuestRows(rejected.data,true);
  get('rejected-guest-count').textContent=rejected.data?.length?' ('+rejected.data.length+')':'';
}
const guestDecisions={
  approve:{rpc:'optsch_approve_guest',question:'Dit gastaccount toelaten als OPTSCH-speler?',done:'Gast is goedgekeurd als speler.'},
  reject:{rpc:'optsch_reject_guest',done:'Registratie geweigerd en spelersprofiel verwijderd.'}
};
async function decideGuest(event){
  const button=event.target.closest('button[data-approve-guest],button[data-reject-guest]');
  if(!button||button.disabled)return;
  const type=button.dataset.approveGuest?'approve':'reject';
  const id=button.dataset.approveGuest||button.dataset.rejectGuest;
  const decision=guestDecisions[type];
  let args={p_guest_id:id};
  if(type==='reject'){
    const reason=prompt('Geef de reden voor de weigering op. Deze reden wordt aan de speler getoond.','');
    if(reason===null)return;
    const clean=reason.trim();
    if(!clean){get('guest-message').textContent='Vul een reden voor de weigering in.';return;}
    if(clean.length>500){get('guest-message').textContent='De reden mag maximaal 500 tekens bevatten.';return;}
    args.p_reason=clean;
  }else if(!confirm(decision.question))return;
  const buttons=button.closest('.guest-row').querySelectorAll('button');buttons.forEach(b=>b.disabled=true);
  try{
    const {error}=await sb.rpc(decision.rpc,args);if(error)throw error;
    get('guest-message').textContent=decision.done;await loadGuests();
  }catch(error){get('guest-message').textContent='Actie mislukt: '+(error.message||'Probeer opnieuw.');}
  finally{buttons.forEach(b=>b.disabled=false);}
}
async function start(){
  if(!window.supabase?.createClient){status('De inlogmodule kon niet worden geladen. Controleer de internetverbinding.');return;}
  sb=window.supabase.createClient(PROJECT_URL,PUBLISHABLE_KEY);
  if(recoveryRequested){recovering=true;status('');show('recovery-panel');if(initialRecovery.has('error_code'))get('recovery-status').textContent=recoveryError({code:initialRecovery.get('error_code')},'link');}
  sb.auth.onAuthStateChange((event,session)=>{
    if(event==='PASSWORD_RECOVERY'&&session?.user){
      recovering=true;status('');show('recovery-panel');get('recovery-form').hidden=false;get('recovery-status').textContent='';
    }
  });
  get('forgot-link').addEventListener('click',event=>{event.preventDefault();get('forgot-form').elements.email.value=get('login-form').elements.email.value;status('');show('forgot-panel');});
  get('forgot-form').addEventListener('submit',async event=>{
    event.preventDefault();const form=event.currentTarget,button=form.querySelector('button[type="submit"]');button.disabled=true;get('forgot-status').textContent='';
    try{const email=String(new FormData(form).get('email')).trim();const {error}=await sb.auth.resetPasswordForEmail(email,{redirectTo:new URL('./',location.href).href});if(error)throw error;
      get('forgot-status').textContent='Als dit e-mailadres bij een account hoort, ontvang je een herstellink. Controleer ook je spammap.';
    }catch(error){get('forgot-status').textContent=recoveryError(error,'request');}finally{button.disabled=false;}
  });
  get('recovery-form').addEventListener('submit',async event=>{
    event.preventDefault();if(!recovering)return;const form=event.currentTarget,data=new FormData(form),password=String(data.get('password')),button=form.querySelector('button[type="submit"]');
    const validation=globalThis.OPTSCHPasswordRules.validate(password,String(data.get('confirm')));
    if(validation){get('recovery-status').textContent=validation;return;}
    button.disabled=true;get('recovery-status').textContent='Wachtwoord opslaan…';
    try{const {error}=await sb.auth.updateUser({password});if(error)throw error;form.reset();form.hidden=true;get('recovery-status').textContent='Je wachtwoord is gewijzigd. Je kunt opnieuw inloggen.';try{await sb.auth.signOut();}catch{}history.replaceState(null,'',new URL('./',location.href).href);const a=document.createElement('a');a.href='./';a.textContent='Opnieuw inloggen';get('recovery-status').append(' ',a);}
    catch(error){get('recovery-status').textContent=recoveryError(error,'save');}finally{button.disabled=false;}
  });
  get('login-form').addEventListener('submit',async(e)=>{
    e.preventDefault();get('login-error').textContent='';
    const data=new FormData(e.currentTarget);
    const button=e.currentTarget.querySelector('button[type="submit"]');button.disabled=true;
    try{const response=await sb.auth.signInWithPassword({email:String(data.get('email')).trim(),password:String(data.get('password'))});
      if(response.error)throw response.error;await load();
    }catch(error){get('login-error').textContent=error.message||'Inloggen mislukt.';}finally{button.disabled=false;}
  });
  get('logout').addEventListener('click',async()=>{await stopThisBrowserPush();await sb.auth.signOut();await load();});
  get('pending-guests').addEventListener('click',decideGuest);
  get('rejected-guests').addEventListener('click',decideGuest);
  sb.auth.onAuthStateChange((event,session)=>{const uid=session?.user?.id||null;
    if(event==='SIGNED_OUT'||(event==='SIGNED_IN'&&uid!==currentId))setTimeout(()=>{void load();},0);
  });
  if(emailChangeRequested&&!initialRecovery.has('error_code')){
    // The verified email-change callback can create a session. End all refresh
    // sessions and ask the player to log in again with the new address.
    try{
      const {data,error}=await sb.auth.getUser();
      if(error||!data?.user?.email||data.user.new_email)throw Error();
      const signedOut=await sb.auth.signOut({scope:'global'});
      history.replaceState(null,'',new URL('./',location.href).href);
      await load();
      get('login-error').textContent=signedOut.error?'Je e-mailadres is gewijzigd. Log uit en opnieuw in.':'Je nieuwe e-mailadres is bevestigd. Log opnieuw in met dit adres.';
    }catch{await load();status('De bevestiging kon niet worden gecontroleerd. Probeer opnieuw of neem contact op met een beheerder.');}
  }else if(!recovering)await load();
  document.addEventListener('visibilitychange',()=>{if(!document.hidden&&currentId&&!get('dashboard').hidden)void loadNotificationNotice();});
}
document.addEventListener('DOMContentLoaded',()=>{void start();});
