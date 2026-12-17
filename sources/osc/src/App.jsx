import { useEffect, useState } from "react";
import { supabase } from "./supabase";

import DashboardTab from "./components/DashboardTab";
import PlayersTab from "./components/PlayersTab";
import SpelersOverzichtTab from "./components/SpelersOverzichtTab";
import LotingTab from "./components/LotingTab";
import UitslagenTab from "./components/UitslagenTab";
import SngBeheerTab from "./components/SngBeheerTab";
import LogsTab from "./components/LogsTab";
import InstellingenTab from "./components/InstellingenTab";
import ExportsTab from "./components/ExportsTab";
import UitlegTab from "./components/UitlegTab";
import PayoutsTab from "./components/PayoutsTab";
import SeasonArchive from "./components/SeasonArchive";
import PlayerOverview from "./components/PlayerOverview";

const logoSrc = `${import.meta.env.BASE_URL}logo.png`;

const tabs = [
  ["dashboard", "Dashboard"],
  ["spelers", "Spelers"],
  ["spelersoverzicht", "Spelers overzicht"],
  ["loting", "Loting"],
  ["uitslagen", "Uitslagen"],
  ["payouts", "Vereffeningen"],
  ["sngs", "SNG’s"],
  ["exports", "Exports"],
  ["logs", "Logs"],
  ["instellingen", "Instellingen"],
  ["uitleg", "Uitleg"],
];

function getStartTab() {
  const value = window.location.hash.replace("#", "");
  return tabs.some(([key]) => key === value) ? value : "dashboard";
}

// Eén OSC-app met dezelfde sessie en een strikt afgeschermde beheermodus.
function requestedMode() {
  const url = new URL(window.location.href);
  return url.searchParams.get("beheer") === "1" || tabs.some(([key]) => url.hash === "#" + key) ? "manage" : "players";
}

export default function App() {
  const [session,setSession] = useState(undefined);
  const [data,setData] = useState(null);
  const [error,setError] = useState("");
  const [refreshing,setRefreshing] = useState(false);
  const [mode,setMode] = useState(requestedMode);
  const [revision,setRevision] = useState(0);
  const userId=session?.user?.id;
  useEffect(()=>{
    let active=true;
    supabase.auth.getSession().then(({data,error})=>{
      if(!active)return;
      if(error){setError(error.message);setSession(null);return;}
      setSession(data.session||null);
    }).catch(err=>{if(active){setError(err.message);setSession(null)}});
    const {data:{subscription}}=supabase.auth.onAuthStateChange((_event,next)=>{
      if(active)setSession(next||null);
    });
    const onPop=()=>setMode(requestedMode());
    window.addEventListener("popstate",onPop);
    return()=>{active=false;subscription.unsubscribe();window.removeEventListener("popstate",onPop)};
  },[]);
  useEffect(()=>{
    setData(null);
    setError("");
  },[userId]);
  useEffect(()=>{
    if(!userId){setRefreshing(false);return;}
    let active=true;
    setRefreshing(true);
    let timer;
    Promise.race([
      Promise.resolve().then(async()=>{if(["optsch.eu","www.optsch.eu"].includes(location.hostname)){if(!await globalThis.OPTSCHTerms.require(supabase))throw Error("Ga eerst akkoord met de algemene voorwaarden.");const {data,error}=await supabase.rpc("optsch_my_name_privacy");if(error)throw error;if(data?.needs_choice){location.replace("../privacy/?next="+encodeURIComponent(location.pathname+location.search));throw Error("Kies eerst je weergavenaam.");}}return supabase.rpc("optsch_osc_player_overview");}),
      new Promise((_,reject)=>{timer=setTimeout(()=>reject(new Error("De server reageert niet. Probeer opnieuw.")),15000)})
    ]).then(({data,error})=>{
      if(!active)return;
      if(error)throw error;
      setData({...data,sessionUserId:userId});
      setError("");
    }).catch(err=>{if(active)setError(err.message||String(err))})
    .finally(()=>{clearTimeout(timer);if(active)setRefreshing(false)});
    return()=>{active=false;clearTimeout(timer)};
  },[userId,revision]);
  function changeMode(next){
    const url=new URL(window.location.href);
    if(next==="manage")url.searchParams.set("beheer","1");
    else url.searchParams.delete("beheer");
    url.hash="";
    history.pushState({}, "", url);
    setMode(next);
    if(next==="players")setRevision(r=>r+1);
    window.scrollTo({top:0,behavior:"instant"});
  }
  if(session===undefined)return <div className="page center">Toegang controleren…</div>;
  if(!session)return <CentralLoginRedirect/>;
  const scoped=data?.sessionUserId===userId?data:null;
  if(!scoped)return <div className="page center"><section className="card"><h2>OSC</h2><p>{error||"OSC-gegevens laden…"}</p>{error&&<button onClick={()=>setRevision(r=>r+1)}>Opnieuw proberen</button>} <button onClick={()=>supabase.auth.signOut()}>Uitloggen</button></section></div>;
  const canManage=scoped.can_manage===true,managerMode=canManage&&mode==="manage";
  return <>
    {canManage&&<nav className="osc-mode-nav" aria-label="OSC modus"><strong>OSC · Competitie</strong><button type="button" aria-pressed={!managerMode} onClick={()=>changeMode("players")}>Spelersoverzicht</button><button type="button" aria-pressed={managerMode} onClick={()=>changeMode("manage")}>Beheer</button></nav>}
    {error&&<p role="alert" className="error">{error}</p>}
    {managerMode?<ManagerApp key={userId}/>:<PlayerOverview data={scoped} onRefresh={()=>setRevision(r=>r+1)} refreshing={refreshing} onLogout={()=>supabase.auth.signOut()}/>}
  </>;
}

function ManagerApp() {
  const [loading, setLoading] = useState(true);
  const [session, setSession] = useState(null);
  const [profile, setProfile] = useState(null);
  const [season, setSeason] = useState(null);
  const [seasons, setSeasons] = useState([]);
  const [rounds, setRounds] = useState([]);
  const [players, setPlayers] = useState([]);
  const [sngs, setSngs] = useState([]);
  const [displayNames,setDisplayNames]=useState(null);
  const [xpAwards,setXpAwards]=useState(null);
  const xpSeasonYear=Number(season?.jaar);
  useEffect(()=>{
    let active=true;
    setXpAwards(null);
    if(xpSeasonYear>=2027)void (async()=>{
      const {data,error}=await supabase.rpc('optsch_xp_result_awards',{p_competition:'osc',p_year:xpSeasonYear});
      if(active&&!error)setXpAwards(new Map(data.map(row=>[row.result_key+'|'+row.player_ref,row.xp])));
    })().catch(error=>console.error('OSC-XP laden mislukt:',error));
    return ()=>{active=false;};
  },[xpSeasonYear,sngs]);
  const [byeState,setByeState]=useState({key:null,ids:[],error:null});
  const byeKey=season?.id+':'+players.map(p=>p.id+':'+p.status).sort().join(',');
  const needsByes=Number(season?.jaar)>=2027&&season?.status!=='gearchiveerd';
  const competitionPlayers=needsByes?players.filter(p=>p.season_id===season.id&&String(p.status).toLowerCase()==='actief'):players;
  const displayPlayers=competitionPlayers.map(p=>({...p,naam:displayNames?.[p.id]||p.naam}));
  const displaySngs=sngs.map(sn=>({...sn,sng_players:(sn.sng_players||[]).map(sp=>({...sp,
    xp_awarded:xpAwards&&sn.status==='afgerond'&&sp.eindpositie>0?(xpAwards.get('sng:'+sn.id+'|'+sp.player_id)??0):null,
    player:sp.player?{...sp.player,naam:displayNames?.[sp.player_id]||sp.player.naam}:sp.player
  }))}));
  const byeIds=needsByes&&byeState.key===byeKey?byeState.ids:[];
  const byeError=needsByes?(byeState.key===byeKey?byeState.error:'Byes worden gecontroleerd…'):null;
  useEffect(()=>{
    if(!needsByes||!season?.id)return;
    let cancelled=false;
    supabase.rpc('optsch_osc_annual_byes',{p_season_id:season.id}).then(({data,error})=>{
      if(!cancelled)setByeState({key:byeKey,ids:error?[]:(data||[]).map(r=>r.player_id),error:error?error.message:null});
    });
    return ()=>{cancelled=true};
  },[needsByes,byeKey,season?.id]);
  const [tab, setTab] = useState(getStartTab());
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  useEffect(() => {
    async function init() {
      const { data } = await supabase.auth.getSession();
      const currentSession = data?.session || null;

      setSession(currentSession);
      setLoading(false);

      if (currentSession?.user) {
        loadProfile(currentSession.user.id);
        loadSeason();
      }
    }

    init();

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, newSession) => {
      setSession(newSession);

      if (newSession?.user) {
        loadProfile(newSession.user.id);
        loadSeason();
      } else {
        setProfile(null);
        setSeason(null);
        setSeasons([]);
        setRounds([]);
        setPlayers([]);
        setSngs([]);
      }
    });

    return () => subscription.unsubscribe();
  }, []);

  useEffect(() => {
    if (season?.id) {
      loadRounds(season.id);
      loadPlayers(season.id);
      loadSngs(season.id);
    }
  }, [season]);

  async function loadProfile(userId) {
    const { data, error } = await supabase
      .from("osc_app_users")
      .select("*")
      .eq("user_id", userId)
      .maybeSingle();

    if (error) {
      console.error("loadProfile error:", error);
      setProfile(null);
      return;
    }

    setProfile(data || null);
  }

  async function loadSeason() {
    const { data, error } = await supabase
      .from("osc_seasons")
      .select("*")
      .order("jaar", { ascending: false })
      .order("created_at", { ascending: false });

    if (error) {
      console.error("loadSeason error:", error);
      setSeason(null);
      setSeasons([]);
      return;
    }

    const availableSeasons = data || [];
    setSeasons(availableSeasons);
    setSeason((previous) =>
      availableSeasons.find((item) => item.id === previous?.id) ||
      availableSeasons.find((item) => item.status === "actief") ||
      availableSeasons[0] ||
      null
    );
  }

  async function loadRounds(seasonId) {
    const { data, error } = await supabase
      .from("osc_rounds")
      .select("*")
      .eq("season_id", seasonId)
      .order("sort_order", { ascending: true });

    if (error) {
      console.error("loadRounds error:", error);
      setRounds([]);
      return;
    }

    setRounds(data || []);
  }

  async function loadPlayers(seasonId = season?.id) {
    if (!seasonId) return;

    const { data, error } = await supabase
      .from("osc_players")
      .select("*")
      .eq("season_id", seasonId)
      .order("naam", { ascending: true });

    if (error) {
      console.error("loadPlayers error:", error);
      setPlayers([]);
      return;
    }

    setPlayers(data || []);
    const names=await supabase.rpc('optsch_list_display_names',{p_source:'osc'});
    setDisplayNames(names.error?null:names.data||{});
  }

  async function loadSngs(seasonId = season?.id) {
    if (!seasonId) {
      setSngs([]);
      return;
    }

    // De gepubliceerde OSC-views bewaken RLS en hebben geen automatische
    // PostgREST-relatie met de oorspronkelijke tabellen. We koppelen de gegevens
    // daarom expliciet, zonder historische OSC-ID's te wijzigen.
    const { data: sngRows, error } = await supabase
      .from("osc_sngs")
      .select("*")
      .eq("season_id", seasonId)
      .order("datum", { ascending: true });

    if (error) {
      console.error("loadSngs error:", error);
      setSngs([]);
      return;
    }

    const ids = (sngRows || []).map((sng) => sng.id);
    if (!ids.length) {
      setSngs([]);
      return;
    }

    const [entriesResponse, playersResponse] = await Promise.all([
      supabase.from("osc_sng_players").select("*").in("sng_id", ids),
      supabase.from("osc_players").select("id,naam").eq("season_id", seasonId),
    ]);

    if (entriesResponse.error || playersResponse.error) {
      console.error("loadSngs relaties laden mislukt:",
        entriesResponse.error || playersResponse.error);
      setSngs([]);
      return;
    }

    const playerById = new Map((playersResponse.data || []).map((p) => [p.id, p]));
    const memberships = new Map();
    for (const entry of entriesResponse.data || []) {
      if (!memberships.has(entry.sng_id)) memberships.set(entry.sng_id, []);
      memberships.get(entry.sng_id).push({
        ...entry,
        player: playerById.get(entry.player_id) || null,
      });
    }
    setSngs((sngRows || []).map((sng) => ({
      ...sng,
      sng_players: memberships.get(sng.id) || [],
    })));
  }

  function goToTab(nextTab) {
    setTab(nextTab);
    window.location.hash = nextTab;
    setMobileMenuOpen(false);
  }

  async function logout() {
    await supabase.auth.signOut();
  }

  if (loading) {
    return <div className="page center">Laden...</div>;
  }

  if (!session) {
    return <CentralLoginRedirect />;
  }

  if (!profile || !profile.active || profile.role !== "admin") {
    return (
      <div className="page center">
        <div className="card">
          <h1>Geen toegang</h1>
          <p>Dit account heeft geen adminrechten.</p>
          <button onClick={logout} type="button">
            Uitloggen
          </button>
        </div>
      </div>
    );
  }

  // Gearchiveerde seizoenen uitsluitend in het alleen-lezen archief tonen.
  if (season?.status === "gearchiveerd") {
    return (
      <div className="app">
        <header className="topbar">
          <div className="brand">
            <img src={logoSrc} alt="OSC Logo" />
            <div className="brand-text"><h1>OSC · Seizoensarchief</h1><p>Sit&amp;Go for it!</p></div>
          </div>
          <div className="userbox">
            <label htmlFor="osc-archive-season">Seizoen</label>
            <select id="osc-archive-season" value={season.id}
              onChange={(event) => setSeason(seasons.find((item) => item.id === event.target.value) || null)}>
              {seasons.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.jaar || item.naam}{item.status === "gearchiveerd" ? " · Archief" : " · Actief"}
                </option>
              ))}
            </select>
            <strong>{profile?.naam || profile?.email}</strong>
            <button type="button" onClick={logout}>Uitloggen</button>
          </div>
        </header>
        <main className="content"><SeasonArchive key={season.id} season={season} players={displayPlayers} sngs={displaySngs} /></main>
      </div>
    );
  }

  return (
    <div className="app">
      <header className={`topbar ${mobileMenuOpen ? "menu-open" : ""}`}>
        <div className="brand">
          <img src={logoSrc} alt="OSC Logo" />

          <div className="brand-text">
            <h1>OSC Manager</h1>
            <p>Sit&amp;Go for it!</p>
          </div>
        </div>

        <button
          className="mobile-menu-btn"
          onClick={() => setMobileMenuOpen((prev) => !prev)}
          aria-label={mobileMenuOpen?"Menu sluiten":"Menu openen"} aria-expanded={mobileMenuOpen}
          type="button"
        >
          ☰
        </button>

        <nav className={`tabs osc-grouped-nav ${mobileMenuOpen ? "mobile-open" : ""}`} aria-label="OSC beheeronderdelen">
          {[
            ["Overzicht",["dashboard","spelersoverzicht","payouts","uitleg"]],
            ["Toernooibeheer",["spelers","loting","uitslagen","sngs"]],
            ["Administratie",["exports","logs","instellingen"]]
          ].map(([title,keys])=><div className="osc-nav-group" key={title}>
            <span className="osc-nav-title">{title}</span>
            <div>{keys.map(key=><button key={key} className={tab===key?"active":""} aria-current={tab===key?"page":undefined} onClick={()=>goToTab(key)} type="button">{key==="payouts"&&xpSeasonYear>=2027?"XP-verdeling":tabs.find(([id])=>id===key)?.[1]}</button>)}</div>
          </div>)}
        </nav>

        <div className="userbox">
          <label htmlFor="osc-current-season">Seizoen</label>
          <select id="osc-current-season" value={season?.id || ""}
            onChange={(event) => setSeason(seasons.find((item) => item.id === event.target.value) || null)}>
            {seasons.map((item) => (
              <option key={item.id} value={item.id}>
                {item.jaar || item.naam}{item.status === "gearchiveerd" ? " · Archief" : " · Actief"}
              </option>
            ))}
          </select>
          <strong>{profile?.naam || profile?.email}</strong>
          <button onClick={logout} type="button">
            Uitloggen
          </button>
        </div>
      </header>

      <main className="content">
        {tab === "dashboard" && (
          <DashboardTab season={season} players={competitionPlayers} sngs={sngs} />
        )}

        {tab === "spelers" && (
          <PlayersTab
            season={season}
            players={players}
            onRefresh={() => loadPlayers(season?.id)}
          />
        )}

        {tab === "spelersoverzicht" && (
          <SpelersOverzichtTab
            players={players}
            sngs={sngs}
            season={season}
          />
        )}

        {tab === "loting" && (
          <LotingTab
            byeIds={byeIds}
            byeError={byeError}
            season={season}
            rounds={rounds}
            players={competitionPlayers.filter(p=>!p.archived_after_account_removal)}
            sngs={sngs}
            profile={profile}
            onRefresh={() => loadSngs(season?.id)}
          />
        )}

        {tab === "uitslagen" && (
          <UitslagenTab
            byeIds={byeIds}
            byeError={byeError}
            season={season}
            rounds={rounds}
            players={competitionPlayers}
            sngs={displaySngs}
            profile={profile}
            onRefresh={() => loadSngs(season?.id)}
          />
        )}

        {tab === "payouts" && (
          Number(season.jaar)>=2027
            ? <section className="card"><h2>XP-verdeling OSC</h2><p>XP per toernooi staat bij de opgeslagen uitslagen.</p><a href={'../xp/?competitie=osc&jaar='+season.jaar+'#xp-instellingen'}>XP-instellingen</a></section>
            : <PayoutsTab season={season} players={competitionPlayers} sngs={sngs} />
        )}

        {tab === "sngs" && (
          <SngBeheerTab
            sngs={sngs}
            profile={profile}
            onRefresh={() => loadSngs(season?.id)}
          />
        )}

        {tab === "exports" && (
          displayNames?<ExportsTab season={season} players={displayPlayers} sngs={displaySngs} byeIds={byeIds} />:<p>Weergavenamen laden mislukt of zijn nog niet beschikbaar. Vernieuw de pagina.</p>
        )}

        {tab === "logs" && <LogsTab />}

        {tab === "instellingen" && (
          <InstellingenTab
            season={season}
            profile={profile}
            onRefresh={loadSeason}
          />
        )}

        {tab === "uitleg" && <UitlegTab season={season} />}

        {tab !== "dashboard" &&
          tab !== "spelers" &&
          tab !== "spelersoverzicht" &&
          tab !== "loting" &&
          tab !== "uitslagen" &&
          tab !== "payouts" &&
          tab !== "sngs" &&
          tab !== "exports" &&
          tab !== "logs" &&
          tab !== "instellingen" &&
          tab !== "uitleg" && (
            <Placeholder title={tabs.find(([k]) => k === tab)?.[1]} />
          )}
      </main>
    </div>
  );
}

function Placeholder({ title }) {
  return (
    <div className="card">
      <h2>{title}</h2>
      <p>Dit onderdeel bouwen we hierna verder uit.</p>
    </div>
  );
}

function CentralLoginRedirect(){
  const target=new URL('../',window.location.href);
  target.searchParams.set('next',window.location.pathname+window.location.search+window.location.hash);
  useEffect(()=>{window.location.replace(target.href);},[target.href]);
  return <div className="page center"><p>Je wordt doorgestuurd naar OPTSCH…</p><a href={target.href}>Naar centraal inloggen</a></div>;
}
