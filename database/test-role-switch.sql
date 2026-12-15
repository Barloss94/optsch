-- Scope a test-only role switch to the existing, explicitly designated account.
-- The technical admin singleton constraint is intentionally unchanged.
CREATE OR REPLACE FUNCTION public.optsch_test_role_state()
RETURNS text LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=''
AS $$
DECLARE u uuid:=auth.uid(); r text; m text;
BEGIN
 IF u IS DISTINCT FROM '10b4bbb4-d4c1-4219-974c-633814b9044c'::uuid OR NOT EXISTS(SELECT 1 FROM auth.users WHERE id=u AND lower(email)='test@test.test') THEN RETURN NULL; END IF;
 SELECT role INTO r FROM public.profiles WHERE id=u;
 IF r='viewer' THEN RETURN 'viewer'; END IF;
 IF EXISTS(SELECT 1 FROM public.optsch_general_managers WHERE user_id=u) THEN
  IF EXISTS(SELECT 1 FROM public.optsch_module_managers WHERE user_id=u) THEN RETURN 'all_competitions'; END IF;
  RETURN 'general';
 END IF;
 SELECT module INTO m FROM public.optsch_module_managers WHERE user_id=u ORDER BY module LIMIT 1;
 IF m IS NOT NULL THEN RETURN m; END IF;
 IF EXISTS(SELECT 1 FROM public.optsch_extra_permissions WHERE user_id=u AND permission='ranking_results_submit') THEN RETURN 'ranking_results'; END IF;
 IF EXISTS(SELECT 1 FROM public.optsch_season_approvers WHERE user_id=u) THEN RETURN 'season_approver'; END IF;
 RETURN 'player';
END $$;
CREATE OR REPLACE FUNCTION public.optsch_test_set_role(p_role text)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path=''
AS $$
DECLARE u uuid:=auth.uid(); mod text;
BEGIN
 IF public.optsch_test_role_state() IS NULL THEN RAISE EXCEPTION 'Geen toegang tot de rolswitch' USING ERRCODE='42501'; END IF;
 IF p_role IS NULL OR p_role NOT IN ('viewer','player','general','ranking_results','ranking','osc','ohc','supercup','season_approver','all_competitions') THEN RAISE EXCEPTION 'Ongeldige testrol' USING ERRCODE='22023'; END IF;
 PERFORM 1 FROM public.profiles WHERE id=u FOR UPDATE;
 DELETE FROM public.optsch_module_managers WHERE user_id=u;
 DELETE FROM public.optsch_general_managers WHERE user_id=u;
 DELETE FROM public.optsch_extra_permissions WHERE user_id=u;
 DELETE FROM public.optsch_season_approvers WHERE user_id=u;
 DELETE FROM osc.app_users WHERE user_id=u;
 UPDATE public.profiles SET role=CASE WHEN p_role='viewer' THEN 'viewer' ELSE 'player' END WHERE id=u;
 IF p_role IN ('general','all_competitions') THEN INSERT INTO public.optsch_general_managers(user_id) VALUES(u); END IF;
 IF p_role='ranking_results' THEN INSERT INTO public.optsch_extra_permissions(user_id,permission) VALUES(u,'ranking_results_submit'); END IF;
 IF p_role IN ('season_approver','all_competitions') THEN
  INSERT INTO public.optsch_season_approvers(user_id,competition) SELECT u,x FROM unnest(ARRAY['ranking','osc','supercup']) x;
 END IF;
 IF p_role IN ('ranking','osc','ohc','supercup','all_competitions') THEN
  FOR mod IN SELECT x FROM unnest(ARRAY['ranking','osc','ohc','supercup']) x WHERE x=p_role OR p_role='all_competitions' LOOP
   INSERT INTO public.optsch_module_managers(user_id,module) VALUES(u,mod);
  END LOOP;
 END IF;
 IF p_role IN ('osc','all_competitions') THEN
  INSERT INTO osc.app_users(user_id,email,naam,role,active) VALUES(u,'test@test.test','TEST','admin',true);
 END IF;
 RETURN p_role;
END $$;
REVOKE ALL ON FUNCTION public.optsch_test_role_state(),public.optsch_test_set_role(text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.optsch_test_role_state(),public.optsch_test_set_role(text) TO authenticated;
