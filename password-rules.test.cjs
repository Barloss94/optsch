const test=require('node:test');
const assert=require('node:assert/strict');
const {checks,validate,SYMBOLS,MIN_LENGTH}=require('./password-rules.js');
test('empty password does not pass any requirement',()=>assert.ok(checks('','').every(r=>!r.ok)));
test('six-character minimum and four character classes',()=>{
 assert.equal(MIN_LENGTH,6);
 assert.match(validate('Aa1!b','Aa1!b'),/6 tekens/);
 assert.match(validate('AA1!BC','AA1!BC'),/kleine letter/);
 assert.match(validate('aa1!bc','aa1!bc'),/hoofdletter/);
 assert.match(validate('Aaa!bc','Aaa!bc'),/cijfer/);
 assert.match(validate('Aaa1bc','Aaa1bc'),/leesteken/);
 assert.equal(validate('Aa1!bc','Aa1!bc'),'');
});
test('all supported punctuation is accepted; spaces and emoji are not punctuation',()=>{
 for(const symbol of SYMBOLS)assert.equal(validate('Abcde1'+symbol,'Abcde1'+symbol),'');
 for(const password of ['Abcde1 ','Abcde1🙂','Abcde1é'])assert.match(validate(password,password),/leesteken/);
});
test('matching confirmation and different current password',()=>{
 assert.match(validate('Abcde1!','Abcde1?'),/niet overeen/);
 assert.match(validate('Abcde1!','Abcde1!','Abcde1!'),/verschillen/);
 assert.equal(validate('Abcde1!','Abcde1!','Abcde1?'),'');
});
test('no confirmation is required when none is applicable',()=>assert.equal(validate('Abcde1!'),''));
test('individual check marks reflect edited inputs',()=>{
 assert.deepEqual(checks('Abcde1!','Abcde1?').map(r=>r.ok),[true,true,true,true,true,false]);
 assert.deepEqual(checks('Abcde1!','Abcde1!').map(r=>r.ok),[true,true,true,true,true,true]);
});