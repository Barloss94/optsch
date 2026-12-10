'use strict';
import {createClient} from '@supabase/supabase-js';
import {defaultSettings,generateSchedule,validateSchedule,eventLabel,diffDays} from './calendar.mjs';

const sb=createClient('https://lnlaqrljtwrxtfsyotnn.supabase.co','sb_publishable_wXilWOoEC4fEBswRNtnWAw_MRQ0AooI');
const $=id=>document.getElementById(id);
const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;','\'':'&#39;'}[c]));
const timeout=(promise)=>{
 let timer;
 return Promise.race([Promise.resolve(promise),new Promise((_,reject)=>{timer=setTimeout(()=>reject(new Error('De server reageert niet. Probeer opnieuw.')),16000);})])
   .finally(()=>clearTimeout(timer));
};
let plans=[];
let current=null;
let editing=false;
let filter='all';
let busy=false;
let lastGeneratedIssues=[];

function tell(message,error=false){
 const el=$('feedback');el.hidden=!message;el.textContent=message||'';
 el.classList.toggle('error',error);
 if(message)el.scrollIntoView({block:'nearest',behavior:'smooth'});
}
function newPlan(year){
 const settings=defaultSettings(year);
 const generated=generateSchedule(year,settings);
 lastGeneratedIssues=generated.issues;
 return {year,status:'nieuw',settings,calendar:generated.events};
}
function loadValues(){
 const cfg=current.settings;
 $('year').value=current.year;
 $('display-year').textContent=current.year;
 $('ranking-buy-in').value=cfg.ranking.buy_in;
 $('best-results').value=cfg.ranking.best_results_count;
 $('copy-players').checked=cfg.ranking.copy_players!==false;
 $('qualifiers').value=String(cfg.osc.qualifiers);
 $('osc-buy-in').value=cfg.osc.buy_in;
 $('osc-max').value=cfg.osc.max_players;
 $('cup-date').value=cfg.supercup.event_date||'';
 $('cycle-start').value=cfg.calendar.cycle_start;
 $('summer-start').value=cfg.calendar.summer_start;
 $('summer-end').value=cfg.calendar.summer_end;
}
function readValues(){
 return {
   ranking:{
     buy_in:Number($('ranking-buy-in').value),
     best_results_count:Number($('best-results').value),
     copy_players:$('copy-players').checked
   },
   osc:{
     qualifiers:Number($('qualifiers').value),
     buy_in:Number($('osc-buy-in').value),
     max_players:Number($('osc-max').value)
   },
   supercup:{event_date:$('cup-date').value},
   calendar:{
     cycle_start:$('cycle-start').value,
     summer_start:$('summer-start').value,
     summer_end:$('summer-end').value
   }
 };
}
function isRanking(event){return event.type==='ranking'||event.type==='team_event';}
function count(type){return current.calendar.filter(e=>e.type===type).length;}
function renumber(){
 current.calendar.sort((a,b)=>a.date.localeCompare(b.date)||a.type.localeCompare(b.type));
 let number=0;
 for(const e of current.calendar)if(isRanking(e))e.round=++number;
 // De puntenfactor van andere rondes blijft bij handmatig bewerken behouden.
}
function eventFilter(event){
 if(filter==='ranking')return isRanking(event);
 if(filter==='osc')return event.type.startsWith('osc_');
 if(filter==='finals')return ['ranking_final','osc_final'].includes(event.type);
 return true;
}
function validation(){
 const result=validateSchedule(current.year,current.settings,current.calendar);
 const extra=[];
 if(current.settings.ranking.best_results_count<1||current.settings.ranking.best_results_count>34)
   extra.push('Aantal meetellende Rankingresultaten moet tussen 1 en 34 liggen.');
 if(!Number.isFinite(current.settings.ranking.buy_in)||current.settings.ranking.buy_in<=0)
   extra.push('Ranking buy-in moet groter dan nul zijn.');
 if(!Number.isFinite(current.settings.osc.buy_in)||current.settings.osc.buy_in<=0)
   extra.push('OSC buy-in moet groter dan nul zijn.');
 if(current.settings.osc.max_players<9||current.settings.osc.max_players>100)
   extra.push('Het OSC-deelnemersmaximum moet tussen 9 en 100 liggen.');
 if(current.settings.supercup.event_date){
   const f=current.calendar.find(e=>e.type==='ranking_final')?.date;
   if(f&&current.settings.supercup.event_date<=f)
     extra.push('Supercup-speeldatum moet na de Rankingfinale liggen.');
 }
 return {errors:[...result.errors,...extra],notes:result.notes};
}
function renderStats(){
 const data=[
  [`${count('ranking')+count('team_event')}/34`,'Rankingrondes'],
  [String(count('team_event')),'Team Event'],
  [String(count('osc_qual')),'OSC-kwalificaties'],
  [String(count('osc_quarter')),'Kwartfinales'],
  [String(count('osc_semi')),'Halve finales']
 ];
 $('counts').innerHTML=data.map(([value,label])=>
   '<div class="stat"><strong>'+esc(value)+'</strong>'+esc(label)+'</div>').join('');
 const v=validation();
 $('validation').innerHTML=
  (v.errors.length?v.errors.map(x=>'<p class="bad">✕ '+esc(x)+'</p>').join(''):
    '<p class="ok">✓ De aantallen, fasevolgorde en datumbeperkingen zijn in de conceptplanning geldig.</p>')+
  v.notes.map(x=>'<p class="warning">ⓘ '+esc(x)+'</p>').join('')+
  lastGeneratedIssues.map(x=>'<p class="warning">ⓘ '+esc(x)+'</p>').join('');
 $('activate').disabled=v.errors.length>0||busy;
}
function renderCalendar(){
 $('calendar-rows').innerHTML=current.calendar.map((event,index)=>({event,index}))
  .filter(x=>eventFilter(x.event))
  .map(({event,index})=>{
   const round=isRanking(event)?'Ronde '+event.round:'—';
   const editable=isRanking(event);
   const disabled=current.status==='active'?' disabled':'';
   const double=editable?'<input type="checkbox" data-double="'+index+'"'+
      (event.double_points?' checked':'')+disabled+' aria-label="Dubbele punten ronde '+event.round+'">':'—';
   const label=event.type==='team_event'?eventLabel(event)+' · dubbel':eventLabel(event);
   return '<tr><td><input data-date="'+index+'" type="date" value="'+esc(event.date)+'"'+disabled+' aria-label="Datum '+esc(label)+'"></td>'+
     '<td>'+esc(label)+'</td><td>'+esc(round)+'</td><td>'+double+'</td>'+
     '<td class="source-'+(event.source==='extra'?'extra':'cycle')+'">'+
       esc(event.source==='extra'?'Extra speeldag':event.source==='cycle-shift'?'Feestdagcorrectie':
         event.source==='manual'?'Handmatig':event.source==='final'?'Vaste finale':'6-daagse cyclus')+'</td></tr>';
  }).join('');
}
function renderHistory(){
 $('previous-plans').innerHTML=plans.length?
   '<p class="muted tiny">Bestaande voorbereidingen:</p>'+
   plans.map(plan=>'<button type="button" data-plan-year="'+plan.year+'">'+plan.year+' · '+
     (plan.status==='active'?'Officieel':'Concept')+'</button>').join(''):'';
}
function render(){
 if(!current)return;
 loadValues();
 const official=current.status==='active';
 const archived=current.status==='archived';
 const finalized=official||archived;
 $('plan-state').textContent=archived?'Gearchiveerd':official?'Officieel gestart':current.status==='concept'?'Concept opgeslagen':'Concept nog niet opgeslagen';
 $('editing').hidden=finalized;
 $('activated').hidden=!finalized;
 $('year').disabled=finalized;
 $('lifecycle-title').textContent=archived?'Seizoen afgesloten en gearchiveerd':'Seizoen officieel gestart';
 $('lifecycle-description').textContent=archived
   ? 'Ranking, OSC en Supercup zijn veilig gearchiveerd. Je kunt nu een volgende jaargang voorbereiden.'
   : 'De drie competitieonderdelen zijn aangemaakt. Beheer verdere details in de afzonderlijke onderdelen.';
 $('archive-joint').hidden=!official;
 $('archive-warning').hidden=!official;
 renderHistory();
 if(!official){
   renderStats();
   renderCalendar();
 }
}
function selectYear(year){
 const existing=plans.find(p=>p.year===year);
 current=existing?
   {year,status:existing.status,settings:structuredClone(existing.settings),calendar:structuredClone(existing.calendar)}:
   newPlan(year);
 lastGeneratedIssues=[];
 filter='all';
 document.querySelectorAll('[data-filter]').forEach(button=>button.classList.toggle('chosen',button.dataset.filter==='all'));
 render();
 tell('');
}
async function loadPlans(preferredYear){
 const {data,error}=await timeout(sb.from('optsch_joint_season_plans')
   .select('id,year,status,settings,calendar,activated_at').order('year',{ascending:false}));
 if(error)throw error;
 plans=data||[];
 const open=plans.find(p=>p.status==='concept');
 const defaultYear=plans.length?Math.max(2027,plans[0].year+1):2027;
 selectYear(preferredYear||open?.year||defaultYear);
}
async function save(){
 if(busy)return false;
 busy=true;
 $('save-plan').disabled=true;$('activate').disabled=true;
 try{
   const {data,error}=await timeout(sb.rpc('optsch_save_joint_plan',{
     p_year:current.year,p_settings:current.settings,p_calendar:current.calendar
   }));
   if(error)throw error;
   current.status='concept';
   const found=plans.find(p=>p.year===current.year);
   const updated={id:data.id,year:current.year,status:'concept',
     settings:structuredClone(current.settings),calendar:structuredClone(current.calendar)};
   if(found)Object.assign(found,updated);else plans.unshift(updated);
   render();
   tell('Het gezamenlijke conceptseizoen '+current.year+' is opgeslagen. Ranking, OSC en Supercup zijn nog niet actief.');
   return true;
 }catch(error){tell('Concept opslaan mislukt: '+(error.message||error),true);return false;}
 finally{busy=false;$('save-plan').disabled=false;renderStats();}
}
async function activate(){
 if(busy||current.status==='active')return;
 current.settings=readValues();
 const v=validation();
 if(v.errors.length){tell('Corrigeer eerst de fouten in de kalender en instellingen.',true);return;}
 const year=current.year;
 const confirmed=window.confirm(
   'OPTSCH '+year+' OFFICIEEL STARTEN?\n\n'+
   'Dit maakt in één database-transactie een actief Rankingseizoen met 34 rondes, '+
   'een OSC-seizoen met vier fasen en een nieuwe Supercupeditie aan.\n\n'+
   'Daarna is dit geen concept meer. Het archief van voorgaande jaren blijft behouden.'
 );
 if(!confirmed)return;
 if(!(await save()))return;
 busy=true;
 try{
   $('activate').disabled=true;
   const {data,error}=await timeout(sb.rpc('optsch_activate_joint_plan',{p_year:year}));
   if(error)throw error;
   await loadPlans(year);
   tell('Seizoen '+year+' is officieel gestart! '+data.ranking_rounds+
     ' Rankingrondes en '+data.osc_qualifiers+' OSC-kwalificatieplaatsen zijn aangemaakt.');
 }catch(error){tell('Activeren is niet gelukt: '+(error.message||error)+
   ' Er is geen gedeeltelijke seizoensstart uitgevoerd.',true);}
 finally{busy=false;}
}

async function archive(){
 if(busy||current.status!=='active')return;
 const year=current.year;
 if(!window.confirm('Gezamenlijk seizoen '+year+' afsluiten en archiveren?\n\n'+
   'Alle drie de competities worden tegelijk afgesloten. '+
   'Niet-afgeronde OSC-SNG’s blokkeren de afsluiting. Controleer eerst alle uitslagen en finales.'))return;
 busy=true;
 $('archive-joint').disabled=true;
 try{
   const {error}=await timeout(sb.rpc('optsch_archive_joint_plan',{p_year:year}));
   if(error)throw error;
   await loadPlans(year);
   tell('Seizoen '+year+' is in één transactie gearchiveerd. Je kunt nu een nieuwe jaargang voorbereiden.');
 }catch(error){tell('Gezamenlijk archiveren mislukt: '+(error.message||error),true);}
 finally{busy=false;$('archive-joint').disabled=false;}
}

document.addEventListener('DOMContentLoaded',async()=>{
 $('deny').hidden=true;
 $('workspace').hidden=true;
 try{
   const {data:{session},error:sessionError}=await timeout(sb.auth.getSession());
   if(sessionError)throw sessionError;
   if(!session?.user){$('deny').hidden=false;$('status').textContent='Log eerst in via OPTSCH.';return;}
   const {data:profile,error}=await timeout(sb.from('profiles').select('role').eq('id',session.user.id).maybeSingle());
   if(error)throw error;
   if(profile?.role!=='admin'){$('deny').hidden=false;$('status').textContent='Geen rechten voor centraal seizoensbeheer.';return;}
   $('workspace').hidden=false;
   await loadPlans();
   $('status').textContent='';
 }catch(error){$('status').textContent='Fout tijdens laden: '+(error.message||error);return;}

 const settingsFields=['ranking-buy-in','best-results','copy-players','qualifiers','osc-buy-in','osc-max',
   'cup-date','cycle-start','summer-start','summer-end'];
 for(const field of settingsFields){
   $(field).addEventListener('change',()=>{
     if(current.status==='active')return;
     current.settings=readValues();
     renderStats();
   });
 }
 $('year').addEventListener('change',event=>{
   const year=Number(event.target.value);
   if(!Number.isInteger(year)||year<2027||year>2100){
     tell('Vul een jaartal tussen 2027 en 2100 in.',true);return;
   }
   selectYear(year);
 });
 $('new-year').addEventListener('click',()=>{
   const nextYear=Math.max(2027,...plans.map(p=>p.year+1));
   selectYear(nextYear);
 });
 $('previous-plans').addEventListener('click',event=>{
   const button=event.target.closest('button[data-plan-year]');
   if(button)selectYear(Number(button.dataset.planYear));
 });
 $('regenerate').addEventListener('click',()=>{
   if(current.status==='active')return;
   if(current.status==='concept'&&!window.confirm('De bestaande handmatig aangepaste speeldata vervangen door een nieuw voorstel?'))return;
   current.settings=readValues();
   const generated=generateSchedule(current.year,current.settings);
   current.calendar=generated.events;
   lastGeneratedIssues=generated.issues;
   renderStats();renderCalendar();
   tell('Nieuw kalenderconcept berekend. Controleer alle voorgestelde datums en sla het concept op.');
 });
 $('calendar-rows').addEventListener('change',event=>{
   if(current.status==='active')return;
   const dateInput=event.target.closest('input[data-date]');
   const doubleInput=event.target.closest('input[data-double]');
   if(dateInput){
     const idx=Number(dateInput.dataset.date);
     if(!dateInput.value)return;
     current.calendar[idx].date=dateInput.value;
     current.calendar[idx].source='manual';
     renumber();
     renderStats();renderCalendar();
   }else if(doubleInput){
     current.calendar[Number(doubleInput.dataset.double)].double_points=doubleInput.checked;
     renderStats();
   }
 });
 document.querySelectorAll('button[data-filter]').forEach(button=>button.addEventListener('click',()=>{
   filter=button.dataset.filter;
   document.querySelectorAll('button[data-filter]').forEach(b=>b.classList.toggle('chosen',b===button));
   renderCalendar();
 }));
 $('save-plan').addEventListener('click',()=>{current.settings=readValues();void save();});
 $('activate').addEventListener('click',()=>{void activate();});
 $('archive-joint').addEventListener('click',()=>{void archive();});
});
