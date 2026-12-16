ALTER TABLE optsch_email_security.challenges ADD COLUMN consumed_xid xid8;
CREATE OR REPLACE FUNCTION optsch_email_security.require_action(p_action text, p_target jsonb DEFAULT '{}'::jsonb)
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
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
 IF FOUND THEN UPDATE optsch_email_security.challenges SET consumed_at=clock_timestamp(),consumed_xid=pg_current_xact_id() WHERE id=v_id; RETURN; END IF;
 END IF;
 RAISE EXCEPTION 'EMAIL_VERIFICATION_REQUIRED: %',p_action USING ERRCODE='42501';
END $function$;
CREATE FUNCTION optsch_email_security.check_lifecycle_write() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE v_old jsonb:=to_jsonb(OLD); v_new jsonb:=to_jsonb(NEW); v_year integer; v_comp text; v_close boolean:=false; v_reopen boolean:=false; v_target jsonb;
BEGIN
 IF auth.uid() IS NULL THEN IF TG_OP='DELETE' THEN RETURN OLD;ELSE RETURN NEW;END IF; END IF;
 v_comp:=CASE WHEN TG_TABLE_SCHEMA='osc' THEN 'osc' WHEN TG_TABLE_NAME='seasons' THEN 'ranking' WHEN TG_TABLE_NAME='supercup_editions' THEN 'supercup' ELSE 'joint' END;
 v_year:=coalesce(v_old->>'year',v_old->>'jaar')::integer;
 v_target:=jsonb_build_object('competition',v_comp,'year',v_year,'id',v_old->>'id');
 IF TG_OP='DELETE' THEN
   PERFORM optsch_email_security.require_action('delete_season',v_target); RETURN OLD;
 END IF;
 IF v_comp='ranking' THEN
   v_close:=v_old->>'is_active'='true' AND v_new->>'is_active'='false';
   v_reopen:=v_old->>'is_active'='false' AND v_new->>'is_active'='true';
 ELSIF v_comp IN ('osc','joint') THEN
   v_close:=v_old->>'status' NOT IN ('gearchiveerd','archived') AND v_new->>'status' IN ('gearchiveerd','archived');
   v_reopen:=v_old->>'status' IN ('gearchiveerd','archived') AND v_new->>'status' NOT IN ('gearchiveerd','archived');
 ELSE
   v_close:=v_old->>'archived_at' IS NULL AND v_new->>'archived_at' IS NOT NULL;
   v_reopen:=v_old->>'archived_at' IS NOT NULL AND v_new->>'archived_at' IS NULL;
 END IF;
 IF v_close AND NOT EXISTS(SELECT 1 FROM optsch_email_security.challenges c WHERE c.user_id=auth.uid() AND c.session_id=(auth.jwt()->>'session_id')::uuid AND c.consumed_xid=pg_current_xact_id_if_assigned() AND c.action_name='optsch_archive_joint_plan' AND c.action_target=jsonb_build_object('p_year',v_year)) THEN
 RAISE EXCEPTION 'Sluit het seizoen af via de gezamenlijke, e-mailgeverifieerde archieffunctie.' USING ERRCODE='42501';
 END IF;
 IF v_reopen THEN PERFORM optsch_email_security.require_action('reopen_season',v_target); END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION optsch_email_security.check_lifecycle_write() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER optsch_email_lifecycle_guard BEFORE UPDATE OR DELETE ON public.seasons FOR EACH ROW EXECUTE FUNCTION optsch_email_security.check_lifecycle_write();
CREATE TRIGGER optsch_email_lifecycle_guard BEFORE UPDATE OR DELETE ON osc.seasons FOR EACH ROW EXECUTE FUNCTION optsch_email_security.check_lifecycle_write();
CREATE TRIGGER optsch_email_lifecycle_guard BEFORE UPDATE OR DELETE ON public.supercup_editions FOR EACH ROW EXECUTE FUNCTION optsch_email_security.check_lifecycle_write();
CREATE TRIGGER optsch_email_lifecycle_guard BEFORE UPDATE OR DELETE ON public.optsch_joint_season_plans FOR EACH ROW EXECUTE FUNCTION optsch_email_security.check_lifecycle_write();
