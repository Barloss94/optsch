export const usesStructure2027=(year,total)=>Number(year)>=2027&&Number.isInteger(total)&&total>=36&&total<=45;
export function tableSizes2027(round,total,byeCount=0){
 if(round==='voorronde'){
  const tables=total===36?4:5, playing=total-byeCount;
  const base=Math.floor(playing/tables),extra=playing%tables;
  return Array.from({length:tables},(_,i)=>base+(i<extra?1:0));
 }
 return ({kwartfinale:[8,8,8,8],halve_finale:[8,8],finale:[9]})[round]||null;
}
export function matchesSizes(sizes,expected){
 return sizes.length===expected.length&&[...sizes].sort((a,b)=>a-b).every((n,i)=>n===[...expected].sort((a,b)=>a-b)[i]);
}
export function qualification2027({rondeType,totalPlayers,sngs,allSngs,byeIds=[]}){
 const fail=error=>({placedIds:new Set(),error});
 const byeSet=new Set(byeIds);
 const expected=tableSizes2027(rondeType,totalPlayers,byeSet.size);
 if(!expected||!matchesSizes(sngs.map(s=>(s.sng_players||[]).length),expected))return fail('Tafelindeling wijkt af van het OSC-reglement 2027: verwacht '+(expected||[]).join(' / ')+' spelers per tafel.');
 if(sngs.some(s=>s.status==='geannuleerd'))return fail('Een tafel is geannuleerd. Herstel eerst de tafelindeling.');
 const rows=sngs.flatMap(s=>s.sng_players.map(p=>({...p,tableSize:s.sng_players.length})));
 if(new Set(rows.map(r=>r.player_id)).size!==rows.length||rows.some(r=>!r.player_id||!r.id))return fail('Een speler ontbreekt of is dubbel ingedeeld.');
 if(sngs.some(s=>{const positions=s.sng_players.map(p=>Number(p.eindpositie));return new Set(positions).size!==positions.length||positions.some(p=>!Number.isInteger(p)||p<1||p>positions.length);}))return fail('Vul per tafel alle unieke, geldige eindposities in.');
 if(rondeType==='voorronde'&&rows.some(r=>byeSet.has(r.player_id)))return fail('Een bye-speler is ten onrechte ingedeeld in de kwalificatie.');
 const target=({voorronde:32-byeSet.size,kwartfinale:16,halve_finale:9,finale:1})[rondeType];
 const direct=rondeType==='voorronde'?Math.floor(target/sngs.length):rondeType==='finale'?1:4;
 const placed=rows.filter(r=>Number(r.eindpositie)<=direct);
 let error=null;
 function select(pool,count,wholeTournament=false){
  if(count===0)return [];
  if(pool.length<count){error='Onvoldoende geldige kandidaten voor de extra kwalificatieplaatsen.';return [];}
  if(pool.length===count)return pool;
  const valid=n=>n!==null&&n!==undefined&&n!==''&&Number.isInteger(Number(n))&&Number(n)>=0;
  const score=r=>{
   const history=wholeTournament?allSngs.filter(s=>['voorronde','kwartfinale','halve_finale'].includes(s.ronde_type)&&s.status!=='geannuleerd').flatMap(s=>s.sng_players||[]).filter(p=>p.player_id===r.player_id):[r];
   if(wholeTournament&&history.length!==(byeSet.has(r.player_id)?2:3))return null;
   if(!history.every(p=>valid(p.busts)))return null;
   return history.reduce((sum,p)=>sum+Number(p.busts),0);
  };
  const ranked=pool.map(r=>({r,busts:score(r)}));
  if(ranked.some(x=>x.busts===null)){error='Vul eerst alle vereiste busts in voor de extra kwalificatieplaatsen.';return [];}
  // Hands are needed only when a bust tie crosses the selection boundary.
  ranked.sort((a,b)=>b.busts-a.busts);
  const cutoff=ranked[count-1].busts;
  const above=ranked.filter(x=>x.busts>cutoff);
  const tied=ranked.filter(x=>x.busts===cutoff),remaining=count-above.length;
  if(tied.length===remaining)return [...above,...tied].map(x=>x.r);
  if(tied.some(x=>!valid(x.r.stack_bij_eliminatie))){error='Vul de gespeelde handen in voor de kandidaten met gelijke busts.';return [];}
  tied.sort((a,b)=>Number(b.r.stack_bij_eliminatie)-Number(a.r.stack_bij_eliminatie));
  if(Number(tied[remaining-1].r.stack_bij_eliminatie)===Number(tied[remaining].r.stack_bij_eliminatie)){error='Volledig gelijke tiebreak: het reglement bepaalt geen derde criterium. Leg eerst een beslissing vast.';return [];}
  return [...above,...tied.slice(0,remaining)].map(x=>x.r);
 }
 if(rondeType==='voorronde'&&byeSet.size){
  let remaining=target-placed.length;
  const candidates=rows.filter(r=>Number(r.eindpositie)===direct+1);
  for(const size of [...new Set(candidates.map(r=>r.tableSize))].sort((a,b)=>b-a)){
   const pool=candidates.filter(r=>r.tableSize===size), count=Math.min(remaining,pool.length);
   placed.push(...select(pool,count));remaining-=count;
  }
 }else if(rondeType==='voorronde'&&totalPlayers>36){
  const seventh=rows.filter(r=>Number(r.eindpositie)===7),eight=seventh.filter(r=>r.tableSize===8),nine=seventh.filter(r=>r.tableSize===9);
  if(totalPlayers<=40)placed.push(...select(eight,2));
  else if(totalPlayers===41)placed.push(...select(nine,1),...select(eight,1));
  else placed.push(...select(nine,2));
 }
 if(rondeType==='halve_finale')placed.push(...select(rows.filter(r=>Number(r.eindpositie)===5),1,true));
 if(error)return fail(error);
 if(placed.length!==target)return fail('Onjuist aantal gekwalificeerden: verwacht '+target+'.');
 return {placedIds:new Set(placed.map(r=>r.id)),doelAantal:target,vastePlaatsen:direct,extraPlaatsen:target-direct*sngs.length,bonusPositie:direct+1,error:null};
}
