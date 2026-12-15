-- Safe result reads for approved users. Keep result positions and ITM, but no amounts for players.
-- Original tables remain the write source; view access is explicitly checked and read-only.
CREATE OR REPLACE VIEW public.optsch_ranking_round_results WITH (security_barrier=true) AS
SELECT r.id,r.season_id,r.round_id,r.round_number,r.position,r.player_id,r.player_name,r.points,
 CASE WHEN public.optsch_is_module_manager('ranking') THEN r.prize ELSE NULL END AS prize,
 r.created_at,coalesce(r.prize,0)>0 AS itm
FROM public.round_results r
WHERE public.optsch_is_approved_user() OR public.optsch_is_module_manager('ranking');
CREATE OR REPLACE VIEW public.optsch_ranking_final_results WITH (security_barrier=true) AS
SELECT r.id,r.season_id,r.position,r.player_id,r.player_name,
 CASE WHEN public.optsch_is_module_manager('ranking') THEN r.prize ELSE NULL END AS prize,
 r.created_at,coalesce(r.prize,0)>0 AS itm
FROM public.final_results r
WHERE public.optsch_is_approved_user() OR public.optsch_is_module_manager('ranking');
CREATE OR REPLACE VIEW public.optsch_ranking_team_event_players WITH (security_barrier=true) AS
SELECT r.id,r.season_id,r.round_id,r.team_id,r.tournament_id,r.player_id,r.finish_position,r.base_points,r.bonus_points,r.total_points,r.created_at,
 CASE WHEN public.optsch_is_module_manager('ranking') THEN r.prize ELSE NULL END AS prize,
 coalesce(r.prize,0)>0 AS itm
FROM public.team_event_players r
WHERE public.optsch_is_approved_user() OR public.optsch_is_module_manager('ranking');
REVOKE ALL ON public.optsch_ranking_round_results,public.optsch_ranking_final_results,public.optsch_ranking_team_event_players FROM PUBLIC,anon,authenticated;
GRANT SELECT ON public.optsch_ranking_round_results,public.optsch_ranking_final_results,public.optsch_ranking_team_event_players TO authenticated;
CREATE OR REPLACE FUNCTION public.get_my_financial_stats()
 RETURNS TABLE(total_buy_in numeric, total_winnings numeric, profit_loss numeric)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_player_id uuid;
  v_financial_stats_enabled boolean;

  v_total_buy_in numeric := 0;
  v_regular_winnings numeric := 0;
  v_team_event_winnings numeric := 0;
  v_final_winnings numeric := 0;
  v_total_winnings numeric := 0;
begin
  -- ----------------------------------------------------------
  -- Niet-ingelogde gebruikers krijgen geen gegevens.
  -- ----------------------------------------------------------

  if auth.uid() is null or not coalesce(public.optsch_is_module_manager('ranking'),false) then
    raise exception 'Not authenticated';
  end if;


  -- ----------------------------------------------------------
  -- Bepaal de gekoppelde speler en controleer de schakelaar.
  -- ----------------------------------------------------------

  select
    p.player_id,
    p.financial_stats_enabled
  into
    v_player_id,
    v_financial_stats_enabled
  from public.profiles p
  where p.id = auth.uid();


  -- ----------------------------------------------------------
  -- Geen profiel of geen gekoppelde speler:
  -- geen financiële informatie vrijgeven.
  -- ----------------------------------------------------------

  if v_player_id is null then
    raise exception 'Financial statistics unavailable';
  end if;


  -- ----------------------------------------------------------
  -- Financiële statistieken zijn alleen beschikbaar wanneer
  -- de admin ze expliciet voor dit account heeft geactiveerd.
  -- ----------------------------------------------------------

  if coalesce(v_financial_stats_enabled, false) is not true then
    raise exception 'Financial statistics unavailable';
  end if;


  -- ----------------------------------------------------------
  -- TOTALE BUY-IN
  --
  -- Alleen daadwerkelijk betaalde rondebetalingen tellen mee.
  -- ----------------------------------------------------------

  select
    coalesce(sum(rp.amount), 0)
  into
    v_total_buy_in
  from public.round_payments rp
  where rp.player_id = v_player_id
    and rp.status = 'paid';


  -- ----------------------------------------------------------
  -- REGULIERE WINSTEN
  -- ----------------------------------------------------------

  select
    coalesce(sum(rr.prize), 0)
  into
    v_regular_winnings
  from public.round_results rr
  where rr.player_id = v_player_id;


  -- ----------------------------------------------------------
  -- TEAM EVENT-WINSTEN
  --
  -- De individuele prijzen staan in team_event_players.prize.
  -- ----------------------------------------------------------

  select
    coalesce(sum(tep.prize), 0)
  into
    v_team_event_winnings
  from public.team_event_players tep
  where tep.player_id = v_player_id;


  -- ----------------------------------------------------------
  -- FINALEWINSTEN
  -- ----------------------------------------------------------

  select
    coalesce(sum(fr.prize), 0)
  into
    v_final_winnings
  from public.final_results fr
  where fr.player_id = v_player_id;


  -- ----------------------------------------------------------
  -- TOTAAL GEWONNEN
  -- ----------------------------------------------------------

  v_total_winnings :=
      v_regular_winnings
    + v_team_event_winnings
    + v_final_winnings;


  -- ----------------------------------------------------------
  -- RESULTAAT
  -- ----------------------------------------------------------

  return query
  select
    v_total_buy_in,
    v_total_winnings,
    v_total_winnings - v_total_buy_in;
end;
$function$;
CREATE OR REPLACE FUNCTION public.optsch_my_competition_history()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE me public.profiles%rowtype; person uuid; rank_ids uuid[]; osc_ids text[]; ohc_refs text[]; rank_data jsonb; osc_data jsonb; cup_data jsonb; ohc_data jsonb:='[]'; ev record; own_ids text[]; slots text[]; nxt text[]; semi_losers text[]; losses text[]; a text; b text; w text; opp text; my_id text; match_key text; depth int; i int; total int; match_rows jsonb; label text; outcome text; opponent_name text;
BEGIN
 IF auth.uid() IS NULL OR NOT public.optsch_is_approved_user() THEN RAISE EXCEPTION 'Geen toegang tot spelersprofiel' USING ERRCODE='42501';END IF;
 SELECT * INTO STRICT me FROM public.profiles WHERE id=auth.uid();
 SELECT player_id INTO person FROM public.optsch_account_players WHERE user_id=me.id;
 IF person IS NULL THEN SELECT player_id INTO person FROM public.optsch_player_sources WHERE source='ranking' AND source_player_id=me.player_id;END IF;
 SELECT coalesce(array_agg(DISTINCT id),'{}'::uuid[]) INTO rank_ids FROM (SELECT me.player_id AS id WHERE me.player_id IS NOT NULL UNION SELECT source_player_id FROM public.optsch_player_sources WHERE source='ranking' AND player_id=person) ids;
 SELECT coalesce(array_agg(DISTINCT id),'{}'::text[]) INTO osc_ids FROM (SELECT source_player_id::text AS id FROM public.optsch_player_sources WHERE source='osc' AND player_id=person UNION SELECT source_player_id FROM public.optsch_profile_links WHERE user_id=me.id AND source='osc') ids;
 SELECT coalesce(array_agg(DISTINCT id),'{}'::text[]) INTO ohc_refs FROM (SELECT source_ref AS id FROM public.optsch_external_player_sources WHERE source='ohc' AND player_id=person AND verified AND NOT private UNION SELECT source_player_id FROM public.optsch_profile_links WHERE user_id=me.id AND source='ohc') ids;
 WITH results AS (
 SELECT r.season_id,r.round_id,r.round_number,ro.round_date AS played_at,r.position,ro.player_count AS field_size,public.optsch_round_score(r.season_id,r.position,ro.player_count,ro.double_points) AS points,r.prize,coalesce(ro.double_points,false) AS double_points,'normal'::text AS kind,NULL::integer AS team_position,NULL::text AS team_name,NULL::text AS table_name
 FROM public.round_results r JOIN public.rounds ro ON ro.id=r.round_id WHERE r.player_id=ANY(rank_ids) AND r.position>0 AND coalesce(ro.round_type,'normal')<>'team_event'
 UNION ALL
 SELECT t.season_id,t.round_id,ro.round_number,ro.round_date,t.finish_position,tt.player_count,te.ranking_points,t.prize,coalesce(ro.double_points,false),'team_event',te.final_position,te.team_name,tt.name
 FROM public.team_event_players t JOIN public.rounds ro ON ro.id=t.round_id JOIN public.team_event_teams te ON te.id=t.team_id LEFT JOIN public.team_event_tournaments tt ON tt.id=t.tournament_id
 WHERE t.player_id=ANY(rank_ids) AND t.finish_position>0 AND te.final_position IS NOT NULL AND (SELECT count(*) FROM public.team_event_players x WHERE x.team_id=te.id)=2 AND NOT EXISTS(SELECT 1 FROM public.team_event_players x WHERE x.team_id=te.id AND x.finish_position IS NULL)
 )
 SELECT coalesce(jsonb_agg(jsonb_build_object('year',s.year,'name',s.name,'active',s.is_active,'best_results_count',s.best_results_count,
 'results',(SELECT coalesce(jsonb_agg(jsonb_build_object('round',r.round_number,'date',r.played_at,'position',r.position,'field_size',r.field_size,'points',r.points,'prize',CASE WHEN public.optsch_is_module_manager('ranking') AND me.financial_stats_enabled THEN r.prize ELSE NULL END,'itm',coalesce(r.prize,0)>0,'double_points',r.double_points,'kind',r.kind,'team_position',r.team_position,'team_name',r.team_name,'table_name',r.table_name) ORDER BY r.round_number DESC,r.position),'[]') FROM results r WHERE r.season_id=s.id),
 'finale',(SELECT coalesce(jsonb_agg(jsonb_build_object('position',f.position,'prize',CASE WHEN public.optsch_is_module_manager('ranking') AND me.financial_stats_enabled THEN f.prize ELSE NULL END,'itm',coalesce(f.prize,0)>0) ORDER BY f.position),'[]') FROM public.final_results f WHERE f.season_id=s.id AND f.player_id=ANY(rank_ids) AND f.position>0),
 'snapshot_position',(SELECT min(q.rank_position) FROM public.finale_qualifications q WHERE q.season_id=s.id AND q.player_id=ANY(rank_ids)),
 'linked_records',(SELECT count(*) FROM public.players p WHERE p.season_id=s.id AND p.id=ANY(rank_ids))) ORDER BY s.year DESC),'[]') INTO rank_data
 FROM public.seasons s WHERE EXISTS(SELECT 1 FROM public.players p WHERE p.season_id=s.id AND p.id=ANY(rank_ids));
 SELECT coalesce(jsonb_agg(jsonb_build_object('year',s.jaar,'name',s.naam,'status',s.status,
 'results',(SELECT coalesce(jsonb_agg(jsonb_build_object('round',sn.ronde_type,'title',sn.naam,'date',sn.datum,'position',sp.eindpositie,'field_size',(SELECT count(*) FROM osc.sng_players x WHERE x.sng_id=sn.id),'qualified',sp.geplaatst,'busts',sp.busts,'status',sn.status,'prize',CASE WHEN public.optsch_is_module_manager('osc') THEN sp.payout ELSE NULL END) ORDER BY sn.datum DESC NULLS LAST,sn.naam),'[]') FROM osc.sng_players sp JOIN osc.sngs sn ON sn.id=sp.sng_id WHERE sn.season_id=s.id AND sp.player_id::text=ANY(osc_ids))) ORDER BY s.jaar DESC NULLS LAST),'[]') INTO osc_data
 FROM osc.seasons s WHERE EXISTS(SELECT 1 FROM osc.players p WHERE p.season_id=s.id AND p.id::text=ANY(osc_ids));
 SELECT coalesce(jsonb_agg(jsonb_build_object('year',e.year,'date',CASE WHEN e.archived_at IS NOT NULL OR e.date_confirmed_at IS NOT NULL THEN e.event_date ELSE NULL END,'status',e.status,'archived',e.archived_at IS NOT NULL,'qualification',q.qualification,'qualification_label',(SELECT x->>'label' FROM jsonb_array_elements(e.qualification_sources) x WHERE x->>'key'=q.qualification),'position',q.finish_position) ORDER BY e.year DESC),'[]')
 INTO cup_data FROM public.supercup_qualifiers q JOIN public.supercup_editions e ON e.id=q.edition_id WHERE q.player_id=person OR q.player_id=ANY(rank_ids);
 FOR ev IN
 SELECT e.event_id AS source_event_id,e.event_id AS edition_id,coalesce(nullif(e.state#>>'{settings,title}',''),e.slug) AS title,e.state,false AS archived,e.updated_at AS sort_date FROM public.ohc_public_events e
 UNION ALL SELECT a.source_event_id,b.id,b.title,b.state,true,b.archived_at FROM public.ohc_archive_public b JOIN public.ohc_archives a ON a.id=b.id
 ORDER BY sort_date DESC
 LOOP
 IF jsonb_typeof(ev.state->'players') IS DISTINCT FROM 'array' THEN CONTINUE;END IF;
 SELECT array_agg(x->>'id') INTO own_ids FROM jsonb_array_elements(ev.state->'players') x WHERE ev.source_event_id::text||':'||(x->>'id')=ANY(ohc_refs);
 IF coalesce(cardinality(own_ids),0)=0 THEN CONTINUE;END IF;
 match_rows:='[]';semi_losers:='{}';
 IF jsonb_typeof(ev.state->'draw')='array' THEN
 SELECT array_agg(CASE WHEN jsonb_typeof(x.value)='string' THEN x.value#>>'{}' ELSE NULL END ORDER BY x.ordinality) INTO slots FROM jsonb_array_elements(ev.state->'draw') WITH ORDINALITY x;
 ELSE slots:='{}';END IF;
 total:=coalesce(cardinality(slots),0);depth:=0;
 WHILE coalesce(cardinality(slots),0)>=2 AND depth<10 LOOP
 nxt:='{}';losses:='{}';
 FOR i IN 0..(cardinality(slots)/2-1+CASE WHEN cardinality(slots)=2 AND total>=4 AND cardinality(semi_losers)=2 THEN 1 ELSE 0 END) LOOP
 IF cardinality(slots)=2 AND i=1 THEN a:=semi_losers[1];b:=semi_losers[2];label:='Bronsfinale';
 ELSE a:=slots[2*i+1];b:=slots[2*i+2];label:=CASE cardinality(slots) WHEN 2 THEN 'Finale' WHEN 4 THEN 'Halve finale' WHEN 8 THEN 'Kwartfinale' ELSE 'Ronde '||(depth+1) END;END IF;
 match_key:=depth||':'||i;w:=ev.state->'results'->>match_key;
 IF w IS NULL OR NOT ((a IS NOT NULL AND w=a) OR (b IS NOT NULL AND w=b)) THEN w:=NULL;END IF;
 IF depth=0 AND (a IS NULL)<>(b IS NULL) THEN w:=coalesce(a,b);END IF;
 IF a=ANY(own_ids) OR b=ANY(own_ids) THEN
 my_id:=CASE WHEN a=ANY(own_ids) THEN a ELSE b END;opp:=CASE WHEN my_id=a THEN b ELSE a END;
 outcome:=CASE WHEN depth=0 AND opp IS NULL THEN 'Vrijloting' WHEN w=my_id THEN 'Gewonnen' WHEN w IS NOT NULL THEN 'Verloren' WHEN opp IS NULL THEN 'Wacht op tegenstander' ELSE 'Nog te spelen' END;
 SELECT x->>'name' INTO opponent_name FROM jsonb_array_elements(ev.state->'players') x WHERE x->>'id'=opp LIMIT 1;
 match_rows:=match_rows||jsonb_build_array(jsonb_build_object('key',match_key,'round',label,'opponent',opponent_name,'outcome',outcome,'score',ev.state#>>ARRAY['settings','resultText',match_key],'date',ev.state#>>ARRAY['schedule',match_key,'date'],'time',ev.state#>>ARRAY['schedule',match_key,'time'],'provisional',ev.state#>ARRAY['schedule',match_key,'provisional']));
 END IF;
 IF NOT (cardinality(slots)=2 AND i=1) THEN nxt:=array_append(nxt,w);losses:=array_append(losses,CASE WHEN w IS NOT NULL AND a IS NOT NULL AND b IS NOT NULL THEN CASE WHEN w=a THEN b ELSE a END ELSE NULL END);END IF;
 END LOOP;
 IF cardinality(slots)=4 THEN semi_losers:=losses;END IF;
 slots:=nxt;depth:=depth+1;
 END LOOP;
 ohc_data:=ohc_data||jsonb_build_array(jsonb_build_object('edition',ev.edition_id,'title',ev.title,'archived',ev.archived,'status',ev.state#>>'{settings,status}','results',match_rows));
 END LOOP;
 RETURN jsonb_build_object('ranking',rank_data,'osc',osc_data,'ohc',ohc_data,'supercup',cup_data,'financial_stats_enabled',public.optsch_is_module_manager('ranking') AND coalesce(me.financial_stats_enabled,false),'osc_financial_enabled',public.optsch_is_module_manager('osc'),'linked',jsonb_build_object('ranking',cardinality(rank_ids)>0,'osc',cardinality(osc_ids)>0,'ohc',cardinality(ohc_refs)>0,'supercup',jsonb_array_length(cup_data)>0));
END
$function$;
CREATE OR REPLACE FUNCTION public.ohc_sanitize_state(p_state jsonb)
 RETURNS jsonb
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO ''
AS $function$
 select pg_catalog.jsonb_build_object(
  'players',coalesce((
   select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
    'id',p.item->>'id',
    'name',coalesce(nullif(pg_catalog.btrim(p.item->>'name'),''),'Onbekend'),
    'blocked','[]'::jsonb
   ) order by p.ordinality)
   from pg_catalog.jsonb_array_elements(coalesce(p_state->'players','[]'::jsonb))
   with ordinality as p(item,ordinality)
  ),'[]'::jsonb),
  'draw',coalesce(p_state->'draw','[]'::jsonb),
  'results',coalesce(p_state->'results','{}'::jsonb),
  'schedule',coalesce(p_state->'schedule','{}'::jsonb),
  'settings',pg_catalog.jsonb_build_object(
   'title',coalesce(p_state#>>'{settings,title}','OPTSCH HEADS-UP CUP'),
   'format','Directe knock-out',
   'status',coalesce(p_state#>>'{settings,status}','Inschrijving open'),
   'registrationClosesAt',coalesce(p_state#>'{settings,registrationClosesAt}','null'::jsonb),
   'maxPlayers',32,
   'roundDeadlines',coalesce(p_state#>'{settings,roundDeadlines}','{}'::jsonb),
   'roundWindows',coalesce(p_state#>'{settings,roundWindows}','[]'::jsonb),
   'resultText',coalesce(p_state#>'{settings,resultText}','{}'::jsonb),
   'jubileeLogoSeason',case when p_state#>>'{settings,jubileeLogoSeason}' in ('2030','2035') then p_state#>>'{settings,jubileeLogoSeason}' else null end
  )
 );
$function$;

-- Strip the previously published financial keys, without changing private OHC state.
UPDATE public.ohc_public_events SET state=state #- '{settings,buyInCents}' #- '{settings,fixedCostsCents}' #- '{settings,prizes}'
WHERE state->'settings' ?| ARRAY['buyInCents','fixedCostsCents','prizes'];
UPDATE public.ohc_archive_public SET state=state #- '{settings,buyInCents}' #- '{settings,fixedCostsCents}' #- '{settings,prizes}'
WHERE state->'settings' ?| ARRAY['buyInCents','fixedCostsCents','prizes'];
