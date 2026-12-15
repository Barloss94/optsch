import PeriodStandings from './PeriodStandings';
import LiveSupercupImpact from './LiveSupercupImpact';
import { useState } from 'react';
import TeamEventArchive from './TeamEventArchive';

// Een historisch seizoen heeft alleen leesfuncties. Namen worden niet volledig gepubliceerd.
const PREPOSITIONS = new Set(['de', 'den', 'der', 'van', 'von', 'het', 'ten', 'ter', "'t"]);
function publicName(name) {
  const parts = String(name || '').trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return 'Onbekend';
  if (parts.length === 1) return parts[0];
  const last = parts.slice(1).filter((part) => !PREPOSITIONS.has(part.toLocaleLowerCase('nl'))).pop();
  return last ? parts[0] + ' ' + last.charAt(0).toUpperCase() + '.' : parts[0];
}
function money(value) {
  return new Intl.NumberFormat('nl-NL', { style: 'currency', currency: 'EUR' }).format(Number(value) || 0).replace('€','♤');
}
function date(value) {
  if (!value) return 'Datum onbekend';
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? 'Datum onbekend' : parsed.toLocaleDateString('nl-NL', { day: 'numeric', month: 'long', year: 'numeric' });
}
const panel = { background: 'rgba(255,255,255,.035)', border: '1px solid rgba(255,139,56,.24)', borderRadius: 12, padding: 18, marginBottom: 16 };
const table = { width: '100%', borderCollapse: 'collapse', textAlign: 'left' };
const cell = { padding: '9px 10px', borderBottom: '1px solid rgba(255,255,255,.12)' };
const menu = { padding: '10px 12px', borderRadius: 8, cursor: 'pointer', background: '#252529', color: '#fff', border: '1px solid #9b5b32' };

export default function SeasonArchive({
  periodRankings = [], directPeriodFinalists = false,
  season, ranking = [], players = [], rounds = [], roundResults = {},
  teamEventTournaments = [], teamEventTeams = [], teamEventPlayers = [],
  finalResults = [], isAdmin = false, payments = [], roundPayments = [], finalExpenses = []
}) {
  const [section, setSection] = useState('stand');
  const [selectedRound, setSelectedRound] = useState('');
  const playerMap = new Map(players.map((player) => [player.id, player]));
  const displayName = (playerId, fallback) =>
    playerMap.get(playerId)?.public_display_name || playerMap.get(playerId)?.name || fallback || 'Onbekend';
  const ranked = [...ranking].sort((a, b) => (Number(b.totalPoints) || 0) - (Number(a.totalPoints) || 0));
  const orderedRounds = [...rounds].sort((a, b) => a.round_number - b.round_number);
  const round = orderedRounds.find((r) => String(r.round_number) === String(selectedRound)) || orderedRounds[0];
  const results = [...(round ? roundResults[round.round_number] || [] : [])]
    .filter(Boolean).sort((a, b) => a.position - b.position);
  const hasTeamEvent = orderedRounds.some((item) => item.round_type === 'team_event');
  const teamEventRound = orderedRounds.find((item) => item.round_type === 'team_event');
  const finals = [...finalResults].filter((r) => r.player_id).sort((a, b) => a.position - b.position);

  const sections = [
    ['stand', 'Eindstand'],
    ...periodRankings.map(p=>['period-'+p.number,'Periode '+p.number]),
    ['rondes', 'Rondeuitslagen'],
    ...(hasTeamEvent ? [['teams', 'Team Event']] : []),
    ['finale', 'Finale'],
    ...(isAdmin ? [['vereffeningen', 'Historische vereffeningen']] : [])
  ];

  return (
    <main style={{ maxWidth: 1050, margin: '0 auto', color: '#f5f4ed' }}>
      <div style={panel}>
        <h2 style={{ marginTop: 0 }}>Seizoensarchief · Ranking {season.year}</h2>
        <p style={{ color: '#c5c1be', marginBottom: 0 }}>
          Dit seizoen is afgesloten. Alle uitslagen blijven bewaard en zijn hier alleen-lezen te bekijken.
        </p>
      </div>
      <nav aria-label="Onderdelen seizoensarchief" style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 20 }}>
        {sections.map(([key, label]) => (
          <button key={key} type="button" onClick={() => setSection(key)}
            aria-pressed={section === key}
            style={{ ...menu, background: section === key ? '#69442e' : '#252529' }}>{label}</button>
        ))}
      </nav>

      {section === 'stand' && <LiveSupercupImpact season={season} ranking={ranked} periods={periodRankings}/>}
      {section === 'stand' && (
        <div style={panel}>
          <h3>Eindstand Ranking {season.year}</h3>
          <div style={{ overflowX: 'auto' }}>
            <table style={table}>
              <thead><tr><th style={cell}>#</th><th style={cell}>Speler</th><th style={cell}>Punten</th><th style={cell}>Gespeelde rondes</th></tr></thead>
              <tbody>
                {ranked.map((p, index) => (
                  <tr key={p.id || index}>
                    <td style={cell}>{index + 1}</td>
                    <td style={cell}>{displayName(p.id, p.displayName)}</td>
                    <td style={cell}>{Number(p.totalPoints) || 0}</td>
                    <td style={cell}>{Number(p.playedRounds) || 0}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {!ranked.length && <p>Geen ranglijst beschikbaar voor dit seizoen.</p>}
          </div>
        </div>
      )}

      {section.startsWith('period-') && <LiveSupercupImpact season={season} ranking={ranked} periods={periodRankings} periodNumber={Number(section.slice(7))}/>}
      {section.startsWith('period-') && <PeriodStandings periods={periodRankings} periodNumber={section.slice(7)} rounds={rounds} direct={directPeriodFinalists} onSelectPeriod={n=>setSection('period-'+n)}/>}
      {section === 'rondes' && (
        <div style={panel}>
          <h3>Alle voorrondes en uitslagen</h3>
          <label htmlFor="archive-ranking-round" style={{ display: 'block', marginBottom: 8 }}>Kies een ronde</label>
          <select id="archive-ranking-round" value={round?.round_number || ''}
            onChange={(event) => setSelectedRound(event.target.value)} style={menu}>
            {orderedRounds.map((item) => (
              <option key={item.id} value={item.round_number}>
                Ronde {item.round_number}{item.period_end?' · Afsluiting periode '+item.period_end:item.special_slot?' · '+(item.special_name||(item.round_type==='team_event'?'Team Event':'Speciale ronde')):item.round_type === 'team_event' ? ' · Team Event' : ''}
              </option>
            ))}
          </select>
          {round && (
            <>
              <p style={{ color: '#c5c1be' }}>
                {date(round.round_date)} · {round.player_count} deelnemers
                {round.double_points ? ' · Punten ×'+(season.variable_rules?.special_multiplier??2) : ''}
              </p>
              {round.round_type === 'team_event' ? (
                <TeamEventArchive
                  round={round}
                  players={players}
                  teamEventTournaments={teamEventTournaments}
                  teamEventTeams={teamEventTeams}
                  teamEventPlayers={teamEventPlayers}
                  displayName={displayName}
                  isAdmin={isAdmin}
                />
              ) : (
              <div style={{ overflowX: 'auto' }}>
                <table style={table}>
                  <thead><tr><th style={cell}>Positie</th><th style={cell}>Speler</th><th style={cell}>Punten</th>{isAdmin && <th style={cell}>Vereffening</th>}</tr></thead>
                  <tbody>
                    {results.map((r) => (
                      <tr key={r.id}>
                        <td style={cell}>{r.position}</td>
                        <td style={cell}>{displayName(r.player_id, r.player_name)}</td>
                        <td style={cell}>{Number(r.points) || 0}</td>
                        {isAdmin && <td style={cell}>{money(r.prize)}</td>}
                      </tr>
                    ))}
                  </tbody>
                </table>
                {!results.length && <p>Geen uitslagen geregistreerd voor deze ronde.</p>}
              </div>
              )}
            </>
          )}
        </div>
      )}

      {section === 'teams' && teamEventRound && (
        <div style={panel}>
          <TeamEventArchive
            round={teamEventRound}
            players={players}
            teamEventTournaments={teamEventTournaments}
            teamEventTeams={teamEventTeams}
            teamEventPlayers={teamEventPlayers}
            displayName={displayName}
            isAdmin={isAdmin}
          />
        </div>
      )}

      {section === 'finale' && (
        <div style={panel}>
          <h3>Finale {season.year} · einduitslag</h3>
          <table style={table}>
            <thead><tr><th style={cell}>Positie</th><th style={cell}>Speler</th>{isAdmin && <th style={cell}>Vereffening</th>}</tr></thead>
            <tbody>
              {finals.map((r) => (
                <tr key={r.id}>
                  <td style={cell}>{r.position}</td>
                  <td style={cell}>{displayName(r.player_id, r.player_name)}</td>
                  {isAdmin && <td style={cell}>{money(r.prize)}</td>}
                </tr>
              ))}
            </tbody>
          </table>
          {!finals.length && <p>Er is geen finale-uitslag opgeslagen.</p>}
        </div>
      )}

      {section === 'vereffeningen' && isAdmin && (
        <div style={panel}>
          <h3>Historische vereffeningen {season.year} · alleen hoofdbeheerder</h3>
          <p>Geregistreerde buy-ins: {payments.length} · Rondebetalingen: {roundPayments.length} · Finale-uitgaven: {finalExpenses.length}</p>
          <h4>Finale-uitgaven en toevoegingen</h4>
          <table style={table}>
            <thead><tr><th style={cell}>Omschrijving</th><th style={cell}>Bedrag</th></tr></thead>
            <tbody>{finalExpenses.map((r) => <tr key={r.id}><td style={cell}>{r.label}</td><td style={cell}>{money(r.amount)}</td></tr>)}</tbody>
          </table>
          <h4>Geregistreerde vereffeningen</h4>
          <div style={{ maxHeight: 420, overflow: 'auto' }}>
            <table style={table}>
              <thead><tr><th style={cell}>Speler</th><th style={cell}>Bedrag</th><th style={cell}>Status</th></tr></thead>
              <tbody>{payments.map((r) => (
                <tr key={r.id}>
                  <td style={cell}>{displayName(r.player_id)}</td>
                  <td style={cell}>{money(r.amount)}</td>
                  <td style={cell}>{r.status || '—'}</td>
                </tr>
              ))}</tbody>
            </table>
          </div>
        </div>
      )}
    </main>
  );
}
