import test from 'node:test';
import assert from 'node:assert/strict';
import {tableSizes2027} from './structure2027.js';
import {calculateQualification} from './qualification.js';
import {calculateSngPayouts,getRoundPayoutPercentages} from './payouts.js';
import {buildSmartLoting} from './loting.js';

const dates=['2027-03-01','2027-03-02','2027-03-03','2027-03-04','2027-03-05'];
for(let total=36;total<=45;total++)for(let count=0;count<=4;count++){
 test('Annual qualification '+total+' players, '+count+' byes',()=>{
  const byeIds=Array.from({length:count},(_,i)=>'bye-'+i);
  const sizes=tableSizes2027('voorronde',total,count);
  assert.equal(sizes.reduce((a,b)=>a+b,0),total-count);
  const players=Array.from({length:total-count},(_,i)=>({id:'p'+i}));
  const draw=buildSmartLoting({players,rondeType:'voorronde',dates,exactSizes:sizes,sngCount:sizes.length});
  assert.equal(draw.error,null);assert.equal(new Set(draw.groups.flatMap(g=>g.spelers.map(p=>p.id))).size,total-count);
  let id=0;
  const sngs=sizes.map((size,i)=>({ronde_type:'voorronde',status:'afgerond',sng_players:Array.from({length:size},(_,j)=>({id:'r'+(++id),player_id:'p'+id,eindpositie:j+1,busts:i,stack_bij_eliminatie:i}))}));
  const r=calculateQualification({rondeType:'voorronde',totalPlayers:total,sngs,seasonYear:2028,byeIds});
  assert.equal(r.error,null);assert.equal(r.placedIds.size+count,32);
  if(count){sngs[0].sng_players[0].player_id=byeIds[0];assert.match(calculateQualification({rondeType:'voorronde',totalPlayers:total,sngs,seasonYear:2028,byeIds}).error,/bye/);}
 });
}
test('bye players need two played rounds for semifinal bonus, not three',()=>{
 const make=(round,sizes)=>{let i=0;return sizes.map(n=>({ronde_type:round,status:'afgerond',sng_players:Array.from({length:n},(_,j)=>({id:round+'-'+(++i),player_id:'p'+i,eindpositie:j+1,busts:0,stack_bij_eliminatie:i}))}));};
 const pre=make('voorronde',[8,8,8,8,8]),q=make('kwartfinale',[8,8,8,8]),semi=make('halve_finale',[8,8]);
 const a=semi[0].sng_players[4],b=semi[1].sng_players[4];
 pre[0].sng_players=pre[0].sng_players.filter(x=>x.player_id!==a.player_id);
 q[0].sng_players.find(x=>x.player_id===a.player_id).busts=20;
 const r=calculateQualification({rondeType:'halve_finale',totalPlayers:40,sngs:semi,allSngs:[...pre,...q,...semi],seasonYear:2028,byeIds:[a.player_id]});
 assert.equal(r.error,null);assert.equal(r.placedIds.size,9);assert.ok(r.placedIds.has(a.id));assert.ok(!r.placedIds.has(b.id));
});
test('payout defaults from 2027 and historic and final payouts',()=>{
 for(const year of [2027,2028,2030])for(const rondeType of ['voorronde','kwartfinale','halve_finale']){
  assert.deepEqual(getRoundPayoutPercentages(rondeType,{jaar:year}),{1:70,2:30,3:0});
  const result=calculateSngPayouts({players:Array(40).fill({}),season:{jaar:year,buy_in:20},rondeType,sngCount:4});
  assert.equal(result.payouts[1]+result.payouts[2],result.sngPot);assert.equal(result.payouts[3],0);
 }
 assert.deepEqual(getRoundPayoutPercentages('voorronde',{jaar:2026}),{1:50,2:30,3:20});
 assert.equal(getRoundPayoutPercentages('finale',{jaar:2028})[1],25);
 assert.deepEqual(getRoundPayoutPercentages('voorronde',{jaar:2028,instellingen_json:{payout_rules:{voorronde_payout_percentages:[60,40,0]}}}),{1:60,2:40,3:0});
});
