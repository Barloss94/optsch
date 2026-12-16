(function(global){
"use strict";
const names={ranking:'Ranking',osc:'OSC',ohc:'OHC',supercup:'Supercup',cashgame:'C-game'};
const statuses={cancelled:'Vervallen door indeling'};
const validMonth=m=>/^\d{4}-(0[1-9]|1[0-2])$/.test(String(m||''))&&+m.slice(0,4)>=2020&&+m.slice(0,4)<=2100;
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function monthDays(month){
 if(!validMonth(month))return [];
 const [y,m]=month.split('-').map(Number),first=new Date(Date.UTC(y,m-1,1,12)),offset=(first.getUTCDay()+6)%7,days=new Date(Date.UTC(y,m,0,12)).getUTCDate();
 return Array.from({length:Math.ceil((offset+days)/7)*7},(_,i)=>{const d=new Date(Date.UTC(y,m-1,1-offset+i,12));return {date:d.toISOString().slice(0,10),day:d.getUTCDate(),current:d.getUTCMonth()===m-1};});
}
function monthStep(month,delta){const [y,m]=month.split('-').map(Number);return new Date(Date.UTC(y,m-1+delta,1,12)).toISOString().slice(0,7);}
function statusKind(status){return status==='Vervallen door indeling'||status==='Geannuleerd'?'cancelled':status==='Gespeeld'?'played':['Gereserveerd','Voorlopig','Voorlopig ingedeeld','Voorstel','Voorgestelde datum'].includes(status)?'provisional':'scheduled';}
function filterEntries(entries,filter,month){return entries.filter(x=>x.date?.startsWith(month)&&(filter==='all'||x.competition===filter)).sort((a,b)=>a.date.localeCompare(b.date)||String(a.time||'99:99').localeCompare(String(b.time||'99:99'))||a.label.localeCompare(b.label));}
function dateGroups(entries){const map=new Map();for(const x of entries){if(!map.has(x.date))map.set(x.date,[]);map.get(x.date).push(x);}return map;}
function today(){return new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Amsterdam',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());}
function monthName(m){const d=new Date(m+'-01T12:00:00Z');const t=new Intl.DateTimeFormat('nl-NL',{month:'long',year:'numeric',timeZone:'UTC'}).format(d);return t[0].toUpperCase()+t.slice(1);}
function dateName(d){return new Intl.DateTimeFormat('nl-NL',{weekday:'long',day:'numeric',month:'long',year:'numeric',timeZone:'UTC'}).format(new Date(d+'T12:00:00Z'));}
if(typeof module!=='undefined'&&module.exports){module.exports={monthDays,monthStep,statusKind,filterEntries,dateGroups,validMonth};return;}
if(!global.document||global.__optschPlayCalendar)return;
global.__optschPlayCalendar=true;
const script=document.currentScript,scope=script?.dataset?.competition||'all',base=new URL('./',script?.src||location.href);
const rootScope=scope==='all';
let root,toggle,sb,uid=null,month=today().slice(0,7),selected=today(),filter='all',entries=[],cashAllowed=false,loaded=false,busy=false,generation=0,authGeneration=0,opened=false,errorMessage='',lastLoad=0;
function mount(){
 if(rootScope){root=document.getElementById('optsch-play-calendar');if(!root)return;}
 else{
  const nav=document.getElementById('optsch-global-nav');if(!nav)return;
  root=document.createElement('section');root.id='optsch-play-calendar';root.hidden=true;nav.after(root);
  toggle=document.createElement('button');toggle.type='button';toggle.className='optsch-calendar-nav-button';toggle.textContent='Kalender';toggle.hidden=true;toggle.setAttribute('aria-controls',root.id);toggle.setAttribute('aria-expanded','false');
  (nav.querySelector('.optsch-nav-right')||nav).append(toggle);
  toggle.addEventListener('click',()=>{opened=!opened;root.hidden=!opened;toggle.setAttribute('aria-expanded',String(opened));if(opened){render();void load();root.scrollIntoView({block:'start'});}});
 }
 root.classList.add('optsch-play-calendar');root.dataset.scope=scope;
 const css=document.createElement('link');css.rel='stylesheet';css.href=new URL('play-calendar.css?v=2',base).href;document.head.append(css);
 root.addEventListener('click',onClick);root.addEventListener('change',ev=>{if(ev.target.matches('[data-calendar-month]'))changeMonth(ev.target.value);});
 render();
}
function card(x){
 const kind=statusKind(x.status),label=names[x.competition]||x.competition;
 return '<article class="opc-match '+kind+'" data-comp="'+esc(x.competition)+'"><div class="opc-time"><strong>'+esc(x.time||'—')+'</strong><span>'+(x.time?'uur':'Tijd volgt')+'</span></div><div class="opc-match-info"><span class="opc-comp">'+esc(label)+'</span><strong>'+esc(x.label)+'</strong>'+(x.detail?'<small>'+esc(x.detail)+'</small>':'')+'</div><span class="opc-status">'+esc(x.status)+'</span></article>';
}
function render(){
 if(!root)return;
 if(rootScope&&!opened){
  const upcoming=entries.filter(x=>x.date>=today()&&statusKind(x.status)!=='cancelled').sort((a,b)=>a.date.localeCompare(b.date)||String(a.time||'99:99').localeCompare(String(b.time||'99:99'))).slice(0,3);
  root.innerHTML='<div class="opc-panel opc-compact"><div class="opc-heading"><h3>Aankomende toernooien</h3><button type="button" data-calendar-open aria-expanded="false">Bekijk kalender</button></div>'+upcoming.map(x=>'<div class="opc-preview-row"><span>'+esc(dateName(x.date))+'</span><strong>'+esc(names[x.competition]||x.competition)+' · '+esc(x.label)+'</strong><small>'+esc(x.status)+'</small></div>').join('')+(!upcoming.length?'<p class="opc-intro">'+esc(busy?'Kalender laden…':errorMessage||'Geen aankomende toernooien deze maand.')+'</p>':'')+'</div>';
  return;
 }
 const rows=filterEntries(entries,filter,month),grouped=dateGroups(rows),dayRows=grouped.get(selected)||[];
 const available=['ranking','osc','ohc','supercup',...(cashAllowed?['cashgame']:[])];
 const filters=rootScope?'<div class="opc-filters" role="group" aria-label="Competities filteren">'+['all',...available].map(k=>'<button type="button" data-calendar-filter="'+k+'" aria-pressed="'+(k===filter)+'"'+(k==='all'?'':' data-comp="'+k+'"')+'>'+esc(k==='all'?'Alle competities':names[k])+'</button>').join('')+'</div>':'';
 const cells=monthDays(month).map(c=>{
  const events=grouped.get(c.date)||[],live=events.filter(x=>statusKind(x.status)!=='cancelled'),canceled=events.length-live.length;
  const chips=Array.from(new Set(events.map(x=>x.competition))).map(k=>'<span class="opc-mini" data-comp="'+esc(k)+'">'+esc(names[k]||k)+'</span>').join('');
  return '<button type="button" class="opc-cell'+(!c.current?' outside':'')+(events.length?' has-events':'')+(c.date===selected?' selected':'')+(c.date===today()?' today':'')+(!live.length&&canceled?' only-canceled':'')+'" data-calendar-day="'+c.date+'" aria-pressed="'+(c.date===selected)+'" aria-label="'+esc(dateName(c.date)+': '+live.length+' toernooien, '+canceled+' vervallen')+'"><span class="opc-daynum">'+c.day+'</span>'+(live.length?'<span class="opc-count">'+live.length+(live.length===1?' event':' events')+'</span>':'')+(canceled?'<span class="opc-cancel-count">'+canceled+' vervallen</span>':'')+chips+'</button>';
 }).join('');
 const chosen=selected&&selected.startsWith(month)?'<section class="opc-selected"><h3>'+esc(dateName(selected))+'</h3>'+(dayRows.length?dayRows.map(card).join(''):'<p>Geen speeldagen op deze datum.</p>')+'</section>':'';
 const agenda=grouped.size?[...grouped].map(([d,matches])=>'<section class="opc-agenda-day"><div class="opc-day-title"><h3>'+esc(dateName(d))+'</h3><span>'+matches.length+' items</span></div>'+matches.map(card).join('')+'</section>').join(''):'<p class="opc-empty">'+(busy?'Kalender laden…':errorMessage?'Geen kalendergegevens geladen.': 'Geen speeldagen in deze maand.')+'</p>';
 root.innerHTML='<div class="opc-panel"><div class="opc-heading"><h2>'+esc(rootScope?'Centrale speelkalender':names[scope]+' · Speelkalender')+'</h2>'+('<button type="button" data-calendar-close>Sluiten</button>')+'</div><p class="opc-intro">Bekijk de speeldagen per maand. Gereserveerde en vervallen OSC-dagen blijven herkenbaar op hun oorspronkelijke datum.</p>'+filters+
 '<div class="opc-toolbar"><button type="button" data-calendar-step="-1" aria-label="Vorige maand"'+(!validMonth(monthStep(month,-1))?' disabled':'')+'>‹</button><h3>'+esc(monthName(month))+'</h3><button type="button" data-calendar-step="1" aria-label="Volgende maand"'+(!validMonth(monthStep(month,1))?' disabled':'')+'>›</button><label>Maand kiezen <input data-calendar-month type="month" min="2020-01" max="2100-12" value="'+month+'"></label><button type="button" data-calendar-today>Vandaag</button><button type="button" data-calendar-refresh'+(busy?' disabled':'')+'>Vernieuwen</button></div>'+
 '<div class="opc-feedback" role="status">'+esc(errorMessage||(busy?'Kalender laden…':''))+'</div><div class="opc-weekdays">'+['Ma','Di','Wo','Do','Vr','Za','Zo'].map(x=>'<span>'+x+'</span>').join('')+'</div><div class="opc-grid" role="group" aria-label="'+esc(monthName(month))+'">'+cells+'</div><div class="opc-legend"><span>● Gepland / definitief</span><span class="provisional">● Voorlopig / voorgesteld / gereserveerd</span><span class="played">● Gespeeld</span><span class="cancelled">● Vervallen door indeling</span></div>'+chosen+'</div><div class="opc-panel"><div class="opc-heading"><h2>Speeldagen per datum</h2><span>'+rows.length+' items</span></div>'+agenda+'</div>';
}
function changeMonth(m){if(!validMonth(m)||m===month)return;month=m;selected='';entries=[];loaded=false;render();void load();}
function onClick(ev){
 const b=ev.target.closest('button');if(!b)return;
 if(b.hasAttribute('data-calendar-open')){opened=true;render();void load();return;}
 if(b.hasAttribute('data-calendar-close')){opened=false;if(rootScope){month=today().slice(0,7);selected=today();entries=[];loaded=false;render();void load();root.querySelector('[data-calendar-open]')?.focus();return;}root.hidden=true;toggle?.setAttribute('aria-expanded','false');toggle?.focus();return;}
 if(b.hasAttribute('data-calendar-step'))return changeMonth(monthStep(month,+b.dataset.calendarStep));
 if(b.hasAttribute('data-calendar-today')){const t=today();if(month!==t.slice(0,7)){changeMonth(t.slice(0,7));}selected=t;render();return;}
 if(b.hasAttribute('data-calendar-day')){const d=b.dataset.calendarDay;if(!d.startsWith(month))changeMonth(d.slice(0,7));selected=d;render();return;}
 if(b.hasAttribute('data-calendar-filter')){filter=b.dataset.calendarFilter;render();return;}
 if(b.hasAttribute('data-calendar-refresh'))void load();
}
async function load(){
 if(!uid||(!opened&&!rootScope)||!root)return;
 const ticket=++generation,wanted=month,user=uid;busy=true;errorMessage='';render();
 try{
  const {data,error}=await sb.rpc('optsch_play_calendar',{p_month:wanted+'-01',p_competition:scope});
  if(ticket!==generation||user!==uid||wanted!==month)return;
  if(error)throw error;
  entries=Array.isArray(data?.entries)?data.entries:[];cashAllowed=data?.cashgame===true;loaded=true;lastLoad=Date.now();
  if(filter==='cashgame'&&!cashAllowed)filter='all';
  if(!selected){selected=entries.find(x=>x.date>=today())?.date||entries[0]?.date||'';}
 }catch(err){if(ticket===generation){entries=[];cashAllowed=false;filter='all';errorMessage='Kalender laden mislukt: '+(err.message||'Onbekende fout');}}
 finally{if(ticket===generation){busy=false;render();}}
}
function clear(){generation++;uid=null;entries=[];cashAllowed=false;loaded=false;busy=false;filter='all';errorMessage='';root.hidden=true;if(toggle){toggle.hidden=true;toggle.setAttribute('aria-expanded','false');opened=false;}render();}
async function refreshAuth(){
 const check=++authGeneration;
 try{
  if(!global.supabase?.createClient)return;
  if(!sb){sb=global.supabase.createClient('https://lnlaqrljtwrxtfsyotnn.supabase.co','sb_publishable_wXilWOoEC4fEBswRNtnWAw_MRQ0AooI',{auth:{autoRefreshToken:false,detectSessionInUrl:false}});sb.auth.onAuthStateChange((event)=>{if(event==='SIGNED_OUT')clear();setTimeout(()=>void refreshAuth(),0);});}
  const {data,error}=await sb.auth.getSession();if(check!==authGeneration)return;if(error)throw error;
  const user=data?.session?.user?.id;if(!user){clear();return;}
  if(uid&&uid!==user)clear();
  const {data:approved,error:ae}=await sb.rpc('optsch_is_approved_user');if(check!==authGeneration)return;if(ae||approved!==true){clear();return;}
  if(['optsch.eu','www.optsch.eu'].includes(location.hostname)){
   const terms=await global.OPTSCHTerms?.accepted(sb),privacy=await global.OPTSCHPrivacyStatement?.acknowledged(sb);
   if(check!==authGeneration)return;if(!terms||!privacy){clear();return;}
  }
  uid=user;if(toggle)toggle.hidden=false;root.hidden=!(opened||rootScope);
  if((opened||rootScope)&&(!loaded||Date.now()-lastLoad>60000)&&!busy)void load();
 }catch(err){if(check===authGeneration){clear();console.warn('Kalendertoegang controleren mislukt',err.message);}}
}
function start(){mount();if(!root)return;void refreshAuth();global.addEventListener('storage',()=>void refreshAuth());document.addEventListener('visibilitychange',()=>{if(!document.hidden)void refreshAuth();});setInterval(()=>{if(!document.hidden)void refreshAuth();},15000);}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',start,{once:true});else start();
})(typeof window==='undefined'?globalThis:window);
