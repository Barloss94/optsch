(function(){
  "use strict";
  if(window.__optschSharedNavLoaded)return;
  window.__optschSharedNavLoaded=true;
  // Ondersteunt zowel een GitHub Pages projectpad als een eigen hoofddomein.
  const portalBase=new URL('./',document.currentScript?.src || new URL('../',location.href)).href;
  function insert(){
    if(document.getElementById('optsch-global-nav'))return;
    const nav=document.createElement('nav');
    nav.id='optsch-global-nav';
    nav.setAttribute('aria-label','Terug naar OPTSCH');
    const style=document.createElement('style');
    style.textContent='#optsch-global-nav{position:relative;z-index:99999;background:#12261b;color:#ead39a;border-bottom:1px solid #6f5c34;padding:9px 16px;display:flex;justify-content:space-between;align-items:center;gap:12px;font:600 13px/1.5 system-ui,sans-serif}#optsch-global-nav a{color:#ead39a!important;text-decoration:none!important}#optsch-global-nav a:hover{text-decoration:underline!important}';
    const home=document.createElement('a');home.href=portalBase;home.textContent='OPTSCH · Naar overzicht';
    const label=document.createElement('span');label.textContent=location.pathname.includes('/ranking/')?'Ranking':location.pathname.includes('/osc/')?'OSC':location.pathname.includes('/supercup/')?'Supercup':'Heads-Up Cup';
    const profile=document.createElement('a');profile.href=new URL('profiel/',portalBase).href;
    profile.textContent='Mijn profiel';profile.setAttribute('aria-label','Open mijn OPTSCH-profiel');
    const right=document.createElement('span');right.style.cssText='display:flex;align-items:center;gap:12px';
    const notifications=document.createElement('a');notifications.href=new URL('meldingen/',portalBase).href;notifications.textContent='Meldingen';notifications.setAttribute('aria-label','Open OPTSCH-meldingencentrum');
    right.append(profile,notifications,label);nav.append(home,right);document.head.append(style);document.body.prepend(nav);
  }
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',insert,{once:true});else insert();
})();