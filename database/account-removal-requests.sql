-- Account removal requests: no destructive operation is performed by these endpoints.
-- The requester must prove a NEW password-authenticated session after starting a challenge.
CREATE TABLE optsch_identity_internal.account_removal_requests (
 user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
 challenge_id uuid NOT NULL UNIQUE,
 original_session uuid NOT NULL,
 started_at timestamptz NOT NULL,
 choice text NOT NULL CHECK(choice IN ('full','short','anonymous')),
 state text NOT NULL CHECK(state IN ('challenge','pending','cancelled')),
 requested_at timestamptz
);
ALTER TABLE optsch_identity_internal.account_removal_requests ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON optsch_identity_internal.account_removal_requests FROM PUBLIC,anon,authenticated;

CREATE FUNCTION optsch_identity_internal.removal_session() RETURNS uuid
LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE uid uuid:=auth.uid(); sid uuid;
BEGIN
 sid:=nullif(auth.jwt()->>'session_id','')::uuid;
 IF uid IS NULL OR sid IS NULL OR NOT EXISTS(
  SELECT 1 FROM auth.sessions s WHERE s.id=sid AND s.user_id=uid AND (s.not_after IS NULL OR s.not_after>now())
 ) THEN RAISE EXCEPTION 'Log opnieuw in.' USING ERRCODE='42501'; END IF;
 RETURN sid;
END $$;
REVOKE ALL ON FUNCTION optsch_identity_internal.removal_session() FROM PUBLIC,anon,authenticated;

CREATE FUNCTION public.optsch_account_removal_status() RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE uid uuid:=auth.uid(); r optsch_identity_internal.account_removal_requests%rowtype; preference text;
BEGIN
 PERFORM optsch_identity_internal.removal_session();
 SELECT choice INTO preference FROM optsch_identity_internal.name_preferences WHERE user_id=uid;
 SELECT * INTO r FROM optsch_identity_internal.account_removal_requests WHERE user_id=uid;
 RETURN jsonb_build_object('current_choice',coalesce(preference,'full'),
 'pending',coalesce(r.state='pending',false),'requested_at',CASE WHEN r.state='pending' THEN r.requested_at END,
 'requested_choice',CASE WHEN r.state='pending' THEN r.choice END);
END $$;

CREATE FUNCTION public.optsch_begin_account_removal(p_choice text) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE uid uuid:=auth.uid(); sid uuid; cid uuid:=gen_random_uuid(); preference text; r optsch_identity_internal.account_removal_requests%rowtype;
BEGIN
 sid:=optsch_identity_internal.removal_session();
 PERFORM pg_advisory_xact_lock(hashtextextended(uid::text,91532));
 SELECT choice INTO preference FROM optsch_identity_internal.name_preferences WHERE user_id=uid;
 IF p_choice IS NULL OR p_choice NOT IN ('full','short','anonymous') OR (preference='short' AND p_choice='full') THEN
  RAISE EXCEPTION 'Ongeldige privacykeuze.'; END IF;
 SELECT * INTO r FROM optsch_identity_internal.account_removal_requests WHERE user_id=uid;
 IF r.state='pending' THEN RAISE EXCEPTION 'Er is al een verwijderingsaanvraag.'; END IF;
 IF r.started_at>clock_timestamp()-interval '10 seconds' THEN RAISE EXCEPTION 'Probeer het over enkele seconden opnieuw.'; END IF;
 INSERT INTO optsch_identity_internal.account_removal_requests(user_id,challenge_id,original_session,started_at,choice,state,requested_at)
 VALUES(uid,cid,sid,clock_timestamp(),p_choice,'challenge',NULL)
 ON CONFLICT(user_id) DO UPDATE SET challenge_id=excluded.challenge_id,original_session=excluded.original_session,started_at=excluded.started_at,choice=excluded.choice,state='challenge',requested_at=NULL;
 RETURN cid;
END $$;

CREATE FUNCTION public.optsch_confirm_account_removal(p_challenge uuid,p_confirmation text) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE uid uuid:=auth.uid(); sid uuid; r optsch_identity_internal.account_removal_requests%rowtype; preference text; admin_ids uuid[];
BEGIN
 sid:=optsch_identity_internal.removal_session();
 PERFORM pg_advisory_xact_lock(hashtextextended(uid::text,91532));
 SELECT * INTO r FROM optsch_identity_internal.account_removal_requests WHERE user_id=uid FOR UPDATE;
 IF NOT FOUND OR r.state<>'challenge' OR r.challenge_id IS DISTINCT FROM p_challenge OR r.started_at<clock_timestamp()-interval '5 minutes'
  OR r.original_session=sid OR p_confirmation IS DISTINCT FROM 'VERWIJDER MIJN ACCOUNT'
  OR NOT EXISTS(SELECT 1 FROM auth.sessions s WHERE s.id=sid AND s.user_id=uid AND s.created_at>=r.started_at)
  OR NOT EXISTS(SELECT 1 FROM jsonb_array_elements(coalesce(auth.jwt()->'amr','[]'::jsonb)) a WHERE a->>'method'='password' AND (a->>'timestamp')::numeric>=floor(extract(epoch from r.started_at)))
 THEN RAISE EXCEPTION 'Beveiligingscontrole mislukt. Begin opnieuw.' USING ERRCODE='42501'; END IF;
 SELECT choice INTO preference FROM optsch_identity_internal.name_preferences WHERE user_id=uid;
 IF preference='short' AND r.choice='full' THEN RAISE EXCEPTION 'Je privacyinstelling is gewijzigd. Begin opnieuw.'; END IF;
 SELECT coalesce(array_agg(id),'{}'::uuid[]) INTO admin_ids FROM public.profiles WHERE role='admin' AND id<>uid;
 IF cardinality(admin_ids)=0 THEN RAISE EXCEPTION 'Geen andere hoofdbeheerder beschikbaar. Neem rechtstreeks contact op met OPTSCH.'; END IF;
 UPDATE optsch_identity_internal.account_removal_requests SET state='pending',requested_at=clock_timestamp() WHERE user_id=uid;
 PERFORM optsch_notify.add_event('account-removal:'||r.challenge_id,'general','Verwijderingsaanvraag account','Een speler heeft een beveiligde verwijderingsaanvraag ingediend. Controleer de identiteit persoonlijk vóór uitvoering.','spelerbeheer/',admin_ids,true,false,NULL);
 RETURN true;
END $$;

CREATE FUNCTION public.optsch_cancel_account_removal() RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE uid uuid:=auth.uid(); cid uuid;
BEGIN
 PERFORM optsch_identity_internal.removal_session();
 PERFORM pg_advisory_xact_lock(hashtextextended(uid::text,91532));
 UPDATE optsch_identity_internal.account_removal_requests SET state='cancelled' WHERE user_id=uid AND state IN ('challenge','pending') RETURNING challenge_id INTO cid;
 IF cid IS NOT NULL THEN UPDATE optsch_notify.events SET resolved_at=now() WHERE event_key='account-removal:'||cid; END IF;
 RETURN cid IS NOT NULL;
END $$;

CREATE FUNCTION public.optsch_admin_account_removals() RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 PERFORM optsch_identity_internal.removal_session();
 IF NOT EXISTS(SELECT 1 FROM public.profiles WHERE id=auth.uid() AND role='admin') THEN RAISE EXCEPTION 'Geen toegang.' USING ERRCODE='42501'; END IF;
 RETURN (SELECT coalesce(jsonb_agg(jsonb_build_object('request_id',r.challenge_id,'user_id',r.user_id,'display_name',p.display_name,'email',u.email,'choice',r.choice,'requested_at',r.requested_at) ORDER BY r.requested_at),'[]'::jsonb)
 FROM optsch_identity_internal.account_removal_requests r JOIN auth.users u ON u.id=r.user_id LEFT JOIN public.profiles p ON p.id=r.user_id
 WHERE r.state='pending' AND r.user_id<>auth.uid());
END $$;

REVOKE ALL ON FUNCTION public.optsch_account_removal_status(),public.optsch_begin_account_removal(text),public.optsch_confirm_account_removal(uuid,text),public.optsch_cancel_account_removal(),public.optsch_admin_account_removals() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.optsch_account_removal_status(),public.optsch_begin_account_removal(text),public.optsch_confirm_account_removal(uuid,text),public.optsch_cancel_account_removal(),public.optsch_admin_account_removals() TO authenticated;
