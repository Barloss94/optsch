import test from 'node:test';
import assert from 'node:assert/strict';
import {rankingSeasonLogo,rankingJubileeEligible,rankingLogoRules,rankingDisplayLogo} from './seasonLogo.mjs';
import {readFileSync} from 'node:fs';
const assets = Object.fromEntries([...Array.from({length:10},(_,i)=>i+2), '5-jubileum','10-jubileum'].map(n=>['../assets/season-logos/ranking-season-'+n+'.png','logo-'+n]));
test('Seizoen 2 t/m 11 volgen het gekozen Rankingjaar',()=>{
 for(let year=2026;year<=2035;year++) assert.equal(rankingSeasonLogo({year},assets).url,'logo-'+(year-2024));
});
test('Geen logo van een ander seizoen bij onbekende of ontbrekende artwork',()=>{
 for(const season of [null, {year:2025},{year:2036}]) assert.equal(rankingSeasonLogo(season,assets),null);
 assert.equal(rankingSeasonLogo({year:2027},{}),null);
});
test('Jubileum is alleen een optie voor seizoen 5 en 10; normaal is standaard',()=>{
 for(const year of [2029,2034]){
  const season={year,variable_rules:{ranking_logo_variant:'jubileum'}};
  assert.equal(rankingSeasonLogo(season,assets).url,'logo-'+(year-2024)+'-jubileum');
  assert.equal(rankingSeasonLogo({year},assets).url,'logo-'+(year-2024));
 }
 assert.equal(rankingSeasonLogo({year:2030,variable_rules:{ranking_logo_variant:'jubileum'}},assets).url,'logo-6');
 assert.equal(rankingSeasonLogo({year:2029,variable_rules:{ranking_logo_variant:'jubileum'}},{'../assets/season-logos/ranking-season-5.png':'regular'}).url,'regular');
});

test('Alle twaalf daadwerkelijke bestanden zijn aanwezig en hebben een PNG-signatuur',()=>{
 for(const n of [...Array.from({length:10},(_,i)=>i+2),'5-jubileum','10-jubileum']){
   const file=readFileSync(new URL('../assets/season-logos/ranking-season-'+n+'.png',import.meta.url));
   assert.ok(file.length>10000);
   assert.equal(file.subarray(0,8).toString('hex'),'89504e470d0a1a0a');
 }
});
test('Een jubileumkeuze bewaart alle overige regels en is beperkt tot actieve jubileumseizoenen',()=>{
 const original={year:2029,is_active:true,variable_rules:{payments_enabled:false,periods:[1,2]}};
 assert.deepEqual(rankingLogoRules(original,'jubileum'),{payments_enabled:false,periods:[1,2],ranking_logo_variant:'jubileum'});
 assert.equal(original.variable_rules.ranking_logo_variant,undefined);
 assert.equal(rankingLogoRules({...original,year:2034},'normal').ranking_logo_variant,'normal');
 assert.equal(rankingJubileeEligible({year:2027}),false);
 for(const season of [{...original,is_active:false},{...original,year:2030}]) assert.throws(()=>rankingLogoRules(season,'jubileum'));
 assert.throws(()=>rankingLogoRules(original,'other'));
});

test('Oude seizoenen tonen het algemene logo; geen verkeerd seizoen als archieflogo',()=>{
 const generic={...assets,'../assets/season-logos/ranking-logo.png':'generic'};
 for(const season of [null,{year:2025},{year:2026},{year:2036}]) assert.equal(rankingDisplayLogo(season,generic).url,'generic');
 assert.equal(rankingDisplayLogo({year:2027},generic).url,'logo-3');
 assert.equal(rankingDisplayLogo({year:2029,variable_rules:{ranking_logo_variant:'jubileum'}},generic).url,'logo-5-jubileum');
 assert.equal(rankingDisplayLogo({year:2026},assets).url,'logo-2');
 assert.equal(rankingDisplayLogo({year:2026},generic).url,'logo-2');
 assert.equal(rankingDisplayLogo({year:2025},assets),null);
 assert.equal(rankingDisplayLogo({year:2036},assets),null);
});
