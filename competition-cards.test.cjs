const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const context=vm.createContext({URL,URLSearchParams,location:{href:'https://optsch.eu/',hash:''},document:{addEventListener(){}}});
vm.runInContext(fs.readFileSync(require('node:path').join(__dirname,'app.js'),'utf8'),context);
test('All four competition cards are always visible in order',()=>{
 const html=context.competitionCards(false);
 assert.equal((html.match(/<article /g)||[]).length,4);
 for(const id of ['ranking','osc','ohc','supercup'])assert.ok(html.includes('competition-'+id));
 assert.ok(html.includes('href="./supercup/"'));
});
test('C-game remains manager-only',()=>{
 assert.ok(!context.competitionCards(false).includes('optschcg'));
 const html=context.competitionCards(true);
 assert.equal((html.match(/<article /g)||[]).length,5);
 assert.ok(html.includes('GAME</span><strong>TRACKER'));
 assert.ok(html.includes('https://barloss94.github.io/optschcg/'));
 assert.ok(html.includes('Open C-game'));
 assert.ok(!html.includes('Cashgame'));
});
test('Official logo paths and competition-specific themes',()=>{
 const html=context.competitionCards(false);
 for(const path of ['./ranking/ranking-season-2.png','./osc/logo.png','./ohc/assets/ohc-logo.avif','./supercup/assets/season-logos/supercup-logo.png'])assert.ok(html.includes('src="'+path+'"'));
 assert.equal((html.match(/class="competition-logo"/g)||[]).length,4);
});
test('Two-column dashboard and mobile breakpoint',()=>{
 const css=fs.readFileSync(require('node:path').join(__dirname,'app.css'),'utf8');
 assert.match(css,/#competition-cards\.cards\{grid-template-columns:repeat\(2,minmax\(0,1fr\)\)/);
 assert.match(css,/@media\(max-width:600px\)\{#competition-cards\.cards\{grid-template-columns:minmax\(0,1fr\)/);
 for(const id of ['ranking','osc','ohc','supercup','cashgame'])assert.ok(css.includes('#competition-cards .competition-'+id+'{'));
});
