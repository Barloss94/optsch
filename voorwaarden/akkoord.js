'use strict';
const $=id=>document.getElementById(id);
const db=window.supabase?.createClient('https://lnlaqrljtwrxtfsyotnn.supabase.co','sb_publishable_wXilWOoEC4fEBswRNtnWAw_MRQ0AooI');
const form=$('accept-form');
const submit=form.querySelector('button[type="submit"]');
const next=OPTSCHTerms.safeNext(new URL(location.href).searchParams.get('next'),location.origin);
const documentsToConfirm=[
 {key:'terms',api:OPTSCHTerms,read:OPTSCHTerms.accepted,save:OPTSCHTerms.accept,input:form.elements.accepted},
 {key:'privacy',api:OPTSCHPrivacyStatement,read:OPTSCHPrivacyStatement.acknowledged,save:OPTSCHPrivacyStatement.acknowledge,input:form.elements.acknowledged}
];
let accountId;

function markConfirmed(doc){
 doc.confirmed=true;
 doc.input.disabled=true;
 $(doc.key+'-check').hidden=true;
 $(doc.key+'-done').hidden=false;
}

async function loadDocument(doc){
 doc.release=await doc.api.current(db);
 doc.api.renderRelease(doc.release,$(doc.key+'-link'),$(doc.key+'-release'));
 if(await doc.read(db,doc.release))markConfirmed(doc);
}

async function currentAccount(){
 const {data,error}=await db.auth.getSession();
 if(error)throw error;
 return data.session?.user?.id;
}

async function init(){
 try{
  if(!db)throw Error('Inlogmodule niet beschikbaar.');
  accountId=await currentAccount();
  if(!accountId){location.replace('../');return;}
  $('logout').hidden=false;
  await Promise.all(documentsToConfirm.map(loadDocument));
  if(documentsToConfirm.every(doc=>doc.confirmed)){location.replace(next);return;}
  $('status').textContent='';
  form.hidden=false;
 }catch(error){
  $('status').textContent='Account controleren mislukt. '+(error.message||'Vernieuw de pagina.');
 }
}

form.addEventListener('submit',async event=>{
 event.preventDefault();
 const pending=documentsToConfirm.filter(doc=>!doc.confirmed);
 if(form.hidden||submit.disabled||pending.some(doc=>!doc.input.checked))return;
 submit.disabled=true;
 submit.textContent='Opslaan…';
 $('logout').disabled=true;
 $('feedback').textContent='';
 for(const doc of pending)doc.input.disabled=true;
 try{
  if(await currentAccount()!==accountId){location.replace('../');return;}
  // Each save validates the version shown. Keep successful confirmations on retry.
  for(const doc of pending){
   await doc.save(db,doc.release);
   markConfirmed(doc);
  }
  location.replace(next);
 }catch(error){
  for(const doc of pending)if(!doc.confirmed)doc.input.disabled=false;
  $('feedback').textContent='Opslaan mislukt. '+(error.message||'Probeer het opnieuw.');
  submit.disabled=false;
  submit.textContent='Bevestigen en doorgaan';
  $('logout').disabled=false;
 }
});

$('logout').addEventListener('click',async()=>{
 const {error}=await db.auth.signOut();
 if(error){$('status').textContent='Uitloggen mislukt. Probeer het opnieuw.';return;}
 location.replace('../');
});
void init();
