'use strict';
const $=id=>document.getElementById(id);
const db=window.supabase?.createClient('https://lnlaqrljtwrxtfsyotnn.supabase.co','sb_publishable_wXilWOoEC4fEBswRNtnWAw_MRQ0AooI');
let release;
const next=()=>OPTSCHTerms.safeNext(new URL(location.href).searchParams.get('next'),location.origin);
async function init(){
 try{
  if(!db)throw Error('Inlogmodule niet beschikbaar.');
  const {data,error}=await db.auth.getSession();if(error)throw error;
  if(!data.session){location.replace('../');return;} if(!await OPTSCHTerms.accepted(db)){location.replace('../voorwaarden/akkoord.html?next='+encodeURIComponent(next()));return;}
  release=await OPTSCHPrivacyStatement.current(db);OPTSCHPrivacyStatement.renderRelease(release,$('terms-link'),$('terms-release'));
  if(await OPTSCHPrivacyStatement.acknowledged(db,release)){location.replace(next());return;}
  $('status').textContent='';$('accept-form').hidden=false;$('logout').hidden=false;
 }catch(error){$('status').textContent='Account controleren mislukt. '+(error.message||'Probeer opnieuw.');}
}
$('accept-form').addEventListener('submit',async e=>{
 e.preventDefault();const form=e.currentTarget;if(!form.elements.accepted.checked)return;
 const button=form.querySelector('button');button.disabled=true;$('feedback').textContent='';
 try{await OPTSCHPrivacyStatement.acknowledge(db,release);location.replace(next());}
 catch(error){$('feedback').textContent='Opslaan mislukt. '+(error.message||'Probeer opnieuw.');button.disabled=false;}
});
$('logout').addEventListener('click',async()=>{const {error}=await db.auth.signOut();if(error){$('feedback').textContent=error.message;return;}location.replace('../');});
void init();
