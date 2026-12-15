import { getBeschikbareData } from "./availability.js";

export function shuffle(list) {
  const arr = [...list];

  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));

    [arr[i], arr[j]] = [arr[j], arr[i]];
  }

  return arr;
}

export function buildSmartLoting({ players, rondeType, dates, sngCount, maxPerSng = 9, exactSizes = null }) {
  if(exactSizes)return exactLoting({players,rondeType,dates,exactSizes});
  if (!players?.length) return { groups: [], unplaced: [], error: "Geen spelers beschikbaar." };
  if (!dates?.length) return { groups: [], unplaced: [], error: "Geen speeldata beschikbaar." };

  const playerInfos = shuffle(players).map((player) => ({
    player,
    opties: getBeschikbareData(player, rondeType, dates),
  }));

  const zonderOpties = playerInfos.filter((info) => info.opties.length === 0);
  if (zonderOpties.length > 0) {
    return { groups: [], unplaced: zonderOpties.map((info) => info.player), error: null };
  }

  const groups = [];
  const getGroupsForDate = (datum) => groups.filter((group) => group.datum === datum);
  const createGroup = (datum) => {
    const group = { datum, spelers: [] };
    groups.push(group);
    return group;
  };

  function canCreateGroupOnDate(datum) {
    const maxGroupsOnDate = rondeType === "voorronde" ? 2 : 1;
    if (getGroupsForDate(datum).length >= maxGroupsOnDate) return false;
    if (groups.length >= sngCount) return false;
    return true;
  }

  function getOpenGroupsForPlayer(info) {
    return groups.filter((g) => info.opties.includes(g.datum)).filter((g) => g.spelers.length < maxPerSng);
  }

  function placeInBestExistingGroup(info) {
    const options = getOpenGroupsForPlayer(info).sort((a, b) => {
      if (a.spelers.length !== b.spelers.length) return a.spelers.length - b.spelers.length;
      return Math.random() - 0.5;
    });
    if (!options.length) return false;
    options[0].spelers.push(info.player);
    return true;
  }

  function placeInNewGroup(info) {
    const bestDatum = info.opties.filter((datum) => canCreateGroupOnDate(datum)).sort((a, b) => {
      const aHard = playerInfos.filter((p) => p.opties.length === 1 && p.opties[0] === a).length;
      const bHard = playerInfos.filter((p) => p.opties.length === 1 && p.opties[0] === b).length;
      if (aHard !== bHard) return bHard - aHard;
      const aAvailable = playerInfos.filter((p) => p.opties.includes(a)).length;
      const bAvailable = playerInfos.filter((p) => p.opties.includes(b)).length;
      return bAvailable - aAvailable;
    })[0];
    if (!bestDatum) return false;
    createGroup(bestDatum).spelers.push(info.player);
    return true;
  }

  const oneOptionPlayers = playerInfos.filter((info) => info.opties.length === 1);
  const twoOptionPlayers = playerInfos.filter((info) => info.opties.length === 2);
  const flexiblePlayers = playerInfos.filter((info) => info.opties.length >= 3);
  const forcedDates = [...new Set(oneOptionPlayers.map((info) => info.opties[0]))];

  if (forcedDates.length > sngCount) {
    return { groups: [], unplaced: oneOptionPlayers.map((info) => info.player), error: "Er zijn meer verplichte speeldata dan beschikbare SNG’s." };
  }

  for (const datum of forcedDates) createGroup(datum);

  const unplaced = [];
  for (const info of oneOptionPlayers) if (!placeInBestExistingGroup(info)) unplaced.push(info.player);
  for (const info of twoOptionPlayers) {
    if (placeInBestExistingGroup(info)) continue;
    if (placeInNewGroup(info)) continue;
    unplaced.push(info.player);
  }

  while (groups.length < Math.min(sngCount, dates.length)) {
    const bestDatum = dates.filter((datum) => getGroupsForDate(datum).length === 0).sort((a, b) => {
      const aAvailable = playerInfos.filter((info) => info.opties.includes(a)).length;
      const bAvailable = playerInfos.filter((info) => info.opties.includes(b)).length;
      return bAvailable - aAvailable;
    })[0];
    if (!bestDatum) break;
    createGroup(bestDatum);
  }

  for (const info of flexiblePlayers) {
    if (placeInBestExistingGroup(info)) continue;
    if (placeInNewGroup(info)) continue;
    unplaced.push(info.player);
  }

  while (groups.length < sngCount) {
    const bestDatum = dates.filter((datum) => canCreateGroupOnDate(datum)).sort((a, b) => {
      const aAvailable = playerInfos.filter((info) => info.opties.includes(a)).length;
      const bAvailable = playerInfos.filter((info) => info.opties.includes(b)).length;
      return bAvailable - aAvailable;
    })[0];
    if (!bestDatum) break;
    createGroup(bestDatum);
  }

  groups.sort((a, b) => {
    if (a.datum !== b.datum) return a.datum.localeCompare(b.datum);
    return b.spelers.length - a.spelers.length;
  });
  return { groups, unplaced, error: null };
}

// Enumerate date assignments, then use augmenting-path seat matching. Never save an invalid distribution.
export function exactLoting({players,rondeType,dates,exactSizes,capacityOnly=false,maxGroupsPerDate=null}){
 const fail=error=>({groups:[],unplaced:players||[],error});
 if(!players?.length||(capacityOnly?players.length>exactSizes.reduce((a,b)=>a+b,0):players.length!==exactSizes.reduce((a,b)=>a+b,0)))return fail('Het aantal spelers wijkt af van de verplichte tafelindeling.');
 if(new Set(players.map(p=>p.id)).size!==players.length)return fail('Dubbele spelers in de loting.');
 const days=shuffle([...new Set((dates||[]).map(d=>String(d).split('T')[0]).filter(Boolean))]);
 const infos=shuffle(players).map(player=>({player,available:new Set(getBeschikbareData(player,rondeType,days))}));
 if(infos.some(p=>!p.available.size))return fail('Niet iedere speler heeft een beschikbare speeldag.');
 const limit=maxGroupsPerDate??(rondeType==='voorronde'?2:1);
 if(days.length*limit<exactSizes.length)return fail('Onvoldoende speeldata voor de verplichte tafelindeling.');
 const sizes=[...exactSizes].sort((a,b)=>b-a),groups=[],used=new Map();
 let attempts=0,stopped=false;
 function match(){
  const seats=groups.flatMap((g,index)=>Array.from({length:g.size},()=>({index,day:g.datum,owner:-1})));
  function assign(i,seen){
   for(let j=0;j<seats.length;j++){
    const slot=seats[j];
    if(seen.has(j)||!infos[i].available.has(slot.day))continue;
    seen.add(j);
    if(slot.owner===-1||assign(slot.owner,seen)){slot.owner=i;return true;}
   }
   return false;
  }
  for(let i=0;i<infos.length;i++)if(!assign(i,new Set()))return null;
  return groups.map((g,index)=>({datum:g.datum,spelers:seats.filter(s=>s.index===index&&s.owner>=0).map(s=>infos[s.owner].player)}));
 }
 function search(i,minIndex=0){
  if(++attempts>100000){stopped=true;return null;}
  if(i===sizes.length)return match();
  for(let j=minIndex;j<days.length&&!stopped;j++){
   const day=days[j],n=used.get(day)||0;
   if(n>=limit||(!capacityOnly&&infos.filter(p=>p.available.has(day)).length<sizes[i]))continue;
   groups.push({datum:day,size:sizes[i]});used.set(day,n+1);
   const answer=search(i+1,sizes[i+1]===sizes[i]?j:0);
   if(answer)return answer;
   groups.pop();used.set(day,n);
  }
  return null;
 }
 const result=search(0);
 if(!result)return fail(stopped?'Zoeklimiet bereikt. Pas de speeldata of beschikbaarheid aan en probeer opnieuw.':'Geen geldige loting mogelijk met deze beschikbaarheid en verplichte tafelgroottes.');
 result.sort((a,b)=>a.datum.localeCompare(b.datum)||b.spelers.length-a.spelers.length);
 return {groups:result,unplaced:[],error:null};
}

// Reserve cycle dates first. Only use off-cycle dates if needed for a feasible draw.
export function preferredQualificationLoting({players,reservations,sngCount,exactSizes=null}){
 const fail=error=>({groups:[],unplaced:players||[],error});
 const rows=[...new Map((reservations||[]).map(r=>[r.date,{date:r.date,extra:r.source==='extra'}])).values()];
 if(!Number.isInteger(sngCount)||sngCount<1||sngCount>7||!players?.length||rows.length>7)return fail('Ongeldige kwalificatiereserveringen.');
 const sizes=exactSizes||Array(sngCount).fill(9);
 if(sizes.length!==sngCount)return fail('De tafelindeling komt niet overeen met het aantal SNG’s.');
 // The standard is one SNG on each day. The existing two-SNG fallback is retained only if one per day is impossible.
 const candidates=[];
 for(let mask=1;mask<(1<<rows.length);mask++){
  const chosen=rows.filter((_,i)=>mask&(1<<i));
  if(chosen.length> sngCount||chosen.length*2<sngCount)continue;
  candidates.push({days:chosen.map(r=>r.date),extra:chosen.filter(r=>r.extra).length});
 }
 candidates.sort((a,b)=>(a.days.length===sngCount?0:1)-(b.days.length===sngCount?0:1)||a.extra-b.extra||b.days.length-a.days.length||a.days.join(',').localeCompare(b.days.join(',')));
 for(const c of candidates){
  const result=exactLoting({players,rondeType:'voorronde',dates:c.days,exactSizes:sizes,capacityOnly:!exactSizes,maxGroupsPerDate:c.days.length===sngCount?1:2});
  if(!result.error&&result.unplaced.length===0&&result.groups.length===sngCount&&result.groups.every(g=>g.spelers.length>0)){
   const used=new Set(result.groups.map(g=>g.datum));
   return {...result,usedDates:[...used].sort(),releasedDates:rows.filter(r=>!used.has(r.date)).map(r=>r.date).sort()};
  }
 }
 return fail('Geen geldige kwalificatieloting mogelijk met de gereserveerde speeldagen en beschikbaarheid. Controleer de verhinderingen.');
}
