const test=require('node:test');
const assert=require('node:assert/strict');
const {allowed,validate,CONFIRM}=require('./account-verwijderen.js');
test('Current full name can be kept, shortened or hidden',()=>{for(const choice of ['full','short','anonymous'])assert.equal(allowed('full',choice),true);});
test('Current short name cannot be made full in removal flow',()=>{assert.equal(allowed('short','full'),false);assert.equal(allowed('short','short'),true);assert.equal(allowed('short','anonymous'),true);});
test('Unknown choices rejected',()=>{for(const c of ['other','__proto__',null,''])assert.equal(allowed('full',c),false);});
test('Typed confirmation, acknowledgement and password required',()=>{assert.throws(()=>validate('full','anonymous','VERWIJDER',true,true,'pw'));assert.throws(()=>validate('full','anonymous',CONFIRM,false,true,'pw'));assert.throws(()=>validate('full','anonymous',CONFIRM,true,true,''));assert.doesNotThrow(()=>validate('full','anonymous',CONFIRM,true,true,'pw'));});

test('Player must acknowledge an irreversible reset of all new-account history',()=>assert.throws(()=>validate('full','anonymous',CONFIRM,true,false,'pw'),/Bevestig/));
