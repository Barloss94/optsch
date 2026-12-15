-- Annual OSC bye lookup. Only OSC managers can access cross-competition identities.
CREATE OR REPLACE FUNCTION public.optsch_osc_annual_byes(p_season_id uuid)
RETURNS TABLE(player_id uuid, reason text)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=''
AS $$
DECLARE y int; rs uuid; os uuid; top_ids uuid[]; winner uuid; runner uuid; extra uuid; identities uuid[];
BEGIN
 IF auth.uid() IS NULL OR NOT public.optsch_is_module_manager('osc') THEN
  RAISE EXCEPTION 'Geen OSC-beheerrechten' USING ERRCODE='42501';
 END IF;
 SELECT s.jaar INTO STRICT y FROM osc.seasons s WHERE s.id=p_season_id;
 IF y IS NULL THEN RAISE EXCEPTION 'OSC-seizoen heeft geen jaartal'; END IF;
 IF y<2027 THEN RETURN; END IF;
 SELECT s.id INTO STRICT rs FROM public.seasons s WHERE s.year=y-1 AND NOT s.is_active;
 SELECT s.id INTO STRICT os FROM osc.seasons s WHERE s.jaar=y-1 AND s.status='gearchiveerd';
 SELECT array_agg(ps.player_id ORDER BY q.rank_position) INTO top_ids
 FROM (
  SELECT w.player_id,w.rank_position FROM optsch_season_internal.rule2027_standings w
  WHERE w.season_id=rs AND w.scope=0 AND w.rank_position BETWEEN 1 AND 3
  UNION ALL
  SELECT fq.player_id,fq.rank_position FROM public.finale_qualifications fq
  WHERE fq.season_id=rs AND fq.rank_position BETWEEN 1 AND 3
  AND NOT EXISTS(SELECT 1 FROM optsch_season_internal.rule2027_standings w WHERE w.season_id=rs AND w.scope=0)
 ) q LEFT JOIN public.optsch_player_sources ps ON ps.source='ranking' AND ps.source_player_id=q.player_id;
 IF cardinality(top_ids) IS DISTINCT FROM 3 OR array_position(top_ids,NULL) IS NOT NULL
 OR (SELECT count(DISTINCT x) FROM unnest(top_ids) x)<>3 THEN
 RAISE EXCEPTION 'Definitieve Ranking-top 3 of spelerkoppelingen ontbreken voor %',y-1; END IF;
 SELECT ps.player_id INTO STRICT winner FROM osc.sngs sn JOIN osc.sng_players sp ON sp.sng_id=sn.id
 LEFT JOIN public.optsch_player_sources ps ON ps.source='osc' AND ps.source_player_id=sp.player_id
 WHERE sn.season_id=os AND sn.ronde_type='finale' AND sn.status='afgerond' AND sp.eindpositie=1;
 IF winner IS NULL THEN RAISE EXCEPTION 'OSC-winnaar heeft geen centrale spelerkoppeling'; END IF;
 IF winner=ANY(top_ids) THEN
  SELECT ps.player_id INTO STRICT runner FROM osc.sngs sn JOIN osc.sng_players sp ON sp.sng_id=sn.id
  LEFT JOIN public.optsch_player_sources ps ON ps.source='osc' AND ps.source_player_id=sp.player_id
  WHERE sn.season_id=os AND sn.ronde_type='finale' AND sn.status='afgerond' AND sp.eindpositie=2;
  IF runner IS NULL OR runner=winner THEN RAISE EXCEPTION 'OSC nummer 2 ontbreekt of is ongeldig'; END IF;
  -- 2-stop: if OSC runner-up already has a Ranking bye, no further rollover.
  IF runner=ANY(top_ids) THEN extra:=NULL; ELSE extra:=runner; END IF;
 ELSE extra:=winner; END IF;
 identities:=CASE WHEN extra IS NULL THEN top_ids ELSE array_append(top_ids,extra) END;
 IF EXISTS(SELECT 1 FROM osc.players p JOIN public.optsch_player_sources ps ON ps.source='osc' AND ps.source_player_id=p.id
 WHERE p.season_id=p_season_id AND lower(p.status)='actief' AND ps.player_id=ANY(identities)
 GROUP BY ps.player_id HAVING count(*)>1) THEN RAISE EXCEPTION 'Dubbele actieve OSC-spelerkoppeling'; END IF;
 IF EXISTS(SELECT 1 FROM osc.players p WHERE p.season_id=p_season_id AND lower(p.status)='actief'
 AND NOT EXISTS(SELECT 1 FROM public.optsch_player_sources ps WHERE ps.source='osc' AND ps.source_player_id=p.id))
 THEN RAISE EXCEPTION 'Niet alle actieve OSC-spelers zijn centraal gekoppeld'; END IF;
 RETURN QUERY SELECT p.id, CASE array_position(identities,ps.player_id)
 WHEN 1 THEN 'ranking_1' WHEN 2 THEN 'ranking_2' WHEN 3 THEN 'ranking_3'
 ELSE CASE WHEN winner=ANY(top_ids) THEN 'osc_runner_up' ELSE 'osc_winner' END END
 FROM osc.players p JOIN public.optsch_player_sources ps ON ps.source='osc' AND ps.source_player_id=p.id
 WHERE p.season_id=p_season_id AND lower(p.status)='actief' AND ps.player_id=ANY(identities);
END $$;
REVOKE ALL ON FUNCTION public.optsch_osc_annual_byes(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.optsch_osc_annual_byes(uuid) TO authenticated;
