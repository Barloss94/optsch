import test from 'node:test';
import assert from 'node:assert/strict';
import {rankingSeasonLogo} from './seasonLogo.mjs';
const assets = Object.fromEntries([...Array.from({length:9},(_,i)=>i+3), '5-jubileum','10-jubileum'].map(n=>['../assets/season-logos/ranking-season-'+n+'.png','logo-'+n]));
test('Seizoen 3 t/m 11 volgen het gekozen Rankingjaar',()=>{
 for(let year=2027;year<=2035;year++) assert.equal(rankingSeasonLogo({year},assets).url,'logo-'+(year-2024));
});
test('Geen logo van een ander seizoen bij onbekende of ontbrekende artwork',()=>{
 for(const season of [null, {year:2025},{year:2026},{year:2036}]) assert.equal(rankingSeasonLogo(season,assets),null);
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
