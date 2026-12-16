CREATE SCHEMA IF NOT EXISTS optsch_email_security;
REVOKE ALL ON SCHEMA optsch_email_security FROM PUBLIC, anon, authenticated;
CREATE TABLE optsch_email_security.key_material (
 singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
 secret bytea NOT NULL
);
INSERT INTO optsch_email_security.key_material(singleton,secret) VALUES (true,extensions.gen_random_bytes(32));
CREATE TABLE optsch_email_security.challenges (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
 session_id uuid NOT NULL, -- Keep quota history across logout; session validity is checked separately.
 email text NOT NULL,
 code_mac bytea NOT NULL,
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 expires_at timestamptz NOT NULL,
 attempts integer NOT NULL DEFAULT 0 CHECK(attempts BETWEEN 0 AND 5),
 invalidated_at timestamptz,
 verified_at timestamptz,
 verified_until timestamptz
);
CREATE INDEX ON optsch_email_security.challenges(user_id,created_at DESC);
CREATE INDEX ON optsch_email_security.challenges(session_id,created_at DESC);
CREATE INDEX ON optsch_email_security.challenges(created_at);
ALTER TABLE optsch_email_security.key_material ENABLE ROW LEVEL SECURITY;
ALTER TABLE optsch_email_security.challenges ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON ALL TABLES IN SCHEMA optsch_email_security FROM PUBLIC, anon, authenticated;
CREATE FUNCTION optsch_email_security.valid_email(p_user uuid,p_session uuid) RETURNS text
LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' AS $$
 SELECT u.email::text FROM auth.users u JOIN auth.sessions s ON s.user_id=u.id
 JOIN public.profiles p ON p.id=u.id
 WHERE u.id=p_user AND s.id=p_session AND (s.not_after IS NULL OR s.not_after>now())
 AND u.email_confirmed_at IS NOT NULL AND u.email IS NOT NULL AND u.deleted_at IS NULL
 AND (u.banned_until IS NULL OR u.banned_until<=now()) AND p.role IN ('player','admin')
$$;
REVOKE ALL ON FUNCTION optsch_email_security.valid_email(uuid,uuid) FROM PUBLIC,anon,authenticated;
CREATE FUNCTION public.optsch_email_issue(p_user uuid,p_session uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE v_email text; v_code text; v_random bytea; v_number integer; v_id uuid:=gen_random_uuid(); v_key bytea; v_now timestamptz;
BEGIN
 PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('optsch-email-user:'||p_user::text,0));
 PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('optsch-email-quota',0));
 v_email:=optsch_email_security.valid_email(p_user,p_session);
 IF v_email IS NULL THEN RETURN jsonb_build_object('status','denied'); END IF;
 v_now:=clock_timestamp();
 IF EXISTS (SELECT 1 FROM optsch_email_security.challenges WHERE user_id=p_user AND created_at>v_now-interval '60 seconds')
 OR (SELECT count(*) FROM optsch_email_security.challenges WHERE user_id=p_user AND created_at>v_now-interval '1 hour')>=5
 OR (SELECT count(*) FROM optsch_email_security.challenges WHERE user_id=p_user AND created_at>v_now-interval '24 hours')>=10
 OR (SELECT count(*) FROM optsch_email_security.challenges WHERE created_at>v_now-interval '24 hours')>=80
 THEN RETURN jsonb_build_object('status','rate_limited'); END IF;
 LOOP
  v_random:=extensions.gen_random_bytes(3);
  v_number:=get_byte(v_random,0)*65536+get_byte(v_random,1)*256+get_byte(v_random,2);
  EXIT WHEN v_number<16000000;
 END LOOP;
 v_code:=lpad((v_number%1000000)::text,6,'0');
 SELECT secret INTO STRICT v_key FROM optsch_email_security.key_material WHERE singleton;
 UPDATE optsch_email_security.challenges SET invalidated_at=v_now WHERE user_id=p_user AND session_id=p_session AND verified_at IS NULL AND invalidated_at IS NULL;
 INSERT INTO optsch_email_security.challenges(id,user_id,session_id,email,code_mac,created_at,expires_at)
 VALUES(v_id,p_user,p_session,v_email,extensions.hmac(convert_to(v_id::text||':'||v_code,'UTF8'),v_key,'sha256'),v_now,v_now+interval '5 minutes');
 RETURN jsonb_build_object('status','issued','code',v_code,'email',v_email,'challenge_id',v_id);
END $$;
CREATE FUNCTION public.optsch_email_verify(p_user uuid,p_session uuid,p_code text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE v_ch optsch_email_security.challenges%ROWTYPE; v_key bytea; v_email text; v_now timestamptz; v_mac bytea; v_diff integer:=0; i integer;
BEGIN
 IF p_code IS NULL OR p_code !~ '^[0-9]{6}$' THEN RETURN jsonb_build_object('status','invalid'); END IF;
 PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('optsch-email-user:'||p_user::text,0));
 v_email:=optsch_email_security.valid_email(p_user,p_session);
 IF v_email IS NULL THEN RETURN jsonb_build_object('status','denied'); END IF;
 v_now:=clock_timestamp();
 SELECT * INTO v_ch FROM optsch_email_security.challenges WHERE user_id=p_user AND session_id=p_session AND email=v_email AND verified_at IS NULL AND invalidated_at IS NULL ORDER BY created_at DESC LIMIT 1 FOR UPDATE;
 IF NOT FOUND OR v_ch.expires_at<=v_now OR v_ch.attempts>=5 THEN RETURN jsonb_build_object('status','expired'); END IF;
 SELECT secret INTO STRICT v_key FROM optsch_email_security.key_material WHERE singleton;
 v_mac:=extensions.hmac(convert_to(v_ch.id::text||':'||p_code,'UTF8'),v_key,'sha256');
 FOR i IN 0..31 LOOP v_diff:=v_diff | (get_byte(v_mac,i) # get_byte(v_ch.code_mac,i)); END LOOP;
 UPDATE optsch_email_security.challenges SET attempts=attempts+1 WHERE id=v_ch.id;
 IF v_diff<>0 THEN RETURN jsonb_build_object('status','invalid'); END IF;
 UPDATE optsch_email_security.challenges SET verified_at=v_now,verified_until=v_now+interval '12 hours' WHERE id=v_ch.id;
 RETURN jsonb_build_object('status','verified');
END $$;
CREATE FUNCTION public.optsch_email_status() RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT EXISTS(SELECT 1 FROM optsch_email_security.challenges c
 WHERE c.user_id=auth.uid() AND c.session_id=(auth.jwt()->>'session_id')::uuid
 AND c.verified_at IS NOT NULL AND c.verified_until>now()
 AND c.email=optsch_email_security.valid_email(c.user_id,c.session_id))
$$;
REVOKE ALL ON FUNCTION public.optsch_email_issue(uuid,uuid),public.optsch_email_verify(uuid,uuid,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.optsch_email_issue(uuid,uuid),public.optsch_email_verify(uuid,uuid,text) TO service_role;
REVOKE ALL ON FUNCTION public.optsch_email_status() FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.optsch_email_status() TO authenticated;
