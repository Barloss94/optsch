import {useState} from 'react';
import {allocateCup2027,CUP_SOURCES_2027} from '../utils/rules2027.mjs';

export function buildCupTestSources({ranking,periods,played,projectLeaders,oscWinner,oscRunner,finalWinner,finalRunner}){
 const active=ranking.filter(p=>p.playedRounds>0);
 const seasonReady=played===34;
 return CUP_SOURCES_2027.map(source=>{
  if(source.key==='ranking')return {...source,winner:seasonReady||projectLeaders?active[0]:null,runnerUp:seasonReady||projectLeaders?active[1]:null,stage:seasonReady?'Afgerond':projectLeaders&&active.length?'Prognose':'Open'};
  if(source.key==='osc')return {...source,winner:oscWinner,runnerUp:oscRunner,stage:oscWinner?'Testuitslag':'Open'};
  if(source.key==='ranking_finale')return {...source,winner:finalWinner,runnerUp:finalRunner,stage:finalWinner?'Testuitslag':'Open'};
  const p=periods.find(p=>source.key==='ranking_period_'+p.number);
  return {...source,winner:p?.complete||projectLeaders?p?.players[0]:null,runnerUp:p?.complete||projectLeaders?p?.players[1]:null,stage:p?.complete?'Afgerond':projectLeaders&&p?.players.length?'Prognose':'Open'};
 });
}
const panel={border:'1px solid #65412e',borderRadius:12,padding:16,background:'#191719',marginBottom:16};
const nm=p=>p?.displayName||p?.name||'—';
export function CupTicketSummary({sources,sourceKey,playerId,onOpen}){
 const options=allocateCup2027(sources);
 const matching=sources.filter(s=>sourceKey?s.key===sourceKey:playerId?s.winner?.id===playerId||s.runnerUp?.id===playerId:true);
 if(!matching.length)return null;
 return <section style={panel}><h3 style={{marginTop:0}}>Gevolgen voor de Supercup</h3>
 {matching.map(s=>{
  const variants=options.map(a=>a.find(x=>x.key===s.key));
  const distinct=new Set(variants.map(x=>x?.player.id||'none'));
  const a=variants[0];
  return <p key={s.key}><strong>{s.label}:</strong>{' '}{!s.winner?'Nog geen winnaar bekend':distinct.size>1?'Meerdere gelijkwaardige toewijzingen (loting nodig)':!a?'Ticket vervalt in dit scenario (2-stop)':nm(a.player)+(a.position===2?' · doorgeschoven naar nummer 2':' · winnaarsticket')} <small style={{color:'#aaa'}}>· {s.stage}</small></p>
 })}
 <p style={{color:'#aaa',fontSize:12}}>Dit is een simulatie; volgende titels of uitslagen kunnen de toewijzing wijzigen.</p>
 {onOpen&&<button type="button" onClick={onOpen}>Bekijk alle Supercup-tickets</button>}</section>
}
export default function SupercupTestView({sources,ranking,finalists,selection,setSelection,projectLeaders,setProjectLeaders}){
 const options=allocateCup2027(sources);
 const [alternative,setAlternative]=useState(0);
 const option=options[Math.min(alternative,options.length-1)]||[];
 const active=ranking.filter(p=>p.playedRounds>0);
 const select=(label,key,players,exclude)=><label style={{display:'block'}}>{label}<br/><select style={{width:'100%'}} value={players.some(p=>p.id===selection[key]&&p.id!==selection[exclude])?selection[key]:''} onChange={e=>{setAlternative(0);setSelection(prev=>({...prev,[key]:e.target.value}))}}><option value="">Nog geen uitslag</option>{players.filter(p=>p.id!==selection[exclude]).map(p=><option key={p.id} value={p.id}>{nm(p)}</option>)}</select></label>;
 const count=option.length;
 const open=sources.filter(s=>!s.winner).length;
 return <section style={panel}>
 <h2 style={{marginTop:0}}>Supercup 2027 · kwalificatiesimulatie</h2>
 <p>Maximaal zeven tickets. Rangorde: Rankingseizoen, OSC, vier gelijkwaardige Rankingperiodes, Rankingfinale. Bij dubbele kwalificatie blijft het lager gerangschikte ticket behouden; alleen nummer 2 kan doorschuiven. De periodeverdeling optimaliseert eerst het aantal unieke deelnemers, daarna de periodepunten.</p>
 <label style={{display:'block',margin:'12px 0'}}><input type="checkbox" checked={projectLeaders} onChange={e=>{setProjectLeaders(e.target.checked);setAlternative(0)}}/> Gebruik huidige koplopers als voorlopige winnaars van onafgeronde periodes en seizoen</label>
 <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(230px,1fr))',gap:12,margin:'12px 0'}}>
 {select('OSC · winnaar (fictief)','oscWinner',active,'oscRunner')}{select('OSC · nummer 2 (fictief)','oscRunner',active,'oscWinner')}
 {select('Rankingfinale · winnaar (fictief)','finalWinner',finalists,'finalRunner')}{select('Rankingfinale · nummer 2 (fictief)','finalRunner',finalists,'finalWinner')}
 </div>
 <div style={{display:'flex',gap:8,flexWrap:'wrap',marginBottom:12}}><button type="button" disabled={!active.length||!finalists.length} onClick={()=>{const first=finalists.find(p=>p.id===active[0]?.id)||finalists[0];setSelection({oscWinner:first.id,oscRunner:active.find(p=>p.id!==first.id)?.id||'',finalWinner:first.id,finalRunner:finalists.find(p=>p.id!==first.id)?.id||''});setAlternative(0)}}>Simuleer dubbele kwalificatie</button><button type="button" onClick={()=>{setSelection({});setAlternative(0)}}>Wis fictieve OSC- en finale-uitslag</button></div>
 <p style={{color:'#ffc58c',fontWeight:700}}>{count} van 7 tickets ingevuld · {open} open · {7-count-open} niet ingevuld door 2-stop</p>
 {options.length>1&&<div style={{marginBottom:12}}><p>Er zijn {options.length} gelijkwaardige toewijzingen. De officiële loting is niet gesimuleerd; bekijk de mogelijke uitkomsten.</p><label>Toewijzing <select value={Math.min(alternative,options.length-1)} onChange={e=>setAlternative(Number(e.target.value))}>{options.map((_,i)=><option key={i} value={i}>Variant {i+1}</option>)}</select></label></div>}
 <div style={{overflowX:'auto'}}><table style={{width:'100%',borderCollapse:'collapse',textAlign:'left'}}><thead><tr>{['Ticket','Winnaar','Nummer 2','Supercup-speler','Toelichting'].map(h=><th key={h} style={{padding:8}}>{h}</th>)}</tr></thead><tbody>
 {sources.map(s=>{
 const a=option.find(x=>x.key===s.key);
 const retained=s.winner&&option.find(x=>x.player.id===s.winner.id);
 const runnerRetained=s.runnerUp&&option.find(x=>x.player.id===s.runnerUp.id);
 const retainedLabel=sources.find(x=>x.key===retained?.key)?.label;
 const runnerLabel=sources.find(x=>x.key===runnerRetained?.key)?.label;
 const reason=!s.winner?'Uitslag onbekend':a?.position===1?'Winnaar behoudt ticket':a?.position===2?'Winnaar behoudt '+(retainedLabel||'ander ticket')+'; nummer 2 schuift door':!s.runnerUp?'Dubbele titel; nummer 2 ontbreekt':runnerRetained?'Nummer 2 al geplaatst via '+runnerLabel:'Niet toegewezen volgens 2-stop en periodeverdeling';
 return <tr key={s.key} style={{borderTop:'1px solid #444'}}>{[<>{s.label}<br/><small style={{color:'#aaa'}}>{s.stage}</small></>,nm(s.winner),nm(s.runnerUp),<strong style={{color:a?'#ffc58c':'#aaa'}}>{a?nm(a.player):s.winner?'Vervalt in scenario':'Open'}</strong>,reason].map((v,i)=><td key={i} style={{padding:8,verticalAlign:'top'}}>{v}</td>)}</tr>
 })}
 </tbody></table></div>
 <h3>Unieke deelnemers in dit scenario</h3><div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(150px,1fr))',gap:8}}>{option.map(a=><div key={a.key} style={{padding:12,border:'1px solid #65412e',borderRadius:8}}><strong>{nm(a.player)}</strong><br/><small>{sources.find(s=>s.key===a.key)?.label}{a.position===2?' · doorgeschoven':''}</small></div>)}</div>
 <p style={{color:'#aaa',fontSize:12}}>Alle uitslagen zijn fictief. Open of voorlopige bronnen kunnen nog andere winnaars opleveren. Er worden geen officiële Supercup-tickets uitgegeven of opgeslagen.</p>
 </section>;
}
