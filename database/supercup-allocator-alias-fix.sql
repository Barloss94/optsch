CREATE OR REPLACE FUNCTION optsch_cup_dates.configured_options(p_pool jsonb, p_sources jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 IMMUTABLE
 SET search_path TO ''
AS $function$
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
 SELECT rr.seq+1,rr.a||jsonb_build_array(to_jsonb(d)-'priority') FROM rec rr JOIN period_players pp ON pp.seq=rr.seq+1 JOIN eligible d ON d.player_id=pp.player_id AND d.qualification LIKE 'ranking_period_%'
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
END $function$
;