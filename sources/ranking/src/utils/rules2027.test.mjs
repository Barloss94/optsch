import test from 'node:test';
import assert from 'node:assert/strict';
import {finalistCount2027,qualification2027,provisionalMinPlayed2027,periodBonus2027,compareSporting,replaceFinalists2027,allocateCup2027} from './rules2027.mjs';
test('four reserved slots, nearest nine and hard cap',()=>{
 for(const [n,k] of [[20,9],[25,18],[40,18],[41,27],[50,27],[60,27]])assert.equal(finalistCount2027(n,4),k);
});
test('champion below five rounds, duplicate places go to standings, five reserves',()=>{
 const rows=Array.from({length:50},(_,i)=>({id:i,playedRounds:i===49?2:10}));
 const q=qualification2027(rows,[49,49,49,49]);
 assert.equal(q.size,27);assert.equal(q.finalists.length,27);assert.ok(q.finalists.some(x=>x.id===49));assert.equal(q.reserves.length,5);assert.equal(q.finalists.filter(x=>x.id!==49).length,26);
});
test('reserve list exhausted',()=>{
 const f=Array.from({length:27},(_,id)=>({id})),r=Array.from({length:5},(_,i)=>({id:27+i}));
 assert.equal(replaceFinalists2027(f,r,[0,1,2,3,4,5]).finalList.length,26);
});
test('exact average before titles and counted placements',()=>{
 const a={totalPoints:300,playedRounds:10,periodTitles:0,countedPositions:[1]},b={totalPoints:300,playedRounds:11,periodTitles:4,countedPositions:[1,1]};
 assert.ok(compareSporting(a,b)<0);assert.equal(compareSporting({...a,playedRounds:11,periodTitles:4,countedPositions:[1,1]},b),0);
 assert.equal(periodBonus2027(4),8000);
});
test('OSC and two periods; runner-up with stronger period points receives spare ticket',()=>{
 const p=(id,periodPoints=0)=>({id,periodPoints,periodPlayed:8,periodPositions:[]});
 const sets=allocateCup2027([{key:'osc',winner:p('A'),runnerUp:p('B')},{key:'ranking_period_1',winner:p('A'),runnerUp:p('C',300)},{key:'ranking_period_2',winner:p('A'),runnerUp:p('D',350)}]);
 assert.ok(sets.length);for(const s of sets){assert.equal(s.find(x=>x.key==='osc').player.id,'B');assert.ok(s.some(x=>x.player.id==='D'));assert.ok(!s.some(x=>x.player.id==='C'));}
});
test('period matching maximizes filled tickets before points',()=>{
 const p=(id,periodPoints=0)=>({id,periodPoints,periodPlayed:8,periodPositions:[]});
 const sets=allocateCup2027([{key:'ranking_period_1',winner:p('A'),runnerUp:p('C',500)},{key:'ranking_period_2',winner:p('A'),runnerUp:p('D',400)},{key:'ranking_period_3',winner:p('B'),runnerUp:p('C',450)},{key:'ranking_period_4',winner:p('B'),runnerUp:p('A',300)}]);
 for(const s of sets){assert.equal(s.length,4);assert.ok(s.some(x=>x.player.id==='D'));assert.ok(s.some(x=>x.player.id==='C'));}
});

test('provisional finale: one participation before summer, five from first result after summer',()=>{
 const rounds=[{round_number:20,special_slot:'before'},{round_number:21,special_slot:'after'},{round_number:22}];
 const first={20:[{player_id:'x',position:1}]};
 assert.equal(provisionalMinPlayed2027(rounds,first),1);
 assert.equal(provisionalMinPlayed2027(rounds,{...first,21:[{player_id:'x',position:1}]}),5);
 assert.equal(provisionalMinPlayed2027(rounds,{...first,22:[{player_id:'x',position:1}]}),5);
 assert.equal(provisionalMinPlayed2027(rounds,{...first,21:[]}),1);
 const players=Array.from({length:25},(_,i)=>({id:i,playedRounds:i===24?0:i<18?2:5}));
 const early=qualification2027(players,[],{minPlayed:1});
 assert.equal(early.size,18);
 assert.ok(early.finalists.every(p=>p.playedRounds>0));
 const late=qualification2027(players,[0]);
 assert.ok(late.finalists.some(p=>p.id===0));
 assert.ok(late.finalists.every(p=>p.id===0||p.playedRounds>=5));
 const dynamic=[{round_number:17,special_slot:'after'}];
 assert.equal(provisionalMinPlayed2027(dynamic,{17:[{player_id:'x',position:1}]}),5);
});
