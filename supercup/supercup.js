'use strict';
import { createClient } from '@supabase/supabase-js';
import {cupLogo,canChangeCupLogo} from './supercup-logo.mjs';
const PROJECT_URL='https://lnlaqrljtwrxtfsyotnn.supabase.co';
const PUBLISHABLE_KEY="sb_publishable_wXilWOoEC4fEBswRNtnWAw_MRQ0AooI";
const $=id=>document.getElementById(id);
const escapeHTML=(v)=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const TYPES={
 osc:{label:'OSC-kampioen',description:'Winnaar van de OSC'},
 ranking:{label:'Rankingkampioen',description:'Winnaar van het Rankingklassement'},
 ranking_finale:{label:'Finalekampioen',description:'Winnaar van de Rankingfinale'}
};
let fundingByYear=new Map();
let sb,approved=false,isAdmin=false,editions=[],qualifiers=[],activeEditionId=null,dateState=null,dateRequest=0;
const withTimeout=(promise,message)=>{let timeoutId;return Promise.race([Promise.resolve(promise),new Promise((_,reject)=>{timeoutId=setTimeout(()=>reject(new Error(message)),12000);})]).finally(()=>clearTimeout(timeoutId));};
const alert=(message,failed=false)=>{const el=$('feedback');el.textContent=message||'';el.classList.toggle('error',failed);el.hidden=!message;};
function niceDate(value){
 if(!value)return 'Datum nog niet vastgesteld';
 return new Date(value+'T12:00:00').toLocaleDateString('nl-NL',{day:'numeric',month:'long',year:'numeric'});
}
const DEFAULT_SOURCES=[{key:'ranking',label:'Rankingseizoen'},{key:'osc',label:'OSC'},{key:'ranking_finale',label:'Rankingfinale'}];
const RULES_2027_TEXT="Vanaf seizoen 2027 zijn er maximaal zeven kwalificatieplaatsen: de winnaar van het Rankingseizoen, de OSC-kampioen, de vier Rankingperiodekampioenen en de winnaar van de Rankingfinale. Bij dubbele kwalificatie behoudt de speler het ticket uit de lager gerangschikte competitie. Alleen de nummer 2 van dezelfde einduitslag kan een vrijgekomen ticket overnemen, mits deze nog niet geplaatst is (2-stopregel). Bij meerdere vrijgekomen periodetickets wordt eerst het maximale aantal unieke deelnemers bepaald; daarna hebben de hoogste periodepunten voorrang. Bij gelijke punten gelden de periodetiebreakers. Kan een ticket niet worden ingevuld, dan vervalt het. Ook bij een definitieve afmelding vervalt de plaats zonder vervanger.";
const RULES_2027_ORDER="1. Rankingseizoen · 2. OSC · 3. Rankingperiodes (alle vier gelijkwaardig) · 4. Rankingfinale";
function currentEdition(){return editions.find(e=>e.id===activeEditionId);}
function sources(){return currentEdition()?.qualification_sources||DEFAULT_SOURCES;}
function sourceBase(k){return String(k).split('#')[0];}
function sourceSlots(k){return Number(sources().find(s=>s.key===sourceBase(k))?.slots??1);}
function targetSlots(){return sources().reduce((sum,s)=>sum+Number(s.slots??1),0);}
function slotSources(){return sources().flatMap(s=>Array.from({length:Number(s.slots??1)},(_,i)=>({...s,slotKey:s.key+(i?'#'+(i+1):''),slot:i+1})));}
function configuredLayout(){return sources().some(s=>s.slots!=null)&& (sources().length!==7||sources().some(s=>Number(s.slots??1)!==1)||sources().map(s=>s.key).join(',')!=='ranking,osc,ranking_period_1,ranking_period_2,ranking_period_3,ranking_period_4,ranking_finale');}
function uses2027(){return Number(currentEdition()?.year)>=2027&&(sources().some(s=>s.key==='ranking_period_1')||sources().some(s=>s.slots!=null));}
function qualificationFinalized(){const e=currentEdition();return uses2027()?Boolean(dateState?.qualifications_finalized||e?.status==='afgerond'||e?.archived_at):sortedEntries().length===targetSlots();}
function sortedEntries(){const priority=slotSources().map(s=>s.slotKey);return qualifiers.filter(q=>q.player_id&&priority.includes(q.qualification)).sort((a,b)=>priority.indexOf(a.qualification)-priority.indexOf(b.qualification));}
function competitionName(key){return sources().find(s=>s.key===sourceBase(key))?.label||sourceBase(key);}
function qualificationLabel(q){
 return Number(q.source_position)>sourceSlots(q.qualification)?competitionName(q.qualification)+' · doorgeschoven':(sourceSlots(q.qualification)>1?competitionName(q.qualification):TYPES[sourceBase(q.qualification)]?.label||competitionName(q.qualification));
}
function qualificationDescription(q){
 return Number(q.source_position)>sourceSlots(q.qualification)?'Geplaatst via de '+q.source_position+'e plaats in '+competitionName(q.qualification)+' (doorschuifregel)':(sourceSlots(q.qualification)>1?'Geplaatst als nummer '+q.source_position+' van '+competitionName(q.qualification):TYPES[sourceBase(q.qualification)]?.description||'Winnaar van '+competitionName(q.qualification));
}
function renderCupLogo(edition){
 const image=$('cup-logo'),logo=cupLogo(edition);
 if(image.getAttribute('src')!==logo.url)image.src=logo.url;
 image.alt=logo.alt;
 $('cup-logo-settings').hidden=!canChangeCupLogo(edition,isAdmin);
 if(canChangeCupLogo(edition,isAdmin))$('cup-logo-variant').value=edition.logo_variant==='jubileum'?'jubileum':'normal';
}
$('cup-logo').addEventListener('error',()=>{
 const image=$('cup-logo'),fallback=cupLogo(null);
 if(image.getAttribute('src')!==fallback.url){image.src=fallback.url;image.alt=fallback.alt;}
});
$('cup-logo-form').addEventListener('submit',async e=>{
 e.preventDefault();
 const edition=currentEdition(),variant=$('cup-logo-variant').value;
 if(!canChangeCupLogo(edition,isAdmin)||!['normal','jubileum'].includes(variant))return;
 const button=$('cup-logo-save');button.disabled=true;
 try{
  const {data,error}=await withTimeout(sb.from('supercup_editions').update({logo_variant:variant}).eq('id',edition.id).is('archived_at',null).select('id,logo_variant').maybeSingle(),'Opslaan duurt te lang.');
  if(error)throw error;
  if(!data)throw new Error('Geen wijziging opgeslagen. Controleer je beheerrechten en de editie.');
  edition.logo_variant=data.logo_variant;
  if(activeEditionId===edition.id)renderCupLogo(edition);
  alert('Logo-uitvoering opgeslagen.');
 }catch(error){alert('Logo opslaan mislukt: '+(error.message||error),true);}
 finally{button.disabled=false;}
});
function renderFunding(edition){
 const panel=$('cup-funding');if(!panel)return;
 const year=Number(edition?.year)||2027;
 if(year>=2027){
  const plan=isAdmin?fundingByYear.get(year):null;
  panel.hidden=!plan;
  if(!plan)return;
  const ranking=plan.ranking.rules.supercup_contribution,osc=plan.osc.rules.supercup_contribution;
  const rules=plan.supercup.rules,pot=ranking+osc;
  const first=Math.round(pot*rules.winner_weight/(rules.winner_weight+rules.runner_up_weight));
  const xp=value=>value.toLocaleString('nl-NL')+' XP';
  $('cup-funding-title').textContent='XP-pot Supercup '+year;
  $('cup-funding-detail').textContent='Ranking: '+xp(ranking)+' · OSC: '+xp(osc);
  $('cup-funding-total').textContent=xp(pot);
  $('cup-funding-prizes').textContent='1e plaats: '+xp(first)+' · 2e plaats: '+xp(pot-first);
  $('cup-funding-costs').replaceChildren();
  const link=document.createElement('a');
  link.href='../xp/?jaar='+year+'&competitie=supercup#xp-instellingen';link.textContent='XP-instellingen';
  $('cup-funding-costs').append(link);
  return;
 }
 const funding=isAdmin?(fundingByYear.get(Number(edition?.year))||(!editions.some(e=>Number(e.year)===2027)?fundingByYear.get(2027):null)):null;
 panel.hidden=!funding;
 if(!funding)return;
 const money=n=>new Intl.NumberFormat('nl-NL',{style:'currency',currency:'EUR'}).format(Number(n)||0).replace('€','♤');
 $('cup-funding-title').textContent='Prijzenpot Supercup '+funding.year+(funding.status==='concept'?' · concept':'');
 $('cup-funding-detail').textContent=Array.isArray(funding.sources)?funding.sources.map(s=>s.label+': '+s.slots+' plaats'+(s.slots===1?'':'en')+' · '+money(s.contribution)).join(' | '):'Ranking: '+money(funding.ranking_fixed)+' + '+funding.period_count+' × '+money(funding.ranking_per_period)+' = '+money(funding.ranking_total)+' · OSC: '+money(funding.osc_total);
 $('cup-funding-total').textContent=money(funding.total);
 $('cup-funding-prizes').textContent=funding.first_prize==null&&funding.second_prize==null?'Prijsverdeling nog niet vastgesteld.':'1e plaats: '+money(funding.first_prize)+' · 2e plaats: '+money(funding.second_prize);
 $('cup-funding-costs').textContent='Buiten de prijzenpot, ten laste van Ranking: verzending '+money(funding.shipping_cost)+'. De Supercupbokaal wordt samen met de overige bokalen geboekt.';
}
function render(){
 const edition=editions.find(e=>e.id===activeEditionId);
 renderFunding(edition);
 renderCupLogo(edition);
 const upcoming=$('upcoming-qualification-rules'),historical=$('qualification-edition-heading');
 if(upcoming){upcoming.hidden=editions.some(e=>Number(e.year)===2027);$('upcoming-rule-text').textContent=RULES_2027_TEXT;$('upcoming-rule-order').textContent=RULES_2027_ORDER;}
 if(historical){historical.hidden=!edition;historical.textContent=edition?'Regels editie '+edition.year+(edition.archived_at?' (archief)':''):'';}
 $('qualification-rule-text').hidden=!edition;
 $('qualification-order').hidden=!edition;
 $('edition-select').innerHTML=editions.map(e=>'<option value="'+escapeHTML(e.id)+'">'+escapeHTML(String(e.year))+
   (e.archived_at?' · Archief':' · Actief')+'</option>').join('');
 $('edition-select').value=activeEditionId||'';
 $('edition-selector').hidden=editions.length<2;
 if(!edition){$('competition').hidden=true;$('empty').hidden=false;$('date-panel').hidden=true;$('admin-panel').hidden=true;$('extra-panel').hidden=true;$('reschedule-panel').hidden=true;return;}
 $('empty').hidden=true;$('competition').hidden=false;
 $('year').textContent=edition.year;
 $('event-date').textContent=edition.archived_at||edition.date_confirmed_at?niceDate(edition.event_date)+(edition.start_time?' · '+edition.start_time.slice(0,5)+' uur':''):'Datum nog in overleg';
 const done=edition.status==='afgerond';
 $('cup-status').textContent=edition.archived_at?'Gearchiveerd':done?'Einduitslag geregistreerd':'Uitslag nog niet geregistreerd';
 $('archive-note').hidden=!edition.archived_at;
 const entries=sortedEntries(),rules2027=uses2027(),finalized=qualificationFinalized();
 $('date-panel').hidden=Boolean(edition.archived_at)||done;
 renderDates();
 $('qualification-order').textContent=rules2027&&!configuredLayout()?RULES_2027_ORDER:sources().map((s,i)=>(i+1)+'. '+s.label+' ('+Number(s.slots??1)+' plaats'+(Number(s.slots??1)===1?'':'en')+')').join(' · ');
 $('qualification-rule-text').textContent=rules2027?(configuredLayout()?'Maximaal '+targetSlots()+' kwalificatieplaatsen. De top N per competitie kwalificeert rechtstreeks; plaats N+1 is de enige mogelijke reserve. Bij dubbele kwalificatie behoudt de speler het ticket uit de lager gerangschikte competitie. De Rankingperiodes zijn gelijkwaardig. Niet invulbare tickets vervallen.':RULES_2027_TEXT):'Elke competitie leverde één kwalificatieplaats. Bij dubbele kwalificatie behield de speler de plaats uit de lager gerangschikte competitie. De plaats uit de hoger gerangschikte competitie schoof door naar de eerstvolgende nog niet geplaatste speler uit diezelfde einduitslag.';
 $('competitors').innerHTML=slotSources().map(source=>{const kind=source.slotKey;const q=entries.find(x=>x.qualification===kind&&x.player_id);if(!q)return '<article class="entrant"><span class="qualification">'+escapeHTML(source.label+(Number(source.slots??1)>1?' · plaats '+source.slot:''))+'</span><h3>'+(rules2027&&finalized?'Vervallen':'Nog niet bekend')+'</h3><p>'+(rules2027?'Kwalificatieplaats '+source.slot+' van '+Number(source.slots??1)+'.':'Deze competitie levert één deelnemer.')+'</p></article>';
   const cat=TYPES[q.qualification]||{label:q.qualification,description:''};
   const place=Number(q.finish_position);
   const medal=done&&place===1?'🏆 ':done&&place===2?'🥈 ':done&&place===3?'🥉 ':'';
   const xp=done&&place&&q.xp_awarded!=null?' <span class="place">'+q.xp_awarded.toLocaleString('nl-NL')+' XP</span>':'';
   return '<article class="entrant"><span class="qualification">'+escapeHTML(qualificationLabel(q))+'</span>'+
     '<h3>'+medal+escapeHTML(q.player_name_snapshot)+'</h3>'+
     '<p>'+escapeHTML(qualificationDescription(q))+'</p>'+
     (done&&place?'<span class="place">'+place+'e plaats</span>':'')+xp+(rules2027&&finalized&&isAdmin&&!done&&!edition.archived_at?'<button type="button" data-withdraw="'+escapeHTML(q.player_id)+'">Afmelding verwerken</button>':'')+'</article>';
 }).join('');
 const winner=entries.find(x=>Number(x.finish_position)===1);
 $('champion').hidden=!done||!winner;
 if(winner)$('champion-name').textContent=winner.player_name_snapshot;
 $('pending-result').hidden=done;
 $('pending-result').textContent=edition.archived_at
   ? 'De Supercup is afgesloten en gearchiveerd. De historische einduitslag is nog niet geregistreerd.'
   : 'De einduitslag is nog niet vastgelegd. Kwalificaties kunnen doorschuiven zolang de deelnemerslijst nog niet definitief is.';
 const total=rules2027&&finalized?entries.length:targetSlots();
 const canEnter=isAdmin&&finalized&&total>0&&entries.length===total;
 $('admin-panel').hidden=!canEnter;
 $('extra-panel').hidden=!isAdmin||Boolean(edition.archived_at)||done||Boolean(edition.date_confirmed_at)||!sources().some(s=>s.key.startsWith('extra_'));
 if(canEnter){
   $('admin-results').innerHTML=entries.map(q=>{
     const cat=TYPES[q.qualification]||{label:q.qualification};
     const options=['',...Array.from({length:total},(_,i)=>String(i+1))].map(pos=>
       '<option value="'+pos+'"'+(String(q.finish_position||'')===pos?' selected':'')+'>'+
       (pos?pos+'e plaats':'Selecteer positie')+'</option>').join('');
     return '<label class="result-row"><span>'+escapeHTML(qualificationLabel(q))+' · '+escapeHTML(q.player_name_snapshot)+
       '</span><select data-qualifier="'+escapeHTML(q.id)+'">'+options+'</select></label>';
   }).join('');
 }
}
async function loadCompetitions(){
 const {data:editionRows,error:edError}=await withTimeout(
  sb.from('supercup_editions').select('id,year,event_date,start_time,date_confirmed_at,status,archived_at,qualification_sources,logo_variant').order('year',{ascending:false}),
  'De Supercup-edities konden niet tijdig worden opgehaald.'
 );
 if(edError)throw edError;
 editions=editionRows||[];
 fundingByYear.clear();
 if(isAdmin){
  const years=[...new Set([...editions.map(e=>Number(e.year)),2027])];
  await Promise.allSettled(years.map(async year=>{
   const {data,error}=await withTimeout(sb.rpc(year>=2027?'optsch_competition_xp_settings':'optsch_supercup_funding',{p_year:year}),'Supercupverdeling laden duurt te lang.');
   if(!error&&data)fundingByYear.set(year,data);
  }));
 }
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
 const edition=editions.find(e=>e.id===activeEditionId);
 if(!edition)return;
 const {data,error}=await withTimeout(
  sb.from('optsch_supercup_display_qualifiers').select('id,qualification,player_id,player_name_snapshot,finish_position,source_position').eq('edition_id',edition.id),
  'De Supercup-uitslag kon niet tijdig worden opgehaald.'
 );
 if(error)throw error;
 if(edition.id!==activeEditionId)return;
 qualifiers=data||[];
 dateState=null;render();
 await Promise.all([loadDates(),loadExtraResults(),loadResultXp(edition)]);
}
async function loadResultXp(edition){
 if(edition.status!=='afgerond')return;
 try{
  const {data,error}=await withTimeout(sb.rpc('optsch_xp_result_awards',{p_competition:'supercup',p_year:edition.year}),
   'Supercup-XP laden duurt te lang.');
  if(error)throw error;
  if(edition.id!==activeEditionId)return;
  const awards=new Map(data.filter(row=>row.result_key==='cup:'+edition.id).map(row=>[row.player_ref,row.xp]));
  qualifiers=qualifiers.map(row=>({...row,xp_awarded:awards.get(String(row.player_id))??0}));
  render();
 }catch(error){console.error('Supercup-XP laden mislukt:',error);}
}
const reasons={proposal_unanimous:'Iedere speler is beschikbaar op de voorsteldatum.',common_availability:'Deze datum is voor alle spelers beschikbaar.',fallback_no_common:'Geen gezamenlijke beschikbare datum; de voorsteldatum geldt.',fallback_deadline:'De reactietermijn is verstreken; de voorsteldatum geldt.',fallback_no_responses:'Niemand heeft gereageerd; de voorsteldatum geldt.',respondents_availability:'De datum is bepaald op basis van de spelers die tijdig hebben gereageerd.',rescheduled_by_manager:'De datum is op verzoek van de spelers verplaatst.'};
function renderDates(){
 const s=dateState;
 $('date-form').hidden=true;$('date-details').hidden=true;$('reschedule-panel').hidden=true;
 if(!s){$('date-status').textContent='Datumkeuze laden…';return;}
 if(!s.finale_date){$('date-status').textContent='De datum van de Rankingfinale is nog niet bekend.';return;}
 $('date-details').hidden=false;
 $('proposal-date').textContent=niceDate(s.proposal_date);
 $('date-responses').textContent=s.submitted+' / '+(s.target??targetSlots())+' · '+s.qualified+' geplaatst';
 $('date-window').textContent='Beschikbare periode: '+niceDate(s.first_date)+' t/m '+niceDate(s.last_date)+'. Invullen uiterlijk '+niceDate(s.deadline)+' om 23:59.';
 if(s.confirmed_date){$('date-status').textContent='Definitieve speeldatum: '+niceDate(s.confirmed_date)+(s.start_time?' om '+s.start_time.slice(0,5)+' uur':'')+'. '+(reasons[s.reason]||'');$('reschedule-panel').hidden=!s.can_reschedule;if(s.can_reschedule){$('reschedule-date').min=s.today;$('reschedule-date').value=s.confirmed_date;}return;}
 if(s.late){$('date-status').textContent='De voorsteldatum is verstreken zonder datumvaststelling. Neem contact op met de organisatie.';return;}
 if(!s.mine&&s.qualified!==(s.target??targetSlots())){$('date-status').textContent='Iedere speler kan direct na zijn eigen kwalificatie beschikbaarheid doorgeven.';return;}
 if(!s.can_submit){$('date-status').textContent=s.mine?'De reactietermijn is verstreken. De datum wordt automatisch vastgesteld.':'De geplaatste spelers bepalen de speeldatum.';return;}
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
 if(error)throw error;if(request!==dateRequest||id!==activeEditionId)return;dateState=data;render();
 if(data.confirmed_date)$('event-date').textContent=niceDate(data.confirmed_date)+(data.start_time?' · '+data.start_time.slice(0,5)+' uur':'');
 }catch(error){if(request===dateRequest&&id===activeEditionId)$('date-status').textContent='Datumkeuze laden mislukt: '+(error.message||error);}
}
let extraData=null;
function extraRow(value=''){
 const row=document.createElement('div');row.className='extra-result-row';
 const select=document.createElement('select');select.required=true;select.setAttribute('aria-label','Speler');
 select.innerHTML='<option value="">Selecteer speler</option>'+extraData.players.map(p=>'<option value="'+escapeHTML(p.id)+'">'+escapeHTML(p.name)+'</option>').join('');
 select.value=value;
 const remove=document.createElement('button');remove.type='button';remove.textContent='Verwijder';remove.addEventListener('click',()=>{row.remove();renumberExtra();});
 const pos=document.createElement('span');pos.className='extra-position';row.append(pos,select,remove);$('extra-rows').append(row);renumberExtra();
}
function renumberExtra(){[...$('extra-rows').children].forEach((row,i)=>{row.querySelector('.extra-position').textContent=(i+1)+'.';row.querySelector('select').setAttribute('aria-label','Speler op plaats '+(i+1));});}
function renderExtra(){
 $('extra-rows').replaceChildren();if(!extraData)return;
 const key=$('extra-competition').value;
 const list=extraData.results.filter(x=>x.competition_key===key).sort((a,b)=>a.position-b.position);
 if(list.length)list.forEach(x=>extraRow(x.player_id));else extraRow();
}
async function loadExtraResults(){
 extraData=null;
 if($('extra-panel').hidden)return;
 const id=activeEditionId;
 $('extra-form').hidden=true;$('extra-status').textContent='Einduitslagen laden…';
 try{
  const {data,error}=await withTimeout(sb.rpc('optsch_supercup_extra_results',{p_edition_id:id}),'Einduitslagen laden duurt te lang.');
  if(error)throw error;if(id!==activeEditionId)return;
  extraData=data;
  $('extra-competition').innerHTML=sources().filter(x=>x.key.startsWith('extra_')).map(x=>'<option value="'+escapeHTML(x.key)+'">'+escapeHTML(x.label)+'</option>').join('');
  $('extra-status').textContent='Vul de einduitslag op volgorde in, vanaf de winnaar. Neem ook de volgende plaatsen mee voor eventuele doorschuiving.';
  renderExtra();$('extra-form').hidden=false;
 }catch(error){if(id===activeEditionId)$('extra-status').textContent='Laden mislukt: '+(error.message||error);}
}
$('extra-competition').addEventListener('change',renderExtra);
$('extra-add').addEventListener('click',()=>{if(extraData)extraRow();});
$('extra-form').addEventListener('submit',async e=>{
 e.preventDefault();if(!isAdmin||!extraData)return;
 const players=[...$('extra-rows').querySelectorAll('select')].map(x=>x.value);
 if(!players.length||players.some(x=>!x)||new Set(players).size!==players.length){alert('Selecteer iedere speler maximaal één keer en vul de uitslag volledig in.',true);return;}
 const key=$('extra-competition').value,id=activeEditionId,button=$('extra-save');
 if(!window.confirm('Einduitslag van '+competitionName(key)+' opslaan? De kwalificaties worden opnieuw berekend.'))return;
 button.disabled=true;
 try{const {guardedRpc}=await import(/* @vite-ignore */ new URL('../email-action.js',location.href).href);const {error}=await guardedRpc(sb,'optsch_supercup_save_extra_results',{p_edition_id:id,p_key:key,p_players:players});if(error)throw error;if(id!==activeEditionId)return;await loadCompetitions();alert('Einduitslag opgeslagen en kwalificaties bijgewerkt.');}
 catch(error){alert('Opslaan mislukt: '+(error.message||error),true);}finally{button.disabled=false;}
});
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
  if(!await globalThis.OPTSCHTerms.require(sb))return;
  approved=Boolean(profile&&['admin','player'].includes(profile.role));
  if(!approved){$('need-approval').hidden=false;$('loading').hidden=true;return;}
  if(location.hostname==='optsch.eu'||location.hostname==='www.optsch.eu'){const {data:privacy,error:privacyError}=await sb.rpc('optsch_my_name_privacy');if(privacyError)throw privacyError;if(privacy?.needs_choice){location.replace('../privacy/?next='+encodeURIComponent(location.pathname+location.search));return;}}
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
 renderCupLogo(selected);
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
  dateState=data;render();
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
 button.disabled=true;try{const {guardedRpc}=await import(/* @vite-ignore */ new URL('../email-action.js',location.href).href);const {error}=await guardedRpc(sb,'optsch_supercup_reschedule',{p_edition_id:activeEditionId,p_date:date,p_reason:reason});if(error)throw error;$('reschedule-reason').value='';await loadCompetitions();alert('De Supercupdatum is verplaatst.');}catch(error){alert('Verplaatsen mislukt: '+(error.message||error),true);}finally{button.disabled=false;}
});
$('refresh-dates').addEventListener('click',()=>{void loadCompetitions().catch(error=>alert(error.message,true));});
$('result-form').addEventListener('submit',async e=>{
 e.preventDefault();
 if(!isAdmin||!approved)return;
 const selects=[...$('admin-results').querySelectorAll('select[data-qualifier]')];
 const total=uses2027()&&qualificationFinalized()?sortedEntries().length:targetSlots();
 if(!qualificationFinalized()||!total||selects.length!==total){alert('Nog niet alle deelnemers zijn bekend.',true);return;}
 const values=selects.map(s=>({id:s.dataset.qualifier,position:Number(s.value)}));
 if(new Set(values.map(v=>v.position)).size!==total||values.some(v=>!Number.isInteger(v.position)||v.position<1||v.position>total)){
   alert('Geef iedere deelnemer een unieke eindpositie.',true);return;
 }
 const button=$('save-results');button.disabled=true;
 try{
  const {guardedRpc}=await import(/* @vite-ignore */ new URL('../email-action.js',location.href).href);
  const {error}=await guardedRpc(sb,'supercup_save_results',{
    p_edition_id:activeEditionId,p_results:values
  });
  if(error)throw error;
  await loadCompetitions();
  alert('De Supercup-einduitslag is opgeslagen.');
 }catch(error){alert('Opslaan mislukt: '+(error.message||error),true);}
 finally{button.disabled=false;}
});
$('competitors').addEventListener('click',async e=>{
 const button=e.target.closest('[data-withdraw]');if(!button||!isAdmin||!uses2027())return;
 if(!window.confirm('Afmelding definitief verwerken? Deze plaats vervalt zonder vervanger.'))return;
 button.disabled=true;try{const {error}=await withTimeout(sb.rpc('optsch_supercup_withdraw_2027',{p_edition_id:activeEditionId,p_player_id:button.dataset.withdraw}),'Afmelding duurt te lang.');if(error)throw error;await loadCompetitions();alert('Afmelding verwerkt. De plaats is vervallen.');}catch(error){alert('Afmelding mislukt: '+(error.message||error),true);}finally{button.disabled=false;}
});
$('retry-load').addEventListener('click',()=>window.location.reload());
void init();
function syncSectionNav(){
 const nav=$('cup-section-nav');if(!nav)return;
 nav.hidden=$('competition').hidden;
 for(const link of nav.querySelectorAll('a')){const target=$(link.getAttribute('href').slice(1));link.hidden=!target||target.hidden;}
}
const cupNavigationObserver=new MutationObserver(syncSectionNav);
for(const id of ['competition','date-panel','qualification-rules','reschedule-panel','extra-panel','admin-panel']){const el=$(id);if(el)cupNavigationObserver.observe(el,{attributes:true,attributeFilter:['hidden']});}
syncSectionNav();
