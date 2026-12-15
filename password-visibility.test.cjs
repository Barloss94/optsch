const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const {toggle,hideAll}=require('./password-visibility.js');
function fixture(){
 const attrs={};
 const input={type:'password',value:'Example123!',disabled:false};
 const button={disabled:false,setAttribute(k,v){attrs[k]=v;},closest(){return {querySelector(){return input;}};}};
 return {input,button,attrs};
}
test('show/hide preserves value and updates accessible labels',()=>{
 const {input,button,attrs}=fixture();
 toggle(input,button);
 assert.equal(input.type,'text');assert.equal(attrs['aria-pressed'],'true');assert.equal(attrs['aria-label'],'Wachtwoord verbergen');
 toggle(input,button);
 assert.equal(input.type,'password');assert.equal(attrs['aria-pressed'],'false');assert.equal(attrs['aria-label'],'Wachtwoord tonen');assert.equal(input.value,'Example123!');
});
test('fields operate independently and disabled fields do not toggle',()=>{
 const a=fixture(),b=fixture();
 toggle(a.input,a.button);assert.equal(b.input.type,'password');
 b.input.disabled=true;toggle(b.input,b.button);assert.equal(b.input.type,'password');
});
test('reset and page navigation can hide all fields',()=>{
 const a=fixture(),b=fixture();toggle(a.input,a.button);toggle(b.input,b.button);
 hideAll({querySelectorAll(){return [a.button,b.button];}});
 assert.equal(a.input.type,'password');assert.equal(b.input.type,'password');
});
test('static password fields all have non-submit toggles',()=>{
 for(const [path,count] of [['index.html',3],['registreren/index.html',2],['sources/ohc/index.html',1]]){
  const html=fs.readFileSync(path,'utf8');
  assert.equal((html.match(/<input[^>]*type="password"/g)||[]).length,count,path);
  assert.equal((html.match(/<button type="button" class="password-toggle" data-password-toggle/g)||[]).length,count,path);
  assert.match(html,/password-visibility\.js\?v=1/);
 }
});
