(function(){
'use strict';
const URL='https://lnlaqrljtwrxtfsyotnn.supabase.co';
const KEY='sb_publishable_wXilWOoEC4fEBswRNtnWAw_MRQ0AooI';
const CONFIRM='VERWIJDER MIJN ACCOUNT';
const choices={full:'Volledige naam',short:'Verkorte naam',anonymous:'Anonieme speler'};
const allowed=(current,choice)=>Object.hasOwn(choices,choice)&&!(current==='short'&&choice==='full');
function validate(current,choice,confirmation,understood,password){
 if(!allowed(current,choice))throw Error('Ongeldige privacykeuze.');
 if(!understood||confirmation!==CONFIRM)throw Error('Bevestig eerst de gevolgen en typ de volledige bevestiging.');
 if(!password)throw Error('Vul je huidige wachtwoord in.');
}
if(typeof module!=='undefined')module.exports={allowed,validate,CONFIRM};
if(typeof document==='undefined')return;
const $=id=>document.getElementById(id);
let db,user,current='full',busy=false;
function feedback(message){$('feedback').textContent=message||'';$('feedback').hidden=!message;}
async function rpc(client,name,args={}){const {data,error}=await client.rpc(name,args);if(error)throw error;return data;}
async function refresh(){
 const state=await rpc(db,'optsch_account_removal_status');
 current=state.current_choice==='short'?'short':'full';
 $('start-panel').hidden=state.pending;
 $('pending-panel').hidden=!state.pending;
 $('full-option').hidden=current==='short';
 const form=$('removal-form');
 form.reset();form.elements.choice.value=current;
 form.querySelector('input[value=full]').disabled=current==='short';
 $('request-info').textContent=state.pending?'Gekozen naamweergave: '+(choices[state.requested_choice]||'—')+'.':'';
 $('status').textContent='';
}
async function init(){
 if(!['optsch.eu','www.optsch.eu'].includes(location.hostname)){ $('status').textContent='Open deze pagina via optsch.eu.';return;}
 if(!window.supabase?.createClient){$('status').textContent='Inloggen is niet beschikbaar.';return;}
 db=window.supabase.createClient(URL,KEY);
 try{
 const {data,error}=await db.auth.getUser();if(error||!data?.user){$('status').textContent='Log eerst in via OPTSCH.';return;}
 user=data.user;if(!user.email){$('status').textContent='Neem rechtstreeks contact op met de beheerder voor accountverwijdering.';return;}
 await refresh();
 }catch(e){$('status').textContent='Account controleren mislukt. Log opnieuw in of neem contact op met OPTSCH.';}
}
$('removal-form').addEventListener('submit',async e=>{
 e.preventDefault();if(busy||!user)return;
 const form=e.currentTarget,button=$('submit-removal'),choice=form.elements.choice.value,confirmation=form.elements.confirmation.value,understood=form.elements.understood.checked;
 let password=form.elements.password.value,temp;
 try{validate(current,choice,confirmation,understood,password);}catch(err){feedback(err.message);return;}
 busy=true;button.disabled=true;feedback('');form.elements.password.value='';
 try{
 const challenge=await rpc(db,'optsch_begin_account_removal',{p_choice:choice});
 temp=window.supabase.createClient(URL,KEY,{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false,storageKey:'optsch-removal-'+crypto.randomUUID()}});
 const signIn=await temp.auth.signInWithPassword({email:user.email,password});password='';
 if(signIn.error||!signIn.data?.session||signIn.data.user?.id!==user.id)throw Error('Wachtwoordcontrole mislukt. Controleer je wachtwoord en probeer opnieuw.');
 await rpc(temp,'optsch_confirm_account_removal',{p_challenge:challenge,p_confirmation:confirmation});
 await refresh();feedback('De aanvraag is ontvangen. Er is nog geen account verwijderd.');
 }catch(err){feedback(err.message||'De aanvraag kon niet worden bevestigd. Probeer opnieuw.');}
 finally{password='';if(temp)try{await temp.auth.signOut({scope:'local'});}catch{}button.disabled=false;busy=false;}
});
$('cancel-removal').addEventListener('click',async()=>{
 if(busy||!user)return;busy=true;$('cancel-removal').disabled=true;feedback('');
 try{await rpc(db,'optsch_cancel_account_removal');await refresh();feedback('De aanvraag is ingetrokken.');}
 catch(err){feedback(err.message||'Intrekken mislukt.');}
 finally{$('cancel-removal').disabled=false;busy=false;}
});
document.addEventListener('DOMContentLoaded',()=>void init(),{once:true});
})();