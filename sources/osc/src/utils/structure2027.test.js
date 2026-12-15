import test from 'node:test';
import assert from 'node:assert/strict';
import {tableSizes2027,matchesSizes} from './structure2027.js';
import {calculateQualification} from './qualification.js';
import {buildSmartLoting} from './loting.js';
const expected=[[9,9,9,9],[8,8,7,7,7],[8,8,8,7,7],[8,8,8,8,7],[8,8,8,8,8],[9,8,8,8,8],[9,9,8,8,8],[9,9,9,8,8],[9,9,9,9,8],[9,9,9,9,9]];
function tables(round,sizes){
 let id=0;
 return sizes.map((n,i)=>({ronde_type:round,status:'afgerond',sng_players:Array.from({length:n},(_,j)=>({id:round+'-'+(++id),player_id:'p'+id,eindpositie:j+1,busts:i,stack_bij_eliminatie:10+i}))}));
}
const dates=Array.from({length:5},(_,i)=>'2027-03-0'+(i+1));
for(let n=36;n<=45;n++)test('OSC 2027: '+n+' players',()=>{
 const sizes=tableSizes2027('voorronde',n);
 assert.deepEqual(sizes,expected[n-36]);
 const players=Array.from({length:n},(_,i)=>({id:'p'+i}));
 const draw=buildSmartLoting({players,rondeType:'voorronde',dates,sngCount:sizes.length,exactSizes:sizes});
 assert.equal(draw.error,null);assert.ok(matchesSizes(draw.groups.map(g=>g.spelers.length),sizes));assert.equal(new Set(draw.groups.flatMap(g=>g.spelers.map(p=>p.id))).size,n);
 const sngs=tables('voorronde',sizes),r=calculateQualification({rondeType:'voorronde',totalPlayers:n,sngs,seasonYear:2027});
 assert.equal(r.error,null);assert.equal(r.placedIds.size,32);
 const extras=sngs.flatMap(s=>s.sng_players.filter(p=>p.eindpositie===7&&r.placedIds.has(p.id)).map(p=>s.sng_players.length));
 if(n>36)assert.deepEqual(extras.sort(),n<=40?[8,8]:n===41?[8,9]:[9,9]);
});
test('2026 retains 28 qualifiers for 36 players',()=>assert.equal(calculateQualification({rondeType:'voorronde',totalPlayers:36,sngs:tables('voorronde',[9,9,9,9]),seasonYear:2026}).placedIds.size,28));
test('preliminary tie-break excludes other rounds and uses current hands',()=>{
 const sngs=tables('voorronde',[8,8,8,8,8]),c=sngs.map(t=>t.sng_players[6]);
 c.forEach((p,i)=>{p.busts=1;p.stack_bij_eliminatie=i;});
 const future={ronde_type:'kwartfinale',sng_players:[{player_id:c[0].player_id,busts:100}]};
 const r=calculateQualification({rondeType:'voorronde',totalPlayers:40,sngs,allSngs:[...sngs,future],seasonYear:2027});
 assert.equal(r.error,null);assert.ok(r.placedIds.has(c[3].id)&&r.placedIds.has(c[4].id));assert.ok(!r.placedIds.has(c[0].id));
 c[2].stack_bij_eliminatie=3;
 assert.match(calculateQualification({rondeType:'voorronde',totalPlayers:40,sngs,seasonYear:2027}).error,/Volledig gelijke/);
});
test('quarterfinals and semifinals use fixed sizes and tournament busts',()=>{
 const q=tables('kwartfinale',[8,8,8,8]),semi=tables('halve_finale',[8,8]),pre=tables('voorronde',[8,8,8,8,8]);
 assert.equal(calculateQualification({rondeType:'kwartfinale',totalPlayers:40,sngs:q,seasonYear:2027}).placedIds.size,16);
 const a=semi[0].sng_players[4],b=semi[1].sng_players[4];
 pre.flatMap(t=>t.sng_players).find(p=>p.player_id===a.player_id).busts=20;
 const r=calculateQualification({rondeType:'halve_finale',totalPlayers:40,sngs:semi,allSngs:[...pre,...q,...semi],seasonYear:2027});
 assert.equal(r.error,null);assert.equal(r.placedIds.size,9);assert.ok(r.placedIds.has(a.id));assert.ok(!r.placedIds.has(b.id));
 assert.match(calculateQualification({rondeType:'halve_finale',totalPlayers:40,sngs:tables('halve_finale',[9,7]),seasonYear:2027}).error,/Tafelindeling/);
 for(const [round,sizes] of [['kwartfinale',[8,8,8,8]],['halve_finale',[8,8]],['finale',[9]]]){
  const players=Array.from({length:sizes.reduce((a,b)=>a+b)},(_,i)=>({id:'p'+i}));
  const r=buildSmartLoting({players,rondeType:round,dates,sngCount:sizes.length,exactSizes:sizes});assert.equal(r.error,null);assert.ok(matchesSizes(r.groups.map(g=>g.spelers.length),sizes));
 }
});
test('impossible availability refuses to draw',()=>{
 const players=Array.from({length:16},(_,i)=>({id:'p'+i,beschikbaarheid_json:{verhinderd:{halve_finale:dates.slice(1)}}}));
 assert.ok(buildSmartLoting({players,rondeType:'halve_finale',dates,sngCount:2,exactSizes:[8,8]}).error);
});
