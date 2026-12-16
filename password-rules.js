(function(root){
'use strict';
const SYMBOLS="!@#$%^&*()_+-=[]{};'\\:\"|<>?,./`~";
const MIN_LENGTH=6;
function checks(password='',confirmation=null,current=null){
 const rules=[
  {id:'length',label:'Minimaal 6 tekens',ok:password.length>=MIN_LENGTH,error:'Je wachtwoord moet minimaal 6 tekens bevatten.'},
  {id:'lower',label:'Minimaal één kleine letter',ok:/[a-z]/.test(password),error:'Gebruik minimaal één kleine letter.'},
  {id:'upper',label:'Minimaal één hoofdletter',ok:/[A-Z]/.test(password),error:'Gebruik minimaal één hoofdletter.'},
  {id:'digit',label:'Minimaal één cijfer',ok:/[0-9]/.test(password),error:'Gebruik minimaal één cijfer.'},
  {id:'symbol',label:'Minimaal één leesteken of speciaal teken (bijv. ! ? @ #)',ok:[...password].some(c=>SYMBOLS.includes(c)),error:'Je wachtwoord moet minimaal één leesteken of speciaal teken bevatten, bijvoorbeeld !, ? of @.'}
 ];
 if(confirmation!==null)rules.push({id:'match',label:'Beide wachtwoorden komen overeen',ok:password.length>0&&password===confirmation,error:'De twee wachtwoorden komen niet overeen.'});
 if(current!==null)rules.push({id:'different',label:'Verschilt van het huidige wachtwoord',ok:password.length>0&&current.length>0&&password!==current,error:'Je nieuwe wachtwoord moet verschillen van je huidige wachtwoord.'});
 return rules;
}
function validate(password,confirmation=null,current=null){return checks(password,confirmation,current).find(rule=>!rule.ok)?.error||'';}
function authError(error){
 const code=error?.code;
 if(code==='weak_password'||error?.name==='AuthWeakPasswordError'){
  const reasons=Array.isArray(error?.reasons)?error.reasons:[];
  if(reasons.includes('pwned'))return 'Dit wachtwoord is bekend uit een datalek. Kies een uniek wachtwoord.';
  if(reasons.includes('length'))return 'Het wachtwoord is te kort.';
  if(reasons.includes('characters'))return 'Gebruik kleine letters, hoofdletters, cijfers en speciale tekens.';
  return 'Kies een sterker, uniek wachtwoord.';
 }
 if(code==='current_password_mismatch'||code==='invalid_credentials')return 'Het huidige wachtwoord is onjuist.';
 if(code==='current_password_required')return 'Vul je huidige wachtwoord in.';
 if(code==='same_password')return 'Je nieuwe wachtwoord moet verschillen van je huidige wachtwoord.';
 if(code==='session_not_found'||code==='session_expired'||error?.status===401)return 'Je sessie is verlopen. Log opnieuw in.';
 if(error?.status===429||code==='over_request_rate_limit')return 'Te veel pogingen. Probeer het later opnieuw.';
 return 'Het wachtwoord kon niet worden gewijzigd. Probeer opnieuw of neem contact op met een beheerder.';
}
function mount(form){
 const list=form.querySelector('[data-password-rules]');
 if(!list||list.dataset.mounted)return;
 const password=form.elements.namedItem(form.dataset.passwordField||'password');
 const confirmation=form.elements.namedItem(form.dataset.passwordConfirm||'confirm');
 const current=form.dataset.passwordCurrent?form.elements.namedItem(form.dataset.passwordCurrent):null;
 if(!password||!confirmation)return;
 list.dataset.mounted='true';
 function refresh(){
  const rules=checks(password.value,confirmation.value,current?current.value:null);
  for(const rule of rules){
   const item=list.querySelector('[data-rule="'+rule.id+'"]');
   if(!item)continue;
   item.dataset.passed=String(rule.ok);
   item.querySelector('.password-rule-icon').textContent=rule.ok?'✓':'○';
   item.setAttribute('aria-label',rule.label+': '+(rule.ok?'Voldaan':'Nog niet voldaan'));
  }
 }
 for(const rule of checks('','',current?'':null)){
  const item=document.createElement('li');item.dataset.rule=rule.id;
  const icon=document.createElement('span');icon.className='password-rule-icon';icon.setAttribute('aria-hidden','true');
  item.append(icon,document.createTextNode(rule.label));list.append(item);
 }
 form.addEventListener('input',refresh);
 form.addEventListener('change',refresh);
 form.addEventListener('reset',()=>setTimeout(refresh,0));
 window.addEventListener('pageshow',refresh);
 refresh();
}
const api={checks,validate,authError,mount,MIN_LENGTH,SYMBOLS};
root.OPTSCHPasswordRules=api;
if(typeof module!=='undefined'&&module.exports)module.exports=api;
if(typeof document!=='undefined'){
 const init=()=>document.querySelectorAll('form[data-password-checklist]').forEach(mount);
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init,{once:true});else init();
}
})(globalThis);
