-- Isolated PostgreSQL fixture: column definitions from the production schema, NO production rows.
CREATE SCHEMA extensions; CREATE EXTENSION pgcrypto WITH SCHEMA extensions;
CREATE SCHEMA osc; CREATE SCHEMA optsch_season_internal; CREATE SCHEMA optsch_cup_dates; CREATE SCHEMA auth;
CREATE ROLE anon NOLOGIN; CREATE ROLE authenticated NOLOGIN;
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT '00000000-0000-0000-0000-000000000001'::uuid $$;
CREATE FUNCTION public.optsch_is_module_manager(text) RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT true $$;
CREATE FUNCTION public.optsch_is_approved_user() RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT true $$;
CREATE FUNCTION optsch_cup_dates.my_player() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT auth.uid() $$;
CREATE TABLE optsch_cup_dates.availability ("edition_id" uuid NOT NULL,
"player_id" uuid NOT NULL,
"finale_date" date NOT NULL,
"available_dates" date[] NOT NULL,
"submitted_at" timestamp with time zone NOT NULL DEFAULT now(),
"preferred_start" time without time zone);
CREATE TABLE optsch_cup_dates.extra_results ("edition_id" uuid NOT NULL,
"competition_key" text NOT NULL,
"player_id" uuid NOT NULL,
"position" integer NOT NULL);
CREATE TABLE osc.seasons ("id" uuid NOT NULL DEFAULT gen_random_uuid(),
"naam" text NOT NULL,
"status" text NOT NULL DEFAULT 'concept'::text,
"inschrijving_deadline" timestamp with time zone,
"buy_in" numeric NOT NULL DEFAULT 15.00,
"kosten" numeric NOT NULL DEFAULT 0.00,
"max_spelers" integer NOT NULL DEFAULT 63,
"max_sng_ronde1" integer NOT NULL DEFAULT 7,
"instellingen_json" jsonb NOT NULL DEFAULT '{}'::jsonb,
"created_at" timestamp with time zone NOT NULL DEFAULT now(),
"jaar" integer, PRIMARY KEY(id));
CREATE TABLE osc.sng_players ("id" uuid NOT NULL DEFAULT gen_random_uuid(),
"sng_id" uuid NOT NULL,
"player_id" uuid NOT NULL,
"positie" integer,
"stack_bij_uitschakeling" integer,
"busts" integer NOT NULL DEFAULT 0,
"status" text NOT NULL DEFAULT 'ingedeeld'::text,
"payout" numeric,
"created_at" timestamp with time zone NOT NULL DEFAULT now(),
"eindpositie" integer,
"geplaatst" boolean DEFAULT false,
"season_id" uuid,
"round_id" uuid,
"stack_bij_eliminatie" integer, PRIMARY KEY(id));
CREATE TABLE osc.sngs ("id" uuid NOT NULL DEFAULT gen_random_uuid(),
"round_id" uuid NOT NULL,
"naam" text NOT NULL,
"datum" timestamp with time zone,
"status" text NOT NULL DEFAULT 'concept'::text,
"locked" boolean NOT NULL DEFAULT false,
"exported_at" timestamp with time zone,
"created_at" timestamp with time zone NOT NULL DEFAULT now(),
"ronde_type" text,
"season_id" uuid,
"notitie" text, PRIMARY KEY(id));
CREATE TABLE public.declined_finalists ("id" uuid NOT NULL DEFAULT gen_random_uuid(),
"season_id" uuid,
"player_id" uuid,
"player_name" text NOT NULL,
"created_at" timestamp with time zone DEFAULT now(), PRIMARY KEY(id));
CREATE TABLE public.final_results ("id" uuid NOT NULL DEFAULT gen_random_uuid(),
"season_id" uuid,
"position" integer NOT NULL,
"player_id" uuid,
"player_name" text,
"prize" numeric(10,2) NOT NULL DEFAULT 0,
"created_at" timestamp with time zone DEFAULT now(), PRIMARY KEY(id));
CREATE TABLE public.finale_qualifications ("id" uuid NOT NULL DEFAULT gen_random_uuid(),
"season_id" uuid NOT NULL,
"player_id" uuid NOT NULL,
"rank_position" integer NOT NULL,
"qualification_type" text NOT NULL,
"created_at" timestamp with time zone NOT NULL DEFAULT now(),
"updated_at" timestamp with time zone NOT NULL DEFAULT now(),
"qualification_reason" text, PRIMARY KEY(id));
CREATE TABLE public.finale_registrations ("id" uuid NOT NULL DEFAULT gen_random_uuid(),
"season_id" uuid NOT NULL,
"player_id" uuid NOT NULL,
"status" text NOT NULL,
"responded_at" timestamp with time zone NOT NULL DEFAULT now(),
"created_at" timestamp with time zone NOT NULL DEFAULT now(),
"source" text NOT NULL DEFAULT 'player'::text,
"guest_count" smallint,
"volunteer_dealer" boolean, PRIMARY KEY(id));
CREATE TABLE public.finale_settings ("id" uuid NOT NULL DEFAULT gen_random_uuid(),
"season_id" uuid,
"finale_locked" boolean NOT NULL DEFAULT false,
"created_at" timestamp with time zone DEFAULT now(),
"response_deadline_at" timestamp with time zone, PRIMARY KEY(id));
CREATE TABLE public.optsch_joint_season_plans ("id" uuid NOT NULL DEFAULT gen_random_uuid(),
"year" integer NOT NULL,
"status" text NOT NULL DEFAULT 'concept'::text,
"settings" jsonb NOT NULL DEFAULT '{}'::jsonb,
"calendar" jsonb NOT NULL DEFAULT '[]'::jsonb,
"created_by" uuid,
"created_at" timestamp with time zone NOT NULL DEFAULT now(),
"updated_at" timestamp with time zone NOT NULL DEFAULT now(),
"activated_at" timestamp with time zone,
"ranking_season_id" uuid,
"osc_season_id" uuid,
"supercup_edition_id" uuid,
"revision" integer NOT NULL DEFAULT 1,
"settings_revisions" jsonb NOT NULL DEFAULT '{"osc": 1, "ranking": 1, "supercup": 1}'::jsonb, PRIMARY KEY(id));
CREATE TABLE public.optsch_player_sources ("source" text NOT NULL,
"source_player_id" uuid NOT NULL,
"player_id" uuid NOT NULL,
"match_method" text NOT NULL,
"created_at" timestamp with time zone NOT NULL DEFAULT now());
CREATE TABLE public.optsch_players ("id" uuid NOT NULL DEFAULT gen_random_uuid(),
"display_name" text NOT NULL,
"created_at" timestamp with time zone NOT NULL DEFAULT now(), PRIMARY KEY(id));
CREATE TABLE public.players ("id" uuid NOT NULL DEFAULT gen_random_uuid(),
"season_id" uuid,
"name" text NOT NULL,
"active" boolean NOT NULL DEFAULT true,
"created_at" timestamp with time zone DEFAULT now(),
"preferred_name" text,
"payment_code" text, PRIMARY KEY(id));
CREATE TABLE public.profiles ("id" uuid NOT NULL,
"email" text,
"display_name" text,
"role" text NOT NULL DEFAULT 'viewer'::text,
"created_at" timestamp with time zone DEFAULT now(),
"player_id" uuid,
"financial_stats_enabled" boolean NOT NULL DEFAULT false,
"first_name" text,
"last_name" text, PRIMARY KEY(id));
CREATE TABLE public.round_results ("id" uuid NOT NULL DEFAULT gen_random_uuid(),
"season_id" uuid,
"round_id" uuid,
"round_number" integer NOT NULL,
"position" integer NOT NULL,
"player_id" uuid,
"player_name" text,
"points" integer NOT NULL DEFAULT 0,
"prize" numeric(10,2) NOT NULL DEFAULT 0,
"created_at" timestamp with time zone DEFAULT now(), PRIMARY KEY(id));
CREATE TABLE public.rounds ("id" uuid NOT NULL DEFAULT gen_random_uuid(),
"season_id" uuid,
"round_number" integer NOT NULL,
"player_count" integer NOT NULL DEFAULT 0,
"double_points" boolean NOT NULL DEFAULT false,
"force_high_fee" boolean NOT NULL DEFAULT false,
"host_not_playing" boolean NOT NULL DEFAULT false,
"created_at" timestamp with time zone DEFAULT now(),
"payment_code" text,
"round_date" timestamp with time zone,
"registration_opens_at" timestamp with time zone,
"registration_closes_at" timestamp with time zone,
"round_type" text NOT NULL DEFAULT 'normal'::text,
"special_slot" text,
"special_name" text,
"period_end" integer, PRIMARY KEY(id));
CREATE TABLE public.seasons ("id" uuid NOT NULL DEFAULT gen_random_uuid(),
"name" text NOT NULL,
"year" integer NOT NULL,
"is_active" boolean NOT NULL DEFAULT true,
"buy_in" numeric(10,2) NOT NULL DEFAULT 7.50,
"max_finalists" integer NOT NULL DEFAULT 27,
"max_waitlist" integer NOT NULL DEFAULT 5,
"best_results_count" integer NOT NULL DEFAULT 20,
"total_final_stack" integer NOT NULL DEFAULT 1350000,
"base_final_stack" integer NOT NULL DEFAULT 20000,
"created_at" timestamp with time zone DEFAULT now(),
"final_pot_contribution" numeric,
"variable_rules" jsonb, PRIMARY KEY(id));
CREATE TABLE public.supercup_editions ("id" uuid NOT NULL DEFAULT gen_random_uuid(),
"year" integer NOT NULL,
"event_date" date,
"status" text NOT NULL DEFAULT 'uitslag_niet_geregistreerd'::text,
"notes" text,
"created_at" timestamp with time zone NOT NULL DEFAULT now(),
"updated_at" timestamp with time zone NOT NULL DEFAULT now(),
"archived_at" timestamp with time zone,
"date_confirmed_at" timestamp with time zone,
"date_selection_reason" text,
"start_time" time without time zone,
"qualification_sources" jsonb NOT NULL DEFAULT '[{"key": "ranking", "label": "Rankingseizoen"}, {"key": "osc", "label": "OSC"}, {"key": "ranking_finale", "label": "Rankingfinale"}]'::jsonb, PRIMARY KEY(id));
CREATE TABLE public.supercup_qualifiers ("id" uuid NOT NULL DEFAULT gen_random_uuid(),
"edition_id" uuid NOT NULL,
"qualification" text NOT NULL,
"player_id" uuid NOT NULL,
"player_name_snapshot" text NOT NULL,
"source_season_id" uuid,
"finish_position" smallint,
"created_at" timestamp with time zone NOT NULL DEFAULT now(),
"source_position" integer, PRIMARY KEY(id));
CREATE TABLE public.team_event_players ("id" uuid NOT NULL DEFAULT gen_random_uuid(),
"season_id" uuid NOT NULL,
"round_id" uuid NOT NULL,
"team_id" uuid NOT NULL,
"tournament_id" uuid NOT NULL,
"player_id" uuid NOT NULL,
"finish_position" integer,
"base_points" integer NOT NULL DEFAULT 0,
"bonus_points" integer NOT NULL DEFAULT 0,
"total_points" integer NOT NULL DEFAULT 0,
"created_at" timestamp with time zone NOT NULL DEFAULT now(),
"prize" numeric(10,2) NOT NULL DEFAULT 0, PRIMARY KEY(id));
CREATE TABLE public.team_event_teams ("id" uuid NOT NULL DEFAULT gen_random_uuid(),
"season_id" uuid NOT NULL,
"round_id" uuid NOT NULL,
"team_number" integer NOT NULL,
"team_name" text,
"base_points" integer NOT NULL DEFAULT 0,
"ranking_points" integer NOT NULL DEFAULT 0,
"final_position" integer,
"created_at" timestamp with time zone NOT NULL DEFAULT now(), PRIMARY KEY(id));
CREATE TABLE public.tournament_schedule ("id" uuid NOT NULL DEFAULT gen_random_uuid(),
"season_id" uuid NOT NULL,
"round_number" integer,
"round_date" timestamp with time zone,
"registration_opens_at" timestamp with time zone,
"registration_closes_at" timestamp with time zone,
"round_type" text NOT NULL DEFAULT 'normal'::text,
"double_points" boolean NOT NULL DEFAULT false,
"force_high_fee" boolean NOT NULL DEFAULT false,
"host_not_playing" boolean NOT NULL DEFAULT false,
"payment_code" text,
"round_id" uuid,
"created_at" timestamp with time zone NOT NULL DEFAULT now(),
"updated_at" timestamp with time zone NOT NULL DEFAULT now(),
"schedule_type" text NOT NULL DEFAULT 'normal'::text,
"finalist_registration_deadline_at" timestamp with time zone,
"waitlist_registration_deadline_at" timestamp with time zone,
"special_slot" text,
"special_name" text,
"period_end" integer, PRIMARY KEY(id));
ALTER TABLE public.supercup_qualifiers ADD CONSTRAINT supercup_qualifiers_qualification_check CHECK(qualification ~ '^(ranking|osc|ranking_finale|extra_[a-z0-9_]{1,48})$');
ALTER TABLE public.supercup_qualifiers ADD UNIQUE(edition_id,qualification);
ALTER TABLE optsch_cup_dates.availability ADD UNIQUE(edition_id,player_id,finale_date);
CREATE OR REPLACE FUNCTION optsch_cup_dates.allocate_slots(p_pool jsonb, p_sources jsonb)
 RETURNS TABLE(qualification text, player_id uuid, player_name text, source_season_id uuid, source_position integer)
 LANGUAGE plpgsql
 IMMUTABLE
 SET search_path TO ''
AS $function$
DECLARE k text; picked uuid[]:='{}'; r record; expected int;
BEGIN
 FOR k IN SELECT x.value->>'key' FROM jsonb_array_elements(p_sources) WITH ORDINALITY x ORDER BY x.ordinality DESC LOOP
  expected:=1;
  FOR r IN SELECT x.* FROM jsonb_to_recordset(coalesce(p_pool,'[]'::jsonb)) AS x(qualification text,player_id uuid,player_name text,source_season_id uuid,source_position int) WHERE x.qualification=k ORDER BY x.source_position,x.player_id LOOP
   IF r.source_position<>expected OR r.player_id IS NULL THEN EXIT;END IF;
   IF NOT r.player_id=ANY(picked) THEN
    qualification:=k;player_id:=r.player_id;player_name:=r.player_name;source_season_id:=r.source_season_id;source_position:=r.source_position;
    picked:=array_append(picked,r.player_id);RETURN NEXT;EXIT;
   END IF;
   expected:=expected+1;
  END LOOP;
 END LOOP;
END $function$
;

CREATE OR REPLACE FUNCTION optsch_cup_dates.start_time(p_edition_id uuid, f date)
 RETURNS time without time zone
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
 SELECT (time '00:00'+make_interval(mins=> (round(avg(extract(epoch FROM coalesce(a.preferred_start,time '20:00'))/60)/15)*15)::int))::time
 FROM (SELECT DISTINCT player_id FROM public.supercup_qualifiers WHERE edition_id=p_edition_id AND player_id IS NOT NULL) q
 LEFT JOIN optsch_cup_dates.availability a ON a.edition_id=p_edition_id AND a.player_id=q.player_id AND a.finale_date=f
$function$
;

CREATE OR REPLACE FUNCTION optsch_cup_dates.deadline(f date)
 RETURNS timestamp with time zone
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO ''
AS $function$
 SELECT (f+3+time '23:59') AT TIME ZONE 'Europe/Amsterdam'
$function$
;

CREATE OR REPLACE FUNCTION optsch_cup_dates.finale_date(p_edition_id uuid)
 RETURNS date
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
 SELECT coalesce(
 (SELECT max((ts.round_date AT TIME ZONE 'Europe/Amsterdam')::date) FROM public.tournament_schedule ts JOIN public.seasons s ON s.id=ts.season_id JOIN public.supercup_editions e ON e.year=s.year WHERE e.id=p_edition_id AND ts.schedule_type='final_confirmed'),
 (SELECT max((ts.round_date AT TIME ZONE 'Europe/Amsterdam')::date) FROM public.tournament_schedule ts JOIN public.seasons s ON s.id=ts.season_id JOIN public.supercup_editions e ON e.year=s.year WHERE e.id=p_edition_id AND ts.schedule_type='final_provisional'))
$function$
;

CREATE OR REPLACE FUNCTION optsch_cup_dates.default_sources()
 RETURNS jsonb
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO ''
AS $function$
 SELECT '[{"key":"ranking","label":"Rankingseizoen"},{"key":"osc","label":"OSC"},{"key":"ranking_finale","label":"Rankingfinale"}]'::jsonb
$function$
;

CREATE OR REPLACE FUNCTION optsch_cup_dates.allocate_slots(p_pool jsonb)
 RETURNS TABLE(qualification text, player_id uuid, player_name text, source_season_id uuid, source_position integer)
 LANGUAGE plpgsql
 IMMUTABLE
 SET search_path TO ''
AS $function$
DECLARE k text; picked uuid[]:='{}'; r record; expected int;
BEGIN
 -- Lowest ranked competition retains its slot first. Every other slot stays in its own standings.
 FOREACH k IN ARRAY ARRAY['ranking_finale','osc','ranking'] LOOP
  expected:=1;
  FOR r IN SELECT x.* FROM jsonb_to_recordset(coalesce(p_pool,'[]'::jsonb)) AS x(qualification text,player_id uuid,player_name text,source_season_id uuid,source_position int) WHERE x.qualification=k ORDER BY x.source_position,x.player_id LOOP
   -- Do not skip unknown identity or missing result positions.
   IF r.source_position<>expected OR r.player_id IS NULL THEN EXIT;END IF;
   IF NOT r.player_id=ANY(picked) THEN
    qualification:=k;player_id:=r.player_id;player_name:=r.player_name;source_season_id:=r.source_season_id;source_position:=r.source_position;
    picked:=array_append(picked,r.player_id);RETURN NEXT;EXIT;
   END IF;
   expected:=expected+1;
  END LOOP;
 END LOOP;
END $function$
;

CREATE OR REPLACE FUNCTION optsch_cup_dates.validate_sources(v jsonb)
 RETURNS void
 LANGUAGE plpgsql
 IMMUTABLE
 SET search_path TO ''
AS $function$
BEGIN
 IF jsonb_typeof(v) IS DISTINCT FROM 'array' OR jsonb_array_length(v) NOT BETWEEN 3 AND 16 THEN RAISE EXCEPTION 'Kies 3–16 aangesloten competities';END IF;
 IF EXISTS(SELECT 1 FROM jsonb_array_elements(v) x WHERE jsonb_typeof(x) IS DISTINCT FROM 'object' OR coalesce(x->>'key','') !~ '^(ranking|osc|ranking_finale|extra_[a-z0-9_]{1,48})$' OR length(btrim(coalesce(x->>'label',''))) NOT BETWEEN 1 AND 80 OR (x->>'key' IN ('ranking','osc','ranking_finale') AND x->>'label' IS DISTINCT FROM (SELECT d->>'label' FROM jsonb_array_elements(optsch_cup_dates.default_sources()) d WHERE d->>'key'=x->>'key'))) THEN RAISE EXCEPTION 'Ongeldige competitienaam of sleutel';END IF;
 IF (SELECT count(DISTINCT x->>'key') FROM jsonb_array_elements(v) x)<>jsonb_array_length(v) OR (SELECT count(DISTINCT lower(btrim(x->>'label'))) FROM jsonb_array_elements(v) x)<>jsonb_array_length(v) THEN RAISE EXCEPTION 'Elke competitie moet uniek zijn';END IF;
 IF (SELECT count(*) FROM jsonb_array_elements(v) x WHERE x->>'key' IN ('ranking','osc','ranking_finale'))<>3 THEN RAISE EXCEPTION 'De drie bestaande competities blijven aangesloten';END IF;
END $function$
;

CREATE OR REPLACE FUNCTION public.optsch_round_score(p_season_id uuid, p_position integer, p_count integer, p_double boolean)
 RETURNS integer
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
 SELECT CASE WHEN p_position BETWEEN 1 AND p_count THEN (p_count-p_position+1+coalesce(CASE WHEN s.variable_rules?'bonus_points' THEN (s.variable_rules->'bonus_points'->>(p_position-1))::int ELSE (ARRAY[15,12,10,8,6,4,3,2,1])[p_position] END,0))*CASE WHEN p_double THEN coalesce((s.variable_rules->>'special_multiplier')::int,2) ELSE 1 END ELSE 0 END FROM public.seasons s WHERE s.id=p_season_id;
$function$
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
 WHERE EXISTS(SELECT 1 FROM public.finale_qualifications fq WHERE fq.season_id=s.id AND fq.rank_position=1)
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
 ), candidates AS (SELECT * FROM rank_places UNION ALL SELECT * FROM finale_places UNION ALL SELECT * FROM osc_places)
 SELECT DISTINCT c.kind,p.id,p.display_name,c.season_id,c.position FROM candidates c
 LEFT JOIN public.optsch_player_sources ps ON ps.source=c.source AND ps.source_player_id=c.source_id
 LEFT JOIN public.optsch_players p ON p.id=ps.player_id
$function$
;

CREATE OR REPLACE FUNCTION optsch_cup_dates.full_pool(p_edition_id uuid)
 RETURNS TABLE(qualification text, player_id uuid, player_name text, source_season_id uuid, source_position integer)
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
 SELECT * FROM optsch_cup_dates.qualification_pool(p_edition_id)
 UNION ALL SELECT r.competition_key,r.player_id,p.display_name,NULL::uuid,r.position FROM optsch_cup_dates.extra_results r JOIN public.optsch_players p ON p.id=r.player_id WHERE r.edition_id=p_edition_id
$function$
;
