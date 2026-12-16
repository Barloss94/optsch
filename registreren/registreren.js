'use strict';
const PROJECT_URL='https://lnlaqrljtwrxtfsyotnn.supabase.co';
const PUBLISHABLE_KEY='sb_publishable_wXilWOoEC4fEBswRNtnWAw_MRQ0AooI';
const $=id=>document.getElementById(id);
const passwordRules=typeof module!=='undefined'&&module.exports?require('../password-rules.js'):globalThis.OPTSCHPasswordRules;
function validName(value,last=false){
 const name=String(value||'').trim();
 const pattern=last?/^['’]?\p{L}+(?:['’-]\p{L}+)*(?: ['’]?\p{L}+(?:['’-]\p{L}+)*)*$/u:/^\p{L}+(?:['’-]\p{L}+)*(?: \p{L}+(?:['’-]\p{L}+)*)*$/u;
 return name.length>=2&&pattern.test(name)&&name.split(/[\s-]+/).every(t=>t.length>=2)&&(!last||!/(^|\s)(vd|v\/d|vdr)(\s|$)/i.test(name));
}
function optionalPokerrrr2Id(values){
 const tag=String(values.get('pokerrrr2_id')||'').trim();
 if(!tag)return null;
 if(!/^#?[A-Za-z0-9]{5}$/.test(tag))throw Error('Vul een geldig Pokerrrr2-ID in, bijvoorbeeld #ABCDE, of laat het veld leeg.');
 return '#'+tag.replace(/^#/,'').toUpperCase();
}
function registrationPayload(values,redirect,requiredVersion='1.0',privacyVersion='1.0'){
 const first=String(values.get('first_name')||'').trim(),last=String(values.get('last_name')||'').trim(),email=String(values.get('email')||'').trim(),password=String(values.get('password')||'');
 if(!validName(first)||!validName(last,true)||first.length>80||last.length>100)throw Error('Vul je volledige voor- en achternaam in, zonder afkortingen.');
 if(!email||email.length>254||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))throw Error('Vul een geldig e-mailadres in.');
 const validation=passwordRules.validate(password,String(values.get('confirm_password')||''));
 if(validation)throw Error(validation);
 if(values.get('terms_accepted')!=='yes')throw Error('Ga akkoord met de algemene voorwaarden om te registreren.');
 if(values.get('privacy_acknowledged')!=='yes')throw Error('Bevestig kennisname van het privacystatement om te registreren.');
 const tag=optionalPokerrrr2Id(values);
 return {email,password,options:{emailRedirectTo:redirect,data:{first_name:first,last_name:last,display_name:first+' '+last,optsch_terms_version:requiredVersion,optsch_privacy_version:privacyVersion,...(tag?{optsch_pokerrrr2_id:tag}:{})}}};
}
function reRegistrationPayload(values,requiredVersion='1.0',privacyVersion='1.0'){
 const first=String(values.get('first_name')||'').trim(),last=String(values.get('last_name')||'').trim();
 if(!validName(first)||!validName(last,true)||first.length>80||last.length>100)throw Error('Vul je volledige voor- en achternaam in, zonder afkortingen.');
 if(values.get('terms_accepted')!=='yes')throw Error('Ga akkoord met de algemene voorwaarden om je opnieuw te registreren.');
 if(values.get('privacy_acknowledged')!=='yes')throw Error('Bevestig kennisname van het privacystatement om je opnieuw te registreren.');
 return {p_first_name:first,p_last_name:last,p_terms_version:requiredVersion,p_privacy_version:privacyVersion,p_pokerrrr2_id:optionalPokerrrr2Id(values)};
}
function registrationError(error){
 const code=error?.code;
 if(code==='over_email_send_rate_limit'||code==='over_request_rate_limit'||error?.status===429)return 'Er zijn te veel pogingen gedaan. Probeer het later opnieuw.';
 if(code==='signup_disabled')return 'Registreren is momenteel niet beschikbaar. Neem contact op met een OPTSCH-beheerder.';
 if(code==='weak_password'){const reasons=error.reasons||[];if(reasons.includes('pwned'))return 'Dit wachtwoord is bekend uit een datalek. Kies een uniek wachtwoord.';if(reasons.includes('length'))return 'Het wachtwoord is te kort volgens de beveiligingseisen.';if(reasons.includes('characters'))return 'Het wachtwoord bevat niet alle door de inlogserver vereiste tekens.';return 'Kies een sterker wachtwoord dat aan de beveiligingseisen voldoet.';}
 if(code==='user_already_exists'||code==='email_exists')return 'Registreren is niet gelukt. Heb je al een account? Probeer in te loggen.';
 return 'Registreren is niet gelukt. Controleer je gegevens of probeer het later opnieuw.';
}
async function start(){
 const status=$('register-status'),form=$('register-form'),button=$('register-submit'),errorBox=$('register-error');
 if(!window.supabase?.createClient){status.textContent='De registratiemodule kon niet worden geladen. Vernieuw de pagina.';return;}
 const sb=window.supabase.createClient(PROJECT_URL,PUBLISHABLE_KEY);
 const home=new URL('../',location.href).href;
 let release,privacyRelease,reRegister=false,currentEmail='';
 try{
  const {data,error}=await sb.auth.getSession();
  if(error)throw error;
  if(data?.session?.user){
   const registration=await sb.rpc('optsch_my_registration_status');
   if(registration.error)throw registration.error;
   if(registration.data!=='rejected'){location.replace(home);return;}
   reRegister=true;currentEmail=data.session.user.email||'';
  }
  release=await OPTSCHTerms.current(sb);
  OPTSCHTerms.renderRelease(release,$('register-terms-link'),$('register-terms-release'));
  privacyRelease=await OPTSCHPrivacyStatement.current(sb);
  OPTSCHPrivacyStatement.renderRelease(privacyRelease,$('register-privacy-link'),$('register-privacy-release'));
 }catch{status.textContent='Je sessie kon niet worden gecontroleerd. Vernieuw de pagina.';return;}
 if(reRegister){
  $('register-title').textContent='Opnieuw registreren';
  document.querySelector('.registration-intro h1').textContent='Dien een nieuwe aanvraag in';
  document.querySelector('.registration-intro p:last-child').textContent='Je eerdere registratie is geweigerd en het bijbehorende spelersprofiel is verwijderd. Vul je volledige gegevens opnieuw in om een nieuw profiel en een nieuwe aanvraag aan te maken.';
  form.elements.email.value=currentEmail;form.elements.email.readOnly=true;
  for(const name of ['password','confirm_password']){const input=form.elements[name];input.required=false;input.disabled=true;input.closest('label').hidden=true;}
  $('register-password-rules').hidden=true;
  button.textContent='Opnieuw registreren';
  document.querySelector('.registration-link').hidden=true;
 }
 const helpToggle=$('pokerrrr2-help-toggle'),help=$('pokerrrr2-help');
 helpToggle.addEventListener('click',()=>{
  help.hidden=!help.hidden;
  helpToggle.setAttribute('aria-expanded',String(!help.hidden));
 });
 status.hidden=true;form.hidden=false;
 let busy=false,confirmationEmail='',lastConfirmationSent=0;
 const resend=$('resend-confirmation');
 resend.addEventListener('click',async()=>{
   if(!confirmationEmail||resend.disabled)return;
   if(Date.now()-lastConfirmationSent<60000){$('resend-status').textContent='Wacht minstens één minuut voordat je een nieuwe bevestigingsmail aanvraagt.';return;}
   resend.disabled=true;
   try{const {error}=await sb.auth.resend({type:'signup',email:confirmationEmail,options:{emailRedirectTo:home}});if(error)throw error;
   lastConfirmationSent=Date.now();$('resend-status').textContent='Als de registratie nog bevestigd moet worden, is een nieuwe bevestigingsmail aangevraagd. Controleer ook je spammap.';}
   catch(error){$('resend-status').textContent=registrationError(error);}finally{resend.disabled=false;}
 });
 form.addEventListener('submit',async event=>{
  event.preventDefault();if(busy)return;errorBox.textContent='';
  let payload;try{payload=reRegister?reRegistrationPayload(new FormData(form),release.acceptance_version,privacyRelease.version):registrationPayload(new FormData(form),home,release.acceptance_version,privacyRelease.version);}catch(error){errorBox.textContent=error.message;return;}
  busy=true;button.disabled=true;button.textContent='Registreren…';
  try{
   const latest=await OPTSCHTerms.current(sb);
   if(latest.version!==release.version||latest.acceptance_version!==release.acceptance_version){release=latest;OPTSCHTerms.renderRelease(release,$('register-terms-link'),$('register-terms-release'));form.elements.terms_accepted.checked=false;errorBox.textContent='De voorwaarden zijn gewijzigd. Bekijk de actuele versie en ga opnieuw akkoord.';return;}
   const latestPrivacy=await OPTSCHPrivacyStatement.current(sb);
   if(latestPrivacy.version!==privacyRelease.version){privacyRelease=latestPrivacy;OPTSCHPrivacyStatement.renderRelease(privacyRelease,$('register-privacy-link'),$('register-privacy-release'));form.elements.privacy_acknowledged.checked=false;errorBox.textContent='Het privacystatement is gewijzigd. Bekijk de actuele versie en bevestig opnieuw.';return;}
   if(reRegister){
    const result=await sb.rpc('optsch_resubmit_registration',payload);if(result.error)throw result.error;
    form.reset();form.hidden=true;$('register-complete').hidden=false;$('resend-confirmation').hidden=true;
    $('register-next').textContent='Je nieuwe spelersprofiel en registratieaanvraag zijn aangemaakt. Een algemene OPTSCH-beheerder moet de nieuwe aanvraag opnieuw beoordelen.';
    return;
   }
   const settingsResponse=await fetch(PROJECT_URL+'/auth/v1/settings',{headers:{apikey:PUBLISHABLE_KEY},cache:'no-store'});
   if(!settingsResponse.ok)throw Error('E-mailbevestiging is niet actief. Neem contact op met een beheerder.');
   const settings=await settingsResponse.json();
   if(settings.mailer_autoconfirm!==false)throw Error('E-mailbevestiging is niet actief. Neem contact op met een beheerder.');
   const {data,error}=await sb.auth.signUp(payload);
   if(error)throw error;
   if(data?.session){await sb.auth.signOut({scope:'local'});throw Error('E-mailbevestiging is niet actief. Neem contact op met een beheerder.');}
   confirmationEmail=payload.email;lastConfirmationSent=Date.now();
   form.reset();form.hidden=true;$('register-complete').hidden=false;
   $('register-next').textContent='Controleer je inbox en spammap en bevestig je e-mailadres binnen één uur via de bevestigingsmail. Pas daarna kun je inloggen en kan een beheerder je gastaccount goedkeuren. Heb je al een account, log dan in.';
  }catch(error){errorBox.textContent=error?.message==='E-mailbevestiging is niet actief. Neem contact op met een beheerder.'?error.message:registrationError(error);}
  finally{busy=false;button.disabled=false;button.textContent=reRegister?'Opnieuw registreren':'Registreren';}
 });
}
if(typeof document!=='undefined')document.addEventListener('DOMContentLoaded',()=>{void start();});
if(typeof module!=='undefined')module.exports={registrationPayload,reRegistrationPayload,registrationError};
