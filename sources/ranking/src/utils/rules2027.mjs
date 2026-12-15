// Season 3 rules. No effect on archived seasons; callers opt in explicitly.
export const SEASON_2027 = Object.freeze({bestResults:24, periodBest:6, periodCount:4, minPlayed:5, maxFinalists:27, reserves:5, periodBonus:2000});
export const CUP_SOURCES_2027 = Object.freeze([
 {key:'ranking',label:'Rankingseizoen'},
 {key:'osc',label:'OSC'},
 ...[1,2,3,4].map(n=>({key:'ranking_period_'+n,label:'Rankingperiode '+n})),
 {key:'ranking_finale',label:'Rankingfinale'}
]);
export function finalistCount2027(eligibleCount, championCount=0) {
 // Reserve four nominal tickets; unused tickets become season-ranking seats.
 const n=Math.max(0,Math.trunc(eligibleCount));
 const rounded=9*Math.round((4+Math.max(0,n-4)/2)/9);
 // A tiny field must never lose a champion or promise unavailable seats.
 return Math.min(n,27,Math.max(championCount,rounded));
}
// The 2027 concept has round 21 as the first round after summer. Prefer the actual season markers.
export function provisionalMinPlayed2027(rounds=[], roundResults={}) {
 const after=rounds.find(r=>r.special_slot==='after');
 const before=rounds.find(r=>r.special_slot==='before');
 const cutoff=Number(after?.round_number)||(before?Number(before.round_number)+1:21);
 return rounds.some(r=>Number(r.round_number)>=cutoff&&(roundResults[r.round_number]||[]).some(x=>x.player_id&&Number(x.position)>0))?5:1;
}
export function qualification2027(ranking, periodChampionIds=[], {minPlayed=5}={}) {
 const champions=new Set(periodChampionIds);
 const eligible=ranking.filter(p=>champions.has(p.id)||p.playedRounds>=minPlayed);
 const size=finalistCount2027(eligible.length,eligible.filter(p=>champions.has(p.id)).length);
 const automatic=eligible.filter(p=>champions.has(p.id));
 const remaining=eligible.filter(p=>!champions.has(p.id));
 const additional=remaining.slice(0,Math.max(0,size-automatic.length));
 const qualified=new Set([...automatic,...additional].map(p=>p.id));
 return {size,finalists:ranking.filter(p=>qualified.has(p.id)),reserves:remaining.slice(additional.length,additional.length+5)};
}
export function compareFinishCounts(a,b) {
 const positions=new Set([...a,...b].filter(x=>Number.isInteger(x)&&x>0));
 for(const pos of [...positions].sort((x,y)=>x-y)){
  const difference=b.filter(x=>x===pos).length-a.filter(x=>x===pos).length;
  if(difference)return difference;
 }
 return 0;
}
export function compareSporting(a,b,{period=false}={}) {
 const points=period?'periodPoints':'totalPoints', played=period?'periodPlayed':'playedRounds';
 const diff=b[points]-a[points]; if(diff)return diff;
 // Compare unrounded rational averages by cross multiplication.
 const avg=b[points]*(a[played]||1)-a[points]*(b[played]||1); if(avg)return avg;
 if(!period){const titles=(b.periodTitles||0)-(a.periodTitles||0);if(titles)return titles;}
 return compareFinishCounts(period?a.periodPositions||[]:a.countedPositions||[],period?b.periodPositions||[]:b.countedPositions||[]);
}
export function periodBonus2027(titles) {
 return 2000*Math.min(4,Math.max(0,Math.trunc(titles)||0));
}
export function replaceFinalists2027(finalists,reserves,declinedIds=[]) {
 const declined=new Set(declinedIds);
 const active=finalists.filter(p=>!declined.has(p.id));
 const available=reserves.slice(0,5).filter(p=>!declined.has(p.id));
 const replacements=available.slice(0,finalists.length-active.length);
 return {finalList:[...active,...replacements],availableReserves:available,nextUp:available[replacements.length]||null};
}
// A period group consists of the titles of one champion. Only its own runners-up can fill its released tickets.
// All champion assignments precede the non-period runner-up assignments; period groups are optimized together.
// Equal allocations are returned, not randomly decided in the browser. The server must persist its official draw.
export function allocateCup2027(sources) {
 const byKey=new Map(sources.map(s=>[s.key,s]));
 const slots=CUP_SOURCES_2027.map(s=>({...s,...byKey.get(s.key)}));
 const groups=new Map();
 for(const [index,s] of slots.entries()){
  if(!s.winner?.id)continue;
  const g=groups.get(s.winner.id)||[];g.push({...s,index});groups.set(s.winner.id,g);
 }
 const used=new Set(groups.keys()), fixed=[], periodGroups=[];
 const rank=s=>s.key.startsWith('ranking_period_')?3:s.key==='ranking'?1:s.key==='osc'?2:4;
 for(const [id,g] of groups){
  const max=Math.max(...g.map(rank));
  const periods=g.filter(s=>rank(s)===3);
  const retained=g.find(s=>rank(s)===max);
  if(max!==3)fixed.push({key:retained.key,player:retained.winner,position:1});
  if(periods.length)periodGroups.push({periods,keep:max===3,champion:periods[0].winner});
 }
 for(const s of slots.filter(s=>rank(s)<3)){
  if(!s.winner?.id||fixed.some(a=>a.key===s.key))continue;
  if(s.runnerUp?.id&&!used.has(s.runnerUp.id)){fixed.push({key:s.key,player:s.runnerUp,position:2});used.add(s.runnerUp.id);}
 }
 // Enumerate the tiny matching space (four periods). A retained champion occupies one of their own slots.
 let options=[{assignments:[],taken:new Set(used)}];
 for(const group of periodGroups){
  const next=[];
  const keepSlots=group.keep?group.periods:[null];
  for(const opt of options)for(const keep of keepSlots){
   const initial=keep?[...opt.assignments,{key:keep.key,player:group.champion,position:1}]:opt.assignments;
   function visit(i,assignments,taken){
    if(i===group.periods.length){next.push({assignments,taken});return;}
    const s=group.periods[i];if(s===keep){visit(i+1,assignments,taken);return;}
    visit(i+1,assignments,taken);
    const p=s.runnerUp;
    if(p?.id&&!taken.has(p.id)){
     const n=new Set(taken);n.add(p.id);visit(i+1,[...assignments,{key:s.key,player:p,position:2}],n);
    }
   }
   visit(0,initial,new Set(opt.taken));
  }
  options=next;
 }
 function compareOptions(a,b){
  const x=a.assignments.filter(v=>v.position===2),y=b.assignments.filter(v=>v.position===2);
  if(x.length!==y.length)return y.length-x.length;
  const points=l=>l.reduce((s,v)=>s+(v.player.periodPoints||0),0);
  if(points(x)!==points(y))return points(y)-points(x);
  const cmp=(v,w)=>compareSporting(v.player,w.player,{period:true});
  x.sort(cmp);y.sort(cmp);
  for(let i=0;i<x.length;i++){const c=cmp(x[i],y[i]);if(c)return c;}
  return 0;
 }
 options.sort(compareOptions);
 const tied=options.filter(o=>compareOptions(o,options[0])===0);
 // Same participant set and runner-up assignment can arise from equivalent retained slots: deduplicate.
 const unique=new Map();
 for(const o of tied){
  const assignments=[...fixed,...o.assignments].sort((a,b)=>slots.findIndex(s=>s.key===a.key)-slots.findIndex(s=>s.key===b.key));
  const key=assignments.map(a=>a.key+':'+a.player.id+':'+a.position).join('|');
  unique.set(key,assignments);
 }
 return [...unique.values()];
}
