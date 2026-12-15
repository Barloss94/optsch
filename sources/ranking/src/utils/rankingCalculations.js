import {
  BONUS_POINTS,
  BEST_RESULTS_COUNT,
  MAX_FINALISTS,
  MAX_WAITLIST,
  TOTAL_FINAL_STACK,
  BASE_FINAL_STACK,
  FINAL_WINNER_MAX_PAYOUT,
  FINAL_PAYOUT_REFERENCE
} from '../constants/rankingConstants';

import { compareSporting, qualification2027, replaceFinalists2027, periodBonus2027 } from './rules2027.mjs';

export const roundTo100 = (value) =>
  Math.round(value / 100) * 100;

export const roundDown5 = (n) =>
  Math.floor(n / 5) * 5;

export const roundUp5 = (n) =>
  Math.ceil(n / 5) * 5;

export const roundDown025 = (n) =>
  Math.floor(n * 4) / 4;

export const getRoundPoints = (
  position,
  totalPlayers,
  rules = {}
) => {
  if (
    !position ||
    !totalPlayers ||
    position > totalPlayers
  ) {
    return 0;
  }

  const basePoints =
    totalPlayers - position + 1;

  const bonusPoints =
    (Array.isArray(rules?.bonus_points) ? Number(rules.bonus_points[position-1]) : BONUS_POINTS[position]) || 0;

  return basePoints + bonusPoints;
};

export const getDisplayRoundPoints = (
  position,
  totalPlayers,
  doublePoints = false,
  rules = {}
) => {
  const basePoints = getRoundPoints(
    position,
    totalPlayers,
    rules
  );

  return doublePoints
    ? basePoints * Number(rules?.special_multiplier ?? 2)
    : basePoints;
};

export const getPaidPlacesForRound = (
  playerCount,
  rules = {}
) => {
  if (
    !playerCount ||
    playerCount <= 0
  ) {
    return 0;
  }

  return Math.min(
    Number(rules?.max_paid_places ?? 6),
    Math.ceil(playerCount * Number(rules?.paid_percentage ?? 15)/100)
  );
};

export const getRoundPayoutPercentages = (
  paidPlaces,
  rules = {}
) => {
  const payoutMap = {
    1: [100],
    2: [65, 35],
    3: [50, 30, 20],
    4: [45, 25, 18, 12],
    5: [40, 23, 16, 12, 9],
    6: [35, 22, 16, 11, 9, 7],
    7: [32, 21, 15, 11, 9, 7, 5],
    8: [30, 20, 14, 11, 9, 7, 5, 4],
    9: [
      29,
      19,
      13,
      11,
      9,
      7,
      5,
      4,
      3
    ],
    10: [
      28,
      18,
      13,
      11,
      9,
      7,
      5,
      4,
      3,
      2
    ],
    11: [
      27,
      18,
      12,
      11,
      9,
      7,
      5,
      4,
      3,
      2,
      2
    ],
    12: [
      26,
      17,
      12,
      10,
      9,
      7,
      5,
      4,
      3,
      3,
      2,
      2
    ],
    13: [
      25,
      17,
      12,
      10,
      8,
      7,
      5,
      4,
      3,
      3,
      2,
      2,
      2
    ],
    14: [
      24,
      16,
      12,
      10,
      8,
      7,
      5,
      4,
      3,
      3,
      2,
      2,
      2,
      2
    ]
  };

  return rules?.['payout_'+paidPlaces] ?? payoutMap[paidPlaces] ?? [];
};

export const getHostFeeForRound = (
  playerCount,
  forceHighFee = false,
  rules = {}
) => {
  const total =
    Number(playerCount) || 0;

  if (total <= 0) {
    return 0;
  }

  const fees=rules?.host_fees ?? [5,6,8,15];
  const thresholds=rules?.host_fee_thresholds ?? [9,18,36];
  if (forceHighFee) {
    return fees[3];
  }

  if (total <= thresholds[0]) {
    return fees[0];
  }

  if (total <= thresholds[1]) {
    return fees[1];
  }

  if (total <= thresholds[2]) {
    return fees[2];
  }

  return fees[3];
};

export const getEffectiveDaypotPlayers = (
  playerCount,
  forceHighFee = false,
  daypotContribution = 5,
  rules = {}
) => {
  const total =
    Number(playerCount) || 0;

  if (total <= 0) {
    return 0;
  }

  const hostFee =
    getHostFeeForRound(
      total,
      forceHighFee,
      rules
    );

  return Math.max(
    0,
    daypotContribution > 0 ? total - hostFee / daypotContribution : 0
  );
};

export const getRoundPrizePool = (
  playerCount,
  forceHighFee = false,
  daypotContribution = 5,
  rules = {}
) => {
  const total =
    Number(playerCount) || 0;

  if (total <= 0) {
    return 0;
  }

  const grossPot =
    total * daypotContribution;

  const hostFee =
    getHostFeeForRound(
      total,
      forceHighFee,
      rules
    );

  return Math.max(
    0,
    grossPot - hostFee
  );
};

export const getTeamEventTournamentPrizePool = (
  playerCount,
  daypotContribution = 5,
  rules = {}
) => {
  const total =
    Number(playerCount) || 0;

  if (total <= 0) {
    return 0;
  }

  return Math.max(
    0,
    (total * daypotContribution - Number(rules?.team_fee ?? 15)) / 2
  );
};

export const getTeamEventTournamentPrizes = (
  totalPlayers,
  tournamentPlayers,
  daypotContribution = 5,
  rules = {}
) => {
  const paidPlaces =
    getPaidPlacesForRound(
      tournamentPlayers,
      rules
    );

  if (!paidPlaces) {
    return [];
  }

  const percentages =
    getRoundPayoutPercentages(
      paidPlaces,
      rules
    );

  const totalPot =
    getTeamEventTournamentPrizePool(
      totalPlayers,
      daypotContribution,
      rules
    );

  if (
    !percentages.length ||
    totalPot <= 0
  ) {
    return [];
  }

  const raw =
    percentages.map(
      (percentage) =>
        (
          totalPot *
          percentage
        ) / 100
    );

  const roundedDown =
    raw.map(roundDown025);

  let remainder =
    Math.round(
      (
        totalPot -
        roundedDown.reduce(
          (sum, value) =>
            sum + value,
          0
        )
      ) * 100
    ) / 100;

  const prizes = [
    ...roundedDown
  ];

  for (
    let index = 0;
    index < prizes.length &&
    remainder >= 0.25 - 0.0001;
    index += 1
  ) {
    prizes[index] =
      Math.round(
        (
          prizes[index] +
          0.25
        ) * 100
      ) / 100;

    remainder =
      Math.round(
        (
          remainder -
          0.25
        ) * 100
      ) / 100;

    if (
      index ===
        prizes.length - 1 &&
      remainder >=
        0.25 - 0.0001
    ) {
      index = -1;
    }
  }

  return prizes;
};

export const splitFirstTwoPrizes = (
  prizes
) => {
  if (
    !prizes ||
    prizes.length < 2
  ) {
    return prizes;
  }

  const combined =
    Math.round(
      (
        prizes[0] +
        prizes[1]
      ) * 100
    );

  const second =
    Math.floor(combined / 2);

  const first =
    combined - second;

  return [
    first / 100,
    second / 100,
    ...prizes.slice(2)
  ];
};

export const getRoundPrizes = (
  playerCount,
  splitFirstTwo = false,
  forceHighFee = false,
  daypotContribution = 5,
  rules = {}
) => {
  const paidPlaces =
    getPaidPlacesForRound(
      playerCount,
      rules
    );

  const percentages =
    getRoundPayoutPercentages(
      paidPlaces,
      rules
    );

  const totalPot =
    getRoundPrizePool(
      playerCount,
      forceHighFee,
      daypotContribution,
      rules
    );

  if (
    !paidPlaces ||
    !percentages.length ||
    totalPot <= 0
  ) {
    return [];
  }

  const raw =
    percentages.map(
      (percentage) =>
        (
          totalPot *
          percentage
        ) / 100
    );

  const roundedDown =
    raw.map(
      (value) =>
        roundDown025(value)
    );

  let remainder =
    Math.round(
      (
        totalPot -
        roundedDown.reduce(
          (sum, value) =>
            sum + value,
          0
        )
      ) * 100
    ) / 100;

  const prizes = [
    ...roundedDown
  ];

  for (
    let index = 0;
    index < prizes.length &&
    remainder >= 0.25 - 0.0001;
    index += 1
  ) {
    prizes[index] =
      Math.round(
        (
          prizes[index] +
          0.25
        ) * 100
      ) / 100;

    remainder =
      Math.round(
        (
          remainder -
          0.25
        ) * 100
      ) / 100;

    if (
      index ===
        prizes.length - 1 &&
      remainder >=
        0.25 - 0.0001
    ) {
      index = -1;
    }
  }

  return splitFirstTwo
    ? splitFirstTwoPrizes(prizes)
    : prizes;
};

export const getSafePayouts = (
  pot, rules = {}
) => {
  const rawPot =
    Number(pot) || 0;

  const roundedPot =
    Math.floor(
      rawPot / 5
    ) * 5;

  const removedRemainder =
    Math.max(
      0,
      Math.round(
        (
          rawPot -
          roundedPot
        ) * 100
      ) / 100
    );

  if (roundedPot <= 0) {
    return {
      places: [
        0,
        0,
        0,
        0,
        0,
        0,
        0,
        0,
        0
      ],
      payoutPot: 0,
      removedRemainder
    };
  }

  if(rules?.custom_final_payout && Array.isArray(rules.final_payout_percentages)){
    const units=Math.floor(roundedPot/5),exact=rules.final_payout_percentages.map(p=>units*Number(p)/100),alloc=exact.map(Math.floor);
    let left=units-alloc.reduce((a,b)=>a+b,0);const order=exact.map((v,i)=>({i,f:v-alloc[i]})).sort((a,b)=>b.f-a.f||a.i-b.i);for(const x of order){if(left--<=0)break;alloc[x.i]++;}
    return {places:alloc.map(v=>v*5),payoutPot:roundedPot,removedRemainder};
  }
  const payoutUnits =
    Math.round(
      roundedPot / 5
    );

  const referenceUnits =
    FINAL_PAYOUT_REFERENCE.map(
      (amount) =>
        Math.round(
          amount / 5
        )
    );

  const referenceTotalUnits =
    referenceUnits.reduce(
      (sum, value) =>
        sum + value,
      0
    );

  const maxWinnerUnits =
    Math.round(
      FINAL_WINNER_MAX_PAYOUT /
        5
    );

  const targetUnits =
    payoutUnits <=
    referenceTotalUnits
      ? referenceUnits.map(
          (value) =>
            value *
            (
              payoutUnits /
              referenceTotalUnits
            )
        )
      : (() => {
          const excessUnits =
            payoutUnits -
            referenceTotalUnits;

          const lowerReferenceTotal =
            referenceUnits
              .slice(1)
              .reduce(
                (sum, value) =>
                  sum + value,
                0
              );

          return [
            maxWinnerUnits,
            ...referenceUnits
              .slice(1)
              .map(
                (value) =>
                  value +
                  (
                    excessUnits *
                    value
                  ) /
                    lowerReferenceTotal
              )
          ];
        })();

  const targetWinnerUnits =
    payoutUnits <=
    referenceTotalUnits
      ? Math.min(
          maxWinnerUnits,
          Math.max(
            1,
            Math.round(
              targetUnits[0]
            )
          )
        )
      : maxWinnerUnits;

  const memo = new Map();

  const search = (
    index,
    previousPrize,
    previousDifference,
    previousReduction,
    remainingUnits,
    fixedFirstPrize
  ) => {
    const key = [
      index,
      previousPrize,
      previousDifference,
      previousReduction,
      remainingUnits,
      fixedFirstPrize
    ].join('|');

    if (memo.has(key)) {
      return memo.get(key);
    }

    if (index === 9) {
      const result =
        remainingUnits === 0
          ? {
              cost: 0,
              values: []
            }
          : null;

      memo.set(
        key,
        result
      );

      return result;
    }

    const positionsLeft =
      9 - index;

    const candidates =
      index === 0
        ? [fixedFirstPrize]
        : Array.from(
            {
              length:
                Math.max(
                  0,
                  previousPrize - 1
                )
            },
            (_, offset) =>
              previousPrize -
              1 -
              offset
          );

    let best = null;

    for (
      const candidate
      of candidates
    ) {
      if (
        candidate <= 0 ||
        candidate >
          remainingUnits
      ) {
        continue;
      }

      const afterCandidate =
        remainingUnits -
        candidate;

      const remainingPositions =
        positionsLeft - 1;

      if (
        remainingPositions > 0
      ) {
        if (
          candidate - 1 <
          remainingPositions
        ) {
          continue;
        }

        const minimumRemaining =
          (
            remainingPositions *
            (
              remainingPositions +
              1
            )
          ) / 2;

        const maximumRemaining =
          (
            remainingPositions *
            (
              2 *
                (
                  candidate -
                  1
                ) -
              (
                remainingPositions -
                1
              )
            )
          ) / 2;

        if (
          afterCandidate <
            minimumRemaining ||
          afterCandidate >
            maximumRemaining
        ) {
          continue;
        }
      } else if (
        afterCandidate !== 0
      ) {
        continue;
      }

      let difference = 0;
      let reduction =
        Number.MAX_SAFE_INTEGER;

      if (index >= 1) {
        difference =
          previousPrize -
          candidate;

        if (
          difference <= 0
        ) {
          continue;
        }

        if (index >= 2) {
          if (
            difference >=
            previousDifference
          ) {
            continue;
          }

          reduction =
            previousDifference -
            difference;

          if (
            reduction < 1
          ) {
            continue;
          }

          if (
            index >= 3 &&
            reduction >
              previousReduction
          ) {
            continue;
          }
        }
      }

      const next =
        search(
          index + 1,
          candidate,
          difference,
          reduction,
          afterCandidate,
          fixedFirstPrize
        );

      if (!next) {
        continue;
      }

      const ownCost =
        (
          candidate -
          targetUnits[index]
        ) ** 2;

      const totalCost =
        ownCost +
        next.cost;

      if (
        !best ||
        totalCost <
          best.cost
      ) {
        best = {
          cost:
            totalCost,
          values: [
            candidate,
            ...next.values
          ]
        };
      }
    }

    memo.set(
      key,
      best
    );

    return best;
  };

  let solution = null;

  for (
    let winnerUnits =
      targetWinnerUnits;
    winnerUnits >= 1;
    winnerUnits -= 1
  ) {
    memo.clear();

    solution =
      search(
        0,
        0,
        0,
        Number.MAX_SAFE_INTEGER,
        payoutUnits,
        winnerUnits
      );

    if (solution) {
      break;
    }
  }

  if (!solution) {
    return {
      places: [
        roundedPot,
        0,
        0,
        0,
        0,
        0,
        0,
        0,
        0
      ],
      payoutPot:
        roundedPot,
      removedRemainder
    };
  }

  return {
    places:
      solution.values.map(
        (value) =>
          value * 5
      ),
    payoutPot:
      roundedPot,
    removedRemainder
  };
};

export const buildRanking = ({
  players,
  rounds,
  roundResults,
  getRoundPlayerCount,
  getRoundDoublePoints,
  bestResultsCount = BEST_RESULTS_COUNT,
  rules = {}
}) => {
  const data =
    players.map((player) => {
      const roundDetails =
        rounds.map((round) => {
          const results =
            roundResults[
              round.round_number
            ] || [];

          const totalPlayers =
            getRoundPlayerCount(
              round.round_number
            );

          const index =
            results.findIndex(
              (entry) =>
                entry.player_id ===
                player.id
            );

          const result =
            index >= 0
              ? results[index]
              : null;

          const pos =
            result
              ? Number(
                  result.position
                ) ||
                index + 1
              : 0;

          const hasStoredPoints =
            result &&
            result.points !== null &&
            result.points !== undefined;

          const isTeamEvent =
            round.round_type ===
            'team_event';

          const points =
            isTeamEvent &&
            hasStoredPoints
              ? Number(
                  result.points
                ) || 0
              : getDisplayRoundPoints(
                  pos,
                  totalPlayers,
                  getRoundDoublePoints(
                    round.round_number
                  ),
                  rules
                );

          return {
            pos,
            points,
            totalPlayers,
            hasData:
              Boolean(result)
          };
        });

      const rankedRoundDetails =
        roundDetails
          .map(
            (detail, index) => ({
              ...detail,
              originalIndex: index
            })
          )
          .filter(
            (detail) =>
              detail.hasData
          )
          .sort(
            (a, b) => {
              if (
                b.points !==
                a.points
              ) {
                return (
                  b.points -
                  a.points
                );
              }

              return (
                a.originalIndex -
                b.originalIndex
              );
            }
          );

      const countedIndexes =
        new Set(
          rankedRoundDetails
            .slice(
              0,
              Math.max(1, Number(bestResultsCount) || BEST_RESULTS_COUNT)
            )
            .map(
              (detail) =>
                detail.originalIndex
            )
        );

      const roundDetailsWithCounted =
        roundDetails.map(
          (detail, index) => ({
            ...detail,
            isCounted:
              detail.hasData &&
              countedIndexes.has(
                index
              )
          })
        );

      const totalPoints =
        roundDetailsWithCounted
          .filter(
            (detail) =>
              detail.isCounted
          )
          .reduce(
            (sum, detail) =>
              sum + detail.points,
            0
          );

      const playedRounds =
        roundDetailsWithCounted.filter(
          (detail) =>
            detail.hasData
        ).length;

      return {
        ...player,
        displayName:
          player.public_display_name || player.preferred_name ||
          player.name,
        roundDetails:
          roundDetailsWithCounted,
        totalPoints,
        playedRounds,
        countedPositions: roundDetailsWithCounted.filter(d=>d.isCounted).map(d=>d.pos)
      };
    });

  if(Number(rules?.regulation_version)===2027){
    const periods=buildPeriodRankings(data,rounds,roundResults,rules);
    const titles=new Map();
    for(const period of periods)if(period.complete&&period.players.length){
      const id=period.players[0].id;
      titles.set(id,(titles.get(id)||0)+1);
    }
    const official=rules.official_standings?.season||{};
    return data.map(p=>({...p,periodTitles:titles.get(p.id)||0})).sort((a,b)=>{
      const sporting=compareSporting(a,b);
      if(sporting)return sporting;
      // Until an official server draw exists, use a stable provisional display order.
      return (official[a.id]??Infinity)-(official[b.id]??Infinity)||String(a.id).localeCompare(String(b.id));
    });
  }
  return data.sort(
    (a, b) => {
      if (
        b.totalPoints !==
        a.totalPoints
      ) {
        return (
          b.totalPoints -
          a.totalPoints
        );
      }

      if (
        a.playedRounds !==
        b.playedRounds
      ) {
        return (
          a.playedRounds -
          b.playedRounds
        );
      }

      return a.displayName.localeCompare(
        b.displayName
      );
    }
  );
};

export const buildPeriodRankings = (ranking,rounds,roundResults,rules={}) => (rules?.periods||[]).map((period,index)=>{
 const wanted=new Set(period.rounds.map(Number));
 const indexes=rounds.map((r,i)=>({r,i})).filter(x=>wanted.has(Number(x.r.round_number)));
 const complete=indexes.length===wanted.size&&indexes.every(({r})=>Number(r.player_count)>0&&(roundResults[r.round_number]||[]).filter(x=>x.player_id).length===Number(r.player_count));
 const players=ranking.map(p=>{
   const scores=indexes.map(({i})=>({detail:p.roundDetails[i],i})).filter(x=>x.detail?.hasData).sort((a,b)=>b.detail.points-a.detail.points||a.i-b.i);
   const counted=scores.slice(0,period.best);
   return {...p,periodPlayed:scores.length,periodPoints:counted.reduce((sum,x)=>sum+x.detail.points,0),periodPositions:counted.map(x=>x.detail.pos)};
 }).filter(p=>p.periodPlayed>0).sort((a,b)=>{
   if(Number(rules?.regulation_version)===2027){
     const official=rules.official_standings?.periods?.[index+1]||{};
     return compareSporting(a,b,{period:true})||(official[a.id]??Infinity)-(official[b.id]??Infinity)||String(a.id).localeCompare(String(b.id));
   }
   return b.periodPoints-a.periodPoints||a.periodPlayed-b.periodPlayed||(a.displayName<b.displayName?-1:a.displayName>b.displayName?1:0)||String(a.id).localeCompare(String(b.id));
 });
 return {number:index+1,rounds:period.rounds,best:period.best,complete,players};
});
export const buildFinalLists = ({
  ranking,
  declinedFinalists,
  finaleRegistrations = [],
  finaleQualifications = [],
  maxFinalists = MAX_FINALISTS,
  maxWaitlist = MAX_WAITLIST,
  periodChampionIds = [],
  provisionalMinPlayed = 5,
  rules = {}
}) => {
  const declinedIds = new Set(declinedFinalists.map(item => item.player_id));
  const confirmedIds = new Set(finaleRegistrations
    .filter(item => item.status === 'confirmed')
    .map(item => item.player_id));
  const byId = new Map(ranking.map(player => [player.id, player]));
  const frozen = finaleQualifications.length > 0;
  if(Number(rules?.regulation_version)===2027){
    const frozenEntries=[...finaleQualifications].sort((a,b)=>a.rank_position-b.rank_position);
    const provisional=qualification2027(ranking,periodChampionIds,{minPlayed:provisionalMinPlayed});
    const baseFinalists=frozen?frozenEntries.filter(q=>q.qualification_type==='finalist').map(q=>byId.get(q.player_id)).filter(Boolean):provisional.finalists;
    const reservePool=frozen?frozenEntries.filter(q=>q.qualification_type==='waitlist').map(q=>byId.get(q.player_id)).filter(Boolean).slice(0,5):provisional.reserves;
    return {baseFinalists,reservePool,...replaceFinalists2027(baseFinalists,reservePool,[...declinedIds])};
  }
  const championIds = new Set(periodChampionIds);
  const provisional = ranking.filter(p=>p.playedRounds>0).map((p,i)=>({p,rank:i+1})).sort((a,b)=>Number(championIds.has(b.p.id))-Number(championIds.has(a.p.id))||a.rank-b.rank);
  const qualifications = frozen
    ? [...finaleQualifications].sort((a, b) => a.rank_position - b.rank_position)
    : provisional.slice(0, maxFinalists + maxWaitlist).map(({p,rank}, index) => ({
        player_id: p.id,
        rank_position: rank,
        qualification_type: index < maxFinalists ? 'finalist' : 'waitlist'
      }));
  const entries = qualifications.map(q => ({ ...q, player: byId.get(q.player_id) }))
    .filter(q => q.player);
  const baseFinalists = entries.filter(q => q.qualification_type === 'finalist').map(q => q.player);
  const reservePool = entries.filter(q => q.qualification_type === 'waitlist').map(q => q.player);
  const availableReserves = reservePool.filter(player => !declinedIds.has(player.id));
  const priority = q => confirmedIds.has(q.player_id) ? 0 : q.qualification_type === 'finalist' ? 1 : 2;
  const selectedIds = new Set(entries.filter(q => !declinedIds.has(q.player_id))
    .sort((a, b) => priority(a) - priority(b) || a.rank_position - b.rank_position)
    .slice(0, maxFinalists).map(q => q.player_id));
  const activeBase = baseFinalists.filter(player => selectedIds.has(player.id));
  const replacements = availableReserves.filter(player => selectedIds.has(player.id))
    .sort((a, b) => Number(confirmedIds.has(b.id)) - Number(confirmedIds.has(a.id)));
  return {
    baseFinalists,
    reservePool,
    availableReserves,
    finalList: [...activeBase, ...replacements],
    nextUp: availableReserves.find(player => !selectedIds.has(player.id)) || null
  };
};

export const buildFinalStackList = (
  finalList,
  baseStack = BASE_FINAL_STACK,
  totalStack = TOTAL_FINAL_STACK,
  rules = {}
) => {
  const totalFinalistPoints =
    finalList.reduce(
      (sum, player) =>
        sum +
        (
          player.totalPoints ||
          0
        ),
      0
    );

  const totalBaseStack =
    finalList.length *
    baseStack;

  const remainingStack =
    Math.max(
      0,
      totalStack -
        totalBaseStack
    );

  const stacks =
    finalList.map(
      (player) => {
        const rawBonus =
          totalFinalistPoints > 0
            ? (
                player.totalPoints /
                totalFinalistPoints
              ) *
              remainingStack
            : remainingStack / Math.max(1,finalList.length);

        const bonusStack =
          roundTo100(rawBonus);

        return {
          ...player,
          baseStack:
            baseStack,
          bonusStack,
          finalStack:
            baseStack +
            bonusStack
        };
      }
    );

  const currentTotal =
    stacks.reduce(
      (sum, player) =>
        sum +
        player.finalStack,
      0
    );

  const diff =
    totalStack -
    currentTotal;

  if (
    stacks.length > 0 &&
    diff !== 0
  ) {
    stacks[0] = {
      ...stacks[0],
      bonusStack:
        stacks[0].bonusStack +
        diff,
      finalStack:
        stacks[0].finalStack +
        diff
    };
  }

  if(Number(rules?.regulation_version)===2027)return stacks.map(p=>{const periodBonusStack=periodBonus2027(p.periodTitles);return {...p,periodBonusStack,bonusStack:p.bonusStack+periodBonusStack,finalStack:p.finalStack+periodBonusStack};});
  return stacks;
};