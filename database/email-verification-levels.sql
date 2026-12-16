
ALTER TABLE optsch_email_security.challenges ADD COLUMN action_name text, ADD COLUMN action_target jsonb, ADD COLUMN consumed_at timestamptz;
CREATE TABLE optsch_email_security.action_levels(action_name text PRIMARY KEY, level integer NOT NULL CHECK(level BETWEEN 1 AND 3));
INSERT INTO optsch_email_security.action_levels VALUES
('new_results',1),('add_participant',1),('draw',1),('csv_import',1),('schedule_change',1),
('correct_results',2),('change_prizes',2),('change_rules',2),('merge_players',2),('change_qualification',2),('change_final_calendar',2),
('optsch_archive_joint_plan',3),('optsch_execute_account_removal',3),('ohc_archive_and_start_new',3),('ohc_reset_current',3),('reopen_season',3),('delete_season',3),('delete_history',3),('change_permissions',3),('activate_finance',3),('change_email',3),('optsch_email_set_preference',3);
ALTER TABLE optsch_email_security.action_levels ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON optsch_email_security.action_levels FROM PUBLIC,anon,authenticated;
CREATE OR REPLACE FUNCTION optsch_email_security.valid_email(p_user uuid,p_session uuid) RETURNS text
LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' AS $$
 SELECT u.email::text FROM auth.users u JOIN auth.sessions s ON s.user_id=u.id
 JOIN public.profiles p ON p.id=u.id
 WHERE u.id=p_user AND s.id=p_session AND (s.not_after IS NULL OR s.not_after>now())
 AND u.email_confirmed_at IS NOT NULL AND u.email IS NOT NULL AND u.deleted_at IS NULL
 AND (u.banned_until IS NULL OR u.banned_until<=now()) AND p.role IN ('viewer','player','host','admin')
$$;
CREATE FUNCTION public.optsch_email_issue_action(p_user uuid,p_session uuid,p_action text,p_target jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE v jsonb;
BEGIN
 IF p_action IS NULL OR p_target IS NULL OR jsonb_typeof(p_target)<>'object' OR length(p_target::text)>2048 OR NOT EXISTS(SELECT 1 FROM optsch_email_security.action_levels WHERE action_name=p_action AND level=3) THEN RETURN jsonb_build_object('status','invalid'); END IF;
 v:=public.optsch_email_issue(p_user,p_session);
 IF v->>'status'='issued' THEN UPDATE optsch_email_security.challenges SET action_name=p_action,action_target=p_target WHERE id=(v->>'challenge_id')::uuid; END IF;
 RETURN v;
END $$;
REVOKE ALL ON FUNCTION public.optsch_email_issue_action(uuid,uuid,text,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.optsch_email_issue_action(uuid,uuid,text,jsonb) TO service_role;
CREATE FUNCTION optsch_email_security.require_action(p_action text,p_target jsonb DEFAULT '{}'::jsonb) RETURNS void
LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE v_level integer; v_user uuid:=auth.uid(); v_session uuid:=(auth.jwt()->>'session_id')::uuid; v_email text; v_id uuid;
BEGIN
 SELECT level INTO v_level FROM optsch_email_security.action_levels WHERE action_name=p_action;
 IF v_level IS NULL THEN RAISE EXCEPTION 'Onbekend beveiligingsniveau' USING ERRCODE='42501'; END IF;
 v_email:=optsch_email_security.valid_email(v_user,v_session);
 IF v_email IS NULL THEN RAISE EXCEPTION 'EMAIL_VERIFICATION_REQUIRED' USING ERRCODE='42501'; END IF;
 IF v_level=1 AND public.optsch_email_status() THEN RETURN; END IF;
 IF v_level=2 AND EXISTS(SELECT 1 FROM optsch_email_security.challenges WHERE user_id=v_user AND session_id=v_session AND email=v_email AND verified_at>clock_timestamp()-interval '30 minutes' AND verified_until>clock_timestamp()) THEN RETURN; END IF;
 IF v_level=3 THEN
 SELECT id INTO v_id FROM optsch_email_security.challenges WHERE user_id=v_user AND session_id=v_session AND email=v_email AND action_name=p_action AND action_target=p_target AND consumed_at IS NULL AND verified_at>clock_timestamp()-interval '5 minutes' AND verified_until>clock_timestamp() AND invalidated_at IS NULL ORDER BY verified_at DESC LIMIT 1 FOR UPDATE;
 IF FOUND THEN UPDATE optsch_email_security.challenges SET consumed_at=clock_timestamp() WHERE id=v_id; RETURN; END IF;
 END IF;
 RAISE EXCEPTION 'EMAIL_VERIFICATION_REQUIRED: %',p_action USING ERRCODE='42501';
END $$;
REVOKE ALL ON FUNCTION optsch_email_security.require_action(text,jsonb) FROM PUBLIC,anon,authenticated;
