-- Freeze the current historical awards by competition, result and source player.
-- The archived standings use only XP, including the already frozen 2026 finale.
DO $snapshot$
BEGIN
  IF EXISTS (
    SELECT 1 FROM optsch_xp.result_awards a WHERE a.season_year<2027
      AND NOT EXISTS (
        SELECT 1 FROM optsch_xp.prize_awards() p
        WHERE p.season_year=a.season_year AND p.competition=a.competition
          AND p.result_key=a.result_key AND p.source_player_ref=a.source_player_ref
      )
  ) THEN
    RAISE EXCEPTION 'Historische XP bevat onbekende uitslagen; controleer de bron voor publicatie';
  END IF;
END
$snapshot$;
INSERT INTO optsch_xp.result_awards(competition,season_year,result_key,source_player_ref,xp)
SELECT competition,season_year,result_key,source_player_ref,xp
FROM optsch_xp.prize_awards() WHERE season_year<2027
ON CONFLICT (competition,result_key,source_player_ref)
DO UPDATE SET xp=excluded.xp WHERE optsch_xp.result_awards.xp IS DISTINCT FROM excluded.xp;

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
  UNION ALL
  SELECT 'ranking',s.year,r.result_key,r.player_id::text,round(r.prize*100)::integer
    FROM ranking_prizes r JOIN public.seasons s ON s.id=r.season_id
    WHERE s.year>=2027 AND r.player_id IS NOT NULL AND r.result_key IS NOT NULL AND round(r.prize*100)>0
  UNION ALL
  SELECT 'ranking',r.season_year,r.result_key,r.source_player_ref,r.xp FROM optsch_xp.ranking_round_prizes() r WHERE r.season_year>=2027 AND r.xp>0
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
