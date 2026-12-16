-- Transitional administrator verification pause; the shared legacy sites still need result entry.
-- Restore mandatory manager verification before launch:
-- UPDATE optsch_email_security.rollout_settings SET manager_verification_required=true WHERE singleton;
-- Account registration/address confirmation, role authorization, user opt-in and level-3 verification stay intact.
CREATE TABLE IF NOT EXISTS optsch_email_security.rollout_settings (
 singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
 manager_verification_required boolean NOT NULL DEFAULT true
);
ALTER TABLE optsch_email_security.rollout_settings ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE optsch_email_security.rollout_settings FROM PUBLIC, anon, authenticated;
INSERT INTO optsch_email_security.rollout_settings(singleton,manager_verification_required) VALUES(true,false)
 ON CONFLICT(singleton) DO NOTHING;
CREATE OR REPLACE FUNCTION optsch_email_security.require_action(p_action text, p_target jsonb DEFAULT '{}'::jsonb)
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
DECLARE v_level integer; v_user uuid:=auth.uid(); v_session uuid:=(auth.jwt()->>'session_id')::uuid; v_email text; v_id uuid;
BEGIN
 SELECT level INTO v_level FROM optsch_email_security.action_levels WHERE action_name=p_action;
 IF v_level IS NULL THEN RAISE EXCEPTION 'Onbekend beveiligingsniveau' USING ERRCODE='42501'; END IF;
 -- During the legacy transition, only established managers may skip routine action step-up.
 IF v_level IN (1,2) AND NOT coalesce((SELECT s.manager_verification_required FROM optsch_email_security.rollout_settings s WHERE s.singleton),true) AND optsch_email_security.is_privileged(v_user) THEN RETURN; END IF;
 v_email:=optsch_email_security.valid_email(v_user,v_session);
 IF v_email IS NULL THEN RAISE EXCEPTION 'EMAIL_VERIFICATION_REQUIRED' USING ERRCODE='42501'; END IF;
 IF v_level=1 AND public.optsch_email_status() THEN RETURN; END IF;
 IF v_level=2 AND EXISTS(SELECT 1 FROM optsch_email_security.challenges WHERE user_id=v_user AND session_id=v_session AND email=v_email AND verified_at>clock_timestamp()-interval '30 minutes' AND verified_until>clock_timestamp()) THEN RETURN; END IF;
 IF v_level=3 THEN
 SELECT id INTO v_id FROM optsch_email_security.challenges WHERE user_id=v_user AND session_id=v_session AND email=v_email AND action_name=p_action AND action_target=p_target AND consumed_at IS NULL AND verified_at>clock_timestamp()-interval '5 minutes' AND verified_until>clock_timestamp() AND invalidated_at IS NULL ORDER BY verified_at DESC LIMIT 1 FOR UPDATE;
 IF FOUND THEN UPDATE optsch_email_security.challenges SET consumed_at=clock_timestamp(),consumed_xid=pg_current_xact_id() WHERE id=v_id; RETURN; END IF;
 END IF;
 RAISE EXCEPTION 'EMAIL_VERIFICATION_REQUIRED: %',p_action USING ERRCODE='42501';
END $function$;
CREATE OR REPLACE FUNCTION public.optsch_email_action_ready(p_action text)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE v_level integer; v_email text; v_user uuid:=auth.uid(); v_session uuid:=(auth.jwt()->>'session_id')::uuid;
BEGIN
 SELECT level INTO v_level FROM optsch_email_security.action_levels WHERE action_name=p_action;
 IF v_level IN (1,2) AND NOT coalesce((SELECT s.manager_verification_required FROM optsch_email_security.rollout_settings s WHERE s.singleton),true) AND optsch_email_security.is_privileged(v_user) THEN RETURN true; END IF;
 IF v_level=1 THEN RETURN public.optsch_email_status(); END IF;
 IF v_level=2 THEN
 v_email:=optsch_email_security.valid_email(v_user,v_session);
 RETURN EXISTS(SELECT 1 FROM optsch_email_security.challenges WHERE user_id=v_user AND session_id=v_session AND email=v_email AND verified_at>clock_timestamp()-interval '30 minutes' AND verified_until>clock_timestamp());
 END IF;
 RETURN false;
END $function$;
CREATE OR REPLACE FUNCTION public.optsch_email_policy()
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
 SELECT jsonb_build_object(
 'mandatory',optsch_email_security.is_privileged(auth.uid()) AND NOT (NOT coalesce((SELECT s.manager_verification_required FROM optsch_email_security.rollout_settings s WHERE s.singleton),true)),
 'optional_enabled',coalesce((SELECT p.enabled FROM optsch_email_security.preferences p WHERE p.user_id=auth.uid()),false),
 'verified',public.optsch_email_status()
 )
 WHERE auth.uid() IS NOT NULL
$function$;
CREATE OR REPLACE FUNCTION public.optsch_email_set_preference(p_enabled boolean)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
BEGIN
 PERFORM optsch_email_security.require_action('optsch_email_set_preference',jsonb_build_object('p_enabled',p_enabled));
 IF auth.uid() IS NULL OR p_enabled IS NULL OR NOT public.optsch_is_approved_user() THEN
 RAISE EXCEPTION 'Geen toegang' USING ERRCODE='42501'; END IF;
 IF optsch_email_security.is_privileged(auth.uid()) AND NOT p_enabled AND NOT (NOT coalesce((SELECT s.manager_verification_required FROM optsch_email_security.rollout_settings s WHERE s.singleton),true)) THEN
 RAISE EXCEPTION 'Verificatie is verplicht voor beheeraccounts' USING ERRCODE='42501'; END IF;
 IF NOT public.optsch_email_status() THEN
 RAISE EXCEPTION 'Verifieer eerst je e-mailadres' USING ERRCODE='42501'; END IF;
 INSERT INTO optsch_email_security.preferences(user_id,enabled) VALUES(auth.uid(),p_enabled)
 ON CONFLICT(user_id) DO UPDATE SET enabled=excluded.enabled;
 RETURN p_enabled;
END $function$;
