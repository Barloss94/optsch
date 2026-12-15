(function(){
'use strict';
function setVisibility(input,button,visible){
 input.type=visible?'text':'password';
 button.setAttribute('aria-pressed',String(visible));
 const label=visible?'Wachtwoord verbergen':'Wachtwoord tonen';
 button.setAttribute('aria-label',label);
 button.setAttribute('title',label);
}
function toggle(input,button){
 if(!input||!button||input.disabled||button.disabled)return;
 setVisibility(input,button,input.type==='password');
}
function hideAll(root){
 root.querySelectorAll('[data-password-toggle]').forEach(button=>{
  const input=button.closest('.password-field')?.querySelector('input');
  if(input)setVisibility(input,button,false);
 });
}
if(typeof module!=='undefined'&&module.exports)module.exports={setVisibility,toggle,hideAll};
if(typeof document==='undefined')return;
document.addEventListener('click',event=>{
 const button=event.target.closest?.('[data-password-toggle]');
 if(!button)return;
 const input=button.closest('.password-field')?.querySelector('input');
 toggle(input,button);
});
document.addEventListener('reset',event=>hideAll(event.target));
window.addEventListener('pagehide',()=>hideAll(document));
window.addEventListener('pageshow',()=>hideAll(document));
})();