CREATE TABLE optsch_email_security.preferences (
 user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
 enabled boolean NOT NULL DEFAULT true
);
ALTER TABLE optsch_email_security.preferences ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON optsch_email_security.preferences FROM PUBLIC,anon,authenticated;

CREATE FUNCTION optsch_email_security.is_privileged(p_user uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' AS $$
 SELECT p_user IS NOT NULL AND (
 EXISTS(SELECT 1 FROM public.profiles p WHERE p.id=p_user AND p.role IN ('admin','host'))
 OR EXISTS(SELECT 1 FROM public.optsch_general_managers m WHERE m.user_id=p_user)
 OR EXISTS(SELECT 1 FROM public.optsch_module_managers m WHERE m.user_id=p_user)
 OR EXISTS(SELECT 1 FROM public.optsch_extra_permissions m WHERE m.user_id=p_user)
 OR EXISTS(SELECT 1 FROM public.optsch_season_approvers m WHERE m.user_id=p_user)
 OR EXISTS(SELECT 1 FROM osc.app_users m WHERE m.user_id=p_user AND m.active AND m.role='admin')
 OR EXISTS(SELECT 1 FROM public.ohc_admin_access m WHERE m.user_id=p_user AND m.active)
 OR EXISTS(SELECT 1 FROM public.cashgame_host_access m WHERE m.user_id=p_user)
 )
$$;
REVOKE ALL ON FUNCTION optsch_email_security.is_privileged(uuid) FROM PUBLIC,anon,authenticated;

CREATE FUNCTION public.optsch_email_policy() RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT jsonb_build_object(
 'mandatory',optsch_email_security.is_privileged(auth.uid()),
 'optional_enabled',coalesce((SELECT p.enabled FROM optsch_email_security.preferences p WHERE p.user_id=auth.uid()),false),
 'verified',public.optsch_email_status()
 )
 WHERE auth.uid() IS NOT NULL
$$;
REVOKE ALL ON FUNCTION public.optsch_email_policy() FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.optsch_email_policy() TO authenticated;

CREATE FUNCTION public.optsch_email_set_preference(p_enabled boolean) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF auth.uid() IS NULL OR p_enabled IS NULL OR NOT public.optsch_is_approved_user() THEN
 RAISE EXCEPTION 'Geen toegang' USING ERRCODE='42501'; END IF;
 IF optsch_email_security.is_privileged(auth.uid()) AND NOT p_enabled THEN
 RAISE EXCEPTION 'Verificatie is verplicht voor beheeraccounts' USING ERRCODE='42501'; END IF;
 IF NOT public.optsch_email_status() THEN
 RAISE EXCEPTION 'Verifieer eerst je e-mailadres' USING ERRCODE='42501'; END IF;
 INSERT INTO optsch_email_security.preferences(user_id,enabled) VALUES(auth.uid(),p_enabled)
 ON CONFLICT(user_id) DO UPDATE SET enabled=excluded.enabled;
 RETURN p_enabled;
END $$;
REVOKE ALL ON FUNCTION public.optsch_email_set_preference(boolean) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.optsch_email_set_preference(boolean) TO authenticated;
