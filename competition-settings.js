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
   const results=await Promise.allSettled([aliases(),requests(),external()]);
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
  const button=ev.target.closest('[data-close],[data-refresh],[data-save],[data-alias],[data-link],[data-verify]');if(!button)return;
  if(button.hasAttribute('data-close')){close();return;}if(button.hasAttribute('data-refresh')){await load();return;}if(busy)return;
  busy=true;button.disabled=true;
  let refresh=false;
  try{
   if(button.hasAttribute('data-save')){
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
