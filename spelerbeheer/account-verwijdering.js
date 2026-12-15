(function(){
'use strict';
const $=id=>document.getElementById(id);
const labels={full:'Volledige naam',short:'Verkorte naam',anonymous:'Anonieme speler'};
async function load(db){
 const panel=$('removal-admin-panel'),list=$('removal-admin-list'),status=$('removal-admin-status');
 const {data,error}=await db.rpc('optsch_admin_account_removals');
 if(error){if(error.code==='42501'){panel.hidden=true;return;}status.textContent='Aanvragen konden niet worden geladen.';return;}
 panel.hidden=false;list.replaceChildren();status.textContent='';
 if(!Array.isArray(data)||!data.length){status.textContent='Geen openstaande verwijderingsaanvragen.';return;}
 for(const r of data){
  const entry=document.createElement('article');entry.className='event';
  const info=document.createElement('div'),h=document.createElement('h3'),p=document.createElement('p'),d=document.createElement('p');
  h.textContent=r.display_name||'Account zonder weergavenaam';p.textContent=(r.email||'')+' · '+(labels[r.choice]||'Onbekend');
  d.textContent='Aangevraagd op '+new Date(r.requested_at).toLocaleString('nl-NL',{timeZone:'Europe/Amsterdam'});
  info.append(h,p,d);entry.append(info);list.append(entry);
 }
}
window.OPTSCHAccountRemovalAdmin={mount(db){$('refresh-removal-admin').addEventListener('click',()=>void load(db));void load(db);}};
})();