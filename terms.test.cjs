const test=require('node:test');
const assert=require('node:assert/strict');
const terms=require('./terms.js');
const first={version:'1.0',acceptance_version:'1.0',effective_on:'2027-01-01',summary:'Eerste versie'};
function dbStub(release,records=[]){
 const inserted=[];
 return {inserted,from(table){
  if(table==='optsch_terms_releases')return {select:()=>({order:()=>({limit:()=>({single:async()=>({data:release,error:null})})})})};
  return {select:()=>({eq:(_key,version)=>({maybeSingle:async()=>({data:records.find(r=>r.version===version)||null,error:null})})}),insert:async row=>{inserted.push(row);records.push({...row,accepted_at:'server-time'});return {error:null};}};
 }};
}
test('A legacy website is not subject to portal terms gate',async()=>{globalThis.location={hostname:'barloss94.github.io'};assert.equal(await terms.require(null),true);});
test('Return path remains on the portal and in an allowed section',()=>{const origin='https://optsch.eu';assert.equal(terms.safeNext('/ranking/?x=1',origin),'/ranking/?x=1');for(const url of ['https://evil.invalid','//evil.invalid','/unknown','https://x@optsch.eu/ranking/'])assert.equal(terms.safeNext(url,origin),'/');});
test('Current required version is checked and never accepted automatically',async()=>{const db=dbStub(first);assert.equal(await terms.accepted(db),null);assert.deepEqual(db.inserted,[]);await terms.accept(db,first);assert.deepEqual(db.inserted,[{version:'1.0'}]);assert.ok(await terms.accepted(db));});
test('Cosmetic release retains prior acceptance; substantial revision requires new acknowledgement',async()=>{const rows=[{version:'1.0',accepted_at:'server-time'}];assert.ok(await terms.accepted(dbStub({...first,version:'1.1'},rows)));assert.equal(await terms.accepted(dbStub({...first,version:'2.0',acceptance_version:'2.0'},rows)),null);});
test('Reject acknowledgement when the release changed after rendering',async()=>{const db=dbStub({...first,version:'2.0',acceptance_version:'2.0'});await assert.rejects(terms.accept(db,first),/gewijzigd/);assert.deepEqual(db.inserted,[]);});
test('Missing acceptance redirects to guest acknowledgement, preserving route',async()=>{let target;globalThis.location={hostname:'optsch.eu',origin:'https://optsch.eu',pathname:'/ranking/',search:'?x=1',replace:v=>{target=v}};assert.equal(await terms.require(dbStub(first)),false);assert.equal(new URL(target).pathname,'/voorwaarden/akkoord.html');assert.equal(new URL(target).searchParams.get('next'),'/ranking/?x=1');});

const privacy=globalThis.OPTSCHPrivacyStatement;
test('Privacy acknowledgement is separate and versioned',async()=>{const rows=[];const db={from(table){if(table==='optsch_privacy_releases')return {select:()=>({order:()=>({limit:()=>({single:async()=>({data:first,error:null})})})})};assert.equal(table,'optsch_privacy_acknowledgements');return {select:()=>({eq:(_key,version)=>({maybeSingle:async()=>({data:rows.find(r=>r.version===version)||null,error:null})})}),insert:async row=>{rows.push(row);return {error:null};}};}};assert.equal(await privacy.acknowledged(db),null);await assert.rejects(privacy.acknowledge(db,{version:'0.9'}),/gewijzigd/);await privacy.acknowledge(db,first);assert.deepEqual(rows,[{version:'1.0'}]);assert.ok(await privacy.acknowledged(db));});
test('Missing privacy acknowledgement redirects to separate screen',async()=>{let target;globalThis.location={hostname:'optsch.eu',origin:'https://optsch.eu',pathname:'/ranking/',search:'',replace:v=>{target=v}};const db={from(table){if(table.endsWith('_releases'))return {select:()=>({order:()=>({limit:()=>({single:async()=>({data:first,error:null})})})})};return {select:()=>({eq:()=>({maybeSingle:async()=>({data:table==='optsch_terms_acceptances'?{version:'1.0'}:null,error:null})})})};}};assert.equal(await terms.require(db),false);assert.equal(new URL(target).pathname,'/privacystatement/kennisname.html');});
