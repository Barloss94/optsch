-- Activate only after the central app has been deployed with the masked read views.
-- Restrictive policies preserve every existing write policy and require the role for direct reads.
CREATE POLICY optsch_round_results_financial_read ON public.round_results AS RESTRICTIVE FOR SELECT TO authenticated USING (public.optsch_is_module_manager('ranking'));
CREATE POLICY optsch_final_results_financial_read ON public.final_results AS RESTRICTIVE FOR SELECT TO authenticated USING (public.optsch_is_module_manager('ranking'));
CREATE POLICY optsch_team_event_players_financial_read ON public.team_event_players AS RESTRICTIVE FOR SELECT TO authenticated USING (public.optsch_is_module_manager('ranking'));
