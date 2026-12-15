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
function portalDb({termsDone=false,privacyDone=false}={}){
 const inserts=[];
 const saved=new Set();
 if(termsDone)saved.add('optsch_terms_acceptances');
 if(privacyDone)saved.add('optsch_privacy_acknowledgements');
 return {inserts,from(table){
  if(table.endsWith('_releases')){
   const release=table==='optsch_terms_releases'?first:{...first,version:'2.0'};
   return {select:()=>({order:()=>({limit:()=>({single:async()=>({data:release,error:null})})})})};
  }
  return {
   select:()=>({eq:(_key,version)=>({maybeSingle:async()=>({data:saved.has(table)?{version}:null,error:null})})}),
   insert:async row=>{inserts.push([table,row.version]);saved.add(table);return {error:null};}
  };
 }};
}
test('Both missing documents and either missing document share one confirmation page',async()=>{
 for(const termsDone of [false,true])for(const privacyDone of [false,true]){
  let url;
  globalThis.location={hostname:'optsch.eu',origin:'https://optsch.eu',replace:v=>{url=new URL(v);}};
  const db=portalDb({termsDone,privacyDone});
  const ready=await terms.require(db,'/osc/?seizoen=2027#uitslagen');
  assert.equal(ready,termsDone&&privacyDone);
  assert.deepEqual(db.inserts,[]);
  if(ready){assert.equal(url,undefined);continue;}
  assert.equal(url.pathname,'/voorwaarden/akkoord.html');
  assert.equal(url.searchParams.get('next'),'/osc/?seizoen=2027#uitslagen');
 }
});

const fs=require('node:fs');
const vm=require('node:vm');
const source=file=>fs.readFileSync(require('node:path').join(__dirname,file),'utf8');
async function openForm(db){
 const elements={accepted:{checked:false},acknowledged:{checked:false}};
 const button={};
 const form={elements,hidden:true,querySelector:()=>button,addEventListener:(_,handler)=>{form.submit=()=>handler({preventDefault(){}});}};
 const nodes={'accept-form':form,logout:{addEventListener(){}}};
 let target;
 const location={href:'https://optsch.eu/voorwaarden/akkoord.html?next=%2Fprofiel%2F',origin:'https://optsch.eu',replace:v=>{target=v;}};
 db.auth={getSession:async()=>({data:{session:{user:{id:'test'}}}})};
 const ctx={URL,location,document:{getElementById:id=>nodes[id]??={}},window:{supabase:{createClient:()=>db}}};
 vm.createContext(ctx);
 vm.runInContext(source('terms.js'),ctx);
 vm.runInContext(source('voorwaarden/akkoord.js'),ctx);
 await new Promise(resolve=>setImmediate(resolve));
 return {form,nodes,elements,button,target:()=>target};
}
test('One explicit submission records two independent versions with separate document links',async()=>{
 const db=portalDb();
 const {form,nodes,elements,target}=await openForm(db);
 assert.equal(form.hidden,false);
 assert.equal(nodes['terms-link'].href,'https://optsch.eu/voorwaarden/v1.0.html');
 assert.equal(nodes['privacy-link'].href,'https://optsch.eu/privacystatement/v2.0.html');
 elements.accepted.checked=true;
 await form.submit();
 assert.deepEqual(db.inserts,[]);
 elements.acknowledged.checked=true;
 await Promise.all([form.submit(),form.submit()]);
 assert.deepEqual(db.inserts,[['optsch_terms_acceptances','1.0'],['optsch_privacy_acknowledgements','2.0']]);
 assert.equal(target(),'/profiel/');
});
test('Previously confirmed versions require no extra click or duplicate write',async()=>{
 for(const termsDone of [true,false]){
  const db=portalDb({termsDone,privacyDone:!termsDone});
  const {form,nodes,elements,target}=await openForm(db);
  assert.equal(nodes[termsDone?'terms-check':'privacy-check'].hidden,true);
  elements[termsDone?'acknowledged':'accepted'].checked=true;
  await form.submit();
  assert.deepEqual(db.inserts,termsDone?[['optsch_privacy_acknowledgements','2.0']]:[['optsch_terms_acceptances','1.0']]);
  assert.equal(target(),'/profiel/');
 }
 const db=portalDb({termsDone:true,privacyDone:true});
 const screen=await openForm(db);
 assert.equal(screen.form.hidden,true);
 assert.equal(screen.target(),'/profiel/');
 assert.deepEqual(db.inserts,[]);
});
test('The legacy statement route forwards only allowed destinations',()=>{
 for(const next of ['/supercup/?jaar=2026','https://invalid.example/']){
  let target;
  const location={href:'https://optsch.eu/privacystatement/kennisname.html?next='+encodeURIComponent(next),origin:'https://optsch.eu',replace:url=>{target=new URL(url,location.href);}};
  vm.runInNewContext(source('privacystatement/kennisname.js'),{location,OPTSCHTerms:terms,URL});
  assert.equal(target.pathname,'/voorwaarden/akkoord.html');
  assert.equal(target.searchParams.get('next'),next.startsWith('/')?next:'/');
 }
});
