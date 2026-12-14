-- Apply only after database/season-2027-ranking.sql. All existing editions retain their former rules.
ALTER TABLE public.supercup_qualifiers DROP CONSTRAINT supercup_qualifiers_qualification_check;
ALTER TABLE public.supercup_qualifiers ADD CONSTRAINT supercup_qualifiers_qualification_check
 CHECK(qualification ~ '^(ranking|osc|ranking_finale|ranking_period_[1-4]|extra_[a-z0-9_]{1,48})$');

CREATE TABLE IF NOT EXISTS optsch_cup_dates.rule2027_final_assignments (
 edition_id uuid PRIMARY KEY REFERENCES public.supercup_editions(id) ON DELETE CASCADE,
 assignments jsonb NOT NULL, finalized_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS optsch_cup_dates.rule2027_withdrawals (
 edition_id uuid NOT NULL REFERENCES public.supercup_editions(id) ON DELETE CASCADE,
 player_id uuid NOT NULL REFERENCES public.optsch_players(id), withdrawn_at timestamptz NOT NULL DEFAULT now(),
 withdrawn_by uuid NOT NULL, PRIMARY KEY(edition_id,player_id)
);
REVOKE ALL ON optsch_cup_dates.rule2027_final_assignments,optsch_cup_dates.rule2027_withdrawals FROM PUBLIC,anon,authenticated;

CREATE OR REPLACE FUNCTION optsch_cup_dates.is_2027(p_edition uuid)
RETURNS boolean LANGUAGE sql STABLE SET search_path TO '' AS $$
 SELECT EXISTS(SELECT 1 FROM public.supercup_editions e WHERE e.id=p_edition AND e.year=2027 AND EXISTS(SELECT 1 FROM jsonb_array_elements(e.qualification_sources) s WHERE s->>'key'='ranking_period_1'))
$$;
CREATE OR REPLACE FUNCTION optsch_cup_dates.rule2027_finalized(p_edition uuid)
RETURNS boolean LANGUAGE sql STABLE SET search_path TO '' AS $$
 SELECT EXISTS(SELECT 1 FROM optsch_cup_dates.rule2027_final_assignments a WHERE a.edition_id=p_edition)
$$;
CREATE OR REPLACE FUNCTION optsch_cup_dates.rule2027_ready(p_edition uuid)
RETURNS boolean LANGUAGE sql STABLE SET search_path TO '' AS $$
 SELECT optsch_cup_dates.is_2027(p_edition)
 AND (SELECT count(DISTINCT p.qualification) FROM optsch_cup_dates.full_pool(p_edition) p WHERE p.source_position=1 AND p.player_id IS NOT NULL)=7
 AND (SELECT count(DISTINCT p.qualification) FROM optsch_cup_dates.full_pool(p_edition) p WHERE p.source_position=2 AND p.player_id IS NOT NULL)=7
 AND EXISTS(SELECT 1 FROM public.supercup_editions e JOIN public.seasons s ON s.year=e.year WHERE e.id=p_edition
 AND (SELECT count(*) FROM public.final_results r WHERE r.season_id=s.id AND r.position>0 AND r.player_id IS NOT NULL)=(SELECT count(*) FROM public.finale_current_finalists(s.id,NULL))
 AND (SELECT count(*) FROM public.final_results r WHERE r.season_id=s.id AND r.position>0 AND r.player_id IS NOT NULL)>=2)
$$;

-- The four period slots are small enough to enumerate all 3^4 allocations exactly.
-- Slot choices: 0 empty, 1 champion, 2 runner-up. A retained period champion must occupy one of their own slots.
CREATE OR REPLACE FUNCTION optsch_cup_dates.rule2027_allocate(p_edition uuid)
RETURNS jsonb LANGUAGE plpgsql SET search_path TO '' AS $$
DECLARE pool jsonb; fixed jsonb:='[]'; best_options text[]:='{}'; champion_ids uuid[]; picked_fixed uuid[]:='{}'; required_ids uuid[]; used uuid[];
 k text; w record; r record; row_data record; choice int; code int; digits int; i int; valid boolean; combo jsonb;
 score_count int; score_points bigint; score_sport numeric[]; best_count int:=-1; best_points bigint:=-1; best_sport numeric[]:='{}'; max_key int;
 answer jsonb; result text[]; ready boolean;
BEGIN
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
END $$;

CREATE OR REPLACE FUNCTION optsch_cup_dates.rule2027_active_assignments(p_edition uuid)
RETURNS jsonb LANGUAGE plpgsql SET search_path TO '' AS $$
DECLARE a jsonb;
BEGIN
 SELECT f.assignments INTO a FROM optsch_cup_dates.rule2027_final_assignments f WHERE f.edition_id=p_edition;
 IF NOT FOUND THEN a:=optsch_cup_dates.rule2027_allocate(p_edition);END IF;
 RETURN coalesce((SELECT jsonb_agg(x) FROM jsonb_array_elements(a) x WHERE NOT EXISTS(SELECT 1 FROM optsch_cup_dates.rule2027_withdrawals w WHERE w.edition_id=p_edition AND w.player_id=(x->>'player_id')::uuid)),'[]'::jsonb);
END $$;

CREATE OR REPLACE FUNCTION public.optsch_supercup_withdraw_2027(p_edition_id uuid,p_player_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $$
DECLARE e public.supercup_editions%rowtype;
BEGIN
 IF auth.uid() IS NULL OR NOT public.optsch_is_module_manager('supercup') THEN RAISE EXCEPTION 'Geen Supercupbeheerrechten' USING ERRCODE='42501';END IF;
 SELECT * INTO e FROM public.supercup_editions WHERE id=p_edition_id FOR UPDATE;
 IF e.id IS NULL OR e.archived_at IS NOT NULL OR e.status='afgerond' OR NOT optsch_cup_dates.is_2027(e.id) OR NOT optsch_cup_dates.rule2027_finalized(e.id) THEN RAISE EXCEPTION 'De deelnemerslijst is niet definitief of de editie is afgesloten';END IF;
 IF NOT EXISTS(SELECT 1 FROM public.supercup_qualifiers q WHERE q.edition_id=e.id AND q.player_id=p_player_id) THEN RAISE EXCEPTION 'Speler is niet geplaatst';END IF;
 INSERT INTO optsch_cup_dates.rule2027_withdrawals(edition_id,player_id,withdrawn_by) VALUES(e.id,p_player_id,auth.uid());
 DELETE FROM public.supercup_qualifiers WHERE edition_id=e.id AND player_id=p_player_id;
 DELETE FROM optsch_cup_dates.availability WHERE edition_id=e.id AND player_id=p_player_id;
END $$;
REVOKE ALL ON FUNCTION public.optsch_supercup_withdraw_2027(uuid,uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.optsch_supercup_withdraw_2027(uuid,uuid) TO authenticated;
REVOKE ALL ON FUNCTION optsch_cup_dates.rule2027_allocate(uuid),optsch_cup_dates.rule2027_active_assignments(uuid),optsch_cup_dates.rule2027_ready(uuid),optsch_cup_dates.rule2027_finalized(uuid),optsch_cup_dates.is_2027(uuid) FROM PUBLIC,anon,authenticated;

;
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
 WHERE s.year=2027 AND s.variable_rules->>'regulation_version'='2027' AND w.rank_position<=2
 ), candidates AS (SELECT * FROM rank_places UNION ALL SELECT * FROM new_rank_places UNION ALL SELECT * FROM finale_places UNION ALL SELECT * FROM osc_places)
 SELECT DISTINCT c.kind,p.id,p.display_name,c.season_id,c.position FROM candidates c
 LEFT JOIN public.optsch_player_sources ps ON ps.source=c.source AND ps.source_player_id=c.source_id
 LEFT JOIN public.optsch_players p ON p.id=ps.player_id
$function$

;
CREATE OR REPLACE FUNCTION optsch_cup_dates.validate_sources(v jsonb)
 RETURNS void
 LANGUAGE plpgsql
 IMMUTABLE
 SET search_path TO ''
AS $function$
BEGIN
 IF jsonb_typeof(v) IS DISTINCT FROM 'array' OR jsonb_array_length(v) NOT BETWEEN 3 AND 16 THEN RAISE EXCEPTION 'Kies 3–16 aangesloten competities';END IF;
 IF EXISTS(SELECT 1 FROM jsonb_array_elements(v) x WHERE jsonb_typeof(x) IS DISTINCT FROM 'object' OR coalesce(x->>'key','') !~ '^(ranking|osc|ranking_finale|ranking_period_[1-4]|extra_[a-z0-9_]{1,48})$' OR length(btrim(coalesce(x->>'label',''))) NOT BETWEEN 1 AND 80 OR (x->>'key' IN ('ranking','osc','ranking_finale') AND x->>'label' IS DISTINCT FROM (SELECT d->>'label' FROM jsonb_array_elements(optsch_cup_dates.default_sources()) d WHERE d->>'key'=x->>'key'))) THEN RAISE EXCEPTION 'Ongeldige competitienaam of sleutel';END IF;
 IF (SELECT count(DISTINCT x->>'key') FROM jsonb_array_elements(v) x)<>jsonb_array_length(v) OR (SELECT count(DISTINCT lower(btrim(x->>'label'))) FROM jsonb_array_elements(v) x)<>jsonb_array_length(v) THEN RAISE EXCEPTION 'Elke competitie moet uniek zijn';END IF;
 IF (SELECT count(*) FROM jsonb_array_elements(v) x WHERE x->>'key' IN ('ranking','osc','ranking_finale'))<>3 THEN RAISE EXCEPTION 'De drie bestaande competities blijven aangesloten';END IF;
END $function$

;
CREATE OR REPLACE FUNCTION optsch_season_internal.validate_variable_rules(p_module text, cfg jsonb)
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
DECLARE n numeric; k text; a jsonb; total numeric;
BEGIN




 IF p_module='supercup' THEN PERFORM optsch_cup_dates.validate_sources(coalesce(cfg->'qualification_sources',optsch_cup_dates.default_sources())); END IF; IF p_module='ranking' THEN IF cfg?'payments_enabled' AND jsonb_typeof(cfg->'payments_enabled') IS DISTINCT FROM 'boolean' THEN RAISE EXCEPTION 'Ongeldige betaalinstelling';END IF;
  IF coalesce(cfg->>'summer_before_format','pending') NOT IN ('pending','normal','team_event') OR coalesce(cfg->>'summer_after_format','pending') NOT IN ('pending','normal','team_event') OR (cfg->>'summer_before_format'='team_event' AND cfg->>'summer_after_format'='team_event') THEN RAISE EXCEPTION 'Ongeldige invulling speciale zomerrondes (maximaal één Team Event)';END IF;
  IF length(coalesce(cfg->>'summer_before_name',''))>80 OR length(coalesce(cfg->>'summer_after_name',''))>80 THEN RAISE EXCEPTION 'Naam speciale ronde is te lang';END IF;
  IF (cfg?'summer_before_double' AND jsonb_typeof(cfg->'summer_before_double')<>'boolean') OR (cfg?'summer_after_double' AND jsonb_typeof(cfg->'summer_after_double')<>'boolean') THEN RAISE EXCEPTION 'Ongeldige keuze dubbele punten';END IF;
 
  IF cfg->>'regulation_version'='2027' THEN
  IF (cfg->>'best_results_count')::int IS DISTINCT FROM 24 OR (cfg->>'round_count')::int IS DISTINCT FROM 34
   OR (cfg->>'max_finalists')::int IS DISTINCT FROM 27 OR (cfg->>'max_waitlist')::int IS DISTINCT FROM 5
   OR (cfg->>'period_bonus_stack')::int IS DISTINCT FROM 2000 OR (cfg->>'direct_period_finalists')::boolean IS DISTINCT FROM true
   OR coalesce((cfg->>'summer_before_double')::boolean,false) OR coalesce((cfg->>'summer_after_double')::boolean,false)
   OR jsonb_array_length(cfg->'periods') IS DISTINCT FROM 4 OR EXISTS(SELECT 1 FROM jsonb_array_elements(cfg->'periods') p WHERE jsonb_array_length(p->'rounds')<>8 OR (p->>'best')::int<>6)
  THEN RAISE EXCEPTION 'De goedgekeurde Rankingregels van 2027 staan vast';END IF;
 END IF;
 IF cfg?'host_fee_thresholds' THEN
   IF jsonb_typeof(cfg->'host_fee_thresholds')<>'array' OR jsonb_array_length(cfg->'host_fee_thresholds')<>3 OR EXISTS(SELECT 1 FROM jsonb_array_elements(cfg->'host_fee_thresholds') x WHERE jsonb_typeof(x)<>'number' OR x::text::numeric NOT BETWEEN 1 AND 90 OR x::text::numeric<>trunc(x::text::numeric)) OR (cfg#>>'{host_fee_thresholds,0}')::int>=(cfg#>>'{host_fee_thresholds,1}')::int OR (cfg#>>'{host_fee_thresholds,1}')::int>=(cfg#>>'{host_fee_thresholds,2}')::int THEN RAISE EXCEPTION 'Kostenstaffel vereist drie oplopende deelnemersgrenzen';END IF;
  END IF;
 
  IF cfg?'periods' THEN
   IF jsonb_typeof(cfg->'periods')<>'array' OR jsonb_array_length(cfg->'periods')>12 THEN RAISE EXCEPTION 'Maximaal twaalf Rankingperiodes';END IF;
   IF EXISTS(SELECT 1 FROM jsonb_array_elements(cfg->'periods') p WHERE jsonb_typeof(p)<>'object' OR jsonb_typeof(p->'rounds') IS DISTINCT FROM 'array' OR coalesce((p->>'best')::numeric,0)<1 OR (p->>'best')::numeric<>trunc((p->>'best')::numeric) OR (p->>'best')::numeric>jsonb_array_length(p->'rounds')) THEN RAISE EXCEPTION 'Ongeldige periode of aantal meetellende perioderesultaten';END IF;
   IF EXISTS(SELECT 1 FROM jsonb_array_elements(cfg->'periods') p CROSS JOIN LATERAL jsonb_array_elements(p->'rounds') r WHERE jsonb_typeof(r)<>'number' OR r::text::numeric<>trunc(r::text::numeric) OR r::text::numeric NOT BETWEEN 1 AND coalesce((cfg->>'round_count')::int,34)) THEN RAISE EXCEPTION 'Ongeldig rondenummer in een periode';END IF;
   IF EXISTS(SELECT r FROM jsonb_array_elements(cfg->'periods') p CROSS JOIN LATERAL jsonb_array_elements(p->'rounds') r GROUP BY r HAVING count(*)>1) THEN RAISE EXCEPTION 'Een ronde mag in maximaal één periode vallen';END IF;
   IF coalesce((cfg->>'direct_period_finalists')::boolean,false) AND jsonb_array_length(cfg->'periods')>coalesce((cfg->>'max_finalists')::int,27) THEN RAISE EXCEPTION 'Meer periodeplaatsen dan finaleplaatsen';END IF;
  END IF;
  IF cfg?'final_payout_percentages' AND (jsonb_typeof(cfg->'final_payout_percentages')<>'array' OR jsonb_array_length(cfg->'final_payout_percentages')<>9 OR EXISTS(SELECT 1 FROM jsonb_array_elements(cfg->'final_payout_percentages') x WHERE jsonb_typeof(x)<>'number' OR x::text::numeric NOT BETWEEN 0 AND 100) OR (SELECT sum(x::text::numeric) FROM jsonb_array_elements(cfg->'final_payout_percentages') x)<>100) THEN RAISE EXCEPTION 'Finaleprijzen moeten negen percentages bevatten die samen 100%% zijn';END IF;
 
  IF coalesce((cfg->>'special_multiplier')::numeric,2) NOT BETWEEN 1 AND 10 OR coalesce((cfg->>'special_multiplier')::numeric,2)<>trunc(coalesce((cfg->>'special_multiplier')::numeric,2)) THEN RAISE EXCEPTION 'Ongeldige puntenfactor';END IF;
  IF cfg?'bonus_points' THEN
   IF jsonb_typeof(cfg->'bonus_points')<>'array' OR jsonb_array_length(cfg->'bonus_points') NOT BETWEEN 1 AND 9 OR EXISTS(SELECT 1 FROM jsonb_array_elements(cfg->'bonus_points') x WHERE jsonb_typeof(x)<>'number' OR x::text::numeric NOT BETWEEN 0 AND 100 OR x::text::numeric<>trunc(x::text::numeric)) THEN RAISE EXCEPTION 'Ongeldige bonuspunten';END IF;
  END IF;
  IF cfg?'host_fees' THEN
   IF jsonb_typeof(cfg->'host_fees')<>'array' OR jsonb_array_length(cfg->'host_fees')<>4 OR EXISTS(SELECT 1 FROM jsonb_array_elements(cfg->'host_fees') x WHERE jsonb_typeof(x)<>'number' OR x::text::numeric NOT BETWEEN 0 AND 1000 OR mod(x::text::numeric*100,25)<>0) THEN RAISE EXCEPTION 'Ongeldige kostenstaffel';END IF;
  END IF;
  IF coalesce((cfg->>'team_fee')::numeric,15) NOT BETWEEN 0 AND 1000 OR mod(coalesce((cfg->>'team_fee')::numeric,15)*100,50)<>0 THEN RAISE EXCEPTION 'Ongeldige Team Event-kosten';END IF;
  IF coalesce((cfg->>'paid_percentage')::numeric,15) NOT BETWEEN 1 AND 100 THEN RAISE EXCEPTION 'Ongeldig ITM-percentage';END IF;
  IF coalesce((cfg->>'max_paid_places')::numeric,6) NOT BETWEEN 1 AND 6 OR coalesce((cfg->>'max_paid_places')::numeric,6)<>trunc(coalesce((cfg->>'max_paid_places')::numeric,6)) THEN RAISE EXCEPTION 'Kies 1–6 betaalde plaatsen';END IF;
  FOR k IN SELECT unnest(ARRAY['payout_1','payout_2','payout_3','payout_4','payout_5','payout_6']) LOOP
   a:=cfg->k;
   IF a IS NULL THEN CONTINUE;END IF;
   IF jsonb_typeof(a)<>'array' OR jsonb_array_length(a)<>right(k,1)::int OR EXISTS(SELECT 1 FROM jsonb_array_elements(a) x WHERE jsonb_typeof(x)<>'number' OR x::text::numeric NOT BETWEEN 0 AND 100) OR (SELECT sum(x::text::numeric) FROM jsonb_array_elements(a) x)<>100 THEN RAISE EXCEPTION 'Ongeldige dagprijzen: %',k;END IF;
  END LOOP;
 
  FOR k,n IN SELECT key,value::numeric FROM jsonb_each_text(cfg) WHERE key IN ('round_count','cycle_days','double_every','max_finalists','max_waitlist','base_final_stack','total_final_stack') LOOP
   IF n<>trunc(n) OR n<(CASE k WHEN 'max_waitlist' THEN 0 WHEN 'base_final_stack' THEN 100 WHEN 'total_final_stack' THEN 1000 ELSE 1 END) OR n>(CASE k WHEN 'round_count' THEN 70 WHEN 'cycle_days' THEN 14 WHEN 'double_every' THEN 70 WHEN 'max_finalists' THEN 90 WHEN 'max_waitlist' THEN 90 ELSE 100000000 END) THEN RAISE EXCEPTION 'Ongeldige instelling: %',k;END IF;
  END LOOP;
  IF coalesce((cfg->>'round_count')::int,34)<coalesce((cfg->>'best_results_count')::int,22) THEN RAISE EXCEPTION 'Meer meetellende resultaten dan voorrondes';END IF;
  IF coalesce((cfg->>'base_final_stack')::bigint,20000)*coalesce((cfg->>'max_finalists')::int,27)>coalesce((cfg->>'total_final_stack')::int,1350000) OR mod(coalesce((cfg->>'base_final_stack')::int,20000),100)<>0 OR mod(coalesce((cfg->>'total_final_stack')::int,1350000),100)<>0 THEN RAISE EXCEPTION 'Finalestacks moeten veelvouden van 100 zijn en de totale stack moet alle basisstacks dekken';END IF;
 ELSIF p_module='osc' THEN
  FOR k IN SELECT unnest(ARRAY['round_pot_percentages','preliminary_payout_percentages','voorronde_payout_percentages','kwartfinale_payout_percentages','halve_finale_payout_percentages','final_payout_percentages']) LOOP
   a:=cfg->k;
   IF a IS NULL THEN CONTINUE;END IF;
   IF jsonb_typeof(a)<>'array' OR jsonb_array_length(a)<>(CASE k WHEN 'round_pot_percentages' THEN 4 WHEN 'final_payout_percentages' THEN 9 ELSE 3 END) THEN RAISE EXCEPTION 'Onjuist aantal percentages: %',k;END IF;
   IF EXISTS(SELECT 1 FROM jsonb_array_elements(a) x WHERE jsonb_typeof(x)<>'number' OR x::text::numeric<0 OR x::text::numeric>100) THEN RAISE EXCEPTION 'Ongeldig percentage';END IF;
   SELECT sum(x::text::numeric) INTO total FROM jsonb_array_elements(a) x;
   IF total<>100 THEN RAISE EXCEPTION 'Percentages moeten samen 100%% zijn: %',k;END IF;
  END LOOP;
 END IF;
END;
$function$

;
CREATE OR REPLACE FUNCTION optsch_cup_dates.sync_qualifiers(p_edition_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
DECLARE e public.supercup_editions%rowtype; r record; chosen jsonb; prior uuid[]; current_ids uuid[];
BEGIN
 SELECT * INTO e FROM public.supercup_editions WHERE id=p_edition_id FOR UPDATE;
 IF e.id IS NULL OR e.archived_at IS NOT NULL OR e.status='afgerond' OR e.date_confirmed_at IS NOT NULL THEN RETURN;END IF;
 IF optsch_cup_dates.is_2027(e.id) THEN chosen:=optsch_cup_dates.rule2027_active_assignments(e.id); ELSE
 SELECT coalesce(jsonb_agg(to_jsonb(a)),'[]'::jsonb) INTO chosen
 FROM optsch_cup_dates.allocate_slots((SELECT coalesce(jsonb_agg(to_jsonb(p)),'[]'::jsonb) FROM optsch_cup_dates.full_pool(e.id) p),e.qualification_sources) a; END IF;
 SELECT coalesce(array_agg(DISTINCT q.player_id) FILTER(WHERE q.player_id IS NOT NULL),'{}'::uuid[]) INTO prior FROM public.supercup_qualifiers q WHERE q.edition_id=e.id;
 -- Replace stale assignments, keeping slot IDs and ballots of players still qualified.
 FOR r IN SELECT * FROM jsonb_to_recordset(chosen) AS x(qualification text,player_id uuid,player_name text,source_season_id uuid,source_position int) LOOP
 INSERT INTO public.supercup_qualifiers(edition_id,qualification,player_id,player_name_snapshot,source_season_id,source_position)
 VALUES(e.id,r.qualification,r.player_id,r.player_name,r.source_season_id,r.source_position)
 ON CONFLICT(edition_id,qualification) DO UPDATE SET player_id=excluded.player_id,player_name_snapshot=excluded.player_name_snapshot,source_season_id=excluded.source_season_id,source_position=excluded.source_position
 WHERE (supercup_qualifiers.player_id,supercup_qualifiers.source_season_id,supercup_qualifiers.source_position,supercup_qualifiers.player_name_snapshot) IS DISTINCT FROM (excluded.player_id,excluded.source_season_id,excluded.source_position,excluded.player_name_snapshot);
 END LOOP;
 -- If a slot is not yet available, do not move a player across competitions to fill it.
 DELETE FROM public.supercup_qualifiers q WHERE q.edition_id=e.id AND NOT EXISTS(SELECT 1 FROM jsonb_array_elements(chosen) j WHERE j->>'qualification'=q.qualification);
 SELECT coalesce(array_agg(DISTINCT q.player_id),'{}'::uuid[]) INTO current_ids FROM public.supercup_qualifiers q WHERE q.edition_id=e.id AND q.player_id IS NOT NULL;
 -- Ballots from players no longer qualified must not influence the date.
 DELETE FROM optsch_cup_dates.availability a WHERE a.edition_id=e.id AND NOT a.player_id=ANY(current_ids);
END $function$

;
CREATE OR REPLACE FUNCTION optsch_cup_dates.resolve(p_edition_id uuid)
 RETURNS boolean
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
DECLARE e public.supercup_editions%rowtype; f date; today date:=(now() AT TIME ZONE 'Europe/Amsterdam')::date; target int; proposed date; chosen date; n int; reason text; due timestamptz;
BEGIN
 SELECT * INTO e FROM public.supercup_editions WHERE id=p_edition_id FOR UPDATE;
 IF e.id IS NULL OR e.archived_at IS NOT NULL OR e.status='afgerond' OR e.date_confirmed_at IS NOT NULL THEN RETURN false;END IF;
 f:=optsch_cup_dates.finale_date(e.id);
 IF f IS NULL OR today<f OR today>f+7 THEN RETURN false;END IF;
 IF optsch_cup_dates.is_2027(e.id) THEN
  IF NOT optsch_cup_dates.rule2027_finalized(e.id) THEN RETURN false;END IF;
  SELECT count(DISTINCT player_id) INTO target FROM public.supercup_qualifiers WHERE edition_id=e.id; IF target=0 THEN RETURN false;END IF;
 ELSE target:=jsonb_array_length(e.qualification_sources); IF (SELECT count(DISTINCT player_id) FROM public.supercup_qualifiers WHERE edition_id=e.id)<>target THEN RETURN false;END IF;END IF;
 proposed:=f+7;due:=optsch_cup_dates.deadline(f);
 SELECT count(*) INTO n FROM optsch_cup_dates.availability a WHERE a.edition_id=e.id AND a.finale_date=f AND EXISTS(SELECT 1 FROM public.supercup_qualifiers q WHERE q.edition_id=e.id AND q.player_id=a.player_id);
 IF n<target AND now()<due+interval '1 minute' THEN RETURN false;END IF;
 IF n>0 THEN
  SELECT d::date INTO chosen FROM generate_series(f+1,f+14,'1 day'::interval) d
  WHERE d::date>=today AND (SELECT count(*) FROM optsch_cup_dates.availability a WHERE a.edition_id=e.id AND a.finale_date=f AND d::date=ANY(a.available_dates) AND EXISTS(SELECT 1 FROM public.supercup_qualifiers q WHERE q.edition_id=e.id AND q.player_id=a.player_id))=n
  ORDER BY abs(d::date-proposed),d LIMIT 1;
 END IF;
 IF n=0 THEN chosen:=proposed;reason:='fallback_no_responses';
 ELSIF chosen IS NULL THEN chosen:=proposed;reason:='fallback_no_common';
 ELSIF n<target THEN reason:='respondents_availability';
 ELSIF chosen=proposed THEN reason:='proposal_unanimous';
 ELSE reason:='common_availability';END IF;
 UPDATE public.supercup_editions SET event_date=chosen,start_time=coalesce(optsch_cup_dates.start_time(e.id,f),time '20:00'),date_confirmed_at=now(),date_selection_reason=reason,updated_at=now() WHERE id=e.id;
 RETURN true;
END $function$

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
 RETURN jsonb_build_object('finale_date',f,'proposal_date',f+7,'first_date',f+1,'last_date',f+14,'deadline',f+3,'deadline_at',optsch_cup_dates.deadline(f),'today',today,'qualified',n,'target',CASE WHEN optsch_cup_dates.is_2027(e.id) AND optsch_cup_dates.rule2027_finalized(e.id) THEN n ELSE jsonb_array_length(e.qualification_sources) END,'qualifications_finalized',CASE WHEN optsch_cup_dates.is_2027(e.id) THEN optsch_cup_dates.rule2027_finalized(e.id) ELSE n=jsonb_array_length(e.qualification_sources) END,'submitted',votes,'mine',eligible,'my_dates',CASE WHEN eligible THEN mine ELSE NULL END,'can_submit',eligible AND f IS NOT NULL AND now()<optsch_cup_dates.deadline(f)+interval '1 minute' AND e.archived_at IS NULL AND e.status<>'afgerond' AND e.date_confirmed_at IS NULL,'confirmed_date',CASE WHEN e.date_confirmed_at IS NOT NULL THEN e.event_date END,'reason',e.date_selection_reason,'start_time',e.start_time,'my_start_time',CASE WHEN eligible THEN (SELECT to_char(a.preferred_start,'HH24:MI') FROM optsch_cup_dates.availability a WHERE a.edition_id=e.id AND a.player_id=me AND a.finale_date=f) ELSE NULL END,'can_reschedule',public.optsch_is_module_manager('supercup') AND e.date_confirmed_at IS NOT NULL AND e.archived_at IS NULL AND e.status<>'afgerond','late',e.date_confirmed_at IS NULL AND f IS NOT NULL AND today>f+7);
END $function$

;
CREATE OR REPLACE FUNCTION public.supercup_save_results(p_edition_id uuid, p_results jsonb)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE e public.supercup_editions%rowtype; n int;
BEGIN
 IF NOT public.optsch_is_module_manager('supercup') THEN RAISE EXCEPTION 'Geen Supercupbeheerrechten' USING ERRCODE='42501';END IF;
 SELECT * INTO e FROM public.supercup_editions WHERE id=p_edition_id FOR UPDATE;
 IF e.id IS NULL THEN RAISE EXCEPTION 'Editie niet gevonden';END IF;
 IF optsch_cup_dates.is_2027(e.id) THEN IF NOT optsch_cup_dates.rule2027_finalized(e.id) THEN RAISE EXCEPTION 'De kwalificaties zijn nog niet definitief';END IF;SELECT count(*) INTO n FROM public.supercup_qualifiers WHERE edition_id=e.id;IF n=0 THEN RAISE EXCEPTION 'Geen deelnemers';END IF; ELSE n:=jsonb_array_length(e.qualification_sources);END IF;
 IF jsonb_typeof(p_results) IS DISTINCT FROM 'array' OR jsonb_array_length(p_results)<>n THEN RAISE EXCEPTION 'Vul alle % eindposities in',n;END IF;
 IF (SELECT count(DISTINCT player_id) FROM public.supercup_qualifiers WHERE edition_id=e.id)<>n THEN RAISE EXCEPTION 'Nog niet alle deelnemers zijn gekwalificeerd';END IF;
 IF EXISTS(SELECT 1 FROM jsonb_array_elements(p_results) x WHERE coalesce(x->>'position','') !~ '^[0-9]{1,2}$' OR coalesce((x->>'position')::int,0) NOT BETWEEN 1 AND n)
 OR (SELECT count(DISTINCT (x->>'position')::int) FROM jsonb_array_elements(p_results) x)<>n
 OR (SELECT count(DISTINCT x->>'id') FROM jsonb_array_elements(p_results) x)<>n
 OR (SELECT count(*) FROM public.supercup_qualifiers q JOIN jsonb_array_elements(p_results) x ON x->>'id'=q.id::text WHERE q.edition_id=e.id)<>n THEN RAISE EXCEPTION 'Ongeldige deelnemers of dubbele eindposities';END IF;
 UPDATE public.supercup_qualifiers q SET finish_position=(x->>'position')::smallint FROM jsonb_array_elements(p_results) x WHERE q.edition_id=e.id AND q.id::text=x->>'id';
 UPDATE public.supercup_editions SET status='afgerond',updated_at=now() WHERE id=e.id;
END $function$

;
CREATE OR REPLACE FUNCTION public.optsch_supercup_confirm_date(p_edition_id uuid, p_date date)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
BEGIN
 IF auth.uid() IS NULL OR NOT public.optsch_is_module_manager('supercup') THEN RAISE EXCEPTION 'Geen Supercupbeheerrechten';END IF;
 IF p_date IS NULL OR p_date<(now() AT TIME ZONE 'Europe/Amsterdam')::date THEN RAISE EXCEPTION 'Kies een geldige toekomstige datum';END IF;
 IF NOT EXISTS(SELECT 1 FROM public.supercup_editions e WHERE e.id=p_edition_id AND e.archived_at IS NULL AND e.status<>'afgerond') THEN RAISE EXCEPTION 'Geen actieve Supercupeditie';END IF;
 IF optsch_cup_dates.is_2027(p_edition_id) THEN IF NOT optsch_cup_dates.rule2027_finalized(p_edition_id) OR NOT EXISTS(SELECT 1 FROM public.supercup_qualifiers WHERE edition_id=p_edition_id) THEN RAISE EXCEPTION 'Leg de datum pas vast zodra de kwalificaties definitief zijn';END IF;
 ELSE IF (SELECT count(DISTINCT player_id) FROM public.supercup_qualifiers WHERE edition_id=p_edition_id AND player_id IS NOT NULL)<3 THEN RAISE EXCEPTION 'Leg de datum vast zodra alle drie deelnemers gekwalificeerd zijn';END IF;END IF;
 UPDATE public.supercup_editions SET event_date=p_date,date_confirmed_at=now(),updated_at=now() WHERE id=p_edition_id AND archived_at IS NULL;
END
$function$

;