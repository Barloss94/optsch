import { useEffect, useMemo, useState } from 'react';
import { supabase } from '../lib/supabaseClient';

export default function DelegatedResultsView({ season, rounds, players, roundResults, onSaved }) {
  const availableRounds = useMemo(() =>
    (rounds || []).filter(round =>
      round.round_type !== 'team_event' &&
      !(roundResults?.[round.round_number] || []).some(result => result.player_id) &&
      (!round.round_date || new Date(round.round_date).getTime() <= Date.now() + 86400000)
    ).sort((a,b) => a.round_number-b.round_number),
  [rounds,roundResults]);
  const [roundId,setRoundId] = useState('');
  const [count,setCount] = useState(9);
  const [positions,setPositions] = useState([]);
  const [submitting,setSubmitting] = useState(false);
  const [error,setError] = useState('');
  const [success,setSuccess] = useState('');
  const selected = availableRounds.find(round => round.id === roundId);
  const roster = useMemo(() => (players || [])
    .filter(player => player.active)
    .sort((a,b) => (a.preferred_name||a.name).localeCompare(b.preferred_name||b.name,'nl')), [players]);

  useEffect(() => {
    setRoundId(current => availableRounds.some(round => round.id === current)
      ? current : availableRounds[0]?.id || '');
  }, [availableRounds]);
  useEffect(() => {
    if (!selected) return;
    const number = Math.max(5,Math.min(90,Number(selected.player_count)||9));
    setCount(number);
    setPositions(Array.from({length:number},()=>''));
    setError('');setSuccess('');
  },[selected?.id]);
  const validCount = Number.isInteger(count) && count>=5 && count<=Math.min(90,roster.length);
  const chosen = positions.slice(0,count);
  const allFilled = chosen.length===count && chosen.every(Boolean);
  const noDuplicates = new Set(chosen).size===chosen.length;
  const canSubmit = season?.is_active && selected && validCount && allFilled && noDuplicates && !submitting;
  async function submit(event) {
    event.preventDefault();
    if (!canSubmit) return;
    if (!window.confirm('De volledige uitslag met '+count+' spelers voor Ronde '+
        selected.round_number+' definitief toevoegen? Alleen Rankingbeheer kan achteraf corrigeren.')) return;
    setSubmitting(true);setError('');setSuccess('');
    try {
      const {verifyEmailAction}=await import(/* @vite-ignore */ new URL('../email-action.js',location.href).href);
      await verifyEmailAction(supabase,'new_results',{},'Rankinguitslag invoeren.',1);
      const { data,error:rpcError } = await supabase.rpc('optsch_submit_ranking_results',{
        p_round_id:selected.id,p_ordered_player_ids:chosen
      });
      if (rpcError) throw rpcError;
      setSuccess('Uitslag van Ronde '+data.round+' opgeslagen voor '+data.players+' spelers.');
      await onSaved?.();
    } catch (reason) { setError(reason?.message||'Uitslag opslaan mislukt'); }
    finally { setSubmitting(false); }
  }
  if (!season?.is_active) return <p>Uitslagen kunnen uitsluitend in het actieve Rankingseizoen worden ingevoerd.</p>;
  return <section style={{maxWidth:760}}>
    <h2>Rankinguitslag toevoegen</h2>
    <p style={{color:'#b9b4b1',lineHeight:1.55}}>
      Deze bevoegdheid is beperkt tot het eenmalig invoeren van de volledige uitslag van een gewone voorronde.
      Je kunt geen rondes, instellingen, prijzen of reeds opgeslagen resultaten wijzigen.
    </p>
    {!availableRounds.length?<p>Er zijn geen reguliere rondes zonder uitslag beschikbaar.</p>:
    <form onSubmit={submit}>
      <label style={{display:'block',marginBottom:15}}>Kies de voorronde
        <select value={roundId} onChange={event=>setRoundId(event.target.value)}
          style={{display:'block',width:'100%',padding:11,marginTop:6,background:'#30221d',color:'white'}}>
          {availableRounds.map(round=><option key={round.id} value={round.id}>
            Ronde {round.round_number} · {round.round_date
              ? new Date(round.round_date).toLocaleDateString('nl-NL') : 'Datum onbekend'}</option>)}
        </select>
      </label>
      <label style={{display:'block',marginBottom:15}}>Aantal deelnemende spelers
        <input type="number" min="5" max={Math.min(roster.length,90)} value={count}
          onChange={event=>{
            const n=Number(event.target.value);
            setCount(n);setPositions(current=>Array.from({length:Math.max(0,Math.min(90,n||0))},(_,i)=>current[i]||''));
          }}
          disabled={Number(selected?.player_count)>0}
          style={{display:'block',padding:10,width:160,marginTop:6}}/>
      </label>
      {Number(selected?.player_count)>0&&<p style={{color:'#b9b4b1',fontSize:12}}>
        Het deelnemersaantal is al door Rankingbeheer vastgelegd.
      </p>}
      <div style={{display:'grid',gap:9}}>
        {validCount&&Array.from({length:count},(_,i)=><label key={i} style={{
          display:'flex',gap:12,alignItems:'center',flexWrap:'wrap'
        }}>
          <span style={{minWidth:52}}>#{i+1}</span>
          <select value={positions[i]||''} onChange={event=>setPositions(current=>{
            const next=[...current];next[i]=event.target.value;return next;
          })} style={{padding:11,background:'#252529',color:'white',flex:1,minWidth:160}}>
            <option value="">Selecteer speler…</option>
            {roster.filter(p=>!chosen.includes(p.id)||positions[i]===p.id)
              .map(p=><option key={p.id} value={p.id}>{p.preferred_name||p.name}</option>)}
          </select>
        </label>)}
      </div>
      {!validCount&&<p style={{color:'#ffaba4'}}>Kies 5 tot maximaal {Math.min(roster.length,90)} spelers.</p>}
      {!noDuplicates&&<p style={{color:'#ffaba4'}}>Iedere speler mag maar één keer voorkomen.</p>}
      {error&&<p role="alert" style={{color:'#ffaba4'}}>{error}</p>}
      {success&&<p role="status" style={{color:'#9de0aa'}}>{success}</p>}
      <button type="submit" disabled={!canSubmit} style={{marginTop:20,padding:'12px 18px'}}>
        {submitting?'Opslaan…':'Volledige uitslag toevoegen'}
      </button>
    </form>}
  </section>;
}
