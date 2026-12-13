'use strict';
const PROJECT='https://lnlaqrljtwrxtfsyotnn.supabase.co';
const KEY='sb_publishable_wXilWOoEC4fEBswRNtnWAw_MRQ0AooI';
const $=id=>document.getElementById(id);
const sb=window.supabase?.createClient(PROJECT,KEY);
const base='./assets/v1/';
const mode=()=> $('renderMode')?.value==='full'?'full':'suffix';
const assetRoot=()=>mode()==='full'?'./assets/v5/':base;
function updateSheets(){
  const root=assetRoot();
  for(let i=0;i<2;i++){$('sheet'+i).src=root+'digits-'+i+'.png';$('sheetLink'+i).href=root+'digits-'+i+'.png';}
  $('libraryTitle').textContent=mode()==='full'?'Cijferbibliotheek · proefversie 5':'Cijferbibliotheek · proefversie 4';
}
let currentUrl=null, currentName='', generation=0, allowed=false;
const status=s=>$('status').textContent=s;
function clearResult(){
  if(currentUrl)URL.revokeObjectURL(currentUrl);
  currentUrl=null;currentName='';
  $('rendered').hidden=true;$('rendered').removeAttribute('src');$('download').disabled=true;
  for(const id of ['changed','outside','version'])$(id).textContent='—';
}
function zoom(){
  const z=Number($('zoom').value)/100, area=$('area').value;
  $('zoomlabel').value=Math.round(z*100)+'%';
  // Coordinates use the exact same reference grid for both images.
  const region=area==='left'?[55,345,380,195]:area==='right'?[830,345,390,195]:[0,0,1254,1254];
  for(const id of ['originalView','resultView']){
    const v=$(id), f=v.querySelector('.imageframe'), img=f.querySelector('img');
    f.style.width=(z*100)+'%';f.style.aspectRatio=region[2]+' / '+region[3];
    img.style.width=(1254/region[2]*100)+'%';
    img.style.left=(-region[0]/region[2]*100)+'%';img.style.top=(-region[1]/region[3]*100)+'%';
    v.scrollLeft=0;v.scrollTop=0;
  }
}
async function check(){
  const seq=++generation;allowed=false;$('lab').hidden=true;clearResult();
  if(!sb){status('De lokale Supabase-client is niet geladen.');return;}
  try{
    const {data:{session}}=await sb.auth.getSession();
    if(!session){status('Log in via het OPTSCH-portaal en open deze pagina opnieuw.');return;}
    const {data,error}=await sb.rpc('is_admin');
    if(seq!==generation)return;
    if(error||data!==true){status('Deze testpagina is uitsluitend toegankelijk voor de technisch admin.');return;}
    allowed=true;$('lab').hidden=false;status('Beheerder geverifieerd. Kies de testjaren.');
    $('original').src=base+'original.png';
    updateSheets();
    zoom();
  }catch{status('Toegang kon niet worden gecontroleerd.');}
}
async function render(){
  if(!allowed||!$('settings').reportValidity())return;
  const startYear=Number($('start').value),endYear=Number($('end').value);
  if(![startYear,endYear].every(y=>Number.isInteger(y)&&y>=2000&&y<=2099))return;
  const selectedMode=mode();
  const seq=++generation;clearResult();$('generate').disabled=true;status('Server-side renderen…');
  try{
    const {data:{session}}=await sb.auth.getSession();
    if(!session)throw new Error('Sessie verlopen. Log opnieuw in.');
    const res=await fetch(PROJECT+'/functions/v1/'+(selectedMode==='full'?'ohc-logo-test-v5':'ohc-logo-test'),{method:'POST',headers:{Authorization:'Bearer '+session.access_token,apikey:KEY,'Content-Type':'application/json'},body:JSON.stringify({startYear,endYear})});
    if(!res.ok){const msg=await res.json().catch(()=>({}));throw new Error(msg.error||msg.message||'Serverfout '+res.status);}
    if(!(res.headers.get('Content-Type')||'').includes('image/png'))throw new Error('Server gaf geen PNG terug.');
    if(selectedMode==='full' && res.headers.get('X-OHC-Renderer')!=='full-year-v5')throw new Error('Onverwachte rendererversie.');
    const blob=await res.blob();
    if(seq!==generation||!allowed)return;
    currentUrl=URL.createObjectURL(blob);currentName='OPTSCH-OHC-'+startYear+'-'+endYear+'-TEST-'+(selectedMode==='full'?'v5':'v4')+'.png';
    $('renderTitle').textContent='Serverrender '+(selectedMode==='full'?'v5':'v4')+' · '+startYear+'–'+endYear;
    $('rendered').src=currentUrl;$('rendered').hidden=false;
    const ch=res.headers.get('X-OHC-Changed-Pixels'),out=res.headers.get('X-OHC-Outside-Pixels');
    $('changed').textContent=ch===null?'Onbekend':Number(ch).toLocaleString('nl-NL');
    $('outside').textContent=out===null?'Onbekend':Number(out).toLocaleString('nl-NL');
    $('version').textContent=res.headers.get('X-OHC-Renderer')||'Onbekend';
    $('download').disabled=false;status(out==='0'?'PNG ontvangen. Buiten de cijferzones zijn geen wijzigingen gemeten.':'PNG ontvangen. Controleer de pixelmeting.');
  }catch(e){if(seq===generation)status(e.message||'Renderen mislukt.');}
  finally{if(seq===generation)$('generate').disabled=false;}
}
$('renderMode')?.addEventListener('change',()=>{updateSheets();if(allowed)void render();});
$('settings').addEventListener('submit',e=>{e.preventDefault();void render();});
document.querySelectorAll('[data-pair]').forEach(btn=>btn.addEventListener('click',()=>{const [a,b]=btn.dataset.pair.split(',');$('start').value=a;$('end').value=b;void render();}));
$('zoom').addEventListener('input',zoom);$('area').addEventListener('change',zoom);
$('download').addEventListener('click',()=>{if(currentUrl){const a=document.createElement('a');a.href=currentUrl;a.download=currentName;a.click();}});
if(sb){sb.auth.onAuthStateChange(event=>{if(event==='SIGNED_OUT'){++generation;allowed=false;clearResult();$('lab').hidden=true;$('generate').disabled=false;status('Uitgelogd.');}});}
void check();