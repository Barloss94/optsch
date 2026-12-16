const test=require('node:test');
const assert=require('node:assert/strict');
const {registrationPayload,reRegistrationPayload,registrationError}=require('./registreren.js');
const fields={first_name:' Jan ',last_name:' de Test ',email:' jan@example.invalid ',password:'Test-Password1',confirm_password:'Test-Password1',role:'admin',player_id:'untrusted',terms_accepted:'yes',privacy_acknowledged:'yes'};
const make=(patch={})=>new Map(Object.entries({...fields,...patch}));
test('Only safe name metadata is forwarded; no role or player link',()=>{const p=registrationPayload(make(),'https://optsch.eu/');assert.deepEqual(p,{email:'jan@example.invalid',password:'Test-Password1',options:{emailRedirectTo:'https://optsch.eu/',data:{first_name:'Jan',last_name:'de Test',display_name:'Jan de Test',optsch_terms_version:'1.0',optsch_privacy_version:'1.0'}}});});
test('Reject empty names, invalid email, short and mismatched passwords',()=>{for(const patch of [{first_name:' '},{last_name:''},{email:'invalid'},{password:'short',confirm_password:'short'},{confirm_password:'wrong'}])assert.throws(()=>registrationPayload(make(patch),'https://optsch.eu/'));});
test('Passwords are not trimmed',()=>{assert.equal(registrationPayload(make({password:' Test-Password1 ',confirm_password:' Test-Password1 '}),'https://optsch.eu/').password,' Test-Password1 ');});
test('Rate limit and errors do not expose internal messages',()=>{assert.match(registrationError({status:429}),/te veel/);assert.doesNotMatch(registrationError({message:'internal secret'}),/secret/);});

test('Special character is mandatory',()=>assert.throws(()=>registrationPayload(make({password:'Plainpassword1',confirm_password:'Plainpassword1'}),'https://optsch.eu/'),/leesteken/));

test('Full names required, abbreviations rejected',()=>{for(const patch of [{first_name:'D.'},{last_name:'vd Wielen'},{last_name:'de B.'},{last_name:'F'}])assert.throws(()=>registrationPayload(make(patch),'https://optsch.eu/'),/zonder afkortingen/);for(const [first_name,last_name] of [['Daniël','van der Wielen'],['Barry','de Boer'],['Jordi','Freerks']])assert.equal(registrationPayload(make({first_name,last_name}),'https://optsch.eu/').options.data.display_name,first_name+' '+last_name);});

test('Explicit unchecked terms must be rejected',()=>{for(const value of [undefined,'no',''])assert.throws(()=>registrationPayload(make({terms_accepted:value}),'https://optsch.eu/'),/algemene voorwaarden/);});

test('Explicit privacy acknowledgement is required',()=>{for(const value of [undefined,'no',''])assert.throws(()=>registrationPayload(make({privacy_acknowledged:value}),'https://optsch.eu/'),/privacystatement/);});

test('Configured six-character minimum and all four character groups',()=>{assert.equal(registrationPayload(make({password:'Aa1!bc',confirm_password:'Aa1!bc'}),'https://optsch.eu/').password,'Aa1!bc');for(const password of ['Aa1!b','aa1!bc','AA1!BC','Aaa!bc','Aaa1bc'])assert.throws(()=>registrationPayload(make({password,confirm_password:password}),'https://optsch.eu/'));});

test('Re-registration creates only a fresh profile request and does not ask for a second password',()=>{
 const payload=reRegistrationPayload(make({password:'',confirm_password:''}),'2.0','1.1');
 assert.deepEqual(payload,{p_first_name:'Jan',p_last_name:'de Test',p_terms_version:'2.0',p_privacy_version:'1.1',p_pokerrrr2_id:null});
 assert.throws(()=>reRegistrationPayload(make({first_name:'D.'})));
 assert.throws(()=>reRegistrationPayload(make({terms_accepted:'no'})),/algemene voorwaarden/);
});

test('Optional Pokerrrr2 ID is normalized in both registration paths',()=>{
 for(const tag of [' ab12c ','#ab12c']){
  assert.equal(registrationPayload(make({pokerrrr2_id:tag}),'https://optsch.eu/').options.data.optsch_pokerrrr2_id,'#AB12C');
  assert.equal(reRegistrationPayload(make({pokerrrr2_id:tag})).p_pokerrrr2_id,'#AB12C');
 }
 for(const tag of ['#AB12','#ABC DEF','#ABCDE,#12345','ß1234']){
  assert.throws(()=>registrationPayload(make({pokerrrr2_id:tag}),'https://optsch.eu/'),/Pokerrrr2-ID/);
  assert.throws(()=>reRegistrationPayload(make({pokerrrr2_id:tag})),/Pokerrrr2-ID/);
 }
});
