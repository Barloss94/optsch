-- Follow account-removal-history-protection, account-removal-payment-minimisation
-- and account-removal-enable. Only the six 2026 pilot transactions were tests.
-- Take a one-off snapshot of internal IDs. New payments, even when backdated or
-- in a disabled season, never enter this set through the app.
CREATE TABLE optsch_identity_internal.ranking_test_transactions (
 transaction_id uuid PRIMARY KEY REFERENCES public.payment_transactions(id) ON DELETE CASCADE
);
ALTER TABLE optsch_identity_internal.ranking_test_transactions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON optsch_identity_internal.ranking_test_transactions FROM PUBLIC, anon, authenticated, service_role;
INSERT INTO optsch_identity_internal.ranking_test_transactions(transaction_id)
SELECT t.id FROM public.payment_transactions t JOIN public.seasons s ON s.id=t.season_id
WHERE s.year=2026 AND t.source='bunq' AND t.status='paid'
 AND t.created_at < timestamptz '2026-09-01 00:00:00+02';

-- Payment recording stays disabled. Allow only the privacy minimisation step of the
-- verified self-removal transaction on archived rows, never new payment activity.
CREATE OR REPLACE FUNCTION public.optsch_guard_disabled_ranking_payments() RETURNS trigger
LANGUAGE plpgsql SET search_path='' AS $$
BEGIN
 IF public.optsch_ranking_payments_enabled(NEW.season_id) THEN RETURN NEW; END IF;
 IF TG_OP='UPDATE' AND current_user='postgres' AND auth.uid() IS NOT NULL AND EXISTS(
  SELECT 1 FROM optsch_identity_internal.account_removal_requests r WHERE r.user_id=auth.uid() AND r.state='challenge'
 ) THEN
  IF TG_TABLE_NAME='round_payments' THEN
   IF (to_jsonb(NEW)-'transaction_id'-'paid_at')=(to_jsonb(OLD)-'transaction_id'-'paid_at')
    AND NEW.transaction_id IS NULL AND NEW.paid_at IS NULL
    AND EXISTS(SELECT 1 FROM public.players p JOIN public.optsch_player_sources s ON s.source='ranking' AND s.source_player_id=p.id
     JOIN public.optsch_account_players a ON a.player_id=s.player_id WHERE p.id=OLD.player_id AND p.archived_after_account_removal AND a.user_id=auth.uid())
   THEN RETURN NEW; END IF;
  ELSIF TG_TABLE_NAME='payment_transactions' THEN
   IF NEW.payment_reference IS NULL
   AND (to_jsonb(NEW)-'payment_reference'-'bunq_payment_id')=(to_jsonb(OLD)-'payment_reference'-'bunq_payment_id')
   AND (
    (OLD.source='manual' AND NEW.bunq_payment_id IS NOT DISTINCT FROM OLD.bunq_payment_id)
    OR (OLD.source='bunq' AND OLD.status='paid' AND NEW.bunq_payment_id IS NULL
     AND EXISTS(SELECT 1 FROM optsch_identity_internal.ranking_test_transactions x WHERE x.transaction_id=OLD.id))
   )
   AND EXISTS(SELECT 1 FROM public.round_payments rp WHERE rp.transaction_id=OLD.id)
   AND NOT EXISTS(SELECT 1 FROM public.round_payments rp WHERE rp.transaction_id=OLD.id AND NOT EXISTS(
    SELECT 1 FROM public.players p JOIN public.optsch_player_sources s ON s.source='ranking' AND s.source_player_id=p.id
     JOIN public.optsch_account_players a ON a.player_id=s.player_id WHERE p.id=rp.player_id AND p.archived_after_account_removal AND a.user_id=auth.uid()))
   THEN RETURN NEW; END IF;
  END IF;
 END IF;
 RAISE EXCEPTION 'Het betalingssysteem is uitgeschakeld voor dit seizoen';
END $$;

CREATE OR REPLACE FUNCTION public.optsch_execute_account_removal(p_challenge uuid,p_confirmation text,p_acknowledge_reset boolean) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE uid uuid:=auth.uid(); sid uuid; r optsch_identity_internal.account_removal_requests%rowtype;
 me public.profiles%rowtype; person uuid; preference text; full_name text; archived_name text; account_email text;
 rank_ids uuid[]:='{}'; osc_ids uuid[]:='{}'; ohc_refs text[]:='{}'; names text[]:='{}';
BEGIN
 sid:=optsch_identity_internal.removal_session();
 PERFORM pg_advisory_xact_lock(hashtextextended(uid::text,91532));
 SELECT * INTO r FROM optsch_identity_internal.account_removal_requests WHERE user_id=uid FOR UPDATE;
 IF NOT FOUND OR r.state<>'challenge' OR r.challenge_id IS DISTINCT FROM p_challenge OR r.started_at<clock_timestamp()-interval '5 minutes'
  OR r.original_session=sid OR p_confirmation IS DISTINCT FROM 'VERWIJDER MIJN ACCOUNT' OR p_acknowledge_reset IS DISTINCT FROM true
  OR NOT EXISTS(SELECT 1 FROM auth.sessions s WHERE s.id=sid AND s.user_id=uid AND s.created_at>=r.started_at)
  OR NOT EXISTS(SELECT 1 FROM jsonb_array_elements(coalesce(auth.jwt()->'amr','[]'::jsonb)) a WHERE a->>'method'='password' AND (a->>'timestamp')::numeric>=floor(extract(epoch from r.started_at)))
 THEN RAISE EXCEPTION 'Beveiligingscontrole mislukt. Begin opnieuw.' USING ERRCODE='42501'; END IF;
 IF EXISTS(SELECT 1 FROM auth.mfa_factors f WHERE f.user_id=uid AND f.status='verified') AND coalesce(auth.jwt()->>'aal','')<>'aal2' THEN
  RAISE EXCEPTION 'Bevestig ook je tweestapsverificatie.' USING ERRCODE='42501'; END IF;
 SELECT email INTO account_email FROM auth.users WHERE id=uid FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Account niet gevonden.' USING ERRCODE='42501'; END IF;
 SELECT * INTO me FROM public.profiles WHERE id=uid FOR UPDATE;
 IF NOT FOUND OR me.role NOT IN ('viewer','player') OR EXISTS(SELECT 1 FROM public.optsch_general_managers WHERE user_id=uid)
 OR EXISTS(SELECT 1 FROM public.optsch_module_managers WHERE user_id=uid)
 OR EXISTS(SELECT 1 FROM public.optsch_season_approvers WHERE user_id=uid)
 OR EXISTS(SELECT 1 FROM public.ohc_admin_access WHERE user_id=uid)
 OR EXISTS(SELECT 1 FROM public.cashgame_host_access WHERE user_id=uid)
 OR EXISTS(SELECT 1 FROM public.cashgame_login_links WHERE user_id=uid)
 OR EXISTS(SELECT 1 FROM public.cashgame_month_approvals WHERE user_id=uid)
 OR EXISTS(SELECT 1 FROM osc.allowed_admin_emails WHERE lower(email)=lower(account_email))
 THEN RAISE EXCEPTION 'Dit account heeft bijzondere beheer- of Cashgamekoppelingen. Automatische verwijdering is voor dit account niet beschikbaar.'; END IF;
 SELECT choice INTO preference FROM optsch_identity_internal.name_preferences WHERE user_id=uid;
 IF preference='short' AND r.choice='full' THEN RAISE EXCEPTION 'Je privacyinstelling is gewijzigd. Begin opnieuw.'; END IF;
 SELECT player_id INTO person FROM public.optsch_account_players WHERE user_id=uid FOR UPDATE;
 IF person IS NULL AND (me.player_id IS NOT NULL OR EXISTS(SELECT 1 FROM public.optsch_profile_links WHERE user_id=uid)) THEN
  RAISE EXCEPTION 'De spelerskoppelingen zijn niet volledig gecontroleerd. Verwijdering is afgebroken zonder gegevens te wijzigen.'; END IF;
 IF person IS NOT NULL THEN
  SELECT display_name INTO full_name FROM public.optsch_players WHERE id=person AND NOT archived_after_account_removal FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'De spelershistorie is niet eenduidig gekoppeld.'; END IF;
  SELECT coalesce(array_agg(source_player_id),'{}') INTO rank_ids FROM public.optsch_player_sources WHERE source='ranking' AND player_id=person;
  SELECT coalesce(array_agg(source_player_id),'{}') INTO osc_ids FROM public.optsch_player_sources WHERE source='osc' AND player_id=person;
  SELECT coalesce(array_agg(source_ref),'{}') INTO ohc_refs FROM public.optsch_external_player_sources WHERE source='ohc' AND player_id=person AND verified AND NOT private;
  IF (me.player_id IS NOT NULL AND NOT me.player_id=ANY(rank_ids))
  OR EXISTS(SELECT 1 FROM public.profiles p WHERE p.id<>uid AND p.player_id=ANY(rank_ids))
  OR EXISTS(SELECT 1 FROM public.optsch_external_player_sources s WHERE s.player_id=person AND (s.source<>'ohc' OR NOT s.verified OR s.private))
  OR EXISTS(SELECT 1 FROM public.optsch_profile_links l WHERE l.user_id=uid AND NOT ((l.source='osc' AND l.source_player_id=ANY(ARRAY(SELECT x::text FROM unnest(osc_ids) x))) OR (l.source='ohc' AND l.source_player_id=ANY(ohc_refs))))
  OR EXISTS(SELECT 1 FROM public.optsch_profile_links l WHERE l.user_id<>uid AND ((l.source='osc' AND l.source_player_id=ANY(ARRAY(SELECT x::text FROM unnest(osc_ids) x))) OR (l.source='ohc' AND l.source_player_id=ANY(ohc_refs))))
  THEN RAISE EXCEPTION 'De spelerskoppelingen zijn niet volledig eenduidig. Verwijdering is afgebroken zonder gegevens te wijzigen.'; END IF;
  PERFORM 1 FROM public.players WHERE id=ANY(rank_ids) FOR UPDATE;
  PERFORM 1 FROM osc.players WHERE id=ANY(osc_ids) FOR UPDATE;
  -- Keep the allocation and ownership checks valid until unlinking finishes.
  PERFORM 1 FROM public.round_payments rp WHERE rp.player_id=ANY(rank_ids) ORDER BY rp.id FOR UPDATE;
  PERFORM 1 FROM public.payment_transactions t WHERE EXISTS(
   SELECT 1 FROM public.round_payments rp WHERE rp.transaction_id=t.id AND rp.player_id=ANY(rank_ids)
  ) ORDER BY t.id FOR UPDATE;
  -- Fail closed where a live, unplayed fixture or a payment record needs competition-specific handling.
  IF EXISTS(SELECT 1 FROM osc.sng_players s JOIN osc.sngs g ON g.id=s.sng_id WHERE s.player_id=ANY(osc_ids) AND coalesce(s.eindpositie,0)=0 AND lower(g.status)<>'afgerond')
  OR EXISTS(SELECT 1 FROM public.supercup_qualifiers q JOIN public.supercup_editions e ON e.id=q.edition_id WHERE q.player_id=person AND q.finish_position IS NULL AND lower(e.status)<>'afgerond')
  OR EXISTS(SELECT 1 FROM public.team_event_players t WHERE t.player_id=ANY(rank_ids) AND t.finish_position IS NULL)
  OR EXISTS(SELECT 1 FROM public.ohc_events e CROSS JOIN LATERAL unnest(ohc_refs) x WHERE split_part(x,':',1)=e.id::text AND optsch_identity_internal.ohc_removal_has_pending(e.state,substr(x,length(e.id::text)+2)))
  OR EXISTS(SELECT 1 FROM public.finale_qualifications q JOIN public.seasons s ON s.id=q.season_id WHERE q.player_id=ANY(rank_ids) AND s.is_active AND NOT EXISTS(SELECT 1 FROM public.final_results f WHERE f.season_id=s.id))
  OR EXISTS(SELECT 1 FROM public.payments WHERE player_id=ANY(rank_ids))
  OR EXISTS(SELECT 1 FROM public.payment_players WHERE player_id=ANY(rank_ids))
  OR EXISTS(
   SELECT 1 FROM public.round_payments rp
   LEFT JOIN public.payment_transactions t ON t.id=rp.transaction_id
   LEFT JOIN optsch_identity_internal.ranking_test_transactions x ON x.transaction_id=t.id
   WHERE rp.player_id=ANY(rank_ids) AND (
    rp.status NOT IN ('paid','refunded')
    OR (rp.transaction_id IS NOT NULL AND (
     t.season_id IS DISTINCT FROM rp.season_id
     OR (t.source IS DISTINCT FROM 'manual'
         AND (x.transaction_id IS NULL OR t.source IS DISTINCT FROM 'bunq' OR t.status IS DISTINCT FROM 'paid'))
     OR EXISTS(SELECT 1 FROM public.round_payments other
               WHERE other.transaction_id=rp.transaction_id AND NOT other.player_id=ANY(rank_ids))
    ))
   )
  )
  OR EXISTS(SELECT 1 FROM osc.backups b JOIN osc.players p ON p.season_id=b.season_id WHERE p.id=ANY(osc_ids))
  OR EXISTS(SELECT 1 FROM osc.result_imports i JOIN osc.sng_players s ON s.sng_id=i.sng_id WHERE s.player_id=ANY(osc_ids))
  THEN RAISE EXCEPTION 'Er is nog een openstaande wedstrijd, betaalregistratie of onbewerkte import. Er is niets verwijderd.'; END IF;
  -- Preserve the exact results, scores and IDs. Only the name/identity and non-result details change.
  archived_name:=CASE r.choice WHEN 'anonymous' THEN 'Anonieme speler' WHEN 'short' THEN optsch_identity_internal.short_display_name(full_name,me.first_name) ELSE full_name END;
  IF NOT EXISTS(SELECT 1 FROM public.round_results WHERE player_id=ANY(rank_ids))
   AND NOT EXISTS(SELECT 1 FROM public.final_results WHERE player_id=ANY(rank_ids))
   AND NOT EXISTS(SELECT 1 FROM public.team_event_players WHERE player_id=ANY(rank_ids))
   AND NOT EXISTS(SELECT 1 FROM osc.sng_players WHERE player_id=ANY(osc_ids) AND coalesce(eindpositie,0)>0)
   AND cardinality(ohc_refs)=0
   AND NOT EXISTS(SELECT 1 FROM public.supercup_qualifiers WHERE player_id=person AND finish_position IS NOT NULL)
   THEN archived_name:='Anonieme speler'; END IF;
  SELECT coalesce(array_agg(DISTINCT label),'{}') INTO names FROM (
   SELECT full_name label UNION SELECT me.display_name UNION SELECT name FROM public.players WHERE id=ANY(rank_ids)
   UNION SELECT preferred_name FROM public.players WHERE id=ANY(rank_ids)
   UNION SELECT naam FROM osc.players WHERE id=ANY(osc_ids)
   UNION SELECT alias_name FROM public.player_aliases WHERE player_id=ANY(rank_ids)
   UNION SELECT alias_name FROM optsch_identity_internal.confirmed_aliases WHERE player_id=person
  ) t WHERE label IS NOT NULL AND length(trim(label))>=2;
  UPDATE public.optsch_players SET display_name=archived_name,archived_after_account_removal=true WHERE id=person;
  UPDATE public.players SET name=archived_name,preferred_name=archived_name,active=false,payment_code=NULL,archived_after_account_removal=true WHERE id=ANY(rank_ids);
  UPDATE public.round_results SET player_name=archived_name WHERE player_id=ANY(rank_ids);
  UPDATE public.final_results SET player_name=archived_name WHERE player_id=ANY(rank_ids);
  UPDATE public.declined_finalists SET player_name=archived_name WHERE player_id=ANY(rank_ids);
  UPDATE public.team_event_teams t SET team_name=(SELECT string_agg(coalesce(p.preferred_name,p.name),' & ' ORDER BY tp.id) FROM public.team_event_players tp JOIN public.players p ON p.id=tp.player_id WHERE tp.team_id=t.id)
   WHERE EXISTS(SELECT 1 FROM public.team_event_players tp WHERE tp.team_id=t.id AND tp.player_id=ANY(rank_ids));
  UPDATE osc.players SET naam=archived_name,beschikbaarheid_json='{}'::jsonb,archived_after_account_removal=true WHERE id=ANY(osc_ids);
  UPDATE public.supercup_qualifiers SET player_name_snapshot=archived_name WHERE player_id=person;
  UPDATE public.ohc_events e SET state=optsch_identity_internal.archive_ohc_name(e.id,e.state,ohc_refs,archived_name),version=version+1,updated_at=now()
   WHERE EXISTS(SELECT 1 FROM unnest(ohc_refs) x WHERE split_part(x,':',1)=e.id::text);
  UPDATE public.ohc_public_events e SET state=optsch_identity_internal.archive_ohc_name(e.event_id,e.state,ohc_refs,archived_name),updated_at=now()
   WHERE EXISTS(SELECT 1 FROM unnest(ohc_refs) x WHERE split_part(x,':',1)=e.event_id::text);
  UPDATE public.ohc_archives e SET state=optsch_identity_internal.archive_ohc_name(e.source_event_id,e.state,ohc_refs,archived_name)
   WHERE EXISTS(SELECT 1 FROM unnest(ohc_refs) x WHERE split_part(x,':',1)=e.source_event_id::text);
  UPDATE public.ohc_archive_public e SET state=optsch_identity_internal.archive_ohc_name(a.source_event_id,e.state,ohc_refs,archived_name)
   FROM public.ohc_archives a WHERE e.id=a.id AND EXISTS(SELECT 1 FROM unnest(ohc_refs) x WHERE split_part(x,':',1)=a.source_event_id::text);
  DELETE FROM public.player_aliases WHERE player_id=ANY(rank_ids);
  DELETE FROM optsch_identity_internal.confirmed_aliases WHERE player_id=person;
  DELETE FROM optsch_identity_internal.alias_reviews WHERE provisional_id=person OR target_id=person OR position(person::text in suggestions::text)>0;
  -- Keep totals and results. Clear the pilot bank ID only when this account is removed.
  UPDATE public.payment_transactions t
   SET payment_reference=NULL, bunq_payment_id=CASE WHEN t.source='bunq' THEN NULL ELSE t.bunq_payment_id END
   WHERE (t.source='manual' OR (t.source='bunq' AND t.status='paid' AND EXISTS(
    SELECT 1 FROM optsch_identity_internal.ranking_test_transactions x WHERE x.transaction_id=t.id
   )))
   AND EXISTS(SELECT 1 FROM public.round_payments rp WHERE rp.transaction_id=t.id AND rp.player_id=ANY(rank_ids))
   AND NOT EXISTS(SELECT 1 FROM public.round_payments rp WHERE rp.transaction_id=t.id AND NOT rp.player_id=ANY(rank_ids));
  UPDATE public.round_payments SET transaction_id=NULL,paid_at=NULL WHERE player_id=ANY(rank_ids);
  DELETE FROM public.round_entries WHERE player_id=ANY(rank_ids);
  DELETE FROM public.finale_access_codes WHERE player_id=ANY(rank_ids);
  DELETE FROM public.finale_registrations WHERE player_id=ANY(rank_ids);
  DELETE FROM optsch_cup_dates.availability WHERE player_id=person;
  DELETE FROM public.optsch_identity_audit WHERE player_id=person;
 END IF;
 -- Account-only data. Other users' results, administrative objects and Cashgame history are never deleted.
 DELETE FROM public.optsch_guest_approvals WHERE guest_id=uid;
 DELETE FROM public.optsch_identity_audit WHERE target_user_id=uid OR actor_id=uid;
 DELETE FROM public.audit_log WHERE user_id=uid;
 DELETE FROM osc.activity_logs WHERE user_id=uid;
 DELETE FROM osc.auth_user_migration_map WHERE target_user_id=uid;
 DELETE FROM osc.app_users WHERE user_id=uid;
 DELETE FROM public.registration_notifications WHERE profile_id=uid OR (account_email IS NOT NULL AND lower(email)=lower(account_email));
 DELETE FROM optsch_notify.event_actors WHERE actor_id=uid;
 -- Remove notification records addressed only to this account; shared messages remain.
 DELETE FROM optsch_notify.events e WHERE EXISTS(SELECT 1 FROM optsch_notify.inbox i WHERE i.event_key=e.event_key AND i.user_id=uid)
 AND NOT EXISTS(SELECT 1 FROM optsch_notify.inbox i WHERE i.event_key=e.event_key AND i.user_id<>uid);
 -- Cascades remove profile, preferences, acknowledgements, account links, sessions and auth identity.
 -- Any unexpected restrictive foreign key aborts EVERYTHING instead of producing partial removal.
 DELETE FROM auth.users WHERE id=uid;
 IF NOT FOUND THEN RAISE EXCEPTION 'Accountverwijdering niet voltooid.'; END IF;
 RETURN true;
END $$;
