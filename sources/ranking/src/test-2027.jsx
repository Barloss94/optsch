import {createRoot} from 'react-dom/client';
import {useMemo,useState} from 'react';
import './App.css';
import RankingTable from './components/RankingTable';
import PeriodStandings from './components/PeriodStandings';
import SupercupImpact from './components/SupercupImpact';
import InfoView from './components/InfoView';
import SupercupTestView,{buildCupTestSources,CupTicketSummary} from './components/SupercupTestView';
import {buildRanking,buildPeriodRankings,buildFinalLists,buildFinalStackList} from './utils/rankingCalculations';
import {qualification2027,periodBonus2027,compareSporting,provisionalMinPlayed2027} from './utils/rules2027.mjs';

const PERIODS=[[1,2,3,4,5,6,7,8],[9,10,11,12,13,14,15,16],[17,18,19,22,23,24,25,26],[27,28,29,30,31,32,33,34]].map(rounds=>({rounds,best:6}));
const RULES={regulation_version:2027,periods:PERIODS,period_bonus_stack:2000,direct_period_finalists:true,special_multiplier:2,bonus_points:[15,12,10,8,6,4,3,2,1]};
const SEASON={year:2027,best_results_count:24,base_final_stack:20000,total_final_stack:1350000,variable_rules:RULES};
const format=n=>Number(n||0).toLocaleString('nl-NL');
const panel={border:'1px solid #65412e',borderRadius:12,padding:16,background:'#191719',marginBottom:16};
const grid={display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(150px,1fr))',gap:10};
const colors=['#ae632e','#8b5a9e','#307d84','#716039'];
const hash=(a,b)=>{let x=Math.imul(a+1,0x45d9f3b)^Math.imul(b+1,0x119de1f3);x=Math.imul(x^(x>>>16),0x45d9f3b);return (x^(x>>>16))>>>0;};
function makeData(count,played){
 const players=Array.from({length:count},(_,i)=>({id:'demo-'+i,name:i===0?'Testspeler A · 4 deelnames':i===1?'Testspeler B · titelkandidaat':'Testspeler '+String(i+1).padStart(2,'0'),active:true}));
 const results={};
 const rounds=Array.from({length:34},(_,i)=>{
  const n=i+1,period=PERIODS.findIndex(p=>p.rounds.includes(n)),end=period>=0&&PERIODS[period].rounds.at(-1)===n;
  const round={id:'round-'+n,round_number:n,round_type:'normal',double_points:end,period_end:end?period+1:null,special_slot:n===20?'before':n===21?'after':null,player_count:0};
  if(n>played)return round;
  const leader=period===0&&[1,2,3,8].includes(n)?0:period===1||period===2?1:period===3?2:null;
  let roster=players.map((p,j)=>({p,j})).filter(({j})=>j===0?[1,2,3,8].includes(n):j===1||j===2||hash(n,j)%10<8);
  roster.sort((a,b)=>Number(b.j===leader)-Number(a.j===leader)||hash(n+100,a.j)-hash(n+100,b.j));
  results[n]=roster.map(({p},i)=>({id:'result-'+n+'-'+i,player_id:p.id,position:i+1}));
  round.player_count=roster.length;return round;
 });
 return {players,rounds,roundResults:results};
}
function Table({head,rows}){return <div style={{overflowX:'auto'}}><table style={{width:'100%',borderCollapse:'collapse',textAlign:'left'}}><thead><tr>{head.map((h,i)=><th key={i} style={{padding:8,whiteSpace:'nowrap'}}>{h}</th>)}</tr></thead><tbody>{rows.map((r,i)=><tr key={i} style={{borderTop:'1px solid #3b3030'}}>{r.map((v,j)=><td key={j} style={{padding:8,whiteSpace:'nowrap'}}>{v}</td>)}</tr>)}</tbody></table></div>}
function Metric({label,value,sub}){return <div style={{...panel,marginBottom:0}}><div style={{color:'#b6b1af',fontSize:12}}>{label}</div><strong style={{fontSize:24,color:'#ffc58c'}}>{value}</strong>{sub&&<div style={{fontSize:12,color:'#bbb'}}>{sub}</div>}</div>}
function TestPage(){
 const [count,setCount]=useState(40),[played,setPlayed]=useState(34),[tab,setTab]=useState('periods'),[selected,setSelected]=useState('demo-0'),[declined,setDeclined]=useState([]);
 const [cupSelection,setCupSelection]=useState({}),[projectLeaders,setProjectLeaders]=useState(true);
 const data=useMemo(()=>makeData(count,played),[count,played]);
 const {rounds,roundResults}=data;
 const ranking=useMemo(()=>buildRanking({...data,bestResultsCount:24,rules:RULES,getRoundPlayerCount:n=>data.rounds[n-1]?.player_count||0,getRoundDoublePoints:n=>Boolean(data.rounds[n-1]?.double_points)}),[data]);
 const periods=useMemo(()=>buildPeriodRankings(ranking,rounds,roundResults,RULES),[ranking,data]);
 const champions=periods.filter(p=>p.complete&&p.players.length).map(p=>p.players[0].id);
 const minPlayed=provisionalMinPlayed2027(rounds,roundResults);
 const q=qualification2027(ranking,champions,{minPlayed});
 const lists=buildFinalLists({ranking,periodChampionIds:champions,provisionalMinPlayed:minPlayed,declinedFinalists:declined.map(player_id=>({player_id})),rules:RULES});
 const stacks=buildFinalStackList(lists.finalList,SEASON.base_final_stack,SEASON.total_final_stack,RULES);
 const active=ranking.filter(p=>p.playedRounds>0);
 const find=(rows,key)=>rows.find(p=>p.id===cupSelection[key]);
 const oscWinner=find(active,'oscWinner'),oscRunner=find(active,'oscRunner'),finalWinner=find(lists.finalList,'finalWinner'),finalRunner=find(lists.finalList,'finalRunner');
 const cupSources=buildCupTestSources({ranking,periods,played,projectLeaders,oscWinner,oscRunner:oscRunner?.id===oscWinner?.id?null:oscRunner,finalWinner,finalRunner:finalRunner?.id===finalWinner?.id?null:finalRunner});
 const openCup=()=>setTab('supercup');
 const player=ranking.find(p=>p.id===selected)||ranking[0];
 const titles=champions.filter(id=>id===player?.id).length;
 const eligible=ranking.filter(p=>p.playedRounds>=minPlayed||champions.includes(p.id)).length;
 const changePlayed=n=>{setPlayed(n);setDeclined([]);};
 const checkLow=qualification2027([{id:'regular',playedRounds:10},{id:'low',playedRounds:2},{id:'other',playedRounds:2}],['low']);
 const sample=Array.from({length:50},(_,i)=>({id:i,playedRounds:10}));
 const duplicate=qualification2027(sample,[49,49,49,49]);
 const checks=[
 ['Vier periodes van acht unieke rondes',PERIODS.length===4&&PERIODS.every(p=>p.rounds.length===8)&&new Set(PERIODS.flatMap(p=>p.rounds)).size===32],
 ['Maximaal zes resultaten per periode',periods.every(p=>p.players.every(x=>x.periodPoints===p.rounds.map(n=>x.roundDetails[n-1]).filter(x=>x.hasData).sort((a,b)=>b.points-a.points).slice(0,6).reduce((s,x)=>s+x.points,0)))],
 ['Maximaal 24 resultaten in seizoenstand',ranking.every(p=>p.roundDetails.filter(x=>x.isCounted).length===Math.min(24,p.playedRounds))],
 ['Periodekampioen met twee deelnames krijgt finaleplaats',checkLow.finalists.some(p=>p.id==='low')&&!checkLow.finalists.some(p=>p.id==='other')],
 ['Vier titels van dezelfde speler geven één finaleplaats en 8.000 bonusfiches',duplicate.finalists.filter(p=>p.id===49).length===1&&periodBonus2027(4)===8000],
 ['Vóór zomerstop minimaal één deelname; vanaf ronde na zomerstop minimaal vijf',provisionalMinPlayed2027([{round_number:20,special_slot:'before'},{round_number:21,special_slot:'after'}],{20:[{player_id:'a',position:1}]})===1&&provisionalMinPlayed2027([{round_number:21,special_slot:'after'}],{21:[{player_id:'a',position:1}]})===5],
 ['Maximaal 27 finalisten en vijf reserves',q.size<=27&&q.reserves.length<=5],
 ['Bij gelijke periodepunten gaat minste deelnames voor',compareSporting({periodPoints:100,periodPlayed:4,periodPositions:[1]},{periodPoints:100,periodPlayed:5,periodPositions:[1]},{period:true})<0],
 ['Bij gelijke seizoenpunten gaat hoogste gemiddelde voor',compareSporting({totalPoints:300,playedRounds:10,periodTitles:0,countedPositions:[]},{totalPoints:300,playedRounds:11,periodTitles:4,countedPositions:[]})<0]
 ];
 const tabs=[['periods','Ronde-indeling'],['ranking','Algemene stand'],...periods.map(p=>['period-'+p.number,'Periode '+p.number]),['player','Spelerinspectie'],['final','Finale / reserves'],['supercup','Supercup'],['rules','Spelregels'],['checks','Testresultaten']];
 return <main className="container" style={{maxWidth:1450}}>
  <header className="ranking-portal-header" style={{display:'block'}}><p className="ranking-eyebrow">OPTSCH · SEIZOEN 3 · TESTOMGEVING</p><h1>Ranking 2027</h1><p>Interactieve proefstand met fictieve spelers en uitslagen. De echte Ranking, periode- en finalehelpers berekenen dit overzicht. Er wordt niets naar Supabase geschreven.</p><a href="./" style={{color:'#ffc58c'}}>Terug naar de echte Ranking</a></header>
  <section style={panel}><h2 style={{marginTop:0}}>Testinstellingen</h2><div style={grid}><label>Unieke testspelers<br/><select value={count} onChange={e=>{setCount(Number(e.target.value));setDeclined([]);setSelected('demo-0');setCupSelection({})}}>{[20,25,40,41,50,60].map(n=><option key={n}>{n}</option>)}</select></label><label>Verwerkte voorrondes: {played} / 34<br/><input style={{width:'100%'}} type="range" min="0" max="34" value={played} onChange={e=>changePlayed(Number(e.target.value))}/></label></div><div style={{display:'flex',gap:6,flexWrap:'wrap',marginTop:12}}>{[0,1,5,7,8,16,19,20,21,26,34].map(n=><button key={n} aria-pressed={played===n} onClick={()=>changePlayed(n)}>Na ronde {n}</button>)}</div></section>
  <div style={{...grid,marginBottom:16}}><Metric label="Afgeronde periodes" value={periods.filter(p=>p.complete).length+' / 4'}/><Metric label="In aanmerking" value={eligible} sub={minPlayed===1?"Vanaf 1 deelname · voorlopig":"≥5 deelnames of periodekampioen"}/><Metric label="Finaleplaatsen (voorlopig)" value={q.size} sub="Maximaal 27"/><Metric label="Reserves" value={q.reserves.length} sub="Maximaal 5"/><Metric label="Unieke periodekampioenen" value={new Set(champions).size}/></div>
  <nav aria-label="Testonderdelen" style={{display:'flex',gap:8,flexWrap:'wrap',marginBottom:16}}>{tabs.map(([id,label])=><button key={id} type="button" aria-pressed={tab===id} style={tab===id?{background:'#a35b32',color:'#fff'}:{}} onClick={()=>setTab(id)}>{label}</button>)}</nav>
  {tab==='periods'&&<><section style={panel}><h2>Ronde-indeling conceptseizoen</h2><p style={{color:'#bbb'}}>Dit is de opgeslagen conceptindeling van 15 december 2026: 34 voorrondes, 32 binnen de periodes en twee speciale rondes (20 en 21). De huidige software markeert de vier periodeafsluitingen als dubbel. De zomerrondeformats zijn nog niet vastgesteld.</p><div style={{display:'flex',gap:5,flexWrap:'wrap'}}>{rounds.map(r=>{const p=PERIODS.findIndex(x=>x.rounds.includes(r.round_number));return <button key={r.id} onClick={()=>changePlayed(r.round_number)} title={'Ronde '+r.round_number+(r.double_points?' · dubbele punten':'')+(p<0?' · buiten periode':' · periode '+(p+1))} style={{minWidth:50,padding:8,background:p<0?'#555':colors[p],opacity:r.round_number<=played?1:.4,color:'#fff'}}>R{r.round_number}{r.double_points?' ×2':''}</button>})}</div><div style={{...grid,marginTop:14}}>{periods.map((p,i)=><div key={i} style={{borderLeft:'4px solid '+colors[i],padding:'8px 12px',background:'#222225'}}><strong>Periode {p.number}</strong><p>{p.rounds.join(', ')}</p><small>{p.rounds.filter(n=>n<=played).length}/8 gespeeld · beste 6</small><p>{p.complete?p.players[0]?.displayName||'Geen kampioen':'Nog niet definitief'}</p><button onClick={()=>setTab('period-'+p.number)}>Bekijk periodestand</button></div>)}</div></section></>}
  {tab.startsWith('period-')&&<><CupTicketSummary sources={cupSources} sourceKey={'ranking_period_'+tab.slice(7)} onOpen={openCup}/><PeriodStandings periods={periods} periodNumber={tab.slice(7)} rounds={rounds} direct onSelectPeriod={n=>setTab('period-'+n)}/></>}
  {tab==='ranking'&&<><CupTicketSummary sources={cupSources} sourceKey="ranking" onOpen={openCup}/><RankingTable provisionalMinPlayed={minPlayed} ranking={ranking} rounds={rounds} finalList={lists.finalList} declinedFinalists={declined.map(player_id=>({player_id}))} periodChampionIds={champions} reservePool={lists.reservePool} nextUp={lists.nextUp} maxFinalists={q.size} maxWaitlist={5}/></>}
  {tab==='player'&&player&&<><CupTicketSummary sources={cupSources} playerId={player.id} onOpen={openCup}/><section style={panel}><h2>Controle per speler</h2><select value={player.id} onChange={e=>setSelected(e.target.value)}>{ranking.map(p=><option key={p.id} value={p.id}>{p.displayName}</option>)}</select><div style={{...grid,margin:'12px 0'}}><Metric label="Gespeeld" value={player.playedRounds}/><Metric label="Seizoenpunten" value={format(player.totalPoints)}/><Metric label="Meetellend" value={player.roundDetails.filter(x=>x.isCounted).length}/><Metric label="Periodetitels / bonus" value={titles+' / '+format(periodBonus2027(titles))}/></div><p>{q.finalists.some(x=>x.id===player.id)?'Geplaatst voor de finale'+(titles?' via periodekampioenschap':' via algemene stand'):q.reserves.some(x=>x.id===player.id)?'Reserve':'Niet geplaatst'}</p><Table head={['Periode','Deelnames','Meetellend','Punten','Positie']} rows={periods.map(p=>{const i=p.players.findIndex(x=>x.id===player.id),x=p.players[i];return [p.number,x?.periodPlayed||0,Math.min(6,x?.periodPlayed||0),format(x?.periodPoints),i>=0?i+1:'—']})}/><h3>Alle rondes · controle schrapresultaten</h3><Table head={['Ronde','Periode','Plaats','Punten','Seizoen','Periode']} rows={rounds.map((r,i)=>{const d=player.roundDetails[i];const p=PERIODS.findIndex(p=>p.rounds.includes(r.round_number));const top=p>=0?PERIODS[p].rounds.map(n=>({n,d:player.roundDetails[n-1]})).filter(x=>x.d.hasData).sort((a,b)=>b.d.points-a.d.points||a.n-b.n).slice(0,6).some(x=>x.n===r.round_number):false;return [r.round_number+(r.double_points?' ×2':''),p<0?'Special':p+1,d.hasData?d.pos:'—',d.hasData?format(d.points):'—',d.hasData?(d.isCounted?'Ja':'Geschrapt'):'—',p<0?'Buiten periode':d.hasData?(top?'Ja':'Geschrapt'):'—']})}/></section></>}
  {tab==='final'&&<><CupTicketSummary sources={cupSources} sourceKey="ranking_finale" onOpen={openCup}/><section style={panel}><h2>Finale en reserves · simulatie</h2><p>Vier gereserveerde periodetickets, 50%-regel voor de overige spelers, afronding op een veelvoud van negen. {minPlayed===1?'Voor de zomerstop telt iedere speler met minstens één deelname mee voor de voorlopige plaatsen.':'Vanaf de tweede seizoenshelft geldt minimaal vijf deelnames via de algemene stand. Periodekampioenen zijn vrijgesteld.'} Afmeldingen zijn lokaal te simuleren.</p><p style={{color:'#bbb'}}>Startstack-instellingen uit het concept: {format(SEASON.base_final_stack)} basis en {format(SEASON.total_final_stack)} totale reguliere stack. De huidige stackhelper telt periodebonussen bovenop dit totaal; definitieve stackinstellingen zijn nog niet vastgesteld.</p><p>Actuele totale stack: <strong>{format(stacks.reduce((s,p)=>s+p.finalStack,0))}</strong> · {stacks.length} finalisten</p><button onClick={()=>setDeclined([])}>Alle afmeldingen herstellen</button><Table head={['Speler','Seizoenpunten','Deelnames','Titels','Basisstack','Periodebonus','Startstack','Actie']} rows={stacks.map(p=>[p.displayName,format(p.totalPoints),p.playedRounds,p.periodTitles||0,format(p.baseStack),format(p.periodBonusStack),format(p.finalStack),<button onClick={()=>setDeclined(a=>[...a,p.id])}>Afmelden</button>])}/><h3>Reserves</h3><Table head={['Reserve','Speler','Punten','Status']} rows={lists.reservePool.map((p,i)=>[i+1,p.displayName,format(p.totalPoints),declined.includes(p.id)?'Afgemeld':lists.finalList.some(x=>x.id===p.id)?'Doorgeschoven':lists.nextUp?.id===p.id?'Eerstvolgende':'Reserve'])}/></section></>}
  {tab==='supercup'&&<SupercupTestView sources={cupSources} ranking={ranking} finalists={lists.finalList} selection={cupSelection} setSelection={setCupSelection} projectLeaders={projectLeaders} setProjectLeaders={setProjectLeaders}/>}
  {tab==='rules'&&<InfoView season={SEASON} profile={{role:'player'}} currentPlayer={player}/>}
  {tab==='checks'&&<section style={panel}><h2>Automatische controles</h2><p>Controles op dezelfde rekenfuncties als de Ranking. De uitslagen zijn fictief; dit is geen database- of autorisatietest.</p>{checks.map(([name,ok])=><p key={name} style={{color:ok?'#8cde99':'#ff8a80'}}>{ok?'✓':'✗'} {name}</p>)}</section>}
 </main>;
}
createRoot(document.getElementById('root')).render(<TestPage/>);
