import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {cupLogo,jubileeEligible,canChangeCupLogo} from './supercup-logo.mjs';
test('All regular editions match the Ranking season number',()=>{
 for(let year=2026;year<=2035;year++)assert.equal(cupLogo({year}).url,'./assets/season-logos/supercup-season-'+(year-2024)+'.png');
});
test('Generic logo for absent and unsupported editions',()=>{
 for(const edition of [null,{year:2025},{year:2036},{year:'unknown'}])assert.equal(cupLogo(edition).url,'./assets/season-logos/supercup-logo.png');
});
test('Jubilee variant is optional and limited to seasons 5 and 10',()=>{
 for(const year of [2029,2034]){
 assert.equal(cupLogo({year,logo_variant:'jubileum'}).url,'./assets/season-logos/supercup-season-'+(year-2024)+'-jubileum.png');
 assert.equal(jubileeEligible({year}),true);
 assert.equal(canChangeCupLogo({year},true),true);
 assert.equal(canChangeCupLogo({year},false),false);
 assert.equal(canChangeCupLogo({year,archived_at:'2029-12-01'},true),false);
 }
 assert.equal(cupLogo({year:2030,logo_variant:'jubileum'}).url,'./assets/season-logos/supercup-season-6.png');
 assert.equal(canChangeCupLogo({year:2026},true),false);
});
test('All 13 PNGs are present',()=>{
 for(const name of ['supercup-logo',...Array.from({length:10},(_,i)=>'supercup-season-'+(i+2)),'supercup-season-5-jubileum','supercup-season-10-jubileum']){
 const png=readFileSync(new URL('./assets/season-logos/'+name+'.png',import.meta.url));
 assert.equal(png.subarray(0,8).toString('hex'),'89504e470d0a1a0a');
 assert.ok(png.length>10000);
 }
});
