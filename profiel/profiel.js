'use strict';
const URL='https://lnlaqrljtwrxtfsyotnn.supabase.co';
const KEY='sb_publishable_wXilWOoEC4fEBswRNtnWAw_MRQ0AooI';
const $=id=>document.getElementById(id);
const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const labels={osc:'OSC',ohc:'Heads-Up Cup',ranking:'Ranking',supercup:'Supercup'};
const links={ranking:'../ranking/',osc:'../osc/',ohc:'../ohc/',supercup:'../supercup/'};
let sb,viewer={},managerSources=[],loading=false;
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
async function loadManagerRequests(){
 const container=$('manager-links');
 container.hidden=!managerSources.length;
 if(!managerSources.length)return;
 const html=[];
 for(const source of managerSources){
   const [q,c]=await Promise.all([
     timeout(sb.rpc('optsch_profile_link_queue',{p_source:source})),
     timeout(sb.rpc('optsch_profile_link_candidates',{p_source:source}))
   ]);
   if(q.error||c.error){
     html.push('<p>Kon '+esc(labels[source])+'-verzoeken niet laden.</p>');
     continue;
   }
   const candidates=c.data||[];
   html.push('<h3>'+esc(labels[source])+'</h3>');
   if(!q.data?.length)html.push('<p class="muted">Geen openstaande koppelverzoeken.</p>');
   for(const req of q.data||[]){
     html.push('<div class="request-row" data-link-request="'+esc(req.id)+'" data-source="'+source+'">'+
       '<strong>'+esc(req.name||req.email)+'</strong><span class="muted tiny">'+esc(req.email||'')+'</span>'+
       '<label>Geverifieerde deelnemer<select class="candidate"><option value="">Selecteer na controle…</option>'+
       candidates.map(p=>'<option value="'+esc(p.id)+'">'+esc(p.name)+' · '+esc(p.event)+'</option>').join('')+
       '</select></label><div class="actions">'+
       '<button type="button" class="secondary" data-action="approve">Koppeling goedkeuren</button>'+
       '<button type="button" class="secondary" data-action="reject">Afwijzen</button></div></div>');
   }
 }
 $('manager-requests').innerHTML=html.join('');
}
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
   await loadManagerRequests();
   $('status').textContent='';
 }catch(error){$('status').textContent='Profiel laden mislukt: '+(error.message||error);}
 finally{loading=false;}
}
document.addEventListener('DOMContentLoaded',async()=>{
 if(!window.supabase?.createClient){$('status').textContent='Inloggen is niet beschikbaar. Controleer je verbinding.';return;}
 sb=window.supabase.createClient(URL,KEY);
 try{
   const {data:{session},error:sessionError}=await timeout(sb.auth.getSession());
   if(sessionError)throw sessionError;
   if(!session?.user){$('status').textContent='Log eerst in via OPTSCH.';$('not-allowed').hidden=false;return;}
   const {data:profile,error}=await timeout(sb.from('profiles').select('role').eq('id',session.user.id).maybeSingle());
   if(error)throw error;
   if(!profile||!['admin','player'].includes(profile.role)){
      $('status').textContent='';$('not-allowed').hidden=false;return;
   }
   const [osc,ohc]=await Promise.all([
     timeout(sb.rpc('optsch_is_module_manager',{p_module:'osc'})),
     timeout(sb.rpc('optsch_is_module_manager',{p_module:'ohc'}))
   ]);
   if(osc.data===true)managerSources.push('osc');
   if(ohc.data===true)managerSources.push('ohc');
   $('workspace').hidden=false;
   await load();
 }catch(error){$('status').textContent='Toegang controleren mislukt: '+(error.message||error);}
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
 $('manager-requests').addEventListener('click',async e=>{
   const button=e.target.closest('button[data-action]');
   if(!button||button.disabled)return;
   const entry=button.closest('[data-link-request]');
   const approved=button.dataset.action==='approve';
   const playerId=entry.querySelector('select.candidate').value;
   if(approved&&!playerId){feedback('Kies eerst de juiste deelnemer.',true);return;}
   if(!window.confirm((approved?'Identiteit gecontroleerd en koppeling goedkeuren?':'Koppelverzoek afwijzen?')+
     ' Deze actie geldt uitsluitend voor de geselecteerde speler.'))return;
   button.disabled=true;
   const {error}=await sb.rpc('optsch_decide_profile_link',{
     p_request_id:entry.dataset.linkRequest,p_source_player_id:approved?playerId:null,p_approve:approved
   });
   if(error){feedback(error.message,true);button.disabled=false;return;}
   feedback('Verzoek verwerkt.');await load();
 });
});
