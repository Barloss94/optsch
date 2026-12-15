// Leesweergave van de oorspronkelijke Team Event-resultaten; de gegevens
// komen uit de drie team_event_* tabellen, NIET uit round_results.
const panel = {
  background: 'rgba(255,255,255,.025)',
  border: '1px solid rgba(255,139,56,.2)',
  borderRadius: 10,
  padding: 14,
  marginTop: 16
};
const table = { width: '100%', borderCollapse: 'collapse', textAlign: 'left' };
const cell = { padding: '9px 10px', borderBottom: '1px solid rgba(255,255,255,.12)' };
const money = (value) => new Intl.NumberFormat('nl-NL', {
  style: 'currency', currency: 'EUR'
}).format(Number(value) || 0).replace('€','♤');
const points = (value) => Number.isFinite(Number(value)) ? Number(value) : '—';

export default function TeamEventArchive({
  round,
  players = [],
  teamEventTournaments = [],
  teamEventTeams = [],
  teamEventPlayers = [],
  displayName,
  isAdmin = false
}) {
  if (!round || round.round_type !== 'team_event') return null;

  // Alles per ronde filteren: ook bij meerdere Team Events in een later seizoen.
  const tournaments = teamEventTournaments
    .filter((item) => item.round_id === round.id)
    .sort((a, b) => Number(a.tournament_number) - Number(b.tournament_number));
  const teams = teamEventTeams
    .filter((item) => item.round_id === round.id)
    .sort((a, b) =>
      (a.final_position ?? Number.MAX_SAFE_INTEGER) -
        (b.final_position ?? Number.MAX_SAFE_INTEGER) ||
      (Number(b.ranking_points) || 0) - (Number(a.ranking_points) || 0) ||
      Number(a.team_number) - Number(b.team_number)
    );
  const entries = teamEventPlayers.filter((item) => item.round_id === round.id);
  const playerMap = new Map(players.map((item) => [item.id, item]));
  const nameOf = (entry) =>
    displayName(entry?.player_id, playerMap.get(entry?.player_id)?.name);
  const tournamentName = (item) => Number(item.tournament_number) === 1
    ? 'Toernooi A'
    : Number(item.tournament_number) === 2
      ? 'Toernooi B'
      : item.name || 'Toernooi';
  const teamName = (team) => team.team_name?.trim() || `Team ${team.team_number}`;

  return (
    <div>
      <h3>Team Event · ronde {round.round_number}</h3>
      <p style={{ color: '#c5c1be' }}>
        {teams.length} duo's · {entries.length} spelers · {tournaments.length} toernooien
        {round.double_points ? ' · Dubbele rankingpunten' : ''}
      </p>
      {!teams.length && !entries.length && (
        <p>Er zijn voor dit Team Event geen uitslagen opgeslagen.</p>
      )}
      {!!teams.length && (
        <section style={panel}>
          <h4 style={{ marginTop: 0 }}>Duo-eindstand</h4>
          <div style={{ overflowX: 'auto' }}>
            <table style={table}>
              <thead>
                <tr>
                  <th style={cell}>Positie</th>
                  <th style={cell}>Duo</th>
                  {tournaments.map((tournament) => (
                    <th key={tournament.id} style={cell}>{tournamentName(tournament)}</th>
                  ))}
                  <th style={cell}>Teamscore</th>
                  <th style={cell}>Rankingpunten</th>
                </tr>
              </thead>
              <tbody>
                {teams.map((team) => (
                  <tr key={team.id}>
                    <td style={cell}>{team.final_position ?? '—'}</td>
                    <td style={cell}>{teamName(team)}</td>
                    {tournaments.map((tournament) => {
                      const entry = entries.find((item) =>
                        item.team_id === team.id && item.tournament_id === tournament.id
                      );
                      return (
                        <td key={tournament.id} style={cell}>
                          {entry ? (
                            <>
                              {nameOf(entry)}
                              <div style={{ color: '#c5c1be', fontSize: 12 }}>
                                {entry.finish_position != null ? `#${entry.finish_position}` : '—'}
                                {' · '}{points(entry.total_points)} pt
                              </div>
                            </>
                          ) : '—'}
                        </td>
                      );
                    })}
                    <td style={cell}>{points(team.base_points)}</td>
                    <td style={cell}><strong>{points(team.ranking_points)}</strong></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p style={{ color: '#c5c1be', fontSize: 12, marginBottom: 0 }}>
            Teams met gelijke posities delen dezelfde plaats; posities en punten
            komen rechtstreeks uit de oorspronkelijke uitslag.
          </p>
        </section>
      )}
      {tournaments.map((tournament) => {
        const results = entries
          .filter((item) => item.tournament_id === tournament.id)
          .sort((a, b) =>
            (a.finish_position ?? Number.MAX_SAFE_INTEGER) -
            (b.finish_position ?? Number.MAX_SAFE_INTEGER)
          );
        return (
          <section key={tournament.id} style={panel}>
            <h4 style={{ marginTop: 0 }}>
              {tournamentName(tournament)} · {results.length} spelers
            </h4>
            <div style={{ overflowX: 'auto' }}>
              <table style={table}>
                <thead>
                  <tr>
                    <th style={cell}>Positie</th>
                    <th style={cell}>Speler</th>
                    <th style={cell}>Basispunten</th>
                    <th style={cell}>Bonus</th>
                    <th style={cell}>Totaal</th>
                    {isAdmin && <th style={cell}>Vereffening</th>}
                  </tr>
                </thead>
                <tbody>
                  {results.map((entry) => (
                    <tr key={entry.id}>
                      <td style={cell}>{entry.finish_position ?? '—'}</td>
                      <td style={cell}>{nameOf(entry)}</td>
                      <td style={cell}>{points(entry.base_points)}</td>
                      <td style={cell}>{points(entry.bonus_points)}</td>
                      <td style={cell}><strong>{points(entry.total_points)}</strong></td>
                      {isAdmin && <td style={cell}>{money(entry.prize)}</td>}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {!results.length && <p>Geen individuele uitslag geregistreerd.</p>}
          </section>
        );
      })}
    </div>
  );
}
