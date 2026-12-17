import { useEffect, useState } from 'react';
import { supabase } from '../lib/supabaseClient';

const ROUND_RESULTS_PAGE_SIZE = 500;

async function fetchAllRoundResults(seasonId) {
  const allResults = [];
  let from = 0;

  while (true) {
    const to = from + ROUND_RESULTS_PAGE_SIZE - 1;

    const { data, error } = await supabase
      .from('optsch_ranking_display_round_results')
      .select('*')
      .eq('season_id', seasonId)
      .order('round_number', { ascending: true })
      .order('position', { ascending: true })
      .range(from, to);

    if (error) {
      return {
        data: allResults,
        error
      };
    }

    const page = data || [];
    allResults.push(...page);

    if (page.length < ROUND_RESULTS_PAGE_SIZE) {
      break;
    }

    from += ROUND_RESULTS_PAGE_SIZE;
  }

  return {
    data: allResults,
    error: null
  };
}

export function useRankingData() {
  const [season, setSeason] = useState(null);
  const [seasons, setSeasons] = useState([]);
  const [selectedSeasonId, setSelectedSeasonId] = useState(null);
  const [players, setPlayers] = useState([]);
  const [playerAliases, setPlayerAliases] = useState([]);
  const [rounds, setRounds] = useState([]);
  const [roundEntries, setRoundEntries] = useState([]);
  const [roundResults, setRoundResults] = useState({});

  const [teamEventTournaments, setTeamEventTournaments] = useState([]);
  const [teamEventTeams, setTeamEventTeams] = useState([]);
  const [teamEventPlayers, setTeamEventPlayers] = useState([]);

  const [declinedFinalists, setDeclinedFinalists] = useState([]);
  const [finaleRegistrations, setFinaleRegistrations] = useState([]);
  const [finaleQualifications, setFinaleQualifications] = useState([]);
  const [finaleSettings, setFinaleSettings] = useState(null);
  const [finalResults, setFinalResults] = useState([]);
  const [finalExpenses, setFinalExpenses] = useState([]);
  const [payments, setPayments] = useState([]);
  const [paymentPlayers, setPaymentPlayers] = useState([]);
  const [roundPayments, setRoundPayments] = useState([]);
  const [paymentTransactions, setPaymentTransactions] = useState([]);
  const [auditLog, setAuditLog] = useState([]);
  const [
    registrationNotificationCount,
    setRegistrationNotificationCount
  ] = useState(0);
  const [loadingData, setLoadingData] = useState(true);

  const loadData = async (showLoading = false) => {
    if (showLoading) {
      setLoadingData(true);
    }

    // Alle seizoenen laden: ook zonder actief seizoen moet het archief bereikbaar blijven.
    const { data: seasonList, error: seasonError } = await supabase
      .from('optsch_ranking_seasons')
      .select('*')
      .order('year', { ascending: false });

    if (seasonError) {
      console.error('Seizoenen laden mislukt:', seasonError);
      setSeason(null);
      setSeasons([]);
      setLoadingData(false);
      return;
    }

    const availableSeasons = seasonList || [];
    setSeasons(availableSeasons);
    const seasonData =
      availableSeasons.find((item) => item.id === selectedSeasonId) ||
      availableSeasons.find((item) => item.is_active) ||
      availableSeasons[0];

    if (!seasonData) {
      setSeason(null);
      setLoadingData(false);
      return;
    }

    const seasonId = seasonData.id;

    if(Number(seasonData.variable_rules?.regulation_version)===2027){
      const {data:official,error:officialError}=await supabase.rpc('optsch_ranking_2027_official',{p_season:seasonId});
      if(officialError)console.error('Officiële 2027-standen laden mislukt:',officialError);
      setSeason({...seasonData,variable_rules:{...seasonData.variable_rules,official_standings:official||{}}});
    }else setSeason(seasonData);

    const [
      playersResponse,
      aliasesResponse,
      roundsResponse,
      roundEntriesResponse,
      resultsResponse,
      teamEventTournamentsResponse,
      teamEventTeamsResponse,
      teamEventPlayersResponse,
      declinedResponse,
      finaleRegistrationsResponse,
      finaleQualificationsResponse,
      finaleSettingsResponse,
      finalResultsResponse,
      finalExpensesResponse,
      paymentsResponse,
      paymentPlayersResponse,
      roundPaymentsResponse,
      paymentTransactionsResponse,
      auditLogResponse,
      registrationNotificationsResponse,
      xpAwardsResponse
    ] = await Promise.all([
      supabase
        .from('optsch_ranking_display_players')
        .select('*')
        .eq('season_id', seasonId)
        .order('preferred_name', { ascending: true }),

      supabase
        .from('player_aliases')
        .select('*')
        .eq('season_id', seasonId),

      supabase
        .from('rounds')
        .select('*')
        .eq('season_id', seasonId)
        .order('round_number', { ascending: true }),

      supabase
        .from('round_entries')
        .select('*')
        .eq('season_id', seasonId)
        .order('created_at', { ascending: true }),

      fetchAllRoundResults(seasonId),

      supabase
        .from('team_event_tournaments')
        .select('*')
        .eq('season_id', seasonId)
        .order('tournament_number', { ascending: true }),

      supabase
        .from('team_event_teams')
        .select('*')
        .eq('season_id', seasonId)
        .order('created_at', { ascending: true }),

      supabase
        .from('optsch_ranking_team_event_players')
        .select('*')
        .eq('season_id', seasonId),

      supabase
        .from('declined_finalists')
        .select('*')
        .eq('season_id', seasonId)
        .order('created_at', { ascending: true }),

      supabase
        .from('finale_registrations')
        .select('*')
        .eq('season_id', seasonId)
        .order('responded_at', { ascending: true }),

      supabase
        .from('finale_qualifications')
        .select('*')
        .eq('season_id', seasonId)
        .order('rank_position', { ascending: true }),

      supabase
        .from('finale_settings')
        .select('*')
        .eq('season_id', seasonId)
        .single(),

      supabase
        .from('optsch_ranking_display_final_results')
        .select('*')
        .eq('season_id', seasonId)
        .order('position', { ascending: true }),

      supabase
        .from('final_expenses')
        .select('*')
        .eq('season_id', seasonId)
        .order('created_at', { ascending: true }),

      supabase
        .from('payments')
        .select('*')
        .eq('season_id', seasonId)
        .order('created_at', { ascending: false }),

      supabase
        .from('payment_players')
        .select('*'),

      supabase
        .from('round_payments')
        .select('*')
        .eq('season_id', seasonId)
        .order('created_at', { ascending: false }),

      supabase
        .from('payment_transactions')
        .select('*')
        .eq('season_id', seasonId)
        .order('paid_at', { ascending: false }),

      supabase
        .from('audit_log')
        .select('*')
        .eq('season_id', seasonId)
        .order('created_at', { ascending: false }),

      supabase
        .from('registration_notifications')
        .select('id', { count: 'exact' })
        .eq('processed', false),

      supabase.rpc('optsch_xp_result_awards', {p_competition:'ranking',p_year:seasonData.year})
    ]);

    if (playersResponse.error) {
      console.error(
        'Spelers laden mislukt:',
        playersResponse.error
      );
    }

    if (aliasesResponse.error) {
      console.error(
        'Speleraliassen laden mislukt:',
        aliasesResponse.error
      );
    }

    if (roundsResponse.error) {
      console.error(
        'Rondes laden mislukt:',
        roundsResponse.error
      );
    }

    if (roundEntriesResponse.error) {
      console.error(
        'Ronde-inschrijvingen laden mislukt:',
        roundEntriesResponse.error
      );
    }

    if (resultsResponse.error) {
      console.error(
        'Ronde-uitslagen laden mislukt:',
        resultsResponse.error
      );
    }

    if (teamEventTournamentsResponse.error) {
      console.error(
        'Team Event-toernooien laden mislukt:',
        teamEventTournamentsResponse.error
      );
    }

    if (teamEventTeamsResponse.error) {
      console.error(
        'Team Event-teams laden mislukt:',
        teamEventTeamsResponse.error
      );
    }

    if (teamEventPlayersResponse.error) {
      console.error(
        'Team Event-spelers laden mislukt:',
        teamEventPlayersResponse.error
      );
    }

    if (declinedResponse.error) {
      console.error(
        'Afgemelde finalisten laden mislukt:',
        declinedResponse.error
      );
    }

    if (finaleRegistrationsResponse.error) {
      console.error(
        'Finale-aanmeldingen laden mislukt:',
        finaleRegistrationsResponse.error
      );
    }

    if (finaleQualificationsResponse.error) {
      console.error(
        'Finale-kwalificaties laden mislukt:',
        finaleQualificationsResponse.error
      );
    }

    if (finaleSettingsResponse.error) {
      console.error(
        'Finale-instellingen laden mislukt:',
        finaleSettingsResponse.error
      );
    }

    if (finalResultsResponse.error) {
      console.error(
        'Finale-uitslagen laden mislukt:',
        finalResultsResponse.error
      );
    }

    if (finalExpensesResponse.error) {
      console.error(
        'Finale-uitgaven laden mislukt:',
        finalExpensesResponse.error
      );
    }

    if (paymentsResponse.error) {
      console.error(
        'Betalingen laden mislukt:',
        paymentsResponse.error
      );
    }

    if (paymentPlayersResponse.error) {
      console.error(
        'Betalingsspelers laden mislukt:',
        paymentPlayersResponse.error
      );
    }

    if (roundPaymentsResponse.error) {
      console.error(
        'Rondebetalingen laden mislukt:',
        roundPaymentsResponse.error
      );
    }

    if (paymentTransactionsResponse.error) {
      console.error(
        'Betalingstransacties laden mislukt:',
        paymentTransactionsResponse.error
      );
    }

    if (auditLogResponse.error) {
      console.error(
        'Auditlog laden mislukt:',
        auditLogResponse.error
      );
    }

    if (registrationNotificationsResponse.error) {
      console.error(
        'Registratiemeldingen laden mislukt:',
        registrationNotificationsResponse.error
      );
    }

    setPlayers(playersResponse.data || []);
    setPlayerAliases(aliasesResponse.data || []);
    setRounds(roundsResponse.data || []);
    setRoundEntries(roundEntriesResponse.data || []);
    setPayments(paymentsResponse.data || []);
    setPaymentPlayers(paymentPlayersResponse.data || []);
    setRoundPayments(roundPaymentsResponse.data || []);
    setPaymentTransactions(paymentTransactionsResponse.data || []);

    setTeamEventTournaments(
      teamEventTournamentsResponse.data || []
    );

    setTeamEventTeams(
      teamEventTeamsResponse.data || []
    );

    const awards = new Map((xpAwardsResponse.data || []).map(row=>[
      row.result_key+'|'+row.player_ref,row.xp
    ]));
    const xpFor = (key,id) => xpAwardsResponse.error ? null : awards.get(key+'|'+id) ?? 0;
    setTeamEventPlayers((teamEventPlayersResponse.data || []).map(row=>({
      ...row,xp_awarded:xpFor('team:'+row.tournament_id,row.player_id)
    })));

    const groupedResults = {};

    (resultsResponse.data || []).forEach((result) => {
      if (!groupedResults[result.round_number]) {
        groupedResults[result.round_number] = [];
      }

      groupedResults[result.round_number][
        result.position - 1
      ] = {...result,xp_awarded:xpFor('round:'+result.round_id,result.player_id)};
    });

    setRoundResults(groupedResults);
    setDeclinedFinalists(declinedResponse.data || []);
    setFinaleRegistrations(
      finaleRegistrationsResponse.data || []
    );
    setFinaleQualifications(
      finaleQualificationsResponse.data || []
    );
    setFinaleSettings(finaleSettingsResponse.data || null);
    setFinalResults((finalResultsResponse.data || []).map(row=>({
      ...row,xp_awarded:xpFor('final:'+seasonId,row.player_id)
    })));
    setFinalExpenses(finalExpensesResponse.data || []);
    setAuditLog(auditLogResponse.data || []);

    setRegistrationNotificationCount(
      registrationNotificationsResponse.count || 0
    );

    setLoadingData(false);
  };

  useEffect(() => {
    loadData(true);
  }, [selectedSeasonId]);

  return {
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
    reloadData: () => loadData(false)
  };
}
