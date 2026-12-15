const test=require('node:test');
const assert=require('node:assert/strict');
const {checks,validate,SYMBOLS}=require('./password-rules.js');
test('empty password does not pass any requirement',()=>assert.ok(checks('','').every(r=>!r.ok)));
test('length and symbol are mandatory independently',()=>{
 assert.match(validate('abc!','abc!'),/8 tekens/);
 assert.match(validate('abcdefgh','abcdefgh'),/leesteken/);
 assert.equal(validate('abcdefgh!','abcdefgh!'),'');
});
test('all supported punctuation is accepted; spaces and emoji are not punctuation',()=>{
 for(const symbol of SYMBOLS)assert.equal(validate('abcdefgh'+symbol,'abcdefgh'+symbol),'');
 for(const password of ['abcdefgh ','abcdefgh🙂','abcdefghé'])assert.match(validate(password,password),/leesteken/);
});
test('matching confirmation and different current password',()=>{
 assert.match(validate('abcdefgh!','abcdefgh?'),/niet overeen/);
 assert.match(validate('abcdefgh!','abcdefgh!','abcdefgh!'),/verschillen/);
 assert.equal(validate('abcdefgh!','abcdefgh!','abcdefgh?'),'');
});
test('no confirmation is required when none is applicable',()=>assert.equal(validate('abcdefgh!'),''));
test('individual check marks reflect edited inputs',()=>{
 assert.deepEqual(checks('abcdefgh!','abcdefgh?').map(r=>r.ok),[true,true,false]);
 assert.deepEqual(checks('abcdefgh!','abcdefgh!').map(r=>r.ok),[true,true,true]);
});
