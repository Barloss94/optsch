const test=require('node:test');
const assert=require('node:assert/strict');
const rules=require('../password-rules.js');
const {changePassword}=require('./wachtwoord-wijzigen.js');
test('current password is required and sent to auth server only when validation passes',async()=>{
 const calls=[],auth={updateUser:async p=>{calls.push(p);return {error:null}}};
 assert.match(await changePassword(auth,rules,'','Ab1!cd','Ab1!cd'),/huidige/);
 assert.match(await changePassword(auth,rules,'old','Ab1!c','Ab1!c'),/6 tekens/);
 assert.match(await changePassword(auth,rules,'Ab1!cd','Ab1!cd','Ab1!cd'),/verschillen/);
 assert.equal(calls.length,0);
 assert.equal(await changePassword(auth,rules,'old','Ab1!cd','Ab1!cd'),'');
 assert.deepEqual(calls,[{password:'Ab1!cd',current_password:'old'}]);
});
test('auth server refusals have understandable messages',async()=>{
 for(const [error,pattern] of [[{code:'current_password_mismatch'},/onjuist/],[{code:'weak_password',reasons:['pwned']},/datalek/],[{code:'same_password'},/verschillen/]]){
  assert.match(await changePassword({updateUser:async()=>({error})},rules,'old','Ab1!cd','Ab1!cd'),pattern);
 }
});
