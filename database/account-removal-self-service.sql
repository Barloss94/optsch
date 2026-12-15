-- Self-service deletion. All operations happen in one database transaction.
-- No account is deleted by applying this migration.
ALTER TABLE public.optsch_players ADD COLUMN archived_after_account_removal boolean NOT NULL DEFAULT false;
ALTER TABLE public.players ADD COLUMN archived_after_account_removal boolean NOT NULL DEFAULT false;
ALTER TABLE osc.players ADD COLUMN archived_after_account_removal boolean NOT NULL DEFAULT false;

-- Archived identities may have identical display names; live players still require unique names per season.
CREATE UNIQUE INDEX players_live_unique_name_per_season ON public.players(season_id,lower(name)) WHERE NOT archived_after_account_removal;
DROP INDEX public.players_unique_name_per_season;

CREATE OR REPLACE VIEW public.optsch_ranking_display_players AS
SELECT p.id,p.season_id,
 CASE WHEN public.optsch_is_module_manager('ranking') THEN p.name ELSE optsch_identity_internal.source_display_name('ranking',p.id,coalesce(nullif(p.preferred_name,''),p.name)) END AS name,
 p.active,p.created_at,
 CASE WHEN public.optsch_is_module_manager('ranking') THEN p.preferred_name ELSE optsch_identity_internal.source_display_name('ranking',p.id,coalesce(nullif(p.preferred_name,''),p.name)) END AS preferred_name,
 CASE WHEN public.optsch_is_module_manager('ranking') OR EXISTS(SELECT 1 FROM public.profiles pr WHERE pr.id=auth.uid() AND pr.player_id=p.id) THEN p.payment_code ELSE NULL END AS payment_code,
 optsch_identity_internal.source_display_name('ranking',p.id,coalesce(nullif(p.preferred_name,''),p.name)) AS public_display_name,
 p.archived_after_account_removal
FROM public.players p WHERE public.optsch_is_approved_user() OR public.optsch_is_module_manager('ranking');

-- Never match an archived identity when importing a new source player.
CREATE OR REPLACE FUNCTION optsch_identity_internal.named_player_matches(p_label text)
RETURNS TABLE(player_id uuid) LANGUAGE sql STABLE SET search_path='' AS $$
 WITH names AS (
 SELECT cp.id person_id,cp.display_name label FROM public.optsch_players cp WHERE cp.display_name<>'Cashgame-deelnemer'
 UNION ALL SELECT s.player_id,a.alias_name FROM public.player_aliases a JOIN public.optsch_player_sources s ON s.source='ranking' AND s.source_player_id=a.player_id
 UNION ALL SELECT s.player_id,r.name FROM public.players r JOIN public.optsch_player_sources s ON s.source='ranking' AND s.source_player_id=r.id
 UNION ALL SELECT s.player_id,r.preferred_name FROM public.players r JOIN public.optsch_player_sources s ON s.source='ranking' AND s.source_player_id=r.id
 UNION ALL SELECT s.player_id,o.naam FROM osc.players o JOIN public.optsch_player_sources s ON s.source='osc' AND s.source_player_id=o.id
 UNION ALL SELECT s.player_id,m.value->>'name' FROM public.ohc_public_events e CROSS JOIN LATERAL jsonb_array_elements(coalesce(e.state->'players','[]'::jsonb)) m JOIN public.optsch_external_player_sources s ON s.source='ohc' AND s.verified AND s.source_ref=e.event_id::text||':'||(m.value->>'id')
 UNION ALL SELECT a.player_id,a.alias_name FROM optsch_identity_internal.confirmed_aliases a
 )
 SELECT DISTINCT n.person_id FROM names n JOIN public.optsch_players p ON p.id=n.person_id
 WHERE NOT p.archived_after_account_removal AND p.display_name<>'Cashgame-deelnemer'
 AND optsch_identity_internal.normalized(n.label)=optsch_identity_internal.normalized(p_label)
 AND length(optsch_identity_internal.normalized(p_label))>=2
$$;

CREATE FUNCTION optsch_identity_internal.reject_archived_person_link() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE archived boolean;
BEGIN
 IF TG_OP='UPDATE' AND NEW.player_id IS NOT DISTINCT FROM OLD.player_id THEN RETURN NEW; END IF;
 SELECT archived_after_account_removal INTO archived FROM public.optsch_players WHERE id=NEW.player_id FOR SHARE;
 IF archived THEN RAISE EXCEPTION 'Dit is een afgesloten historie. Een nieuw account begint zonder oude resultaten.' USING ERRCODE='42501'; END IF;
 IF TG_OP='UPDATE' AND EXISTS(SELECT 1 FROM public.optsch_players WHERE id=OLD.player_id AND archived_after_account_removal) THEN
  RAISE EXCEPTION 'Een afgesloten historie kan niet opnieuw worden gekoppeld.' USING ERRCODE='42501';
 END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION optsch_identity_internal.reject_archived_person_link() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER optsch_no_archived_account_link BEFORE INSERT OR UPDATE OF player_id ON public.optsch_account_players FOR EACH ROW EXECUTE FUNCTION optsch_identity_internal.reject_archived_person_link();
CREATE TRIGGER optsch_no_archived_source_link BEFORE INSERT OR UPDATE OF player_id ON public.optsch_player_sources FOR EACH ROW EXECUTE FUNCTION optsch_identity_internal.reject_archived_person_link();
CREATE TRIGGER optsch_no_archived_external_link BEFORE INSERT OR UPDATE OF player_id ON public.optsch_external_player_sources FOR EACH ROW EXECUTE FUNCTION optsch_identity_internal.reject_archived_person_link();

CREATE FUNCTION optsch_identity_internal.reject_archived_ranking_link() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE archived boolean;
BEGIN
 IF TG_OP='UPDATE' AND NEW.player_id IS NOT DISTINCT FROM OLD.player_id THEN RETURN NEW; END IF;
 SELECT archived_after_account_removal INTO archived FROM public.players WHERE id=NEW.player_id FOR SHARE;
 IF archived THEN RAISE EXCEPTION 'Dit spelersnummer behoort tot een afgesloten competitiehistorie.' USING ERRCODE='42501'; END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION optsch_identity_internal.reject_archived_ranking_link() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER optsch_no_archived_profile_link BEFORE INSERT OR UPDATE OF player_id ON public.profiles FOR EACH ROW EXECUTE FUNCTION optsch_identity_internal.reject_archived_ranking_link();
CREATE TRIGGER optsch_no_archived_round_entry BEFORE INSERT OR UPDATE OF player_id ON public.round_entries FOR EACH ROW EXECUTE FUNCTION optsch_identity_internal.reject_archived_ranking_link();
CREATE TRIGGER optsch_no_archived_round_result BEFORE INSERT OR UPDATE OF player_id ON public.round_results FOR EACH ROW EXECUTE FUNCTION optsch_identity_internal.reject_archived_ranking_link();
CREATE TRIGGER optsch_no_archived_team_entry BEFORE INSERT OR UPDATE OF player_id ON public.team_event_players FOR EACH ROW EXECUTE FUNCTION optsch_identity_internal.reject_archived_ranking_link();
CREATE TRIGGER optsch_no_archived_alias BEFORE INSERT OR UPDATE OF player_id ON public.player_aliases FOR EACH ROW EXECUTE FUNCTION optsch_identity_internal.reject_archived_ranking_link();

CREATE FUNCTION optsch_identity_internal.reject_archived_osc_link() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE archived boolean;
BEGIN
 IF TG_OP='UPDATE' AND NEW.player_id IS NOT DISTINCT FROM OLD.player_id THEN RETURN NEW; END IF;
 SELECT archived_after_account_removal INTO archived FROM osc.players WHERE id=NEW.player_id FOR SHARE;
 IF archived THEN RAISE EXCEPTION 'Dit OSC-spelersnummer behoort tot een afgesloten historie.' USING ERRCODE='42501'; END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION optsch_identity_internal.reject_archived_osc_link() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER optsch_no_archived_osc_entry BEFORE INSERT OR UPDATE OF player_id ON osc.sng_players FOR EACH ROW EXECUTE FUNCTION optsch_identity_internal.reject_archived_osc_link();

CREATE FUNCTION optsch_identity_internal.reject_archived_profile_source() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF EXISTS(SELECT 1 FROM public.optsch_player_sources s JOIN public.optsch_players p ON p.id=s.player_id WHERE s.source=NEW.source AND s.source_player_id::text=NEW.source_player_id AND p.archived_after_account_removal)
 OR EXISTS(SELECT 1 FROM public.optsch_external_player_sources s JOIN public.optsch_players p ON p.id=s.player_id WHERE s.source=NEW.source AND s.source_ref=NEW.source_player_id AND p.archived_after_account_removal)
 THEN RAISE EXCEPTION 'Een afgesloten historie kan niet aan een nieuw account worden gekoppeld.' USING ERRCODE='42501'; END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION optsch_identity_internal.reject_archived_profile_source() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER optsch_no_archived_profile_source BEFORE INSERT OR UPDATE OF user_id,source,source_player_id ON public.optsch_profile_links FOR EACH ROW EXECUTE FUNCTION optsch_identity_internal.reject_archived_profile_source();

-- A former player record stays an archive record, even if a legacy tool tries to reactivate it.
CREATE FUNCTION optsch_identity_internal.keep_archive_closed() RETURNS trigger
LANGUAGE plpgsql SET search_path='' AS $$
BEGIN
 IF OLD.archived_after_account_removal AND NOT NEW.archived_after_account_removal THEN
  RAISE EXCEPTION 'Een afgesloten competitiehistorie kan niet worden heropend.' USING ERRCODE='42501'; END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION optsch_identity_internal.keep_archive_closed() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER optsch_closed_person BEFORE UPDATE OF archived_after_account_removal ON public.optsch_players FOR EACH ROW EXECUTE FUNCTION optsch_identity_internal.keep_archive_closed();
CREATE TRIGGER optsch_closed_rank_player BEFORE UPDATE OF archived_after_account_removal ON public.players FOR EACH ROW EXECUTE FUNCTION optsch_identity_internal.keep_archive_closed();
CREATE TRIGGER optsch_closed_osc_player BEFORE UPDATE OF archived_after_account_removal ON osc.players FOR EACH ROW EXECUTE FUNCTION optsch_identity_internal.keep_archive_closed();

-- Only the affected OHC participant's identity/availability is replaced, never draw/result IDs.
CREATE FUNCTION optsch_identity_internal.archive_ohc_name(p_event uuid,p_state jsonb,p_refs text[],p_label text) RETURNS jsonb
LANGUAGE sql IMMUTABLE SET search_path='' AS $$
 SELECT CASE WHEN jsonb_typeof(p_state->'players')='array' THEN jsonb_set(p_state,'{players}',
   coalesce((SELECT jsonb_agg(CASE WHEN p_event::text||':'||(m.value->>'id')=ANY(p_refs)
     THEN jsonb_build_object('id',m.value->'id','name',p_label,'blocked','[]'::jsonb) ELSE m.value END ORDER BY m.ordinality)
     FROM jsonb_array_elements(p_state->'players') WITH ORDINALITY m),'[]'::jsonb),true) ELSE p_state END
$$;
REVOKE ALL ON FUNCTION optsch_identity_internal.archive_ohc_name(uuid,jsonb,text[],text) FROM PUBLIC,anon,authenticated;

-- Detect an unfinished OHC match involving this player, without changing the bracket.
CREATE FUNCTION optsch_identity_internal.ohc_removal_has_pending(p_state jsonb,p_local text) RETURNS boolean
LANGUAGE plpgsql IMMUTABLE SET search_path='' AS $$
DECLARE slots text[]; nxt text[]; losers text[]; semi_losers text[]:='{}'; a text; b text; w text; i int; depth int:=0; total int;
BEGIN
 IF jsonb_typeof(p_state->'draw') IS DISTINCT FROM 'array' THEN RETURN false; END IF;
 SELECT coalesce(array_agg(value ORDER BY ordinality),'{}') INTO slots FROM jsonb_array_elements_text(p_state->'draw') WITH ORDINALITY;
 total:=cardinality(slots);
 WHILE cardinality(slots)>=2 AND depth<10 LOOP
  nxt:='{}'; losers:='{}';
  FOR i IN 0..(cardinality(slots)/2-1+CASE WHEN cardinality(slots)=2 AND total>=4 AND cardinality(semi_losers)=2 THEN 1 ELSE 0 END) LOOP
   IF cardinality(slots)=2 AND i=1 THEN a:=semi_losers[1]; b:=semi_losers[2]; ELSE a:=slots[2*i+1]; b:=slots[2*i+2]; END IF;
   w:=p_state->'results'->>(depth||':'||i);
   IF w IS NOT NULL AND w IS DISTINCT FROM a AND w IS DISTINCT FROM b THEN w:=NULL; END IF;
   IF depth=0 AND (a IS NULL)<>(b IS NULL) THEN w:=coalesce(a,b); END IF;
   IF (a=p_local OR b=p_local) AND w IS NULL THEN RETURN true; END IF;
   IF NOT(cardinality(slots)=2 AND i=1) THEN nxt:=array_append(nxt,w); losers:=array_append(losers,CASE WHEN w IS NOT NULL AND a IS NOT NULL AND b IS NOT NULL THEN CASE WHEN w=a THEN b ELSE a END END); END IF;
  END LOOP;
  IF cardinality(slots)=4 THEN semi_losers:=losers; END IF;
  slots:=nxt; depth:=depth+1;
 END LOOP;
 RETURN false;
END $$;
REVOKE ALL ON FUNCTION optsch_identity_internal.ohc_removal_has_pending(jsonb,text) FROM PUBLIC,anon,authenticated;

CREATE OR REPLACE FUNCTION public.optsch_player_link_choices(p_search text DEFAULT NULL) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
DECLARE v_items jsonb; v_search text;
BEGIN
 IF NOT (public.optsch_is_general_manager() OR public.optsch_is_module_manager('ohc') OR public.optsch_is_module_manager('cashgame')) THEN RAISE EXCEPTION 'Alleen algemene OPTSCH-beheerders mogen spelers koppelen'; END IF;
 v_search:=lower(btrim(coalesce(p_search,'')));
 IF length(v_search)>100 THEN RAISE EXCEPTION 'Zoekterm is te lang'; END IF;
 SELECT coalesce(jsonb_agg(jsonb_build_object('id',q.id,'name',q.display_name,'sources',q.sources,'has_account',q.has_account,
 'cash_ids',CASE WHEN public.optsch_is_module_manager('cashgame') THEN (SELECT coalesce(string_agg(e.source_ref,', ' ORDER BY e.source_ref),'') FROM public.optsch_external_player_sources e WHERE e.source='cashgame' AND e.player_id=q.id) ELSE '' END) ORDER BY q.display_name,q.id),'[]'::jsonb) INTO v_items
 FROM (SELECT cp.id,cp.display_name,EXISTS(SELECT 1 FROM public.optsch_account_players ac WHERE ac.player_id=cp.id) has_account,
 (SELECT coalesce(jsonb_agg(DISTINCT src.source),'[]'::jsonb) FROM (SELECT s.source FROM public.optsch_player_sources s WHERE s.player_id=cp.id UNION SELECT e.source FROM public.optsch_external_player_sources e WHERE e.player_id=cp.id AND (e.source<>'cashgame' OR public.optsch_is_module_manager('cashgame'))) src) sources
 FROM public.optsch_players cp WHERE NOT cp.archived_after_account_removal AND (v_search='' OR lower(cp.display_name) LIKE '%'||v_search||'%') AND (cp.display_name<>'Cashgame-deelnemer' OR public.optsch_is_module_manager('cashgame')) ORDER BY cp.display_name LIMIT 150) q;
 RETURN v_items;
END $$;

CREATE FUNCTION public.optsch_execute_account_removal(p_challenge uuid,p_confirmation text,p_acknowledge_reset boolean) RETURNS boolean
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
  -- Fail closed where a live, unplayed fixture or a payment record needs competition-specific handling.
  IF EXISTS(SELECT 1 FROM osc.sng_players s JOIN osc.sngs g ON g.id=s.sng_id WHERE s.player_id=ANY(osc_ids) AND coalesce(s.eindpositie,0)=0 AND lower(g.status)<>'afgerond')
  OR EXISTS(SELECT 1 FROM public.supercup_qualifiers q JOIN public.supercup_editions e ON e.id=q.edition_id WHERE q.player_id=person AND q.finish_position IS NULL AND lower(e.status)<>'afgerond')
  OR EXISTS(SELECT 1 FROM public.team_event_players t WHERE t.player_id=ANY(rank_ids) AND t.finish_position IS NULL)
  OR EXISTS(SELECT 1 FROM public.ohc_events e CROSS JOIN LATERAL unnest(ohc_refs) x WHERE split_part(x,':',1)=e.id::text AND optsch_identity_internal.ohc_removal_has_pending(e.state,substr(x,length(e.id::text)+2)))
  OR EXISTS(SELECT 1 FROM public.finale_qualifications q JOIN public.seasons s ON s.id=q.season_id WHERE q.player_id=ANY(rank_ids) AND s.is_active AND NOT EXISTS(SELECT 1 FROM public.final_results f WHERE f.season_id=s.id))
  OR EXISTS(SELECT 1 FROM public.payments WHERE player_id=ANY(rank_ids))
  OR EXISTS(SELECT 1 FROM public.payment_players WHERE player_id=ANY(rank_ids))
  OR EXISTS(SELECT 1 FROM public.round_payments WHERE player_id=ANY(rank_ids))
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
REVOKE ALL ON FUNCTION public.optsch_execute_account_removal(uuid,text,boolean) FROM PUBLIC,anon,authenticated;
-- Enable only after the transaction and isolation tests pass. No authenticated execute grant yet.
