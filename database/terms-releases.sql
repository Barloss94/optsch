-- Release history: a cosmetic revision may retain the prior acceptance_version.
CREATE TABLE public.optsch_terms_releases (
 release_id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 version text UNIQUE NOT NULL CHECK (version ~ '^[0-9]+\.[0-9]+$'),
 acceptance_version text NOT NULL CHECK (acceptance_version ~ '^[0-9]+\.[0-9]+$'),
 effective_on date NOT NULL,
 summary text NOT NULL CHECK (length(summary) BETWEEN 1 AND 500),
 published_at timestamptz NOT NULL DEFAULT now(),
 CONSTRAINT optsch_terms_required_release FOREIGN KEY (acceptance_version) REFERENCES public.optsch_terms_releases(version)
);
ALTER TABLE public.optsch_terms_releases ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.optsch_terms_releases FROM PUBLIC,anon,authenticated;
GRANT SELECT ON public.optsch_terms_releases TO anon,authenticated;
CREATE POLICY optsch_terms_public_releases ON public.optsch_terms_releases FOR SELECT TO anon,authenticated USING (true);
INSERT INTO public.optsch_terms_releases(version,acceptance_version,effective_on,summary) VALUES ('1.0','1.0','2027-01-01','De eerste algemene voorwaarden van OPTSCH.');
DROP POLICY optsch_terms_accept_own ON public.optsch_terms_acceptances;
CREATE POLICY optsch_terms_accept_own ON public.optsch_terms_acceptances FOR INSERT TO authenticated WITH CHECK (
 user_id=(select auth.uid()) AND version=(SELECT r.acceptance_version FROM public.optsch_terms_releases r ORDER BY r.release_id DESC LIMIT 1)
);
CREATE OR REPLACE FUNCTION optsch_identity_internal.record_signup_terms() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE required_version text;
BEGIN
 SELECT r.acceptance_version INTO required_version FROM public.optsch_terms_releases r ORDER BY r.release_id DESC LIMIT 1;
 IF NEW.raw_user_meta_data->>'optsch_terms_version'=required_version THEN
  INSERT INTO public.optsch_terms_acceptances(user_id,version) VALUES(NEW.id,required_version) ON CONFLICT DO NOTHING;
 END IF;
 RETURN NEW;
END $$;
CREATE FUNCTION optsch_identity_internal.notify_terms_release() RETURNS trigger LANGUAGE plpgsql SET search_path='' AS $$
BEGIN
 PERFORM optsch_notify.add_event('terms-release:'||NEW.version,'general','Algemene voorwaarden bijgewerkt',
  left('Versie '||NEW.version||' · Ingangsdatum '||to_char(NEW.effective_on,'DD-MM-YYYY')||'. '||
   CASE WHEN NEW.acceptance_version=NEW.version THEN 'Opnieuw akkoord vereist. ' ELSE 'Opnieuw akkoord is niet nodig. ' END||NEW.summary,500),
  'voorwaarden/','{}'::uuid[]||optsch_notify.managers('player'));
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION optsch_identity_internal.notify_terms_release() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER optsch_notify_terms_release AFTER INSERT ON public.optsch_terms_releases FOR EACH ROW EXECUTE FUNCTION optsch_identity_internal.notify_terms_release();
