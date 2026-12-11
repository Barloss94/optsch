'use strict';
const API='https://lnlaqrljtwrxtfsyotnn.supabase.co',KEY='sb_publishable_wXilWOoEC4fEBswRNtnWAw_MRQ0AooI';
const $=id=>document.getElementById(id);
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const base=new URL('../',location.href);
const groupNames={player:'Spelersmeldingen',general:'Algemeen beheer',ranking:'Rankingbeheer',osc:'OSC-beheer',ohc:'OHC-beheer',supercup:'Supercupbeheer',season:'Seizoensbeheer',head:'Technisch beheer'};
const hints={admin_ranking_missing:'uur na speeldatum',admin_finale_deadline:'uur na deadline',admin_osc_draw_due:'uur vóór geplande speeldatum',admin_osc_missing:'uur na speeldatum',admin_ohc_missing:'uur na deadline',admin_supercup_date_due:'uur nadat alle deelnemers bekend zijn'};
let db,session,state,reg,loading=false;
let supported='serviceWorker' in navigator&&'PushManager' in window&&'Notification' in window;
async function rpc(name,args={}){const {data,error}=await db.rpc(name,args);if(error)throw error;return data;}
function feedback(message,error=false){$('feedback').hidden=!message;$('feedback').textContent=message||'';$('feedback').classList.toggle('error',error);}
const endpointMarker='optsch-push-account';
function keyBytes(key){const v=atob(key.replace(/-/g,'+').replace(/_/g,'/')+'='.repeat((4-key.length%4)%4));return Uint8Array.from(v,c=>c.charCodeAt(0));}
function link(path){const url=new URL(String(path||'').replace(/^\/+/,''),base);return url.origin===base.origin&&url.pathname.startsWith(base.pathname)?url.href:base.href;}
async function updateDevice(){
 let text='Niet ondersteund',registered=false,sub=null;
 if(supported&&reg){
  sub=await reg.pushManager.getSubscription();
  registered=!!sub&&localStorage.getItem(endpointMarker)===session.user.id&&Notification.permission==='granted';
  text=registered?'Ingeschakeld':Notification.permission==='denied'?'Geblokkeerd door browser':'Uitgeschakeld';
  if(!state.public_key)text='Verzenddienst wordt voorbereid';
 }
 $('device-state').textContent=text;
 $('enable-push').disabled=!supported||!reg||!state.public_key||registered||Notification.permission==='denied';
 $('disable-push').disabled=!sub;
 $('test-push').disabled=!registered;
 if(!supported)$('device-hint').textContent='Browserpush is hier niet beschikbaar. Op iPhone/iPad open je de OPTSCH-webapp vanaf het beginscherm; probeer anders een ondersteunde browser.';
 else if(Notification.permission==='denied')$('device-hint').textContent='Sta meldingen voor deze website toe in de browserinstellingen en open deze pagina opnieuw.';
}
function render(){
 $('unread').textContent=state.unread?'('+state.unread+' ongelezen)':'';
 $('inbox').innerHTML=state.inbox.length?state.inbox.map(n=>'<article class="notice-item '+(n.read_at?'':'unread')+'"><span class="type">'+(n.action_required?'Actie vereist':'Melding')+' · '+esc(new Date(n.created_at).toLocaleString('nl-NL'))+'</span><h3>'+esc(n.title)+'</h3><p>'+esc(n.body)+'</p><div class="actions"><a href="'+esc(link(n.path))+'" data-open="'+esc(n.event_key)+'">Bekijken</a>'+(!n.read_at?'<button class="secondary" type="button" data-read="'+esc(n.event_key)+'">Gelezen</button>':'')+'</div></article>').join(''):'<p class="empty">Geen meldingen.</p>';
 const groups=Object.groupBy?Object.groupBy(state.categories,c=>c.scope):state.categories.reduce((o,c)=>{(o[c.scope]||=[]).push(c);return o;},{});
 $('preferences').innerHTML=Object.entries(groups).map(([scope,items])=>'<section class="notification-group"><h3>'+esc(groupNames[scope]||scope)+'</h3>'+items.map(c=>'<label class="setting"><span>'+esc(c.label)+'</span><input type="checkbox" data-pref="'+esc(c.code)+'" '+(c.enabled?'checked':'')+'></label>').join('')+'</section>').join('');
 $('reminder-panel').hidden=!state.reminders.length;
 $('reminders').innerHTML=state.reminders.map(r=>'<div class="reminder-row" data-rule="'+esc(r.code)+'"><strong>'+esc(r.label)+'</strong><label>'+esc(hints[r.code]||'uur')+'<input type="number" min="0" max="720" step="1" value="'+r.hours+'"></label><label class="setting"><input type="checkbox" '+(r.enabled?'checked':'')+'>Actief</label><button class="secondary" type="button" data-save-rule>Opslaan</button></div>').join('');
 $('announcement-panel').hidden=!state.can_announce;
}
async function load({renderSettings=true}={}){
 if(loading)return;loading=true;
 try{state=await rpc('optsch_notifications_state');if(renderSettings)render();else{
 // Refresh unread inbox only without replacing unsaved reminder edits.
 const oldPrefs=$('preferences').innerHTML,oldRules=$('reminders').innerHTML;
 const fields=[...$('reminders').querySelectorAll('input')].map(e=>({value:e.value,checked:e.checked}));render();
 $('preferences').innerHTML=oldPrefs;$('reminders').innerHTML=oldRules;
 [...$('reminders').querySelectorAll('input')].forEach((e,i)=>{if(fields[i]){e.value=fields[i].value;e.checked=fields[i].checked;}});
 }
 await updateDevice();$('status').textContent='';$('workspace').hidden=false;
 }finally{loading=false;}
}
async function enable(){
 if(!supported||!reg||!state.public_key)return;
 const permission=await Notification.requestPermission();
 if(permission!=='granted'){await updateDevice();throw new Error('Geen toestemming voor browsermeldingen.');}
 let subscription=await reg.pushManager.getSubscription();
 if(!subscription)subscription=await reg.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:keyBytes(state.public_key)});
 await rpc('optsch_notification_subscribe',{p_subscription:subscription.toJSON()});
 localStorage.setItem(endpointMarker,session.user.id);await updateDevice();feedback('Pushmeldingen zijn ingeschakeld op dit apparaat.');
}
async function disable(){
 const subscription=await reg?.pushManager.getSubscription();
 if(subscription){await rpc('optsch_notification_unsubscribe',{p_endpoint:subscription.endpoint});await subscription.unsubscribe();}
 localStorage.removeItem(endpointMarker);await updateDevice();feedback('Pushmeldingen zijn uitgeschakeld op dit apparaat.');
}
function handle(button,fn){button.addEventListener('click',async()=>{button.disabled=true;try{await fn();}catch(e){feedback(e.message||String(e),true);}finally{button.disabled=false;try{await updateDevice();}catch{}}});}
async function init(){
 if(!window.supabase?.createClient){$('status').textContent='Inlogmodule niet beschikbaar.';return;}
 db=window.supabase.createClient(API,KEY);
 const {data,error}=await db.auth.getSession();if(error)throw error;session=data.session;
 if(!session){$('status').textContent='Log eerst in via het OPTSCH-overzicht.';return;}
 if(supported)try{await navigator.serviceWorker.register(new URL('sw.js',base).href,{scope:base.pathname});reg=await navigator.serviceWorker.ready;}catch(e){supported=false;feedback('Service worker niet beschikbaar: '+e.message,true);}
 await load();
 handle($('enable-push'),enable);handle($('disable-push'),disable);
 handle($('test-push'),async()=>{await rpc('optsch_notification_test');feedback('Testmelding in de wachtrij. De verzenddienst controleert iedere minuut.');await load();});
 handle($('refresh'),()=>load());
 handle($('read-all'),async()=>{await rpc('optsch_notification_read');await load();});
 $('inbox').addEventListener('click',async e=>{const target=e.target.closest('[data-read],[data-open]');if(!target)return;const dest=target.dataset.open?target.href:null;if(dest)e.preventDefault();try{await rpc('optsch_notification_read',{p_event_key:target.dataset.read||target.dataset.open});if(dest){location.href=dest;return;}await load();}catch(err){feedback(err.message,true);if(dest)location.href=dest;}});
 $('preferences').addEventListener('change',async e=>{const input=e.target.closest('[data-pref]');if(!input)return;input.disabled=true;try{await rpc('optsch_notification_preference',{p_code:input.dataset.pref,p_enabled:input.checked});feedback('Meldingsvoorkeur opgeslagen.');}catch(err){input.checked=!input.checked;feedback(err.message,true);}finally{input.disabled=false;}});
 $('reminders').addEventListener('click',async e=>{const button=e.target.closest('[data-save-rule]');if(!button)return;const row=button.closest('[data-rule]'),hours=row.querySelector('input[type=number]'),enabled=row.querySelector('input[type=checkbox]');if(hours.value===''||!hours.checkValidity()){feedback('Kies een heel aantal uren tussen 0 en 720.',true);return;}button.disabled=true;try{await rpc('optsch_notification_reminder',{p_code:row.dataset.rule,p_hours:Number(hours.value),p_enabled:enabled.checked});feedback('Gedeelde herinneringstermijn opgeslagen.');}catch(err){feedback(err.message,true);}finally{button.disabled=false;}});
 $('announcement-form').addEventListener('submit',async e=>{e.preventDefault();const form=e.currentTarget,button=form.querySelector('button'),v=new FormData(form);if(!confirm('Deze algemene aankondiging naar alle goedgekeurde OPTSCH-spelers versturen?'))return;button.disabled=true;try{await rpc('optsch_notification_announce',{p_title:v.get('title'),p_body:v.get('body'),p_path:v.get('path'),p_request_id:crypto.randomUUID()});form.reset();feedback('Aankondiging gepubliceerd.');await load();}catch(err){feedback(err.message,true);}finally{button.disabled=false;}});
 db.auth.onAuthStateChange((event)=>{if(event==='SIGNED_OUT')location.href=base.href;});
 setInterval(()=>{if(!document.hidden&&!document.activeElement?.matches('input,textarea,select'))void load().catch(e=>feedback(e.message,true));},60000);
}
document.addEventListener('DOMContentLoaded',()=>void init().catch(e=>{$('status').textContent='Meldingen laden mislukt: '+(e.message||e);}));
