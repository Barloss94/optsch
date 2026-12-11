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
let sb,approved=false,isAdmin=false,editions=[],qualifiers=[],activeEditionId=null;
const withTimeout=(promise,message)=>{let timeoutId;return Promise.race([Promise.resolve(promise),new Promise((_,reject)=>{timeoutId=setTimeout(()=>reject(new Error(message)),12000);})]).finally(()=>clearTimeout(timeoutId));};
const alert=(message,failed=false)=>{const el=$('feedback');el.textContent=message||'';el.classList.toggle('error',failed);el.hidden=!message;};
function niceDate(value){
 if(!value)return 'Datum nog niet vastgesteld';
 return new Date(value+'T12:00:00').toLocaleDateString('nl-NL',{day:'numeric',month:'long',year:'numeric'});
}
function sortedEntries(){return qualifiers.slice().sort((a,b)=>{
 const priority=['osc','ranking','ranking_finale'];
 return priority.indexOf(a.qualification)-priority.indexOf(b.qualification);
});}
function render(){
 const edition=editions.find(e=>e.id===activeEditionId);
 $('edition-select').innerHTML=editions.map(e=>'<option value="'+escapeHTML(e.id)+'">'+escapeHTML(String(e.year))+
   (e.archived_at?' · Archief':' · Actief')+'</option>').join('');
 $('edition-select').value=activeEditionId||'';
 $('edition-selector').hidden=editions.length<2;
 if(!edition){$('competition').hidden=true;$('empty').hidden=false;$('date-panel').hidden=true;$('admin-panel').hidden=true;return;}
 $('empty').hidden=true;$('competition').hidden=false;
 $('year').textContent=edition.year;
 $('event-date').textContent=edition.archived_at||edition.date_confirmed_at?niceDate(edition.event_date):'Datum nog in overleg';
 const done=edition.status==='afgerond';
 $('cup-status').textContent=edition.archived_at?'Gearchiveerd':done?'Einduitslag geregistreerd':'Uitslag nog niet geregistreerd';
 $('archive-note').hidden=!edition.archived_at;
 const entries=sortedEntries();
 $('date-panel').hidden=!isAdmin||Boolean(edition.archived_at)||done||entries.length!==3||!entries.every(q=>q.player_id);
 $('confirmed-date').value=edition.event_date||'';
 $('competitors').innerHTML=entries.map(q=>{
   const cat=TYPES[q.qualification]||{label:q.qualification,description:''};
   const place=Number(q.finish_position);
   const medal=done&&place===1?'🏆 ':done&&place===2?'🥈 ':done&&place===3?'🥉 ':'';
   return '<article class="entrant"><span class="qualification">'+escapeHTML(cat.label)+'</span>'+
     '<h3>'+medal+escapeHTML(q.player_name_snapshot)+'</h3>'+
     '<p>'+escapeHTML(cat.description)+'</p>'+
     (done&&place?'<span class="place">'+place+'e plaats</span>':'')+'</article>';
 }).join('');
 const winner=entries.find(x=>Number(x.finish_position)===1);
 $('champion').hidden=!done||!winner;
 if(winner)$('champion-name').textContent=winner.player_name_snapshot;
 $('pending-result').hidden=done;
 $('pending-result').textContent=edition.archived_at
   ? 'De Supercup is afgesloten en gearchiveerd. De historische einduitslag is nog niet geregistreerd.'
   : 'De einduitslag van deze editie is nog niet vastgelegd. De kwalificatieplaatsen zijn wel bevestigd.';
 $('admin-panel').hidden=!isAdmin||entries.length!==3;
 if(isAdmin&&entries.length===3){
   $('admin-results').innerHTML=entries.map(q=>{
     const cat=TYPES[q.qualification]||{label:q.qualification};
     const options=['','1','2','3'].map(pos=>
       '<option value="'+pos+'"'+(String(q.finish_position||'')===pos?' selected':'')+'>'+
       (pos?pos+'e plaats':'Selecteer positie')+'</option>').join('');
     return '<label class="result-row"><span>'+escapeHTML(cat.label)+' · '+escapeHTML(q.player_name_snapshot)+
       '</span><select data-qualifier="'+escapeHTML(q.id)+'">'+options+'</select></label>';
   }).join('');
 }
}
async function loadCompetitions(){
 const {data:editionRows,error:edError}=await withTimeout(
  sb.from('supercup_editions').select('id,year,event_date,date_confirmed_at,status,archived_at').order('year',{ascending:false}),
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
  sb.from('supercup_qualifiers').select('id,qualification,player_id,player_name_snapshot,finish_position').eq('edition_id',activeEditionId),
  'De Supercup-uitslag kon niet tijdig worden opgehaald.'
 );
 if(error)throw error;
 qualifiers=data||[];
 render();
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
 e.preventDefault();if(!isAdmin||!approved)return;
 const date=$('confirmed-date').value;if(!date)return;
 if(!window.confirm('Is deze datum met alle drie deelnemers afgestemd? Na bevestiging ontvangen zij een melding.'))return;
 const button=$('save-date');button.disabled=true;
 try{
  const {error}=await withTimeout(sb.rpc('optsch_supercup_confirm_date',{p_edition_id:activeEditionId,p_date:date}),'Het opslaan duurt te lang.');
  if(error)throw error;
  await loadCompetitions();alert('De Supercupdatum is definitief vastgesteld.');
 }catch(error){alert('Opslaan mislukt: '+(error.message||error),true);}
 finally{button.disabled=false;}
});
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