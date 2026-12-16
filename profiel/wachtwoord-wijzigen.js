'use strict';
async function changePassword(auth,rules,current,password,confirmation){
 if(!current)return 'Vul je huidige wachtwoord in.';
 const invalid=rules.validate(password,confirmation,current);
 if(invalid)return invalid;
 const {error}=await auth.updateUser({password,current_password:current});
 return error?rules.authError(error):'';
}
async function startPasswordChange(){
 const $=id=>document.getElementById(id),form=$('change'),status=s=>{$('status').textContent=s;};
 if(!window.supabase?.createClient){status('Inlogmodule niet beschikbaar.');return;}
 const sb=window.supabase.createClient('https://lnlaqrljtwrxtfsyotnn.supabase.co','sb_publishable_wXilWOoEC4fEBswRNtnWAw_MRQ0AooI');
 try{const {data,error}=await sb.auth.getUser();if(error||!data?.user)throw Error();}catch{status('Log eerst in bij OPTSCH.');$('login-link').hidden=false;return;}
 form.hidden=false;status('');
 form.addEventListener('submit',async e=>{
  e.preventDefault();const button=form.querySelector('button[type="submit"]');if(button.disabled)return;
  button.disabled=true;status('Wachtwoord opslaan…');
  try{
   const error=await changePassword(sb.auth,window.OPTSCHPasswordRules,form.elements.current.value,form.elements.password.value,form.elements.confirm.value);
   if(error){status(error);return;}
   form.reset();form.hidden=true;
   const result=await sb.auth.signOut({scope:'global'});
   status(result.error?'Wachtwoord gewijzigd. Log uit en opnieuw in.':'Wachtwoord gewijzigd. Log opnieuw in met je nieuwe wachtwoord.');
   $('login-link').hidden=false;
  }catch{status('De inlogserver reageert niet. Controleer je verbinding en probeer opnieuw.');}
  finally{button.disabled=false;}
 });
}
if(typeof document!=='undefined')document.addEventListener('DOMContentLoaded',startPasswordChange);
if(typeof module!=='undefined')module.exports={changePassword};
