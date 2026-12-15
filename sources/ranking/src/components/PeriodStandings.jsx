export default function PeriodStandings({periods=[],periodNumber,rounds=[],direct=false,onSelectPeriod}){
 const p=periods.find(item=>item.number===Number(periodNumber));
 if(!p)return <p>Geen periodestand beschikbaar.</p>;
 const indexes=p.rounds.map(n=>rounds.findIndex(r=>Number(r.round_number)===Number(n)));
 const finished=p.complete;
 const status=finished?'Afgerond':p.players.length?'Voorlopig':'Nog niet gestart';
 const champion=finished?p.players[0]:null;
 const fmt=n=>Number(n||0).toLocaleString('nl-NL');
 const cell={padding:'9px 10px',whiteSpace:'nowrap',textAlign:'right',borderBottom:'1px solid #444'};
 return <section style={{margin:'18px 0',padding:16,border:'1px solid #65412e',borderRadius:12,background:'#191719'}}>
 <p className="ranking-eyebrow">Ranking · Periodestand</p>
 <h2 style={{marginTop:0}}>Periode {p.number}</h2>
 {onSelectPeriod&&<nav aria-label="Kies periode" style={{display:'flex',gap:8,flexWrap:'wrap',marginBottom:16}}>{periods.map(item=><button key={item.number} type="button" aria-current={item.number===p.number?'page':undefined} style={item.number===p.number?{background:'#a35b32',color:'#fff'}:{}} onClick={()=>onSelectPeriod(item.number)}>Periode {item.number}</button>)}</nav>}
 <p style={{color:'#ccc'}}>{status} · Beste {p.best} van {p.rounds.length} resultaten · Rondes {p.rounds.join(', ')}</p>
 {champion&&<div style={{padding:14,marginBottom:16,border:'1px solid #b97044',borderRadius:10,background:'#292018'}}><small>Periodekampioen</small><h3 style={{margin:'6px 0',color:'#ffc58c'}}>{champion.displayName}</h3><span>{fmt(champion.periodPoints)} punten{direct?' · Directe finaleplaats · 2.000 bonusfiches':''}</span></div>}
 <p style={{color:'#aaa',fontSize:13}}>Alleen resultaten uit deze periode tellen mee. Bij gelijke punten gaat de speler met de minste deelnames voor, gevolgd door de meeste eerste plaatsen, tweede plaatsen, enzovoort. Bij volledige gelijkstand beslist een loting. {direct?'De periodekampioen verdient een directe finaleplaats, ook met minder dan vijf deelnames.':''}</p>
 <div style={{overflowX:'auto'}}>
 <table style={{width:'100%',borderCollapse:'collapse',textAlign:'left'}}>
 <thead><tr>{['#','Speler','Punten','Gespeeld','Meetellend',...p.rounds.map((n,i)=>'R'+n+(rounds[indexes[i]]?.double_points?' ×2':''))].map((h,i)=><th key={i} style={{...cell,textAlign:i===1?'left':'right'}}>{h}</th>)}</tr></thead>
 <tbody>{p.players.map((x,i)=>{
 const scores=indexes.map((idx,j)=>({j,d:x.roundDetails?.[idx]})).filter(v=>v.d?.hasData).sort((a,b)=>b.d.points-a.d.points||a.j-b.j);
 const counted=new Set(scores.slice(0,p.best).map(v=>v.j));
 return <tr key={x.id} style={i===0?{background:finished?'#30251b':'#242022'}:{}}>
 <td style={cell}>{i+1}</td><td style={{...cell,textAlign:'left',whiteSpace:'normal',minWidth:140}}>{x.displayName}{i===0&&finished&&<small style={{display:'block',color:'#ffc58c'}}>Periodekampioen</small>}</td><td style={{...cell,fontWeight:700,color:'#ffc58c'}}>{fmt(x.periodPoints)}</td><td style={cell}>{x.periodPlayed}</td><td style={cell}>{Math.min(p.best,x.periodPlayed)}</td>
 {indexes.map((idx,j)=>{const d=x.roundDetails?.[idx],dropped=d?.hasData&&!counted.has(j);return <td key={j} style={{...cell,...(dropped?{color:'#ff8a80',background:'rgba(244,67,54,.15)'}:{})}} title={d?.hasData?dropped?'Geschrapt in deze periode':'Meetellend in deze periode':'Geen resultaat'}>{d?.hasData?fmt(d.points):'—'}</td>})}
 </tr>})}</tbody></table>
 {!p.players.length&&<p>Nog geen uitslagen in deze periode.</p>}
 </div><p style={{fontSize:12,color:'#aaa'}}>Rood gemarkeerde resultaten tellen niet mee voor deze periodestand.</p>
 </section>;
}
