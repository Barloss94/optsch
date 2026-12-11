(function(){
'use strict';
const SUPABASE_URL='https://lnlaqrljtwrxtfsyotnn.supabase.co';
const KEY='sb_publishable_wXilWOoEC4fEBswRNtnWAw_MRQ0AooI';
const $=id=>document.getElementById(id);
const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const labels={osc:'OSC',ohc:'Heads-Up Cup',ranking:'Ranking',supercup:'Supercup'};
const links={ranking:'../ranking/',osc:'../osc/',ohc:'../ohc/',supercup:'../supercup/'};
let sb,viewer={},loading=false;
const timeout=p=>{let timer;return Promise.race([Promise.resolve(p),new Promise((_,reject)=>{timer=setTimeout(()=>reject(new Error('De server reageert niet. Probeer opnieuw.')),17000);})]).finally(()=>clearTimeout(timer));};
const asDate=d=>{if(!d)return 'Datum nog niet bekend';const x=new Date(d);return Number.isNaN(x.getTime())?d:x.toLocaleString('nl-NL',{day:'numeric',month:'long',year:'numeric',hour:'2-digit',minute:'2-digit',timeZone:'Europe/Amsterdam'});};
function feedback(message,error=false){$('feedback').hidden=!message;$('feedback').textContent=message||'';$('feedback').classList.toggle('error',error);}
function ohcMatches(dataset,verified){
 const upcoming=[];
 const today=new Date().toLocaleDateString('sv-SE',{timeZone:'Europe/Amsterdam'});
 for(const cup of dataset.ohc||[]){
   const sourceId=(verified||[]).find(x=>x.source==='ohc'&&x.source_player_id.startsWith(cup.event_id+':'))?.source_player_id;
   if(!sourceId)continue;
   const playerId=sourceId.slice(cup.event_id.length+1);
   const nameById=new Map((cup.players||[]).map(p=>[p.id,p.name]));
   for(const [key,details] of Object.entries(cup.schedule||{})){
     if(!details?.date||details.date<today)continue;
     const [round,match]=key.split(':').map(Number);
     if(!Number.isInteger(round)||!Number.isInteger(match))continue;
     const playerForSide=side=>round===0?(cup.draw||[])[2*match+side]||null:
       (cup.results||{})[(round-1)+':'+(2*match+side)]||null;
     const first=playerForSide(0),second=playerForSide(1);
     if(first!==playerId&&second!==playerId)continue;
     if((cup.results||{})[key])continue;
     const opponent=first===playerId?second:first;
     const time=details.time||'20:00';
     const provisional=Boolean(details.provisional||!opponent);
     upcoming.push({
       source:'ohc',date:details.date+'T'+time.slice(0,5)+':00',
       title:'OHC '+cup.slug+' · ronde '+(round+1),
       detail:opponent?'Tegen '+(nameById.get(opponent)||'Nog onbekend'):'Tegenstander nog niet bekend',
       status:provisional?'Voorlopige wedstrijd':'Ingepland',provisional
     });
   }
 }
 return upcoming;
}
function renderEvents(data){
 const rows=[
   ...(data.ranking||[]).map(e=>({...e,source:'ranking',
      detail:'Je bent ingeschreven · '+(e.type==='team_event'?'Team Event':'Reguliere voorronde')})),
   ...(data.osc||[]).map(e=>({...e,source:'osc',detail:'Je staat ingedeeld voor deze OSC-SNG'})),
   ...(data.supercup||[]).map(e=>({...e,source:'supercup',
      detail:'Gekwalificeerd via '+(e.qualification==='ranking_finale'?'Rankingfinale':e.qualification==='ranking'?'Ranking':'OSC')})),
   ...ohcMatches(data,data.links||[])
 ].sort((a,b)=>(a.date||'9999').localeCompare(b.date||'9999'));
 $('events').innerHTML=rows.length?rows.map(e=>
   '<article class="event"><div><span class="type">'+esc(labels[e.source]||e.source)+'</span>'+
   '<h3>'+esc(e.title)+'</h3><p>'+esc(e.detail||e.status||'')+
   (e.provisional?' · Onder voorbehoud':'')+'</p>'+
   '<a href="'+links[e.source]+'" style="color:#e4c27a;font-size:12px">Bekijk competitie</a></div>'+
   '<div class="date">'+esc(asDate(e.date))+'</div></article>'
 ).join(''):'<p class="empty">Er zijn op dit moment geen aankomende wedstrijden aan je profiel gekoppeld. Bekijk de algemene speelschema’s bij de competities of vraag een ontbrekende spelerskoppeling aan.</p>';
}
function renderConnections(data){
 const list=[
   {source:'ranking',linked:Boolean(data.profile?.ranking_player_id)},
   {source:'osc',linked:(data.links||[]).some(link=>link.source==='osc')},
   {source:'ohc',linked:(data.links||[]).some(link=>link.source==='ohc')}
 ];
 $('connections').innerHTML=list.map(entry=>{
   const request=(data.requests||[]).find(req=>req.source===entry.source);
   const text=entry.linked?'Spelersaccount gekoppeld':request?.status==='pending'?
     'Koppeling aangevraagd; beheerder controleert je identiteit':
     'Nog geen gecontroleerde spelerskoppeling';
   const button=entry.source==='ranking'?
     '<a style="color:#e4c27a" href="../ranking/">Open mijn Rankingprofiel</a>':
     entry.source==='osc'&&entry.linked?
     '<a style="color:#e4c27a" href="../osc/">Open mijn OSC-overzicht</a>':
     '<button type="button" class="secondary" data-request="'+entry.source+'"'+
       (request?.status==='pending'?' disabled':'')+'>'+
       (request?.status==='pending'?'In behandeling':entry.linked?'Nog een OHC-editie koppelen':'Koppeling aanvragen')+
     '</button>';
   return '<div class="connection"><strong>'+esc(labels[entry.source])+'</strong><p>'+
     esc(text)+'</p>'+button+'</div>';
 }).join('');
}
const endpointMarker='optsch-push-account';
let notificationState={},notificationUserId,reg,supported='serviceWorker' in navigator&&'PushManager' in window&&'Notification' in window;
const deviceBase=new URL('../',location.href);
function rememberDevice(){try{localStorage.setItem(endpointMarker,notificationUserId);}catch{}}
function forgetDevice(){try{localStorage.removeItem(endpointMarker);}catch{}}
function notificationFeedback(message,error=false){$('notification-feedback').hidden=!message;$('notification-feedback').textContent=message||'';$('notification-feedback').classList.toggle('error',error);}
async function rpc(name,args={}){const {data,error}=await timeout(sb.rpc(name,args));if(error)throw error;return data;}
function keyBytes(key){const v=atob(key.replace(/-/g,'+').replace(/_/g,'/')+'='.repeat((4-key.length%4)%4));return Uint8Array.from(v,c=>c.charCodeAt(0));}

function renderPlayerPreferences(){
 const groups=[['Algemeen','general'],['Ranking','ranking_'],['OSC','osc_'],['OHC','ohc_'],['Supercup','supercup_']];
 const categories=(notificationState.categories||[]).filter(c=>c.scope==='player');
 $('player-preferences').innerHTML=groups.map(([label,prefix])=>{
 const rows=categories.filter(c=>prefix==='general'?c.code==='general':c.code.startsWith(prefix));
 return rows.length?'<section class="player-pref-group"><h3>'+esc(label)+'</h3>'+rows.map(c=>'<label class="player-pref"><span>'+esc(c.label)+'</span><input type="checkbox" data-player-pref="'+esc(c.code)+'" '+(c.enabled?'checked':'')+'></label>').join('')+'</section>':'';
 }).join('')||'<p class="muted">Geen persoonlijke meldingscategorieën beschikbaar.</p>';
}
async function loadNotificationPreferences(){
 $('notification-status').textContent='Voorkeuren laden…';
 try{notificationState=await rpc('optsch_notifications_state');renderPlayerPreferences();$('notification-status').textContent='';}
 catch(err){$('notification-status').textContent='Voorkeuren laden mislukt: '+(err.message||err);return;}
 try{await updateDevice();}catch(err){$('device-state').textContent='Controle mislukt';notificationFeedback(err.message,true);}
}
async function initNotifications(userId){
 notificationUserId=userId;
 $('player-preferences').addEventListener('change',async ev=>{
 const input=ev.target.closest('[data-player-pref]');if(!input)return;input.disabled=true;
 try{await rpc('optsch_notification_preference',{p_code:input.dataset.playerPref,p_enabled:input.checked});notificationFeedback('Meldingsvoorkeur opgeslagen.');}
 catch(err){input.checked=!input.checked;notificationFeedback(err.message||String(err),true);}
 finally{input.disabled=false;}
 });
 $('refresh-preferences').addEventListener('click',()=>void loadNotificationPreferences());
 handleDevice($('enable-push'),enable);handleDevice($('disable-push'),disable);
 handleDevice($('test-push'),async()=>{await rpc('optsch_notification_test');notificationFeedback('Testmelding in de wachtrij. De verzenddienst controleert iedere minuut.');});
 await loadNotificationPreferences();
 if(supported)try{await timeout(navigator.serviceWorker.register(new URL('sw.js',deviceBase).href,{scope:deviceBase.pathname}));reg=await timeout(navigator.serviceWorker.ready);}catch(err){supported=false;notificationFeedback('Browserpush niet beschikbaar: '+err.message,true);}
 try{await updateDevice();}catch(err){$('device-state').textContent='Controle mislukt';notificationFeedback(err.message,true);}
}
async function updateDevice(){
 let text='Niet ondersteund',registered=false,sub=null;
 if(supported&&reg){
  sub=await timeout(reg.pushManager.getSubscription());
  registered=!!sub&&Notification.permission==='granted'&&await rpc('optsch_notification_device_status',{p_endpoint:sub.endpoint});
  if(registered)rememberDevice();
  text=registered?'Ingeschakeld':Notification.permission==='denied'?'Geblokkeerd door browser':'Uitgeschakeld';
  if(!notificationState.public_key)text='Verzenddienst wordt voorbereid';
 }
 $('device-state').textContent=text;
 $('enable-push').disabled=!supported||!reg||!notificationState.public_key||registered||Notification.permission==='denied';
 $('disable-push').disabled=!sub;
 $('test-push').disabled=!registered;
 if(!supported)$('device-hint').textContent='Browserpush is hier niet beschikbaar. Op iPhone/iPad open je de OPTSCH-webapp vanaf het beginscherm; probeer anders een ondersteunde browser.';
 else if(Notification.permission==='denied')$('device-hint').textContent='Sta meldingen voor deze website toe in de browserinstellingen en open deze pagina opnieuw.';
}
async function enable(){
 if(!supported||!reg||!notificationState.public_key)return;
 const permission=await Notification.requestPermission();
 if(permission!=='granted'){await updateDevice();throw new Error('Geen toestemming voor browsermeldingen.');}
 let subscription=await timeout(reg.pushManager.getSubscription());
 if(!subscription)subscription=await reg.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:keyBytes(notificationState.public_key)});
 await rpc('optsch_notification_subscribe',{p_subscription:subscription.toJSON()});
 localStorage.setItem(endpointMarker,notificationUserId);await updateDevice();notificationFeedback('Pushmeldingen zijn ingeschakeld op dit apparaat.');
}
async function disable(){
 const subscription=await timeout(reg?.pushManager.getSubscription());
 if(subscription){await rpc('optsch_notification_unsubscribe',{p_endpoint:subscription.endpoint});await subscription.unsubscribe();}
 forgetDevice();await updateDevice();notificationFeedback('Pushmeldingen zijn uitgeschakeld op dit apparaat.');
}
function handleDevice(button,fn){button.addEventListener('click',async()=>{button.disabled=true;try{await fn();}catch(e){notificationFeedback(e.message||String(e),true);}finally{try{await updateDevice();}catch{button.disabled=false;}}});}

async function load(){
 if(loading)return;loading=true;
 try{
   const {data,error}=await timeout(sb.rpc('optsch_my_profile_dashboard'));
   if(error)throw error;
   viewer=data;
   $('profile-name').textContent=data.profile?.display_name||'Mijn OPTSCH';
   $('profile-email').textContent=data.profile?.email||'';
   $('profile-role').textContent=data.profile?.role==='admin'?'Technisch admin':'Speler';
   $('first-name').value=data.profile?.first_name||'';
   $('last-name').value=data.profile?.last_name||'';
   renderEvents(data);renderConnections(data);
   $('status').textContent='';
 }catch(error){$('status').textContent='Profiel laden mislukt: '+(error.message||error);$('retry-profile').hidden=false;}
 finally{loading=false;}
}
document.addEventListener('DOMContentLoaded',async()=>{
 if(!window.supabase?.createClient){$('status').textContent='Inloggen is niet beschikbaar. Controleer je verbinding.';return;}
 try{
   sb=window.supabase.createClient(SUPABASE_URL,KEY);
   const {data:{session},error:sessionError}=await timeout(sb.auth.getSession());
   if(sessionError)throw sessionError;
   if(!session?.user){$('status').textContent='Log eerst in via OPTSCH.';$('not-allowed').hidden=false;return;}
   const {data:profile,error}=await timeout(sb.from('profiles').select('role').eq('id',session.user.id).maybeSingle());
   if(error)throw error;
   if(!profile||!['admin','player'].includes(profile.role)){
      $('status').textContent='';$('not-allowed').hidden=false;return;
   }
   await load();
   $('workspace').hidden=false;
   void initNotifications(session.user.id).catch(err=>notificationFeedback(err.message||String(err),true));
 }catch(error){$('status').textContent='Toegang controleren mislukt: '+(error.message||error);$('retry-profile').hidden=false;return;}
 $('refresh').addEventListener('click',()=>void load());
 $('profile-form').addEventListener('submit',async e=>{
   e.preventDefault();
   const button=$('save-profile');button.disabled=true;feedback('');
   const {error}=await sb.rpc('optsch_update_my_profile',{
     p_first_name:$('first-name').value.trim(),p_last_name:$('last-name').value.trim()
   });
   button.disabled=false;
   if(error){feedback(error.message,true);return;}
   feedback('Je OPTSCH-profiel is bijgewerkt.');await load();
 });
 $('connections').addEventListener('click',async e=>{
   const button=e.target.closest('button[data-request]');
   if(!button||button.disabled)return;
   button.disabled=true;
   const {error}=await sb.rpc('optsch_request_profile_link',{p_source:button.dataset.request});
   if(error){feedback(error.message,true);button.disabled=false;return;}
   feedback('Koppelverzoek verstuurd naar de beheerder van '+labels[button.dataset.request]+'.');
   await load();
 });
});

})();
