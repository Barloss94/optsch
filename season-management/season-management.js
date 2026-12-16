'use strict';
import {createClient} from '@supabase/supabase-js';
import {draftSettings,generateSchedule,validateSchedule,eventLabel,diffDays,applyRankingRoundRules,maximumOscQualificationDays,planningWindow} from './calendar.mjs';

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
let isHeadAdmin=false;
let allowedManager=false;
let approvalStatus=null;
let settingsStatus=null;
let approvalRequest=0;
let dirty=false;
let filter='all';
let busy=false;
let lastGeneratedIssues=[];

function tell(message,error=false){
 const el=$('feedback');el.hidden=!message;el.textContent=message||'';
 el.classList.toggle('error',error);
 if(message)el.scrollIntoView({block:'nearest',behavior:'smooth'});
}
function newPlan(year){
 const settings=draftSettings(year);
 return {year,status:'nieuw',settings,calendar:[]};
}
function loadValues(){
 const cfg=current.settings;
 $('year').value=current.year;
 $('display-year').textContent=current.year;
 $('ranking-summary').textContent=(cfg.ranking.round_count??34)+' voorrondes · beste '+cfg.ranking.best_results_count+' resultaten · '+(cfg.ranking.periods?.length??0)+' periodes';
 $('osc-summary').textContent=maximumOscQualificationDays(cfg.osc.max_players??63)+' gereserveerde kwalificatiedagen · maximaal '+cfg.osc.max_players+' deelnemers';
 $('cup-summary').textContent='Voorsteldatum: 7 dagen na de Rankingfinale. De gekwalificeerde spelers bepalen de speeldag via de Supercup-app.';
 if(globalThis.OPTSCHMockClient){for(const [m,id] of [['ranking','ranking-summary'],['osc','osc-summary'],['supercup','cup-summary']]){const w=planningWindow(current.year,cfg,m);$(id).textContent+=' · Speelperiode: '+w.start+' t/m '+w.end;}}
 $('cycle-start').value=cfg.calendar.cycle_start;
 $('summer-start').value=cfg.calendar.summer_start;
 $('summer-end').value=cfg.calendar.summer_end;
}
function readValues(){
 return {
   ...current.settings,
   calendar:{
     ...current.settings.calendar,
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
 applyRankingRoundRules(current.calendar,current.settings);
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
 if(current.settings.ranking.best_results_count<1||current.settings.ranking.best_results_count>Number(current.settings.ranking.round_count??34))
   extra.push('Aantal meetellende Rankingresultaten moet tussen 1 en het aantal voorrondes liggen.');
 if(!Number.isFinite(current.settings.ranking.buy_in)||current.settings.ranking.buy_in<=0)
   extra.push('Ranking buy-in moet groter dan nul zijn.');
 if(!Number.isFinite(current.settings.ranking.final_pot_contribution)||current.settings.ranking.final_pot_contribution<0||current.settings.ranking.final_pot_contribution>=current.settings.ranking.buy_in||!Number.isInteger(current.settings.ranking.final_pot_contribution*4)||!Number.isInteger(current.settings.ranking.buy_in*4))extra.push('De Ranking-finalepotbijdrage moet lager zijn dan de buy-in; gebruik stappen van ♤0,25.');
 if(!Number.isFinite(current.settings.osc.buy_in)||current.settings.osc.buy_in<=0)
   extra.push('OSC buy-in moet groter dan nul zijn.');
 if(!Number.isFinite(current.settings.osc.costs)||current.settings.osc.costs<0||current.settings.osc.costs>10000)extra.push('OSC-organisatiekosten moeten tussen 0 en 10.000 euro liggen.');
 if(current.settings.osc.max_players<9||current.settings.osc.max_players>100)
   extra.push('Het OSC-deelnemersmaximum moet tussen 9 en 100 liggen.');
 return {errors:[...result.errors,...extra],notes:result.notes};
}
function approvalOperation(){return current?.status==='active'?'archive':settingsStatus?.all_approved&&current.calendar.length?'start':'settings';}
function hasPlan(){return current?.status==='concept'||current?.status==='active';}
function renderApprovals(){
 const ready=current?.status==='concept'&&settingsStatus?.all_approved===true;
 $('calendar-panel').hidden=!ready;
 $('calendar-locked').hidden=ready;
 $('calendar-lock-text').textContent=current?.status==='nieuw'?'Sla eerst het concept op. Daarna kunnen de beheerders hun eigen competitie-instellingen goedkeuren.':'De gezamenlijke kalender is geblokkeerd totdat alle competitie-instellingen zijn goedgekeurd.';
 $('regenerate').disabled=!ready||busy;
 $('save-plan').textContent=current?.status==='nieuw'?'Conceptseizoen aanmaken':ready?'Conceptkalender opslaan':'Concept opslaan';
 if(ready&&!current.calendar.length)$('validation').innerHTML='<p class="warning">Alle instellingen zijn goedgekeurd. Genereer nu de gezamenlijke conceptkalender.</p>';
 const container=$('approval-panel');
 if(!current||!hasPlan()){
   container.hidden=true;
   return;
 }
 container.hidden=false;
 const operation=approvalOperation();
 $('approval-heading').textContent=operation==='archive'
   ? 'Akkoord voor gezamenlijke archivering'
   : operation==='settings'?'Stap 1 · Akkoord competitie-instellingen':'Stap 2 · Akkoord gezamenlijke kalender';
 if(operation==='start'&&dirty){$('approval-rows').innerHTML='';$('approval-summary').textContent='Sla eerst de conceptkalender op. Daarna kunnen alle beheerders de nieuwe kalender bevestigen.';$('activate').disabled=true;return;}
 const required=approvalStatus?.operation===operation
   && approvalStatus?.year===current.year
   ? approvalStatus.required||[]:[];
 const labels={ranking:'Ranking',osc:'OSC',supercup:'Supercup'};
 const groups=['ranking','osc','supercup'].map(competition=>{
   const approvers=required.filter(item=>item.competition===competition);
   return '<div class="approval-group"><h3>'+labels[competition]+'</h3>'+
     (approvers.length?approvers.map(person=>{
       const status=person.approved?'Akkoord':'Nog geen akkoord';
       const button=person.my_approval&&operation!=='settings'?
         '<button data-competition="'+competition+'" data-approve="'+(!person.approved)+'"'+
         (busy||dirty||(!person.approved&&operation==='start'&&validation().errors.length)?' disabled':'')+' type="button" class="secondary">'+
           (person.approved?'Akkoord intrekken':operation==='start'?'Kalender bevestigen':'Akkoord geven')+'</button>':'';
       return '<div class="approval-person"><div class="identity"><strong>'+
         esc(person.name)+'</strong><span class="'+(person.approved?'approved':'pending')+'">'+
         status+'</span></div>'+button+'</div>';
     }).join(''):'<p class="bad">Geen aangewezen beheerder. Actie is geblokkeerd.</p>')+
   '</div>';
 }).join('');
 $('approval-rows').innerHTML=groups;
 const complete=approvalStatus?.all_approved===true&&required.length>=3&&!dirty;
 const approved=required.filter(x=>x.approved).length;
 $('approval-summary').textContent=dirty
   ? 'Voorstel gewijzigd: sla het concept opnieuw op. Alle beheerders moeten de nieuwe versie opnieuw goedkeuren.'
   : required.length===0?'Goedkeuringsstatus ophalen…':
     complete?(operation==='settings'?'Alle competitie-instellingen zijn goedgekeurd. Genereer de kalender.':'Alle '+approved+' vereiste goedkeuringen zijn aanwezig.'):
       approved+' van '+required.length+' vereiste goedkeuringen ontvangen. De actie blijft geblokkeerd.';
 if(current.status==='concept'){
   $('activate').disabled=!isHeadAdmin||operation!=='start'||!ready||!complete||busy||validation().errors.length>0;
 }else if(current.status==='active'){
   $('archive-joint').disabled=!isHeadAdmin||!complete||busy;
 }
}
async function refreshApprovals(){
 const token=++approvalRequest;
 if(!hasPlan()){approvalStatus=null;settingsStatus=null;renderApprovals();return;}
 try{
   const year=current.year;
   if(current.status==='concept'){
     const first=await timeout(sb.rpc('optsch_joint_approval_status',{p_year:year,p_operation:'settings'}));
     if(first.error)throw first.error;
     if(token!==approvalRequest)return;
     settingsStatus=first.data;
     // A change elsewhere must not permit approval of a stale local calendar.
     if(settingsStatus.revision!==current.revision&&!dirty){await loadPlans(year);return;}
   }else settingsStatus=null;
   const operation=approvalOperation();
   const {data,error}=await timeout(sb.rpc('optsch_joint_approval_status',{p_year:year,p_operation:operation}));
   if(error)throw error;
   if(token!==approvalRequest)return;
   approvalStatus=data;
   renderApprovals();
 }catch(error){
   if(token!==approvalRequest)return;
   approvalStatus=null;settingsStatus=null;
   renderApprovals();
   tell('Goedkeuringen ophalen mislukt: '+(error.message||error),true);
 }
}
async function decideApproval(competition,approve){
 if(busy||dirty||!hasPlan())return;
 if(approve&&approvalOperation()==='start'&&validation().errors.length){tell('Corrigeer eerst de fouten in de gezamenlijke kalender.',true);return;}
 busy=true;
 try{
   const {error}=await timeout(sb.rpc('optsch_decide_joint_season_checked',{
     p_year:current.year,p_operation:approvalOperation(),
     p_competition:competition,p_approve:approve,p_revision:current.revision
   }));
   if(error)throw error;
   await refreshApprovals();
   tell(approve?'Je akkoord is vastgelegd.':'Je akkoord is ingetrokken.');
 }catch(error){tell('Akkoord verwerken mislukt: '+(error.message||error),true);}
 finally{busy=false;renderApprovals();}
}
function markDirty(){
 if(!isHeadAdmin||!current||current.status==='active'||current.status==='archived')return;
 dirty=true;
 renderApprovals();
}
function renderStats(){
 const data=[
  [`${count('ranking')+count('team_event')}/${current.settings.ranking.round_count??34}`,'Rankingrondes'],
  [String(current.calendar.filter(e=>e.special_slot).length),'Speciale zomerrondes'],
  [String(count('osc_qual')),'OSC-kwalificatiereserveringen'],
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
 $('activate').disabled=v.errors.length>0||busy||dirty||!isHeadAdmin||approvalOperation()!=='start'||settingsStatus?.all_approved!==true||approvalStatus?.all_approved!==true;
}
function renderCalendar(){
 $('calendar-rows').innerHTML=current.calendar.map((event,index)=>({event,index}))
  .filter(x=>eventFilter(x.event))
  .map(({event,index})=>{
   const round=isRanking(event)?'Ronde '+event.round:'—';
   const editable=isRanking(event);
   const disabled=(!isHeadAdmin||current.status==='active'||current.status==='archived')?' disabled':'';
   const double=editable?(event.double_points?'×2':'—'):'—';
   const label=eventLabel(event)+(event.type==='osc_qual'?' (gereserveerd)':'');
   return '<tr><td><input data-date="'+index+'" type="date" value="'+esc(event.date)+'"'+disabled+' aria-label="Datum '+esc(label)+'"></td>'+
     '<td>'+esc(label)+'</td><td>'+esc(round)+'</td><td>'+double+'</td>'+
     '<td class="source-'+(event.source==='extra'?'extra':'cycle')+'">'+
       esc(event.source==='extra'?'Extra speeldag':event.source==='cycle-shift'?'Feestdagcorrectie':
         event.source==='manual'?'Handmatig':event.source==='final'?'Vaste finale':'Speelcyclus')+'</td></tr>';
  }).join('');
}
function renderHistory(){
 $('previous-plans').innerHTML=plans.length?
   '<p class="muted tiny">Bestaande voorbereidingen:</p>'+
   plans.map(plan=>'<button type="button" data-plan-year="'+plan.year+'">'+plan.year+' · '+
     (plan.status==='active'?'Officieel':plan.status==='archived'?'Archief':'Concept')+'</button>').join(''):'';
}
async function renderOfficialOscDates(year){
 const el=$('official-osc-dates');if(!el)return;
 el.hidden=true;el.textContent='';
 try{
  const {data,error}=await timeout(sb.rpc('optsch_osc_qualification_calendar',{p_year:year}));
  if(error)throw error;
  if(current?.year!==year||!data?.dates?.length)return;
  const labels={gereserveerd:'Gereserveerd',voorlopig_ingedeeld:'Voorlopig ingedeeld',definitief:'Definitief',vrijgevallen:'Vervallen door indeling'};
  el.innerHTML='<h3>OSC-kwalificatiedagen</h3><p class="muted">'+(data.definitive?'Definitieve loting vastgelegd. Vervallen speeldagen blijven op de oorspronkelijke datum staan.':'De loting bepaalt welke dagen nodig zijn; extra dagen vervallen bij voorkeur.')+'</p><div class="table-wrap"><table class="calendar-table"><thead><tr><th>Datum</th><th>Herkomst</th><th>Status</th></tr></thead><tbody>'+data.dates.map(d=>'<tr><td>'+esc(d.date)+'</td><td>'+esc(d.source==='extra'?'Extra speeldag':d.source==='cycle-shift'?'Feestdagcorrectie':'Speelcyclus')+'</td><td>'+esc(labels[d.status]||d.status)+'</td></tr>').join('')+'</tbody></table></div>';el.hidden=false;
 }catch(error){if(current?.year===year){el.textContent='OSC-kwalificatiedagen konden niet worden geladen: '+(error.message||error);el.hidden=false;}}
}
function render(){
 if(!current)return;
 loadValues();
 const official=current.status==='active';
 const archived=current.status==='archived';
 const finalized=official||archived;
 $('manager-mode').hidden=isHeadAdmin;
 $('new-year').hidden=!isHeadAdmin;
 $('regenerate').hidden=!isHeadAdmin;
 $('save-plan').hidden=!isHeadAdmin;
 $('activate').hidden=!isHeadAdmin;
 $('archive-joint').hidden=!official||!isHeadAdmin;
 for(const el of document.querySelectorAll('#editing input,#editing select')){
   if(!el.closest('#calendar-rows'))el.disabled=!isHeadAdmin;
 }
 $('plan-state').textContent=archived?'Gearchiveerd':official?'Officieel gestart':current.status==='concept'?'Concept opgeslagen':'Concept nog niet opgeslagen';
 $('editing').hidden=finalized;
 $('activated').hidden=!finalized;
 if(finalized)void renderOfficialOscDates(current.year);
 $('year').disabled=finalized;
 $('lifecycle-title').textContent=archived?'Seizoen afgesloten en gearchiveerd':'Seizoen officieel gestart';
 $('lifecycle-description').textContent=archived
   ? 'Ranking, OSC en Supercup zijn veilig gearchiveerd. Je kunt nu een volgende jaargang voorbereiden.'
   : 'De drie competitieonderdelen zijn aangemaakt. Beheer verdere details in de afzonderlijke onderdelen.';
 $('archive-warning').hidden=!official||!isHeadAdmin;
 renderHistory();
 if(!official){
   renderStats();
   renderCalendar();
 }
 renderApprovals();
}
function selectYear(year){
 const existing=plans.find(p=>p.year===year);
 current=existing?
   {year,status:existing.status,revision:existing.revision,settings:structuredClone(existing.settings),calendar:structuredClone(existing.calendar)}:
   newPlan(year);
 lastGeneratedIssues=[];
 dirty=false;
 approvalStatus=null;settingsStatus=null;
 approvalRequest++;
 filter='all';
 document.querySelectorAll('[data-filter]').forEach(button=>button.classList.toggle('chosen',button.dataset.filter==='all'));
 render();
 tell('');
 void refreshApprovals();
}
async function loadPlans(preferredYear){
 const {data,error}=await timeout(sb.from('optsch_joint_season_plans')
   .select('id,year,status,settings,calendar,activated_at,revision').order('year',{ascending:false}));
 if(error)throw error;
 plans=data||[];
 const open=plans.find(p=>p.status==='concept');
 const defaultYear=plans.length?Math.max(2027,plans[0].year+1):2027;
 selectYear(preferredYear||open?.year||(isHeadAdmin?defaultYear:plans[0]?.year||defaultYear));
}
async function save(){
 if(busy||!isHeadAdmin)return false;
 busy=true;
 $('save-plan').disabled=true;$('activate').disabled=true;
 try{
   const {verifyEmailAction}=await import(/* @vite-ignore */ new URL('../email-action.js',location.href).href);
   await verifyEmailAction(sb,'change_final_calendar',{},'Gezamenlijke kalender en instellingen aanpassen.',2);
   const {data,error}=await timeout(sb.rpc('optsch_save_joint_plan_checked',{
     p_year:current.year,p_settings:current.settings,p_calendar:current.calendar,p_revision:current.revision??null
   }));
   if(error)throw error;
   current.status='concept';
   current.revision=data.revision;
   dirty=false;
   const found=plans.find(p=>p.year===current.year);
   const updated={id:data.id,year:current.year,status:'concept',revision:data.revision,
     settings:structuredClone(current.settings),calendar:structuredClone(current.calendar)};
   if(found)Object.assign(found,updated);else plans.unshift(updated);
   render();
   await refreshApprovals();
   tell(current.calendar.length?'De conceptkalender is opgeslagen. Alle aangewezen beheerders kunnen deze nu bevestigen.':'Het conceptseizoen '+current.year+' is opgeslagen. Keur eerst de instellingen in iedere competitie-app goed.');
   return true;
 }catch(error){tell('Concept opslaan mislukt: '+(error.message||error),true);return false;}
 finally{busy=false;$('save-plan').disabled=false;renderStats();}
}
async function activate(){
 if(busy||!isHeadAdmin||current.status!=='concept')return;
 if(dirty){tell('Sla de wijzigingen eerst op en vraag daarna opnieuw alle akkoorden.',true);return;}
 if(settingsStatus?.all_approved!==true||approvalOperation()!=='start'){tell('Beide goedkeuringsfasen zijn verplicht.',true);return;}
 if(approvalStatus?.all_approved!==true){tell('Alle Ranking-, OSC- en Supercupbeheerders moeten eerst akkoord geven.',true);return;}
 current.settings=readValues();
 const v=validation();
 if(v.errors.length){tell('Corrigeer eerst de fouten in de kalender en instellingen.',true);return;}
 const year=current.year;
 const confirmed=window.confirm(
   'OPTSCH '+year+' OFFICIEEL STARTEN?\n\n'+
   'Dit maakt in één database-transactie een actief Rankingseizoen met '+(current.settings.ranking.round_count??34)+' rondes, '+
   'een OSC-seizoen met vier fasen en een nieuwe Supercupeditie aan.\n\n'+
   'Daarna is dit geen concept meer. Het archief van voorgaande jaren blijft behouden.'
 );
 if(!confirmed)return;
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
 if(busy||!isHeadAdmin||current.status!=='active')return;
 if(approvalStatus?.all_approved!==true){tell('Alle beheerders moeten eerst afzonderlijk akkoord geven op de archivering.',true);return;}
 const year=current.year;
 if(!window.confirm('Gezamenlijk seizoen '+year+' afsluiten en archiveren?\n\n'+
   'Alle drie de competities worden tegelijk afgesloten. '+
   'Niet-afgeronde OSC-SNG’s blokkeren de afsluiting. Controleer eerst alle uitslagen en finales.'))return;
 busy=true;
 $('archive-joint').disabled=true;
 try{
   const {verifyEmailAction}=await import(/* @vite-ignore */ new URL('../email-action.js',location.href).href);
   await verifyEmailAction(sb,'optsch_archive_joint_plan',{p_year:year},'Seizoen '+year+' definitief afsluiten.');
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
   if(!await globalThis.OPTSCHTerms.require(sb))return;
   const {data:profile,error}=await timeout(sb.from('profiles').select('role').eq('id',session.user.id).maybeSingle());
   if(error)throw error;
   isHeadAdmin=profile?.role==='admin';
   // Akkoordrechten staan volledig los van OSC-admin of Ranking-host rechten.
   // De toegewezen personen beslissen uitsluitend over hun eigen onderdelen.
   const {data:myRoles,error:rolesError}=await timeout(
      sb.from('optsch_season_approvers').select('competition').eq('user_id',session.user.id)
   );
   if(rolesError)throw rolesError;
   allowedManager=Boolean(myRoles?.length);
   if(!allowedManager){$('deny').hidden=false;$('status').textContent='Je bent niet aangewezen als seizoenbeheerder.';return;}
   $('workspace').hidden=false;
   await loadPlans();
   $('status').textContent='';
 }catch(error){$('status').textContent='Fout tijdens laden: '+(error.message||error);return;}

 const settingsFields=['cycle-start','summer-start','summer-end'];
 for(const field of settingsFields){
   $(field).addEventListener('change',()=>{
     if(!isHeadAdmin||current.status==='active'||current.status==='archived')return;
     current.settings=readValues();
     if(current.calendar.length)applyRankingRoundRules(current.calendar,current.settings);
     markDirty();
     renderStats();renderCalendar();
   });
 }
 $('year').addEventListener('change',event=>{
   if(!isHeadAdmin)return;
   const year=Number(event.target.value);
   if(!Number.isInteger(year)||year<2027||year>2100){
     tell('Vul een jaartal tussen 2027 en 2100 in.',true);return;
   }
   selectYear(year);
 });
 $('new-year').addEventListener('click',()=>{
   if(!isHeadAdmin)return;
   const nextYear=Math.max(2027,...plans.map(p=>p.year+1));
   selectYear(nextYear);
 });
 $('previous-plans').addEventListener('click',event=>{
   const button=event.target.closest('button[data-plan-year]');
   if(button)selectYear(Number(button.dataset.planYear));
 });
 $('regenerate').addEventListener('click',()=>{
   if(!isHeadAdmin||current.status==='active'||current.status==='archived')return;
   if(settingsStatus?.all_approved!==true){tell('Keur eerst alle competitie-instellingen goed.',true);return;}
   if(current.calendar.length&&!window.confirm('De bestaande handmatig aangepaste speeldata vervangen door een nieuw voorstel?'))return;
   current.settings=readValues();
   const approvedSettings=structuredClone(current.settings);
   const generated=generateSchedule(current.year,approvedSettings);
   if(JSON.stringify(approvedSettings.ranking)!==JSON.stringify(current.settings.ranking)){tell('De periode-indeling moet eerst in de Ranking worden vastgelegd en goedgekeurd.',true);return;}
   current.calendar=generated.events;
   lastGeneratedIssues=generated.issues;
   markDirty();
   renderStats();renderCalendar();
   tell('Nieuw kalenderconcept berekend. Controleer alle voorgestelde datums en sla het concept op.');
 });
 $('calendar-rows').addEventListener('change',event=>{
   if(!isHeadAdmin||current.status==='active'||current.status==='archived')return;
   const dateInput=event.target.closest('input[data-date]');
   const doubleInput=event.target.closest('input[data-double]');
   if(dateInput){
     const idx=Number(dateInput.dataset.date);
     if(!dateInput.value)return;
     current.calendar[idx].date=dateInput.value;
     const moved=current.calendar[idx];if(moved.type==='osc_qual'){const start=current.settings.calendar.cycle_start,cycle=Number(current.settings.ranking.cycle_days??6);moved.source=diffDays(moved.date,start)%cycle===0?'cycle':'extra';}else moved.source='manual';
     renumber();
     markDirty();
     renderStats();renderCalendar();
   }else if(doubleInput){
     current.calendar[Number(doubleInput.dataset.double)].double_points=doubleInput.checked;
     markDirty();
     renderStats();
   }
 });
 document.querySelectorAll('button[data-filter]').forEach(button=>button.addEventListener('click',()=>{
   filter=button.dataset.filter;
   document.querySelectorAll('button[data-filter]').forEach(b=>b.classList.toggle('chosen',b===button));
   renderCalendar();
 }));
 $('save-plan').addEventListener('click',()=>{current.settings=readValues();if(current.calendar.length){if(settingsStatus?.all_approved!==true){tell('Keur eerst alle competitie-instellingen goed.',true);return;}applyRankingRoundRules(current.calendar,current.settings);}void save();});
 $('activate').addEventListener('click',()=>{void activate();});
 $('archive-joint').addEventListener('click',()=>{void archive();});
 $('refresh-approvals').addEventListener('click',()=>{if(dirty){tell('Sla eerst de lokale kalenderwijzigingen op of vernieuw de pagina.',true);return;}void loadPlans(current.year);});
 $('approval-rows').addEventListener('click',event=>{
   const button=event.target.closest('button[data-competition]');
   if(!button||button.disabled)return;
   void decideApproval(button.dataset.competition,button.dataset.approve==='true');
 });
});
