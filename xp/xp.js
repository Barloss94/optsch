(function(){
'use strict';
const $=id=>document.getElementById(id);
const fmt=new Intl.NumberFormat('nl-NL',{maximumFractionDigits:2});
const n=v=>fmt.format(Number(v)||0);
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const labels={all:'Alle competities',ranking:'Ranking',osc:'OSC',ohc:'OHC',supercup:'Supercup'};
const modules=['ranking','osc','ohc','supercup'];
const settingsLabels={
 round_per_player:'XP per deelnemer voor de rondepot',final_per_player:'XP per deelname voor de finalepot',
 host_deductions:'Afroming per deelnemersgroep (XP)',host_thresholds:'Deelnemersgrenzen',
 team_deduction:'Afroming voor Team Event (XP)',paid_percentage:'Aantal XP-plaatsen (% van deelnemers)',
 max_paid_places:'Maximum XP-plaatsen',final_percentages:'Finaleverdeling per plaats (%)',
 final_deduction:'Totale afroming finalepot (XP)',period_award:'XP per periodekampioen',
 season_awards:'Eindklassement 1e, 2e en 3e (XP)',supercup_contribution:'Bijdrage aan de Supercup (XP)',
 per_player:'XP per deelnemer',deduction:'Afroming editiepot (XP)',
 phase_percentages:'Verdeling over de vier fases (%)',preliminary_percentages:'Voorronde per SNG (%)',
 quarter_percentages:'Kwartfinale per SNG (%)',semi_percentages:'Halve finale per SNG (%)',
 percentages:'Plaats 1–4 en aandeel per gedeelde 5e plaats (%)',first_gets_remainder:'Afrondingsrest naar de eerste plaats',
 winner_weight:'Verhoudingsdeel winnaar',runner_up_weight:'Verhoudingsdeel nummer twee'
};
const timeout=p=>{let t;return Promise.race([Promise.resolve(p),new Promise((_,reject)=>{t=setTimeout(()=>reject(new Error('De server reageert niet. Probeer opnieuw.')),15000);})]).finally(()=>clearTimeout(t));};
let db,state,mode='all',loading=false;
function setupXpSettings(){
 const panel=$('xp-instellingen'),year=$('xp-settings-year'),competition=$('xp-settings-competition');
 const fields=$('xp-settings-fields'),form=$('xp-settings-form'),status=$('xp-settings-status');
 const params=new URLSearchParams(location.search);
 year.value=params.get('jaar')||String(Math.max(2027,state?.reference_year||2027));
 let entries={},loadedYear,request=0;
 function renderFields(){
  const entry=entries[competition.value];
  fields.replaceChildren();
  form.hidden=!entry?.editable;
  if(form.hidden)return;
  for(const [key,value] of Object.entries(entry.rules)){
   const label=document.createElement('label');
   label.textContent=settingsLabels[key]||('Verdeling bij '+key.slice(7)+' XP-plaatsen (%)');
   const input=document.createElement('input');
   input.name=key;
   if(typeof value==='boolean'){input.type='checkbox';input.checked=value;}
   else if(Array.isArray(value)){input.type='text';input.value=value.join('; ');input.required=true;}
   else {input.type='number';input.min='0';input.step='1';input.required=true;input.value=String(value);}
   label.append(input);fields.append(label);
  }
 }
 async function loadSettings(){
  const ticket=++request;
  form.hidden=true;status.textContent='XP-instellingen laden…';
  try{
   const nextYear=Number(year.value);
   if(!Number.isInteger(nextYear)||nextYear<2027||nextYear>2200)throw Error('Kies een jaar tussen 2027 en 2200.');
   const {data,error}=await timeout(db.rpc('optsch_competition_xp_settings',{p_year:nextYear}));
   if(error)throw error;
   if(ticket!==request)return;
   loadedYear=nextYear;entries=data||{};
   const editable=modules.filter(module=>entries[module]?.editable);
   panel.hidden=!editable.length;
   const previous=competition.value||params.get('competitie');
   competition.replaceChildren(...editable.map(module=>new Option(labels[module],module)));
   if(editable.includes(previous))competition.value=previous;
   if(location.hash==='#xp-instellingen'&&!panel.hidden)panel.open=true;
   renderFields();status.textContent='';
  }catch(error){if(ticket===request)status.textContent=error.message||'XP-instellingen konden niet worden geladen.';}
 }
 year.addEventListener('change',()=>void loadSettings());
 competition.addEventListener('change',renderFields);
 form.addEventListener('submit',async event=>{
  event.preventDefault();
  const module=competition.value,entry=entries[module],button=form.querySelector('button');
  if(button.disabled||!entry?.editable||loadedYear!==Number(year.value))return;
  if(!window.confirm('XP-verdeling opslaan en alle uitslagen van dit seizoen opnieuw berekenen?'))return;
  button.disabled=true;year.disabled=true;competition.disabled=true;
  try{
   const rules=Object.fromEntries(Object.entries(entry.rules).map(([key,value])=>{
    const input=form.elements.namedItem(key);
    if(typeof value==='boolean')return [key,input.checked];
    if(Array.isArray(value)){
     const parts=input.value.split(';').map(x=>x.trim().replace(',','.'));
     if(parts.some(x=>x===''||!Number.isFinite(Number(x))))throw Error('Vul alleen geldige getallen in.');
     return [key,parts.map(Number)];
    }
    return [key,Number(input.value)];
   }));
   const {data,error}=await timeout(db.rpc('optsch_save_competition_xp_settings',{
    p_competition:module,p_year:loadedYear,p_revision:entry.revision,p_rules:rules
   }));
   if(error)throw error;
   entry.rules=rules;entry.revision=data;status.textContent='XP-instellingen opgeslagen.';
   await load();
  }catch(error){status.textContent=error.message||'XP-instellingen konden niet worden opgeslagen.';}
  finally{button.disabled=false;year.disabled=false;competition.disabled=false;}
 });
 void loadSettings();
}
function render(){
 if(!state)return;
 const module=$('competition').value,year=Number($('year').value),search=$('search').value.trim().toLocaleLowerCase('nl-NL');
 document.querySelectorAll('[data-mode]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.mode===mode)));
 $('year-label').hidden=mode!=='season';
 $('board-title').textContent=mode==='all'?'All-Time XP Ranking':'XP Ranking '+year;
 $('description').textContent=mode==='all'?'Gewogen XP uit alle verstreken en huidige kalenderjaren. Referentiejaar '+state.reference_year+'. Oudere jaren blijven minimaal 10% meetellen.':(year>state.reference_year?'Voorlopig jaarklassement '+year+'. De XP telt pas vanaf dat kalenderjaar mee voor All-Time.':'Alle XP van competities die in '+year+' eindigen telt voor 100% mee in dit jaarklassement.');
 const base=mode==='all'?state.all_time:state.seasonal.filter(r=>r.season_year===year);
 const score=r=>Number(module==='all'?r.xp:r[module])||0;
 const sorted=base.filter(r=>score(r)>0).slice().sort((a,b)=>score(b)-score(a)||a.name.localeCompare(b.name,'nl-NL'));
 let last=null,rank=0;
 const ranked=sorted.map((r,i)=>{const s=score(r);if(s!==last){last=s;rank=i+1;}return {...r,score:s,shownRank:rank};});
 const own=ranked.find(r=>r.mine);
 const personal=state.all_time.find(r=>r.mine);
 const future=mode==='all'&&module==='all'&&personal?.future_xp?'<p class="muted tiny">'+n(personal.future_xp)+' XP is al verdiend voor een toekomstig XP-jaar en telt nog niet mee in All-Time.</p>':'';
 $('mine').innerHTML=own?'<div class="xp-my"><span>Jouw positie <strong>#'+own.shownRank+'</strong></span><span><strong>'+n(own.score)+' XP</strong>'+(mode==='all'&&module==='all'?' · '+n(own.raw_xp)+' levenslang verdiend':'')+'</span></div>'+future:future;
 const cols=module==='all'?modules:[];
 $('board-head').innerHTML='<tr><th>Positie</th><th>Speler</th>'+cols.map(m=>'<th>'+labels[m]+'</th>').join('')+(mode==='all'&&module==='all'?'<th>Verdiend</th>':'')+'<th>XP</th></tr>';
 const visible=ranked.filter(r=>r.name.toLocaleLowerCase('nl-NL').includes(search));
 $('board-body').innerHTML=visible.map(r=>'<tr class="'+(r.mine?'my-row':'')+'"><td class="'+(r.shownRank<=3?'top-rank':'')+'">'+r.shownRank+'</td><td>'+esc(r.name)+(r.mine?' · jij':'')+'</td>'+cols.map(m=>'<td>'+n(r[m])+'</td>').join('')+(mode==='all'&&module==='all'?'<td>'+n(r.raw_xp)+'</td>':'')+'<td>'+n(r.score)+'</td></tr>').join('');
 $('empty').hidden=visible.length>0;
 $('row-count').textContent=visible.length+' van '+ranked.length+' spelers · '+labels[module];
 $('coverage').textContent=[mode==='season'&&year>state.reference_year?'De indeling is voorlopig totdat de finale of laatste ronde gespeeld is.':'',state.unverified_ohc_matches?state.unverified_ohc_matches+' persoonlijke OHC-duelresultaten wachten nog op identiteitscontrole en tellen nog niet mee.':''].filter(Boolean).join(' ');
 $('weights').innerHTML=[100,75,60,50,40,10].map((w,i)=>'<div class="xp-weight"><span>'+esc(i===5?(state.reference_year-5)+' en ouder':state.reference_year-i)+'</span><div class="xp-track"><b style="width:'+w+'%"></b></div><span>'+w+'%</span></div>').join('');
}
async function load(){
 if(loading)return;loading=true;$('refresh').disabled=true;$('status').textContent='XP berekenen…';
 try{
 const {data,error}=await timeout(db.rpc('optsch_xp_rankings'));if(error)throw error;
 state=data;
 const prev=$('year').value;const years=[...new Set([state.reference_year,...state.seasons])].sort((a,b)=>b-a);
 $('year').innerHTML=years.map(y=>'<option value="'+y+'">'+y+(y>state.reference_year?' (voorlopig)':'')+'</option>').join('');
 $('year').value=years.includes(Number(prev))?prev:String(state.reference_year);
 $('workspace').hidden=false;render();$('status').textContent='';
 }catch(err){$('status').textContent='XP laden mislukt: '+(err.message||err);}
 finally{loading=false;$('refresh').disabled=false;}
}
document.addEventListener('DOMContentLoaded',async()=>{
 if(!window.supabase?.createClient){$('status').textContent='De inlogmodule kon niet worden geladen.';return;}
 db=window.supabase.createClient('https://lnlaqrljtwrxtfsyotnn.supabase.co','sb_publishable_wXilWOoEC4fEBswRNtnWAw_MRQ0AooI');
 try{const {data,error}=await timeout(db.auth.getSession());if(error)throw error;if(!data.session){$('status').textContent='Log eerst in via het OPTSCH-overzicht.';return;}if(['optsch.eu','www.optsch.eu'].includes(location.hostname)){if(!await OPTSCHTerms.require(db))return;const {data:privacy,error:privacyError}=await timeout(db.rpc('optsch_my_name_privacy'));if(privacyError)throw privacyError;if(privacy?.needs_choice){location.replace('../privacy/?next='+encodeURIComponent(location.pathname+location.search));return;}}}
 catch(err){$('status').textContent='Toegang controleren mislukt: '+err.message;return;}
 const query=new URLSearchParams(location.search);if(query.get('mode')==='season')mode='season';
 document.querySelectorAll('[data-mode]').forEach(b=>b.addEventListener('click',()=>{mode=b.dataset.mode;render();}));
 $('year').addEventListener('change',render);$('competition').addEventListener('change',render);$('search').addEventListener('input',render);$('refresh').addEventListener('click',()=>void load());
 await load();
 setupXpSettings();
});
})();
