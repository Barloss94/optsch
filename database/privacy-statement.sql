CREATE TABLE public.optsch_privacy_releases (
 release_id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 version text UNIQUE NOT NULL CHECK (version ~ '^[0-9]+\.[0-9]+$'),
 effective_on date NOT NULL,
 summary text NOT NULL CHECK (length(summary) BETWEEN 1 AND 500),
 published_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.optsch_privacy_releases ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.optsch_privacy_releases FROM PUBLIC,anon,authenticated;
GRANT SELECT ON public.optsch_privacy_releases TO anon,authenticated;
CREATE POLICY optsch_privacy_release_read ON public.optsch_privacy_releases FOR SELECT TO anon,authenticated USING (true);
INSERT INTO public.optsch_privacy_releases(version,effective_on,summary) VALUES ('1.0','2027-01-01','Het eerste privacystatement van OPTSCH.');
CREATE TABLE public.optsch_privacy_acknowledgements (
 user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
 version text NOT NULL REFERENCES public.optsch_privacy_releases(version),
 acknowledged_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(user_id,version)
);
ALTER TABLE public.optsch_privacy_acknowledgements ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.optsch_privacy_acknowledgements FROM PUBLIC,anon,authenticated;
GRANT SELECT, INSERT(version) ON public.optsch_privacy_acknowledgements TO authenticated;
CREATE POLICY optsch_privacy_read_own ON public.optsch_privacy_acknowledgements FOR SELECT TO authenticated USING (user_id=(select auth.uid()));
CREATE POLICY optsch_privacy_ack_own ON public.optsch_privacy_acknowledgements FOR INSERT TO authenticated WITH CHECK (user_id=(select auth.uid()) AND version=(SELECT r.version FROM public.optsch_privacy_releases r ORDER BY r.release_id DESC LIMIT 1));
CREATE FUNCTION optsch_identity_internal.record_signup_privacy() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE required_version text;
BEGIN
 SELECT r.version INTO required_version FROM public.optsch_privacy_releases r ORDER BY r.release_id DESC LIMIT 1;
 IF NEW.raw_user_meta_data->>'optsch_privacy_version'=required_version THEN
  INSERT INTO public.optsch_privacy_acknowledgements(user_id,version) VALUES(NEW.id,required_version) ON CONFLICT DO NOTHING;
 END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION optsch_identity_internal.record_signup_privacy() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER optsch_record_signup_privacy AFTER INSERT ON auth.users FOR EACH ROW EXECUTE FUNCTION optsch_identity_internal.record_signup_privacy();
CREATE FUNCTION optsch_identity_internal.notify_privacy_release() RETURNS trigger LANGUAGE plpgsql SET search_path='' AS $$
BEGIN
 PERFORM optsch_notify.add_event('privacy-release:'||NEW.version,'general','Privacystatement bijgewerkt',
 left('Versie '||NEW.version||' · Ingangsdatum '||to_char(NEW.effective_on,'DD-MM-YYYY')||'. '||NEW.summary,500),
 'privacystatement/','{}'::uuid[]||optsch_notify.managers('player'));
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION optsch_identity_internal.notify_privacy_release() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER optsch_notify_privacy_release AFTER INSERT ON public.optsch_privacy_releases FOR EACH ROW EXECUTE FUNCTION optsch_identity_internal.notify_privacy_release();
