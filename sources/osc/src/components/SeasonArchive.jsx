import { useEffect, useState } from "react";
import { supabase } from "../supabase";
import PayoutsTab from "./PayoutsTab";
import { formatDate } from "../utils/date";

const STAGES = [
  ["voorronde", "Kwalificatie"],
  ["kwartfinale", "Kwartfinales"],
  ["halve_finale", "Halve finales"],
  ["finale", "Finale"],
];
const PREFIXES = new Set(["de", "den", "der", "van", "von", "het", "ten", "ter", "'t"]);

function publicName(value) {
  const tokens = String(value || "").trim().split(/\s+/).filter(Boolean);
  if (!tokens.length) return "Onbekend";
  const familyName = tokens.slice(1).filter((token) => !PREFIXES.has(token.toLocaleLowerCase("nl"))).pop();
  return familyName ? tokens[0] + " " + familyName[0].toUpperCase() + "." : tokens[0];
}

export default function SeasonArchive({ season, players = [], sngs = [] }) {
  const [stage, setStage] = useState("voorronde");
  const [showFinances, setShowFinances] = useState(false);
  const [xpAwards, setXpAwards] = useState(null);
  const [xpError, setXpError] = useState(false);
  const year = season?.jaar;
  useEffect(() => {
    let active = true;
    if (year) void (async () => {
      try {
        const {data,error} = await supabase.rpc("optsch_xp_result_awards", {p_competition:"osc",p_year:year});
        if (error) throw error;
        if (active) setXpAwards(new Map(data.map(row=>[row.result_key+"|"+row.player_ref,row.xp])));
      } catch {
        if (active) setXpError(true);
      }
    })();
    return () => {active = false;};
  }, [year]);
  function formatXp(sng, player) {
    if (!xpAwards || sng.status !== "afgerond" || !(player.eindpositie > 0)) return "—";
    return (xpAwards.get("sng:" + sng.id + "|" + player.player_id) ?? 0).toLocaleString("nl-NL") + " XP";
  }
  const playerMap = new Map(players.map((p) => [p.id, p]));
  const stages = STAGES.filter(([type]) => sngs.some((sng) => sng.ronde_type === type));
  const selectedStage = stages.some(([type]) => type === stage) ? stage : stages[0]?.[0];
  const selectedSngs = sngs.filter((sng) => sng.ronde_type === selectedStage)
    .slice().sort((a, b) => String(a.datum || "").localeCompare(String(b.datum || "")));
  const totalResults = sngs.reduce((sum, sng) => sum + (sng.sng_players || []).filter((p) => p.eindpositie != null).length, 0);

  return (
    <div style={{ display: "grid", gap: 18 }}>
      <section className="card">
        <h2>Seizoensarchief · OSC {season?.jaar || ""}</h2>
        <p>Dit seizoen is afgesloten. De indelingen, kwalificaties en uitslagen zijn alleen-lezen beschikbaar.</p>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 20, color: "#b8c5d5" }}>
          <span>{sngs.length} SNG's</span>
          <span>{totalResults} eindposities geregistreerd</span>
          <span>{players.filter((p) => p.status !== "afgemeld" && !String(p.naam || "").startsWith("Afgemeld")).length} spelers</span>
        </div>
      </section>

      <section className="card">
        <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginBottom: 16 }}>
          {stages.map(([type, label]) => (
            <button type="button" key={type}
              className={selectedStage === type && !showFinances ? "primary" : ""}
              onClick={() => { setShowFinances(false); setStage(type); }}>
              {label}
            </button>
          ))}
          <button type="button" className={showFinances ? "primary" : ""}
            onClick={() => setShowFinances(true)}>Vereffeningen</button>
        </div>

        {!showFinances ? (
          <div style={{ display: "grid", gap: 18 }}>
            {xpError && <p role="status">XP voor deze uitslagen kon niet worden geladen.</p>}
            {selectedSngs.map((sng) => {
              const results = [...(sng.sng_players || [])].sort((a, b) => {
                if (a.eindpositie == null) return 1;
                if (b.eindpositie == null) return -1;
                return a.eindpositie - b.eindpositie;
              });
              return (
                <article key={sng.id} style={{ background: "rgba(255,255,255,.04)", borderRadius: 12, padding: 16 }}>
                  <h3 style={{ marginTop: 0 }}>{sng.naam}</h3>
                  <p style={{ color: "#b8c5d5" }}>{sng.datum ? formatDate(sng.datum) : "Datum onbekend"}</p>
                  <div style={{ overflowX: "auto" }}>
                    <table style={{ width: "100%", borderCollapse: "collapse" }}>
                      <thead><tr>
                        <th style={{ textAlign: "left", padding: 8 }}>Positie</th>
                        <th style={{ textAlign: "left", padding: 8 }}>Speler</th>
                        <th style={{ textAlign: "left", padding: 8 }}>KO's</th>
                        <th style={{ textAlign: "left", padding: 8 }}>XP</th>
                        <th style={{ textAlign: "left", padding: 8 }}>Door</th>
                      </tr></thead>
                      <tbody>
                        {results.map((sp) => (
                          <tr key={sp.id} style={{ borderTop: "1px solid rgba(255,255,255,.1)" }}>
                            <td style={{ padding: 8 }}>{sp.eindpositie ?? "—"}</td>
                            <td style={{ padding: 8 }}>{sp.player?.naam || playerMap.get(sp.player_id)?.naam || 'Onbekend'}</td>
                            <td style={{ padding: 8 }}>{sp.busts ?? 0}</td>
                            <td style={{ padding: 8 }}>{formatXp(sng, sp)}</td>
                            <td style={{ padding: 8 }}>{sng.ronde_type === "finale" ? "—" : (sp.geplaatst ? "Ja" : "Nee")}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                    {!results.length && <p>Geen indeling of resultaten geregistreerd.</p>}
                  </div>
                </article>
              );
            })}
            {!selectedSngs.length && <p>Geen SNG's opgeslagen in deze fase.</p>}
          </div>
        ) : (
          <PayoutsTab season={season} players={players} sngs={sngs} />
        )}
      </section>
    </div>
  );
}
