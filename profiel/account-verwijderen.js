(function(){
'use strict';
const API='https://lnlaqrljtwrxtfsyotnn.supabase.co';
const KEY='sb_publishable_wXilWOoEC4fEBswRNtnWAw_MRQ0AooI';
const CONFIRM='VERWIJDER MIJN ACCOUNT';
const choices={full:'Volledige naam',short:'Verkorte naam',anonymous:'Anonieme speler'};
const allowed=(current,choice)=>Object.hasOwn(choices,choice)&&!(current==='short'&&choice==='full');
function validate(current,choice,confirmation,understood,resetUnderstood,password){
 if(!allowed(current,choice))throw Error('Ongeldige privacykeuze.');
 if(!understood||!resetUnderstood||confirmation!==CONFIRM)throw Error('Bevestig beide gevolgen en typ de volledige bevestiging.');
 if(!password)throw Error('Vul je huidige wachtwoord in.');
}
if(typeof module!=='undefined')module.exports={allowed,validate,CONFIRM};
if(typeof document==='undefined')return;
const $=id=>document.getElementById(id);
let db,user,current='full',busy=false,totpId=null;
function feedback(message){$('feedback').textContent=message||'';$('feedback').hidden=!message;}
async function rpc(client,name,args={}){const {data,error}=await client.rpc(name,args);if(error)throw error;return data;}
async function init(){
 if(!['optsch.eu','www.optsch.eu'].includes(location.hostname)){$('status').textContent='Open deze pagina via optsch.eu.';return;}
 if(!window.supabase?.createClient){$('status').textContent='Inloggen is niet beschikbaar.';return;}
 db=window.supabase.createClient(API,KEY);
 try{
 const {data,error}=await db.auth.getUser();
 if(error||!data?.user){$('status').textContent='Log eerst in via OPTSCH.';return;}
 user=data.user;if(!user.email){$('status').textContent='Dit account kan hier niet veilig opnieuw worden geverifieerd.';return;}
 const state=await rpc(db,'optsch_account_removal_status');
 if(state.pending){$('status').textContent='Er staat nog een oude aanvraag open. Vernieuw de pagina nadat deze is ingetrokken.';return;}
 const factors=await db.auth.mfa.listFactors();if(factors.error)throw factors.error;
 const verified=(factors.data?.all||[]).filter(f=>f.status==='verified');
 totpId=verified.find(f=>f.factor_type==='totp')?.id||null;
 if(verified.length&&!totpId){$('status').textContent='Dit account gebruikt een verificatiemethode die hier nog niet wordt ondersteund. Er is niets verwijderd.';return;}
 const form=$('removal-form');current=state.current_choice==='short'?'short':'full';
 $('full-option').hidden=current==='short';form.elements.choice.value=current;
 form.querySelector('input[value=full]').disabled=current==='short';
 $('mfa-label').hidden=!totpId;form.elements.mfa.required=Boolean(totpId);
 $('start-panel').hidden=false;$('status').textContent='';
 }catch(e){$('status').textContent='Account controleren mislukt. Log opnieuw in of probeer later opnieuw.';}
}
$('removal-form').addEventListener('submit',async e=>{
 e.preventDefault();if(busy||!user)return;
 const form=e.currentTarget,button=$('submit-removal'),choice=form.elements.choice.value,confirmation=form.elements.confirmation.value,understood=form.elements.understood.checked,resetUnderstood=form.elements.reset_understood.checked;
 let password=form.elements.password.value,code=form.elements.mfa.value,temp,completed=false;
 try{validate(current,choice,confirmation,understood,resetUnderstood,password);if(totpId&&!/^\d{6}$/.test(code))throw Error('Vul je verificatiecode in.');}
 catch(err){feedback(err.message);return;}
 busy=true;button.disabled=true;feedback('');form.elements.password.value='';form.elements.mfa.value='';
 try{
 const challenge=await rpc(db,'optsch_begin_account_removal',{p_choice:choice});
 temp=window.supabase.createClient(API,KEY,{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false,storageKey:'optsch-removal-'+crypto.randomUUID()}});
 const signIn=await temp.auth.signInWithPassword({email:user.email,password});password='';
 if(signIn.error||!signIn.data?.session||signIn.data.user?.id!==user.id)throw Error('Wachtwoordcontrole mislukt. Controleer je wachtwoord en probeer opnieuw.');
 if(totpId){const mfa=await temp.auth.mfa.challengeAndVerify({factorId:totpId,code});code='';if(mfa.error)throw Error('Tweestapsverificatie mislukt. Probeer opnieuw.');}
 const {verifyEmailAction}=await import('../email-action.js');
 await verifyEmailAction(temp,'optsch_execute_account_removal',{p_challenge:challenge},'Je eigen account definitief verwijderen. Dit kan niet worden teruggedraaid.');
 const ok=await rpc(temp,'optsch_execute_account_removal',{p_challenge:challenge,p_confirmation:confirmation,p_acknowledge_reset:resetUnderstood});
 if(ok!==true)throw Error('De verwijdering is niet bevestigd. Controleer je accountstatus.');
 completed=true;form.reset();$('start-panel').hidden=true;$('complete-panel').hidden=false;$('status').textContent='';
 // Local session cleanup is best effort; server-side removal already removed all refresh sessions.
 try{const session=await db.auth.getSession();if(session.data?.session?.user?.id===user.id)await db.auth.signOut({scope:'local'});}catch{}
 try{if(localStorage.getItem('optsch-push-account')===user.id){localStorage.removeItem('optsch-push-account');const registration=await navigator.serviceWorker?.getRegistration();const subscription=await registration?.pushManager.getSubscription();await subscription?.unsubscribe();}}catch{}
 }catch(err){feedback(err.message||'Verwijdering kon niet worden bevestigd. Controleer je accountstatus.');}
 finally{password='';code='';if(temp&&!completed)try{await temp.auth.signOut({scope:'local'});}catch{}button.disabled=false;busy=false;}
});
document.addEventListener('DOMContentLoaded',()=>void init(),{once:true});
})();