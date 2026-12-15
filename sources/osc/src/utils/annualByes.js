// Annual OSC bye entitlement, separate from played results.
export function getAnnualByeSourceYear(year) {
  const y=Number(year);
  return Number.isInteger(y)&&y>=2027?y-1:null;
}
export function annualByeEntitlements({year, ranking, oscWinnerId}) {
  const sourceYear=getAnnualByeSourceYear(year);
  if(sourceYear===null)return [];
  const top=Array.from({length:3},(_,i)=>ranking.find(r=>Number(r.position)===i+1)?.personId);
  if(top.some(id=>!id)||new Set(top).size!==3||!oscWinnerId)throw new Error('Definitieve uitslagen van '+sourceYear+' of centrale spelerkoppelingen ontbreken.');
  const overlap=top.includes(oscWinnerId);
  const extra=overlap?ranking.find(r=>Number(r.position)===4)?.personId:oscWinnerId;
  if(!extra||top.includes(extra))throw new Error('De vierde bye kan niet eenduidig worden bepaald.');
  return [...top.map((personId,i)=>({personId,sourceYear,reason:'ranking_'+(i+1)})),{personId:extra,sourceYear,reason:overlap?'ranking_4':'osc_winner'}];
}
export function resolveParticipatingByes(entitlements, participants) {
  // participants are current-season records mapped through canonical OPTSCH identities.
  // Non-participation does not create an additional rollover.
  const seen=new Set(),out=[];
  for(const entry of entitlements){
    const matches=participants.filter(p=>p.personId===entry.personId);
    if(matches.length>1)throw new Error('Dubbele OSC-spelerkoppeling voor een bye.');
    if(matches.length===1){
      if(seen.has(matches[0].id))throw new Error('Dubbele bye.');
      seen.add(matches[0].id);
      out.push({...entry,playerId:matches[0].id});
    }
  }
  return out;
}
