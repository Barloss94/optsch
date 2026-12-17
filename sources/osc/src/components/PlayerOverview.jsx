import Structure2027 from './Structure2027';
import { useEffect, useMemo, useState } from "react";
import { supabase } from "../supabase";
import "./PlayerOverview.css";

const roundNames={voorronde:"Voorronde",kwartfinale:"Kwartfinale",halve_finale:"Halve finale",finale:"Finale"};
const statuses={actief:"Actief",gearchiveerd:"Archief",afgerond:"Afgerond",gepland:"Gepland",bezig:"Bezig",geannuleerd:"Geannuleerd"};
const tabs=[["overview","Overzicht"],["players","Deelnemers"],["draw","Indelingen"],["results","Uitslagen"],["final","Finale"]];
const status=s=>statuses[s]||s||"Nog niet gestart";
const round=r=>roundNames[r?.type]||r?.type||"—";
const date=v=>v?new Date(v+"T12:00:00").toLocaleDateString("nl-NL",{day:"numeric",month:"long",year:"numeric"}):"Datum nog onbekend";
const matches=(p,q)=>String(p.name||"").toLocaleLowerCase("nl-NL").includes(q);
const completed=t=>t.status==="afgerond";
function PlayerName({p}){return <>{p.name}{p.mine&&<small> · jij</small>}</>}
function Result({p,final=false}){
 if(final)return p.position>0?<strong className="osc-public-gold">{p.position}e plaats</strong>:<>—</>;
 return p.qualified===true?<span className="osc-public-good">Door</span>:p.qualified===false?<span className="osc-public-out">Uitgeschakeld</span>:<span>Nog niet definitief</span>;
}
function Table({head,children}){return <div className="osc-public-scroll"><table><thead><tr>{head.map(h=><th key={h}>{h}</th>)}</tr></thead><tbody>{children}</tbody></table></div>}
function Stat({name,value}){return <div className="osc-public-stat"><small>{name}</small><strong>{value}</strong></div>}
function SngCard({r,t,draw=false,query=""}){
 const rows=(t.players||[]).filter(p=>matches(p,query));
 if(query&&!rows.length)return null;
 return <article className="osc-public-sng">
 <div className="osc-public-row"><h3>{t.title}</h3><span className="osc-public-status">{status(t.status)}</span></div>
 <p className="osc-public-muted">{date(t.date)} · {(t.players||[]).length} spelers</p>
 {draw||!completed(t)?<>{rows.length?<div className="osc-public-names">{rows.map(p=><div key={p.player_id} className={p.mine?"mine":""}><PlayerName p={p}/></div>)}</div>:<p>Geen spelers ingedeeld.</p>}{!draw&&<p className="osc-public-muted">De definitieve uitslag is nog niet beschikbaar.</p>}</>:
 <Table head={[r.type==="finale"?"Eindpositie":"Tafelplaats","Speler","KO’s","XP",...(r.type==="finale"?[]:["Resultaat"])]}>{rows.map(p=><tr key={p.player_id} className={p.mine?"mine":""}><td>{p.position>0?p.position+"e":"—"}</td><td><PlayerName p={p}/></td><td>{p.busts??"—"}</td><td>{p.xp==null?"—":p.xp.toLocaleString("nl-NL")+" XP"}</td>{r.type!=="finale"&&<td><Result p={p}/></td>}</tr>)}</Table>}
 </article>;
}
function RegistrationActions({userId,active,refreshing}){
 const [snapshot,setSnapshot]=useState(null),[now,setNow]=useState(Date.now());
 useEffect(()=>{
  let alive=true,loading=false;
  setSnapshot(null);
  if(!userId||!active)return;
  async function load(){
   if(loading)return;loading=true;
   try{const {data,error}=await supabase.rpc("optsch_cup_registration_state",{p_comp:"osc"});if(!alive)return;if(error)throw error;setSnapshot(data?.available?{...data,offset:Date.parse(data.server_now)-Date.now()}:null);setNow(Date.now());}
   catch{if(alive)setSnapshot(null);}finally{loading=false;}
  }
  void load();
  const poll=setInterval(load,15000),tick=setInterval(()=>setNow(Date.now()),1000);
  const onVisible=()=>{if(!document.hidden){setNow(Date.now());void load();}};
  document.addEventListener("visibilitychange",onVisible);
  return()=>{alive=false;clearInterval(poll);clearInterval(tick);document.removeEventListener("visibilitychange",onVisible);};
 },[userId,active,refreshing]);
 if(!snapshot||!active)return null;
 const serverNow=now+(snapshot.offset||0);
 const open=Boolean(snapshot.window_enabled&&snapshot.deadline&&serverNow<Date.parse(snapshot.deadline)&&(!snapshot.opens_at||serverNow>=Date.parse(snapshot.opens_at)));
 const own=(snapshot.roster||[]).some(r=>r.own&&!r.withdrawn)||(snapshot.entries||[]).some(e=>e.own&&["waiting","offered","accepted"].includes(e.status));
 const link="../inschrijven/?competitie=osc";
 if(!open&&!own&&!snapshot.manager)return null;
 return <div className="osc-public-actions" style={{marginTop:12,flexWrap:"wrap"}}>
 {open&&!own&&<button type="button" onClick={()=>location.assign(link)}>Inschrijven</button>}
 {own&&<button className="osc-public-secondary" type="button" onClick={()=>location.assign(link)}>Mijn deelname</button>}
 {snapshot.manager&&<button className="osc-public-secondary" type="button" onClick={()=>location.assign(link)}>Inschrijfbeheer</button>}
 </div>;
}
export default function PlayerOverview({data,onRefresh,refreshing,onLogout}){
 const seasons=data?.seasons||[];
 const [selected,setSelected]=useState(null),[tab,setTab]=useState("overview"),[stage,setStage]=useState("all"),[search,setSearch]=useState("");
 const idx=selected!==null&&seasons[selected]?selected:Math.max(0,seasons.findIndex(s=>s.status==="actief"));
 const season=seasons[idx],rounds=season?.rounds||[];
 const all=useMemo(()=>rounds.flatMap(r=>(r.sngs||[]).map((t,i)=>({r,t,key:r.type+"-"+i}))),[season]);
 const done=all.filter(x=>completed(x.t)),final=rounds.find(r=>r.type==="finale");
 const query=search.trim().toLocaleLowerCase("nl-NL");
 const champion=final?.sngs?.flatMap(t=>completed(t)?t.players:[]).find(p=>p.position===1);
 const today=new Intl.DateTimeFormat("sv-SE",{timeZone:"Europe/Amsterdam"}).format(new Date());
 const next=all.filter(x=>x.t.date&&x.t.date>=today&&x.t.status==="gepland").sort((a,b)=>a.t.date.localeCompare(b.t.date))[0];
 const histories=new Map();
 all.forEach(({r,t})=>{if(t.status==="geannuleerd")return;(t.players||[]).forEach(p=>{const h=histories.get(p.player_id)||[];h.push({r,t,p});histories.set(p.player_id,h)})});
 function chooseTab(t){setTab(t);setSearch("");setStage("all");requestAnimationFrame(()=>document.getElementById("osc-current-content")?.scrollIntoView({block:"start"}))}
 const selectedRounds=tab==="final"?[final].filter(Boolean):rounds.filter(r=>stage==="all"||r.type===stage);
 return <main className="osc-public">
 <section className="card osc-public-hero"><div><p className="osc-public-kicker">OPTSCH · SIT &amp; GO FOR IT!</p><h1>OSC</h1><RegistrationActions userId={data?.sessionUserId} active={season?.status==="actief"} refreshing={refreshing}/><p>Volg de deelnemers, definitieve lotingen, speeldata, kwalificaties en uitslagen van iedere editie.</p></div><img src={import.meta.env.BASE_URL+"logo.png"} alt="OSC"/></section>
 <section className="card"><div className="osc-public-row"><h2>{season?"OSC "+(season.year??season.name)+" · "+status(season.status):"OSC"}</h2><div className="osc-public-actions"><button type="button" disabled={refreshing} onClick={onRefresh}>{refreshing?"Laden…":"Vernieuwen"}</button><button type="button" className="osc-public-secondary" onClick={onLogout}>Uitloggen</button></div></div>
 {seasons.length>0&&<label className="osc-public-field">Seizoen / editie<select value={idx} onChange={e=>{setSelected(Number(e.target.value));setStage("all")}}>{seasons.map((s,i)=><option key={i} value={i}>{s.year??s.name} · {status(s.status)}</option>)}</select></label>}
 <nav className="osc-public-tabs" aria-label="OSC onderdelen">{tabs.map(([t,l])=><button key={t} type="button" aria-current={tab===t?"page":undefined} aria-pressed={tab===t} onClick={()=>chooseTab(t)}>{l}</button>)}</nav><div id="osc-current-content" style={{scrollMarginTop:16}}/>
 {!season?<p>Er zijn nog geen openbare OSC-edities.</p>:<>
 <div className="osc-public-filters">
 {["draw","results"].includes(tab)&&<label className="osc-public-field">Ronde<select value={stage} onChange={e=>setStage(e.target.value)}><option value="all">Alle rondes</option>{rounds.map(r=><option key={r.type} value={r.type}>{round(r)}</option>)}</select></label>}
 {["players","draw","results","final"].includes(tab)&&<label className="osc-public-field">Zoek een speler<input type="search" value={search} onChange={e=>setSearch(e.target.value)} placeholder="Naam"/></label>}
 </div>
 {tab==="overview"&&<>{Number(season.year)>=2027&&<details><summary>Structuur speelschema vanaf 2027</summary><Structure2027/></details>}<div className="osc-launch-grid">{[["players","Deelnemers","Bekijk spelers en hun voortgang."],["draw","Indelingen","Bekijk de lotingen en speeldagen."],["results","Uitslagen","Alle afgeronde SNG’s."],["final","Finale","Bekijk de finale en kampioen."]].map(([key,title,desc])=><button type="button" key={key} onClick={()=>chooseTab(key)}><strong>{title}</strong><span>{desc}</span><b>Open onderdeel →</b></button>)}</div>
 {champion&&<div className="osc-public-champion"><small>OSC-kampioen</small><strong><PlayerName p={champion}/></strong></div>}
 <div className="osc-public-stats"><Stat name="Deelnemers" value={season.participants.length}/><Stat name="Vastgestelde SNG’s" value={all.length}/><Stat name="Afgerond" value={done.length+" / "+all.length}/><Stat name="Verwerkte uitslagen" value={done.reduce((sum,x)=>sum+x.t.players.filter(p=>p.position>0).length,0)}/></div>
 {next&&<article className="osc-public-sng"><h3>Eerstvolgende SNG</h3><p>{next.t.title} · {date(next.t.date)}</p></article>}
 <h3>Voortgang per ronde</h3>{rounds.map(r=>{const s=r.sngs||[],a=s.filter(completed).length;return <article className="osc-public-sng" key={r.type}><div className="osc-public-row"><strong>{round(r)}</strong><span className="osc-public-status">{status(r.status)}</span></div><div className="osc-public-progress"><b style={{width:(s.length?a/s.length*100:0)+"%"}}/></div><p className="osc-public-muted">{a} van {s.length} SNG’s afgerond</p></article>})}
 </>}
 {tab==="players"&&<><h3>Deelnemers en voortgang</h3><p className="osc-public-muted">Alleen finalisten hebben een definitieve eindpositie. De overige spelers worden alfabetisch getoond.</p><Table head={["Speler","Laatste ronde","Resultaat","SNG’s","KO’s"]}>{season.participants.filter(p=>matches(p,query)).map(p=>{
 const h=(histories.get(p.id)||[]).slice().sort((a,b)=>a.r.order-b.r.order||String(a.t.date||"").localeCompare(String(b.t.date||""))),last=h.at(-1),played=h.filter(x=>completed(x.t)&&x.p.position>0);
 return <tr key={p.id} className={p.mine?"mine":""}><td><PlayerName p={p}/></td><td>{round(last?.r)}</td><td>{!last?"Ingeschreven":!completed(last.t)||!last.p.position?"Ingedeeld":<Result p={last.p} final={last.r.type==="finale"}/>}</td><td>{played.length}</td><td>{played.reduce((sum,x)=>sum+(Number(x.p.busts)||0),0)}</td></tr>
 })}</Table>{!season.participants.some(p=>matches(p,query))&&<p>Geen spelers gevonden.</p>}</>}
 {["draw","results","final"].includes(tab)&&<>{selectedRounds.length?selectedRounds.map(r=>{
 const tables=(r.sngs||[]).filter(t=>(tab!=="results"||completed(t))&&(!query||t.players.some(p=>matches(p,query))));
 return <section key={r.type}><h3>{round(r)}</h3>{tables.length?tables.map((t,i)=><SngCard key={t.title+"-"+i} r={r} t={t} draw={tab==="draw"} query={query}/>):<p className="osc-public-muted">{query?"Geen passende spelers gevonden.":tab==="results"?"Nog geen afgeronde SNG’s.":"Nog geen definitieve indeling."}</p>}</section>
 }):<p>De finale is nog niet vastgesteld.</p>}</>}
 </>}
 </section><p className="osc-public-muted">Alleen-lezen. Conceptlotingen, persoonlijke beschikbaarheid en interne beheergegevens blijven privé. Een tafelplaats is geen algemene eindklassering.</p>
 </main>
}
