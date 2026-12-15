import RoundResults from "./rounds/RoundResults";

export default function UitslagenTab({
  season,
  rounds,
  players,
  sngs,
  profile,
  onRefresh,
  byeIds = [],
  byeError = null,
}) {
  return (
    <div
      style={{
        display: "grid",
        gap: 20,
      }}
    >
      <RoundResults
        season={season}
        rounds={rounds}
        players={players}
        sngs={sngs}
        rondeType="voorronde"
        byeIds={byeIds}
        byeError={byeError}
        profile={profile}
        onRefresh={onRefresh}
      />

      <RoundResults
        season={season}
        rounds={rounds}
        players={players}
        sngs={sngs}
        rondeType="kwartfinale"
        byeIds={byeIds}
        byeError={byeError}
        profile={profile}
        onRefresh={onRefresh}
      />

      <RoundResults
        season={season}
        rounds={rounds}
        players={players}
        sngs={sngs}
        rondeType="halve_finale"
        byeIds={byeIds}
        byeError={byeError}
        profile={profile}
        onRefresh={onRefresh}
      />

      <RoundResults
        season={season}
        rounds={rounds}
        players={players}
        sngs={sngs}
        rondeType="finale"
        byeIds={byeIds}
        byeError={byeError}
        profile={profile}
        onRefresh={onRefresh}
      />
    </div>
  );
}