-- Historical prize results are copied once as XP. The standings do not read
-- financial columns, and player merges still take effect through the source links.
CREATE TABLE IF NOT EXISTS optsch_xp.result_awards (
  competition text NOT NULL CHECK (competition IN ('ranking','osc','ohc','supercup')),
  season_year integer NOT NULL,
  result_key text NOT NULL,
  source_player_ref text NOT NULL CHECK (btrim(source_player_ref)<>''),
  xp integer NOT NULL CHECK (xp > 0),
  PRIMARY KEY (competition, result_key, source_player_ref)
);

ALTER TABLE optsch_xp.result_awards ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON optsch_xp.result_awards FROM PUBLIC, anon, authenticated;

WITH historic_ranking AS (
  SELECT s.year AS season_year, 'round:' || r.round_id AS result_key, r.player_id, r.prize
  FROM public.round_results r
  JOIN public.rounds d ON d.id=r.round_id AND d.round_type IS DISTINCT FROM 'team_event'
  JOIN public.seasons s ON s.id=r.season_id
  WHERE r.position>0
  UNION ALL
  SELECT s.year, 'team:' || t.tournament_id, t.player_id, t.prize
  FROM public.team_event_players t JOIN public.seasons s ON s.id=t.season_id
  WHERE t.finish_position>0
  UNION ALL
  SELECT s.year, 'final:' || f.season_id, f.player_id, f.prize
  FROM public.final_results f JOIN public.seasons s ON s.id=f.season_id
  WHERE f.position>0
)
INSERT INTO optsch_xp.result_awards(competition,season_year,result_key,source_player_ref,xp)
SELECT 'ranking', season_year, result_key, player_id::text, round(max(prize)*100)::integer
FROM historic_ranking
WHERE season_year<2027 AND player_id IS NOT NULL AND result_key IS NOT NULL AND round(prize*100)>0
GROUP BY season_year,result_key,player_id
ON CONFLICT DO NOTHING;

-- The OSC archive also calculates prizes on read. For older results where the
-- payout column was never populated, reproduce that archive calculation once.
WITH editions AS (
  SELECT s.id,s.jaar AS season_year, s.instellingen_json->'payout_rules' AS rules,
    greatest(0,
      (SELECT count(*) FROM osc.players p WHERE p.season_id=s.id)*coalesce(s.buy_in,15)
      -coalesce(s.kosten,0)
      -greatest(0,coalesce((s.instellingen_json#>>'{payout_rules,supercup_contribution}')::numeric,0))
    ) AS net_pool
  FROM osc.seasons s WHERE s.jaar<2027
), phases AS (
  SELECT e.*,sn.id AS sng_id,sn.ronde_type,sn.status,
    count(*) OVER (PARTITION BY e.id,sn.ronde_type) AS sng_count,
    array_position(ARRAY['voorronde','kwartfinale','halve_finale','finale'],sn.ronde_type)-1 AS phase_index
  FROM editions e JOIN osc.sngs sn ON sn.season_id=e.id
), amounts AS (
  SELECT p.*,
    round(net_pool*coalesce((rules->'round_pot_percentages'->>phase_index)::numeric,
      (ARRAY[25,20,10,45])[phase_index+1])/sng_count) AS sng_cents,
    CASE WHEN ronde_type='finale' THEN
      coalesce(rules->'final_payout_percentages','[25,16.5,12.5,10.5,8.5,7.5,7,6.5,6]'::jsonb)
    ELSE coalesce(rules->(ronde_type||'_payout_percentages'),
      rules->'preliminary_payout_percentages','[50,30,20]'::jsonb)
    END AS percentages
  FROM phases p WHERE p.phase_index IS NOT NULL AND p.status='afgerond'
), slots AS (
  SELECT a.season_year,a.sng_id,pos.ordinality AS position,
    5*floor(a.sng_cents*pos.value::numeric/500) AS base_xp,
    5*floor(a.sng_cents/5) AS available_xp
  FROM amounts a CROSS JOIN LATERAL jsonb_array_elements_text(a.percentages) WITH ORDINALITY AS pos(value,ordinality)
), archive_awards AS (
  SELECT s.season_year,s.sng_id,s.position,
    s.base_xp+CASE WHEN s.position=1 THEN
      greatest(0,s.available_xp-sum(s.base_xp) OVER (PARTITION BY s.sng_id))
    ELSE 0 END AS xp
  FROM slots s
), results AS (
  SELECT a.season_year,'sng:' || a.sng_id AS result_key,sp.player_id::text AS source_player_ref,
    coalesce(round(sp.payout*100),s.xp)::integer AS xp
  FROM amounts a JOIN osc.sng_players sp ON sp.sng_id=a.sng_id AND sp.eindpositie>0
  LEFT JOIN archive_awards s ON s.sng_id=a.sng_id AND s.position=sp.eindpositie
  WHERE sp.player_id IS NOT NULL
)
INSERT INTO optsch_xp.result_awards(competition,season_year,result_key,source_player_ref,xp)
SELECT 'osc',season_year,result_key,source_player_ref,max(xp)
FROM results WHERE xp>0 GROUP BY season_year,result_key,source_player_ref
ON CONFLICT DO NOTHING;

-- The historical Supercup used a fixed pool of 5,000 XP, winner takes all.
INSERT INTO optsch_xp.result_awards(competition,season_year,result_key,source_player_ref,xp)
SELECT 'supercup',e.year,'cup:' || e.id,q.player_id::text,5000
FROM public.supercup_editions e JOIN public.supercup_qualifiers q ON q.edition_id=e.id
WHERE e.year=2026 AND e.status='afgerond' AND q.finish_position=1 AND q.player_id IS NOT NULL
ON CONFLICT DO NOTHING;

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
    FROM optsch_xp.result_awards a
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
