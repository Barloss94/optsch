-- Activate after app with masked season read is deployed.
CREATE POLICY optsch_seasons_financial_read ON public.seasons AS RESTRICTIVE FOR SELECT TO authenticated USING (public.optsch_is_module_manager('ranking'));
