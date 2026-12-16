'use strict';
document.addEventListener('DOMContentLoaded',async()=>{
 const $=id=>document.getElementById(id);
 const status=s=>{$('status').textContent=s;};
 if(!window.supabase?.createClient){status('Inlogmodule niet beschikbaar.');return;}
 const url='https://lnlaqrljtwrxtfsyotnn.supabase.co',key="sb_publishable_wXilWOoEC4fEBswRNtnWAw_MRQ0AooI";
 const sb=window.supabase.createClient(url,key);
 async function enabled(){const r=await fetch(url+'/auth/v1/settings',{headers:{apikey:key},cache:'no-store'});if(!r.ok)return false;return (await r.json()).mailer_autoconfirm===false;}
 let user;
 try{const r=await sb.auth.getUser();if(r.error||!r.data?.user?.email)throw Error('Log eerst in bij OPTSCH.');user=r.data.user;
 $('current').textContent='Huidig e-mailadres: '+user.email;$('current').hidden=false;
 if(!await enabled())throw Error('E-mailwijziging is tijdelijk niet beschikbaar. Neem contact op met een beheerder.');
 $('change').hidden=false;status(user.new_email?'Er staat al een e-mailwijziging open. Bevestig de ontvangen mail op je nieuwe adres of vraag opnieuw een wijziging aan.':'Vul je nieuwe e-mailadres in.');
 }catch(e){status(e.message);return;}
 const form=$('change');
 form.addEventListener('submit',async e=>{
 e.preventDefault();const button=form.querySelector('button');if(button.disabled)return;
 const email=form.elements.email.value.trim().toLowerCase(),repeat=form.elements.repeat.value.trim().toLowerCase();
 if(email!==repeat){status('De nieuwe e-mailadressen komen niet overeen.');return;}
 if(email===user.email.toLowerCase()){status('Dit is al je huidige e-mailadres.');return;}
 button.disabled=true;
 try{
 if(!await enabled())throw Error('E-mailverificatie is niet actief. Neem contact op met een beheerder.');
 const password=form.elements.password.value;
 form.elements.password.value='';
 if(!password)throw Error('Vul je huidige wachtwoord in.');
 const temp=window.supabase.createClient(url,key,{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false,storageKey:'optsch-email-change-'+crypto.randomUUID()}});
 try{
 const login=await temp.auth.signInWithPassword({email:user.email,password});
 if(login.error||!login.data?.session||login.data.user?.id!==user.id)throw login.error?.status===429?login.error:Error('Het huidige wachtwoord is onjuist of inloggen is niet gelukt.');
 const {data,error}=await temp.auth.updateUser({email},{emailRedirectTo:new URL('../',location.href).href});
 if(error)throw error;
 if(data?.user?.email?.toLowerCase()===email){status('De authenticatieserver heeft het adres onmiddellijk gewijzigd. Dat is niet de verwachte verificatiestroom; neem contact op met een beheerder.');form.hidden=true;return;}
 form.reset();status('Bevestigingsverzoek aangevraagd. Controleer uitsluitend je nieuwe mailbox, inclusief de spammap. Bevestig binnen één uur. Je oude adres blijft in gebruik totdat de wijziging volledig is bevestigd.');
 }finally{try{await temp.auth.signOut({scope:'local'});}catch{}}
 }catch(error){status(error?.status===429?'Te veel aanvragen. Probeer het later opnieuw.':error.message||'De wijziging is niet aangevraagd.');}finally{button.disabled=false;}
 });
});