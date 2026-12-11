(function(){
'use strict';
const script=document.currentScript;
const base=new URL('./',script.src);
const module=script.dataset.competition;
const names={ranking:'Ranking',osc:'OSC',ohc:'OHC',supercup:'Supercup'};
if(!names[module])return;
const hints={admin_ranking_missing:'uur na speeldatum',admin_finale_deadline:'uur na deadline',admin_osc_draw_due:'uur vóór geplande speeldatum',admin_osc_missing:'uur na speeldatum',admin_ohc_missing:'uur na deadline',admin_supercup_date_due:'uur nadat alle deelnemers bekend zijn'};
const e=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const belongs=c=>c.startsWith(module+'_')||c.startsWith('admin_'+module+'_')||c==='admin_alias_'+module||c==='admin_link_'+module||(module==='ranking'&&c.startsWith('admin_finale_'));
const timeout=p=>{let t;return Promise.race([Promise.resolve(p),new Promise((_,reject)=>{t=setTimeout(()=>reject(new Error('De server reageert niet. Probeer opnieuw.')),12000);})]).finally(()=>clearTimeout(t));};
let sb,panel,content,status,loaded=false,busy=false,authorized=false;
async function rpc(name,args={}){const {data,error}=await timeout(sb.rpc(name,args));if(error)throw error;return data;}
function message(v,error=false){status.textContent=v;status.classList.toggle('error',error);}
function options(rows,selected=''){return '<option value="">Selecteer na controle…</option>'+rows.map(r=>'<option value="'+e(r.id)+'" '+(r.id===selected?'selected':'')+'>'+e(r.name+(r.event?' · '+r.event:''))+'</option>').join('');}
function section(title,html){return '<section class="opt-settings-section"><h3>'+e(title)+'</h3>'+html+'</section>';}
function prefs(state){const entries=state.categories.filter(c=>belongs(c.code)&&c.scope!=='player');
const row=c=>'<label class="opt-setting"><span>'+e(c.label)+'</span><input type="checkbox" data-pref="'+e(c.code)+'" '+(c.enabled?'checked':'')+'></label>';
return entries.length?section('Beheerdersmeldingen',entries.map(row).join('')):'';}
function rules(state){const rows=state.reminders.filter(r=>belongs(r.code));return rows.length?section('Herinneringstermijnen (gedeeld beheer)',rows.map(r=>'<div class="opt-rule" data-rule="'+e(r.code)+'"><strong>'+e(r.label)+'</strong><label>'+e(hints[r.code]||'uur')+'<input type="number" min="0" max="720" step="1" value="'+e(r.hours)+'"></label><label><input type="checkbox" '+(r.enabled?'checked':'')+'> Actief</label><button type="button" data-save>Opslaan</button></div>').join('')):'';}
async function aliases(){if(!['ranking','osc','ohc'].includes(module))return '';
const rows=(await rpc('optsch_pending_alias_reviews')).filter(r=>r.source===module);
return section('Mogelijke spelersaliassen',rows.length?rows.map(r=>'<div class="opt-review" data-review="'+e(r.id)+'"><strong>'+e(r.name)+'</strong>'+(r.status==='confirmed_local_review'?'<p>Alias bevestigd voor '+e(r.target_name||'bestaande speler')+'. Controleer de afzonderlijke uitslagrecords.</p>':'<label>Bijbehorend spelersprofiel<select>'+options(r.suggestions||[])+'</select></label><div class="opt-actions"><button type="button" data-alias="confirm">Alias bevestigen</button><button type="button" data-alias="new">Nieuwe speler</button></div>')+'</div>').join(''):'<p>Geen openstaande aliasmeldingen.</p>');}
async function requests(){if(!['osc','ohc'].includes(module))return '';
const [rows,choices]=await Promise.all([rpc('optsch_profile_link_queue',{p_source:module}),rpc('optsch_profile_link_candidates',{p_source:module})]);
return section('Profielkoppelverzoeken',rows.length?rows.map(r=>'<div class="opt-review" data-request="'+e(r.id)+'"><strong>'+e(r.name||r.email)+'</strong><p>'+e(r.email||'')+'</p><label>Gecontroleerde deelnemer<select>'+options(choices)+'</select></label><div class="opt-actions"><button type="button" data-link="approve">Goedkeuren</button><button type="button" data-link="reject">Afwijzen</button></div></div>').join(''):'<p>Geen openstaande koppelverzoeken.</p>');}
async function external(){if(module!=='ohc')return '';
const [rows,choices]=await Promise.all([rpc('optsch_external_identity_candidates',{p_source:'ohc'}),rpc('optsch_player_link_choices',{p_search:null})]);
const safe=choices.filter(p=>p.name!=='Cashgame-deelnemer');
return section('OHC-identiteiten controleren',rows.length?rows.map(r=>'<div class="opt-review" data-external="'+e(r.source_ref)+'"><strong>'+e(r.name)+'</strong><label>Juiste centrale speler<select>'+options(safe,r.suggested_player_id)+'</select></label><button type="button" data-verify>Identiteit bevestigen</button></div>').join(''):'<p>Alle OHC-identiteiten zijn gecontroleerd.</p>');}
let seasonDraft=null;
async function seasonEditor(){
 if(module==='ohc')return section('Nieuwe editie','<p>De OHC heeft een eigen, niet aan de gezamenlijke kalender gebonden editie. Wijzig de naam, inschrijfdeadline en speelperiodes in het eigen OHC-beheer.</p><a href="#beheer-instellingen" data-close>Open editie-instellingen</a>');
 const v=await rpc('optsch_competition_season_draft',{p_competition:module});seasonDraft=v.draft;
 if(!v.draft)return section('Nieuw seizoen voorbereiden','<p>Er is nog geen gezamenlijk conceptseizoen. De hoofdbeheerder kan een concept aanmaken; daarna kan iedere competitie haar eigen instellingen wijzigen.</p>'+(v.can_create?'<label>Jaar <input type="number" id="opt-draft-year" min="2027" max="2100" value="'+e(v.next_year)+'"></label><button type="button" data-create-season>Concept aanmaken</button>':'')+'<p><a href="'+e(new URL('season-management/',base).href)+'">Gezamenlijke seizoenvoorbereiding</a></p>');
 const d=v.draft,s=d.settings||{};
 const num=(key,label,min,max,step,def)=>'<label>'+e(label)+'<input data-season-key="'+key+'" type="number" required min="'+min+'" max="'+max+'" step="'+step+'" value="'+e(s[key]??def)+'"></label>';
 const arr=(key,label,def)=>'<label>'+e(label)+'<input data-season-key="'+key+'" data-array="true" type="text" required value="'+e((s[key]??def).join('; '))+'"><small>Getallen gescheiden door puntkomma’s.</small></label>';
 const summerSlot=(slot,label)=>'<label>'+label+' — naam (optioneel)<input data-season-key="summer_'+slot+'_name" maxlength="80" placeholder="Nog in te vullen" value="'+e(s['summer_'+slot+'_name']||'')+'"></label><label>Toernooivorm '+label.toLowerCase()+'<select data-season-key="summer_'+slot+'_format">'+[['pending','Nog te bepalen'],['normal','Regulier toernooi'],['team_event','Team Event']].map(([key,title])=>'<option value="'+key+'" '+((s['summer_'+slot+'_format']||'pending')===key?'selected':'')+'>'+title+'</option>').join('')+'</select></label><label><input type="checkbox" data-season-key="summer_'+slot+'_double" '+(s['summer_'+slot+'_double']?'checked':'')+'> Dubbele punten '+label.toLowerCase()+' (optioneel)</label>';
 let fields=module==='ranking'?num('buy_in','Buy-in (€)',0.5,1000,0.25,7.5)+num('final_pot_contribution','Bijdrage finalepot per buy-in (€)',0,999.75,0.25,2.5)+num('best_results_count','Aantal meetellende resultaten',1,70,1,22)+num('round_count','Aantal Rankingvoor­rondes',1,70,1,34)+num('cycle_days','Speelcyclus (dagen)',1,14,1,6)+'<p class="opt-muted">De laatste ronde van elke periode krijgt automatisch dubbele punten. De twee speciale rondes rond de zomerstop vallen buiten de periodes.</p>'+summerSlot('before','Vóór zomerstop')+summerSlot('after','Na zomerstop')+num('max_finalists','Maximum finalisten',1,90,1,27)+num('max_waitlist','Aantal reserves',0,90,1,5)+num('base_final_stack','Basisstack finale',100,100000000,100,20000)+num('total_final_stack','Totale finalestack',1000,100000000,100,1350000)+arr('bonus_points','Bonuspunten vanaf plaats 1',[15,12,10,8,6,4,3,2,1])+arr('host_fee_thresholds','Drie deelnemersgrenzen kostenstaffel',[9,18,36])+arr('host_fees','Kostenstaffel (€): vier bedragen van klein naar groot',[5,6,8,15])+num('team_fee','Team Event-kosten (€)',0,1000,0.5,15)+num('paid_percentage','ITM-percentage',1,100,0.01,15)+num('max_paid_places','Maximum betaalde plaatsen',1,6,1,6)+arr('payout_1','Prijzen bij 1 betaalde plaats (%)',[100])+arr('payout_2','Prijzen bij 2 betaalde plaatsen (%)',[65,35])+arr('payout_3','Prijzen bij 3 betaalde plaatsen (%)',[50,30,20])+arr('payout_4','Prijzen bij 4 betaalde plaatsen (%)',[45,25,18,12])+arr('payout_5','Prijzen bij 5 betaalde plaatsen (%)',[40,23,16,12,9])+arr('payout_6','Prijzen bij 6 betaalde plaatsen (%)',[35,22,16,11,9,7])+'<label><input type="checkbox" data-season-key="custom_final_payout" '+(s.custom_final_payout?'checked':'')+'> Eigen percentages finale gebruiken</label>'+arr('final_payout_percentages','Finaleprijzen 1 t/m 9 (%)',[22,17,14,12,10,8,7,5.5,4.5])+'<label>Periodes (rondes : beste resultaten)<input type="text" data-season-key="periods" data-periods="true" placeholder="1-8:6; 9-16:6" value="'+e((s.periods||[]).map(p=>p.rounds.join(',')+':'+p.best).join('; '))+'"><small>Bijvoorbeeld 1-8:6; 9-16:6. Losse rondes mogen met komma’s worden gescheiden. Leeg = geen periodes. Rondes buiten periodes tellen alleen voor de algemene stand.</small></label><label><input type="checkbox" data-season-key="direct_period_finalists" '+(s.direct_period_finalists?'checked':'')+'> Periodekampioenen rechtstreeks naar finale</label>'+'<label><input type="checkbox" data-season-key="copy_players" '+(s.copy_players!==false?'checked':'')+'> Bestaande spelers en aliassen meenemen</label>':module==='osc'?num('buy_in','Buy-in (€)',0.5,1000,0.5,15)+num('costs','Organisatiekosten (€)',0,10000,0.01,0)+num('qualifiers','Aantal kwalificatie-SNG’s',4,7,1,5)+num('max_players','Maximum deelnemers',9,100,1,63)+arr('round_pot_percentages','Potverdeling: voorronde; kwartfinale; halve finale; finale (%)',[25,20,10,45])+arr('voorronde_payout_percentages','Voorronde SNG: prijzen 1–3 (%)',s.preliminary_payout_percentages??[50,30,20])+arr('kwartfinale_payout_percentages','Kwartfinale SNG: prijzen 1–3 (%)',s.preliminary_payout_percentages??[50,30,20])+arr('halve_finale_payout_percentages','Halve finale SNG: prijzen 1–3 (%)',s.preliminary_payout_percentages??[50,30,20])+arr('final_payout_percentages','Finaleprijzen 1 t/m 9 (%)',[25,16.5,12.5,10.5,8.5,7.5,7,6.5,6]):'<label>Voorgestelde Supercupdatum (optioneel)<input data-season-key="event_date" type="date" value="'+e(s.event_date||'')+'"></label><p class="opt-muted">Dit is een voorstel. De speeldatum wordt pas definitief na overleg met de geplaatste spelers.</p>';
 return section('Conceptseizoen '+d.year,'<p class="opt-muted">Revisie '+d.revision+' · wijzigingen gelden alleen voor het nieuwe seizoen. Bij gewijzigde instellingen vervallen de eerdere akkoorden.</p><div class="opt-season-fields">'+fields+'</div><button type="button" data-save-season>Seizoensinstellingen opslaan</button><p><a href="'+e(new URL('season-management/',base).href)+'">Gezamenlijke kalender en goedkeuringen</a></p>');
}
async function load(){
 if(busy)return;
 message('Instellingen laden…');
 try{
  if(!sb){
    if(!window.supabase?.createClient)throw new Error('De lokale inlogmodule kon niet worden geladen.');
    sb=window.supabase.createClient('https://lnlaqrljtwrxtfsyotnn.supabase.co','sb_publishable_wXilWOoEC4fEBswRNtnWAw_MRQ0AooI',{auth:{autoRefreshToken:false,detectSessionInUrl:false}});
  }
  const {data,error}=await timeout(sb.auth.getSession());if(error)throw error;
  if(!data.session){content.innerHTML='<p>Log eerst in bij <a href="'+e(base.href)+'">OPTSCH</a> om je meldingsvoorkeuren te beheren.</p>';message('');return;}
  const [state,manager]=await Promise.all([rpc('optsch_notifications_state'),rpc('optsch_is_module_manager',{p_module:module})]);
  content.innerHTML=manager?prefs(state)+rules(state):'<p>Er zijn geen beheerinstellingen voor jouw account in deze competitie.</p>';
  if(manager){
   if(module==='ohc')content.insertAdjacentHTML('beforeend',section('Toernooibeheer','<a href="#beheer-bestanden" data-close>Open OHC-toernooibeheer</a>'));
   const results=await Promise.allSettled([seasonEditor(),aliases(),requests(),external()]);
   for(const result of results)content.insertAdjacentHTML('beforeend',result.status==='fulfilled'?result.value:section('Spelersbeheer','<p>Kon dit onderdeel niet laden: '+e(result.reason?.message||result.reason)+'</p>'));
  }
  content.insertAdjacentHTML('beforeend','<p class="opt-muted">Persoonlijke spelersmeldingen en browserpush beheer je via <a href="'+e(new URL('profiel/#meldingsinstellingen',base).href)+'">Mijn spelersprofiel</a>.</p>');
  loaded=true;message('');
 }catch(err){message('Instellingen laden mislukt: '+(err.message||err),true);}
}
function mount(){
 if(document.getElementById('optsch-competition-settings'))return;
 const nav=document.getElementById('optsch-global-nav');
 panel=document.createElement('section');panel.id='optsch-competition-settings';panel.hidden=true;
 panel.innerHTML='<div class="opt-heading"><h2>'+e(names[module])+' · Instellingen</h2><button type="button" data-close>Sluiten</button></div><p class="opt-muted">Gedeelde competitie-instellingen en beheeracties voor '+e(names[module])+'.</p><p id="optsch-settings-status" role="status"></p><button type="button" data-refresh>Vernieuwen</button><div id="optsch-settings-content"></div>';
 const css=document.createElement('link');css.rel='stylesheet';css.href=new URL('competition-settings.css',base).href;document.head.append(css);
 if(nav)nav.after(panel);else document.body.prepend(panel);
 content=panel.querySelector('#optsch-settings-content');status=panel.querySelector('#optsch-settings-status');
 const toggle=document.createElement('button');toggle.type='button';toggle.hidden=true;toggle.textContent='Beheerinstellingen';toggle.id='optsch-settings-toggle';toggle.setAttribute('aria-controls',panel.id);toggle.setAttribute('aria-expanded','false');
 if(nav)nav.lastElementChild.append(toggle);else panel.before(toggle);
 function open(){if(!authorized)return;panel.hidden=false;toggle.setAttribute('aria-expanded','true');if(!loaded)void load();panel.scrollIntoView({block:'start'});}
 function close(){panel.hidden=true;toggle.setAttribute('aria-expanded','false');}
 toggle.addEventListener('click',()=>panel.hidden?open():close());
 panel.addEventListener('change',async ev=>{const input=ev.target.closest('[data-pref]');if(!input)return;input.disabled=true;try{await rpc('optsch_notification_preference',{p_code:input.dataset.pref,p_enabled:input.checked});message('Voorkeur opgeslagen.');}catch(err){input.checked=!input.checked;message(err.message,true);}finally{input.disabled=false;}});
 panel.addEventListener('click',async ev=>{
  const button=ev.target.closest('[data-close],[data-refresh],[data-save],[data-alias],[data-link],[data-verify],[data-save-season],[data-create-season]');if(!button)return;
  if(button.hasAttribute('data-close')){close();return;}if(button.hasAttribute('data-refresh')){await load();return;}if(busy)return;
  busy=true;button.disabled=true;
  let refresh=false;
  try{
   if(button.hasAttribute('data-create-season')){
    const field=panel.querySelector('#opt-draft-year'),year=Number(field?.value);
    if(!field?.checkValidity()||!Number.isInteger(year))throw new Error('Kies een geldig jaar.');
    if(!confirm('Een nieuw gezamenlijk concept voor '+year+' aanmaken? Er worden nog geen competities gestart.'))return;
    const {defaultSettings,generateSchedule}=await import(new URL('season-management/calendar.mjs?v=20261211-2',base).href);
    const settings=defaultSettings(year),calendar=generateSchedule(year,settings).events;
    await rpc('optsch_save_joint_plan_checked',{p_year:year,p_settings:settings,p_calendar:calendar,p_revision:null});refresh=true;
   }else if(button.hasAttribute('data-save-season')){
    if(!seasonDraft)throw new Error('Geen open conceptseizoen.');
    const values={};
    for(const input of panel.querySelectorAll('[data-season-key]')){
     if(!input.checkValidity()||(input.type==='number'&&input.value===''))throw new Error('Controleer de ingevulde instellingen.');
     if(input.dataset.periods){
      const raw=input.value.trim(),periods=[];
      if(raw)for(const item of raw.split(';')){
        const parts=item.trim().split(':');if(parts.length!==2||!/^\d+$/.test(parts[1].trim()))throw new Error('Gebruik voor periodes bijvoorbeeld 1-8:6; 9-16:6.');
        const rounds=[];for(const part of parts[0].split(',')){
         const m=part.trim().match(/^(\d+)(?:\s*-\s*(\d+))?$/);if(!m)throw new Error('Ongeldige ronde-indeling.');
         const start=Number(m[1]),end=Number(m[2]||m[1]);if(start<1||end<start||end>70)throw new Error('Ongeldige ronde-indeling.');
         for(let r=start;r<=end;r++)rounds.push(r);
        }periods.push({rounds,best:Number(parts[1])});
      }values[input.dataset.seasonKey]=periods;continue;
     }if(input.dataset.array){const parts=input.value.split(';').map(v=>v.trim().replace(',','.'));if(parts.some(v=>!v||!Number.isFinite(Number(v))))throw new Error('Gebruik getallen gescheiden door puntkomma’s.');values[input.dataset.seasonKey]=parts.map(Number);continue;}
     values[input.dataset.seasonKey]=input.type==='checkbox'?input.checked:input.type==='number'?Number(input.value):input.value;
    }
    const result=await rpc('optsch_save_competition_season_draft',{p_year:seasonDraft.year,p_competition:module,p_revision:seasonDraft.revision,p_settings:values});
    refresh=true;message(result.calendar_needs_review?'Opgeslagen. Controleer en genereer zo nodig de gezamenlijke kalender opnieuw.':'Seizoensinstellingen opgeslagen.');
    if(result.calendar_needs_review)alert('Instellingen opgeslagen. Controleer de gezamenlijke kalender en genereer deze zo nodig opnieuw.');
   }else if(button.hasAttribute('data-save')){
    const row=button.closest('[data-rule]'),hours=row.querySelector('input[type=number]');if(hours.value===''||!hours.checkValidity())throw new Error('Kies 0–720 hele uren.');
    await rpc('optsch_notification_reminder',{p_code:row.dataset.rule,p_hours:Number(hours.value),p_enabled:row.querySelector('input[type=checkbox]').checked});message('Herinneringstermijn opgeslagen.');
   }else if(button.hasAttribute('data-alias')){
    const row=button.closest('[data-review]'),isNew=button.dataset.alias==='new',target=row.querySelector('select')?.value;
    if(!isNew&&!target)throw new Error('Selecteer de juiste speler.');if(!confirm(isNew?'Bevestig als nieuwe speler?':'Bevestig dat beide namen bij dezelfde speler horen?'))return;
    const r=await rpc('optsch_decide_alias_review',{p_review_id:row.dataset.review,p_target_id:isNew?null:target,p_is_new:isNew});refresh=true;message(r.status==='confirmed_local_review'?'Alias bevestigd. Controleer lokale uitslagrecords.':'Beoordeling opgeslagen.');
   }else if(button.hasAttribute('data-link')){
    const row=button.closest('[data-request]'),approved=button.dataset.link==='approve',target=row.querySelector('select').value;
    if(approved&&!target)throw new Error('Selecteer de juiste speler.');if(!confirm(approved?'Identiteit gecontroleerd en koppeling goedkeuren?':'Koppelverzoek afwijzen?'))return;
    await rpc('optsch_decide_profile_link',{p_request_id:row.dataset.request,p_source_player_id:approved?target:null,p_approve:approved});refresh=true;message('Koppelverzoek verwerkt.');
   }else if(button.hasAttribute('data-verify')){
    const row=button.closest('[data-external]'),target=row.querySelector('select').value;if(!target)throw new Error('Selecteer de juiste speler.');if(!confirm('Bevestig de gecontroleerde identiteit.'))return;
    await rpc('optsch_verify_external_identity',{p_source:'ohc',p_source_ref:row.dataset.external,p_canonical_player_id:target});refresh=true;message('Identiteit bevestigd.');
   }
  }catch(err){message(err.message||String(err),true);}
  finally{busy=false;button.disabled=false;if(refresh)await load();}
 });
 let authGeneration=0,lastUser=null;
 async function checkManager(){
  const generation=++authGeneration;
  try{
   if(!window.supabase?.createClient)return;
   if(!sb)sb=window.supabase.createClient('https://lnlaqrljtwrxtfsyotnn.supabase.co','sb_publishable_wXilWOoEC4fEBswRNtnWAw_MRQ0AooI',{auth:{autoRefreshToken:false,detectSessionInUrl:false}});
   const {data,error}=await timeout(sb.auth.getSession());if(error)throw error;
   if(generation!==authGeneration)return;
   const uid=data.session?.user?.id||null;
   if(uid!==lastUser){lastUser=uid;authorized=false;loaded=false;toggle.hidden=true;close();content.textContent='';}
   const manager=uid?await rpc('optsch_is_module_manager',{p_module:module}):false;
   if(generation!==authGeneration)return;
   authorized=manager===true;toggle.hidden=!authorized;
   if(!authorized){loaded=false;close();content.textContent='';}
   else if(location.hash==='#optsch-competition-settings')open();
  }catch(err){if(generation===authGeneration){authorized=false;toggle.hidden=true;close();console.warn('Competitiebeheerrechten controleren mislukt',err.message);}}
 }
 void checkManager();
 if(sb)sb.auth.onAuthStateChange(()=>{setTimeout(()=>void checkManager(),0);});
 window.addEventListener('hashchange',()=>{if(location.hash==='#optsch-competition-settings')open();});
}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',mount,{once:true});else mount();
})();
