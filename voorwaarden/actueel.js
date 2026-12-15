'use strict';
(async()=>{
 const status=document.getElementById('current-terms-status');
 try{
  if(!globalThis.supabase?.createClient||!globalThis.OPTSCHTerms)throw Error('Niet beschikbaar.');
  const db=globalThis.supabase.createClient('https://lnlaqrljtwrxtfsyotnn.supabase.co','sb_publishable_wXilWOoEC4fEBswRNtnWAw_MRQ0AooI');
  const release=await OPTSCHTerms.current(db);
  if(release.version!=='1.0')location.replace(OPTSCHTerms.termsUrl(release));
 }catch(e){status.hidden=false;status.textContent='De actuele versie kon niet worden gecontroleerd. Hieronder staat versie 1.0.';}
})();
