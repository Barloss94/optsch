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
    const {data:edition,error:editionError}=await supabase.from('supercup_editions').select('id').eq('year',year).maybeSingle();
    if(editionError)throw editionError;
    if(!edition){if(active)setRecorded({loading:false,rows:[],error:false});return;}
    const {data,error}=await supabase.from('optsch_supercup_display_qualifiers').select('qualification,player_name_snapshot,source_position').eq('edition_id',edition.id);
    if(error)throw error;
    if(active)setRecorded({loading:false,rows:data||[],error:false});
   }catch(error){if(active)setRecorded({loading:false,rows:[],error:true});}
  })();
  return ()=>{active=false;};
 },[year,enabled,ranking,periods]);
 if(!enabled)return null;
 return <SupercupImpact ranking={ranking} periods={periods} periodNumber={periodNumber} recorded={recorded}/>;
}
