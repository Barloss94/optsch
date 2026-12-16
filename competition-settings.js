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
let sb,panel,content,status,loaded=false,busy=false,loading=false,authorized=false,settingsMode='general';
let savedSeasonInputs=null;
function seasonInputsChanged(){try{return savedSeasonInputs!==JSON.stringify(readSeasonFields(panel));}catch{return true;}}
function applySettingsMode(){if(!content)return;for(const part of content.querySelectorAll('[data-settings-part]'))part.hidden=part.dataset.settingsPart!==settingsMode;}
async function rpc(name,args={}){let result;if(['optsch_save_competition_season_draft','optsch_save_joint_plan_checked'].includes(name)){const {guardedRpc}=await import(new URL('email-action.js',base).href);result=await guardedRpc(sb,name,args);}else result=await timeout(sb.rpc(name,args));const {data,error}=result;if(error)throw error;return data;}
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
 if(module==='ohc')return section('Nieuwe editie','<p>In het OHC-beheer vind je alle editie-instellingen: toernooinaam, inschrijving, speelweken, uitgesloten dagen, buy-in, kosten en prijspercentages.</p><a href="#beheer-instellingen" data-close>Open OHC-editie-instellingen</a>');
 const v=await rpc('optsch_competition_season_draft',{p_competition:module});
 const {draftSettings,planningWindow}=await import(new URL('season-management/calendar.mjs?v=planning-window1',base).href);
 const initial=draftSettings(v.draft?.year??v.next_year);
 const d=v.draft||{year:v.next_year,revision:null,settings:initial[module]};
 seasonDraft=v.draft;
 const s=d.settings||{};
 const rules2027=Number(d.year)===2027;
 const num=(key,label,min,max,step,def)=>'<label>'+e(label)+'<input data-season-key="'+key+'" type="number" required min="'+min+'" max="'+max+'" step="'+step+'" value="'+e(s[key]??def)+'"></label>';
 const arr=(key,label,def)=>'<label>'+e(label)+'<input data-season-key="'+key+'" data-array="true" type="text" required value="'+e((s[key]??def).join('; '))+'"><small>Getallen gescheiden door puntkomma’s.</small></label>';
 const check=(key,label,def=false)=>'<label class="opt-check"><input type="checkbox" data-season-key="'+key+'" '+((s[key]??def)?'checked':'')+'> '+e(label)+'</label>';
 const group=(title,fields,help='')=>'<fieldset class="opt-season-group"><legend>'+e(title)+'</legend>'+(help?'<p class="opt-muted">'+e(help)+'</p>':'')+'<div class="opt-season-fields">'+fields+'</div></fieldset>';
 const summerSlot=(slot,label)=>'<label>Naam '+e(label.toLowerCase())+' (optioneel)<input data-season-key="summer_'+slot+'_name" maxlength="80" placeholder="Nog in te vullen" value="'+e(s['summer_'+slot+'_name']||'')+'"></label><label>Toernooivorm '+e(label.toLowerCase())+'<select data-season-key="summer_'+slot+'_format">'+[['pending','Nog te bepalen'],['normal','Regulier toernooi'],['team_event','Team Event']].map(([key,title])=>'<option value="'+key+'" '+((s['summer_'+slot+'_format']||'pending')===key?'selected':'')+'>'+title+'</option>').join('')+'</select></label>'+(rules2027?'':check('summer_'+slot+'_double','Dubbele punten '+label.toLowerCase()));
 const periodField='<label>Periodes (rondes : beste resultaten)<input type="text" data-season-key="periods" data-periods="true" placeholder="1-8:6; 9-16:6" value="'+e((s.periods||[]).map(p=>p.rounds.join(',')+':'+p.best).join('; '))+'"><small>Bijvoorbeeld 1-8:6; 9-16:6. Gebruik komma’s voor losse rondes. De twee speciale zomerrondes vallen buiten de periodes.</small></label>';
 let fields='';
 if(globalThis.OPTSCHMockClient){const w=planningWindow(d.year,{[module]:s},module);fields+=group('Speelperiode competitie','<label>Startdatum toernooien<input type="date" data-season-key="play_start_date" required value="'+e(w.start)+'"></label><label>Einddatum toernooien<input type="date" data-season-key="play_end_date" required value="'+e(w.end)+'"></label>','Alle toernooien, inclusief de finale, moeten binnen deze periode vallen. Bestaande kalenderregels blijven gelden.');}
 if(module==='ranking'){
  fields+=group('Seizoen en speelstructuur',num('round_count','Aantal voorrondes',1,70,1,34)+num('cycle_days','Speelcyclus (dagen)',1,14,1,6)+num('best_results_count','Meetellende resultaten algemene stand',1,70,1,22)+check('copy_players','Bestaande spelers en aliassen meenemen',true));
  fields+=group('Periodes en kwalificatie',periodField+check('direct_period_finalists','Periodekampioenen rechtstreeks naar finale'),'De laatste ronde van iedere periode krijgt automatisch dubbele punten. Het aantal periodes volgt uit de ingevulde periode-indeling.');
  fields+=group('Speciale rondes rond de zomerstop',summerSlot('before','Vóór zomerstop')+summerSlot('after','Na zomerstop'),'De laatste cyclusdag vóór en de eerste cyclusdag na de zomerstop zijn gereserveerd.');
  fields+=group('Puntensysteem',arr('bonus_points','Bonuspunten vanaf plaats 1',[15,12,10,8,6,4,3,2,1]),'Reguliere rondes ×1, periodeafsluitingen ×2.');
  fields+=group('Vereffeningen en organisatiekosten',num('buy_in','Buy-in (♤)',0.5,1000,0.25,7.5)+num('final_pot_contribution','Bijdrage finalepot per buy-in (♤)',0,999.75,0.25,2.5)+arr('host_fee_thresholds','Drie deelnemersgrenzen kostenstaffel',[9,18,36])+arr('host_fees','Kostenstaffel (♤): vier bedragen van klein naar groot',[5,6,8,15])+num('team_fee','Team Event-kosten (♤)',0,1000,0.5,15));
  fields+=group('Prijzen periode en eindklassement',num('period_champion_prize','Prijs per periodekampioen (♤)',0,10000,0.01,0)+arr('season_podium_prizes','Eindklassement 1e; 2e; 3e (♤)',[0,0,0]),'Deze prijzen worden vooraf gereserveerd uit de Rankingpot. Bokalen en schalen worden apart als werkelijke kosten geboekt.');
  fields+=group('Afdracht Supercup','<p>De prijsbijdragen worden centraal ingesteld in <a href="'+e(new URL('supercup/#optsch-season-settings',base).href)+'">Supercup · Seizoensinstellingen</a>.</p>'+num('supercup_shipping_cost','Verzendkosten Supercup (♤)',0,10000,0.01,0),'Boek de Supercupbokaal bij de gezamenlijke werkelijke bokaalkosten.');
  fields+=group('Vereffeningssysteem',v.can_create?check('payments_enabled','Vereffeningssysteem voor dit seizoen activeren',false):'<p>Vereffeningssysteem: '+(s.payments_enabled===true?'Actief':'Uitgeschakeld')+'. Alleen de hoofdbeheerder kan dit wijzigen.</p>','Standaard uitgeschakeld. De buy-in, prijzen en inschrijvingen blijven gewoon bestaan.');
  fields+=group('Vereffeningen per speeldag',num('paid_percentage','ITM-percentage',1,100,0.01,15)+num('max_paid_places','Maximum betaalde plaatsen',1,6,1,6)+arr('payout_1','1 betaalde plaats (%)',[100])+arr('payout_2','2 betaalde plaatsen (%)',[65,35])+arr('payout_3','3 betaalde plaatsen (%)',[50,30,20])+arr('payout_4','4 betaalde plaatsen (%)',[45,25,18,12])+arr('payout_5','5 betaalde plaatsen (%)',[40,23,16,12,9])+arr('payout_6','6 betaalde plaatsen (%)',[35,22,16,11,9,7]));
  fields+=group('Finale', (rules2027?'<p>2027: vier gereserveerde periodetickets, 50% van de overige gerechtigden, afronding op negen, vijf reserves en 2.000 extra chips per periodetitel.</p>':'')+num('max_finalists','Maximum finalisten',1,90,1,27)+num('max_waitlist','Aantal reserves',0,90,1,5)+num('base_final_stack','Basisstack',100,100000000,100,20000)+num('total_final_stack','Totale finalestack',1000,100000000,100,1350000)+check('custom_final_payout','Eigen finaleprijspercentages gebruiken')+arr('final_payout_percentages','Finaleprijzen 1 t/m 9 (%)',[22,17,14,12,10,8,7,5.5,4.5]));
 }else if(module==='osc'){
  fields+=group('Inschrijfperiode','<label>Openingsdatum en -tijd (Nederland)<input type="datetime-local" data-season-key="registration_opens_at" value="'+e(s.registration_opens_at||'')+'"></label><label>Sluitingsdatum en -tijd (Nederland)<input type="datetime-local" data-season-key="registration_closes_at" value="'+e(s.registration_closes_at||'')+'"></label>','De inschrijfknop verschijnt pas tijdens de ingestelde periode, nadat het seizoen officieel is gestart. Zonder sluitingsdatum blijft de inschrijving gesloten.');
  fields+=group('Deelname en organisatie','<p style="grid-column:1/-1">De kalender reserveert automatisch het maximale aantal kwalificatie-SNG’s (bij 63 deelnemers: 7). Bij de definitieve loting vallen extra dagen buiten de cyclus zo veel mogelijk vrij.</p>'+num('max_players','Maximum deelnemers',9,63,1,63)+num('buy_in','Buy-in (♤)',0.5,1000,0.5,15)+num('costs','Organisatiekosten (♤)',0,10000,0.01,0));
  fields+=group('Afdracht Supercup','<p>De bijdrage vanuit de OSC-pot wordt centraal ingesteld in <a href="'+e(new URL('supercup/#optsch-season-settings',base).href)+'">Supercup · Seizoensinstellingen</a> en wordt afgetrokken vóór verdeling over de vier fases.</p>');
  fields+=group('Verdeling van de netto vereffening',arr('round_pot_percentages','Voorronde; kwartfinale; halve finale; finale (%)',[25,20,10,45]));
  fields+=group('Vereffeningen per fase',arr('voorronde_payout_percentages','Voorronde SNG: plaats 1–3 (%)',s.preliminary_payout_percentages??[50,30,20])+arr('kwartfinale_payout_percentages','Kwartfinale SNG: plaats 1–3 (%)',s.preliminary_payout_percentages??[50,30,20])+arr('halve_finale_payout_percentages','Halve finale SNG: plaats 1–3 (%)',s.preliminary_payout_percentages??[50,30,20])+arr('final_payout_percentages','Finale: plaats 1–9 (%)',[25,16.5,12.5,10.5,8.5,7.5,7,6.5,6]),'Iedere reeks percentages moet optellen tot 100%.');
 }else{
  const sources=s.qualification_sources||(rules2027?initial.supercup.qualification_sources:null)||v.default_sources||[{key:'ranking',label:'Rankingseizoen'},{key:'osc',label:'OSC'},{key:'ranking_finale',label:'Rankingfinale'}];
  fields+=group('Aangesloten competities',cupSourcesEditor(sources),'Voeg competities toe, pas hun aantal plaatsen en bijdrage aan en bepaal de rangorde.');
  fields+=group('Supercupprijzen',num('first_prize','1e plaats (♤)',0,10000,0.01,0)+num('second_prize','2e plaats (♤)',0,10000,0.01,0),'Samen gelijk aan de prijsbijdragen uit Ranking en OSC. Bokaal en verzending vallen buiten de prijzenpot.');
  fields+=group('Automatische datumkeuze','<p>Voorsteldatum: 7 dagen na de Rankingfinale. Iedere speler vult direct na plaatsing zijn beschikbaarheid in voor de 14 dagen na de Rankingfinale, plus een gewenste starttijd (19:00–21:00 per kwartier). Deadline: derde dag na de Rankingfinale om 23:59. Bij ontbrekende reacties tellen alleen de ontvangen beschikbaarheden mee. De gemiddelde starttijd wordt afgerond op een kwartier; zonder voorkeur geldt 20:00. Bevoegde Supercupbeheerders kunnen een vastgestelde datum op spelersverzoek verplaatsen.</p>','Bij geen gezamenlijke beschikbare datum geldt de voorsteldatum. Herinneringen volgen 36 en 12 uur voor de deadline als een speler nog niet gereageerd heeft.');
 }
 const info=v.draft?'Revisie '+d.revision+' · Bij gewijzigde instellingen vervallen de akkoorden voor deze competitie en de gezamenlijke kalender.':'Nog geen opgeslagen concept. Dit zijn voorstelwaarden; de kalender wordt pas na alle goedkeuringen gegenereerd.';
 const action=v.draft?'<button type="button" data-save-season>Seizoensinstellingen opslaan</button>':v.can_create?'<label>Seizoenjaar<input type="number" id="opt-draft-year" min="2027" max="2100" value="'+e(d.year)+'"></label><button type="button" data-create-season>Concept aanmaken en instellingen opslaan</button>':'<p class="opt-muted">De hoofdbeheerder moet eerst een gezamenlijk concept aanmaken. Daarna kun je deze instellingen opslaan.</p>';
 let approval='';
 if(v.draft){
   try{
    const state=await rpc('optsch_joint_approval_status',{p_year:d.year,p_operation:'settings'});
    const people=(state.required||[]).filter(p=>p.competition===module);
    approval='<section class="opt-settings-section"><h3>Stap 1 · Goedkeuring competitie-instellingen</h3><p class="opt-muted">Beoordeel de opgeslagen instellingen. Alle aangewezen beheerders moeten persoonlijk akkoord geven. Pas na akkoord van alle drie de competities kan de gezamenlijke kalender worden gegenereerd.</p>'+people.map(p=>'<div class="opt-approval-row"><strong>'+e(p.name)+'</strong><span>'+ (p.approved?'✓ Akkoord':'Nog geen akkoord')+'</span>'+(p.my_approval?'<button type="button" data-season-approval="'+(!p.approved)+'">'+(p.approved?'Akkoord intrekken':'Instellingen goedkeuren')+'</button>':'')+'</div>').join('')+'<p class="opt-muted">'+(state.all_approved?'Alle competitie-instellingen goedgekeurd. De gezamenlijke kalender kan worden gegenereerd.':'De gezamenlijke kalender is nog geblokkeerd.')+'</p></section>';
   }catch(err){approval=section('Goedkeuringsstatus','<p>'+e(err.message)+'</p>');}
 }
 return section('Seizoensinstellingen · '+d.year,'<p class="opt-muted">'+e(info)+'</p><div id="opt-season-editor">'+fields+'</div>'+action+approval+'<p><a href="'+e(new URL('season-management/',base).href)+'">Gezamenlijke kalender en goedkeuringen</a></p>');
}
function cupSourceRow(source){
 const core=!source.key.startsWith('extra_');
 return '<div class="opt-review" data-cup-row="'+e(source.key)+'" style="grid-column:1/-1"><div class="opt-season-fields"><label>Competitienaam<input data-cup-name maxlength="80" required value="'+e(source.label)+'" '+(core?'readonly':'')+'></label><label>Spelers die kwalificeren<input data-cup-slots type="number" min="1" max="16" step="1" required value="'+e(source.slots??1)+'"></label><label>Bijdrage Supercup (♤)<input data-cup-contribution type="number" min="0" max="10000" step="0.01" required value="'+e(source.contribution??0)+'"></label></div><div class="opt-actions"><button type="button" data-cup-move="-1">Omhoog</button><button type="button" data-cup-move="1">Omlaag</button>'+(!core?'<button type="button" data-cup-remove>Verwijderen</button>':'')+'</div></div>';
}
function readCupRows(root){
 const rows=[...root.querySelectorAll('[data-cup-row]')];
 if(!rows.length)return null;
 const sources=rows.map(row=>{
  const name=row.querySelector('[data-cup-name]'),slots=row.querySelector('[data-cup-slots]'),amount=row.querySelector('[data-cup-contribution]');
  if(![name,slots,amount].every(x=>x.checkValidity())||!name.value.trim())throw Error('Vul bij elke competitie de naam, plaatsen en bijdrage in.');
  return {key:row.dataset.cupRow,label:name.value.trim(),slots:Number(slots.value),contribution:Number(amount.value)};
 });
 if(new Set(sources.map(x=>x.label.toLowerCase())).size!==sources.length)throw Error('Competitienamen moeten uniek zijn.');
 if(sources.reduce((sum,x)=>sum+x.slots,0)>16)throw Error('Maximaal 16 kwalificatieplaatsen in totaal.');
 const periods=sources.map((x,i)=>x.key.startsWith('ranking_period_')?i:-1).filter(i=>i>=0);
 if(periods.length&&periods[periods.length-1]-periods[0]+1!==periods.length)throw Error('Houd de gelijkwaardige Rankingperiodes bij elkaar in de rangorde.');
 return sources;
}
function updateCupSummary(root){
 const el=root.querySelector('[data-cup-summary]');if(!el)return;
 try{
  const sources=readCupRows(root),slots=sources.reduce((a,x)=>a+x.slots,0),cents=sources.reduce((a,x)=>a+Math.round(x.contribution*100),0);
  const prizeInputs=['first_prize','second_prize'].map(k=>root.querySelector('[data-season-key="'+k+'"]'));
  const prizes=prizeInputs.reduce((a,x)=>a+Math.round((Number(x?.value)||0)*100),0);
  const fmt=n=>new Intl.NumberFormat('nl-NL',{style:'currency',currency:'EUR'}).format(n/100).replace('€','♤');
  el.textContent=slots+' kwalificatieplaatsen · prijzenpot '+fmt(cents)+(prizes!==cents?' · Let op: 1e en 2e prijs tellen op tot '+fmt(prizes)+'. Pas de prijsverdeling aan vóór de officiële seizoensstart.':' · Prijsverdeling sluit aan.');
 }catch(err){el.textContent=err.message;}
}
function cupSourcesEditor(sources){
 const normalized=sources.map(x=>({...x,slots:x.slots??1,contribution:x.contribution??0}));
 return '<div style="grid-column:1/-1"><p>De volgorde bepaalt de voorrang bij dubbele kwalificatie. Een lager gerangschikte competitie behoudt het ticket. Rankingperiodes blijven gelijkwaardig. Maximaal 16 plaatsen in totaal.</p><div data-cup-rows>'+normalized.map(cupSourceRow).join('')+'</div><div class="opt-review"><h4>Competitie toevoegen</h4><div class="opt-season-fields"><label>Competitienaam<input data-cup-new-name maxlength="80" placeholder="Naam nieuwe competitie"></label><label>Aantal kwalificatieplaatsen<input data-cup-new-slots type="number" min="1" max="16" step="1" value="1"></label><label>Totale bijdrage (♤)<input data-cup-new-amount type="number" min="0" max="10000" step="0.01" placeholder="0,00"></label></div><button type="button" data-cup-add>Competitie toevoegen</button></div><p data-cup-summary role="status" aria-live="polite"></p><small>Bij meerdere tickets kwalificeert de top N rechtstreeks. Alleen plaats N+1 is reserve; bij één ticket blijft de 2-stopregel gelden. Een bijdrage is per competitie, niet per speler. De wijzigingen worden pas definitief opgeslagen met Seizoensinstellingen opslaan.</small></div>';
}

function readSeasonFields(root){
    const values={};
    for(const input of root.querySelectorAll('[data-season-key]')){
     if(!input.checkValidity()||(input.type==='number'&&input.value===''))throw new Error('Controleer de ingevulde instellingen.');
     if(input.dataset.cupSources){
      const labels=input.value.split(/\r?\n/).map(x=>x.trim()).filter(Boolean),old=JSON.parse(input.dataset.cupSources);
      if(labels.length<3||labels.length>16||labels.some(x=>x.length>80)||new Set(labels.map(x=>x.toLowerCase())).size!==labels.length||['Rankingseizoen','OSC','Rankingfinale'].some(x=>!labels.includes(x)))throw new Error('Gebruik 3–16 unieke competitienamen en behoud Rankingseizoen, OSC en Rankingfinale.');
      const used=new Set(old.map(x=>x.key));
      values[input.dataset.seasonKey]=labels.map(label=>{
        const existing=old.find(x=>x.label===label);if(existing)return existing;
        const slug=label.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,'_').replace(/^_+|_+$/g,'').slice(0,40)||'competitie';
        let key='extra_'+slug,n=1;while(used.has(key))key='extra_'+slug+'_'+(++n);used.add(key);return {key,label};
      });continue;
     }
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

 if(values.play_start_date&&values.play_end_date&&values.play_start_date>values.play_end_date)throw Error('De einddatum moet op of na de startdatum liggen.');
 const sourceRows=readCupRows(root);if(sourceRows)values.qualification_sources=sourceRows;
 return values;
}
async function load(){
 if(busy||loading)return;
 loading=true;
 message('Instellingen laden…');
 try{
  if(!sb){
    if(!window.supabase?.createClient)throw new Error('De lokale inlogmodule kon niet worden geladen.');
    sb=window.supabase.createClient('https://lnlaqrljtwrxtfsyotnn.supabase.co','sb_publishable_wXilWOoEC4fEBswRNtnWAw_MRQ0AooI',{auth:{autoRefreshToken:false,detectSessionInUrl:false}});
  }
  const {data,error}=await timeout(sb.auth.getSession());if(error)throw error;
  if(!data.session){content.innerHTML='<p>Log eerst in bij <a href="'+e(base.href)+'">OPTSCH</a> om je meldingsvoorkeuren te beheren.</p>';message('');return;}
  if(['optsch.eu','www.optsch.eu'].includes(location.hostname)&&!await globalThis.OPTSCHTerms.require(sb))return;
  const manager=await rpc('optsch_is_module_manager',{p_module:module});
  content.innerHTML=manager?'':'<p>Er zijn geen beheerinstellingen voor jouw account in deze competitie.</p>';
  if(manager){
   if(module==='ohc')content.insertAdjacentHTML('beforeend',section('Toernooibeheer','<a href="#beheer-bestanden" data-close>Open OHC-toernooibeheer</a>'));
   const jobs=[['Seizoensinstellingen',seasonEditor()],['Beheerdersmeldingen',rpc('optsch_notifications_state').then(state=>prefs(state)+rules(state))],['Aliassen',aliases()],['Profielkoppeling',requests()],['Identiteiten',external()]];
   const results=await Promise.allSettled(jobs.map(x=>x[1]));
   for(let i=0;i<results.length;i++){
    const result=results[i];
    content.insertAdjacentHTML('beforeend','<div class="opt-settings-part" data-settings-part="'+(i===0?'season':'general')+'">'+(result.status==='fulfilled'?result.value:section(jobs[i][0],'<p>Kon dit onderdeel niet laden: '+e(result.reason?.message||result.reason)+'</p>'))+'</div>');
   }
   updateCupSummary(panel);
   try{savedSeasonInputs=JSON.stringify(readSeasonFields(panel));}catch{savedSeasonInputs=null;}
   applySettingsMode();
  }
  content.insertAdjacentHTML('beforeend','<p class="opt-muted">Persoonlijke spelersmeldingen en browserpush beheer je via <a href="'+e(new URL('profiel/#meldingsinstellingen',base).href)+'">Mijn spelersprofiel</a>.</p>');
  loaded=true;message('');
 }catch(err){message('Instellingen laden mislukt: '+(err.message||err),true);}finally{loading=false;}
}
function mount(){
 if(document.getElementById('optsch-competition-settings'))return;
 const nav=document.getElementById('optsch-global-nav');
 panel=document.createElement('section');panel.id='optsch-competition-settings';panel.dataset.competition=module;panel.hidden=true;
 panel.innerHTML='<div class="opt-heading"><h2>'+e(names[module])+' · Instellingen</h2><button type="button" data-close>Sluiten</button></div><p class="opt-muted">Gedeelde competitie-instellingen en beheeracties voor '+e(names[module])+'.</p><p id="optsch-settings-status" role="status"></p><button type="button" data-refresh>Vernieuwen</button><div id="optsch-settings-content"></div>';
 const css=document.createElement('link');css.rel='stylesheet';css.href=new URL('competition-settings.css?v=14',base).href;document.head.append(css);
 if(nav)nav.after(panel);else document.body.prepend(panel);
 content=panel.querySelector('#optsch-settings-content');status=panel.querySelector('#optsch-settings-status');
 const toggle=document.createElement('button');toggle.type='button';toggle.hidden=true;toggle.textContent='Beheerinstellingen';toggle.id='optsch-settings-toggle';toggle.setAttribute('aria-controls',panel.id);toggle.setAttribute('aria-expanded','false');
 const seasonToggle=document.createElement('button');seasonToggle.type='button';seasonToggle.id='optsch-season-toggle';seasonToggle.hidden=true;seasonToggle.textContent='Seizoensinstellingen';seasonToggle.setAttribute('aria-controls',panel.id);
 if(nav)nav.lastElementChild.append(seasonToggle,toggle);else panel.before(seasonToggle,toggle);
 function open(mode='general'){if(!authorized)return;settingsMode=mode;panel.hidden=false;toggle.setAttribute('aria-expanded',String(mode==='general'));seasonToggle.setAttribute('aria-expanded',String(mode==='season'));panel.querySelector('h2').textContent=names[module]+' · '+(mode==='season'?'Seizoensinstellingen':'Beheerinstellingen');applySettingsMode();if(!loaded||mode==='season')void load();panel.scrollIntoView({block:'start'});}
 function close(){panel.hidden=true;toggle.setAttribute('aria-expanded','false');seasonToggle.setAttribute('aria-expanded','false');}
 toggle.addEventListener('click',()=>panel.hidden||settingsMode!=='general'?open('general'):close());
 seasonToggle.addEventListener('click',()=>panel.hidden||settingsMode!=='season'?open('season'):close());
 panel.addEventListener('change',async ev=>{const input=ev.target.closest('[data-pref]');if(!input)return;input.disabled=true;try{await rpc('optsch_notification_preference',{p_code:input.dataset.pref,p_enabled:input.checked});message('Voorkeur opgeslagen.');}catch(err){input.checked=!input.checked;message(err.message,true);}finally{input.disabled=false;}});
 panel.addEventListener('input',ev=>{if(ev.target.closest('[data-cup-row]')||['first_prize','second_prize'].includes(ev.target.dataset?.seasonKey))updateCupSummary(panel);});
 panel.addEventListener('click',ev=>{
  const b=ev.target.closest('[data-cup-add],[data-cup-remove],[data-cup-move]');if(!b||busy)return;
  try{
   const container=panel.querySelector('[data-cup-rows]');
   if(b.hasAttribute('data-cup-add')){
    const name=panel.querySelector('[data-cup-new-name]'),slots=panel.querySelector('[data-cup-new-slots]'),amount=panel.querySelector('[data-cup-new-amount]');
    const label=name.value.trim(),n=Number(slots.value),price=Number(amount.value);
    if(!label||!name.checkValidity()||!slots.value||!slots.checkValidity()||!amount.value||!amount.checkValidity())throw Error('Vul naam, aantal spelers en totale bijdrage in (ook als de bijdrage 0 is).');
    const old=readCupRows(panel)||[];
    if(old.some(x=>x.label.toLowerCase()===label.toLowerCase()))throw Error('Deze competitienaam bestaat al.');
    if(old.reduce((a,x)=>a+x.slots,0)+n>16)throw Error('Maximaal 16 kwalificatieplaatsen.');
    const slug=label.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,'_').replace(/^_+|_+$/g,'').slice(0,40)||'competitie';
    const used=new Set(old.map(x=>x.key));let key='extra_'+slug,i=1;while(used.has(key))key='extra_'+slug+'_'+(++i);
    container.insertAdjacentHTML('beforeend',cupSourceRow({key,label,slots:n,contribution:price}));
    name.value='';slots.value='1';amount.value='';message('Competitie toegevoegd aan het menu. Sla de seizoensinstellingen nog op.');
   }else{
    const row=b.closest('[data-cup-row]');
    if(b.hasAttribute('data-cup-remove')){if(!row.dataset.cupRow.startsWith('extra_'))return;if(!confirm('Competitie uit het concept verwijderen?'))return;row.remove();}
    else if(b.dataset.cupMove==='-1'&&row.previousElementSibling)container.insertBefore(row,row.previousElementSibling);
    else if(b.dataset.cupMove==='1'&&row.nextElementSibling)container.insertBefore(row.nextElementSibling,row);
   }
   updateCupSummary(panel);
  }catch(err){message(err.message,true);}
 });
 panel.addEventListener('click',async ev=>{
  const button=ev.target.closest('[data-close],[data-refresh],[data-save],[data-alias],[data-link],[data-verify],[data-save-season],[data-create-season],[data-season-approval]');if(!button)return;
  if(button.hasAttribute('data-close')){close();return;}if(button.hasAttribute('data-refresh')){await load();return;}if(busy)return;
  busy=true;button.disabled=true;
  let refresh=false;
  try{
   if(button.hasAttribute('data-season-approval')){
    if(!seasonDraft)throw new Error('Geen opgeslagen concept.');
    const approve=button.dataset.seasonApproval==='true';
    if(approve&&seasonInputsChanged())throw new Error('Sla de gewijzigde instellingen eerst op voordat je akkoord geeft.');
    await rpc('optsch_decide_joint_season_checked',{p_year:seasonDraft.year,p_operation:'settings',p_competition:module,p_approve:approve,p_revision:seasonDraft.revision});refresh=true;
   }else if(button.hasAttribute('data-create-season')){
    const field=panel.querySelector('#opt-draft-year'),year=Number(field?.value);
    if(!field?.checkValidity()||!Number.isInteger(year))throw new Error('Kies een geldig jaar.');
    if(!confirm('Een nieuw gezamenlijk concept voor '+year+' aanmaken? Er worden nog geen competities gestart.'))return;
    const values=readSeasonFields(panel);
    const {draftSettings}=await import(new URL('season-management/calendar.mjs?v=osc-reservations1',base).href);
    const settings=draftSettings(year),calendar=[];
    for(const k of ['play_start_date','play_end_date'])if(values[k]&&values[k].slice(0,4)!==String(year))values[k]=settings[module][k];
    const created=await rpc('optsch_save_joint_plan_checked',{p_year:year,p_settings:settings,p_calendar:calendar,p_revision:null});
    seasonDraft={year,revision:created.revision,settings:settings[module]};
    try{
      const result=await rpc('optsch_save_competition_season_draft',{p_year:year,p_competition:module,p_revision:created.revision,p_settings:values});
      refresh=true;
      if(result.calendar_needs_review)alert('Concept en instellingen opgeslagen. Laat eerst de gewijzigde competitie-instellingen goedkeuren.');
    }catch(err){
      const create=panel.querySelector('[data-create-season]');if(create){create.removeAttribute('data-create-season');create.setAttribute('data-save-season','');create.textContent='Seizoensinstellingen opslaan';}
      const yearField=panel.querySelector('#opt-draft-year');if(yearField)yearField.disabled=true;
      throw new Error('Concept aangemaakt, maar de aangepaste instellingen konden niet worden opgeslagen: '+err.message);
    }
   }else if(button.hasAttribute('data-save-season')){
    if(!seasonDraft)throw new Error('Geen open conceptseizoen.');
    const values=readSeasonFields(panel);
    const result=await rpc('optsch_save_competition_season_draft',{p_year:seasonDraft.year,p_competition:module,p_revision:seasonDraft.revision,p_settings:values});
    refresh=true;message(result.calendar_needs_review?'Opgeslagen. Laat de competitie-instellingen opnieuw goedkeuren.':'Seizoensinstellingen opgeslagen.');
    if(result.calendar_needs_review)alert('Instellingen opgeslagen. Laat de gewijzigde instellingen eerst goedkeuren.');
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
   if(uid!==lastUser){lastUser=uid;authorized=false;loaded=false;toggle.hidden=true;seasonToggle.hidden=true;close();content.textContent='';}
   const termsOk=uid&&(!['optsch.eu','www.optsch.eu'].includes(location.hostname)||Boolean(await globalThis.OPTSCHTerms.accepted(sb))&&Boolean(await globalThis.OPTSCHPrivacyStatement?.acknowledged(sb)));
   const manager=termsOk?await rpc('optsch_is_module_manager',{p_module:module}):false;
   if(generation!==authGeneration)return;
   authorized=manager===true;toggle.hidden=!authorized;seasonToggle.hidden=!authorized;
   if(!authorized){loaded=false;close();content.textContent='';}
   else if(location.hash==='#optsch-season-settings')open('season');else if(location.hash==='#optsch-competition-settings')open('general');
  }catch(err){if(generation===authGeneration){authorized=false;toggle.hidden=true;seasonToggle.hidden=true;close();console.warn('Competitiebeheerrechten controleren mislukt',err.message);}}
 }
 void checkManager();
 if(sb)sb.auth.onAuthStateChange(()=>{setTimeout(()=>void checkManager(),0);});
 window.addEventListener('hashchange',()=>{if(location.hash==='#optsch-season-settings')open('season');else if(location.hash==='#optsch-competition-settings')open('general');});
}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',mount,{once:true});else mount();
})();
