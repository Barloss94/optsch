// Central verification helper. Never stores codes or grants in local storage.
export async function verifyEmailAction(sb, purpose, target, label, level=3) {
 if(level!==3){
  const {data,error}=await sb.rpc('optsch_email_action_ready',{p_action:purpose});
  if(error)throw new Error('Verificatiestatus kon niet worden gecontroleerd.');
  if(data===true)return;
 }
 const {data,error}=await sb.auth.getSession();
 if(error||!data?.session)throw new Error('Log opnieuw in.');
 const userId=data.session.user.id;
 const url='https://lnlaqrljtwrxtfsyotnn.supabase.co/functions/v1/optsch-email-verification';
 const key=sb.supabaseKey;
 if(!key)throw new Error('Inlogmodule niet beschikbaar.');
 async function invoke(body){
  const s=await sb.auth.getSession();
  if(s.error||s.data.session?.user.id!==userId)throw new Error('De inlogsessie is gewijzigd.');
  const r=await fetch(url,{method:'POST',headers:{apikey:key,Authorization:'Bearer '+s.data.session.access_token,'Content-Type':'application/json'},body:JSON.stringify(body)});
  return r.json();
 }
 const messages={rate_limited:'Wacht minstens 60 seconden na de vorige aanvraag. Bij de daglimiet is langer wachten nodig.',denied:'Deze sessie mag geen code aanvragen.',delivery_failed:'Verzending mislukt.',delivery_unavailable:'E-mailservice niet beschikbaar.',invalid:'De code is onjuist.',expired:'De code is verlopen, gebruikt of geblokkeerd. Vraag een nieuwe code aan.',unavailable:'Verificatieservice niet beschikbaar.'};
 const dialog=document.createElement('dialog');
 dialog.style.cssText='max-width:min(420px,90vw);border:1px solid #687386;border-radius:12px;padding:24px;color:CanvasText;background:Canvas;';
 const title=document.createElement('h2');title.textContent='Bevestig je identiteit';
 const description=document.createElement('p');description.textContent=label;
 const message=document.createElement('p');message.setAttribute('role','status');message.textContent='Vraag een code aan op je geregistreerde e-mailadres.';
 const form=document.createElement('form');
 const input=document.createElement('input');input.type='text';input.inputMode='numeric';input.autocomplete='one-time-code';input.maxLength=6;input.pattern='[0-9]{6}';input.required=true;input.placeholder='6-cijferige code';input.setAttribute('aria-label','Verificatiecode');input.style.cssText='display:block;width:100%;margin:12px 0;padding:10px;box-sizing:border-box;font-size:20px;';
 const send=document.createElement('button');send.type='button';send.textContent='Code aanvragen';send.style.marginRight='8px';
 const verify=document.createElement('button');verify.type='submit';verify.textContent='Verifiëren';verify.disabled=true;
 const cancel=document.createElement('button');cancel.type='button';cancel.textContent='Annuleren';cancel.style.margin='12px 0 0';
 form.append(send,input,verify);dialog.append(title,description,message,form,cancel);document.body.append(dialog);
 return new Promise((resolve,reject)=>{
  let done=false;
  function finish(ok){if(done)return;done=true;dialog.close();dialog.remove();if(ok)resolve();else reject(new Error('Verificatie geannuleerd. Er is niets gewijzigd.'));}
  dialog.addEventListener('cancel',e=>{e.preventDefault();finish(false);});cancel.addEventListener('click',()=>finish(false));
  send.addEventListener('click',async()=>{send.disabled=true;verify.disabled=true;try{const r=await invoke(level===3?{action:'request',purpose,target}:{action:'request'});message.textContent=r.status==='sent'?'Code verzonden. Controleer ook je spammap.':messages[r.status]||'Code aanvragen mislukt.';if(r.status==='sent'){verify.disabled=false;send.textContent='Nieuwe code';input.focus();}}catch(e){message.textContent=e.message;}finally{send.disabled=false;}});
  form.addEventListener('submit',async e=>{e.preventDefault();verify.disabled=true;send.disabled=true;try{const r=await invoke({action:'verify',code:input.value});input.value='';if(r.status==='verified'){finish(true);return;}message.textContent=messages[r.status]||'Verificatie mislukt.';}catch(e){message.textContent=e.message;}finally{verify.disabled=false;send.disabled=false;}});
  dialog.showModal();
 });
}
