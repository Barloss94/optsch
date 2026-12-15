import {useEffect,useState} from 'react';
import {supabase} from '../lib/supabaseClient';
import SupercupImpact from './SupercupImpact';

export default function LiveSupercupImpact({season,ranking,periods,periodNumber=null}){
 const [recorded,setRecorded]=useState({loading:true,rows:[],error:false});
 const year=Number(season?.year);
 const enabled=year===2027&&Number(season?.variable_rules?.regulation_version)===2027;
 useEffect(()=>{
  let active=true;
  if(!enabled)return;
  setRecorded({loading:true,rows:[],error:false});
  (async()=>{
   try{
    const {data:edition,error:editionError}=await supabase.from('supercup_editions').select('id,qualification_sources').eq('year',year).maybeSingle();
    if(editionError)throw editionError;
    if(!edition){if(active)setRecorded({loading:false,rows:[],error:false});return;}
    const {data,error}=await supabase.from('optsch_supercup_display_qualifiers').select('qualification,player_name_snapshot,source_position').eq('edition_id',edition.id);
    if(error)throw error;
    const sources=edition.qualification_sources||[];
    const custom=sources.some(s=>s.slots!=null)&&(sources.map(s=>s.key).join(',')!=='ranking,osc,ranking_period_1,ranking_period_2,ranking_period_3,ranking_period_4,ranking_finale'||sources.some(s=>Number(s.slots??1)!==1));
    if(active)setRecorded({loading:false,rows:data||[],error:false,custom,sources});
   }catch(error){if(active)setRecorded({loading:false,rows:[],error:true});}
  })();
  return ()=>{active=false;};
 },[year,enabled,ranking,periods]);
 if(!enabled)return null;
 if(recorded.custom){const rows=recorded.rows.filter(q=>periodNumber==null||q.qualification.split('#')[0]==='ranking_period_'+periodNumber);return <section className="card"><h3>Supercupkwalificatie</h3><p>Deze editie heeft een aangepaste verdeling van kwalificatieplaatsen. De onderstaande gegevens zijn de geregistreerde kwalificaties, geen voorspelling.</p>{rows.length?<ul>{rows.map(q=><li key={q.qualification}>{recorded.sources.find(s=>s.key===q.qualification.split('#')[0])?.label||q.qualification}: {q.player_name_snapshot}</li>)}</ul>:<p>Nog geen kwalificaties geregistreerd.</p>}<a href="../supercup/">Bekijk de actuele Supercupdeelnemers</a></section>;}
 if(recorded.loading)return <p>Supercupkwalificaties laden…</p>;
 if(recorded.error)return <p>Supercupkwalificaties konden niet worden geladen. <a href="../supercup/">Bekijk Supercup</a>.</p>;
 return <SupercupImpact ranking={ranking} periods={periods} periodNumber={periodNumber} recorded={recorded}/>;
}
