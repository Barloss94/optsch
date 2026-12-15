
CREATE FUNCTION optsch_cup_dates.base_source(k text) RETURNS text LANGUAGE sql IMMUTABLE SET search_path='' AS $$
 SELECT split_part(k,'#',1)
$$;
CREATE FUNCTION optsch_cup_dates.custom_layout(v jsonb) RETURNS boolean LANGUAGE sql IMMUTABLE SET search_path='' AS $$
 SELECT optsch_cup_dates.funding_configured(v) AND ((SELECT jsonb_agg(x->'key' ORDER BY o) FROM jsonb_array_elements(v) WITH ORDINALITY a(x,o)) IS DISTINCT FROM '["ranking","osc","ranking_period_1","ranking_period_2","ranking_period_3","ranking_period_4","ranking_finale"]'::jsonb OR EXISTS(SELECT 1 FROM jsonb_array_elements(v) x WHERE coalesce((x->>'slots')::int,1)<>1))
$$;
-- For modified layouts: top N qualify directly, at most one next-place reserve (N+1).
-- Direct players retain the lowest-ranked source; period sources are equal.
CREATE FUNCTION optsch_cup_dates.configured_options(p_pool jsonb,p_sources jsonb) RETURNS jsonb
LANGUAGE plpgsql IMMUTABLE SET search_path='' AS $$
DECLARE fixed jsonb; direct_ids uuid[]; period_priority int; assignment record; src record; r record; initial jsonb; combo jsonb; picked uuid[]; used uuid[]; mask int; i int; pcount int; pc int; pts numeric; sport numeric[]; best_count int:=-1; best_pts numeric:=-1; best_sport numeric[]:='{}'; options jsonb:='[]'; winner jsonb; k text; valid boolean; post_src record; pre_picked uuid[]; period_sources jsonb;
BEGIN
 SELECT min(o)::int INTO period_priority FROM jsonb_array_elements(p_sources) WITH ORDINALITY a(x,o) WHERE x->>'key' LIKE 'ranking_period_%';
 SELECT coalesce(jsonb_agg(x ORDER BY o),'[]'::jsonb) INTO period_sources FROM jsonb_array_elements(p_sources) WITH ORDINALITY a(x,o) WHERE x->>'key' LIKE 'ranking_period_%';
 pc:=jsonb_array_length(period_sources);
 SELECT coalesce(array_agg(DISTINCT p.player_id),'{}') INTO direct_ids FROM jsonb_to_recordset(p_pool) p(qualification text,player_id uuid,source_position int) JOIN jsonb_array_elements(p_sources) s ON s->>'key'=p.qualification WHERE p.player_id IS NOT NULL AND p.source_position BETWEEN 1 AND (s->>'slots')::int;
 FOR assignment IN
 WITH RECURSIVE sources AS (
 SELECT x->>'key' k,(x->>'slots')::int n,CASE WHEN x->>'key' LIKE 'ranking_period_%' THEN period_priority ELSE o::int END priority
 FROM jsonb_array_elements(p_sources) WITH ORDINALITY a(x,o)
 ), direct AS (
 SELECT p.*,s.priority FROM jsonb_to_recordset(p_pool) p(qualification text,player_id uuid,player_name text,source_season_id uuid,source_position int) JOIN sources s ON s.k=p.qualification WHERE p.player_id IS NOT NULL AND p.source_position BETWEEN 1 AND s.n
 ), eligible AS (
 SELECT d.* FROM direct d WHERE d.priority=(SELECT max(d2.priority) FROM direct d2 WHERE d2.player_id=d.player_id)
 ), nonperiod AS (SELECT coalesce(jsonb_agg(to_jsonb(d)-'priority' ORDER BY d.qualification,d.source_position),'[]') a FROM eligible d WHERE d.qualification NOT LIKE 'ranking_period_%'),
 period_players AS (SELECT player_id,row_number() OVER(ORDER BY player_id) seq FROM (SELECT DISTINCT player_id FROM eligible WHERE qualification LIKE 'ranking_period_%') a),
 rec(seq,a) AS (
 SELECT 0::bigint,n.a FROM nonperiod n
 UNION ALL
 SELECT r.seq+1,r.a||jsonb_build_array(to_jsonb(d)-'priority') FROM rec r JOIN period_players pp ON pp.seq=r.seq+1 JOIN eligible d ON d.player_id=pp.player_id AND d.qualification LIKE 'ranking_period_%'
 )
 SELECT a FROM rec WHERE seq=(SELECT count(*) FROM period_players)
 LOOP
 initial:=assignment.a; SELECT coalesce(array_agg((x->>'player_id')::uuid),'{}') INTO pre_picked FROM jsonb_array_elements(initial) x;
 -- Non-period reserves above the period group have precedence.
 FOR src IN SELECT x->>'key' k,(x->>'slots')::int n FROM jsonb_array_elements(p_sources) WITH ORDINALITY a(x,o) WHERE x->>'key' NOT LIKE 'ranking_period_%' AND (period_priority IS NULL OR o<period_priority) ORDER BY o LOOP
 IF (SELECT count(*) FROM jsonb_array_elements(initial) x WHERE x->>'qualification'=src.k)<src.n THEN
 SELECT p.* INTO r FROM jsonb_to_recordset(p_pool) p(qualification text,player_id uuid,player_name text,source_season_id uuid,source_position int) WHERE p.qualification=src.k AND p.source_position=src.n+1 AND p.player_id IS NOT NULL AND NOT(p.player_id=ANY(direct_ids)) AND NOT(p.player_id=ANY(pre_picked)) LIMIT 1;
 IF FOUND THEN initial:=initial||jsonb_build_array(to_jsonb(r)); pre_picked:=array_append(pre_picked,r.player_id); END IF;
 END IF;
 END LOOP;
 -- Enumerate the four equal-priority period reserve choices; maximize occupied slots,
 -- then compare total period points and sporting tiebreakers.
 FOR mask IN 0..((1<<pc)-1) LOOP
 combo:=initial; used:=pre_picked; valid:=true; pts:=0; sport:='{}';
 FOR i IN 0..pc-1 LOOP
 IF (mask & (1<<i))=0 THEN CONTINUE; END IF;
 k:=period_sources->i->>'key';
 IF (SELECT count(*) FROM jsonb_array_elements(combo) x WHERE x->>'qualification'=k)>=(period_sources->i->>'slots')::int THEN valid:=false; EXIT; END IF;
 SELECT p.* INTO r FROM jsonb_to_recordset(p_pool) p(qualification text,player_id uuid,player_name text,source_season_id uuid,source_position int,points numeric,sport_key numeric[]) WHERE p.qualification=k AND p.source_position=(period_sources->i->>'slots')::int+1 AND p.player_id IS NOT NULL AND NOT(p.player_id=ANY(direct_ids)) AND NOT(p.player_id=ANY(used)) LIMIT 1;
 IF NOT FOUND THEN valid:=false; EXIT; END IF;
 combo:=combo||jsonb_build_array(to_jsonb(r)-'points'-'sport_key'); used:=array_append(used,r.player_id);
 END LOOP;
 IF NOT valid THEN CONTINUE; END IF;
 SELECT count(*)::int INTO pcount FROM jsonb_array_elements(combo) x WHERE x->>'qualification' LIKE 'ranking_period_%';
 SELECT coalesce(sum(p.points),0) INTO pts FROM jsonb_array_elements(combo) x JOIN jsonb_to_recordset(p_pool) p(qualification text,player_id uuid,source_position int,points numeric) ON p.qualification=x->>'qualification' AND p.player_id=(x->>'player_id')::uuid JOIN jsonb_array_elements(period_sources) s ON s->>'key'=p.qualification WHERE p.source_position=(s->>'slots')::int+1;
 SELECT coalesce(array_agg(z.value ORDER BY t.sk DESC,z.ord),'{}') INTO sport FROM (SELECT p.sport_key sk FROM jsonb_array_elements(combo) x JOIN jsonb_to_recordset(p_pool) p(qualification text,player_id uuid,source_position int,sport_key numeric[]) ON p.qualification=x->>'qualification' AND p.player_id=(x->>'player_id')::uuid JOIN jsonb_array_elements(period_sources) s ON s->>'key'=p.qualification WHERE p.source_position=(s->>'slots')::int+1) t CROSS JOIN LATERAL unnest(t.sk) WITH ORDINALITY z(value,ord);
 IF (pcount,pts,sport)<(best_count,best_pts,best_sport) THEN CONTINUE; END IF;
 -- Reserves below the period group may only use players still unassigned.
 FOR src IN SELECT x->>'key' k,(x->>'slots')::int n FROM jsonb_array_elements(p_sources) WITH ORDINALITY a(x,o) WHERE x->>'key' NOT LIKE 'ranking_period_%' AND period_priority IS NOT NULL AND o>period_priority ORDER BY o LOOP
 IF (SELECT count(*) FROM jsonb_array_elements(combo) x WHERE x->>'qualification'=src.k)<src.n THEN
 SELECT p.* INTO r FROM jsonb_to_recordset(p_pool) p(qualification text,player_id uuid,player_name text,source_season_id uuid,source_position int) WHERE p.qualification=src.k AND p.source_position=src.n+1 AND p.player_id IS NOT NULL AND NOT(p.player_id=ANY(direct_ids)) AND NOT(p.player_id=ANY(used)) LIMIT 1;
 IF FOUND THEN combo:=combo||jsonb_build_array(to_jsonb(r)); used:=array_append(used,r.player_id); END IF;
 END IF;
 END LOOP;
 SELECT coalesce(jsonb_agg(jsonb_set(x,'{qualification}',to_jsonb(k0||CASE WHEN seq=1 THEN '' ELSE '#'||seq END)) ORDER BY k0,seq),'[]') INTO winner FROM (
 SELECT x,x->>'qualification' k0,row_number() OVER(PARTITION BY x->>'qualification' ORDER BY (x->>'source_position')::int,x->>'player_id') seq FROM jsonb_array_elements(combo) x
 ) t;
 IF (pcount,pts,sport)>(best_count,best_pts,best_sport) THEN best_count:=pcount;best_pts:=pts;best_sport:=sport;options:=jsonb_build_array(winner);
 ELSIF NOT options @> jsonb_build_array(winner) THEN options:=options||jsonb_build_array(winner); END IF;
 END LOOP;
 END LOOP;
 RETURN options;
END $$;
CREATE FUNCTION optsch_cup_dates.allocate_configured(p_edition uuid) RETURNS jsonb LANGUAGE plpgsql SET search_path='' AS $$
DECLARE v jsonb; p jsonb; options jsonb; choices text[]; result text[]; answer jsonb; ready boolean;
BEGIN
 SELECT qualification_sources INTO STRICT v FROM public.supercup_editions WHERE id=p_edition;
 SELECT coalesce(jsonb_agg(to_jsonb(x)||jsonb_build_object('points',s.points,'sport_key',s.sport_key)),'[]') INTO p
 FROM optsch_cup_dates.full_pool(p_edition) x
 JOIN jsonb_array_elements(v) a ON a->>'key'=x.qualification AND x.source_position<=coalesce((a->>'slots')::int,1)+1
 LEFT JOIN public.optsch_player_sources ps ON x.qualification LIKE 'ranking_period_%' AND ps.source='ranking' AND ps.player_id=x.player_id
 LEFT JOIN optsch_season_internal.rule2027_standings s ON s.season_id=x.source_season_id AND s.player_id=ps.source_player_id AND s.scope=CASE WHEN x.qualification LIKE 'ranking_period_%' THEN right(x.qualification,1)::int ELSE -1 END;
 options:=optsch_cup_dates.configured_options(p,v);
 SELECT array_agg(DISTINCT x::text ORDER BY x::text) INTO choices FROM jsonb_array_elements(options) x;
 IF cardinality(choices) IS NULL THEN RETURN '[]'::jsonb; END IF;
 ready:=optsch_cup_dates.rule2027_ready(p_edition);
 IF ready THEN
  result:=optsch_season_internal.rule2027_draw(p_edition,'supercup-configured',encode(extensions.digest(jsonb_build_array(v,choices)::text,'sha256'),'hex'),choices);
 ELSE result:=choices; END IF;
 answer:=result[1]::jsonb;
 IF ready THEN
 INSERT INTO optsch_cup_dates.rule2027_final_assignments(edition_id,assignments) VALUES(p_edition,answer) ON CONFLICT(edition_id) DO NOTHING;
 SELECT assignments INTO answer FROM optsch_cup_dates.rule2027_final_assignments WHERE edition_id=p_edition;
 END IF;
 RETURN answer;
END $$;

CREATE OR REPLACE FUNCTION optsch_cup_dates.qualification_pool(p_edition_id uuid)
 RETURNS TABLE(qualification text, player_id uuid, player_name text, source_season_id uuid, source_position integer)
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
 WITH edition AS (SELECT year FROM public.supercup_editions WHERE id=p_edition_id),
 rank_season AS (SELECT s.* FROM public.seasons s JOIN edition e ON e.year=s.year),
 osc_season AS (SELECT s.* FROM osc.seasons s JOIN edition e ON e.year=s.jaar),
 rank_ready AS (
 SELECT s.* FROM rank_season s
 WHERE NOT (s.year=2027 AND coalesce(s.variable_rules->>'regulation_version','')='2027') AND EXISTS(SELECT 1 FROM public.finale_qualifications fq WHERE fq.season_id=s.id AND fq.rank_position=1)
 AND EXISTS(SELECT 1 FROM public.tournament_schedule ts WHERE ts.season_id=s.id AND ts.round_number IS NOT NULL)
 AND NOT EXISTS(SELECT 1 FROM public.tournament_schedule ts LEFT JOIN public.rounds r ON r.season_id=s.id AND r.round_number=ts.round_number
 WHERE ts.season_id=s.id AND ts.round_number IS NOT NULL AND (r.id IS NULL OR coalesce(r.player_count,0)<=0 OR
 (r.round_type='team_event' AND ((SELECT count(*) FROM public.team_event_players t WHERE t.round_id=r.id AND t.finish_position>0)<>r.player_count OR NOT EXISTS(SELECT 1 FROM public.team_event_teams t WHERE t.round_id=r.id) OR EXISTS(SELECT 1 FROM public.team_event_teams t WHERE t.round_id=r.id AND t.final_position IS NULL))) OR
 (r.round_type<>'team_event' AND (SELECT count(*) FROM public.round_results rr WHERE rr.round_id=r.id AND rr.player_id IS NOT NULL AND rr.position>0)<>r.player_count)))
 ), round_points AS (
 SELECT rr.season_id,rr.player_id,rr.round_number,public.optsch_round_score(rr.season_id,rr.position,r.player_count,r.double_points) points
 FROM public.round_results rr JOIN public.rounds r ON r.id=rr.round_id JOIN rank_ready s ON s.id=rr.season_id
 WHERE rr.player_id IS NOT NULL AND r.round_type<>'team_event'
 UNION ALL
 SELECT t.season_id,t.player_id,r.round_number,coalesce(te.ranking_points,0)::int
 FROM public.team_event_players t JOIN public.team_event_teams te ON te.id=t.team_id JOIN public.rounds r ON r.id=t.round_id JOIN rank_ready s ON s.id=t.season_id
 WHERE r.round_type='team_event' AND t.finish_position IS NOT NULL AND te.final_position IS NOT NULL AND
 (SELECT count(*) FROM public.team_event_players m WHERE m.team_id=te.id AND m.finish_position IS NOT NULL)=2
 ), scored AS (
 SELECT rp.*,row_number() OVER(PARTITION BY rp.season_id,rp.player_id ORDER BY points DESC,round_number) score_rank FROM round_points rp
 ), totals AS (
 SELECT a.season_id,a.player_id,sum(a.points) FILTER(WHERE a.score_rank<=s.best_results_count) total_points,count(*) played,coalesce(p.preferred_name,p.name,'') display_name
 FROM scored a JOIN rank_ready s ON s.id=a.season_id JOIN public.players p ON p.id=a.player_id
 GROUP BY a.season_id,a.player_id,p.preferred_name,p.name
 ), full_rank AS (
 SELECT t.*,row_number() OVER(PARTITION BY season_id ORDER BY total_points DESC,played,display_name,player_id)::int position FROM totals t
 ), rank_places AS (
 SELECT 'ranking'::text kind,fr.player_id source_id,fr.season_id,'ranking'::text source,coalesce(fq.rank_position,fr.position)::int position
 FROM full_rank fr LEFT JOIN public.finale_qualifications fq ON fq.season_id=fr.season_id AND fq.player_id=fr.player_id
 ), finale_places AS (
 SELECT 'ranking_finale'::text kind,r.player_id source_id,s.id season_id,'ranking'::text source,r.position::int position
 FROM rank_season s JOIN public.final_results r ON r.season_id=s.id AND r.position>0 AND r.player_id IS NOT NULL
 WHERE EXISTS(SELECT 1 FROM public.final_results w WHERE w.season_id=s.id AND w.position=1 AND w.player_id IS NOT NULL)
 ), osc_places AS (
 SELECT 'osc'::text kind,sp.player_id source_id,s.id season_id,'osc'::text source,sp.eindpositie::int position
 FROM osc_season s JOIN osc.sngs sn ON sn.season_id=s.id AND sn.ronde_type='finale' AND sn.status='afgerond'
 JOIN osc.sng_players sp ON sp.sng_id=sn.id AND sp.eindpositie>0
 WHERE EXISTS(SELECT 1 FROM osc.sng_players w WHERE w.sng_id=sn.id AND w.eindpositie=1)
 ), new_rank_places AS (
 SELECT CASE WHEN w.scope=0 THEN 'ranking' ELSE 'ranking_period_'||w.scope END kind,w.player_id source_id,s.id season_id,'ranking'::text source,w.rank_position position
 FROM rank_season s JOIN optsch_season_internal.rule2027_standings w ON w.season_id=s.id
 WHERE s.year=2027 AND s.variable_rules->>'regulation_version'='2027'
 ), candidates AS (SELECT * FROM rank_places UNION ALL SELECT * FROM new_rank_places UNION ALL SELECT * FROM finale_places UNION ALL SELECT * FROM osc_places)
 SELECT DISTINCT c.kind,p.id,p.display_name,c.season_id,c.position FROM candidates c
 LEFT JOIN public.optsch_player_sources ps ON ps.source=c.source AND ps.source_player_id=c.source_id
 LEFT JOIN public.optsch_players p ON p.id=ps.player_id
$function$
;
CREATE OR REPLACE FUNCTION optsch_cup_dates.rule2027_ready(p_edition uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
 SELECT optsch_cup_dates.is_2027(p_edition)
 AND EXISTS(SELECT 1 FROM public.supercup_editions e WHERE e.id=p_edition AND NOT EXISTS(
 SELECT 1 FROM jsonb_array_elements(e.qualification_sources) s WHERE NOT EXISTS(SELECT 1 FROM optsch_cup_dates.full_pool(p_edition) p WHERE p.qualification=s->>'key' AND p.source_position=1 AND p.player_id IS NOT NULL)
 OR EXISTS(SELECT 1 FROM optsch_cup_dates.full_pool(p_edition) p WHERE p.qualification=s->>'key' AND p.source_position<=coalesce((s->>'slots')::int,1)+1 AND p.player_id IS NULL)
 OR (NOT optsch_cup_dates.custom_layout(e.qualification_sources) AND NOT EXISTS(SELECT 1 FROM optsch_cup_dates.full_pool(p_edition) p WHERE p.qualification=s->>'key' AND p.source_position=2 AND p.player_id IS NOT NULL))
 ))
 AND EXISTS(SELECT 1 FROM public.supercup_editions e JOIN public.seasons s ON s.year=e.year WHERE e.id=p_edition
 AND (SELECT count(*) FROM public.final_results r WHERE r.season_id=s.id AND r.position>0 AND r.player_id IS NOT NULL)=(SELECT count(*) FROM public.finale_current_finalists(s.id,NULL))
 AND (SELECT count(*) FROM public.final_results r WHERE r.season_id=s.id AND r.position>0 AND r.player_id IS NOT NULL)>=2)
$function$
;
CREATE OR REPLACE FUNCTION optsch_cup_dates.rule2027_allocate(p_edition uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
DECLARE pool jsonb; fixed jsonb:='[]'; best_options text[]:='{}'; champion_ids uuid[]; picked_fixed uuid[]:='{}'; required_ids uuid[]; used uuid[];
 k text; w record; r record; row_data record; choice int; code int; digits int; i int; valid boolean; combo jsonb;
 score_count int; score_points bigint; score_sport numeric[]; best_count int:=-1; best_points bigint:=-1; best_sport numeric[]:='{}'; max_key int;
 answer jsonb; result text[]; ready boolean;
BEGIN
 IF EXISTS(SELECT 1 FROM public.supercup_editions e WHERE e.id=p_edition AND optsch_cup_dates.custom_layout(e.qualification_sources)) THEN RETURN optsch_cup_dates.allocate_configured(p_edition); END IF;
 SELECT coalesce(jsonb_agg(to_jsonb(p)),'[]'::jsonb) INTO pool FROM optsch_cup_dates.full_pool(p_edition) p WHERE p.source_position IN(1,2);
 SELECT coalesce(array_agg(DISTINCT x.player_id),'{}'::uuid[]) INTO champion_ids
 FROM jsonb_to_recordset(pool) AS x(qualification text,player_id uuid,source_position int) WHERE x.source_position=1 AND x.player_id IS NOT NULL;
 SELECT coalesce(array_agg(DISTINCT x.player_id),'{}'::uuid[]) INTO required_ids
 FROM jsonb_to_recordset(pool) AS x(qualification text,player_id uuid,source_position int)
 WHERE x.source_position=1 AND x.player_id IS NOT NULL AND x.qualification LIKE 'ranking_period_%'
 AND NOT EXISTS(SELECT 1 FROM jsonb_to_recordset(pool) AS z(qualification text,player_id uuid,source_position int) WHERE z.qualification='ranking_finale' AND z.source_position=1 AND z.player_id=x.player_id);
 -- The finale champion always retains their ticket. Ranking and OSC runners-up are handled in that order.
 FOREACH k IN ARRAY ARRAY['ranking','osc','ranking_finale'] LOOP
  SELECT * INTO w FROM jsonb_to_recordset(pool) AS x(qualification text,player_id uuid,player_name text,source_season_id uuid,source_position int) WHERE x.qualification=k AND x.source_position=1;
  IF NOT FOUND OR w.player_id IS NULL THEN CONTINUE;END IF;
  IF k='ranking_finale' OR NOT EXISTS(
   SELECT 1 FROM jsonb_to_recordset(pool) AS x(qualification text,player_id uuid,source_position int)
   WHERE x.source_position=1 AND x.player_id=w.player_id AND
   (x.qualification='ranking_finale' OR x.qualification LIKE 'ranking_period_%' OR (k='ranking' AND x.qualification='osc'))
  ) THEN
   fixed:=fixed||jsonb_build_array(to_jsonb(w));picked_fixed:=array_append(picked_fixed,w.player_id);
  ELSE
   SELECT * INTO r FROM jsonb_to_recordset(pool) AS x(qualification text,player_id uuid,player_name text,source_season_id uuid,source_position int) WHERE x.qualification=k AND x.source_position=2;
   IF FOUND AND r.player_id IS NOT NULL AND NOT(r.player_id=ANY(champion_ids)) AND NOT(r.player_id=ANY(picked_fixed)) THEN fixed:=fixed||jsonb_build_array(to_jsonb(r));picked_fixed:=array_append(picked_fixed,r.player_id);END IF;
  END IF;
 END LOOP;
 SELECT coalesce(max(cardinality(s.sport_key)),3) INTO max_key FROM optsch_season_internal.rule2027_standings s JOIN public.seasons sn ON sn.id=s.season_id JOIN public.supercup_editions e ON e.year=sn.year WHERE e.id=p_edition AND s.scope>0;
 FOR code IN 0..80 LOOP
  combo:='[]';used:=picked_fixed;valid:=true;digits:=code;score_count:=0;score_points:=0;
  FOR i IN 1..4 LOOP
   k:='ranking_period_'||i;choice:=digits%3;digits:=digits/3;
   IF choice=0 THEN CONTINUE; END IF;
   SELECT * INTO w FROM jsonb_to_recordset(pool) AS x(qualification text,player_id uuid,source_position int) WHERE x.qualification=k AND x.source_position=1;
   IF NOT FOUND OR w.player_id IS NULL THEN valid:=false;EXIT;END IF;
   SELECT * INTO r FROM jsonb_to_recordset(pool) AS x(qualification text,player_id uuid,player_name text,source_season_id uuid,source_position int) WHERE x.qualification=k AND x.source_position=choice;
   IF NOT FOUND OR r.player_id IS NULL OR r.player_id=ANY(used) OR (choice=1 AND NOT(r.player_id=ANY(required_ids))) OR (choice=2 AND r.player_id=ANY(champion_ids)) THEN valid:=false;EXIT;END IF;
   combo:=combo||jsonb_build_array(to_jsonb(r));used:=array_append(used,r.player_id);score_count:=score_count+1;
  END LOOP;
  IF NOT valid OR NOT(required_ids <@ used) THEN CONTINUE;END IF;
  SELECT coalesce(sum(s.points),0) INTO score_points FROM jsonb_to_recordset(combo) x(qualification text,player_id uuid,source_season_id uuid,source_position int)
  JOIN public.optsch_player_sources ps ON ps.source='ranking' AND ps.player_id=x.player_id
  JOIN optsch_season_internal.rule2027_standings s ON s.player_id=ps.source_player_id AND s.season_id=x.source_season_id AND s.scope=right(x.qualification,1)::int
  WHERE x.source_position=2;
  SELECT coalesce(array_agg(v.value ORDER BY a.sk DESC,v.ord),'{}'::numeric[]) INTO score_sport
  FROM (SELECT s.sport_key||array_fill(0::numeric,ARRAY[greatest(0,max_key-cardinality(s.sport_key))]) sk
  FROM jsonb_to_recordset(combo) x(qualification text,player_id uuid,source_season_id uuid,source_position int)
  JOIN public.optsch_player_sources ps ON ps.source='ranking' AND ps.player_id=x.player_id
  JOIN optsch_season_internal.rule2027_standings s ON s.player_id=ps.source_player_id AND s.season_id=x.source_season_id AND s.scope=right(x.qualification,1)::int
  WHERE x.source_position=2) a CROSS JOIN LATERAL unnest(a.sk) WITH ORDINALITY v(value,ord);
  IF (score_count,score_points,score_sport)>(best_count,best_points,best_sport) THEN
   best_count:=score_count;best_points:=score_points;best_sport:=score_sport;best_options:=ARRAY[combo::text];
  ELSIF (score_count,score_points,score_sport)=(best_count,best_points,best_sport) THEN best_options:=array_append(best_options,combo::text);END IF;
 END LOOP;
 IF cardinality(best_options)=0 THEN RETURN fixed;END IF;
 SELECT array_agg(DISTINCT x ORDER BY x) INTO best_options FROM unnest(best_options) x;
 ready:=optsch_cup_dates.rule2027_ready(p_edition);
 IF ready THEN
  result:=optsch_season_internal.rule2027_draw(p_edition,'supercup-periods',encode(extensions.digest(jsonb_build_array(best_count,best_points,best_sport,best_options)::text,'sha256'),'hex'),best_options);
 ELSE result:=best_options;END IF;
 answer:=fixed||result[1]::jsonb;
 IF ready THEN INSERT INTO optsch_cup_dates.rule2027_final_assignments(edition_id,assignments) VALUES(p_edition,answer) ON CONFLICT(edition_id) DO NOTHING;
  SELECT a.assignments INTO answer FROM optsch_cup_dates.rule2027_final_assignments a WHERE a.edition_id=p_edition;
 END IF;
 RETURN answer;
END $function$
;
CREATE OR REPLACE FUNCTION optsch_cup_dates.guard_qualifier_slot()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
BEGIN
 IF NOT EXISTS(SELECT 1 FROM public.supercup_editions e CROSS JOIN LATERAL jsonb_array_elements(e.qualification_sources) x WHERE e.id=NEW.edition_id AND x->>'key'=optsch_cup_dates.base_source(NEW.qualification) AND (CASE WHEN strpos(NEW.qualification,'#')>0 THEN split_part(NEW.qualification,'#',2)::int ELSE 1 END)<=coalesce((x->>'slots')::int,1)) THEN RAISE EXCEPTION 'Deze competitie is niet aangesloten bij deze Supercupeditie';END IF;
 RETURN NEW;
END $function$
;
CREATE OR REPLACE FUNCTION optsch_cup_dates.is_2027(p_edition uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
 SELECT EXISTS(SELECT 1 FROM public.supercup_editions e WHERE e.id=p_edition AND (e.year=2027 OR (e.year>2027 AND optsch_cup_dates.funding_configured(e.qualification_sources))) AND (optsch_cup_dates.funding_configured(e.qualification_sources) OR EXISTS(SELECT 1 FROM jsonb_array_elements(e.qualification_sources) s WHERE s->>'key'='ranking_period_1')))
$function$
;
CREATE OR REPLACE FUNCTION public.optsch_supercup_date_state(p_edition_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE e public.supercup_editions%rowtype; f date; me uuid; n int; votes int; eligible boolean; mine date[]; today date:=(now() AT TIME ZONE 'Europe/Amsterdam')::date;
BEGIN
 IF NOT public.optsch_is_approved_user() THEN RAISE EXCEPTION 'Geen toegang' USING ERRCODE='42501';END IF;
 SELECT * INTO e FROM public.supercup_editions WHERE id=p_edition_id;
 IF e.id IS NULL THEN RAISE EXCEPTION 'Editie niet gevonden';END IF;
 f:=optsch_cup_dates.finale_date(e.id);me:=optsch_cup_dates.my_player();
 SELECT count(DISTINCT player_id) INTO n FROM public.supercup_qualifiers WHERE edition_id=e.id;
 eligible:=EXISTS(SELECT 1 FROM public.supercup_qualifiers WHERE edition_id=e.id AND player_id=me);
 SELECT count(*) INTO votes FROM optsch_cup_dates.availability a WHERE a.edition_id=e.id AND a.finale_date=f AND EXISTS(SELECT 1 FROM public.supercup_qualifiers q WHERE q.edition_id=e.id AND q.player_id=a.player_id);
 SELECT available_dates INTO mine FROM optsch_cup_dates.availability WHERE edition_id=e.id AND player_id=me AND finale_date=f;
 RETURN jsonb_build_object('finale_date',f,'proposal_date',f+7,'first_date',f+1,'last_date',f+14,'deadline',f+3,'deadline_at',optsch_cup_dates.deadline(f),'today',today,'qualified',n,'target',CASE WHEN optsch_cup_dates.is_2027(e.id) AND optsch_cup_dates.rule2027_finalized(e.id) THEN n ELSE optsch_cup_dates.source_target(e.qualification_sources) END,'qualifications_finalized',CASE WHEN optsch_cup_dates.is_2027(e.id) THEN optsch_cup_dates.rule2027_finalized(e.id) ELSE n=optsch_cup_dates.source_target(e.qualification_sources) END,'submitted',votes,'mine',eligible,'my_dates',CASE WHEN eligible THEN mine ELSE NULL END,'can_submit',eligible AND f IS NOT NULL AND now()<optsch_cup_dates.deadline(f)+interval '1 minute' AND e.archived_at IS NULL AND e.status<>'afgerond' AND e.date_confirmed_at IS NULL,'confirmed_date',CASE WHEN e.date_confirmed_at IS NOT NULL THEN e.event_date END,'reason',e.date_selection_reason,'start_time',e.start_time,'my_start_time',CASE WHEN eligible THEN (SELECT to_char(a.preferred_start,'HH24:MI') FROM optsch_cup_dates.availability a WHERE a.edition_id=e.id AND a.player_id=me AND a.finale_date=f) ELSE NULL END,'can_reschedule',public.optsch_is_module_manager('supercup') AND e.date_confirmed_at IS NOT NULL AND e.archived_at IS NULL AND e.status<>'afgerond','late',e.date_confirmed_at IS NULL AND f IS NOT NULL AND today>f+7);
END $function$
;
CREATE OR REPLACE FUNCTION optsch_notify.scan(p_baseline boolean DEFAULT false)
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
#variable_conflict use_column
DECLARE rr record; aa record; k text; v_users uuid[]; refs text[]; arr text[]; nxt text[]; left_id text; right_id text; winner text; depth int; m int; dl text; t timestamptz; qcount int; v_operation text; ready boolean;
BEGIN
 IF NOT pg_try_advisory_xact_lock(hashtext('optsch-notification-scan')) THEN RETURN;END IF;
 FOR rr IN SELECT ro.*,s.year FROM public.rounds ro JOIN public.seasons s ON s.id=ro.season_id AND s.is_active
 WHERE ro.player_count>0 AND (ro.round_date IS NULL OR ro.round_date>now()-interval '14 days') AND
 ((ro.round_type='team_event' AND EXISTS(SELECT 1 FROM public.team_event_players x WHERE x.round_id=ro.id) AND NOT EXISTS(SELECT 1 FROM public.team_event_players x WHERE x.round_id=ro.id AND x.finish_position IS NULL) AND EXISTS(SELECT 1 FROM public.team_event_teams x WHERE x.round_id=ro.id) AND NOT EXISTS(SELECT 1 FROM public.team_event_teams x WHERE x.round_id=ro.id AND x.final_position IS NULL))
 OR (coalesce(ro.round_type,'normal')<>'team_event' AND (SELECT count(DISTINCT x.player_id) FROM public.round_results x WHERE x.round_id=ro.id AND x.player_id IS NOT NULL AND x.position>0)>=ro.player_count))
 LOOP
 SELECT array_agg(p.id::text) INTO refs FROM public.players p WHERE p.season_id=rr.season_id AND p.active;
 PERFORM optsch_notify.emit('ranking:result:'||rr.id,'ranking_result','Ranking: nieuwe uitslag','De uitslag van voorronde '||rr.round_number||' is verwerkt.','ranking/',optsch_notify.people('ranking',refs),false,p_baseline);
 END LOOP;
 FOR rr IN SELECT s.id,s.year,f.player_id FROM public.seasons s CROSS JOIN LATERAL public.finale_current_finalists(s.id,NULL) f WHERE s.is_active LOOP
 PERFORM optsch_notify.emit('ranking:finalist:'||rr.id||':'||rr.player_id,'ranking_finale','Je hebt je geplaatst voor de Rankingfinale!','Bekijk je finaleplaats en bevestig je deelname.','ranking/',optsch_notify.people('ranking',ARRAY[rr.player_id::text]),false,p_baseline);
 END LOOP;
 FOR rr IN SELECT f.*,s.year FROM public.finale_registrations f JOIN public.seasons s ON s.id=f.season_id AND s.is_active WHERE f.status IN ('confirmed','declined') LOOP
 PERFORM optsch_notify.emit('ranking:response:'||rr.season_id||':'||rr.player_id||':'||rr.status,'admin_finale_response','Reactie op finaledeelname','Een finalist heeft deelname '||CASE WHEN rr.status='confirmed' THEN 'bevestigd.' ELSE 'geweigerd.' END,'ranking/',optsch_notify.managers('ranking'),false,p_baseline);
 END LOOP;
 FOR rr IN SELECT d.* FROM public.declined_finalists d JOIN public.seasons s ON s.id=d.season_id AND s.is_active LOOP
 PERFORM optsch_notify.emit('ranking:decline:'||rr.id,'admin_finale_decline','Finaleplaats vrijgekomen','Een finalist is afgemeld. Controleer de doorschuivende speler.','ranking/',optsch_notify.managers('ranking'),false,p_baseline);
 END LOOP;
 FOR rr IN SELECT f.* FROM public.finale_settings f JOIN public.seasons s ON s.id=f.season_id AND s.is_active WHERE f.response_deadline_at IS NOT NULL AND f.response_deadline_at+make_interval(hours=>optsch_notify.reminder_hours('admin_finale_deadline'))<=now() AND EXISTS(SELECT 1 FROM public.finale_qualifications q WHERE q.season_id=f.season_id) LOOP
 PERFORM optsch_notify.emit('ranking:deadline:'||rr.season_id||':'||rr.response_deadline_at,'admin_finale_deadline','Finalebevestigingstermijn verstreken','Controleer de resterende finalebevestigingen.','ranking/',optsch_notify.managers('ranking'),false,p_baseline);
 END LOOP;
 FOR rr IN SELECT ts.* FROM public.tournament_schedule ts JOIN public.seasons s ON s.id=ts.season_id AND s.is_active WHERE ts.round_number IS NOT NULL AND ts.schedule_type NOT IN ('final_confirmed','final_provisional') AND ts.round_date+make_interval(hours=>optsch_notify.reminder_hours('admin_ranking_missing'))<=now() AND NOT EXISTS(
 SELECT 1 FROM public.rounds ro WHERE ro.season_id=ts.season_id AND ro.round_number=ts.round_number AND ro.player_count>0 AND
 ((ro.round_type='team_event' AND EXISTS(SELECT 1 FROM public.team_event_players x WHERE x.round_id=ro.id) AND NOT EXISTS(SELECT 1 FROM public.team_event_players x WHERE x.round_id=ro.id AND x.finish_position IS NULL) AND EXISTS(SELECT 1 FROM public.team_event_teams x WHERE x.round_id=ro.id) AND NOT EXISTS(SELECT 1 FROM public.team_event_teams x WHERE x.round_id=ro.id AND x.final_position IS NULL)) OR (coalesce(ro.round_type,'normal')<>'team_event' AND (SELECT count(DISTINCT x.player_id) FROM public.round_results x WHERE x.round_id=ro.id AND x.position>0)>=ro.player_count))
 ) LOOP
 PERFORM optsch_notify.emit('ranking:missing:'||rr.id,'admin_ranking_missing','Ranking-uitslag ontbreekt','Voorronde '||rr.round_number||' heeft nog geen volledige uitslag.','ranking/',optsch_notify.managers('ranking'),true,p_baseline);
 END LOOP;
 FOR rr IN SELECT ro.id,ro.ronde_type,ro.status,ro.season_id FROM osc.rounds ro JOIN osc.seasons s ON s.id=ro.season_id WHERE s.status<>'gearchiveerd' LOOP
 SELECT array_agg(DISTINCT sp.player_id::text) INTO refs FROM osc.sng_players sp JOIN osc.sngs sn ON sn.id=sp.sng_id WHERE sn.round_id=rr.id AND sp.player_id IS NOT NULL;
 IF cardinality(refs)>0 AND EXISTS(SELECT 1 FROM osc.activity_logs l WHERE l.season_id=rr.season_id AND l.actie='round_loting_generated' AND l.details_json->>'ronde_type'=rr.ronde_type AND l.created_at>=(SELECT max(sn.created_at) FROM osc.sngs sn WHERE sn.round_id=rr.id)) THEN
 PERFORM optsch_notify.emit('osc:draw:'||rr.id||':'||(SELECT l.id FROM osc.activity_logs l WHERE l.season_id=rr.season_id AND l.actie='round_loting_generated' AND l.details_json->>'ronde_type'=rr.ronde_type ORDER BY l.created_at DESC LIMIT 1),'osc_draw','OSC: rondeloting bekend','Bekijk je indeling bij je persoonlijke profiel.','profiel/',optsch_notify.people('osc',refs),false,p_baseline);
 END IF;
 IF coalesce(cardinality(refs),0)=0 AND EXISTS(SELECT 1 FROM osc.sngs sn WHERE sn.round_id=rr.id AND sn.datum-make_interval(hours=>optsch_notify.reminder_hours('admin_osc_draw_due'))<=now()) THEN
 PERFORM optsch_notify.emit('osc:draw_due:'||rr.id,'admin_osc_draw_due','OSC-rondeloting vereist','Voor de geplande ronde is nog geen indeling beschikbaar.','osc/',optsch_notify.managers('osc'),true,p_baseline);
 END IF;
 END LOOP;
 FOR rr IN SELECT sn.id,sn.naam,sn.datum,sn.status FROM osc.sngs sn JOIN osc.seasons s ON s.id=sn.season_id WHERE s.status<>'gearchiveerd' LOOP
 IF rr.datum IS NULL OR rr.datum>now()-interval '14 days' THEN
 FOR aa IN SELECT DISTINCT sp.player_id,sp.eindpositie FROM osc.sng_players sp WHERE sp.sng_id=rr.id AND sp.player_id IS NOT NULL AND sp.eindpositie IS NOT NULL AND sp.eindpositie>0 LOOP
 PERFORM optsch_notify.emit('osc:result:'||rr.id||':'||aa.player_id,'osc_result','OSC: je uitslag is verwerkt','Je eindpositie bij '||coalesce(rr.naam,'de Sit & Go')||' is '||aa.eindpositie||'.','profiel/',optsch_notify.people('osc',ARRAY[aa.player_id::text]),false,p_baseline);
 END LOOP;
 END IF; IF rr.status<>'afgerond' AND rr.datum+make_interval(hours=>optsch_notify.reminder_hours('admin_osc_missing'))<=now() AND EXISTS(SELECT 1 FROM osc.sng_players sp WHERE sp.sng_id=rr.id AND sp.eindpositie IS NULL) THEN
 PERFORM optsch_notify.emit('osc:missing:'||rr.id,'admin_osc_missing','OSC-uitslag ontbreekt',coalesce(rr.naam,'Een Sit & Go')||' is nog niet afgerond.','osc/',optsch_notify.managers('osc'),true,p_baseline);
 END IF;
 END LOOP;
 FOR rr IN SELECT event_id,state FROM public.ohc_public_events WHERE lower(coalesce(state->'settings'->>'status','')) NOT LIKE '%archiv%' LOOP
 IF jsonb_typeof(rr.state->'draw') IS DISTINCT FROM 'array' THEN CONTINUE;END IF;
 SELECT array_agg(CASE WHEN jsonb_typeof(x.value)='string' AND EXISTS(SELECT 1 FROM jsonb_array_elements(coalesce(rr.state->'players','[]'::jsonb)) p WHERE p->>'id'=x.value#>>'{}') THEN x.value#>>'{}' ELSE NULL END ORDER BY x.ordinality) INTO arr FROM jsonb_array_elements(rr.state->'draw') WITH ORDINALITY x;
 IF coalesce(cardinality(arr),0)<2 OR NOT EXISTS(SELECT 1 FROM unnest(arr) x WHERE x IS NOT NULL) THEN CONTINUE;END IF;
 SELECT array_agg(rr.event_id::text||':'||x) INTO refs FROM unnest(arr) x WHERE x IS NOT NULL;
 PERFORM optsch_notify.emit('ohc:draw:'||rr.event_id,'ohc_draw','OHC: de loting is bekend','Bekijk je tegenstander en het toernooischema.','ohc/',optsch_notify.people('ohc',refs),false,p_baseline);
 depth:=0;
 WHILE cardinality(arr)>=2 AND depth<10 LOOP
 nxt:='{}'::text[];
 FOR m IN 0..(cardinality(arr)/2-1) LOOP
 left_id:=arr[2*m+1];right_id:=arr[2*m+2];k:=depth||':'||m;
 winner:=rr.state->'results'->>k;
 IF left_id IS NOT NULL AND right_id IS NOT NULL AND winner IN (left_id,right_id) THEN
 PERFORM optsch_notify.emit('ohc:result:'||rr.event_id||':'||k,'ohc_result','OHC: je wedstrijduitslag is verwerkt','Bekijk het bijgewerkte toernooischema.','ohc/',optsch_notify.people('ohc',ARRAY[rr.event_id::text||':'||left_id,rr.event_id::text||':'||right_id]),false,p_baseline);
 ELSIF left_id IS NOT NULL AND right_id IS NOT NULL THEN
 dl:=rr.state->'settings'->'roundDeadlines'->>depth::text;
 IF dl ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' THEN
 t:=((dl::date+1)::timestamp AT TIME ZONE 'Europe/Amsterdam');
 IF t+make_interval(hours=>optsch_notify.reminder_hours('admin_ohc_missing'))<=now() THEN
 PERFORM optsch_notify.emit('ohc:missing:'||rr.event_id||':'||k,'admin_ohc_missing','OHC-wedstrijduitslag ontbreekt','De deadline van een wedstrijd in ronde '||(depth+1)||' is verstreken.','ohc/',optsch_notify.managers('ohc'),true,p_baseline);
 END IF;END IF;
 END IF;
 IF winner IS NOT NULL AND winner IN (left_id,right_id) THEN nxt:=array_append(nxt,winner);
 ELSIF depth=0 AND (left_id IS NULL)<>(right_id IS NULL) THEN nxt:=array_append(nxt,coalesce(left_id,right_id));
 ELSE nxt:=array_append(nxt,NULL::text);END IF;
 END LOOP;
 arr:=nxt;depth:=depth+1;
 END LOOP;
 END LOOP;
 FOR rr IN SELECT * FROM public.supercup_editions WHERE archived_at IS NULL LOOP
 FOR aa IN SELECT * FROM public.supercup_qualifiers WHERE edition_id=rr.id AND player_id IS NOT NULL LOOP
 PERFORM optsch_notify.emit('cup:qual:'||rr.id||':'||aa.player_id,'supercup_qualified','Je hebt je geplaatst voor de Supercup!','Geef je beschikbaarheid door via de Supercup-app zodra je geplaatst bent.','supercup/',optsch_notify.people('supercup',ARRAY[aa.player_id::text]),false,p_baseline);
 PERFORM optsch_notify.emit('cup:adminqual:'||rr.id||':'||aa.player_id,'admin_supercup_qualified','Nieuwe Supercupdeelnemer','Er is een deelnemer gekwalificeerd voor de Supercup.','supercup/',optsch_notify.managers('supercup'),false,p_baseline);
 END LOOP;
 SELECT count(DISTINCT player_id),array_agg(DISTINCT player_id::text),max(created_at) INTO qcount,refs,t FROM public.supercup_qualifiers WHERE edition_id=rr.id AND player_id IS NOT NULL;
 IF rr.event_date IS NOT NULL AND rr.date_confirmed_at IS NOT NULL AND qcount>0 THEN
 FOREACH k IN ARRAY refs LOOP
 PERFORM optsch_notify.emit('cup:date:'||rr.id||':'||rr.event_date||':'||coalesce(extract(epoch from rr.date_confirmed_at)::text,'')||':'||k,'supercup_date','Supercupdatum vastgesteld','De Supercup vindt plaats op '||to_char(rr.event_date,'DD-MM-YYYY')||CASE WHEN rr.start_time IS NOT NULL THEN ' om '||to_char(rr.start_time,'HH24:MI') ELSE '' END||'.','supercup/',optsch_notify.people('supercup',ARRAY[k]),false,p_baseline);
 END LOOP;END IF;
 IF (optsch_cup_dates.is_2027(rr.id) AND optsch_cup_dates.rule2027_finalized(rr.id)) OR qcount>=optsch_cup_dates.source_target(rr.qualification_sources) THEN
 PERFORM optsch_notify.emit('cup:complete:'||rr.id,'admin_supercup_complete','Alle Supercupdeelnemers zijn bekend','De spelers geven zelf hun beschikbaarheid door; de datum wordt automatisch bepaald.','supercup/',optsch_notify.managers('supercup'),false,p_baseline);
 IF false THEN
 PERFORM optsch_notify.emit('cup:date_due:'||rr.id,'admin_supercup_date_due','Supercupdatum nog vaststellen','Alle deelnemers zijn bekend; leg de afgesproken datum vast.','supercup/',optsch_notify.managers('supercup'),true,p_baseline);
 END IF;END IF;
 END LOOP;
 FOR rr IN SELECT p.id FROM public.profiles p WHERE p.role='viewer' LOOP
 PERFORM optsch_notify.emit('account:guest:'||rr.id,'admin_registration','Nieuwe spelersregistratie','Een gastaccount wacht op goedkeuring.','spelerbeheer/',optsch_notify.managers('general'),true,p_baseline);
 END LOOP;
 FOR rr IN SELECT p.id FROM public.profiles p WHERE p.role IN ('player','admin') AND p.player_id IS NULL AND NOT EXISTS(SELECT 1 FROM public.optsch_account_players ap WHERE ap.user_id=p.id) LOOP
 PERFORM optsch_notify.emit('account:link:'||rr.id,'admin_account_link','Account zonder spelerskoppeling','Koppel het goedgekeurde account aan het juiste spelersprofiel.','spelerbeheer/',optsch_notify.managers('general'),true,p_baseline);
 END LOOP;
 FOR rr IN SELECT * FROM optsch_identity_internal.alias_reviews WHERE status='pending' LOOP
 PERFORM optsch_notify.emit('alias:'||rr.id,'admin_alias_'||rr.source,'Mogelijke spelersalias','Controleer de geïmporteerde spelersnaam in het spelersregister.','spelerbeheer/#alias-controle',optsch_notify.managers(rr.source),true,p_baseline);
 END LOOP;
 FOR rr IN SELECT * FROM public.optsch_profile_link_requests WHERE status='pending' AND source IN ('osc','ohc') LOOP
 PERFORM optsch_notify.emit('profile:link:'||rr.id,'admin_link_'||rr.source,'Nieuw profielkoppelverzoek','Controleer het verzoek van een speler.','spelerbeheer/',optsch_notify.managers(rr.source),true,p_baseline,rr.user_id);
 END LOOP;
 FOR rr IN SELECT * FROM public.optsch_joint_season_plans WHERE status IN ('concept','active') LOOP
 IF rr.status='concept' THEN v_operation:='start';ready:=true;
 ELSE v_operation:='archive';ready:=EXISTS(SELECT 1 FROM public.supercup_editions e WHERE e.id=rr.supercup_edition_id AND e.status='afgerond');END IF;
 IF rr.revision>1 AND rr.status='concept' THEN
 PERFORM optsch_notify.emit('season:changed:'||rr.id||':'||rr.revision,'admin_season_changed','Seizoensplanning gewijzigd','Bekijk de nieuwe versie van seizoen '||rr.year||'.','season-management/',optsch_notify.managers('season'),false,p_baseline,rr.created_by);
 END IF;
 IF ready THEN
 IF v_operation='archive' THEN PERFORM optsch_notify.emit('season:archive:'||rr.id,'admin_archive_ready','Seizoen gereed voor archivering','Controleer en keur de archivering goed.','season-management/',optsch_notify.managers('season'),true,p_baseline);END IF;
 FOR aa IN SELECT * FROM optsch_season_internal.required_approvers() LOOP
 IF NOT EXISTS(SELECT 1 FROM public.optsch_joint_season_decisions d WHERE d.plan_id=rr.id AND d.operation=v_operation AND d.competition=aa.competition AND d.approver_id=aa.approver_id AND d.revision=rr.revision) THEN
 PERFORM optsch_notify.emit('season:approval:'||rr.id||':'||v_operation||':'||rr.revision||':'||aa.competition||':'||aa.approver_id,'admin_season_approval','Seizoensgoedkeuring vereist','Jouw akkoord voor '||upper(aa.competition)||' is vereist voor seizoen '||rr.year||'.','season-management/',ARRAY[aa.approver_id],true,p_baseline);
 END IF;END LOOP;
 IF NOT EXISTS(SELECT 1 FROM optsch_season_internal.required_approvers() req WHERE NOT EXISTS(SELECT 1 FROM public.optsch_joint_season_decisions d WHERE d.plan_id=rr.id AND d.operation=v_operation AND d.competition=req.competition AND d.approver_id=req.approver_id AND d.revision=rr.revision)) THEN
 PERFORM optsch_notify.emit('season:approved:'||rr.id||':'||v_operation||':'||rr.revision,'admin_season_approved','Alle seizoensgoedkeuringen ontvangen','Het seizoen kan nu worden '||CASE WHEN v_operation='start' THEN 'geactiveerd.' ELSE 'gearchiveerd.' END,'season-management/',optsch_notify.managers('head'),true,p_baseline);
 END IF;END IF;
 END LOOP;
 PERFORM optsch_notify.scan_scheduled_missing(p_baseline); UPDATE optsch_notify.events SET resolved_at=now() WHERE action_required AND resolved_at IS NULL AND last_seen<now();
END
$function$
;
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
 SELECT coalesce(jsonb_agg(jsonb_build_object('year',e.year,'date',CASE WHEN e.archived_at IS NOT NULL OR e.date_confirmed_at IS NOT NULL THEN e.event_date ELSE NULL END,'status',e.status,'archived',e.archived_at IS NOT NULL,'qualification',q.qualification,'qualification_label',(SELECT x->>'label' FROM jsonb_array_elements(e.qualification_sources) x WHERE x->>'key'=optsch_cup_dates.base_source(q.qualification)),'position',q.finish_position) ORDER BY e.year DESC),'[]')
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
 SELECT optsch_identity_internal.ohc_display_name(ev.source_event_id,x->>'id',x->>'name') INTO opponent_name FROM jsonb_array_elements(ev.state->'players') x WHERE x->>'id'=opp LIMIT 1;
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
$function$
;
CREATE OR REPLACE FUNCTION public.optsch_my_profile_dashboard()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
 me public.profiles%rowtype;
 v_ranking jsonb;
 v_osc jsonb;
 v_ohc jsonb;
 v_cup jsonb;
 v_links jsonb;
 v_requests jsonb;
 v_person_id uuid;
begin
 if not public.optsch_is_approved_user() then
  raise exception 'Je account wacht nog op goedkeuring';end if;
 select * into me from public.profiles where id=(select auth.uid());
 if not found then raise exception 'Geen profiel gevonden';end if;
 select ac.player_id into v_person_id from public.optsch_account_players ac
 where ac.user_id=me.id;
 if v_person_id is null and me.player_id is not null then
   select source.player_id into v_person_id
   from public.optsch_player_sources source
   where source.source='ranking' and source.source_player_id=me.player_id;
 end if;
 select coalesce(pg_catalog.jsonb_agg(e.payload order by e.date_at),'[]'::jsonb) into v_ranking
 from(
  select distinct r.id,r.round_date date_at,
    pg_catalog.jsonb_build_object(
      'title','Ranking Ronde '||r.round_number,
      'date',r.round_date,'round',r.round_number,
      'status',entry.status,'season',s.year,
      'type',coalesce(r.round_type,'normal')
    ) payload
  from public.round_entries entry
  join public.rounds r on r.id=entry.round_id
  join public.seasons s on s.id=r.season_id
  where r.round_date>=now()-interval '1 day' and s.is_active
   and (
       entry.player_id=me.player_id or
       exists(select 1 from public.optsch_player_sources canonical
              where canonical.source='ranking' and canonical.player_id=v_person_id
              and canonical.source_player_id=entry.player_id) or
       exists(
         select 1 from public.optsch_player_sources oldrank
         join public.optsch_player_sources newrank on
           newrank.player_id=oldrank.player_id and newrank.source='ranking'
         where oldrank.source='ranking' and oldrank.source_player_id=me.player_id
         and newrank.source_player_id=entry.player_id
       )
   )
 ) e;
 select coalesce(pg_catalog.jsonb_agg(e.payload order by e.date_at),'[]'::jsonb) into v_osc
 from(
  select distinct s.id,s.datum date_at,
    pg_catalog.jsonb_build_object(
      'title','OSC · '||s.naam,
      'date',s.datum,'status',sp.status,'season',season.jaar
    ) payload
  from osc.sng_players sp
  join osc.sngs s on s.id=sp.sng_id
  join osc.seasons season on season.id=s.season_id
  where (
    exists(select 1 from public.optsch_player_sources canonical
      where canonical.source='osc' and canonical.player_id=v_person_id
        and canonical.source_player_id=sp.player_id) or
    exists(
      select 1 from public.optsch_player_sources ranking_link
      join public.optsch_player_sources osc_link
        on osc_link.player_id=ranking_link.player_id and osc_link.source='osc'
      where ranking_link.source='ranking'
        and ranking_link.source_player_id=me.player_id
        and osc_link.source_player_id=sp.player_id
    ) or exists(
      select 1 from public.optsch_profile_links manual_link
      where manual_link.user_id=me.id and manual_link.source='osc'
        and manual_link.source_player_id=sp.player_id::text
    )
  )
    and s.datum>=now()-interval '1 day'
    and s.status<>'afgerond'
 ) e;
 select coalesce(pg_catalog.jsonb_agg(
    pg_catalog.jsonb_build_object(
     'event_id',e.event_id,'slug',e.slug,
     'draw',e.state->'draw','players',optsch_identity_internal.ohc_display_state(e.event_id,e.state)->'players',
     'results',e.state->'results','schedule',e.state->'schedule'
    ) order by e.slug),'[]'::jsonb) into v_ohc
 from public.ohc_public_events e
 where exists(
   select 1 from public.optsch_external_player_sources auto
   where auto.source='ohc' and auto.verified=true
     and auto.player_id=v_person_id
     and auto.source_ref like e.event_id::text||':%'
     and exists(
       select 1 from pg_catalog.jsonb_array_elements(coalesce(e.state->'players','[]'::jsonb)) p
       where p->>'id'=pg_catalog.split_part(auto.source_ref,':',2)
     )
 ) or exists(
   select 1 from public.optsch_profile_links l
   where l.user_id=me.id and l.source='ohc'
     and l.source_player_id like e.event_id::text||':%'
     and exists(
       select 1 from pg_catalog.jsonb_array_elements(coalesce(e.state->'players','[]'::jsonb)) p
       where p->>'id'=pg_catalog.split_part(l.source_player_id,':',2)
     )
 );
 select coalesce(pg_catalog.jsonb_agg(
   pg_catalog.jsonb_build_object(
     'title','Supercup '||e.year,
     'date',e.event_date,'status',e.status,'qualification',q.qualification,'qualification_label',(SELECT x->>'label' FROM jsonb_array_elements(e.qualification_sources) x WHERE x->>'key'=optsch_cup_dates.base_source(q.qualification)),
     'season',e.year
   ) order by e.year),'[]'::jsonb) into v_cup
 from public.supercup_qualifiers q
 join public.supercup_editions e on e.id=q.edition_id
 where e.archived_at is null and (
    q.player_id=v_person_id
    or q.player_id=me.player_id
    or exists(select 1 from public.optsch_player_sources canonical
       where canonical.source='ranking' and canonical.player_id=v_person_id
        and canonical.source_player_id=q.player_id)
    or exists(
      select 1 from public.optsch_player_sources oldrank
      join public.optsch_player_sources newrank on
        newrank.player_id=oldrank.player_id and newrank.source='ranking'
      where oldrank.source='ranking' and oldrank.source_player_id=me.player_id
        and newrank.source_player_id=q.player_id
    )
 );
 select coalesce(pg_catalog.jsonb_agg(
    pg_catalog.jsonb_build_object('source',l.source,'source_player_id',l.source_player_id)
    order by l.source,l.source_player_id),'[]'::jsonb) into v_links
 from (
   select manual.source,manual.source_player_id
   from public.optsch_profile_links manual where manual.user_id=me.id
   union
   select 'osc'::text,osc_link.source_player_id::text
   from public.optsch_player_sources ranking_link
   join public.optsch_player_sources osc_link
     on osc_link.player_id=ranking_link.player_id and osc_link.source='osc'
   where ranking_link.source='ranking'
     and ranking_link.source_player_id=me.player_id
   union
   select 'osc'::text,osc_source.source_player_id::text
   from public.optsch_player_sources osc_source
   where osc_source.source='osc' and osc_source.player_id=v_person_id
   union
   select 'ohc'::text,ohc_source.source_ref
   from public.optsch_external_player_sources ohc_source
   where ohc_source.source='ohc' and ohc_source.player_id=v_person_id
     and ohc_source.verified
 ) l;
 select coalesce(pg_catalog.jsonb_agg(
    pg_catalog.jsonb_build_object('source',source,'status',status)
   order by source),'[]'::jsonb) into v_requests
 from public.optsch_profile_link_requests where user_id=me.id;

 return pg_catalog.jsonb_build_object(
  'profile',pg_catalog.jsonb_build_object(
    'first_name',me.first_name,'last_name',me.last_name,
    'display_name',me.display_name,'email',me.email,
    'role',me.role,'ranking_player_id',me.player_id,
    'canonical_player_id',v_person_id
  ),
  'ranking',v_ranking,'osc',v_osc,'ohc',v_ohc,
  'supercup',v_cup,'links',v_links,'requests',v_requests
 );
end;
$function$
;
ALTER TABLE public.supercup_qualifiers DROP CONSTRAINT supercup_qualifiers_qualification_check;
ALTER TABLE public.supercup_qualifiers ADD CONSTRAINT supercup_qualifiers_qualification_check CHECK(qualification ~ '^(ranking|osc|ranking_finale|ranking_period_[1-4]|extra_[a-z0-9_]{1,48})(#([2-9]|1[0-6]))?$');
REVOKE ALL ON FUNCTION optsch_cup_dates.base_source(text),optsch_cup_dates.custom_layout(jsonb),optsch_cup_dates.configured_options(jsonb,jsonb),optsch_cup_dates.allocate_configured(uuid) FROM PUBLIC,anon,authenticated;
