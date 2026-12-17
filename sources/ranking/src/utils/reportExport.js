import { buildRanking, buildPeriodRankings, buildFinalLists } from './rankingCalculations';
import { provisionalMinPlayed2027 } from './rules2027.mjs';

// Export a round without sending data to an external service. Only explicitly
// selected competition fields are included, never accounts or payment records.
export function buildReportData({
  season, round, rounds, players, rankingResults, roundResults,
  teamEventTournaments = [], teamEventTeams = [], teamEventPlayers = [],
  declinedFinalists = [], finaleRegistrations = [], finaleQualifications = [],
  schedule = [], notes = ''
}) {
  const number = Number(round.round_number);
  const rules = season.variable_rules ?? {};
  const nameById = new Map(players.map(p => [p.id, p.public_display_name || p.preferred_name || p.name]));
  const name = p => nameById.get(p.player_id ?? p.id) || p.player_name || p.displayName || 'Onbekende speler';
  const ordered = [...rounds].sort((a,b) => Number(a.round_number)-Number(b.round_number));
  const beforeRounds = ordered.filter(r => Number(r.round_number)<number);
  const afterRounds = ordered.filter(r => Number(r.round_number)<=number);
  const entries = r => (rankingResults[r.round_number] || []).filter(p => p.player_id);
  const complete = r => Number(r.player_count)>0 && entries(r).length===Number(r.player_count)
    && new Set(entries(r).map(p=>p.player_id)).size===Number(r.player_count);
  const raw = r => (roundResults[r.round_number] || []).filter(p=>p.player_id);
  const validPositions = (rows, count, field) => rows.length===count &&
    new Set(rows.map(p=>Number(p[field]))).size===count &&
    rows.every(p=>Number.isInteger(Number(p[field])) && Number(p[field])>=1 && Number(p[field])<=count);
  if (!complete(round)) throw new Error('Verwerk eerst de volledige rondeuitslag.');
  const isTeam = round.round_type==='team_event';
  if (!isTeam && !validPositions(raw(round),Number(round.player_count),'position')) {
    throw new Error('De rondeuitslag bevat ontbrekende of dubbele eindposities.');
  }
  const calculate = subset => buildRanking({
    players, rounds: subset, roundResults: rankingResults,
    getRoundPlayerCount: n => Number(subset.find(r=>Number(r.round_number)===Number(n))?.player_count)||0,
    getRoundDoublePoints: n => Boolean(subset.find(r=>Number(r.round_number)===Number(n))?.double_points),
    bestResultsCount: season.best_results_count ?? undefined, rules
  });
  const before = calculate(beforeRounds);
  const after = calculate(afterRounds);
  const played = list => list.filter(p=>p.playedRounds>0);
  const previous = new Map(played(before).map((p,i)=>[p.id,{p,position:i+1}]));
  const current = new Map(played(after).map((p,i)=>[p.id,{p,position:i+1}]));
  const detail = (p, subset) => p?.roundDetails.map((d,i)=>({
    ronde: Number(subset[i].round_number), positie:d.pos, punten:d.points, meetellend:d.isCounted, gespeeld:d.hasData,
    type:subset[i].round_type || 'normal'
  })).filter(d=>d.gespeeld) || [];
  const minCounted = ds => {
    const counted = ds.filter(d=>d.meetellend).map(d=>d.punten);
    return counted.length >= Number(season.best_results_count ?? 20) ? Math.min(...counted) : null;
  };
  const rankingRow = (p,i,subset) => ({
    positie:i+1, naam:name(p), punten:p.totalPoints, gespeeld:p.playedRounds,
    laagste_meetellende_score:minCounted(detail(p,subset))
  });
  const changes = played(after).map((p,i)=>{
    const old = previous.get(p.id);
    const oldDetails = detail(old?.p,beforeRounds);
    const newDetails = detail(p,afterRounds);
    const oldCounted = new Set(oldDetails.filter(d=>d.meetellend).map(d=>d.ronde));
    const today = newDetails.find(d=>d.ronde===number);
    const history = oldDetails.filter(d=>d.type!=='team_event');
    const wins = history.filter(d=>d.positie===1);
    const earlierNormal = beforeRounds.filter(r=>complete(r)&&r.round_type!=='team_event');
    let consecutiveWins = 0;
    for (const r of [...earlierNormal].reverse()) {
      if (!wins.some(d=>d.ronde===Number(r.round_number))) break;
      consecutiveWins++;
    }
    const best = history.length ? Math.min(...history.map(d=>d.positie)) : null;
    return {
      naam:name(p), positie_voor:old?.position ?? null, positie_na:i+1,
      plaatsen_gewonnen:old ? old.position-i-1 : null,
      punten_voor:old?.p.totalPoints ?? 0, punten_na:p.totalPoints,
      netto_punten:p.totalPoints-(old?.p.totalPoints ?? 0),
      deelgenomen:Boolean(today), dagpositie:today?.positie ?? null,
      dagpunten:today?.punten ?? null, dagresultaat_meetellend:today?.meetellend ?? null,
      nieuw_geschrapt:newDetails.filter(d=>!d.meetellend&&(oldCounted.has(d.ronde)||d.ronde===number)),
      schrapdrempel_voor:minCounted(oldDetails), schrapdrempel_na:minCounted(newDetails),
      beste_individuele_positie_voor:best,
      nieuw_persoonlijk_positierecord:!isTeam && Boolean(today) && (best===null||today.positie<best),
      opeenvolgende_individuele_rondezeges:!isTeam && today?.positie===1 ? consecutiveWins+1 : null,
      historie:newDetails.map(({gespeeld,...d})=>d)
    };
  });
  const xpSeason=Number(season.year)>=2027;
  const awardKey=xpSeason?'xp':'prijzengeld_eur';
  const award = p => {
    const value=xpSeason?p.xp_awarded:p.prize;
    return value==null || value==='' ? null : Number(value);
  };
  const paid = list => list.filter(p=>p[awardKey]>0);
  const individual = raw(round).map(p=>({
    positie:Number(p.position), naam:name(p),
    punten:detail(current.get(p.player_id)?.p,afterRounds).find(d=>d.ronde===number)?.punten ?? null,
    [awardKey]:award(p)
  })).sort((a,b)=>a.positie-b.positie);
  let teamEvent = null;
  if (isTeam) {
    const members=teamEventPlayers.filter(p=>p.round_id===round.id);
    const tournaments=teamEventTournaments.filter(t=>t.round_id===round.id);
    if (tournaments.length!==2 || tournaments.some(t=>{
      const list=members.filter(p=>p.tournament_id===t.id);
      return !list.length || !validPositions(list,list.length,'finish_position');
    })) throw new Error('Verwerk eerst de volledige uitslag van beide Team Event-toernooien.');
    teamEvent={
      toernooien:tournaments.sort((a,b)=>Number(a.tournament_number)-Number(b.tournament_number)).map(t=>{
        const uitslag=members.filter(p=>p.tournament_id===t.id).map(p=>({
          positie:Number(p.finish_position),naam:name(p),[awardKey]:award(p)
        })).sort((a,b)=>a.positie-b.positie);
        return {naam:Number(t.tournament_number)===1?'Toernooi A':'Toernooi B',uitslag,itm:paid(uitslag)};
      }),
      teams:teamEventTeams.filter(t=>t.round_id===round.id).map(t=>({
        naam:t.team_name || 'Team '+t.team_number, positie:Number(t.final_position)||null,
        rankingpunten:Number(t.ranking_points)||0,
        spelers:members.filter(p=>p.team_id===t.id).map(name)
      })).sort((a,b)=>(a.positie??Infinity)-(b.positie??Infinity))
    };
  }
  const periods = (list,subset) => buildPeriodRankings(list,subset,rankingResults,rules).map(p=>({
    periode:p.number,rondes:p.rounds,beste_resultaten:p.best,afgerond:p.complete,
    kampioen:p.complete&&p.players.length?name(p.players[0]):null,
    stand:p.players.map((s,i)=>({positie:i+1,naam:name(s),punten:s.periodPoints,gespeeld:s.periodPlayed}))
  }));
  const beforePeriods=periods(before,beforeRounds), afterPeriods=periods(after,afterRounds);
  const championIds = rules.direct_period_finalists ? buildPeriodRankings(after,afterRounds,rankingResults,rules)
    .filter(p=>p.complete&&p.players.length).map(p=>p.players[0].id) : [];
  const historical = ordered.some(r=>Number(r.round_number)>number&&entries(r).length);
  // Current registration/decline records cannot be reconstructed at an earlier date.
  const finalLists=buildFinalLists({
    ranking:after, declinedFinalists:historical?[]:declinedFinalists,
    finaleRegistrations:historical?[]:finaleRegistrations,
    finaleQualifications:historical?[]:finaleQualifications,
    periodChampionIds:championIds,rules,provisionalMinPlayed:provisionalMinPlayed2027(afterRounds,rankingResults),maxFinalists:season.max_finalists??27,maxWaitlist:season.max_waitlist??5
  });
  const qual = p => ({naam:name(p),rankingpositie:current.get(p.id)?.position??null,punten:p.totalPoints});
  const scheduled = schedule.filter(s=>s.round_number!=null && Number(s.round_number)>number &&
    !String(s.schedule_type||'').startsWith('final_')).sort((a,b)=>Number(a.round_number)-Number(b.round_number));
  const next=scheduled[0] || ordered.find(r=>Number(r.round_number)>number);
  const scheduleRow=r=>r?{ronde:r.round_number==null?null:Number(r.round_number),datum:r.round_date??null,
    type:r.schedule_type||r.round_type||'normal',multiplier:r.double_points?Number(rules.special_multiplier??2):1,
    periodeafsluiting:r.period_end??null,special:r.special_name??null}:null;
  const leader = list => list.length>0 ? {naam:name(list[0]),punten:list[0].totalPoints,
    voorsprong:list.length>1?list[0].totalPoints-list[1].totalPoints:null}:null;
  return {
    schema_versie:xpSeason?2:1, competitie:'OPTSCH Ranking', seizoen:season.year, ...(xpSeason?{eenheid:'XP'}:{valuta:'EUR'}), tijdzone:'Europe/Amsterdam',
    ronde:{...scheduleRow(round),deelnemers:Number(round.player_count),team_event:isTeam,
      [xpSeason?'uitgedeelde_xp':'prijzenpot_eur']:isTeam?teamEvent.toernooien.flatMap(t=>t.uitslag).reduce((s,p)=>s+(p[awardKey]??0),0):
      individual.some(p=>p[awardKey]===null)?null:individual.reduce((s,p)=>s+p[awardKey],0)},
    daguitslag:isTeam?null:individual, itm:isTeam?null:paid(individual), team_event:teamEvent,
    algemene_ranking:{beste_resultaten:season.best_results_count??20,
      voor:played(before).map((p,i)=>rankingRow(p,i,beforeRounds)),na:played(after).map((p,i)=>rankingRow(p,i,afterRounds)),
      koploper_voor:leader(played(before)),koploper_na:leader(played(after)),wijzigingen:changes,
      tiebreaker:'Meer punten, daarna minder gespeelde rondes, daarna naam (volgens rankingsoftware).'},
    periodes:{voor:beforePeriods,na:afterPeriods,directe_finaleplaats:Boolean(rules.direct_period_finalists)},
    finale:{status:historical?'Historische reconstructie zonder toenmalige afmeldingen of bevroren kwalificaties':'Actuele kwalificatie volgens website, voorlopig tenzij vastgelegd',
      maximaal:season.max_finalists??27,wachtlijst_max:season.max_waitlist??5,
      basis:finalLists.baseFinalists.map(qual),geselecteerd:finalLists.finalList.map(qual),
      wachtlijst:finalLists.reservePool.map(qual),volgende:finalLists.nextUp?qual(finalLists.nextUp):null,
      afmeldingen:historical?null:declinedFinalists.map(p=>({naam:name(p)})),
      periodekampioenen:championIds.map(id=>nameById.get(id))},
    volgende_ronde:scheduleRow(next), finale_planning:scheduleRow(schedule.find(s=>String(s.schedule_type||'').startsWith('final_'))),
    historie:afterRounds.filter(r=>entries(r).length).map(r=>({...scheduleRow(r),deelnemers:Number(r.player_count),volledig:complete(r)})),
    bijzonderheden:notes.trim()||null,
    aandachtspunten:[
      'Vermeld primair alle ITM-spelers met punten en werkelijk opgeslagen geldprijzen.',
      'Gebruik overige spelers als hun prestatie relevant is; verzin geen handen, deals of spelverloop.',
      'Punten en standen zijn herberekend volgens de huidige seizoenregels; historische afmeldingen zijn niet gereconstrueerd.',
      'Ontbrekende gegevens zijn null; een ontbrekende prijs is geen bevestiging van nul euro.',
      ...(beforeRounds.some(r=>entries(r).length&&!complete(r))?['Een eerdere uitslag is onvolledig; historische vergelijking kan afwijken.']:[])
    ]
  };
}

export function downloadReportJSON(data) {
  const blob=new Blob([JSON.stringify(data,null,2)+'\n'],{type:'application/json;charset=utf-8'});
  const url=URL.createObjectURL(blob);
  const a=document.createElement('a');
  a.href=url;
  a.download='OPTSCH_Ranking_'+data.seizoen+'_Ronde_'+String(data.ronde.ronde).padStart(2,'0')+'_Nabeschouwing.json';
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(()=>URL.revokeObjectURL(url),1000);
}
