const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const context=vm.createContext({URL,URLSearchParams,location:{href:'https://optsch.eu/',hash:''},document:{addEventListener(){}}});
vm.runInContext(fs.readFileSync(require('node:path').join(__dirname,'app.js'),'utf8'),context);
const msg=(error,stage)=>context.recoveryError(error,stage);
test('same password exact reason',()=>assert.match(msg({code:'same_password'}),/hetzelfde als je huidige wachtwoord/));
test('weak password reasons',()=>{for(const [reason,pattern] of [['length',/te kort/],['characters',/tekens/],['pwned',/datalek/]])assert.match(msg({code:'weak_password',reasons:[reason]}),pattern);});
test('expired link and invalid session',()=>{assert.match(msg({code:'otp_expired'}),/herstellink is verlopen/);assert.match(msg({code:'refresh_token_not_found'}),/niet meer geldig/);assert.match(msg({name:'AuthSessionMissingError'}),/sessie ontbreekt/);});
test('mail restrictions and rate limits',()=>{assert.match(msg({code:'email_address_not_authorized'},'request'),/mailserver/);assert.match(msg({code:'over_email_send_rate_limit'},'request'),/te veel herstelmails/);});
test('public request does not reveal accounts',()=>{for(const code of ['user_not_found','user_banned','email_not_confirmed','invalid_credentials'])assert.equal(msg({code},'request'),msg({code:'user_not_found'},'request'));});
test('network and unknown failures',()=>{assert.match(msg({name:'AuthRetryableFetchError'}),/verbinding/);assert.match(msg({status:503}),/storing/);assert.match(msg({code:'new_code',message:'PRIVATE'}),/new_code/);assert.doesNotMatch(msg({code:'new_code',message:'PRIVATE'}),/PRIVATE/);});
test('validation',()=>{assert.match(msg({code:'validation_failed'},'request'),/e-mailadres/);assert.match(msg({code:'validation_failed'},'save'),/wachtwoord/);});

test('central return only permits same-origin OSC and OHC pages',()=>{
 const home='https://optsch.eu/';
 const next=value=>context.competitionReturn(home+'?next='+encodeURIComponent(value));
 assert.equal(next('/osc/?beheer=1#uitslagen'),home+'osc/?beheer=1#uitslagen');
 assert.equal(next('/ohc/#schema'),home+'ohc/#schema');
 for(const value of ['https://evil.example/osc/','//evil.example/ohc/','javascript:alert(1)','/ranking/','/osc/../','/osc/other','https://user@optsch.eu/ohc/'])assert.equal(next(value),null,value);
});

test('registration buttons escape user content and make refusal final for the removed profile',()=>{
 const guest={id:'guest-1',display_name:'<script>test</script>',email:'guest@example.invalid',reason:'<img src=x onerror=alert(1)>'};
 const pending=context.renderGuestRows([guest]);
 assert.match(pending,/data-approve-guest="guest-1"/);
 assert.match(pending,/data-reject-guest="guest-1"/);
 assert.doesNotMatch(pending,/<script>/);
 const rejected=context.renderGuestRows([guest],true);
 assert.match(rejected,/Profiel verwijderd/);
 assert.match(rejected,/&lt;img src=x onerror=alert\(1\)&gt;/);
 assert.doesNotMatch(rejected,/data-approve-guest/);
 assert.doesNotMatch(rejected,/data-reopen-guest/);
});
