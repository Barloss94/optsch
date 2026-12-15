CREATE OR REPLACE FUNCTION optsch_waitlist.guard_osc_registration()
 RETURNS trigger
 LANGUAGE plpgsql SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE s osc.seasons; n int; lim int;
BEGIN
 IF current_setting('optsch.waitlist_internal',true)='1' OR auth.uid() IS NULL THEN RETURN NEW; END IF;
 IF TG_OP='UPDATE' AND (lower(OLD.status)='actief' OR lower(NEW.status)<>'actief') THEN RETURN NEW; END IF;
 IF lower(NEW.status)<>'actief' THEN RETURN NEW; END IF;
 SELECT * INTO STRICT s FROM osc.seasons WHERE id=NEW.season_id FOR UPDATE;
 IF s.status<>'actief' OR s.inschrijving_deadline IS NULL OR s.inschrijving_deadline<=clock_timestamp() OR EXISTS(SELECT 1 FROM osc.sngs WHERE season_id=s.id AND status IN ('gepland','bezig','afgerond')) THEN RAISE EXCEPTION 'De inschrijving is gesloten'; END IF;
 lim:=nullif(s.max_spelers,0);
 SELECT count(*) INTO n FROM osc.players WHERE season_id=s.id AND lower(status)='actief';
 IF (lim IS NOT NULL AND n>=lim) OR EXISTS(SELECT 1 FROM optsch_waitlist.entries WHERE competition='osc' AND edition_id=s.id AND status IN ('waiting','offered')) THEN RAISE EXCEPTION 'Gebruik het centrale wachtlijstbeheer'; END IF;
 RETURN NEW;
END $function$
;
CREATE OR REPLACE FUNCTION optsch_waitlist.guard_ohc_registration()
 RETURNS trigger
 LANGUAGE plpgsql SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE n int; lim int;
BEGIN
 IF current_setting('optsch.waitlist_internal',true)='1' OR auth.uid() IS NULL THEN RETURN NEW; END IF;
 IF NOT EXISTS(SELECT 1 FROM jsonb_array_elements(NEW.state->'players') x WHERE NOT EXISTS(SELECT 1 FROM jsonb_array_elements(OLD.state->'players') y WHERE y->>'id'=x->>'id')) THEN RETURN NEW; END IF;
 IF OLD.state#>>'{settings,status}'<>'Inschrijving open' OR OLD.state#>>'{settings,registrationClosesAt}' IS NULL OR (OLD.state#>>'{settings,registrationClosesAt}')::timestamptz<=clock_timestamp() OR jsonb_array_length(OLD.state->'draw')>0 THEN RAISE EXCEPTION 'De inschrijving is gesloten'; END IF;
 SELECT coalesce(participant_limit,32) INTO lim FROM optsch_waitlist.settings WHERE competition='ohc' AND edition_id=OLD.registration_edition;
 IF jsonb_array_length(NEW.state->'players')>coalesce(lim,32) OR EXISTS(SELECT 1 FROM optsch_waitlist.entries WHERE competition='ohc' AND edition_id=OLD.registration_edition AND status IN ('waiting','offered')) THEN RAISE EXCEPTION 'Gebruik het centrale wachtlijstbeheer'; END IF;
 RETURN NEW;
END $function$
;
CREATE OR REPLACE FUNCTION optsch_waitlist.add_roster(p_comp text, p_ed uuid, p_ref uuid, p_name text, p_avail jsonb, p_account uuid, p_old text DEFAULT NULL::text)
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
DECLARE o public.ohc_events; st jsonb; person uuid; slot integer; matchkey text; oldp osc.players; previous_flag text:=current_setting('optsch.waitlist_internal',true);
BEGIN
 PERFORM set_config('optsch.waitlist_internal','1',true);
 IF p_account IS NOT NULL THEN SELECT player_id INTO STRICT person FROM public.optsch_account_players WHERE user_id=p_account; END IF;
 IF p_comp='osc' THEN
  INSERT INTO osc.players(id,season_id,naam,status,beschikbaarheid_json) VALUES(p_ref,p_ed,p_name,'actief',p_avail) ON CONFLICT(id) DO UPDATE SET status='actief',beschikbaarheid_json=excluded.beschikbaarheid_json WHERE osc.players.season_id=excluded.season_id AND lower(osc.players.status)<>'actief';
 IF NOT FOUND THEN RAISE EXCEPTION 'De deelnemer is al actief'; END IF;
  IF person IS NOT NULL THEN UPDATE public.optsch_player_sources SET player_id=person,match_method='website_account' WHERE source='osc' AND source_player_id=p_ref; END IF;
  IF p_old IS NOT NULL AND p_old NOT LIKE 'vacancy:%' THEN
   SELECT * INTO oldp FROM osc.players WHERE id=p_old::uuid AND season_id=p_ed;
   IF FOUND THEN
    UPDATE osc.sng_players sp SET player_id=p_ref FROM osc.sngs sn WHERE sp.sng_id=sn.id AND sp.player_id=oldp.id AND sn.ronde_type='voorronde' AND sn.status='gepland' AND NOT sn.locked;
   END IF;
  END IF;
 ELSE
  SELECT * INTO STRICT o FROM public.ohc_events WHERE registration_edition=p_ed FOR UPDATE;
  st:=o.state;
  IF p_old IS NOT NULL AND p_old NOT LIKE 'vacancy:%' THEN
   SELECT ordinality::integer-1 INTO slot FROM jsonb_array_elements_text(st->'draw') WITH ORDINALITY a(value,ordinality) WHERE value=p_old;
   IF slot IS NOT NULL THEN
    matchkey:='0:'||(slot/2)::text;
    st:=jsonb_set(st,ARRAY['draw',slot::text],to_jsonb(p_ref::text));
    st:=jsonb_set(st,'{schedule}',(st->'schedule')-matchkey);
   END IF;
   st:=jsonb_set(st,'{players}',coalesce((SELECT jsonb_agg(x) FROM jsonb_array_elements(st->'players') x WHERE x->>'id'<>p_old),'[]'::jsonb));
  END IF;
  st:=jsonb_set(st,'{players}',(st->'players')||jsonb_build_array(jsonb_build_object('id',p_ref::text,'name',p_name,'blocked',coalesce(p_avail->'blocked','[]'::jsonb))));
  PERFORM optsch_waitlist.write_ohc(p_ed,st);
  IF person IS NOT NULL THEN
   UPDATE public.optsch_external_player_sources SET player_id=person,verified=true,match_method='website_account' WHERE source='ohc' AND source_ref=o.id::text||':'||p_ref::text;
  END IF;
 END IF;
PERFORM set_config('optsch.waitlist_internal',coalesce(previous_flag,''),true);
END $function$
;
CREATE OR REPLACE FUNCTION optsch_waitlist.write_ohc(p_ed uuid, p_state jsonb)
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
DECLARE saved public.ohc_events; previous_flag text:=current_setting('optsch.waitlist_internal',true);
BEGIN
 PERFORM set_config('optsch.waitlist_internal','1',true);
 PERFORM public.ohc_validate_state(p_state);
 UPDATE public.ohc_events SET state=p_state,version=version+1,updated_at=now() WHERE registration_edition=p_ed RETURNING * INTO STRICT saved;
 UPDATE public.ohc_public_events SET state=public.ohc_sanitize_state(saved.state),updated_at=now() WHERE event_id=saved.id;
 IF NOT FOUND THEN RAISE EXCEPTION 'OHC-publicatie ontbreekt'; END IF;
PERFORM set_config('optsch.waitlist_internal',coalesce(previous_flag,''),true);
END $function$
;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA optsch_waitlist FROM PUBLIC,anon,authenticated;