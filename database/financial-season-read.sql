-- Financial season data remains available only to Ranking managers.
CREATE OR REPLACE VIEW public.optsch_ranking_seasons WITH (security_barrier=true) AS
SELECT s.id,s.name,s.year,s.is_active,
 CASE WHEN public.optsch_is_module_manager('ranking') THEN s.buy_in ELSE NULL END AS buy_in,
 s.max_finalists,s.max_waitlist,s.best_results_count,s.total_final_stack,s.base_final_stack,s.created_at,
 CASE WHEN public.optsch_is_module_manager('ranking') THEN s.final_pot_contribution ELSE NULL END AS final_pot_contribution,
 CASE WHEN public.optsch_is_module_manager('ranking') THEN s.variable_rules
      WHEN s.variable_rules IS NULL THEN NULL
      ELSE coalesce((SELECT jsonb_object_agg(key,value) FROM jsonb_each(s.variable_rules) WHERE key IN ('round_count','cycle_days','best_results_count','regulation_version','period_bonus_stack','direct_period_finalists','periods','bonus_points','special_multiplier','summer_before_double','summer_after_double','summer_before_name','summer_after_name','summer_before_format','summer_after_format','max_finalists','max_waitlist','base_final_stack','total_final_stack','ranking_logo_variant','paid_percentage','max_paid_places','payments_enabled','copy_players','minimum_participation','minimum_rounds','finale_qualification_ratio','qualification_ratio','min_participations','summer_start','summer_end','cycle_start')),'{}'::jsonb) END AS variable_rules
FROM public.seasons s
WHERE public.optsch_is_approved_user() OR public.optsch_is_module_manager('ranking');
REVOKE ALL ON public.optsch_ranking_seasons FROM PUBLIC,anon,authenticated;
GRANT SELECT ON public.optsch_ranking_seasons TO authenticated;
CREATE OR REPLACE FUNCTION public.finale_current_finalists(p_season_id uuid, p_candidate uuid DEFAULT NULL::uuid)
 RETURNS TABLE(player_id uuid, rank_position integer, qualification_type text)
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
  with eligible as (
    select q.player_id,q.rank_position,q.qualification_type,
      coalesce(r.status='confirmed',false) as confirmed
    from public.finale_qualifications q
    left join public.finale_registrations r on r.season_id=q.season_id and r.player_id=q.player_id
    where q.season_id=p_season_id and (q.player_id=p_candidate or not exists (
      select 1 from public.declined_finalists d where d.season_id=q.season_id and d.player_id=q.player_id
    ))
  )
  select e.player_id,e.rank_position,e.qualification_type from eligible e
  order by case when e.confirmed then 0 when e.qualification_type='finalist' then 1 else 2 end,e.rank_position
  limit CASE WHEN EXISTS(SELECT 1 FROM (SELECT id,year,is_active,max_finalists,variable_rules FROM public.seasons UNION ALL SELECT id,year,is_active,max_finalists,variable_rules FROM public.optsch_ranking_seasons v WHERE NOT EXISTS(SELECT 1 FROM public.seasons s0 WHERE s0.id=v.id)) s WHERE s.id=p_season_id AND s.year=2027 AND s.variable_rules->>'regulation_version'='2027') THEN (SELECT count(*) FROM public.finale_qualifications q WHERE q.season_id=p_season_id AND q.qualification_type='finalist') ELSE coalesce((select max_finalists from (SELECT id,year,is_active,max_finalists,variable_rules FROM public.seasons UNION ALL SELECT id,year,is_active,max_finalists,variable_rules FROM public.optsch_ranking_seasons v WHERE NOT EXISTS(SELECT 1 FROM public.seasons s0 WHERE s0.id=v.id)) s where id=p_season_id),27) END
$function$;
CREATE OR REPLACE FUNCTION public.optsch_ranking_payments_enabled(p_season_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
 SELECT coalesce((SELECT s.variable_rules->>'payments_enabled'='true' FROM (SELECT id,year,is_active,max_finalists,variable_rules FROM public.seasons UNION ALL SELECT id,year,is_active,max_finalists,variable_rules FROM public.optsch_ranking_seasons v WHERE NOT EXISTS(SELECT 1 FROM public.seasons s0 WHERE s0.id=v.id)) s WHERE s.id=p_season_id AND s.is_active),false)
$function$;
CREATE OR REPLACE FUNCTION public.optsch_round_score(p_season_id uuid, p_position integer, p_count integer, p_double boolean)
 RETURNS integer
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
 SELECT CASE WHEN p_position BETWEEN 1 AND p_count THEN (p_count-p_position+1+coalesce(CASE WHEN s.variable_rules?'bonus_points' THEN (s.variable_rules->'bonus_points'->>(p_position-1))::int ELSE (ARRAY[15,12,10,8,6,4,3,2,1])[p_position] END,0))*CASE WHEN p_double THEN coalesce((s.variable_rules->>'special_multiplier')::int,2) ELSE 1 END ELSE 0 END FROM (SELECT id,year,is_active,max_finalists,variable_rules FROM public.seasons UNION ALL SELECT id,year,is_active,max_finalists,variable_rules FROM public.optsch_ranking_seasons v WHERE NOT EXISTS(SELECT 1 FROM public.seasons s0 WHERE s0.id=v.id)) s WHERE s.id=p_season_id;
$function$;
