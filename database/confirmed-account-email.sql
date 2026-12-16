
CREATE FUNCTION optsch_email_security.check_profile_email_confirmation() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE v_email text; v_confirmed timestamptz;
BEGIN
 -- Registration starts as viewer. Approval and profile email updates must use the Auth record.
 IF TG_OP='UPDATE' THEN
   IF NEW.email IS NOT DISTINCT FROM OLD.email AND
      (NEW.role IS NOT DISTINCT FROM OLD.role OR NEW.role NOT IN ('player','admin','host'))
   THEN RETURN NEW; END IF;
 ELSE
   IF NEW.role NOT IN ('player','admin','host') THEN RETURN NEW; END IF;
 END IF;
 SELECT u.email::text,u.email_confirmed_at INTO v_email,v_confirmed
 FROM auth.users u WHERE u.id=NEW.id AND u.deleted_at IS NULL;
 IF v_confirmed IS NULL OR v_email IS NULL OR NEW.email IS DISTINCT FROM v_email THEN
   RAISE EXCEPTION 'Bevestig eerst het geregistreerde e-mailadres. Het profieladres kan uitsluitend via Supabase Auth worden gewijzigd.' USING ERRCODE='42501';
 END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION optsch_email_security.check_profile_email_confirmation() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER optsch_profile_email_confirmation
BEFORE INSERT OR UPDATE OF email,role ON public.profiles
FOR EACH ROW EXECUTE FUNCTION optsch_email_security.check_profile_email_confirmation();

CREATE FUNCTION public.optsch_pending_verified_guests() RETURNS TABLE(id uuid,email text,display_name text,created_at timestamptz)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF auth.uid() IS NULL OR NOT (public.optsch_is_general_manager() OR public.is_admin()) THEN
 RAISE EXCEPTION 'Geen beheerrechten' USING ERRCODE='42501'; END IF;
 RETURN QUERY SELECT p.id,p.email,p.display_name,p.created_at
 FROM public.profiles p JOIN auth.users u ON u.id=p.id
 WHERE p.role='viewer' AND u.deleted_at IS NULL AND u.email_confirmed_at IS NOT NULL AND u.email IS NOT NULL AND p.email=u.email
 ORDER BY p.created_at;
END $$;
REVOKE ALL ON FUNCTION public.optsch_pending_verified_guests() FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.optsch_pending_verified_guests() TO authenticated;
