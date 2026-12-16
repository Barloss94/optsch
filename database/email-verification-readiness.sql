
CREATE FUNCTION public.optsch_email_action_ready(p_action text) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE v_level integer; v_email text; v_user uuid:=auth.uid(); v_session uuid:=(auth.jwt()->>'session_id')::uuid;
BEGIN
 SELECT level INTO v_level FROM optsch_email_security.action_levels WHERE action_name=p_action;
 IF v_level=1 THEN RETURN public.optsch_email_status(); END IF;
 IF v_level=2 THEN
 v_email:=optsch_email_security.valid_email(v_user,v_session);
 RETURN EXISTS(SELECT 1 FROM optsch_email_security.challenges WHERE user_id=v_user AND session_id=v_session AND email=v_email AND verified_at>clock_timestamp()-interval '30 minutes' AND verified_until>clock_timestamp());
 END IF;
 RETURN false;
END $$;
REVOKE ALL ON FUNCTION public.optsch_email_action_ready(text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.optsch_email_action_ready(text) TO authenticated;
