'use strict';
const API='https://lnlaqrljtwrxtfsyotnn.supabase.co';
const KEY='sb_publishable_wXilWOoEC4fEBswRNtnWAw_MRQ0AooI';
const $=id=>document.getElementById(id);
const esc=value=>String(value??'').replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
let sb,canGeneral=false,canOhc=false,canAlias=false,choices=[],busy=false;
function status(message,error=false){
 const el=$('message');el.hidden=!message;el.textContent=message||'';
 el.classList.toggle('error',error);
}
const timeout=p=>{
 let handle;
 return Promise.race([
   Promise.resolve(p),
   new Promise((_,reject)=>{handle=setTimeout(()=>reject(new Error('De server reageert niet. Vernieuw de pagina.')),17000);})
 ]).finally(()=>clearTimeout(handle));
};
async function rpc(name,args={}){
 const {data,error}=await timeout(sb.rpc(name,args));
 if(error)throw error;
 return data;
}
function optionList(selected='',allowAccounts=false,suggested=null){
 const results=choices.filter(p=>p.name!=='Cashgame-deelnemer'&&(allowAccounts||!p.has_account));
 if(suggested?.id===selected&&!results.some(p=>p.id===selected))results.unshift(suggested);
 return '<option value="">Selecteer het gecontroleerde spelersprofiel…</option>'+
   results.map(p=>{

     const sources=(p.sources||[]).length?' · '+p.sources.filter(s=>s!=='cashgame').join(', '):'';
     return '<option value="'+esc(p.id)+'"'+(selected===p.id?' selected':'')+'>'+
       esc(p.name+sources)+'</option>';
   }).join('');
}
function registrationMatchHint(record){
 switch(record.pokerrrr2_match){
  case 'matched':return 'Voorgesteld op basis van het Pokerrrr2-ID. Controleer het profiel vóór je bevestigt.';
  case 'ambiguous':return 'Dit ID komt bij meerdere spelers voor. Controleer welk profiel bij de aanvraag hoort.';
  case 'unavailable':return 'Het gevonden profiel is niet beschikbaar voor koppeling. Controleer de aanvraag.';
  case 'unknown':return 'Geen speler gevonden met dit Pokerrrr2-ID.';
  default:return '';
 }
}
async function loadChoices(){
 choices=await rpc('optsch_player_link_choices',{p_search:$('search-player').value.trim()||null});
}
async function loadAccounts(){
 if(!canGeneral)return;
 const [rows,pending]=await Promise.all([rpc('optsch_unlinked_registered_accounts'),rpc('optsch_pending_verified_guests')]);
 const pendingIds=new Set(pending.map(p=>p.id));
 const el=$('account-rows');
 el.innerHTML=rows.length?rows.map(record=>{
  const suggestion=record.suggested_player;
  const hint=registrationMatchHint(record);
  return (
   '<article class="request-row" data-account="'+esc(record.id)+'">'+
   '<strong>'+esc(record.name||record.email)+'</strong>'+
   '<p class="muted tiny">'+esc(record.email||'')+' · '+esc(record.role==='viewer'?'Gast (wacht op akkoord)':'Speler (nog niet gekoppeld)')+'</p>'+
   (record.pokerrrr2_id?'<p class="muted tiny">Opgegeven Pokerrrr2-ID: '+esc(record.pokerrrr2_id)+'</p>':'')+
   (hint?'<p class="muted tiny">'+esc(hint)+'</p>':'')+
   '<label>Bijbehorend OPTSCH-profiel<select class="player-select">'+optionList(suggestion?.id,false,suggestion)+'</select></label>'+
   '<div class="actions"><button type="button" class="secondary" data-link-account="'+esc(record.id)+'" '+
   'data-approve="'+(record.role==='viewer'?'true':'false')+'">'+
   (record.role==='viewer'?'Koppelen en gast goedkeuren':'Aan bestaande speler koppelen')+
   '</button>'+(record.role==='viewer'&&pendingIds.has(record.id)?'<button type="button" class="secondary" style="border-color:#e08b8b;color:#ef9999" data-reject-account="'+esc(record.id)+'">Weigeren</button>':'')+'</div></article>'
  );
 }).join(''):'<p class="empty">Er zijn geen websiteaccounts zonder centraal spelersprofiel.</p>';
}
async function loadExternal(source){
 const el=$('ohc-rows');
 const entries=await rpc('optsch_external_identity_candidates',{p_source:source});
 el.innerHTML=entries.length?entries.map(e=>
   '<article class="request-row" data-external="'+esc(e.source_ref)+'" data-source="'+source+'">'+
   '<strong>'+esc(e.name)+'</strong>'+
   '<p class="muted tiny">Automatische registratie: '+esc(e.method)+' · controleer vóór bevestiging.</p>'+
   '<label>Juiste centrale OPTSCH-speler<select class="player-select">'+
    optionList(e.suggested_player_id,true)+
   '</select></label><div class="actions">'+
   '<button type="button" class="secondary" data-verify="'+source+'">Identiteit bevestigen</button>'+
   '</div></article>'
 ).join(''):'<p class="empty">Alle huidige '+'OHC'+'-identiteiten zijn gecontroleerd.</p>';
}
const aliasLabels={ranking:'Ranking',osc:'OSC',ohc:'OHC'};
let registerRows=[];
function filterRegister(rows,search='',source='',account=''){
 const normalize=value=>String(value??'').trim().toLocaleLowerCase('nl-NL').normalize('NFD').replace(/\p{Diacritic}/gu,'');
 const query=normalize(search);
 return rows.filter(p=>(!query||[p.name,...(p.accounts||[]).flatMap(a=>[a.name,a.email])].some(value=>normalize(value).includes(query)))&&(!source||p.sources.includes(source))&&(!account||p.has_account===(account==='yes')));
}
function renderAccountDetails(p){
 if(!p.has_account)return '';
 const accounts=Array.isArray(p.accounts)?p.accounts:[];
 return accounts.length?accounts.map(a=>'<div class="muted tiny" style="overflow-wrap:anywhere"><strong>Websiteaccount:</strong> '+esc(a.name||'Naam niet ingevuld')+(a.email?' · '+esc(a.email):' · Geen e-mailadres beschikbaar')+'</div>').join(''):'<p class="muted tiny">Accountgegevens niet beschikbaar.</p>';
}
function renderRegister(){
 const rows=filterRegister(registerRows,$('register-search').value,$('register-source').value,$('register-account').value);
 const linked=registerRows.filter(p=>p.has_account).length;
 $('register-total').textContent='('+registerRows.length+')';
 $('register-summary').textContent=rows.length+' van '+registerRows.length+' spelers · '+linked+' met account · '+(registerRows.length-linked)+' zonder account';
 $('register-rows').innerHTML=rows.length?rows.map(p=>'<article class="request-row"><strong>'+esc(p.name)+'</strong><p class="muted tiny">'+esc(p.sources.map(s=>aliasLabels[s]||s).join(' · '))+' · '+(p.has_account?'Account gekoppeld':'Geen websiteaccount')+'</p>'+renderAccountDetails(p)+'</article>').join(''):'<p class="empty">Geen spelers gevonden.</p>';
}
async function loadRegister(){
 if(!canGeneral)return;
 const data=await rpc('optsch_central_player_register');
 if(!Array.isArray(data))throw new Error('Ongeldig antwoord spelersregister.');
 registerRows=data;
 renderRegister();
}
function installAliasPanel(){
 const panel=document.createElement('section');
 panel.id='alias-controle';panel.className='panel';panel.hidden=!canAlias;
 panel.innerHTML='<div class="row heading"><div><p class="eyebrow">Meldingen bij nieuwe spelers</p><h2>Mogelijke aliassen <span id="alias-count"></span></h2></div><button id="refresh-aliases" class="secondary" type="button">Vernieuwen</button></div><p class="muted">Een onbekende naam lijkt op een bestaande speler. Bevestig de identiteit of houd de speler apart. De voorgestelde overeenkomsten zijn geen bewijs van identiteit.</p><div id="alias-rows" class="events" aria-live="polite"></div>';
 $('workspace').prepend(panel);
 $('refresh-aliases').addEventListener('click',()=>loadAliases().catch(e=>status(e.message,true)));
 $('alias-rows').addEventListener('click',async event=>{
  const button=event.target.closest('button[data-alias-decision]');
  if(!button||busy)return;
  const row=button.closest('[data-review]');
  const isNew=button.dataset.aliasDecision==='new';
  const target=row.querySelector('select')?.value||null;
  if(!isNew&&!target){status('Selecteer eerst de juiste speler.',true);return;}
  if(!window.confirm(isNew?'Bevestig dat dit een andere, nieuwe speler is?':'Bevestig dat beide namen bij dezelfde persoon horen? Uitslagen worden niet verwijderd.'))return;
  busy=true;button.disabled=true;
  try{
   const result=await rpc('optsch_decide_alias_review',{p_review_id:row.dataset.review,p_target_id:isNew?null:target,p_is_new:isNew});
   await loadAll();
   status(result.status==='confirmed_local_review'?'Alias bevestigd. Controleer ook de dubbele lokale spelersrecords voordat je de ranglijst gebruikt.':isNew?'Als nieuwe speler bevestigd.':'Alias bevestigd en centraal gekoppeld aan '+result.name+'.');
  }catch(e){status('Beoordelen mislukt: '+(e.message||e),true);}
  finally{busy=false;button.disabled=false;}
 });
}
async function loadAliases(){
 if(!canAlias)return;
 const rows=await rpc('optsch_pending_alias_reviews');
 $('alias-count').textContent='('+rows.length+')';
 $('alias-rows').innerHTML=rows.length?rows.map(r=>{
  const header='<article class="request-row" data-review="'+esc(r.id)+'"><strong>'+esc(r.name)+'</strong><p class="muted tiny">'+esc(aliasLabels[r.source]||r.source)+' · '+esc(new Date(r.created_at).toLocaleDateString('nl-NL'))+'</p>';
  if(r.status==='confirmed_local_review')return header+'<p class="feedback">Alias bevestigd voor '+esc(r.target_name||'bestaande speler')+'. Er staan nog afzonderlijke spelersrecords in dezelfde competitie. Laat technisch beheer de uitslagen controleren.</p></article>';
  return header+'<label>Mogelijk bestaand spelersprofiel<select><option value="">Selecteer na controle…</option>'+ (r.suggestions||[]).map(s=>'<option value="'+esc(s.id)+'">'+esc(s.name)+'</option>').join('')+'</select></label><div class="actions"><button type="button" class="secondary" data-alias-decision="confirm">Alias bevestigen</button><button type="button" class="secondary" data-alias-decision="new">Nieuwe speler</button></div></article>';
 }).join(''):'<p class="empty">Geen openstaande aliasmeldingen.</p>';
}
async function loadAll(){
 if(canGeneral)await loadRegister();
 await loadAliases();
 if(canGeneral||canOhc)await loadChoices();
 if(canGeneral)await loadAccounts();
 if(canOhc)await loadExternal('ohc');

}
document.addEventListener('DOMContentLoaded',async()=>{
 if(!window.supabase?.createClient){$('status').textContent='Supabase kon niet worden geladen.';return;}
 sb=window.supabase.createClient(API,KEY);
 try{
  const {data:{session},error}=await timeout(sb.auth.getSession());
  if(error)throw error;
  if(!session?.user){$('status').textContent='Log eerst in via OPTSCH.';$('denied').hidden=false;return;}
  if(!await OPTSCHTerms.require(sb))return;
  const g=await rpc('optsch_is_general_manager');
  canGeneral=g===true;canOhc=false;canAlias=false;
  if(!canGeneral&&!canOhc&&!canAlias){
   $('status').textContent='';$('denied').hidden=false;return;
  }
  $('workspace').hidden=false;$('accounts').hidden=!canGeneral;$('register').hidden=!canGeneral;
  $('external-ohc').hidden=!canOhc;

  await loadAll();
  $('status').textContent='';
 }catch(error){$('status').textContent='Laden mislukt: '+(error.message||error);return;}

 $('register-search').addEventListener('input',renderRegister);
 $('register-source').addEventListener('change',renderRegister);
 $('register-account').addEventListener('change',renderRegister);
 $('refresh-register').addEventListener('click',async()=>{try{await loadRegister();status('Spelersregister bijgewerkt.');}catch(e){status(e.message||String(e),true);}});
 $('refresh-accounts').addEventListener('click',async()=>{
  if(busy)return;
  try{await loadAll();status('Lijst bijgewerkt.');}
  catch(error){status(error.message||String(error),true);}
 });
 $('search-player').addEventListener('change',async()=>{
  if(busy)return;
  try{await loadAll();status('Zoekresultaten bijgewerkt.');}
  catch(error){status(error.message||String(error),true);}
 });
 $('account-rows').addEventListener('click',async event=>{
  const button=event.target.closest('button[data-link-account],button[data-reject-account]');
  if(!button||button.disabled||busy)return;
  if(button.dataset.rejectAccount){
   const reason=window.prompt('Geef de reden voor de weigering op. Deze reden wordt aan de speler getoond.','');
   if(reason===null)return;const clean=reason.trim();
   if(!clean){status('Vul een reden voor de weigering in.',true);return;}
   if(clean.length>500){status('De reden mag maximaal 500 tekens bevatten.',true);return;}
   busy=true;button.disabled=true;
   try{await rpc('optsch_reject_guest',{p_guest_id:button.dataset.rejectAccount,p_reason:clean});await loadAll();status('Registratie geweigerd en spelersprofiel verwijderd.');}
   catch(error){status('Weigeren mislukt: '+(error.message||error),true);}
   finally{busy=false;button.disabled=false;}
   return;
  }
  const row=button.closest('[data-account]');
  const id=row.querySelector('select.player-select').value;
  if(!id){status('Selecteer eerst het juiste spelersprofiel.',true);return;}
  if(!window.confirm('Heb je gecontroleerd dat dit websiteaccount werkelijk bij deze OPTSCH-speler hoort?'))return;
  busy=true;button.disabled=true;
  try{
   const result=await rpc('optsch_link_registered_player',{
    p_user_id:button.dataset.linkAccount,p_player_id:id,
    p_approve:button.dataset.approve==='true'
   });
   await loadAll();
   status('Account gekoppeld aan '+result.name+(result.approved?' en als speler goedgekeurd.':'.'));
  }catch(error){status('Koppelen mislukt: '+(error.message||error),true);}
  finally{busy=false;button.disabled=false;}
 });
 for(const source of ['ohc']){
  $('ohc-rows').addEventListener('click',async event=>{
   const button=event.target.closest('button[data-verify]');
   if(!button||button.disabled||busy)return;
   const row=button.closest('[data-external]');
   const target=row.querySelector('select.player-select').value;
   if(!target){status('Selecteer eerst de juiste centrale speler.',true);return;}
   if(!window.confirm('Bevestig alleen als je de identiteit of player-ID hebt gecontroleerd. De externe uitslagen blijven behouden.'))return;
   busy=true;button.disabled=true;
   try{
    await rpc('optsch_verify_external_identity',{
      p_source:source,p_source_ref:row.dataset.external,p_canonical_player_id:target
    });
    await loadExternal(source);
    status('Speler-ID gecontroleerd en gekoppeld.');
   }catch(error){status('Bevestigen mislukt: '+(error.message||error),true);}
   finally{busy=false;button.disabled=false;}
  });
  document.querySelectorAll('[data-reload="'+source+'"]').forEach(button=>button.addEventListener('click',async()=>{
   try{await loadExternal(source);status('Lijst bijgewerkt.');}
   catch(error){status(error.message||String(error),true);}
  }));
 }
});
