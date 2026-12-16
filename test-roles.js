(function(){
'use strict';
const choices=[['viewer','Gast'],['rejected','Geweigerde registratie'],['player','Speler'],['general','Algemeen OPTSCH-beheer'],['ranking_results','Ranking · uitslagen invoeren'],['ranking','Rankingbeheer'],['osc','OSC-beheer'],['ohc','OHC-beheer'],['supercup','Supercupbeheer'],['season_approver','Seizoensgoedkeuring'],['all_competitions','Alle competitiebeheerders']];
let mountedFor=null;
async function mount(client){
 if(!client)return;
 const {data:{session}}=await client.auth.getSession();
 const old=document.getElementById('optsch-test-role-switch');
 if(!session?.user){old?.remove();mountedFor=null;return;}
 if(['optsch.eu','www.optsch.eu'].includes(location.hostname)){
  try{if(!globalThis.OPTSCHTerms||!await globalThis.OPTSCHTerms.accepted(client)||!await globalThis.OPTSCHPrivacyStatement?.acknowledged(client)){old?.remove();mountedFor=null;return;}}catch{old?.remove();mountedFor=null;return;}
 }
 if(old&&mountedFor===session.user.id)return;
 const {data,error}=await client.rpc('optsch_test_role_state');
 if(error||!data){old?.remove();return;}
 const host=document.querySelector('.session-area')||document.querySelector('#optsch-global-nav .optsch-nav-right');
 if(!host)return;
 old?.remove();const wrap=document.createElement('label');wrap.id='optsch-test-role-switch';wrap.style.cssText='display:flex;align-items:center;gap:6px;flex-wrap:wrap;font-size:12px;';
 wrap.append('TEST · Rol ');const select=document.createElement('select');select.setAttribute('aria-label','TEST rolswitch');select.style.cssText='max-width:210px;color:#e0e7f2;background:#182332;border:1px solid #536681;border-radius:6px;padding:6px;';
 for(const [key,label] of choices){const option=document.createElement('option');option.value=key;option.textContent=label;select.append(option);}
 select.value=data;wrap.append(select);host.append(wrap);mountedFor=session.user.id;
 select.addEventListener('change',async()=>{select.disabled=true;const next=select.value;
  const {error}=await client.rpc('optsch_test_set_role',{p_role:next});
  if(error){alert('Rolswitch mislukt.');select.value=data;select.disabled=false;return;}
  location.reload();
 });
}
window.optschTestRoles={mount};
function init(){if(document.querySelector('.session-area'))return;if(!window.supabase?.createClient)return;const client=window.supabase.createClient('https://lnlaqrljtwrxtfsyotnn.supabase.co','sb_publishable_wXilWOoEC4fEBswRNtnWAw_MRQ0AooI');void mount(client);client.auth.onAuthStateChange(()=>{setTimeout(()=>void mount(client),0)});}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init,{once:true});else init();
})();
