-- Apply only after the 2027 ranking and Supercup server migrations have passed integration tests.
-- Existing approval guards remain active: changing the concept can reset approvals/calendar.
-- Preserve the existing fee and final payout settings; 2027 round costs and special formats are not yet decided.
UPDATE public.optsch_joint_season_plans
SET settings=jsonb_set(jsonb_set(settings,'{ranking}',(settings->'ranking')||jsonb_build_object(
 'best_results_count',24,'regulation_version',2027,'period_bonus_stack',2000,
 'direct_period_finalists',true,'summer_before_double',false,'summer_after_double',false
),true),'{supercup,qualification_sources}',
'[{"key":"ranking","label":"Rankingseizoen"},{"key":"osc","label":"OSC"},{"key":"ranking_period_1","label":"Rankingperiode 1"},{"key":"ranking_period_2","label":"Rankingperiode 2"},{"key":"ranking_period_3","label":"Rankingperiode 3"},{"key":"ranking_period_4","label":"Rankingperiode 4"},{"key":"ranking_finale","label":"Rankingfinale"}]'::jsonb,true)
WHERE year=2027 AND status='concept';

-- OSC preliminary SNGs: 70/30; preserve round pot and final distribution.
UPDATE public.optsch_joint_season_plans
SET settings=jsonb_set(settings,'{osc}',coalesce(settings->'osc','{}'::jsonb)||jsonb_build_object('preliminary_payout_percentages',jsonb_build_array(70,30,0),'voorronde_payout_percentages',jsonb_build_array(70,30,0),'kwartfinale_payout_percentages',jsonb_build_array(70,30,0),'halve_finale_payout_percentages',jsonb_build_array(70,30,0)),true)
WHERE year=2027 AND status='concept';
