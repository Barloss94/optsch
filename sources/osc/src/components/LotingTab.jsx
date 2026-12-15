import RoundLoting from "./rounds/RoundLoting";
import { filterSngsByRound } from "../utils/rounds";

function getPlacedPlayersFromRound(sngs, rondeType, players) {
  const placedIds = new Set(
    filterSngsByRound(sngs, rondeType)
      .flatMap((sng) => sng.sng_players || [])
      .filter((sp) => sp.geplaatst)
      .map((sp) => sp.player?.id)
      .filter(Boolean)
  );

  return players.filter((player) => placedIds.has(player.id));
}

export default function LotingTab({
  season,
  rounds,
  players,
  sngs,
  profile,
  onRefresh,
  byeIds = [],
  byeError = null,
}) {
  const playedQualifiers = getPlacedPlayersFromRound(
    sngs,
    "voorronde",
    players
  );

  const byeSet=new Set(byeIds);
  const kwartfinalisten=players.filter(p=>byeSet.has(p.id)||playedQualifiers.some(q=>q.id===p.id));
  const halveFinalisten = getPlacedPlayersFromRound(
    sngs,
    "kwartfinale",
    players
  );

  const finalisten = getPlacedPlayersFromRound(
    sngs,
    "halve_finale",
    players
  );

  return (
    <div className="grid">
      {byeError&&<p className="error">{byeError}</p>}
      {byeIds.length>0&&<div className="card"><h3>Rechtstreeks naar de kwartfinale (bye)</h3><p>{players.filter(p=>byeSet.has(p.id)).map(p=>p.naam).join(", ")}</p></div>}
      <RoundLoting
        season={season}
        rounds={rounds}
        players={players}
        sngs={sngs}
        rondeType="voorronde"
        sourcePlayers={players.filter(p=>!byeSet.has(p.id))}
        byeIds={byeIds}
        byeError={byeError}
        profile={profile}
        onRefresh={onRefresh}
      />

      <RoundLoting
        season={season}
        rounds={rounds}
        players={players}
        sngs={sngs}
        rondeType="kwartfinale"
        sourcePlayers={kwartfinalisten}
        byeIds={byeIds}
        byeError={byeError}
        profile={profile}
        onRefresh={onRefresh}
      />

      <RoundLoting
        season={season}
        rounds={rounds}
        players={players}
        sngs={sngs}
        rondeType="halve_finale"
        sourcePlayers={halveFinalisten}
        byeIds={byeIds}
        byeError={byeError}
        profile={profile}
        onRefresh={onRefresh}
      />

      <RoundLoting
        season={season}
        rounds={rounds}
        players={players}
        sngs={sngs}
        rondeType="finale"
        sourcePlayers={finalisten}
        byeIds={byeIds}
        byeError={byeError}
        profile={profile}
        onRefresh={onRefresh}
      />
    </div>
  );
}