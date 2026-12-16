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
      detail:'Gekwalificeerd via '+(e.qualification_label||(e.qualification==='ranking_finale'?'Rankingfinale':e.qualification==='ranking'?'Ranking':e.qualification==='osc'?'OSC':e.qualification))})),
   ...ohcMatches(data,data.links||[])
 ].sort((a,b)=>(a.date||'9999').localeCompare(b.date||'9999'));
 $('events').innerHTML=rows.length?rows.map(e=>
   '<article class="event"><div><span class="type">'+esc(labels[e.source]||e.source)+'</span>'+
   '<h3>'+esc(e.title)+'</h3><p>'+esc(e.detail||e.status||'')+
   (e.provisional?' · Onder voorbehoud':'')+'</p>'+
   '</div>'+
   '<div class="date">'+esc(asDate(e.date))+'</div></article>'
 ).join(''):'<p class="empty">Er zijn op dit moment geen aankomende wedstrijden aan je profiel gekoppeld. Bekijk de algemene speelschema’s bij de competities of vraag een ontbrekende spelerskoppeling aan.</p>';
}
let history=null,historyModule='ranking',historyLoading=false;
const editions={ranking:0,osc:0,ohc:0,supercup:0};
const euro=v=>v==null?'—':new Intl.NumberFormat('nl-NL',{style:'currency',currency:'EUR'}).format(Number(v)).replace('€','♤');
const number=v=>v==null?'—':Number(v).toLocaleString('nl-NL');
const position=v=>Number(v)>0?number(v)+'e':'—';
const shortDate=v=>{if(!v)return '—';const d=new Date(v);return Number.isNaN(d.getTime())?String(v):d.toLocaleDateString('nl-NL',{timeZone:'Europe/Amsterdam'});};
const stats=items=>'<div class="history-stats">'+items.map(([label,value])=>'<div><span>'+esc(label)+'</span><strong>'+esc(value)+'</strong></div>').join('')+'</div>';
const table=(heads,rows)=>rows.length?'<div class="history-scroll"><table class="history-table"><thead><tr>'+heads.map(x=>'<th scope="col">'+esc(x)+'</th>').join('')+'</tr></thead><tbody>'+rows.map(row=>'<tr>'+row.map(x=>'<td>'+esc(x)+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>':'<p class="empty">Nog geen resultaten beschikbaar.</p>';
function renderConnections(data){
 const list=[{source:'ranking',linked:history?.linked?.ranking??Boolean(data.profile?.ranking_player_id)},{source:'osc',linked:history?.linked?.osc??(data.links||[]).some(l=>l.source==='osc')},{source:'ohc',linked:history?.linked?.ohc??(data.links||[]).some(l=>l.source==='ohc')}];
 $('connections').innerHTML=list.map(entry=>{
 const pending=(data.requests||[]).some(r=>r.source===entry.source&&r.status==='pending');
 const text=entry.linked?'Spelersaccount gekoppeld':pending?'Koppelverzoek in behandeling':'Nog geen gecontroleerde spelerskoppeling';
 const button=entry.source==='ranking'?'':entry.linked&&entry.source==='osc'?'':pending?'<p class="tiny">Aanvullend verzoek in behandeling</p>':'<button type="button" class="secondary" data-request="'+entry.source+'">'+(entry.linked?'Ontbrekende editie koppelen':'Koppeling aanvragen')+'</button>';
 return '<div class="connection"><strong>'+esc(labels[entry.source])+'</strong><p>'+esc(text)+'</p>'+button+'</div>';
 }).join('');
}
function renderHistory(){
 if(!history)return;
 const module=historyModule,all=history[module]||[];
 document.querySelectorAll('[data-history]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.history===module)));
 const label=$('history-edition-label'),select=$('history-edition');
 label.hidden=all.length===0;
 if(editions[module]>=all.length)editions[module]=0;
 select.innerHTML=all.map((r,i)=>'<option value="'+i+'" '+(i===editions[module]?'selected':'')+'>'+esc(module==='ohc'?r.title+(r.archived?' · archief':''):String(r.year??'Onbekend seizoen')+(module==='ranking'?(r.active?' · actief':' · archief'):module==='supercup'?(r.archived?' · archief':''):' · '+(r.status||'')))+'</option>').join('');
 const x=all[editions[module]];
 if(!x){$('history-content').innerHTML='<p class="empty">'+esc(history.linked?.[module]?'Nog geen resultaten in dit onderdeel.':'Er zijn nog geen persoonlijke resultaten gekoppeld voor dit onderdeel.')+'</p>';return;}
 let body='';
 if(module==='ranking'){
 const rows=x.results||[],unique=new Set(rows.map(r=>r.round)),duplicate=unique.size!==rows.length;
 const limit=Number(x.best_results_count)||20;
 const counted=[...rows].sort((a,b)=>Number(b.points)-Number(a.points)||a.round-b.round).slice(0,limit);
 const countedRounds=new Set(counted.map(r=>r.round));
 const money=history.financial_stats_enabled;
 body=stats([['Gespeelde voorrondes',number(unique.size)],['Meetellende punten',duplicate?'—':number(counted.reduce((sum,r)=>sum+Number(r.points||0),0))],['ITM',number(rows.filter(r=>r.itm).length)],['Overwinningen',number(rows.filter(r=>(r.kind==='team_event'?r.team_position:r.position)===1).length)]]);
 body+='<p class="muted tiny">Beste '+esc(limit)+' resultaten tellen mee. Team Event telt één keer mee, op basis van de teampunten.</p>';
 if(duplicate)body+='<p class="feedback error">Er zijn meerdere uitslagen voor dezelfde ronde gekoppeld. Laat de beheerder dit controleren voordat je het puntentotaal gebruikt.</p>';
 if(x.snapshot_position!=null)body+='<p>Ranglijstpositie bij kwalificatie: <strong>'+esc(position(x.snapshot_position))+'</strong></p>';
 if(x.finale?.length)body+='<h3>Rankingfinale</h3>'+table(['Eindpositie',...(money?['Vereffening']:[])],x.finale.map(r=>[position(r.position),...(money?[euro(r.prize)]:[])]));
 body+='<h3>Alle voorrondes</h3>'+table(['Ronde','Datum','Plaats','Punten','Meetellend',...(money?['Vereffening']:['ITM'])],rows.map(r=>['Ronde '+r.round+(r.kind==='team_event'?' · Team Event':r.double_points?' · Dubbel':''),shortDate(r.date),r.kind==='team_event'?'Team '+position(r.team_position)+' · individueel '+position(r.position)+(r.field_size?' / '+r.field_size:''):position(r.position)+(r.field_size?' / '+r.field_size:''),number(r.points),duplicate?'—':countedRounds.has(r.round)?'Ja':'Nee',...(money?[euro(r.prize)]:[r.itm?'Ja':'Nee'])]));
 }else if(module==='osc'){
 const rows=x.results||[],played=rows.filter(r=>Number(r.position)>0),money=history.osc_financial_enabled===true;
 const completed=r=>String(r.status||'').toLowerCase()==='afgerond';
 const statusLabel=r=>completed(r)?'Afgerond':Number(r.position)>0?'Uitslag verwerkt':(r.status||'Ingepland');
 const resultLabel=r=>{
  if(!completed(r)||!(Number(r.position)>0))return '—';
  if(r.round==='finale')return position(r.position)+' plaats';
  return r.qualified===true?'Door':r.qualified===false?'Uitgeschakeld':'—';
 };
 body=stats([['Gespeelde SNG’s',number(played.length)],['Overwinningen',number(played.filter(r=>Number(r.position)===1).length)],['Door naar volgende ronde',number(played.filter(r=>r.round!=='finale'&&r.qualified===true).length)]]);
 body+='<p class="muted tiny">De tafelplaats geldt alleen voor de gespeelde SNG. Pas in de finale wordt de eindpositie van het OSC-seizoen bepaald.</p>';
 body+=table(['Ronde / tafel','Datum','Tafelplaats','Status','Resultaat',...(money?['Vereffening']:[])],rows.map(r=>[r.title||r.round||'OSC',shortDate(r.date),position(r.position)+(r.field_size?' / '+r.field_size:''),statusLabel(r),resultLabel(r),...(money?[euro(r.prize)]:[])]));
 }else if(module==='ohc'){
 const rows=x.results||[],wins=rows.filter(r=>r.outcome==='Gewonnen').length,losses=rows.filter(r=>r.outcome==='Verloren').length;
 body=stats([['Gespeelde duels',number(wins+losses)],['Gewonnen',number(wins)],['Verloren',number(losses)]]);
 body+=table(['Ronde','Tegenstander','Speeldatum','Resultaat','Score'],rows.map(r=>[r.round,r.opponent||'Nog onbekend',shortDate(r.date)+(r.time?' · '+r.time.slice(0,5):'')+(r.provisional?' (voorlopig)':''),r.outcome,r.score||'—']));
 }else{
 const qualification={ranking:'Ranking',ranking_finale:'Rankingfinale',osc:'OSC'};
 body=stats([['Editie',String(x.year??'—')],['Eindpositie',position(x.position)],['Status',x.status||'—']]);
 body+=table(['Kwalificatie','Datum','Eindpositie'],[[x.qualification_label||qualification[x.qualification]||x.qualification||'—',x.date?shortDate(x.date):'Datum nog in overleg',position(x.position)]]);
 }
 $('history-content').innerHTML=body;
}
let xpLoading=false;
async function loadPersonalXP(){
 if(xpLoading)return;xpLoading=true;$('refresh-xp').disabled=true;$('xp-status').textContent='XP laden…';
 try{
 const data=await rpc('optsch_xp_rankings');
 const all=(data.all_time||[]).find(r=>r.mine),years=(data.seasonal||[]).filter(r=>r.mine);
 if(!all){$('xp-personal').innerHTML='<p class="empty">Nog geen XP aan je spelersprofiel gekoppeld.</p>';$('xp-status').textContent='';return;}
 const current=years.find(r=>r.season_year===data.reference_year);
 const fmt=v=>new Intl.NumberFormat('nl-NL',{maximumFractionDigits:2}).format(Number(v)||0);
 let body=stats([['All-Time positie',all.position==null?'—':'#'+all.position],['Gewogen XP',fmt(all.xp)],['Levenslang verdiend',fmt(all.raw_xp)],['Jaar '+data.reference_year,current?'#'+current.position+' · '+fmt(current.xp)+' XP':'Nog geen XP']]);
 if(all.future_xp>0)body+='<p class="muted">'+fmt(all.future_xp)+' XP verdiend voor een toekomstig kalenderjaar; telt nog niet mee in All-Time.</p>';
 body+='<h3>XP per jaar</h3>'+table(['Jaar','Positie','Ranking','OSC','OHC','Supercup','XP','Weging'],years.map(r=>[String(r.season_year)+(r.season_year>data.reference_year?' (voorlopig)':''),'#'+r.position,fmt(r.ranking),fmt(r.osc),fmt(r.ohc),fmt(r.supercup),fmt(r.xp),(r.season_year>data.reference_year?0:([100,75,60,50,40][data.reference_year-r.season_year]??10))+'%']));
 $('xp-personal').innerHTML=body;$('xp-status').textContent='De jaarpositie gebruikt 100% van de XP. De All-Time positie is gewogen; toekomstige jaren tellen nog niet mee.';
 }catch(err){$('xp-status').textContent='XP laden mislukt: '+(err.message||err);}
 finally{xpLoading=false;$('refresh-xp').disabled=false;}
}
async function loadHistory(){
 if(historyLoading)return;historyLoading=true;$('refresh-history').disabled=true;$('history-status').textContent='Resultaten laden…';
 try{history=await rpc('optsch_my_competition_history');renderHistory();renderConnections(viewer);$('history-status').textContent='';}
 catch(err){$('history-status').textContent='Resultaten laden mislukt: '+(err.message||err);}
 finally{historyLoading=false;$('refresh-history').disabled=false;}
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
 rememberDevice();await updateDevice();notificationFeedback('Pushmeldingen zijn ingeschakeld op dit apparaat.');
}
async function disable(){
 const subscription=await timeout(reg?.pushManager.getSubscription());
 if(subscription){await rpc('optsch_notification_unsubscribe',{p_endpoint:subscription.endpoint});await subscription.unsubscribe();}
 forgetDevice();await updateDevice();notificationFeedback('Pushmeldingen zijn uitgeschakeld op dit apparaat.');
}
function handleDevice(button,fn){button.addEventListener('click',async()=>{button.disabled=true;try{await fn();}catch(e){notificationFeedback(e.message||String(e),true);}finally{try{await updateDevice();}catch{button.disabled=false;}}});}

function renderPrivacy(p){$('privacy-full').textContent=p.full_name;$('privacy-short').textContent=p.short_name;$('privacy-form').elements.choice.value=p.choice||'full';$('privacy-form').hidden=false;}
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
   renderPrivacy(await rpc('optsch_my_name_privacy'));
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
   if(!await OPTSCHTerms.require(sb))return;
   const {data:profile,error}=await timeout(sb.from('profiles').select('role').eq('id',session.user.id).maybeSingle());
   if(error)throw error;
   if(!profile||!['admin','player'].includes(profile.role)){
      const registration=await rpc('optsch_my_registration_status');
      if(registration==='rejected'){const rejection=await rpc('optsch_my_registration_rejection');$('registration-title').textContent='Registratie geweigerd';$('registration-description').textContent='Je registratie is geweigerd en het bijbehorende spelersprofiel is verwijderd. Registreer je opnieuw om een nieuw profiel en een nieuwe aanvraag aan te maken.';$('registration-rejection-reason').textContent='Reden: '+(rejection?.reason||'Geen reden beschikbaar.');$('registration-rejection-reason').hidden=false;$('rejected-registration-link').hidden=false;}
      $('status').textContent='';$('not-allowed').hidden=false;return;
   }
   const privacy=await rpc('optsch_my_name_privacy');
   if(['optsch.eu','www.optsch.eu'].includes(location.hostname)&&privacy.needs_choice){location.replace('../privacy/?next='+encodeURIComponent(location.pathname));return;}
   await load();
   $('workspace').hidden=false;
   void loadHistory();
   void loadPersonalXP();
   void initNotifications(session.user.id).catch(err=>notificationFeedback(err.message||String(err),true));
 }catch(error){$('status').textContent='Toegang controleren mislukt: '+(error.message||error);$('retry-profile').hidden=false;return;}
 $('refresh').addEventListener('click',()=>{void load();void loadHistory();});
 $('refresh-xp').addEventListener('click',()=>void loadPersonalXP());
 $('refresh-history').addEventListener('click',()=>void loadHistory());
 $('history-edition').addEventListener('change',ev=>{editions[historyModule]=Number(ev.target.value);renderHistory();});
 document.querySelectorAll('[data-history]').forEach(b=>b.addEventListener('click',()=>{historyModule=b.dataset.history;renderHistory();}));
 $('privacy-form').addEventListener('submit',async e=>{e.preventDefault();const button=$('save-privacy');button.disabled=true;try{const result=await rpc('optsch_my_name_privacy',{p_choice:e.currentTarget.elements.choice.value});renderPrivacy(result);$('privacy-feedback').textContent='Je weergavenaam is opgeslagen.';void loadPersonalXP();void loadHistory();}catch(err){$('privacy-feedback').textContent=err.message||String(err);}finally{button.disabled=false;}});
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
