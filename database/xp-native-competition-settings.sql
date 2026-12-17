-- XP competition settings are stored as XP integers. Fiscal history is not used
-- by the 2027+ award calculators. The 2027 seed mirrors the approved price rules.
CREATE TABLE IF NOT EXISTS optsch_xp.competition_settings (
  competition text NOT NULL CHECK (competition IN ('ranking','osc','ohc','supercup')),
  season_year integer NOT NULL CHECK (season_year BETWEEN 2027 AND 2200),
  rules jsonb NOT NULL CHECK (jsonb_typeof(rules)='object'),
  revision integer NOT NULL DEFAULT 1,
  PRIMARY KEY (competition,season_year)
);
ALTER TABLE optsch_xp.competition_settings ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON optsch_xp.competition_settings FROM PUBLIC, anon, authenticated;

INSERT INTO optsch_xp.competition_settings(competition,season_year,rules) VALUES
('ranking',2027,'{"round_per_player":500,"final_per_player":250,"host_deductions":[500,600,800,1500],"host_thresholds":[9,18,36],"team_deduction":1500,"paid_percentage":15,"max_paid_places":6,"payout_1":[100],"payout_2":[65,35],"payout_3":[50,30,20],"payout_4":[45,25,18,12],"payout_5":[40,23,16,12,9],"payout_6":[35,22,16,11,9,7],"final_percentages":[21.9,16.81,14.16,11.95,9.95,8.19,6.86,5.53,4.65],"final_deduction":750,"period_award":3000,"season_awards":[5000,4000,3000],"supercup_contribution":7500}'),
('osc',2027,'{"per_player":1500,"deduction":0,"supercup_contribution":1500,"phase_percentages":[25,20,10,45],"preliminary_percentages":[70,30,0],"quarter_percentages":[70,30,0],"semi_percentages":[70,30,0],"final_percentages":[25,16.5,12.5,10.5,8.5,7.5,7,6.5,6]}'),
('ohc',2027,'{"per_player":1250,"deduction":7200,"percentages":[32.1,22.5,14.4,9.4,5.4],"first_gets_remainder":true}'),
('supercup',2027,'{"winner_weight":2,"runner_up_weight":1}')
ON CONFLICT DO NOTHING;

CREATE OR REPLACE FUNCTION optsch_xp.competition_rules(p_competition text,p_year integer)
RETURNS jsonb LANGUAGE sql STABLE SET search_path TO ''
AS $function$
  SELECT s.rules FROM optsch_xp.competition_settings s
  WHERE s.competition=p_competition AND s.season_year<=p_year ORDER BY s.season_year DESC LIMIT 1
$function$;
REVOKE ALL ON FUNCTION optsch_xp.competition_rules(text,integer) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.optsch_competition_xp_settings(p_year integer)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO ''
AS $function$
BEGIN
  IF auth.uid() IS NULL OR public.optsch_is_approved_user() IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'Geen toegang tot XP-instellingen' USING ERRCODE='42501';
  END IF;
  IF p_year IS NULL OR p_year NOT BETWEEN 2027 AND 2200 THEN
    RAISE EXCEPTION 'Ongeldig seizoen' USING ERRCODE='22023';
  END IF;
  RETURN (
    SELECT jsonb_object_agg(c.module,jsonb_build_object(
      'rules',optsch_xp.competition_rules(c.module,p_year),'revision',coalesce(s.revision,0),
      'editable',public.optsch_is_module_manager(c.module) OR public.optsch_is_general_manager()
    ))
    FROM unnest(ARRAY['ranking','osc','ohc','supercup']) AS c(module)
    LEFT JOIN optsch_xp.competition_settings s ON s.competition=c.module AND s.season_year=p_year
  );
END
$function$;

CREATE OR REPLACE FUNCTION public.optsch_save_competition_xp_settings(
  p_competition text,p_year integer,p_revision integer,p_rules jsonb
)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path TO ''
AS $function$
DECLARE
  expected jsonb; k text; v jsonb; elem jsonb; n numeric; total numeric;
  current_revision integer;
BEGIN
  IF p_competition IS NULL OR p_competition NOT IN ('ranking','osc','ohc','supercup')
    OR p_year IS NULL OR p_year NOT BETWEEN 2027 AND 2200 THEN
    RAISE EXCEPTION 'Ongeldige competitie of seizoen' USING ERRCODE='22023';
  END IF;
  IF auth.uid() IS NULL OR public.optsch_is_approved_user() IS DISTINCT FROM true OR
    (public.optsch_is_module_manager(p_competition) OR public.optsch_is_general_manager()) IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'Geen beheerrechten voor deze competitie' USING ERRCODE='42501';
  END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('optsch-xp:'||p_competition||':'||p_year,2027));
  SELECT s.revision INTO current_revision FROM optsch_xp.competition_settings s
  WHERE s.competition=p_competition AND s.season_year=p_year;
  IF p_revision IS DISTINCT FROM coalesce(current_revision,0) THEN
    RAISE EXCEPTION 'De XP-instellingen zijn gewijzigd. Vernieuw eerst.' USING ERRCODE='40001';
  END IF;
  expected:=optsch_xp.competition_rules(p_competition,p_year);
  IF jsonb_typeof(p_rules) IS DISTINCT FROM 'object' OR
    ARRAY(SELECT t FROM jsonb_object_keys(p_rules) t ORDER BY t)
      IS DISTINCT FROM ARRAY(SELECT t FROM jsonb_object_keys(expected) t ORDER BY t) THEN
    RAISE EXCEPTION 'Onbekende of ontbrekende XP-instelling' USING ERRCODE='22023';
  END IF;
  FOR k,v IN SELECT key,value FROM jsonb_each(p_rules) LOOP
    IF jsonb_typeof(v) IS DISTINCT FROM jsonb_typeof(expected->k) THEN
      RAISE EXCEPTION 'Ongeldige XP-instelling: %',k USING ERRCODE='22023';
    END IF;
    IF jsonb_typeof(v)='boolean' THEN CONTINUE; END IF;
    IF jsonb_typeof(v)='number' THEN
      n:=v::text::numeric;
      IF n<0 OR n>10000000 OR n<>trunc(n) OR
        (k IN ('per_player','round_per_player','final_per_player') AND n>100000) OR
        (k='max_paid_places' AND n NOT BETWEEN 1 AND 6) OR
        (k='paid_percentage' AND n NOT BETWEEN 1 AND 100) OR
        (k IN ('per_player','round_per_player','winner_weight','runner_up_weight') AND n=0) THEN
        RAISE EXCEPTION 'Ongeldige XP-instelling: %',k USING ERRCODE='22023';
      END IF;
      CONTINUE;
    END IF;
    IF jsonb_array_length(v)<>jsonb_array_length(expected->k) THEN
      RAISE EXCEPTION 'Onjuist aantal waarden: %',k USING ERRCODE='22023';
    END IF;
    total:=0;
    FOR elem IN SELECT value FROM jsonb_array_elements(v) LOOP
      IF jsonb_typeof(elem)<>'number' THEN RAISE EXCEPTION 'Ongeldige waarde: %',k USING ERRCODE='22023'; END IF;
      n:=elem::text::numeric;
      IF n<0 OR n>10000000 OR (k NOT LIKE '%percentages' AND k NOT LIKE 'payout_%' AND n<>trunc(n)) THEN
        RAISE EXCEPTION 'Ongeldige waarde: %',k USING ERRCODE='22023';
      END IF;
      total:=total+n;
    END LOOP;
    IF p_competition='ohc' AND k='percentages' THEN total:=total+3*(v->>4)::numeric; END IF;
    IF (k LIKE '%percentages' OR k LIKE 'payout_%') AND total<>100 THEN
      RAISE EXCEPTION 'Percentages moeten samen 100 zijn: %',k USING ERRCODE='22023';
    END IF;
    IF k='host_thresholds' AND NOT ((v->>0)::int>0 AND (v->>0)::int<(v->>1)::int AND (v->>1)::int<(v->>2)::int) THEN
      RAISE EXCEPTION 'De deelnemersgrenzen moeten oplopen' USING ERRCODE='22023';
    END IF;
  END LOOP;
  INSERT INTO optsch_xp.competition_settings AS s(competition,season_year,rules)
    VALUES(p_competition,p_year,p_rules)
  ON CONFLICT (competition,season_year) DO UPDATE SET rules=excluded.rules,revision=s.revision+1
  RETURNING revision INTO current_revision;
  RETURN current_revision;
END
$function$;
REVOKE ALL ON FUNCTION public.optsch_competition_xp_settings(integer) FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION public.optsch_save_competition_xp_settings(text,integer,integer,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.optsch_competition_xp_settings(integer) TO authenticated;
GRANT EXECUTE ON FUNCTION public.optsch_save_competition_xp_settings(text,integer,integer,jsonb) TO authenticated;

ALTER TABLE public.rounds ADD COLUMN IF NOT EXISTS xp_split_first_two boolean NOT NULL DEFAULT false;

CREATE OR REPLACE FUNCTION optsch_xp.ranking_round_prizes()
RETURNS TABLE(season_year integer,result_key text,source_player_ref text,xp integer)
LANGUAGE sql STABLE SET search_path TO ''
AS $function$
  WITH rounds AS (
    SELECT r.id,r.player_count,s.year,c.rules,r.round_type,r.xp_split_first_two,
      (c.rules->>'round_per_player')::int AS contribution,
      (c.rules->'host_deductions'->>(
        CASE WHEN r.force_high_fee THEN 3
          WHEN r.player_count<=(c.rules#>>'{host_thresholds,0}')::int THEN 0
          WHEN r.player_count<=(c.rules#>>'{host_thresholds,1}')::int THEN 1
          WHEN r.player_count<=(c.rules#>>'{host_thresholds,2}')::int THEN 2
          ELSE 3 END
      ))::int AS deduction
    FROM public.rounds r JOIN public.seasons s ON s.id=r.season_id
    CROSS JOIN LATERAL (SELECT optsch_xp.competition_rules('ranking',s.year) AS rules) c
    WHERE s.year>=2027 AND r.player_count>0
  ), fields AS (
    SELECT 'round:'||r.id AS key,r.year,r.rules,r.player_count AS field_size,
      greatest(0,r.player_count*r.contribution-r.deduction)::numeric AS pot,r.xp_split_first_two AS split_first_two
    FROM rounds r WHERE r.round_type IS DISTINCT FROM 'team_event'
      AND (SELECT count(*) FROM public.round_results x WHERE x.round_id=r.id AND x.player_id IS NOT NULL AND x.position>0)=r.player_count
    UNION ALL
    SELECT 'team:'||t.tournament_id,r.year,r.rules,count(*)::int,
      greatest(0,r.player_count*r.contribution-(r.rules->>'team_deduction')::int)/2.0,false
    FROM rounds r JOIN public.team_event_players t ON t.round_id=r.id AND t.finish_position>0
    WHERE r.round_type='team_event' AND t.tournament_id IS NOT NULL
      AND (SELECT count(*) FROM public.team_event_players x WHERE x.round_id=r.id AND x.player_id IS NOT NULL AND x.finish_position>0)=r.player_count
    GROUP BY t.tournament_id,r.year,r.rules,r.player_count,r.contribution
  ), configured AS (
    SELECT f.*,least((f.rules->>'max_paid_places')::int,ceil(f.field_size*(f.rules->>'paid_percentage')::numeric/100)::int) AS paid
    FROM fields f
  ), portions AS (
    SELECT f.*,pct.ordinality AS position,25*floor(f.pot*pct.value::numeric/2500) AS base
    FROM configured f CROSS JOIN LATERAL jsonb_array_elements_text(f.rules->('payout_'||f.paid))
      WITH ORDINALITY AS pct(value,ordinality)
  ), distributed AS (
    SELECT p.*,floor((p.pot-sum(p.base) OVER (PARTITION BY p.key))/25)::int AS blocks
    FROM portions p
  ), rounded AS (
    SELECT d.*,
      (d.base+25*(d.blocks/d.paid+CASE WHEN d.position<=mod(d.blocks,d.paid) THEN 1 ELSE 0 END))::int AS award
    FROM distributed d
  ), split AS (
    SELECT r.*,sum(r.award) FILTER (WHERE r.position<=2) OVER (PARTITION BY r.key)::int AS top_two
    FROM rounded r
  ), players AS (
    SELECT 'round:'||r.round_id AS key,r.position,r.player_id FROM public.round_results r
    UNION ALL
    SELECT 'team:'||t.tournament_id,t.finish_position,t.player_id FROM public.team_event_players t
  )
  SELECT a.year,a.key,r.player_id::text,
    CASE WHEN a.split_first_two AND a.paid>=2 AND a.position=1 THEN a.top_two-a.top_two/2
         WHEN a.split_first_two AND a.paid>=2 AND a.position=2 THEN a.top_two/2 ELSE a.award END
  FROM split a JOIN players r ON r.key=a.key AND r.position=a.position
  WHERE r.player_id IS NOT NULL
$function$;

CREATE OR REPLACE FUNCTION optsch_xp.ranking_final_awards()
RETURNS TABLE(season_year integer,result_key text,source_player_ref text,xp integer)
LANGUAGE sql STABLE SET search_path TO ''
AS $function$
  WITH pots AS (
    SELECT s.id,s.year,c.rules,
      floor(greatest(0,
        coalesce((SELECT sum(CASE WHEN r.round_type='team_event'
          THEN (SELECT count(*) FROM public.team_event_players t WHERE t.round_id=r.id AND t.finish_position>0)
          ELSE r.player_count END) FROM public.rounds r WHERE r.season_id=s.id),0)*(c.rules->>'final_per_player')::int
        -(c.rules->>'final_deduction')::int-(c.rules->>'supercup_contribution')::int
        -coalesce(jsonb_array_length(s.variable_rules->'periods'),0)*(c.rules->>'period_award')::int
        -(SELECT sum(value::int) FROM jsonb_array_elements_text(c.rules->'season_awards'))
      )/500.0)::int AS units
    FROM public.seasons s
    CROSS JOIN LATERAL (SELECT optsch_xp.competition_rules('ranking',s.year) AS rules) c
    WHERE s.year>=2027 AND EXISTS (SELECT 1 FROM public.final_results f WHERE f.season_id=s.id AND f.player_id IS NOT NULL)
  ), portions AS (
    SELECT p.*,pct.ordinality AS position,p.units*pct.value::numeric/100 AS exact
    FROM pots p CROSS JOIN LATERAL jsonb_array_elements_text(p.rules->'final_percentages') WITH ORDINALITY AS pct(value,ordinality)
  ), ranked AS (
    SELECT p.*,floor(p.exact)::int AS base,
      p.units-sum(floor(p.exact)::int) OVER (PARTITION BY p.id) AS rest,
      row_number() OVER (PARTITION BY p.id ORDER BY p.exact-floor(p.exact) DESC,p.position) AS rest_order
    FROM portions p
  )
  SELECT a.year,'final:'||a.id,f.player_id::text,500*(a.base+CASE WHEN a.rest_order<=a.rest THEN 1 ELSE 0 END)
  FROM ranked a JOIN public.final_results f ON f.season_id=a.id AND f.position=a.position
  WHERE f.player_id IS NOT NULL
$function$;
REVOKE ALL ON FUNCTION optsch_xp.ranking_final_awards() FROM PUBLIC, anon, authenticated;

-- New submissions cannot accidentally recreate financial prizes via an old UI.
CREATE OR REPLACE FUNCTION optsch_xp.clear_legacy_ranking_prize()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO ''
AS $function$
BEGIN
  IF EXISTS (SELECT 1 FROM public.seasons s WHERE s.id=NEW.season_id AND s.year>=2027) THEN
    NEW.prize:=0;
  END IF;
  RETURN NEW;
END
$function$;
REVOKE ALL ON FUNCTION optsch_xp.clear_legacy_ranking_prize() FROM PUBLIC, anon, authenticated;
CREATE OR REPLACE TRIGGER optsch_native_xp_prize BEFORE INSERT OR UPDATE OF prize ON public.round_results
FOR EACH ROW EXECUTE FUNCTION optsch_xp.clear_legacy_ranking_prize();
CREATE OR REPLACE TRIGGER optsch_native_xp_prize BEFORE INSERT OR UPDATE OF prize ON public.team_event_players
FOR EACH ROW EXECUTE FUNCTION optsch_xp.clear_legacy_ranking_prize();
CREATE OR REPLACE TRIGGER optsch_native_xp_prize BEFORE INSERT OR UPDATE OF prize ON public.final_results
FOR EACH ROW EXECUTE FUNCTION optsch_xp.clear_legacy_ranking_prize();

CREATE OR REPLACE FUNCTION optsch_xp.osc_prize_awards()
RETURNS TABLE(season_year integer,result_key text,source_player_ref text,xp integer)
LANGUAGE sql STABLE SET search_path TO ''
AS $function$
  WITH editions AS (
    SELECT s.id,s.jaar,x.rules,
      greatest(0,
        (SELECT count(*) FROM osc.players p WHERE p.season_id=s.id
          AND lower(p.status)='actief')*(x.rules->>'per_player')::int
        -(x.rules->>'deduction')::int
        -(x.rules->>'supercup_contribution')::int
      ) AS net_pool
    FROM osc.seasons s CROSS JOIN LATERAL (SELECT optsch_xp.competition_rules('osc',s.jaar) AS rules) x WHERE s.jaar>=2027
  ), phases AS (
    SELECT e.*,sn.id AS sng_id,sn.ronde_type,sn.status,
      count(*) OVER (PARTITION BY e.id,sn.ronde_type) AS sng_count,
      array_position(ARRAY['voorronde','kwartfinale','halve_finale','finale'],sn.ronde_type)-1 AS phase_index
    FROM editions e JOIN osc.sngs sn ON sn.season_id=e.id
  ), pots AS (
    SELECT p.*,
      round(net_pool*coalesce((rules->'phase_percentages'->>phase_index)::numeric,
        (ARRAY[25,20,10,45])[phase_index+1])/(100*sng_count)) AS cents,
      CASE WHEN ronde_type='finale' THEN
        coalesce(rules->'final_percentages','[25,16.5,12.5,10.5,8.5,7.5,7,6.5,6]'::jsonb)
      ELSE coalesce(rules->(CASE ronde_type WHEN 'voorronde' THEN 'preliminary_percentages' WHEN 'kwartfinale' THEN 'quarter_percentages' ELSE 'semi_percentages' END),
        rules->'preliminary_percentages','[70,30,0]'::jsonb) END AS percentages
    FROM phases p WHERE p.phase_index IS NOT NULL AND p.status='afgerond'
  ), slots AS (
    SELECT a.jaar,a.sng_id,pos.ordinality AS position,
      5*floor(a.cents*pos.value::numeric/500) AS base_xp,
      5*floor(a.cents/5) AS available_xp
    FROM pots a CROSS JOIN LATERAL jsonb_array_elements_text(a.percentages) WITH ORDINALITY AS pos(value,ordinality)
  ), awards AS (
    SELECT s.*,
      s.base_xp+CASE WHEN s.position=1 THEN
        greatest(0,s.available_xp-sum(s.base_xp) OVER (PARTITION BY s.sng_id))
      ELSE 0 END AS award
    FROM slots s
  )
  SELECT a.jaar,'sng:'||a.sng_id,p.player_id::text,a.award::integer
  FROM awards a JOIN osc.sng_players p ON p.sng_id=a.sng_id AND p.eindpositie=a.position
  WHERE a.award>0 AND p.player_id IS NOT NULL
$function$;

CREATE OR REPLACE FUNCTION optsch_xp.ohc_prize_awards()
RETURNS TABLE(season_year integer,result_key text,source_player_ref text,xp integer)
LANGUAGE plpgsql STABLE SET search_path TO ''
AS $function$
DECLARE
  edition record;
  settings jsonb;
  slots text[];
  next_slots text[];
  ready_slots boolean[];
  next_ready_slots boolean[];
  semi_losers text[];
  losses text[];
  p1 text;
  p2 text;
  winner text;
  loser text;
  match_id text;
  depth integer;
  ix integer;
  place integer;
  participant_count integer;
  pot integer;
  payouts integer[];
  prices numeric[];
  first_gets_remainder boolean;
  ready boolean;
BEGIN
  FOR edition IN
    SELECT e.id AS event_id,e.id::text AS edition_key,e.state FROM public.ohc_events e
    UNION ALL SELECT a.source_event_id,a.id::text,a.state FROM public.ohc_archives a
  LOOP
    season_year:=extract(year FROM optsch_xp.ohc_end_date(edition.state))::integer;
    IF season_year IS NULL OR season_year<2027 OR jsonb_typeof(edition.state->'draw') IS DISTINCT FROM 'array'
      OR jsonb_array_length(edition.state->'draw')<>32 THEN CONTINUE; END IF;
    settings:=optsch_xp.competition_rules('ohc',season_year);
    participant_count:=jsonb_array_length(edition.state->'players');
    IF participant_count NOT BETWEEN 17 AND 32 THEN CONTINUE; END IF;
    pot:=participant_count*(settings->>'per_player')::integer
      -(settings->>'deduction')::integer;
    IF pot<=0 THEN CONTINUE; END IF;
    prices:=ARRAY(SELECT value::numeric FROM jsonb_array_elements_text(settings->'percentages'));
    first_gets_remainder:=(settings->>'first_gets_remainder')::boolean;
    IF first_gets_remainder THEN
      payouts:=ARRAY[0,round(pot*prices[2]/10000)*100,round(pot*prices[3]/10000)*100,
        round(pot*prices[4]/10000)*100,round(pot*prices[5]/5000)*50]::integer[];
      payouts[1]:=pot-payouts[2]-payouts[3]-payouts[4]-4*payouts[5];
    ELSE
      payouts:=ARRAY[floor(pot*prices[1]/10000)*100,floor(pot*prices[2]/10000)*100,0,
        round(pot*prices[4]/5000)*50,floor(pot*prices[5]/10000)*100]::integer[];
      payouts[3]:=pot-payouts[1]-payouts[2]-payouts[4]-4*payouts[5];
    END IF;
    IF EXISTS (SELECT 1 FROM unnest(payouts) v WHERE v<0 OR mod(v,50)<>0) THEN CONTINUE; END IF;
    SELECT array_agg(x.value#>>'{}' ORDER BY x.ordinality) INTO slots
      FROM jsonb_array_elements(edition.state->'draw') WITH ORDINALITY x;
    ready_slots:=array_fill(true,ARRAY[32]);
    semi_losers:='{}';
    FOR depth IN 0..4 LOOP
      next_slots:='{}'; next_ready_slots:='{}'; losses:='{}';
      FOR ix IN 0..(cardinality(slots)/2-1+CASE WHEN depth=4 THEN 1 ELSE 0 END) LOOP
        IF depth=4 AND ix=1 THEN
          p1:=semi_losers[1]; p2:=semi_losers[2];
          ready:=p1 IS NOT NULL AND p2 IS NOT NULL;
        ELSE
          p1:=slots[ix*2+1]; p2:=slots[ix*2+2];
          ready:=ready_slots[ix*2+1] AND ready_slots[ix*2+2];
        END IF;
        match_id:=depth||':'||ix;
        winner:=edition.state->'results'->>match_id;
        IF NOT ready OR p1 IS NULL OR p2 IS NULL OR winner IS DISTINCT FROM p1 AND winner IS DISTINCT FROM p2 THEN
          winner:=CASE WHEN ready AND (p1 IS NULL OR p2 IS NULL) THEN coalesce(p1,p2) END;
          loser:=NULL;
        ELSE
          loser:=CASE WHEN winner=p1 THEN p2 ELSE p1 END;
        END IF;
        IF depth=2 AND loser IS NOT NULL THEN
          result_key:='ohc:'||edition.edition_key||':'||match_id;
          source_player_ref:=edition.event_id||':'||loser; xp:=payouts[5];
          IF xp>0 THEN RETURN NEXT; END IF;
        ELSIF depth=4 AND loser IS NOT NULL THEN
          place:=CASE WHEN ix=1 THEN 3 ELSE 1 END;
          result_key:='ohc:'||edition.edition_key||':'||match_id;
          source_player_ref:=edition.event_id||':'||winner; xp:=payouts[place];
          IF xp>0 THEN RETURN NEXT; END IF;
          source_player_ref:=edition.event_id||':'||loser; xp:=payouts[place+1];
          IF xp>0 THEN RETURN NEXT; END IF;
        END IF;
        next_slots:=array_append(next_slots,winner);
        next_ready_slots:=array_append(next_ready_slots,ready AND (p1 IS NULL OR p2 IS NULL OR winner IS NOT NULL));
        losses:=array_append(losses,loser);
      END LOOP;
      IF depth=3 THEN semi_losers:=losses; END IF;
      slots:=next_slots;
      ready_slots:=next_ready_slots;
    END LOOP;
  END LOOP;
END
$function$;

CREATE OR REPLACE FUNCTION optsch_xp.prize_awards()
RETURNS TABLE(competition text,season_year integer,result_key text,source_player_ref text,xp integer)
LANGUAGE sql STABLE SET search_path TO ''
AS $function$
  WITH title_awards AS (
    SELECT s.year,'title:'||w.season_id||':'||w.scope AS key,w.player_id,
      CASE WHEN w.scope=0 THEN (c.rules->'season_awards'->>(w.rank_position-1))::int
      ELSE (c.rules->>'period_award')::int END AS xp
    FROM optsch_season_internal.rule2027_standings w JOIN public.seasons s ON s.id=w.season_id
    CROSS JOIN LATERAL (SELECT optsch_xp.competition_rules('ranking',s.year) AS rules) c
    WHERE s.year>=2027 AND ((w.scope=0 AND w.rank_position BETWEEN 1 AND 3) OR (w.scope>0 AND w.rank_position=1))
  ), supercup AS (
    SELECT e.id,e.year,(r.rules->>'supercup_contribution')::int+(o.rules->>'supercup_contribution')::int AS pot,
      (c.rules->>'winner_weight')::numeric AS winner_weight,(c.rules->>'runner_up_weight')::numeric AS runner_weight
    FROM public.supercup_editions e
    CROSS JOIN LATERAL (SELECT optsch_xp.competition_rules('ranking',e.year) AS rules) r
    CROSS JOIN LATERAL (SELECT optsch_xp.competition_rules('osc',e.year) AS rules) o
    CROSS JOIN LATERAL (SELECT optsch_xp.competition_rules('supercup',e.year) AS rules) c
    WHERE e.year>=2027 AND e.status='afgerond'
  ), cup_awards AS (
    SELECT e.year,'cup:'||e.id AS key,q.player_id,
      CASE q.finish_position
        WHEN 1 THEN round(e.pot*e.winner_weight/(e.winner_weight+e.runner_weight))::int
        WHEN 2 THEN e.pot-round(e.pot*e.winner_weight/(e.winner_weight+e.runner_weight))::int
      END AS xp
    FROM supercup e JOIN public.supercup_qualifiers q ON q.edition_id=e.id WHERE q.player_id IS NOT NULL
  )
  SELECT a.competition,a.season_year,a.result_key,a.source_player_ref,a.xp
  FROM optsch_xp.result_awards a WHERE a.season_year<2027
  UNION ALL SELECT 'ranking',a.season_year,a.result_key,a.source_player_ref,a.xp FROM optsch_xp.ranking_round_prizes() a WHERE a.xp>0
  UNION ALL SELECT 'ranking',a.season_year,a.result_key,a.source_player_ref,a.xp FROM optsch_xp.ranking_final_awards() a WHERE a.xp>0
  UNION ALL SELECT 'ranking',a.year,a.key,a.player_id::text,a.xp FROM title_awards a WHERE a.xp>0
  UNION ALL SELECT 'osc',a.season_year,a.result_key,a.source_player_ref,a.xp FROM optsch_xp.osc_prize_awards() a
  UNION ALL SELECT 'ohc',a.season_year,a.result_key,a.source_player_ref,a.xp FROM optsch_xp.ohc_prize_awards() a
  UNION ALL SELECT 'supercup',a.year,a.key,a.player_id::text,a.xp FROM cup_awards a WHERE a.xp>0
$function$;
