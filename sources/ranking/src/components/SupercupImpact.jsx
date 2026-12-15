import {useState} from 'react';
import {allocateCup2027,CUP_SOURCES_2027} from '../utils/rules2027.mjs';

const panel={border:'1px solid #65412e',borderRadius:12,padding:16,background:'#191719',margin:'16px 0'};
const name=p=>p?.displayName||p?.public_display_name||p?.name||'—';
const pair=(key,rows=[])=>({key,winner:rows[0],runnerUp:rows[1]});
export default function SupercupImpact({ranking=[],periods=[],periodNumber=null,test=false,recorded=null}){
 const [choices,setChoices]=useState({});
 const played=ranking.filter(p=>p.playedRounds>0);
 const byId=new Map(played.map(p=>[p.id,p]));
 const extra=key=>pair(key,[byId.get(choices[key+'1']),byId.get(choices[key+'2'])]);
 const sources=[pair('ranking',played),...periods.map(p=>pair('ranking_period_'+p.number,p.players)),...(test?[extra('osc'),extra('ranking_finale')]:[])];
 const valid=sources.map(s=>s.winner?.id===s.runnerUp?.id?{...s,runnerUp:undefined}:s);
 const allocations=allocateCup2027(valid);
 const chosen=allocations[0]||[];
 const visible=CUP_SOURCES_2027.filter(s=>periodNumber==null||s.key==='ranking_period_'+periodNumber);
 const input=(key,label)=> <label key={key} style={{display:'grid',gap:4,minWidth:150}}>{label}<select value={byId.has(choices[key])?choices[key]:''} onChange={e=>setChoices(prev=>({...prev,[key]:e.target.value}))}><option value="">Nog niet bekend</option>{played.map(p=><option key={p.id} value={p.id}>{name(p)}</option>)}</select></label>;
 return <section style={panel}>
 <p className="ranking-eyebrow">Supercup 2027</p><h3 style={{marginTop:0}}>Gevolgen voor de Supercup{periodNumber?' · Periode '+periodNumber:''}</h3>
 <p style={{color:'#ccc'}}>De onderstaande prognose past de zeven tickets, rangorde en 2-stopregel toe op de huidige standen, alsof deze de einduitslagen waren. Onbesliste uitslagen kunnen de toewijzing nog wijzigen. Bij gelijke optimale toewijzingen worden alternatieven getoond; de officiële loting blijft leidend.</p>
 {test&&<><p>Simuleer ook de einduitslagen van OSC en de Rankingfinale om dubbele kwalificaties te testen.</p><div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(150px,1fr))',gap:10,marginBottom:12}}>{input('osc1','OSC · winnaar')}{input('osc2','OSC · nummer 2')}{input('ranking_finale1','Rankingfinale · winnaar')}{input('ranking_finale2','Rankingfinale · nummer 2')}</div>{['osc','ranking_finale'].some(key=>choices[key+'1']&&choices[key+'1']===choices[key+'2'])&&<p style={{color:'#ff8a80'}}>Winnaar en nummer 2 moeten verschillende spelers zijn. De dubbele invoer voor nummer 2 wordt genegeerd.</p>}</>}
 {!test&&<p style={{color:'#aaa'}}>De prognose hieronder gebruikt alleen de Rankingstand en periodestanden. OSC en de Rankingfinale worden niet verondersteld. De geregistreerde Supercup-toewijzingen staan apart vermeld.</p>}
 <div style={{overflowX:'auto'}}><table style={{width:'100%',borderCollapse:'collapse',textAlign:'left'}}><thead><tr>{['Ticket','Winnaar / koploper','Nummer 2','Verwachte toewijzing','Gevolg'].map(h=><th key={h} style={{padding:8,textAlign:'left'}}>{h}</th>)}</tr></thead><tbody>{visible.map(s=>{
 const source=valid.find(x=>x.key===s.key),entry=chosen.find(x=>x.key===s.key);
 const alternatives=[...new Set(allocations.map(a=>{const x=a.find(y=>y.key===s.key);return x?name(x.player)+' (#'+x.position+')':'Geen ticket'}))];
 const other=source?.winner&&chosen.find(x=>x.player.id===source.winner.id&&x.key!==s.key);
 let explanation=!source?.winner?'Uitslag nog onbekend':entry?.position===1?'Winnaar behoudt ticket':entry?.position===2?'Doorgeschoven naar nummer 2': 'Zou vervallen (2-stop)';
 if(other)explanation+=' · winnaar via '+(CUP_SOURCES_2027.find(x=>x.key===other.key)?.label||other.key);
 if(alternatives.length>1)explanation='Meerdere gelijkwaardige toewijzingen mogelijk';
 return <tr key={s.key} style={{borderTop:'1px solid #444'}}><td style={{padding:8}}>{s.label}</td><td style={{padding:8}}>{name(source?.winner)}</td><td style={{padding:8}}>{name(source?.runnerUp)}</td><td style={{padding:8,color:entry?'#ffc58c':'#aaa',fontWeight:600}}>{alternatives.length>1?alternatives.join(' / '):entry?name(entry.player):'—'}</td><td style={{padding:8}}>{explanation}</td></tr>
 })}</tbody></table></div>
 {periodNumber==null&&<p><strong>{chosen.length} / 7</strong> tickets ingevuld in deze prognose.</p>}
 {recorded&&<div style={{marginTop:14}}><h4>Toewijzingen op de Supercup-pagina</h4>{recorded.loading?<p>Gegevens laden…</p>:recorded.error?<p>De geregistreerde toewijzingen konden niet worden opgehaald.</p>:recorded.rows.some(r=>visible.some(s=>s.key===r.qualification))?<div style={{overflowX:'auto'}}><table style={{width:'100%',textAlign:'left'}}><thead><tr><th>Ticket</th><th>Speler</th><th>Via</th></tr></thead><tbody>{visible.filter(s=>recorded.rows.some(r=>r.qualification===s.key)).map(s=>{const r=recorded.rows.find(x=>x.qualification===s.key);return <tr key={s.key}><td>{s.label}</td><td>{r.player_name_snapshot}</td><td>{Number(r.source_position)===2?'Nummer 2':'Winnaar'}</td></tr>})}</tbody></table></div>:<p>Nog geen geregistreerde toewijzingen voor dit overzicht.</p>}</div>}
 {!test&&<a href="../supercup/?jaar=2027" style={{color:'#ffc58c'}}>Bekijk de Supercup voor de actuele officiële status</a>}
 </section>;
}
