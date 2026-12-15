-- Versioned acknowledgement records. Legacy websites are not gated.
CREATE TABLE IF NOT EXISTS public.optsch_terms_acceptances (
 user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
 version text NOT NULL CHECK (version ~ '^[0-9]+\.[0-9]+$'),
 accepted_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(user_id,version)
);
ALTER TABLE public.optsch_terms_acceptances ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.optsch_terms_acceptances FROM PUBLIC,anon,authenticated;
GRANT SELECT, INSERT(version) ON public.optsch_terms_acceptances TO authenticated;
CREATE POLICY optsch_terms_read_own ON public.optsch_terms_acceptances FOR SELECT TO authenticated USING (user_id=(select auth.uid()));
CREATE POLICY optsch_terms_accept_own ON public.optsch_terms_acceptances FOR INSERT TO authenticated WITH CHECK (user_id=(select auth.uid()) AND version='1.0');
-- Record an explicit registration acknowledgement only at creation, not from mutable metadata later.
CREATE FUNCTION optsch_identity_internal.record_signup_terms() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF NEW.raw_user_meta_data->>'optsch_terms_version'='1.0' THEN
  INSERT INTO public.optsch_terms_acceptances(user_id,version) VALUES(NEW.id,'1.0') ON CONFLICT DO NOTHING;
 END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION optsch_identity_internal.record_signup_terms() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER optsch_record_signup_terms AFTER INSERT ON auth.users FOR EACH ROW EXECUTE FUNCTION optsch_identity_internal.record_signup_terms();
