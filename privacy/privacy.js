'use strict';
const $=id=>document.getElementById(id);
const db=window.supabase?.createClient('https://lnlaqrljtwrxtfsyotnn.supabase.co','sb_publishable_wXilWOoEC4fEBswRNtnWAw_MRQ0AooI');
const base=new URL('../',location.href);
function safeNext(){
 const next=new URL(location.href).searchParams.get('next');
 if(!next)return base.href;
 try{const target=new URL(next,base);const allowed=['','ranking/','osc/','ohc/','supercup/','profiel/','xp/','meldingen/','spelerbeheer/','season-management/'].map(path=>new URL(path,base).pathname);
 if(target.origin===base.origin&&!target.username&&!target.password&&allowed.includes(target.pathname))return target.href;}catch{}
 return base.href;
}
async function rpc(choice=null){const {data,error}=await db.rpc('optsch_my_name_privacy',{p_choice:choice});if(error)throw error;return data;}
function feedback(message){$('feedback').hidden=!message;$('feedback').textContent=message||'';$('feedback').classList.add('error');}
async function init(){
 try{
 if(!db)throw Error('De inlogmodule kon niet worden geladen.');
 const {data:{session},error}=await db.auth.getSession();if(error)throw error;
 if(!session){location.replace(base.href);return;}
 $('logout').hidden=false;
 if(!await OPTSCHTerms.require(db,location.pathname+location.search))return;
 const state=await rpc();
 if(!state.approved){location.replace(base.href);return;}
 $('full-name').textContent=state.full_name;$('short-name').textContent=state.short_name;
 if(state.choice)$('name-form').elements.choice.value=state.choice;
 $('status').textContent='';$('choice-panel').hidden=false;
 }catch(error){$('status').textContent='Privacy-instellingen laden mislukt: '+(error.message||error);}
}
$('logout').addEventListener('click',async()=>{await db.auth.signOut();location.replace(base.href);});
$('name-form').addEventListener('submit',async e=>{e.preventDefault();const choice=e.currentTarget.elements.choice.value;if(!['full','short'].includes(choice))return;$('save-name').disabled=true;feedback('');try{const result=await rpc(choice);if(result.choice!==choice||result.needs_choice)throw Error('Je keuze kon niet worden opgeslagen.');location.replace(safeNext());}catch(error){feedback(error.message||String(error));$('save-name').disabled=false;}});
void init();
