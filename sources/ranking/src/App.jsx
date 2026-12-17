import React, { useEffect, useMemo, useRef, useState } from 'react';
import html2canvas from 'html2canvas';
import './App.css';

import { supabase } from './lib/supabaseClient';
import { useAuthProfile } from './hooks/useAuthProfile';
import { useRankingData } from './hooks/useRankingData';
import { useMyFinancialStats } from './hooks/useMyFinancialStats';

import AppHeader from './components/AppHeader';
import Sidebar from './components/Sidebar';
import PlayerAdminPanel from './components/PlayerAdminPanel';
import RankingTable from './components/RankingTable';
import PeriodStandings from './components/PeriodStandings';
import LiveSupercupImpact from './components/LiveSupercupImpact';
import RoundView from './components/RoundView';
import { buildReportData, downloadReportJSON } from './utils/reportExport';
import { provisionalMinPlayed2027 } from './utils/rules2027.mjs';
import { rankingSupercupFunding, rankingTitleAwards } from './utils/supercupFunding.mjs';
import FinalistsView from './components/FinalistsView';
import FinalView from './components/FinalView';
import PotView from './components/PotView';
import AuditLogView from './components/AuditLogView';
import UserManagementView from './components/UserManagementView';
import AliasManagementView from './components/AliasManagementView';
import PaymentsView from './components/PaymentsView';
import MyRoundsView from './components/MyRoundsView';
import MyStatsView from './components/MyStatsView';
import InfoView from './components/InfoView';
import GeneralStatsView from './components/GeneralStatsView';
import TournamentScheduleView from './components/TournamentScheduleView';
import SettingsView from './components/SettingsView';
import SeasonArchive from './components/SeasonArchive';
import DelegatedResultsView from './components/DelegatedResultsView';

import { extractPlayerNamesFromCSV, extractFinalResultsFromCSV } from './utils/csv';
import { normalizeName } from './utils/formatters';
import {
  buildFinalLists,
  buildPeriodRankings,
  buildFinalStackList,
  buildRanking,
  getDisplayRoundPoints,
  getRoundPrizes,
  getSafePayouts
} from './utils/rankingCalculations';

import {
  deleteTeamEventTeam,
  ensureTeamEventTournaments,
  importTeamEventTeamsCSV,
  importTeamEventTournamentCSV,
  saveTeamEventTeam
} from './services/teamEventService';

const BUNQ_BASE_URL = 'https://bunq.me/optsch';

export default function App() {
  const exportRef = useRef(null);

  const {
    user,
    profile,
    loadingAuth,
    profileLoading,
    profileError,
    reloadProfile,
    isAdmin,
    isTechnicalAdmin,
    isHostOrAdmin,
    financialStatsEnabled
  } = useAuthProfile();

  const {
    season,
    seasons,
    setSelectedSeasonId,
    players,
    playerAliases,
    rounds,
    roundEntries,
    roundResults,
    teamEventTournaments,
    teamEventTeams,
    teamEventPlayers,
    declinedFinalists,
    finaleRegistrations,
    finaleQualifications,
    finaleSettings,
    finalResults,
    finalExpenses,
    payments,
    paymentPlayers,
    roundPayments,
    paymentTransactions,
    auditLog,
    registrationNotificationCount,
    loadingData,
    reloadData
  } = useRankingData();

  const xpSeason = Number(season?.year)>=2027;
  const paymentsEnabled = !xpSeason && isAdmin && season?.variable_rules?.payments_enabled === true;
  const [view, setView] = useState('overview');
  useEffect(() => { if (!paymentsEnabled && view === 'payments') setView('total'); }, [paymentsEnabled, view]);
  const [canSubmitDelegatedResults, setCanSubmitDelegatedResults] = useState(false);
  useEffect(() => {
    let active = true;
    setCanSubmitDelegatedResults(false);
    if (!user?.id) return () => {active=false;};
    void supabase.rpc('optsch_can_submit_ranking_results').then(({data,error}) => {
      if(active && !error) setCanSubmitDelegatedResults(data===true);
    });
    return () => {active=false;};
  }, [user?.id]);
  const [splitFirstTwo, setSplitFirstTwo] =
    useState(false);
  const [newExpenseLabel, setNewExpenseLabel] =
    useState('');
  const [newExpenseAmount, setNewExpenseAmount] =
    useState('');

  const currentPlayer =
    players.find(
      (player) =>
        player.id === profile?.player_id
    ) || null;

  const showMyRounds = Boolean(currentPlayer);

  const {
    financialStats,
    loadingFinancialStats
  } = useMyFinancialStats({
    user,
    currentPlayer,
    financialStatsEnabled
  });

  const canAddPlayers = isHostOrAdmin;
  const canManagePlayers = isAdmin;
  const canEnterResults = isHostOrAdmin;
  const canViewRoundPrizes = isAdmin;

  const exportRoundReport = async (round) => {
    if (!isAdmin || loadingData || !season?.id) return;
    try {
      const { data: schedule, error } = await supabase
        .from('tournament_schedule').select('round_number,round_date,schedule_type,double_points,period_end,special_name')
        .eq('season_id', season.id);
      if (error) throw new Error('Kalender laden mislukt: '+error.message);
      const notes = window.prompt('Bijzonderheden van de avond (optioneel, bijvoorbeeld een bevestigde deal):', '');
      if (notes === null) return;
      const data = buildReportData({
        season, round, rounds, players, rankingResults, roundResults,
        teamEventTournaments, teamEventTeams, teamEventPlayers,
        declinedFinalists, finaleRegistrations, finaleQualifications, schedule: schedule || [], notes
      });
      downloadReportJSON(data);
    } catch (error) {
      window.alert(error.message || 'JSON-export mislukt.');
    }
  };

  const finaleLocked = Boolean(
    finaleSettings?.finale_locked
  );

  const getRoundPlayerCount = (
    roundNumber
  ) => {
    const round = rounds.find(
      (item) =>
        item.round_number === roundNumber
    );

    return Number(round?.player_count) || 0;
  };

  const getRoundDoublePoints = (
    roundNumber
  ) => {
    const round = rounds.find(
      (item) =>
        item.round_number === roundNumber
    );

    return Boolean(round?.double_points);
  };

  const rankingResults = useMemo(() => {
    const combinedResults = {
      ...roundResults
    };

    const playerById = new Map(
      players.map((player) => [
        player.id,
        player
      ])
    );

    for (const round of rounds) {
      if (
        round.round_type !== 'team_event'
      ) {
        continue;
      }

      const teamsForRound =
        teamEventTeams.filter(
          (team) =>
            team.round_id === round.id
        );

      const playersForRound =
        teamEventPlayers.filter(
          (teamPlayer) =>
            teamPlayer.round_id === round.id
        );

      const teamEventResults = [];

      for (const team of teamsForRound) {
        const teamMembers =
          playersForRound.filter(
            (teamPlayer) =>
              teamPlayer.team_id === team.id
          );

        const hasCompleteResult =
          teamMembers.length === 2 &&
          teamMembers.every(
            (teamPlayer) =>
              teamPlayer.finish_position !==
                null &&
              teamPlayer.finish_position !==
                undefined
          );

        if (!hasCompleteResult) {
          continue;
        }

        for (const teamMember of teamMembers) {
          const player = playerById.get(
            teamMember.player_id
          );

          teamEventResults.push({
            id: `team-event-${team.id}-${teamMember.player_id}`,
            season_id: round.season_id,
            round_id: round.id,
            round_number:
              round.round_number,
            position:
              Number(team.final_position) ||
              null,
            player_id:
              teamMember.player_id,
            player_name:
              player?.preferred_name ||
              player?.name ||
              'Onbekende speler',
            points:
              Number(
                team.ranking_points
              ) || 0,
            prize: 0,
            team_event_team_id: team.id
          });
        }
      }

      combinedResults[
        round.round_number
      ] = teamEventResults;
    }

    return combinedResults;
  }, [
    players,
    rounds,
    roundResults,
    teamEventTeams,
    teamEventPlayers
  ]);

  const ranking = useMemo(() => {
    return buildRanking({
      players,
      rounds,
      roundResults: rankingResults,
      getRoundPlayerCount,
      getRoundDoublePoints,
      rules: season?.variable_rules ?? {},
      bestResultsCount: season?.best_results_count
    });
  }, [players, rounds, rankingResults, season?.best_results_count, season?.variable_rules]);

  // Alleen deelnemers met een daadwerkelijk verwerkt resultaat staan in de seizoensranglijst.
  const visibleRanking = useMemo(() => ranking.filter(player => Number(player.playedRounds) > 0), [ranking]);

  const periodRankings=useMemo(()=>buildPeriodRankings(ranking,rounds,rankingResults,season?.variable_rules),[ranking,rounds,rankingResults,season?.variable_rules]);
  const periodChampionIds=useMemo(()=>season?.variable_rules?.direct_period_finalists?periodRankings.filter(p=>p.complete&&p.players.length).map(p=>p.players[0].id):[],[periodRankings,season?.variable_rules]);
  const {
    baseFinalists,
    reservePool,
    availableReserves,
    finalList,
    nextUp
  } = useMemo(() => {
    return buildFinalLists({
      ranking,
      declinedFinalists,
      finaleRegistrations,
      finaleQualifications,
      periodChampionIds,
      provisionalMinPlayed: provisionalMinPlayed2027(rounds, rankingResults),
      rules: season?.variable_rules ?? {},
      maxFinalists: season?.max_finalists ?? 27,
      maxWaitlist: season?.max_waitlist ?? 5
    });
  }, [
    ranking,
    declinedFinalists,
    finaleRegistrations,
    finaleQualifications,
    season?.max_finalists,
    season?.max_waitlist,
    periodChampionIds,
    rounds,
    rankingResults,
    season?.variable_rules
  ]);

  const finalStackList = useMemo(() => {
    return buildFinalStackList(finalList, season?.base_final_stack ?? 20000, season?.total_final_stack ?? 1350000,season?.variable_rules ?? {});
  }, [finalList,season?.base_final_stack,season?.total_final_stack,season?.variable_rules]);

  useEffect(() => {
    const interval =
      window.setInterval(
        () => {
          reloadData();
        },
        60000
      );

    return () =>
      window.clearInterval(
        interval
      );
  }, [reloadData]);

  const finalPotContribution = Number(season?.final_pot_contribution ?? 2.5);
  const daypotContribution = xpSeason ? 0 : season?.final_pot_contribution == null ? 5 : Number(season.buy_in) - finalPotContribution;
  const finalPotBreakdown = useMemo(() => {
    return rounds.map((round) => {
      const isTeamEvent =
        round.round_type === 'team_event';

      const entries = isTeamEvent
        ? teamEventPlayers.filter(
            (teamEventPlayer) =>
              teamEventPlayer.round_id ===
                round.id &&
              teamEventPlayer.finish_position !==
                null &&
              teamEventPlayer.finish_position !==
                undefined
          ).length
        : Number(round.player_count) || 0;

      return {
        round: round.round_number,
        entries,
        contribution: entries * finalPotContribution
      };
    });
  }, [rounds, teamEventPlayers, finalPotContribution]);

  const grossFinalPot = useMemo(() => {
    return finalPotBreakdown.reduce(
      (sum, item) =>
        sum + item.contribution,
      0
    );
  }, [finalPotBreakdown]);

  const totalFinalExpenses = useMemo(() => {
    return finalExpenses.reduce(
      (sum, item) => {
        const amount =
          Number(item.amount) || 0;

        return amount > 0
          ? sum + amount
          : sum;
      },
      0
    );
  }, [finalExpenses]);

  const totalFinalAdditions = useMemo(() => {
    return finalExpenses.reduce(
      (sum, item) => {
        const amount =
          Number(item.amount) || 0;

        return amount < 0
          ? sum + Math.abs(amount)
          : sum;
      },
      0
    );
  }, [finalExpenses]);

  const supercupFunding = rankingSupercupFunding(season?.variable_rules);
  const titleAwards = rankingTitleAwards(season?.variable_rules);
  const finalPot = Math.max(
    0,
    grossFinalPot +
      totalFinalAdditions -
      totalFinalExpenses - supercupFunding.totalDeduction - titleAwards.total
  );

  // Historische finaleprijzen komen uit de opgeslagen uitslag, niet uit de openbare bundle.
  const savedFinalPrizes = Array.from({length: 9}, (_, index) =>
    Number(finalResults.find(row => row.position === index + 1)?.prize) || 0);
  const finalPayouts = !isAdmin || xpSeason
    ? { places: [], payoutPot: 0, removedRemainder: 0 }
    : Number(season?.year) === 2026 && finalResults.length > 0
      ? { places: savedFinalPrizes, payoutPot: savedFinalPrizes.reduce((a,b)=>a+b,0), removedRemainder: 0 }
      : getSafePayouts(finalPot,season?.variable_rules);

  const addAudit = async (message) => {
    if (!season?.id) return;

    await supabase
      .from('audit_log')
      .insert({
        season_id: season.id,
        user_id: user?.id || null,
        message
      });
  };

  const addPlayer = async (rawName) => {
    const name = String(
      rawName || ''
    ).trim();

    if (!name || !season?.id) return;

    const exists = players.some(
      (player) => !player.archived_after_account_removal && (
        normalizeName(player.name) ===
          normalizeName(name) ||
        normalizeName(
          player.preferred_name
        ) === normalizeName(name))
    );

    if (exists) {
      alert(
        '❌ Deze speler staat al in het systeem.'
      );
      return;
    }

    const { data, error } =
      await supabase
        .from('players')
        .insert({
          season_id: season.id,
          name,
          preferred_name: name,
          payment_code: String(
            crypto.randomUUID()
          )
            .slice(0, 8)
            .toUpperCase()
        })
        .select()
        .single();

    if (error) {
      alert(error.message);
      return;
    }

    await supabase
      .from('player_aliases')
      .insert({
        season_id: season.id,
        player_id: data.id,
        alias_name: name,
        source: 'manual'
      });

    await addAudit(
      `Speler toegevoegd: ${name}`
    );

    await reloadData();
  };

  const updatePlayer = async (
    playerId,
    rawName
  ) => {
    const preferredName = String(
      rawName || ''
    ).trim();

    if (!preferredName) return;

    const { error } =
      await supabase
        .from('players')
        .update({
          preferred_name:
            preferredName
        })
        .eq('id', playerId);

    if (error) {
      alert(error.message);
      return;
    }

    await addAudit(
      `Spelernaam aangepast: ${preferredName}`
    );

    await reloadData();
  };

  const deletePlayer = async (
    player
  ) => {
    if (
      !window.confirm(
        `Weet je zeker dat je ${
          player.preferred_name ||
          player.name
        } wilt verwijderen?`
      )
    ) {
      return;
    }

    const { error } =
      await supabase
        .from('players')
        .delete()
        .eq('id', player.id);

    if (error) {
      alert(error.message);
      return;
    }

    await addAudit(
      `Speler verwijderd: ${
        player.preferred_name ||
        player.name
      }`
    );

    await reloadData();
  };

  const addRound = async () => {
    if (!season?.id) return;

    const nextRound =
      rounds.length > 0
        ? Math.max(
            ...rounds.map(
              (round) =>
                round.round_number
            )
          ) + 1
        : 1;

    const { error } =
      await supabase
        .from('rounds')
        .insert({
          season_id: season.id,
          round_number: nextRound,
          payment_code: `VR${nextRound}`
        });

    if (error) {
      alert(error.message);
      return;
    }

    await addAudit(
      `Nieuwe ronde toegevoegd: Ronde ${nextRound}`
    );

    await reloadData();
  };

  const updateRound = async (
    roundId,
    updates
  ) => {
    const { error } =
      await supabase
        .from('rounds')
        .update(updates)
        .eq('id', roundId);

    if (error) {
      alert(error.message);
      return;
    }

    await reloadData();
  };

  const deleteRound = async (round) => {
    if (!round?.id || !isAdmin) {
      return;
    }

    const confirmed =
      window.confirm(
        [
          `Weet je zeker dat je Ronde ${round.round_number} volledig wilt verwijderen?`,
          '',
          'Hiermee worden ook alle inschrijvingen, betalingen, uitslagen en Team Event-gegevens van deze ronde verwijderd.',
          '',
          'Deze actie kan niet ongedaan worden gemaakt.'
        ].join('\n')
      );

    if (!confirmed) {
      return;
    }

    const secondConfirmation =
      window.prompt(
        `Typ VERWIJDER RONDE ${round.round_number} om door te gaan.`
      );

    if (
      secondConfirmation !==
      `VERWIJDER RONDE ${round.round_number}`
    ) {
      alert(
        'Verwijderen geannuleerd.'
      );
      return;
    }

    try {
      const deleteSteps = [
        {
          table:
            'team_event_players',
          column: 'round_id'
        },
        {
          table:
            'team_event_teams',
          column: 'round_id'
        },
        {
          table:
            'team_event_tournaments',
          column: 'round_id'
        },
        {
          table: 'round_results',
          column: 'round_id'
        },
        {
          table: 'round_payments',
          column: 'round_id'
        },
        {
          table: 'round_entries',
          column: 'round_id'
        }
      ];

      for (const step of deleteSteps) {
        const { error } =
          await supabase
            .from(step.table)
            .delete()
            .eq(
              step.column,
              round.id
            );

        if (error) {
          throw error;
        }
      }

      const { error: roundError } =
        await supabase
          .from('rounds')
          .delete()
          .eq('id', round.id);

      if (roundError) {
        throw roundError;
      }

      await addAudit(
        `Ronde ${round.round_number} volledig verwijderd.`
      );

      setView('total');
      await reloadData();
    } catch (error) {
      alert(
        error?.message ||
          'De ronde kon niet volledig worden verwijderd.'
      );
    }
  };

  const ensureRoundEntry = async (
    round,
    playerId,
    status = 'late_added'
  ) => {
    if (
      !season?.id ||
      !round?.id ||
      !playerId
    ) {
      return;
    }

    const existingEntry =
      roundEntries.find(
        (entry) =>
          entry.round_id ===
            round.id &&
          entry.player_id === playerId
      );

    if (existingEntry) return;

    const { error } =
      await supabase
        .from('round_entries')
        .insert({
          season_id: season.id,
          round_id: round.id,
          player_id: playerId,
          status
        });

    if (error) throw error;
  };

  const registerForRound = async (
    round
  ) => {
    if (
      !season?.id ||
      !round?.id ||
      !currentPlayer?.id
    ) {
      return false;
    }

    const now = new Date();

    const opensAt =
      round.registration_opens_at
        ? new Date(
            round.registration_opens_at
          )
        : null;

    const closesAt =
      round.registration_closes_at
        ? new Date(
            round.registration_closes_at
          )
        : null;

    if (opensAt && now < opensAt) {
      alert(
        'De inschrijving voor deze ronde is nog niet geopend.'
      );
      return false;
    }

    if (closesAt && now > closesAt) {
      alert(
        'De inschrijving voor deze ronde is gesloten.'
      );
      return false;
    }

    const existingEntry =
      roundEntries.find(
        (entry) =>
          entry.round_id ===
            round.id &&
          entry.player_id ===
            currentPlayer.id
      );

    if (
      existingEntry &&
      existingEntry.status !==
        'cancelled'
    ) {
      alert(
        'Je bent al aangemeld voor deze ronde.'
      );
      return false;
    }

    const { error } = await supabase.rpc('optsch_register_ranking_round', { p_round_id: round.id });

    if (error) {
      alert(error.message);
      return false;
    }

    await reloadData();

    return true;
  };

  const addRoundEntry = async (
    round,
    playerId
  ) => {
    if (
      !season?.id ||
      !round?.id ||
      !playerId
    ) {
      return;
    }

    const player = players.find(
      (item) => item.id === playerId
    );

    const existingEntry =
      roundEntries.find(
        (entry) =>
          entry.round_id ===
            round.id &&
          entry.player_id === playerId
      );

    if (
      existingEntry &&
      existingEntry.status !==
        'cancelled'
    ) {
      alert(
        'Deze speler staat al ingeschreven voor deze ronde.'
      );
      return;
    }

    if (
      existingEntry &&
      existingEntry.status ===
        'cancelled'
    ) {
      const { error } =
        await supabase
          .from('round_entries')
          .update({
            status: 'admin_added',
            registered_at:
              new Date().toISOString()
          })
          .eq(
            'id',
            existingEntry.id
          );

      if (error) {
        alert(error.message);
        return;
      }
    } else {
      const { error } =
        await supabase
          .from('round_entries')
          .insert({
            season_id: season.id,
            round_id: round.id,
            player_id: playerId,
            status: 'admin_added'
          });

      if (error) {
        alert(error.message);
        return;
      }
    }

    await addAudit(
      `Speler toegevoegd aan Ronde ${
        round.round_number
      }: ${
        player
          ? player.preferred_name ||
            player.name
          : playerId
      }`
    );

    await reloadData();
  };

  const cancelRoundEntry = async (
    entry
  ) => {
    if (!entry?.id) return;

    const player = players.find(
      (item) =>
        item.id === entry.player_id
    );

    const round = rounds.find(
      (item) =>
        item.id === entry.round_id
    );

    if (
      !window.confirm(
        `Inschrijving annuleren voor ${
          player
            ? player.preferred_name ||
              player.name
            : 'deze speler'
        }?`
      )
    ) {
      return;
    }

    const { error } =
      await supabase
        .from('round_entries')
        .update({
          status: 'cancelled'
        })
        .eq('id', entry.id);

    if (error) {
      alert(error.message);
      return;
    }

    await addAudit(
      `Inschrijving geannuleerd: ${
        player
          ? player.preferred_name ||
            player.name
          : entry.player_id
      }${
        round
          ? ` voor Ronde ${round.round_number}`
          : ''
      }`
    );

    await reloadData();
  };

  const updateRoundResult = async (
    round,
    position,
    playerId
  ) => {
    const player = players.find(
      (item) => item.id === playerId
    );

    const playerName = player
      ? player.preferred_name ||
        player.name
      : null;

    const playerCount =
      Number(round.player_count) || 0;

    const points = playerId
      ? getDisplayRoundPoints(
          position,
          playerCount,
          Boolean(
            round.double_points
          ), season?.variable_rules
        )
      : 0;

    const prizes = getRoundPrizes(
      playerCount,
      splitFirstTwo,
      Boolean(round.force_high_fee),
      daypotContribution, season?.variable_rules
    );

    const prize =
      prizes[position - 1] || 0;

    try {
      if (playerId) {
        await ensureRoundEntry(
          round,
          playerId,
          'late_added'
        );
      }

      const { error } =
        await supabase
          .from('round_results')
          .upsert(
            {
              season_id: season.id,
              round_id: round.id,
              round_number:
                round.round_number,
              position,
              player_id:
                playerId || null,
              player_name:
                playerName,
              points,
              prize
            },
            {
              onConflict:
                'round_id,position'
            }
          );

      if (error) throw error;

      await reloadData();
    } catch (error) {
      alert(error.message);
    }
  };

  const findPlayerByCsvName = (
    csvName
  ) => {
    const normalizedCsvName =
      normalizeName(csvName);

    const directPlayer =
      players.find(
        (player) => !player.archived_after_account_removal && (
          normalizeName(player.name) ===
            normalizedCsvName ||
          normalizeName(
            player.preferred_name
          ) === normalizedCsvName)
      );

    if (directPlayer) {
      return directPlayer;
    }

    const alias =
      playerAliases.find(
        (item) =>
          normalizeName(
            item.alias_name
          ) === normalizedCsvName
      );

    if (!alias) return null;

    return (
      players.find(
        (player) => !player.archived_after_account_removal &&
          player.id ===
          alias.player_id
      ) || null
    );
  };

  const importRoundCSV = async (
    round,
    file
  ) => {
    if (!file) return;

    try {
      const text = await file.text();

      const names =
        extractPlayerNamesFromCSV(text);

      const prizes = getRoundPrizes(
        names.length,
        splitFirstTwo,
        Boolean(
          round.force_high_fee
        ),
        daypotContribution, season?.variable_rules
      );

      const csvPlayerIds = [];

      for (
        let index = 0;
        index < names.length;
        index += 1
      ) {
        const csvName =
          names[index];

        let player =
          findPlayerByCsvName(
            csvName
          );

        if (!player) {
          const { data, error } =
            await supabase
              .from('players')
              .insert({
                season_id:
                  season.id,
                name: csvName,
                preferred_name:
                  csvName,
                payment_code:
                  String(
                    crypto.randomUUID()
                  )
                    .slice(0, 8)
                    .toUpperCase()
              })
              .select()
              .single();

          if (error) throw error;

          player = data;

          await supabase
            .from('player_aliases')
            .insert({
              season_id:
                season.id,
              player_id:
                player.id,
              alias_name: csvName,
              source: 'pokerrrr2'
            });
        }

        csvPlayerIds.push(
          player.id
        );

        const existingEntry =
          roundEntries.find(
            (entry) =>
              entry.round_id ===
                round.id &&
              entry.player_id ===
                player.id
          );

        if (existingEntry) {
          await supabase
            .from('round_entries')
            .update({
              status: 'played'
            })
            .eq(
              'id',
              existingEntry.id
            );
        } else {
          await supabase
            .from('round_entries')
            .insert({
              season_id:
                season.id,
              round_id: round.id,
              player_id:
                player.id,
              status: 'late_added'
            });
        }

        const points =
          getDisplayRoundPoints(
            index + 1,
            names.length,
            Boolean(
              round.double_points
            ), season?.variable_rules
          );

        await supabase
          .from('round_results')
          .upsert(
            {
              season_id:
                season.id,
              round_id: round.id,
              round_number:
                round.round_number,
              position: index + 1,
              player_id:
                player.id,
              player_name:
                player.preferred_name ||
                player.name,
              points,
              prize:
                prizes[index] || 0
            },
            {
              onConflict:
                'round_id,position'
            }
          );
      }

      const currentEntriesForRound =
        roundEntries.filter(
          (entry) =>
            entry.round_id ===
              round.id &&
            [
              'registered',
              'admin_added'
            ].includes(entry.status)
        );

      for (
        const entry of
        currentEntriesForRound
      ) {
        if (
          !csvPlayerIds.includes(
            entry.player_id
          )
        ) {
          const hasPaid =
            paymentsEnabled && roundPayments.some(
              (payment) =>
                payment.round_id ===
                  round.id &&
                payment.player_id ===
                  entry.player_id
            );

          await supabase
            .from('round_entries')
            .update({
              status: hasPaid
                ? 'refund_due'
                : 'no_show'
            })
            .eq('id', entry.id);
        }
      }

      await supabase
        .from('rounds')
        .update({
          player_count:
            names.length
        })
        .eq('id', round.id);

      await addAudit(
        `CSV geïmporteerd voor Ronde ${round.round_number}: ${names.length} spelers.`
      );

      await reloadData();
    } catch (error) {
      alert(error.message);
    }
  };

  const ensureTeamEventRoundTournaments =
    async (round) => {
      if (
        !season?.id ||
        !round?.id
      ) {
        return;
      }

      try {
        await ensureTeamEventTournaments({
          supabase,
          seasonId: season.id,
          roundId: round.id
        });

        await addAudit(
          `Team Event-toernooien aangemaakt voor Ronde ${round.round_number}.`
        );

        await reloadData();
      } catch (error) {
        throw error;
      }
    };

  const saveTeamEventRoundTeam =
    async ({
      round,
      teamId,
      teamNumber,
      teamName,
      player1Id,
      player2Id
    }) => {
      if (
        !season?.id ||
        !round?.id
      ) {
        return;
      }

      try {
        await saveTeamEventTeam({
          supabase,
          seasonId: season.id,
          round,
          teamId,
          teamNumber,
          teamName,
          player1Id,
          player2Id
        });

        await addAudit(
          `${
            teamId
              ? 'Team Event-duo aangepast'
              : 'Team Event-duo toegevoegd'
          } voor Ronde ${
            round.round_number
          }: Team ${teamNumber}.`
        );

        await reloadData();
      } catch (error) {
        throw error;
      }
    };

  const deleteTeamEventRoundTeam =
    async ({
      round,
      teamId
    }) => {
      if (
        !round?.id ||
        !teamId
      ) {
        return;
      }

      try {
        const team =
          teamEventTeams.find(
            (item) =>
              item.id === teamId
          );

        await deleteTeamEventTeam({
          supabase,
          round,
          teamId
        });

        await addAudit(
          `Team Event-duo verwijderd uit Ronde ${round.round_number}: ${
            team?.team_name ||
            `Team ${
              team?.team_number ||
              ''
            }`
          }.`
        );

        await reloadData();
      } catch (error) {
        throw error;
      }
    };

  const importTeamEventRoundTeamsCSV =
    async ({
      round,
      file
    }) => {
      if (
        !season?.id ||
        !round?.id ||
        !file
      ) {
        throw new Error(
          'De Team Event-ronde of het CSV-bestand ontbreekt.'
        );
      }

      const result =
        await importTeamEventTeamsCSV({
          supabase,
          seasonId: season.id,
          round,
          file,
          players,
          playerAliases
        });

      await addAudit(
        `Duo-indeling geïmporteerd voor Ronde ${round.round_number}: ${result.teamCount} duo's.`
      );

      await reloadData();

      return result;
    };

  const importTeamEventRoundTournamentCSV =
    async ({
      round,
      tournament,
      file
    }) => {
      if (
        !season?.id ||
        !round?.id ||
        !tournament?.id ||
        !file
      ) {
        return;
      }

      try {
        const result =
          await importTeamEventTournamentCSV({
            rules: season?.variable_rules ?? {},
            daypotContribution,
            supabase,
            seasonId: season.id,
            round,
            tournament,
            file,
            players,
            playerAliases
          });

        await addAudit(
          `Team Event-CSV geïmporteerd voor Ronde ${round.round_number}, ${tournament.name}: ${result.importedPlayers} spelers.`
        );

        await reloadData();
      } catch (error) {
        throw error;
      }
    };

  const getRoundPaymentReference = (
    round,
    player
  ) => {
    if (!paymentsEnabled) return null;
    const roundCode =
      round.payment_code ||
      `VR${round.round_number}`;

    const playerCode =
      player.payment_code ||
      String(player.id)
        .slice(0, 8)
        .toUpperCase();

    return `${roundCode}-${playerCode}`;
  };

  const getRoundPaymentUrl = (
    round,
    player
  ) => {
    if (!paymentsEnabled) return null;
    const amount =
      Number(season?.buy_in) ||
      7.5;

    const description =
      getRoundPaymentReference(
        round,
        player
      );

    return `${BUNQ_BASE_URL}?amount=${amount.toFixed(
      2
    )}&description=${encodeURIComponent(
      description
    )}`;
  };

  const markRoundPlayerPaid = async (
    round,
    player
  ) => {
    if (!paymentsEnabled) return;
    if (
      !season?.id ||
      !round?.id ||
      !player?.id
    ) {
      return;
    }

    const existing =
      roundPayments.find(
        (payment) =>
          payment.round_id ===
            round.id &&
          payment.player_id ===
            player.id
      );

    if (existing) {
      alert(
        'Deze speler staat al betaald voor deze ronde.'
      );
      return;
    }

    const amount =
      Number(season?.buy_in) ||
      7.5;

    const reference =
      getRoundPaymentReference(
        round,
        player
      );

    const {
      data: transaction,
      error: transactionError
    } = await supabase
      .from('payment_transactions')
      .insert({
        season_id: season.id,
        amount,
        payment_reference:
          reference,
        source: 'manual',
        status: 'paid',
        paid_at:
          new Date().toISOString()
      })
      .select()
      .single();

    if (transactionError) {
      alert(
        transactionError.message
      );
      return;
    }

    const {
      error: roundPaymentError
    } = await supabase
      .from('round_payments')
      .insert({
        transaction_id:
          transaction.id,
        season_id: season.id,
        round_id: round.id,
        player_id: player.id,
        amount,
        status: 'paid',
        paid_at:
          new Date().toISOString()
      });

    if (roundPaymentError) {
      alert(
        roundPaymentError.message
      );
      return;
    }

    const entry =
      roundEntries.find(
        (item) =>
          item.round_id ===
            round.id &&
          item.player_id ===
            player.id
      );

    if (
      entry &&
      entry.status ===
        'pending_payment'
    ) {
      await supabase
        .from('round_entries')
        .update({
          status: 'registered'
        })
        .eq('id', entry.id);
    }

    await addAudit(
      `Handmatige buy-in verwerkt: ${
        player.preferred_name ||
        player.name
      } voor Ronde ${
        round.round_number
      } (${reference})`
    );

    await reloadData();
  };

  const removeRoundPlayerPayment =
    async (
      round,
      player
    ) => {
      if (!paymentsEnabled) return;
      const payment =
        roundPayments.find(
          (item) =>
            item.round_id ===
              round.id &&
            item.player_id ===
              player.id
        );

      if (!payment) return;

      if (
        !window.confirm(
          `Betaling verwijderen voor ${
            player.preferred_name ||
            player.name
          } in Ronde ${
            round.round_number
          }?`
        )
      ) {
        return;
      }

      const { error } =
        await supabase
          .from('round_payments')
          .delete()
          .eq('id', payment.id);

      if (error) {
        alert(error.message);
        return;
      }

      await addAudit(
        `Buy-in verwijderd: ${
          player.preferred_name ||
          player.name
        } voor Ronde ${round.round_number}`
      );

      await reloadData();
    };

  const respondToFinale = async (
    status
  ) => {
    if (
      !season?.id ||
      !currentPlayer?.id
    ) {
      return;
    }

    const { error } =
      await supabase.rpc(
        'set_my_finale_response',
        {
          p_season_id:
            season.id,
          p_status: status
        }
      );

    if (error) {
      alert(error.message);
      return;
    }

    await addAudit(
      status === 'confirmed'
        ? `Finale-aanmelding bevestigd: ${
            currentPlayer.preferred_name ||
            currentPlayer.name
          }`
        : `Finale afgemeld: ${
            currentPlayer.preferred_name ||
            currentPlayer.name
          }`
    );

    await reloadData();
  };

  const setFinaleResponseAdmin =
    async (
      player,
      status
    ) => {
      if (
        !isAdmin ||
        !season?.id ||
        !player?.id
      ) {
        return;
      }

      let guestCount = null;
      let volunteerDealer = null;

      if (status === 'confirmed') {
        const guestAnswer =
          window.prompt(
            'Met hoeveel extra personen komt deze finalist? Vul 0, 1 of 2 in. Andere finalisten tellen niet mee.',
            '0'
          );

        if (guestAnswer === null) {
          return;
        }

        const parsedGuestCount =
          Number(
            String(
              guestAnswer
            ).trim()
          );

        if (
          !Number.isInteger(
            parsedGuestCount
          ) ||
          parsedGuestCount < 0 ||
          parsedGuestCount > 2
        ) {
          alert(
            'Vul 0, 1 of 2 in.'
          );
          return;
        }

        const dealerAnswer =
          window.prompt(
            'Wil deze finalist vrijwillig als vaste deler optreden? Vul ja of nee in.'
          );

        if (dealerAnswer === null) {
          return;
        }

        const normalizedDealer =
          String(
            dealerAnswer
          )
            .trim()
            .toLowerCase();

        if (
          ![
            'ja',
            'nee'
          ].includes(
            normalizedDealer
          )
        ) {
          alert(
            'Vul ja of nee in.'
          );
          return;
        }

        guestCount =
          parsedGuestCount;

        volunteerDealer =
          normalizedDealer ===
          'ja';
      }

      const { error } =
        await supabase.rpc(
          'set_finale_response_admin',
          {
            p_season_id:
              season.id,
            p_player_id:
              player.id,
            p_status: status,
            p_guest_count:
              guestCount,
            p_volunteer_dealer:
              volunteerDealer
          }
        );

      if (error) {
        alert(error.message);
        return;
      }

      await addAudit(
        status === 'confirmed'
          ? `Finale handmatig bevestigd: ${
              player.displayName ||
              player.preferred_name ||
              player.name
            } · extra personen: ${guestCount} · vaste deler: ${
              volunteerDealer
                ? 'ja'
                : 'nee'
            }`
          : `Finale handmatig afgemeld: ${
              player.displayName ||
              player.preferred_name ||
              player.name
            }`
      );

      await reloadData();
    };

  const declineFinalist = async (
    player
  ) => {
    if (finaleLocked) return;

    const { error } =
      await supabase
        .from('declined_finalists')
        .insert({
          season_id: season.id,
          player_id: player.id,
          player_name:
            player.displayName
        });

    if (error) {
      alert(error.message);
      return;
    }

    await addAudit(
      `Finalist afgemeld: ${player.displayName}`
    );

    await reloadData();
  };

  const undoLastDecline = async () => {
    const last =
      declinedFinalists[
        declinedFinalists.length - 1
      ];

    if (!last) return;

    const { error } =
      await supabase
        .from('declined_finalists')
        .delete()
        .eq('id', last.id);

    if (error) {
      alert(error.message);
      return;
    }

    await addAudit(
      `Undo afmelding: ${last.player_name}`
    );

    await reloadData();
  };

  const toggleFinaleLock = async () => {
    if (!finaleSettings?.id) {
      return;
    }

    const { error } =
      await supabase
        .from('finale_settings')
        .update({
          finale_locked:
            !finaleLocked
        })
        .eq(
          'id',
          finaleSettings.id
        );

    if (error) {
      alert(error.message);
      return;
    }

    await addAudit(
      !finaleLocked
        ? 'Finaledeelnemerslijst gelockt.'
        : 'Finaledeelnemerslijst ontgrendeld.'
    );

    await reloadData();
  };

  const importFinalResultsCSV = async (file) => {
    if (!isAdmin || !season?.id) {
      throw new Error('Je hebt geen rechten om de finale-uitslag te importeren.');
    }
    const rows = extractFinalResultsFromCSV(await file.text());
    if (!finalList.length || rows.length !== finalList.length ||
        rows.some((row, index) => row.position !== index + 1)) {
      throw new Error(
        'De CSV moet alle eindposities 1 t/m ' + finalList.length +
        ' precies één keer bevatten. Gevonden: ' + rows.length + ' spelers.'
      );
    }
    if (finalResults.some(row => row.position < 1 || row.position > finalList.length)) {
      throw new Error('Er staan bestaande uitslagposities buiten de huidige finalistenlijst. Controleer deze eerst.');
    }

    const namesById = new Map(finalList.map(player => [
      player.id,
      new Set([player.name, player.preferred_name, player.displayName]
        .map(normalizeName).filter(Boolean))
    ]));
    for (const alias of playerAliases) {
      const names = namesById.get(alias.player_id);
      if (names && alias.alias_name) names.add(normalizeName(alias.alias_name));
    }

    const usedIds = new Set();
    const errors = [];
    const results = [];
    for (const row of rows) {
      const key = normalizeName(row.name);
      const matches = finalList.filter(player => namesById.get(player.id).has(key));
      if (matches.length !== 1) {
        errors.push('Positie ' + row.position + ': ' + row.name +
          (matches.length ? ' (meerdere matches)' : ' (geen finalist gevonden)'));
        continue;
      }
      const player = matches[0];
      if (usedIds.has(player.id)) {
        errors.push('Positie ' + row.position + ': ' + row.name + ' (speler dubbel)');
        continue;
      }
      usedIds.add(player.id);
      results.push({
        season_id: season.id,
        position: row.position,
        player_id: player.id,
        player_name: player.displayName,
        prize: finalPayouts.places[row.position - 1] ?? 0
      });
    }
    if (errors.length) {
      throw new Error('Import afgebroken. Er is niets opgeslagen.\n' + errors.join('\n'));
    }

    const overwrite = finalResults.some(row => row.player_id);
    const preview = results.slice(0, 3).map(row =>
      row.position + '. ' + row.player_name + ' – ♤ ' + row.prize).join('\n');
    if (!window.confirm(
      (overwrite ? 'Bestaande finale-uitslag vervangen?' : 'Finale-uitslag opslaan?') +
      '\n' + results.length + ' finalisten gevonden.\n\n' + preview +
      '\n\nDe prijzen worden uit de rankingapp overgenomen, niet uit de CSV.'
    )) return false;

    const { error } = await supabase.from('final_results')
      .upsert(results, { onConflict: 'season_id,position' });
    if (error) throw new Error(error.message);

    await addAudit('Finale-uitslag geïmporteerd: ' + results.length + ' spelers.');
    await reloadData();
    return true;
  };

  const updateFinalResult = async (
    position,
    playerId
  ) => {
    const player = finalList.find(
      (item) => item.id === playerId
    );

    const playerName = player
      ? player.displayName
      : null;

    const { error } =
      await supabase
        .from('final_results')
        .upsert(
          {
            season_id: season.id,
            position,
            player_id:
              playerId || null,
            player_name:
              playerName,
            prize: playerId ? (finalPayouts.places[position - 1] ?? 0) : 0
          },
          {
            onConflict:
              'season_id,position'
          }
        );

    if (error) {
      alert(error.message);
      return;
    }

    await reloadData();
  };

  const addFinalExpense = async (
    type = 'expense'
  ) => {
    const label =
      newExpenseLabel.trim();

    const rawAmount = Number(
      String(
        newExpenseAmount
      ).replace(',', '.')
    );

    if (
      !label ||
      Number.isNaN(rawAmount) ||
      rawAmount <= 0
    ) {
      return;
    }

    const amount =
      type === 'addition'
        ? -Math.abs(rawAmount)
        : Math.abs(rawAmount);

    const { error } =
      await supabase
        .from('final_expenses')
        .insert({
          season_id: season.id,
          label,
          amount
        });

    if (error) {
      alert(error.message);
      return;
    }

    setNewExpenseLabel('');
    setNewExpenseAmount('');

    await addAudit(
      type === 'addition'
        ? `Finalepot-toevoeging toegevoegd: ${label}`
        : `Finale-uitgave toegevoegd: ${label}`
    );

    await reloadData();
  };

  const deleteFinalExpense = async (
    expense
  ) => {
    const { error } =
      await supabase
        .from('final_expenses')
        .delete()
        .eq('id', expense.id);

    if (error) {
      alert(error.message);
      return;
    }

    await addAudit(
      `Finale-uitgave verwijderd: ${expense.label}`
    );

    await reloadData();
  };

  const exportScreenshot = async () => {
    const roundExportElement =
      document.getElementById(
        'round-export'
      );

    const rankingExportElement =
      view === 'total'
        ? document.getElementById(
            'ranking-export-content'
          )
        : null;

    const element =
      roundExportElement ||
      rankingExportElement ||
      exportRef.current;

    if (!element) return;

    const canvas =
      await html2canvas(element, {
        backgroundColor: '#0e0e11',
        scale: 2,
        useCORS: true,
        onclone: (clonedDocument) => {
          if (view !== 'total') {
            return;
          }

          clonedDocument
            .querySelectorAll(
              '[data-ranking-index]'
            )
            .forEach((node) => {
              const rankingIndex =
                Number(
                  node.getAttribute(
                    'data-ranking-index'
                  )
                );

              if (
                Number.isFinite(
                  rankingIndex
                ) &&
                rankingIndex >= 35
              ) {
                node.style.display =
                  'none';
              }
            });
        }
      });

    const link =
      document.createElement('a');

    link.href =
      canvas.toDataURL('image/png');

    link.download =
      roundExportElement
        ? 'uitslag-ronde.png'
        : 'ranking.png';

    link.click();
  };

  const resetAll = async () => {
    alert(
      'Reset bouwen we later veilig in.'
    );
  };

  const roundViewNumber =
    view.startsWith('round-')
      ? Number(
          view.replace('round-', '')
        )
      : null;

  const selectedRound =
    roundViewNumber
      ? rounds.find(
          (round) =>
            round.round_number ===
            roundViewNumber
        )
      : null;

  // Gasten krijgen uitsluitend de melding dat hun account op akkoord wacht.
  // Ook bij een directe link naar Ranking zijn gegevens en beheerschermen niet zichtbaar.
  if (!loadingAuth && user && profile?.role === 'viewer') {
    return (
      <div className="container" style={{ padding: 24, color: '#fff', minHeight: '100vh' }}>
        <h1>Account in behandeling</h1>
        <p>Je OPTSCH-account is aangemaakt, maar moet nog worden goedgekeurd
          door Barry, Jordi of Daniël. Tot die tijd kun je de Ranking niet bekijken.</p>
      </div>
    );
  }

  if (loadingAuth || loadingData) {
    return (
      <div
        className="container"
        style={{
          padding: 20,
          color: '#fff',
          background: 'transparent',
          minHeight: '100vh'
        }}
      >
        Laden...
      </div>
    );
  }

  // Gearchiveerde seizoenen hebben een apart, volledig alleen-lezen overzicht.
  // Geen registratie-, host- of beheeracties worden hier aangeboden.
  if (season && season.is_active === false) {
    return (
      <div className="container" style={{ padding: 20, color: '#fff', minHeight: '100vh' }}>
        <AppHeader
          user={user}
          profile={profile}
          profileLoading={profileLoading}
          profileError={profileError}
          onRetryProfile={reloadProfile}
          isAdmin={false}
          season={season}
          seasons={seasons}
          onSelectSeason={setSelectedSeasonId}
        />
        {Number(season.year)===2026&&!seasons.some(s=>Number(s.year)===2027)&&<details style={{maxWidth:1050,margin:'0 auto 16px',padding:16,border:'1px solid #65412e',borderRadius:12}}><summary style={{cursor:'pointer',fontWeight:700}}>Spelregels Ranking 2027 · volgend seizoen</summary><InfoView season={{year:2027,best_results_count:24}} rulesOnly/></details>}
        <SeasonArchive
          season={season}
          periodRankings={periodRankings}
          directPeriodFinalists={Boolean(season?.variable_rules?.direct_period_finalists)}
          ranking={visibleRanking}
          players={players}
          rounds={rounds}
          roundResults={roundResults}
          teamEventTournaments={teamEventTournaments}
          teamEventTeams={teamEventTeams}
          teamEventPlayers={teamEventPlayers}
          finalResults={finalResults}
          isAdmin={isAdmin}
          payments={payments}
          roundPayments={roundPayments}
          finalExpenses={finalExpenses}
        />
      </div>
    );
  }

  return (
    <div
      className="container"
      style={{
        padding: 20,
        color: '#fff',
        background: 'transparent',
        minHeight: '100vh'
      }}
    >
      <AppHeader
        user={user}
        profile={profile}
        profileLoading={profileLoading}
        profileError={profileError}
        onRetryProfile={reloadProfile}
        isAdmin={isAdmin}
        season={season}
        seasons={seasons}
        onSelectSeason={setSelectedSeasonId}
        finaleLocked={finaleLocked}
        onToggleFinaleLock={
          toggleFinaleLock
        }
        onUndoDecline={
          undoLastDecline
        }
        undoDisabled={
          declinedFinalists.length ===
            0 || finaleLocked
        }
        onExport={exportScreenshot}
        onReset={resetAll}
      />

      <main className="ranking-layout">
        <Sidebar
          xpSeason={xpSeason}
          paymentsEnabled={paymentsEnabled}
          view={view}
          setView={setView}
          rounds={rounds}
          periodRankings={periodRankings}
          isAdmin={isAdmin}
          canManageUsers={isTechnicalAdmin}
          canSubmitResults={canSubmitDelegatedResults && Number(season?.year)>=2027}
          showMyRounds={showMyRounds}
          grossFinalPot={grossFinalPot}
          totalFinalExpenses={
            totalFinalExpenses + supercupFunding.totalDeduction + titleAwards.total
          }
          finalPot={finalPot}
          registrationNotificationCount={
            registrationNotificationCount
          }
          onAddRound={addRound}
        />

        {view !== 'overview' && <section id="ranking-content" ref={exportRef} className="ranking-content-panel">
          {view === 'players' && isAdmin && <><h2>Spelerbeheer</h2><PlayerAdminPanel
            canAddPlayers={
              canAddPlayers
            }
            canManagePlayers={
              canManagePlayers
            }
            players={players}
            onAddPlayer={addPlayer}
            onUpdatePlayer={
              updatePlayer
            }
            onDeletePlayer={
              deletePlayer
            }
          /></>}
          {view === 'rounds' && <><p className="ranking-eyebrow">Voorrondeuitslagen</p><h2>Rondeuitslagen</h2><p>Kies hierboven een ronde om de uitslag te bekijken.</p></>}
          {view === 'info' && (
            <InfoView
              profile={profile}
              season={season}
              isAdmin={isAdmin}
              isTechnicalAdmin={isTechnicalAdmin}
              canSubmitResults={canSubmitDelegatedResults && Number(season?.year)>=2027}
              paymentsEnabled={paymentsEnabled}
              currentPlayer={
                currentPlayer
              }
            />
          )}

          {view === 'my-stats' && (
            <MyStatsView
              user={user}
              season={season}
              currentPlayer={
                currentPlayer
              }
              ranking={ranking}
              rounds={rounds}
              financialStatsEnabled={
                financialStatsEnabled &&
                financialStats !== null &&
                !loadingFinancialStats
              }
              totalBuyIn={
                financialStats?.totalBuyIn ?? 0
              }
              totalWinnings={
                financialStats?.totalWinnings ?? 0
              }
            />
          )}

          {view === 'my-rounds' && (
            <MyRoundsView
              paymentsEnabled={paymentsEnabled}
              currentPlayer={
                currentPlayer
              }
              season={season}
              rounds={rounds}
              roundEntries={
                roundEntries
              }
              roundPayments={
                roundPayments
              }
              getRoundPaymentUrl={
                getRoundPaymentUrl
              }
              onRegisterRound={
                registerForRound
              }
              roundResults={
                roundResults
              }
              finaleRegistrations={
                finaleRegistrations
              }
              onFinaleResponse={
                respondToFinale
              }
              isFinaleQualified={
                Boolean(
                  currentPlayer &&
                  finalList.some(
                    (player) =>
                      player.id ===
                      currentPlayer.id
                  )
                )
              }
              finaleRankPosition={
                currentPlayer
                  ? ranking.findIndex(
                      (player) =>
                        player.id ===
                        currentPlayer.id
                    ) + 1
                  : null
              }
            />
          )}

          {view.startsWith('period-') && <LiveSupercupImpact season={season} ranking={visibleRanking} periods={periodRankings} periodNumber={Number(view.slice(7))}/>}
          {view.startsWith('period-') && <PeriodStandings periods={periodRankings} periodNumber={view.slice(7)} rounds={rounds} direct={Boolean(season?.variable_rules?.direct_period_finalists)} onSelectPeriod={n=>setView('period-'+n)}/>}

          {view === 'total' && <LiveSupercupImpact season={season} ranking={visibleRanking} periods={periodRankings}/>}
          {view === 'total' && (
            <RankingTable
              provisionalMinPlayed={Number(season?.variable_rules?.regulation_version)===2027&&!finaleQualifications.length?provisionalMinPlayed2027(rounds,rankingResults):null}
              isAdmin={isAdmin}
              maxFinalists={season?.max_finalists ?? 27}
              maxWaitlist={season?.max_waitlist ?? 5}
              periodChampionIds={periodChampionIds}
              reservePool={reservePool}
              nextUp={nextUp}
              ranking={visibleRanking}
              rounds={rounds}
              finalList={finalList}
              declinedFinalists={
                declinedFinalists
              }
            />
          )}

          {view === 'general-stats' && (
            <GeneralStatsView
              bestResultsCount={season?.best_results_count || undefined}
              ranking={ranking}
              rounds={rounds}
              rankingResults={
                rankingResults
              }
              teamEventPlayers={
                teamEventPlayers
              }
            />
          )}

          {view === 'schedule' && (
            <TournamentScheduleView
              season={season}
              finaleSettings={finaleSettings}
              isAdmin={isAdmin}
              onScheduleChanged={
                reloadData
              }
              onOpenRound={(
                roundNumber
              ) =>
                setView(
                  `round-${roundNumber}`
                )
              }
            />
          )}

          {selectedRound && (
            <RoundView
              xpSeason={xpSeason}
              paymentsEnabled={paymentsEnabled}
              daypotContribution={daypotContribution}
              rules={season?.variable_rules ?? {}}
              onExportReport={isAdmin && !loadingData ? exportRoundReport : undefined}
              round={selectedRound}
              players={players}
              results={
                roundResults[
                  selectedRound
                    .round_number
                ] || []
              }
              roundEntries={
                roundEntries
              }
              roundPayments={
                roundPayments
              }
              teamEventTournaments={teamEventTournaments.filter(
                (item) =>
                  item.round_id ===
                  selectedRound.id
              )}
              teamEventTeams={teamEventTeams.filter(
                (item) =>
                  item.round_id ===
                  selectedRound.id
              )}
              teamEventPlayers={teamEventPlayers.filter(
                (item) =>
                  item.round_id ===
                  selectedRound.id
              )}
              canEnterResults={
                canEnterResults
              }
              canViewRoundPrizes={
                canViewRoundPrizes
              }
              canDeleteRound={
                isAdmin
              }
              splitFirstTwo={
                xpSeason ? selectedRound.xp_split_first_two === true : splitFirstTwo
              }
              setSplitFirstTwo={
                xpSeason ? (checked)=>updateRound(selectedRound.id,{xp_split_first_two:checked}) : setSplitFirstTwo
              }
              onUpdateRound={
                updateRound
              }
              onDeleteRound={
                deleteRound
              }
              onUpdateResult={
                updateRoundResult
              }
              onImportCSV={
                importRoundCSV
              }
              onEnsureTeamEventTournaments={
                ensureTeamEventRoundTournaments
              }
              onSaveTeamEventTeam={
                saveTeamEventRoundTeam
              }
              onDeleteTeamEventTeam={
                deleteTeamEventRoundTeam
              }
              onImportTeamEventTeamsCSV={
                importTeamEventRoundTeamsCSV
              }
              onImportTeamEventTournamentCSV={
                importTeamEventRoundTournamentCSV
              }
              onAddRoundEntry={
                addRoundEntry
              }
              onCancelRoundEntry={
                cancelRoundEntry
              }
              onMarkRoundPlayerPaid={
                markRoundPlayerPaid
              }
              onRemoveRoundPlayerPayment={
                removeRoundPlayerPayment
              }
              getRoundPaymentUrl={
                getRoundPaymentUrl
              }
              getRoundPaymentReference={
                getRoundPaymentReference
              }
            />
          )}

          {view === 'finalists' && (
            <FinalistsView
              provisionalMinPlayed={Number(season?.variable_rules?.regulation_version)===2027&&!finaleQualifications.length?provisionalMinPlayed2027(rounds,rankingResults):null}
                maxFinalists={season?.max_finalists ?? 27}
              finalStackList={
                finalStackList
              }
              baseFinalists={
                baseFinalists
              }
              reservePool={
                reservePool
              }
              availableReserves={
                availableReserves
              }
              nextUp={nextUp}
              declinedFinalists={
                declinedFinalists
              }
              finaleRegistrations={
                finaleRegistrations
              }
              finaleQualifications={
                finaleQualifications
              }
              season={season}
              rounds={rounds}
              rankingResults={
                rankingResults
              }
              isAdmin={isAdmin}
              finaleLocked={
                finaleLocked
              }
              finaleSettings={
                finaleSettings
              }
              onDeclineFinalist={
                declineFinalist
              }
              onUndoDecline={
                undoLastDecline
              }
              onSetFinaleResponseAdmin={
                setFinaleResponseAdmin
              }
            />
          )}

          {view === 'final' && (
            <FinalView
              seasonYear={season?.year}
              finalList={finalList}
              finalResults={
                finalResults
              }
              finalPot={finalPot}
              finalPayouts={
                finalPayouts
              }
              isAdmin={isAdmin}
              onUpdateFinalResult={
                updateFinalResult
              }
              onImportFinalResultsCSV={importFinalResultsCSV}
            />
          )}

          {view === 'delegated-results' && canSubmitDelegatedResults && Number(season?.year)>=2027 && (
            <DelegatedResultsView
              season={season}
              rounds={rounds}
              players={players}
              roundResults={roundResults}
              onSaved={reloadData}
            />
          )}

          {view === 'payments' && paymentsEnabled &&
            isAdmin && (
              <PaymentsView
                players={players}
                rounds={rounds}
                roundEntries={
                  roundEntries
                }
                roundResults={
                  roundResults
                }
                roundPayments={
                  roundPayments
                }
              />
            )}

          {view === 'pot' && isAdmin && xpSeason && (
            <section className="card"><h2>XP-potten Ranking</h2><p>XP wordt bij een complete ronde aan de uitslag toegekend.</p><a href={'../xp/?competitie=ranking&jaar='+season.year+'#xp-instellingen'}>XP-instellingen</a></section>
          )}
          {view === 'pot' &&
            isAdmin && !xpSeason && (
              <PotView
                supercupFunding={supercupFunding}
                titleAwards={titleAwards}
                finalPotBreakdown={
                  finalPotBreakdown
                }
                grossFinalPot={
                  grossFinalPot
                }
                finalExpenses={
                  finalExpenses
                }
                totalFinalExpenses={
                  totalFinalExpenses
                }
                totalFinalAdditions={
                  totalFinalAdditions
                }
                finalPot={finalPot}
                newExpenseLabel={
                  newExpenseLabel
                }
                setNewExpenseLabel={
                  setNewExpenseLabel
                }
                newExpenseAmount={
                  newExpenseAmount
                }
                setNewExpenseAmount={
                  setNewExpenseAmount
                }
                onAddFinalExpense={
                  addFinalExpense
                }
                onDeleteFinalExpense={
                  deleteFinalExpense
                }
              />
            )}

          {view === 'audit' &&
            isAdmin && (
              <AuditLogView
                auditLog={auditLog}
              />
            )}

          {view === 'users' &&
            isTechnicalAdmin && (
              <UserManagementView
                players={players}
              />
            )}

          {view === 'aliases' &&
            isAdmin && (
              <AliasManagementView
                season={season}
                players={players}
              />
            )}

          {view === 'settings' &&
            isAdmin && (
              <SettingsView
                season={season}
                finaleSettings={
                  finaleSettings
                }
                onSettingsChanged={
                  reloadData
                }
              />
            )}
        </section>}
      </main>
      <footer className="ranking-footer">© OPTSCH · Ranking</footer>
    </div>
  );
}
