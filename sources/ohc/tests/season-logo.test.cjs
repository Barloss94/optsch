'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const root=path.join(__dirname,'..');
const html=fs.readFileSync(path.join(root,'index.html'),'utf8');
const inline=html.match(/<script>\s*([\s\S]*?)<\/script>/)[1];
const context=vm.createContext({location:{hash:''},window:{},structuredClone,Date,Intl,Math,console,
 document:{getElementById(){return null}},addEventListener(){},setTimeout(){},clearTimeout(){}});
vm.runInContext(inline.replace(/\ninitialize\(\);\s*$/,''),context);
const run=s=>vm.runInContext(s,context);
const settings=y=>({roundWindows:Array.from({length:5},(_,i)=>({start:y+'-12-01',end:(i===4?y+1:y)+'-12-15'}))});
test('Alle officiële seizoenen hebben een bestaand origineel afbeeldingsbestand',()=>{
 for(let y=2026;y<=2038;y++){
  context.fixture=settings(y);
  const logo=run('ohcLogoForEdition(fixture)');
  const suffix=y===2030?'-jubileum-5':y===2035?'-jubileum-10':'';
  assert.equal(logo,y===2026?'./assets/ohc-logo.avif':'./assets/seasons/ohc-'+y+'-'+(y+1)+suffix+'.png');
  const bytes=fs.readFileSync(path.join(root,logo));
  assert.ok(bytes.length>10000);
  if(y!==2026)assert.equal(bytes.subarray(0,8).toString('hex'),'89504e470d0a1a0a');
 }
});
test('Speelperiodes zijn leidend, de titel is uitsluitend een fallback',()=>{
 context.fixture={...settings(2030),title:'OHC 2035–2036'};
 assert.equal(run('ohcSeasonStart(fixture)'),2030);
 assert.equal(run("ohcSeasonStart({title:'OHC 2035–2036'})"),2035);
 assert.equal(run("ohcSeasonStart({},'OHC 2028/2029')"),2028);
 assert.equal(run("ohcSeasonStart({title:'OHC 2035'})"),null);
 assert.equal(run("ohcLogoForEdition({title:'OHC 2040–2041'})"),null);
 assert.equal(run('ohcLogoForEdition({})'),'./assets/ohc-logo.avif');
});
test('Archief toont het gearchiveerde logo en terugkeer herstelt het actieve logo',()=>{
 context.active=settings(2035);context.archived=settings(2028);
 run("data.settings=active;authUser={id:'test'};archiveRecord={state:{settings:archived}};tab='archief';");
 assert.equal(run('ohcDisplayedLogo()'),'./assets/seasons/ohc-2028-2029.png');
 run("tab='overzicht';");
 assert.equal(run('ohcDisplayedLogo()'),'./assets/seasons/ohc-2035-2036-jubileum-10.png');
});
test('Een seizoenwissel verandert ook het logo van deelposters en hun cachesleutel',async()=>{
 vm.runInContext(fs.readFileSync(path.join(root,'share.js'),'utf8'),context);
 context.Image=class {set src(value){this.url=value;this.onload()}};
 context.first=settings(2027);context.second=settings(2030);
 run('data.settings=first;');
 const a=await run('getOhcShareLogo()');
 const k1=run("shareContextKey({type:'prijzen',round:null})");
 run('data.settings=second;');
 const b=await run('getOhcShareLogo()');
 const k2=run("shareContextKey({type:'prijzen',round:null})");
 assert.match(a.url,/2027-2028\.png$/);
 assert.match(b.url,/2030-2031-jubileum-5\.png$/);
 assert.notEqual(k1,k2);
});
