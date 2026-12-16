CREATE OR REPLACE FUNCTION public.optsch_archive_joint_plan(p_year integer)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_plan public.optsch_joint_season_plans%rowtype;
begin
 PERFORM optsch_email_security.require_action('optsch_archive_joint_plan',jsonb_build_object('p_year',p_year));
 if (select auth.uid()) is null or not exists(
   select 1 from public.profiles p where p.id=(select auth.uid()) and p.role='admin'
 ) then raise exception 'Alleen de hoofdbeheerder kan seizoenen afsluiten';end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('optsch-joint:'||p_year));
 select * into v_plan from public.optsch_joint_season_plans where year=p_year for update;
 if v_plan.id is null or v_plan.status<>'active'
 then raise exception 'Er is geen officieel actief gezamenlijk seizoen voor %',p_year;end if;
 if not optsch_season_internal.all_approved(v_plan.id,'archive',v_plan.revision)
 then raise exception 'Niet alle Ranking-, OSC- en Supercupbeheerders hebben akkoord gegeven voor archivering';end if;
 perform public.optsch_archive_season('ranking',p_year);
 perform public.optsch_archive_season('osc',p_year);
 perform public.optsch_archive_season('supercup',p_year);
 update public.optsch_joint_season_plans set status='archived',updated_at=now()
 where id=v_plan.id;
 return pg_catalog.jsonb_build_object('year',p_year,'status','archived');
end;
$function$;

CREATE OR REPLACE FUNCTION public.optsch_email_set_preference(p_enabled boolean)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
BEGIN
 PERFORM optsch_email_security.require_action('optsch_email_set_preference',jsonb_build_object('p_enabled',p_enabled));
 IF auth.uid() IS NULL OR p_enabled IS NULL OR NOT public.optsch_is_approved_user() THEN
 RAISE EXCEPTION 'Geen toegang' USING ERRCODE='42501'; END IF;
 IF optsch_email_security.is_privileged(auth.uid()) AND NOT p_enabled THEN
 RAISE EXCEPTION 'Verificatie is verplicht voor beheeraccounts' USING ERRCODE='42501'; END IF;
 IF NOT public.optsch_email_status() THEN
 RAISE EXCEPTION 'Verifieer eerst je e-mailadres' USING ERRCODE='42501'; END IF;
 INSERT INTO optsch_email_security.preferences(user_id,enabled) VALUES(auth.uid(),p_enabled)
 ON CONFLICT(user_id) DO UPDATE SET enabled=excluded.enabled;
 RETURN p_enabled;
END $function$;

CREATE OR REPLACE FUNCTION public.optsch_execute_account_removal(p_challenge uuid, p_confirmation text, p_acknowledge_reset boolean)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE uid uuid:=auth.uid(); sid uuid; r optsch_identity_internal.account_removal_requests%rowtype;
 me public.profiles%rowtype; person uuid; preference text; full_name text; archived_name text; account_email text;
 rank_ids uuid[]:='{}'; osc_ids uuid[]:='{}'; ohc_refs text[]:='{}'; names text[]:='{}';
BEGIN
 PERFORM optsch_email_security.require_action('optsch_execute_account_removal',jsonb_build_object('p_challenge',p_challenge));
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
END $function$;

CREATE OR REPLACE FUNCTION public.optsch_save_joint_plan_checked(p_year integer, p_settings jsonb, p_calendar jsonb, p_revision integer)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE r integer;
BEGIN
 PERFORM optsch_email_security.require_action('change_final_calendar');
 IF NOT EXISTS(SELECT 1 FROM public.profiles WHERE id=auth.uid() AND role='admin') THEN RAISE EXCEPTION 'Alleen de hoofdbeheerder kan een gezamenlijk concept opslaan' USING ERRCODE='42501';END IF;
 PERFORM pg_advisory_xact_lock(hashtext('optsch-joint:'||p_year));
 SELECT revision INTO r FROM public.optsch_joint_season_plans WHERE year=p_year;
 IF r IS DISTINCT FROM p_revision THEN RAISE EXCEPTION 'Concept inmiddels gewijzigd. Vernieuw eerst.' USING ERRCODE='40001';END IF;
 RETURN public.optsch_save_joint_plan(p_year,p_settings,p_calendar);
END $function$;

CREATE OR REPLACE FUNCTION public.optsch_set_ranking_final_payout(p_season_id uuid, p_percentages jsonb, p_expected_rules jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE s public.seasons; cfg jsonb;
BEGIN
 PERFORM optsch_email_security.require_action('change_prizes');
 IF auth.uid() IS NULL OR NOT public.optsch_is_module_manager('ranking') THEN RAISE EXCEPTION 'Geen Ranking-beheerrechten' USING ERRCODE='42501'; END IF;
 SELECT * INTO STRICT s FROM public.seasons WHERE id=p_season_id FOR UPDATE;
 IF NOT s.is_active OR s.year<2027 THEN RAISE EXCEPTION 'Alleen een actief seizoen vanaf 2027 kan worden aangepast'; END IF;
 IF s.variable_rules IS DISTINCT FROM p_expected_rules THEN RAISE EXCEPTION 'De instellingen zijn gewijzigd. Vernieuw eerst.' USING ERRCODE='40001'; END IF;
 IF EXISTS(SELECT 1 FROM public.final_results WHERE season_id=s.id AND player_id IS NOT NULL) THEN RAISE EXCEPTION 'De finale-uitslag is al vastgelegd'; END IF;
 IF jsonb_typeof(p_percentages) IS DISTINCT FROM 'array' OR jsonb_array_length(p_percentages)<>9 THEN RAISE EXCEPTION 'Vul negen finalepercentages in'; END IF;
 cfg:=coalesce(s.variable_rules,'{}'::jsonb)||jsonb_build_object('custom_final_payout',true,'final_payout_percentages',p_percentages);
 PERFORM optsch_season_internal.validate_variable_rules('ranking',cfg);
 UPDATE public.seasons SET variable_rules=cfg WHERE id=s.id;
 RETURN cfg;
END $function$;

CREATE OR REPLACE FUNCTION public.optsch_submit_ranking_results(p_round_id uuid, p_ordered_player_ids uuid[])
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
 v_round public.rounds%rowtype;
 v_season public.seasons%rowtype;
 v_num int;
 v_rows int;
 v_pos int;
 v_player uuid;
 v_bonus int;
 v_points int;
 v_player_row public.players%rowtype;
begin
 PERFORM optsch_email_security.require_action('new_results');
 if not public.optsch_can_submit_ranking_results() then
  raise exception 'Geen rechten om Rankinguitslagen in te voeren';
 end if;
 if p_round_id is null or p_ordered_player_ids is null
    or pg_catalog.array_length(p_ordered_player_ids,1) is null then
  raise exception 'Kies een ronde en vul de uitslag in';
 end if;
 v_num:=pg_catalog.array_length(p_ordered_player_ids,1);
 if v_num<5 or v_num>90 then
  raise exception 'Een voorronde vereist 5 tot 90 deelnemende spelers';
 end if;
 if exists(select 1 from pg_catalog.unnest(p_ordered_player_ids) p where p is null)
 or (select count(distinct p) from pg_catalog.unnest(p_ordered_player_ids) p)<>v_num then
  raise exception 'Deelnemers mogen niet ontbreken of dubbel voorkomen';
 end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('optsch-ranking-results:'||p_round_id::text));
 select * into v_round from public.rounds where id=p_round_id for update;
 if not found then raise exception 'Rankingronde niet gevonden';end if;
 select * into v_season from public.seasons where id=v_round.season_id;
 if not found or not v_season.is_active or v_season.year<2027 then
   raise exception 'Uitslagen mogen alleen worden ingevoerd voor een actief seizoen vanaf 2027';
 end if;
 if v_round.round_type is distinct from 'normal' then
   raise exception 'Team Event-uitslagen moeten door Rankingbeheer worden verwerkt';
 end if;
 if v_round.round_date is not null and v_round.round_date>now()+interval '1 day' then
   raise exception 'Uitslagen kunnen niet voor een toekomstige ronde worden ingevoerd';
 end if;
 if exists(select 1 from public.round_results r where r.round_id=p_round_id)
    or exists(select 1 from public.optsch_ranking_result_imports r where r.round_id=p_round_id) then
   raise exception 'Er bestaat al een uitslag voor deze ronde. Alleen Rankingbeheer kan correcties uitvoeren';
 end if;
 if v_round.player_count is not null and v_round.player_count>0
   and v_round.player_count<>v_num then
   raise exception 'Aantal deelnemers wijkt af van de ronde-instellingen (% versus %)',
     v_round.player_count,v_num;
 end if;
 if (select count(*) from public.players p where p.season_id=v_season.id
     and p.id=any(p_ordered_player_ids) and p.active)=v_num then
   null;
 else
   raise exception 'Een of meer spelers zijn niet actief of staan niet in dit Rankingseizoen';
 end if;
 update public.rounds set player_count=v_num where id=p_round_id;
 for v_pos in 1..v_num loop
   v_player:=p_ordered_player_ids[v_pos];
   select * into v_player_row from public.players where id=v_player;
   v_bonus:=case v_pos when 1 then 15 when 2 then 12 when 3 then 10
     when 4 then 8 when 5 then 6 when 6 then 4 when 7 then 3
     when 8 then 2 when 9 then 1 else 0 end;
   v_points:=public.optsch_round_score(v_season.id,v_pos,v_num,v_round.double_points);
   insert into public.round_results(season_id,round_id,round_number,position,
      player_id,player_name,points,prize)
   values(v_season.id,p_round_id,v_round.round_number,v_pos,v_player,
      coalesce(nullif(v_player_row.preferred_name,''),v_player_row.name),v_points,0);
 end loop;
 insert into public.optsch_ranking_result_imports(round_id,submitted_by,player_count)
 values(p_round_id,(select auth.uid()),v_num);
 insert into public.audit_log(season_id,user_id,message)
 values(v_season.id,(select auth.uid()),
  'Uitslag voor Rankingronde '||v_round.round_number||
  ' ingevoerd door gedelegeerde uitslaginvoerder ('||v_num||' spelers)');
 return pg_catalog.jsonb_build_object('round',v_round.round_number,
   'players',v_num,'saved',true);
end;
$function$;
