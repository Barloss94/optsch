(function(){
"use strict";
if(window.__optschSharedNavLoaded)return;
window.__optschSharedNavLoaded=true;
const portalBase=new URL('./',document.currentScript?.src||new URL('../',location.href)).href;
const names={ranking:'Ranking',osc:'OSC',ohc:'Heads-Up Cup',supercup:'Supercup'};
const module=Object.keys(names).find(key=>location.pathname.includes('/'+key+'/'))||'ranking';
function link(label,path){const a=document.createElement('a');a.textContent=label;a.href=new URL(path,portalBase).href;return a;}
function insert(){
 if(document.getElementById('optsch-global-nav'))return;
 const nav=document.createElement('nav');nav.id='optsch-global-nav';nav.dataset.competition=module;nav.setAttribute('aria-label','OPTSCH algemene navigatie');
 const style=document.createElement('style');style.textContent=`
 #optsch-global-nav{--nav-bg:#12261b;--nav-ink:#ead39a;--nav-line:#47614e;position:relative;z-index:90;background:var(--nav-bg);color:var(--nav-ink);border-bottom:1px solid var(--nav-line);padding:10px max(16px,calc((100% - 1140px)/2));display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:8px;font:600 13px/1.5 system-ui,sans-serif}
 #optsch-global-nav[data-competition="ranking"]{--nav-bg:#171518;--nav-ink:#ffb36b;--nav-line:#69442e}
 #optsch-global-nav[data-competition="osc"]{--nav-bg:#101827;--nav-ink:#ffaf62;--nav-line:#284873}
 #optsch-global-nav[data-competition="ohc"]{--nav-bg:#211b2a;--nav-ink:#f2d5a5;--nav-line:#655569}
 #optsch-global-nav a{color:var(--nav-ink)!important;text-decoration:none!important;padding:6px 0}
 #optsch-global-nav a:hover{text-decoration:underline!important}#optsch-global-nav .optsch-nav-right{display:flex;align-items:center;gap:12px;flex-wrap:wrap;min-width:0}
 #optsch-global-nav details{position:relative}#optsch-global-nav summary{cursor:pointer;list-style:none;border:1px solid var(--nav-line);border-radius:8px;padding:7px 10px}
 #optsch-global-nav .optsch-switch-list{position:absolute;top:calc(100% + 6px);right:0;min-width:185px;display:grid;gap:3px;padding:10px;background:var(--nav-bg);border:1px solid var(--nav-line);border-radius:10px;box-shadow:0 12px 30px #0005}
 #optsch-global-nav .optsch-switch-list a{padding:9px}#optsch-global-nav .optsch-switch-list a[aria-current]{background:rgba(255,255,255,.09);border-radius:6px}
 #optsch-global-nav #optsch-season-toggle,#optsch-global-nav #optsch-settings-toggle{margin:0;color:var(--nav-ink);background:var(--nav-bg);border-color:var(--nav-line);font:inherit;min-height:36px}
 @media(max-width:620px){#optsch-global-nav{padding:9px 14px;gap:6px}#optsch-global-nav .optsch-nav-right{gap:10px;flex-basis:100%}#optsch-global-nav .optsch-switch-list{left:0;right:auto}}
 @media print{#optsch-global-nav{display:none!important}}
 `;
 const home=link('← OPTSCH','./');
 const right=document.createElement('span');right.className='optsch-nav-right';
 const switcher=document.createElement('details');const summary=document.createElement('summary');summary.textContent=names[module]+' ▾';switcher.append(summary);
 const list=document.createElement('span');list.className='optsch-switch-list';
 for(const [key,name] of Object.entries(names)){const a=link(name,key+'/');if(key===module)a.setAttribute('aria-current','page');list.append(a);}
 switcher.append(list);
 document.addEventListener('click',e=>{if(!switcher.contains(e.target))switcher.open=false;});
 switcher.addEventListener('keydown',e=>{if(e.key==='Escape'){switcher.open=false;summary.focus();}});
 right.append(switcher,link('Mijn profiel','profiel/'),link('Meldingen','meldingen/'));
 nav.append(home,right);document.head.append(style);document.body.prepend(nav);
}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',insert,{once:true});else insert();
})();