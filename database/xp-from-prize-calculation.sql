-- Historical awards stay fixed. New awards follow the existing prize rules.
-- The standings and the result breakdown read the same source.
-- The old fixed awards for participating, advancing and winning are not used.
CREATE OR REPLACE FUNCTION optsch_xp.osc_prize_awards()
RETURNS TABLE(season_year integer,result_key text,source_player_ref text,xp integer)
LANGUAGE sql STABLE SET search_path TO ''
AS $function$
  WITH editions AS (
    SELECT s.id,s.jaar,s.instellingen_json->'payout_rules' AS rules,
      greatest(0,
        (SELECT count(*) FROM osc.players p WHERE p.season_id=s.id
          AND lower(p.status)='actief')*coalesce(s.buy_in,15)
        -coalesce(s.kosten,0)
        -greatest(0,coalesce((s.instellingen_json#>>'{payout_rules,supercup_contribution}')::numeric,0))
      ) AS net_pool
    FROM osc.seasons s WHERE s.jaar>=2027
  ), phases AS (
    SELECT e.*,sn.id AS sng_id,sn.ronde_type,sn.status,
      count(*) OVER (PARTITION BY e.id,sn.ronde_type) AS sng_count,
      array_position(ARRAY['voorronde','kwartfinale','halve_finale','finale'],sn.ronde_type)-1 AS phase_index
    FROM editions e JOIN osc.sngs sn ON sn.season_id=e.id
  ), pots AS (
    SELECT p.*,
      round(net_pool*coalesce((rules->'round_pot_percentages'->>phase_index)::numeric,
        (ARRAY[25,20,10,45])[phase_index+1])/sng_count) AS cents,
      CASE WHEN ronde_type='finale' THEN
        coalesce(rules->'final_payout_percentages','[25,16.5,12.5,10.5,8.5,7.5,7,6.5,6]'::jsonb)
      ELSE coalesce(rules->(ronde_type||'_payout_percentages'),
        rules->'preliminary_payout_percentages','[70,30,0]'::jsonb) END AS percentages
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

-- Heads-up payouts follow the existing edition settings and the bracket,
-- including the four equal fifth places. No points are issued for other duels.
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
    settings:=edition.state->'settings';
    participant_count:=jsonb_array_length(edition.state->'players');
    IF participant_count NOT BETWEEN 17 AND 32 THEN CONTINUE; END IF;
    pot:=participant_count*coalesce((settings->>'buyInCents')::integer,1250)
      -coalesce((settings->>'fixedCostsCents')::integer,5650);
    IF pot<=0 THEN CONTINUE; END IF;
    prices:=ARRAY[
      coalesce((settings#>>'{prizes,firstPercent}')::numeric,35),
      coalesce((settings#>>'{prizes,secondPercent}')::numeric,25),
      coalesce((settings#>>'{prizes,thirdPercent}')::numeric,15.5),
      coalesce((settings#>>'{prizes,fourthPercent}')::numeric,12.5),
      coalesce((settings#>>'{prizes,round3LosersPercent}')::numeric,3)
    ];
    first_gets_remainder:=coalesce(settings#>>'{prizes,method}'='spreadsheet_first_place_remainder',false);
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

-- Standard Ranking prices for historical rounds and for delegated imports that
-- have no recorded prize output. The archived 2026 finale is never recomputed.
CREATE OR REPLACE FUNCTION optsch_xp.ranking_round_prizes()
RETURNS TABLE(season_year integer,result_key text,source_player_ref text,xp integer)
LANGUAGE sql STABLE SET search_path TO ''
AS $function$
  WITH rounds AS (
    SELECT r.id,r.player_count,s.year,s.variable_rules AS rules,r.round_type,
      CASE WHEN s.final_pot_contribution IS NULL THEN 5 ELSE s.buy_in-s.final_pot_contribution END AS contribution,
      CASE
        WHEN r.force_high_fee THEN coalesce((s.variable_rules#>>'{host_fees,3}')::numeric,15)
        WHEN r.player_count<=coalesce((s.variable_rules#>>'{host_fee_thresholds,0}')::integer,9) THEN coalesce((s.variable_rules#>>'{host_fees,0}')::numeric,5)
        WHEN r.player_count<=coalesce((s.variable_rules#>>'{host_fee_thresholds,1}')::integer,18) THEN coalesce((s.variable_rules#>>'{host_fees,1}')::numeric,6)
        WHEN r.player_count<=coalesce((s.variable_rules#>>'{host_fee_thresholds,2}')::integer,36) THEN coalesce((s.variable_rules#>>'{host_fees,2}')::numeric,8)
        ELSE coalesce((s.variable_rules#>>'{host_fees,3}')::numeric,15)
      END AS fee
    FROM public.rounds r JOIN public.seasons s ON s.id=r.season_id
    WHERE r.player_count>0 AND (s.year<2027 OR (
      r.round_type IS DISTINCT FROM 'team_event'
      AND EXISTS (SELECT 1 FROM public.optsch_ranking_result_imports i WHERE i.round_id=r.id)
      AND NOT EXISTS (SELECT 1 FROM public.round_results rr WHERE rr.round_id=r.id AND rr.prize>0)
    ))
  ), fields AS (
    SELECT 'round:'||r.id AS key,r.year,r.rules,r.player_count AS field_size,
      greatest(0,r.player_count*r.contribution-r.fee)*100 AS pot,
      coalesce(r.year<2027 AND x.prize>0 AND abs(x.prize-y.prize)<=0.01,false) AS split_first_two
    FROM rounds r
    LEFT JOIN public.round_results x ON x.round_id=r.id AND x.position=1
    LEFT JOIN public.round_results y ON y.round_id=r.id AND y.position=2
    WHERE r.round_type IS DISTINCT FROM 'team_event'
    UNION ALL
    SELECT 'team:'||t.tournament_id,r.year,r.rules,count(*)::integer,
      greatest(0,r.player_count*r.contribution-coalesce((r.rules->>'team_fee')::numeric,15))*50,false
    FROM rounds r JOIN public.team_event_players t ON t.round_id=r.id AND t.finish_position>0
    WHERE r.round_type='team_event' AND t.tournament_id IS NOT NULL
    GROUP BY t.tournament_id,r.year,r.rules,r.player_count,r.contribution
  ), configured AS (
    SELECT f.*,least(coalesce((f.rules->>'max_paid_places')::integer,6),
      ceil(f.field_size*coalesce((f.rules->>'paid_percentage')::numeric,15)/100)::integer) AS paid
    FROM fields f
  ), portions AS (
    SELECT f.*,pct.ordinality AS position,25*floor(f.pot*pct.value::numeric/2500) AS base
    FROM configured f CROSS JOIN LATERAL jsonb_array_elements_text(coalesce(f.rules->('payout_'||f.paid),
      ('{"1":[100],"2":[65,35],"3":[50,30,20],"4":[45,25,18,12],"5":[40,23,16,12,9],"6":[35,22,16,11,9,7]}'::jsonb)->(f.paid::text),
      '[]'::jsonb)) WITH ORDINALITY AS pct(value,ordinality)
  ), distributed AS (
    SELECT p.*,floor((p.pot-sum(p.base) OVER (PARTITION BY p.key))/25)::integer AS blocks
    FROM portions p
  ), rounded AS (
    SELECT d.*,
      (d.base+25*(d.blocks/d.paid+CASE WHEN d.position<=mod(d.blocks,d.paid) THEN 1 ELSE 0 END))::integer AS award
    FROM distributed d
  ), split AS (
    SELECT r.*,
      sum(r.award) FILTER (WHERE r.position<=2) OVER (PARTITION BY r.key)::integer AS top_two
    FROM rounded r
  ), players AS (
    SELECT 'round:'||r.round_id AS key,r.position,r.player_id
    FROM public.round_results r
    UNION ALL
    SELECT 'team:'||t.tournament_id,t.finish_position,t.player_id
    FROM public.team_event_players t
  )
  SELECT a.year,a.key,r.player_id::text,
    CASE WHEN a.split_first_two AND a.paid>=2 AND a.position=1 THEN a.top_two-a.top_two/2
         WHEN a.split_first_two AND a.paid>=2 AND a.position=2 THEN a.top_two/2 ELSE a.award END
  FROM split a JOIN players r ON r.key=a.key AND r.position=a.position
  WHERE r.player_id IS NOT NULL
$function$;
REVOKE ALL ON FUNCTION optsch_xp.ranking_round_prizes() FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION optsch_xp.prize_awards()
RETURNS TABLE(competition text,season_year integer,result_key text,source_player_ref text,xp integer)
LANGUAGE sql STABLE SET search_path TO ''
AS $function$
  WITH ranking_prizes AS (
    SELECT r.season_id,'round:'||r.round_id AS result_key,r.player_id,r.prize
    FROM public.round_results r JOIN public.rounds d ON d.id=r.round_id AND d.round_type IS DISTINCT FROM 'team_event'
    WHERE r.position>0
    UNION ALL
    SELECT t.season_id,'team:'||t.tournament_id,t.player_id,t.prize
    FROM public.team_event_players t WHERE t.finish_position>0
    UNION ALL
    SELECT f.season_id,'final:'||f.season_id,f.player_id,f.prize
    FROM public.final_results f WHERE f.position>0
    UNION ALL
    SELECT w.season_id,'title:'||w.season_id||':'||w.scope,w.player_id,
      CASE WHEN w.scope=0 THEN (s.variable_rules->'season_podium_prizes'->>(w.rank_position-1))::numeric
      ELSE (s.variable_rules->>'period_champion_prize')::numeric END
    FROM optsch_season_internal.rule2027_standings w JOIN public.seasons s ON s.id=w.season_id
    WHERE (w.scope=0 AND w.rank_position BETWEEN 1 AND 3) OR (w.scope>0 AND w.rank_position=1)
  )
  SELECT a.competition,a.season_year,a.result_key,a.source_player_ref,a.xp
    FROM optsch_xp.result_awards a WHERE a.season_year<2027
      AND (a.competition<>'ranking' OR a.result_key LIKE 'final:%')
  UNION ALL
  SELECT 'ranking',s.year,r.result_key,r.player_id::text,round(r.prize*100)::integer
    FROM ranking_prizes r JOIN public.seasons s ON s.id=r.season_id
    WHERE s.year>=2027 AND r.player_id IS NOT NULL AND r.result_key IS NOT NULL AND round(r.prize*100)>0
  UNION ALL
  SELECT 'ranking',r.season_year,r.result_key,r.source_player_ref,r.xp FROM optsch_xp.ranking_round_prizes() r WHERE r.xp>0
  UNION ALL
  SELECT 'osc',o.season_year,o.result_key,o.source_player_ref,o.xp FROM optsch_xp.osc_prize_awards() o
  UNION ALL
  SELECT 'ohc',o.season_year,o.result_key,o.source_player_ref,o.xp FROM optsch_xp.ohc_prize_awards() o
  UNION ALL
  SELECT 'supercup',e.year,'cup:'||e.id,q.player_id::text,round(prize.amount*100)::integer
    FROM public.supercup_editions e JOIN public.supercup_qualifiers q ON q.edition_id=e.id
    JOIN public.optsch_joint_season_plans p ON p.year=e.year
    CROSS JOIN LATERAL (SELECT CASE q.finish_position
      WHEN 1 THEN (p.settings#>>'{supercup,first_prize}')::numeric
      WHEN 2 THEN (p.settings#>>'{supercup,second_prize}')::numeric END AS amount) prize
    WHERE e.year>=2027 AND e.status='afgerond' AND q.player_id IS NOT NULL AND round(prize.amount*100)>0
$function$;

REVOKE ALL ON FUNCTION optsch_xp.osc_prize_awards() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION optsch_xp.ohc_prize_awards() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION optsch_xp.prize_awards() FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION optsch_xp.entries()
RETURNS TABLE(person_id uuid, season_year integer, competition text, event_key text, xp integer)
LANGUAGE sql STABLE SET search_path TO ''
AS $function$
  WITH resolved AS (
    SELECT CASE a.competition
             WHEN 'ohc' THEN external.player_id
             WHEN 'supercup' THEN coalesce(cup_player.id,ranking_link.player_id)
             ELSE linked.player_id
           END AS canonical_id,
           a.season_year,a.competition,a.result_key,a.xp
    FROM optsch_xp.prize_awards() a
    LEFT JOIN public.optsch_player_sources linked
      ON linked.source=a.competition
      AND linked.source_player_id=CASE WHEN a.competition IN ('ranking','osc') THEN a.source_player_ref::uuid END
    LEFT JOIN public.optsch_external_player_sources external
      ON a.competition='ohc' AND external.source='ohc' AND external.source_ref=a.source_player_ref
      AND external.verified AND NOT external.private
    LEFT JOIN public.optsch_players cup_player
      ON cup_player.id=CASE WHEN a.competition='supercup' THEN a.source_player_ref::uuid END
    LEFT JOIN public.optsch_player_sources ranking_link
      ON ranking_link.source='ranking'
      AND ranking_link.source_player_id=CASE WHEN a.competition='supercup' THEN a.source_player_ref::uuid END
  )
  SELECT p.id,a.season_year,a.competition,a.result_key,max(a.xp)::integer
  FROM resolved a JOIN public.optsch_players p ON p.id=a.canonical_id
  WHERE lower(btrim(p.display_name)) NOT IN ('test','cashgame-deelnemer')
    AND p.display_name !~* '^afgemeld([[:space:]]|$)'
  GROUP BY p.id,a.season_year,a.competition,a.result_key
$function$;

REVOKE ALL ON FUNCTION optsch_xp.entries() FROM PUBLIC, anon, authenticated;
CREATE OR REPLACE FUNCTION public.optsch_xp_rankings()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE ref_year integer; my_person uuid; result jsonb;
BEGIN
 IF auth.uid() IS NULL OR NOT public.optsch_is_approved_user() THEN RAISE EXCEPTION 'Geen toegang tot XP-klassement' USING ERRCODE='42501';END IF;
 SELECT a.player_id INTO my_person FROM public.optsch_account_players a WHERE a.user_id=auth.uid();
 IF my_person IS NULL THEN SELECT ps.player_id INTO my_person FROM public.profiles p JOIN public.optsch_player_sources ps ON ps.source='ranking' AND ps.source_player_id=p.player_id WHERE p.id=auth.uid();END IF;
 ref_year:=extract(year from now() AT TIME ZONE 'Europe/Amsterdam')::int;
 WITH entries AS MATERIALIZED(SELECT * FROM optsch_xp.entries()),
 yearly AS (
 SELECT e.person_id,e.season_year,sum(e.xp)::integer xp,
 coalesce(sum(e.xp) FILTER(WHERE e.competition='ranking'),0)::integer ranking,
 coalesce(sum(e.xp) FILTER(WHERE e.competition='osc'),0)::integer osc,
 coalesce(sum(e.xp) FILTER(WHERE e.competition='ohc'),0)::integer ohc,
 coalesce(sum(e.xp) FILTER(WHERE e.competition='supercup'),0)::integer supercup
 FROM entries e GROUP BY e.person_id,e.season_year
 ),
 annual AS (
 SELECT y.season_year,optsch_identity_internal.person_display_name(p.id,p.display_name) name,y.person_id=my_person AS mine,y.xp,y.ranking,y.osc,y.ohc,y.supercup,rank() OVER(PARTITION BY y.season_year ORDER BY y.xp DESC) AS position
 FROM yearly y JOIN public.optsch_players p ON p.id=y.person_id
 ), lifetime AS (
 SELECT y.person_id,sum(y.xp)::integer AS raw_xp,coalesce(sum(y.xp) FILTER(WHERE y.season_year>ref_year),0)::integer AS future_xp,sum(y.xp*optsch_xp.weight(ref_year-y.season_year)) AS xp,
 sum(y.ranking*optsch_xp.weight(ref_year-y.season_year)) AS ranking,
 sum(y.osc*optsch_xp.weight(ref_year-y.season_year)) AS osc,
 sum(y.ohc*optsch_xp.weight(ref_year-y.season_year)) AS ohc,
 sum(y.supercup*optsch_xp.weight(ref_year-y.season_year)) AS supercup
 FROM yearly y GROUP BY y.person_id
 ), lifetime_ranked AS (
 SELECT optsch_identity_internal.person_display_name(p.id,p.display_name) name,l.person_id=my_person AS mine,l.raw_xp,l.future_xp,l.xp,l.ranking,l.osc,l.ohc,l.supercup,CASE WHEN l.xp>0 THEN rank() OVER(ORDER BY l.xp DESC) ELSE NULL END AS position
 FROM lifetime l JOIN public.optsch_players p ON p.id=l.person_id
 )
 SELECT jsonb_build_object('reference_year',ref_year,'future_years_provisional',true,'seasons',coalesce((SELECT jsonb_agg(season_year ORDER BY season_year DESC) FROM (SELECT DISTINCT season_year FROM annual)y),'[]'::jsonb),
 'all_time',coalesce((SELECT jsonb_agg(to_jsonb(l) ORDER BY l.position,l.name) FROM lifetime_ranked l),'[]'::jsonb),
 'seasonal',coalesce((SELECT jsonb_agg(to_jsonb(a) ORDER BY a.season_year DESC,a.position,a.name) FROM annual a),'[]'::jsonb),
 'unverified_ohc_matches',(SELECT count(*) FROM optsch_xp.ohc_prize_awards() m WHERE NOT EXISTS(SELECT 1 FROM public.optsch_external_player_sources ps WHERE ps.source='ohc' AND ps.source_ref=m.source_player_ref AND ps.verified AND NOT ps.private)))
 INTO result;
 RETURN result;
END
$function$
;

-- Compatibility signature for previous releases. No participation or duel bonuses.
CREATE OR REPLACE FUNCTION optsch_xp.ohc_matches()
RETURNS TABLE(source_event_id uuid,season_year integer,match_key text,player_ref text,xp integer)
LANGUAGE sql STABLE SET search_path TO ''
AS $function$
  SELECT split_part(a.source_player_ref,':',1)::uuid,a.season_year,a.result_key,a.source_player_ref,a.xp
  FROM optsch_xp.ohc_prize_awards() a
$function$;

CREATE OR REPLACE FUNCTION public.optsch_xp_result_awards(p_competition text,p_year integer)
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO ''
AS $function$
BEGIN
  IF auth.uid() IS NULL OR public.optsch_is_approved_user() IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'Geen toegang tot XP-uitslagen' USING ERRCODE='42501';
  END IF;
  IF p_competition IS NULL OR p_competition NOT IN ('ranking','osc','ohc','supercup')
    OR p_year IS NULL OR p_year NOT BETWEEN 2000 AND 2200 THEN
    RAISE EXCEPTION 'Ongeldige competitie of seizoen' USING ERRCODE='22023';
  END IF;
  RETURN coalesce((
    SELECT jsonb_agg(jsonb_build_object(
      'result_key',a.result_key,'player_ref',a.source_player_ref,'xp',a.xp
    ) ORDER BY a.result_key,a.source_player_ref)
    FROM optsch_xp.prize_awards() a
    WHERE a.competition=p_competition AND a.season_year=p_year
  ),'[]'::jsonb);
END;
$function$;

REVOKE ALL ON FUNCTION public.optsch_xp_result_awards(text,integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.optsch_xp_result_awards(text,integer) TO authenticated;

CREATE OR REPLACE FUNCTION public.optsch_ohc_result_xp(p_edition uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO ''
AS $function$
BEGIN
  IF auth.uid() IS NULL OR public.optsch_is_approved_user() IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'Geen toegang tot XP-uitslagen' USING ERRCODE='42501';
  END IF;
  RETURN coalesce((
    SELECT jsonb_agg(jsonb_build_object('match_key',split_part(a.result_key,':',3)||':'||split_part(a.result_key,':',4),
      'player_ref',split_part(a.source_player_ref,':',2),'xp',a.xp))
    FROM optsch_xp.ohc_prize_awards() a WHERE split_part(a.result_key,':',2)=p_edition::text
  ),'[]'::jsonb);
END;
$function$;
REVOKE ALL ON FUNCTION public.optsch_ohc_result_xp(uuid) FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.optsch_ohc_result_xp(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.optsch_osc_player_overview()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE my_person uuid; result jsonb;
BEGIN
 IF auth.uid() IS NULL OR NOT public.optsch_is_approved_user() THEN
  RAISE EXCEPTION 'Geen toegang tot het OSC-spelersoverzicht' USING ERRCODE='42501';
 END IF;
 SELECT a.player_id INTO my_person FROM public.optsch_account_players a WHERE a.user_id=auth.uid();
 IF my_person IS NULL THEN
  SELECT ps.player_id INTO my_person FROM public.profiles p JOIN public.optsch_player_sources ps ON ps.source='ranking' AND ps.source_player_id=p.player_id WHERE p.id=auth.uid();
 END IF;
 WITH seasons AS (
  SELECT id,jaar,naam,status FROM osc.seasons WHERE lower(status) IN ('actief','gearchiveerd','afgerond')
 ), players AS (
  SELECT p.id,p.season_id,optsch_identity_internal.source_display_name('osc',p.id,p.naam) AS naam,p.status,
  coalesce(ps.player_id=my_person,false) AS mine
  FROM osc.players p JOIN seasons s ON s.id=p.season_id
  LEFT JOIN public.optsch_player_sources ps ON ps.source='osc' AND ps.source_player_id=p.id
  WHERE lower(trim(coalesce(p.naam,''))) NOT IN ('test','') AND coalesce(p.naam,'') !~* '^afgemeld([[:space:]]|$)'
   AND (lower(coalesce(p.status,'')) NOT IN ('inactief','afgemeld','geannuleerd') OR EXISTS(SELECT 1 FROM osc.sng_players sp JOIN osc.sngs sn ON sn.id=sp.sng_id WHERE sp.player_id=p.id AND sn.status='afgerond' AND sp.eindpositie>0))
 ), rounds AS (
  SELECT r.id,r.season_id,r.ronde_type,r.status,r.sort_order FROM osc.rounds r JOIN seasons s ON s.id=r.season_id
 ), published AS (
  SELECT sn.id,sn.season_id,sn.round_id,sn.naam,sn.ronde_type,sn.status,
   (sn.datum AT TIME ZONE 'Europe/Amsterdam')::date AS datum
  FROM osc.sngs sn JOIN seasons s ON s.id=sn.season_id
  WHERE sn.locked IS TRUE OR sn.status IN ('afgerond','bezig')
 ), xp_results AS MATERIALIZED (
  SELECT a.result_key,a.source_player_ref,max(a.xp) AS xp
  FROM optsch_xp.prize_awards() a WHERE a.competition='osc' GROUP BY 1,2
 ), records AS (
  SELECT sn.id AS sng_id,p.id AS player_id,p.naam AS name,p.mine,
   CASE WHEN sn.status='afgerond' AND sp.eindpositie>0 THEN coalesce(x.xp,0) END AS xp,
   CASE WHEN sn.status='afgerond' AND sp.eindpositie>0 THEN sp.eindpositie END AS position,
   CASE WHEN sn.status='afgerond' AND sp.eindpositie>0 THEN sp.busts END AS busts,
   CASE WHEN sn.status='afgerond' AND sp.eindpositie>0 AND sn.ronde_type<>'finale'
     AND (r.status='afgerond' OR (NOT EXISTS(SELECT 1 FROM osc.sngs pending WHERE pending.round_id=r.id AND pending.status NOT IN ('afgerond','geannuleerd')) AND EXISTS(SELECT 1 FROM osc.activity_logs l WHERE l.season_id=r.season_id AND l.actie='qualification_calculated' AND l.details_json->>'ronde_type'=r.ronde_type AND l.created_at>=(SELECT max(x.created_at) FROM osc.sngs x WHERE x.round_id=r.id))) OR EXISTS(SELECT 1 FROM osc.rounds nr JOIN osc.sngs ns ON ns.round_id=nr.id JOIN osc.sng_players np ON np.sng_id=ns.id WHERE nr.season_id=sn.season_id AND nr.sort_order>r.sort_order AND np.player_id=p.id AND (ns.locked OR ns.status IN ('afgerond','bezig')))) THEN sp.geplaatst END AS qualified
  FROM published sn JOIN osc.sng_players sp ON sp.sng_id=sn.id JOIN players p ON p.id=sp.player_id JOIN rounds r ON r.id=sn.round_id
   LEFT JOIN xp_results x ON x.result_key='sng:'||sn.id AND x.source_player_ref=p.id::text
 ), per_season AS (
  SELECT s.jaar AS year,s.naam AS name,s.status,
  coalesce((SELECT jsonb_agg(jsonb_build_object('id',p.id,'name',p.naam,'mine',p.mine) ORDER BY lower(p.naam),p.id) FROM players p WHERE p.season_id=s.id),'[]'::jsonb) participants,
  coalesce((SELECT jsonb_agg(jsonb_build_object('type',r.ronde_type,'status',r.status,'order',r.sort_order,
   'sngs',coalesce((SELECT jsonb_agg(jsonb_build_object('title',sn.naam,'date',sn.datum,'status',sn.status,'players',coalesce((SELECT jsonb_agg(jsonb_build_object('player_id',a.player_id,'name',a.name,'mine',a.mine,'position',a.position,'busts',a.busts,'xp',a.xp,'qualified',a.qualified) ORDER BY a.position NULLS LAST,lower(a.name),a.player_id) FROM records a WHERE a.sng_id=sn.id),'[]'::jsonb)) ORDER BY sn.datum NULLS LAST,sn.naam,sn.id) FROM published sn WHERE sn.round_id=r.id),'[]'::jsonb))
   ORDER BY r.sort_order) FROM rounds r WHERE r.season_id=s.id),'[]'::jsonb) rounds
  FROM seasons s
 )
 SELECT jsonb_build_object('can_manage',public.optsch_is_module_manager('osc'),'seasons',coalesce((SELECT jsonb_agg(to_jsonb(s) ORDER BY s.year DESC NULLS LAST,s.name) FROM per_season s),'[]'::jsonb)) INTO result;
 RETURN result;
END
$function$
;
