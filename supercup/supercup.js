'use strict';
import { createClient } from '@supabase/supabase-js';
const PROJECT_URL='https://lnlaqrljtwrxtfsyotnn.supabase.co';
const PUBLISHABLE_KEY="sb_publishable_wXilWOoEC4fEBswRNtnWAw_MRQ0AooI";
const $=id=>document.getElementById(id);
const escapeHTML=(v)=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const TYPES={
 osc:{label:'OSC-kampioen',description:'Winnaar van de OSC'},
 ranking:{label:'Rankingkampioen',description:'Winnaar van het Rankingklassement'},
 ranking_finale:{label:'Finalekampioen',description:'Winnaar van de Rankingfinale'}
};
let sb,approved=false,isAdmin=false,editions=[],qualifiers=[],activeEditionId=null,dateState=null,dateRequest=0;
const withTimeout=(promise,message)=>{let timeoutId;return Promise.race([Promise.resolve(promise),new Promise((_,reject)=>{timeoutId=setTimeout(()=>reject(new Error(message)),12000);})]).finally(()=>clearTimeout(timeoutId));};
const alert=(message,failed=false)=>{const el=$('feedback');el.textContent=message||'';el.classList.toggle('error',failed);el.hidden=!message;};
function niceDate(value){
 if(!value)return 'Datum nog niet vastgesteld';
 return new Date(value+'T12:00:00').toLocaleDateString('nl-NL',{day:'numeric',month:'long',year:'numeric'});
}
function sortedEntries(){return qualifiers.slice().sort((a,b)=>{
 const priority=['ranking','osc','ranking_finale'];
 return priority.indexOf(a.qualification)-priority.indexOf(b.qualification);
});}
const COMPETITION_NAMES={ranking:'Rankingseizoen',osc:'OSC',ranking_finale:'Rankingfinale'};
function qualificationLabel(q){
 const cat=TYPES[q.qualification]||{label:q.qualification,description:''};
 return Number(q.source_position)>1?COMPETITION_NAMES[q.qualification]+' · doorgeschoven':cat.label;
}
function qualificationDescription(q){
 return Number(q.source_position)>1?'Geplaatst via de '+q.source_position+'e plaats in '+COMPETITION_NAMES[q.qualification]+' (doorschuifregel)':(TYPES[q.qualification]?.description||'');
}
function render(){
 const edition=editions.find(e=>e.id===activeEditionId);
 $('edition-select').innerHTML=editions.map(e=>'<option value="'+escapeHTML(e.id)+'">'+escapeHTML(String(e.year))+
   (e.archived_at?' · Archief':' · Actief')+'</option>').join('');
 $('edition-select').value=activeEditionId||'';
 $('edition-selector').hidden=editions.length<2;
 if(!edition){$('competition').hidden=true;$('empty').hidden=false;$('date-panel').hidden=true;$('admin-panel').hidden=true;return;}
 $('empty').hidden=true;$('competition').hidden=false;
 $('year').textContent=edition.year;
 $('event-date').textContent=edition.archived_at||edition.date_confirmed_at?niceDate(edition.event_date)+(edition.start_time?' · '+edition.start_time.slice(0,5)+' uur':''):'Datum nog in overleg';
 const done=edition.status==='afgerond';
 $('cup-status').textContent=edition.archived_at?'Gearchiveerd':done?'Einduitslag geregistreerd':'Uitslag nog niet geregistreerd';
 $('archive-note').hidden=!edition.archived_at;
 const entries=sortedEntries();
 $('date-panel').hidden=Boolean(edition.archived_at)||done;
 renderDates();
 $('competitors').innerHTML=['ranking','osc','ranking_finale'].map(kind=>{const q=entries.find(x=>x.qualification===kind&&x.player_id);if(!q)return '<article class="entrant"><span class="qualification">'+escapeHTML(COMPETITION_NAMES[kind])+'</span><h3>Nog niet bekend</h3><p>Deze competitie levert één deelnemer.</p></article>';
   const cat=TYPES[q.qualification]||{label:q.qualification,description:''};
   const place=Number(q.finish_position);
   const medal=done&&place===1?'🏆 ':done&&place===2?'🥈 ':done&&place===3?'🥉 ':'';
   return '<article class="entrant"><span class="qualification">'+escapeHTML(qualificationLabel(q))+'</span>'+
     '<h3>'+medal+escapeHTML(q.player_name_snapshot)+'</h3>'+
     '<p>'+escapeHTML(qualificationDescription(q))+'</p>'+
     (done&&place?'<span class="place">'+place+'e plaats</span>':'')+'</article>';
 }).join('');
 const winner=entries.find(x=>Number(x.finish_position)===1);
 $('champion').hidden=!done||!winner;
 if(winner)$('champion-name').textContent=winner.player_name_snapshot;
 $('pending-result').hidden=done;
 $('pending-result').textContent=edition.archived_at
   ? 'De Supercup is afgesloten en gearchiveerd. De historische einduitslag is nog niet geregistreerd.'
   : 'De einduitslag is nog niet vastgelegd. Kwalificaties kunnen doorschuiven zolang de deelnemerslijst nog niet definitief is.';
 $('admin-panel').hidden=!isAdmin||entries.length!==3;
 if(isAdmin&&entries.length===3){
   $('admin-results').innerHTML=entries.map(q=>{
     const cat=TYPES[q.qualification]||{label:q.qualification};
     const options=['','1','2','3'].map(pos=>
       '<option value="'+pos+'"'+(String(q.finish_position||'')===pos?' selected':'')+'>'+
       (pos?pos+'e plaats':'Selecteer positie')+'</option>').join('');
     return '<label class="result-row"><span>'+escapeHTML(qualificationLabel(q))+' · '+escapeHTML(q.player_name_snapshot)+
       '</span><select data-qualifier="'+escapeHTML(q.id)+'">'+options+'</select></label>';
   }).join('');
 }
}
async function loadCompetitions(){
 const {data:editionRows,error:edError}=await withTimeout(
  sb.from('supercup_editions').select('id,year,event_date,start_time,date_confirmed_at,status,archived_at').order('year',{ascending:false}),
  'De Supercup-edities konden niet tijdig worden opgehaald.'
 );
 if(edError)throw edError;
 editions=editionRows||[];
 if(!editions.length){activeEditionId=null;qualifiers=[];render();return;}
 if(!editions.some(e=>e.id===activeEditionId)){
   const queryYear=Number(new URLSearchParams(window.location.search).get('jaar'));
   const specified=editions.find(e=>e.year===queryYear);
   const live=editions.find(e=>!e.archived_at);
   activeEditionId=(specified||live||editions[0]).id;
 }
 await loadQualifiers();
}
async function loadQualifiers(){
 const {data,error}=await withTimeout(
  sb.from('supercup_qualifiers').select('id,qualification,player_id,player_name_snapshot,finish_position,source_position').eq('edition_id',activeEditionId),
  'De Supercup-uitslag kon niet tijdig worden opgehaald.'
 );
 if(error)throw error;
 qualifiers=data||[];
 dateState=null;render();
 await loadDates();
}
const reasons={proposal_unanimous:'Iedere speler is beschikbaar op de voorsteldatum.',common_availability:'Deze datum is voor alle spelers beschikbaar.',fallback_no_common:'Geen gezamenlijke beschikbare datum; de voorsteldatum geldt.',fallback_deadline:'De reactietermijn is verstreken; de voorsteldatum geldt.',fallback_no_responses:'Niemand heeft gereageerd; de voorsteldatum geldt.',respondents_availability:'De datum is bepaald op basis van de spelers die tijdig hebben gereageerd.',rescheduled_by_manager:'De datum is op verzoek van de spelers verplaatst.'};
function renderDates(){
 const s=dateState;
 $('date-form').hidden=true;$('date-details').hidden=true;$('reschedule-panel').hidden=true;
 if(!s){$('date-status').textContent='Datumkeuze laden…';return;}
 if(!s.finale_date){$('date-status').textContent='De datum van de Rankingfinale is nog niet bekend.';return;}
 $('date-details').hidden=false;
 $('proposal-date').textContent=niceDate(s.proposal_date);
 $('date-responses').textContent=s.submitted+' / 3 · '+s.qualified+' geplaatst';
 $('date-window').textContent='Beschikbare periode: '+niceDate(s.first_date)+' t/m '+niceDate(s.last_date)+'. Invullen uiterlijk '+niceDate(s.deadline)+' om 23:59.';
 if(s.confirmed_date){$('date-status').textContent='Definitieve speeldatum: '+niceDate(s.confirmed_date)+(s.start_time?' om '+s.start_time.slice(0,5)+' uur':'')+'. '+(reasons[s.reason]||'');$('reschedule-panel').hidden=!s.can_reschedule;if(s.can_reschedule){$('reschedule-date').min=s.today;$('reschedule-date').value=s.confirmed_date;}return;}
 if(s.late){$('date-status').textContent='De voorsteldatum is verstreken zonder datumvaststelling. Neem contact op met de organisatie.';return;}
 if(!s.mine&&s.qualified!==3){$('date-status').textContent='Iedere speler kan direct na zijn eigen kwalificatie beschikbaarheid doorgeven.';return;}
 if(!s.can_submit){$('date-status').textContent=s.mine?'De reactietermijn is verstreken. De datum wordt automatisch vastgesteld.':'De drie geplaatste spelers bepalen de speeldatum.';return;}
 $('date-status').textContent=s.my_dates!==null?'Je beschikbaarheid is opgeslagen. Je kunt deze aanpassen zolang de datumkeuze openstaat.':'Geef je beschikbaarheid door.';
 const start=new Date(s.first_date+'T12:00:00Z');const dates=Array.from({length:14},(_,i)=>{const dt=new Date(start);dt.setUTCDate(dt.getUTCDate()+i);return dt.toISOString().slice(0,10)});
 $('available-dates').innerHTML=dates.map(date=>{
 const past=date<s.today,selected=(s.my_dates||[]).includes(date)&&!past;
 const label=new Date(date+'T12:00:00').toLocaleDateString('nl-NL',{weekday:'short',day:'numeric',month:'long'});
 return '<label class="date-option'+(date===s.proposal_date?' proposed':'')+(past?' past':'')+'"><input type="checkbox" value="'+date+'"'+(selected?' checked':'')+(past?' disabled':'')+'><span>'+escapeHTML(label)+(date===s.proposal_date?'<small>Voorsteldatum</small>':'')+'</span></label>';
 }).join('');
 $('preferred-start').value=s.my_start_time||'';
 $('date-form').hidden=false;
}
async function loadDates(){
 const id=activeEditionId,request=++dateRequest,edition=editions.find(e=>e.id===id);
 if(!edition||edition.archived_at||edition.status==='afgerond')return;
 try{const {data,error}=await withTimeout(sb.rpc('optsch_supercup_date_state',{p_edition_id:id}),'Datumkeuze laden duurt te lang.');
 if(error)throw error;if(request!==dateRequest||id!==activeEditionId)return;dateState=data;renderDates();
 if(data.confirmed_date)$('event-date').textContent=niceDate(data.confirmed_date)+(data.start_time?' · '+data.start_time.slice(0,5)+' uur':'');
 }catch(error){if(request===dateRequest&&id===activeEditionId)$('date-status').textContent='Datumkeuze laden mislukt: '+(error.message||error);}
}
async function init(){
 try{
  sb=createClient(PROJECT_URL,PUBLISHABLE_KEY);
  const {data:{session},error:sessionError}=await withTimeout(
    sb.auth.getSession(), 'Het ophalen van de inlogsessie duurt te lang. Probeer opnieuw.'
  );
  if(sessionError)throw sessionError;
  if(!session?.user){$('need-login').hidden=false;$('loading').hidden=true;return;}
  const {data:profile,error:profileError}=await withTimeout(
    sb.from('profiles').select('role').eq('id',session.user.id).maybeSingle(),
    'Je accountgegevens konden niet tijdig worden geladen.'
  );
  if(profileError)throw profileError;
  approved=Boolean(profile&&['admin','player'].includes(profile.role));
  if(!approved){$('need-approval').hidden=false;$('loading').hidden=true;return;}
  const {data:managerAccess,error:managerError}=await withTimeout(
    sb.rpc('optsch_is_module_manager',{p_module:'supercup'}),
    'Je Supercup-beheerrechten konden niet tijdig worden gecontroleerd.'
  );
  if(managerError)throw managerError;
  isAdmin=managerAccess===true;
  $('content').hidden=false;
  await loadCompetitions();
  $('loading').hidden=true;
 }catch(error){
  $('loading').hidden=true;
  $('retry-load').hidden=false;
  alert('De Supercup kon niet geladen worden: '+(error.message||error),true);
 }
}
$('edition-select').addEventListener('change',async e=>{
 activeEditionId=e.target.value;
 const selected=editions.find(x=>x.id===activeEditionId);
 const url=new URL(window.location.href);
 if(selected)url.searchParams.set('jaar',String(selected.year));
 window.history.replaceState(null,'',url.pathname+url.search);
 try{await loadQualifiers();alert('');}catch(error){alert(error.message,true);}
});
$('date-form').addEventListener('submit',async e=>{
 e.preventDefault();if(!approved||!dateState?.can_submit)return;
 const id=activeEditionId,finale=dateState.finale_date,dates=[...$('available-dates').querySelectorAll('input:checked:not(:disabled)')].map(el=>el.value);
 if(!dates.length&&!window.confirm('Je geeft aan dat je op geen enkele dag beschikbaar bent. Klopt dit?'))return;
 const button=$('save-date');button.disabled=true;
 try{
  const {data,error}=await withTimeout(sb.rpc('optsch_supercup_submit_dates',{p_edition_id:id,p_finale_date:finale,p_dates:dates,p_start_time:$('preferred-start').value||null}),'Het opslaan duurt te lang.');
  if(error)throw error;if(id!==activeEditionId)return;
  dateState=data;renderDates();
  if(data.confirmed_date){await loadCompetitions();alert('De Supercupdatum is definitief vastgesteld: '+niceDate(data.confirmed_date));}
  else alert('Je beschikbaarheid is opgeslagen.');
 }catch(error){alert('Opslaan mislukt: '+(error.message||error),true);}
 finally{button.disabled=false;}
});
$('reschedule-form').addEventListener('submit',async e=>{
 e.preventDefault();if(!isAdmin||!dateState?.can_reschedule)return;
 const date=$('reschedule-date').value,reason=$('reschedule-reason').value.trim(),button=$('save-reschedule');
 if(!date||reason.length<5)return;
 if(!window.confirm('De definitieve speeldatum verplaatsen naar '+niceDate(date)+' op verzoek van de spelers?'))return;
 button.disabled=true;try{const {error}=await withTimeout(sb.rpc('optsch_supercup_reschedule',{p_edition_id:activeEditionId,p_date:date,p_reason:reason}),'Opslaan duurt te lang.');if(error)throw error;$('reschedule-reason').value='';await loadCompetitions();alert('De Supercupdatum is verplaatst.');}catch(error){alert('Verplaatsen mislukt: '+(error.message||error),true);}finally{button.disabled=false;}
});
$('refresh-dates').addEventListener('click',()=>void loadDates());
$('result-form').addEventListener('submit',async e=>{
 e.preventDefault();
 if(!isAdmin||!approved)return;
 const selects=[...$('admin-results').querySelectorAll('select[data-qualifier]')];
 if(selects.length!==3){alert('Er zijn niet precies drie deelnemers.',true);return;}
 const values=selects.map(s=>({id:s.dataset.qualifier,position:Number(s.value)}));
 if(new Set(values.map(v=>v.position)).size!==3||values.some(v=>![1,2,3].includes(v.position))){
   alert('Geef iedere deelnemer een unieke positie: 1, 2 of 3.',true);return;
 }
 const button=$('save-results');button.disabled=true;
 try{
  const {error}=await withTimeout(sb.rpc('supercup_save_results',{
    p_edition_id:activeEditionId,p_results:values
  }), 'Het opslaan duurt te lang. Controleer of de uitslag is bewaard voordat je opnieuw opslaat.');
  if(error)throw error;
  await loadCompetitions();
  alert('De Supercup-einduitslag is opgeslagen.');
 }catch(error){alert('Opslaan mislukt: '+(error.message||error),true);}
 finally{button.disabled=false;}
});
$('retry-load').addEventListener('click',()=>window.location.reload());
void init();