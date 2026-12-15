
CREATE OR REPLACE FUNCTION optsch_waitlist.add_roster(p_comp text, p_ed uuid, p_ref uuid, p_name text, p_avail jsonb, p_account uuid, p_old text DEFAULT NULL::text)
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
DECLARE o public.ohc_events; st jsonb; person uuid; slot integer; matchkey text; oldp osc.players;
BEGIN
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
END $function$
;
CREATE OR REPLACE FUNCTION optsch_waitlist.context(p_comp text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
DECLARE o public.ohc_events; s osc.seasons; lim integer; closes timestamptz; cnt integer; drawn boolean; ed uuid; opened boolean; title text;
BEGIN
 IF p_comp='osc' THEN
 SELECT * INTO s FROM osc.seasons WHERE status='actief' ORDER BY jaar DESC NULLS LAST,created_at DESC LIMIT 1 FOR UPDATE;
 IF NOT FOUND THEN RETURN NULL; END IF;
 ed:=s.id; title:=s.naam; closes:=s.inschrijving_deadline; lim:=nullif(s.max_spelers,0);
 SELECT count(*) INTO cnt FROM osc.players WHERE season_id=ed AND lower(status)='actief';
 SELECT EXISTS(SELECT 1 FROM osc.sng_players WHERE season_id=ed) OR EXISTS(SELECT 1 FROM osc.sngs WHERE season_id=ed AND status IN ('gepland','bezig','afgerond')) INTO drawn;
 opened:=NOT drawn;
 ELSIF p_comp='ohc' THEN
 SELECT * INTO o FROM public.ohc_events WHERE slug='2026' FOR UPDATE;
 IF NOT FOUND THEN RETURN NULL; END IF;
 ed:=o.registration_edition; title:=o.state#>>'{settings,title}'; closes:=(o.state#>>'{settings,registrationClosesAt}')::timestamptz; lim:=32;
 cnt:=jsonb_array_length(o.state->'players'); drawn:=jsonb_array_length(o.state->'draw')>0;
 opened:=NOT drawn AND o.state#>>'{settings,status}'='Inschrijving open';
 ELSE RAISE EXCEPTION 'Onbekende competitie'; END IF;
 SELECT closes,coalesce(w.participant_limit,lim) INTO closes,lim FROM optsch_waitlist.settings w WHERE w.competition=p_comp AND w.edition_id=ed
 UNION ALL SELECT closes,lim WHERE NOT EXISTS(SELECT 1 FROM optsch_waitlist.settings w WHERE w.competition=p_comp AND w.edition_id=ed) LIMIT 1;
 IF p_comp='ohc' THEN lim:=least(coalesce(lim,32),32); END IF;
 RETURN jsonb_build_object('edition',ed,'title',title,'deadline',closes,'limit',lim,'count',cnt,'drawn',drawn,'open',coalesce(opened AND closes>clock_timestamp(),false));
END $function$
;
CREATE OR REPLACE FUNCTION optsch_waitlist.notify_offer(p_id uuid, p_reminder boolean DEFAULT false)
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
DECLARE e optsch_waitlist.entries; key text; msg text; dest text; users uuid[]; mins integer;
BEGIN
 SELECT * INTO STRICT e FROM optsch_waitlist.entries WHERE id=p_id;
 IF e.status<>'offered' THEN RETURN; END IF;
 mins:=greatest(0,ceil(extract(epoch FROM(e.deadline_at-clock_timestamp()))/60)::int);
 key:='waitlist:'||e.id||CASE WHEN p_reminder THEN ':reminder:'||extract(epoch FROM e.deadline_at)::bigint ELSE ':offer:'||extract(epoch FROM e.offered_at)::bigint END;
 dest:='inschrijven/?competitie='||e.competition;
 msg:='Reageer uiterlijk '||to_char(e.deadline_at AT TIME ZONE 'Europe/Amsterdam','DD-MM-YYYY HH24:MI')||' uur. Nog '||(mins/60)||' uur en '||(mins%60)||' minuten bij verzending.';
 users:=CASE WHEN e.account_id IS NULL THEN '{}'::uuid[] ELSE ARRAY[e.account_id] END;
 PERFORM optsch_notify.add_event(key||':player',e.competition||'_waitlist',upper(e.competition)||CASE WHEN p_reminder THEN ' – herinnering deelname' ELSE ' – er is een plaats vrijgekomen' END,msg||' Bevestig of weiger je deelname.',dest,users,false,false,NULL);
 PERFORM optsch_notify.add_event(key||':admin','admin_'||e.competition||'_waitlist',upper(e.competition)||' – informeer wachtlijstspeler','Informeer '||coalesce(e.payload->>'name','de speler')||' over de vrijgekomen plaats. '||msg,dest,optsch_notify.managers(e.competition),false,false,NULL);
 IF p_reminder THEN UPDATE optsch_waitlist.entries SET reminder_sent_at=clock_timestamp() WHERE id=e.id; END IF;
END $function$
;
-- Match administrative registrations only when a unique, already approved central account
-- and a unique canonical full name exist. Otherwise leave the entry unlinked.
CREATE FUNCTION optsch_waitlist.link_manual_account() RETURNS trigger LANGUAGE plpgsql SET search_path='' AS $$
DECLARE ids uuid[]; candidates int;
BEGIN
 IF NEW.account_id IS NOT NULL THEN RETURN NEW; END IF;
 SELECT count(*) INTO candidates FROM public.optsch_players p WHERE lower(btrim(p.display_name))=lower(btrim(NEW.payload->>'name')) AND NOT p.archived_after_account_removal;
 IF candidates<>1 THEN RETURN NEW; END IF;
 SELECT array_agg(a.user_id) INTO ids FROM public.optsch_players p JOIN public.optsch_account_players a ON a.player_id=p.id
 WHERE lower(btrim(p.display_name))=lower(btrim(NEW.payload->>'name')) AND NOT p.archived_after_account_removal AND optsch_notify.allowed(a.user_id,'player');
 IF cardinality(ids)=1 THEN NEW.account_id:=ids[1]; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER waitlist_link_manual BEFORE INSERT ON optsch_waitlist.entries FOR EACH ROW EXECUTE FUNCTION optsch_waitlist.link_manual_account();
CREATE FUNCTION public.optsch_cup_demote(p_comp text,p_ref text,p_registered_at timestamptz DEFAULT NULL) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE c jsonb; ed uuid; r record; w optsch_waitlist.entries; o public.ohc_events; st jsonb; t timestamptz; newref uuid:=gen_random_uuid();
BEGIN
 IF auth.uid() IS NULL OR NOT public.optsch_is_module_manager(p_comp) THEN RAISE EXCEPTION 'Geen beheerrechten'; END IF;
 c:=optsch_waitlist.context(p_comp); IF c IS NULL OR (c->>'drawn')::boolean THEN RAISE EXCEPTION 'Verplaatsing naar wachtlijst kan alleen vóór de loting'; END IF;
 ed:=(c->>'edition')::uuid;
 INSERT INTO optsch_waitlist.settings(competition,edition_id) VALUES(p_comp,ed) ON CONFLICT DO NOTHING;
 PERFORM 1 FROM optsch_waitlist.settings WHERE competition=p_comp AND edition_id=ed FOR UPDATE;
 SELECT * INTO STRICT r FROM optsch_waitlist.roster(p_comp,ed) WHERE ref=p_ref;
 SELECT * INTO w FROM optsch_waitlist.entries WHERE competition=p_comp AND edition_id=ed AND source_ref=p_ref AND status='accepted' FOR UPDATE;
 IF FOUND THEN UPDATE optsch_waitlist.entries SET status='waiting',offered_at=NULL,deadline_at=NULL,responded_at=NULL,replacement_ref=NULL,reminder_sent_at=NULL WHERE id=w.id;
 ELSE
  IF p_comp='osc' THEN SELECT created_at INTO t FROM osc.players WHERE id=p_ref::uuid; newref:=p_ref::uuid; END IF;
  t:=coalesce(p_registered_at,t);
  IF t IS NULL OR t>clock_timestamp() THEN RAISE EXCEPTION 'Geef de oorspronkelijke inschrijftijd op'; END IF;
  INSERT INTO optsch_waitlist.entries(id,competition,edition_id,source_ref,registered_at,status,payload,account_id) VALUES(newref,p_comp,ed,newref::text,t,'waiting',jsonb_build_object('name',r.label,'availability',r.payload),r.account_id);
 END IF;
 IF p_comp='osc' THEN UPDATE osc.players SET status='Inactief' WHERE id=p_ref::uuid;
 ELSE SELECT * INTO STRICT o FROM public.ohc_events WHERE registration_edition=ed; st:=jsonb_set(o.state,'{players}',coalesce((SELECT jsonb_agg(x) FROM jsonb_array_elements(o.state->'players') x WHERE x->>'id'<>p_ref),'[]'::jsonb)); PERFORM optsch_waitlist.write_ohc(ed,st); END IF;
END $$;
CREATE FUNCTION public.optsch_cup_update_availability(p_comp text,p_ref text,p_availability jsonb) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE c jsonb; ed uuid; r record; w optsch_waitlist.entries; o public.ohc_events; st jsonb; manager boolean; u uuid:=auth.uid();
BEGIN
 IF u IS NULL OR NOT public.optsch_is_approved_user() THEN RAISE EXCEPTION 'Geen toegang'; END IF;
 manager:=public.optsch_is_module_manager(p_comp);
 c:=optsch_waitlist.context(p_comp); IF c IS NULL THEN RAISE EXCEPTION 'Geen actieve editie'; END IF;
 ed:=(c->>'edition')::uuid; p_availability:=optsch_waitlist.validate_availability(p_comp,p_availability);
 SELECT * INTO w FROM optsch_waitlist.entries WHERE competition=p_comp AND edition_id=ed AND source_ref=p_ref AND status IN ('waiting','offered') FOR UPDATE;
 IF FOUND THEN
 IF NOT (manager OR w.account_id IS NOT DISTINCT FROM u) THEN RAISE EXCEPTION 'Geen toegang'; END IF;
 UPDATE optsch_waitlist.entries SET payload=jsonb_set(payload,'{availability}',p_availability) WHERE id=w.id; RETURN;
 END IF;
 SELECT * INTO STRICT r FROM optsch_waitlist.roster(p_comp,ed) WHERE ref=p_ref;
 IF NOT (manager OR r.account_id IS NOT DISTINCT FROM u) THEN RAISE EXCEPTION 'Geen toegang'; END IF;
 IF (c->>'drawn')::boolean AND NOT manager THEN RAISE EXCEPTION 'Na de loting alleen via de beheerder wijzigen'; END IF;
 IF p_comp='osc' THEN UPDATE osc.players SET beschikbaarheid_json=p_availability WHERE id=p_ref::uuid;
 ELSE SELECT * INTO STRICT o FROM public.ohc_events WHERE registration_edition=ed;
 st:=jsonb_set(o.state,'{players}',(SELECT jsonb_agg(CASE WHEN x->>'id'=p_ref THEN jsonb_set(x,'{blocked}',p_availability->'blocked') ELSE x END ORDER BY ord) FROM jsonb_array_elements(o.state->'players') WITH ORDINALITY a(x,ord)));
 PERFORM optsch_waitlist.write_ohc(ed,st); END IF;
 UPDATE optsch_waitlist.entries SET payload=jsonb_set(payload,'{availability}',p_availability) WHERE competition=p_comp AND edition_id=ed AND source_ref=p_ref AND status='accepted';
END $$;
-- Guard legacy direct writes. Normal updates to already registered players remain possible.
CREATE FUNCTION optsch_waitlist.guard_osc_registration() RETURNS trigger LANGUAGE plpgsql SET search_path='' AS $$
DECLARE s osc.seasons; n int; lim int;
BEGIN
 IF current_user='postgres' OR auth.uid() IS NULL THEN RETURN NEW; END IF;
 IF TG_OP='UPDATE' AND (lower(OLD.status)='actief' OR lower(NEW.status)<>'actief') THEN RETURN NEW; END IF;
 IF lower(NEW.status)<>'actief' THEN RETURN NEW; END IF;
 SELECT * INTO STRICT s FROM osc.seasons WHERE id=NEW.season_id FOR UPDATE;
 IF s.status<>'actief' OR s.inschrijving_deadline IS NULL OR s.inschrijving_deadline<=clock_timestamp() OR EXISTS(SELECT 1 FROM osc.sngs WHERE season_id=s.id AND status IN ('gepland','bezig','afgerond')) THEN RAISE EXCEPTION 'De inschrijving is gesloten'; END IF;
 lim:=nullif(s.max_spelers,0);
 SELECT count(*) INTO n FROM osc.players WHERE season_id=s.id AND lower(status)='actief';
 IF (lim IS NOT NULL AND n>=lim) OR EXISTS(SELECT 1 FROM optsch_waitlist.entries WHERE competition='osc' AND edition_id=s.id AND status IN ('waiting','offered')) THEN RAISE EXCEPTION 'Gebruik het centrale wachtlijstbeheer'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER waitlist_guard_osc BEFORE INSERT OR UPDATE OF status ON osc.players FOR EACH ROW EXECUTE FUNCTION optsch_waitlist.guard_osc_registration();
CREATE FUNCTION optsch_waitlist.guard_ohc_registration() RETURNS trigger LANGUAGE plpgsql SET search_path='' AS $$
DECLARE n int; lim int;
BEGIN
 IF current_user='postgres' OR auth.uid() IS NULL THEN RETURN NEW; END IF;
 IF NOT EXISTS(SELECT 1 FROM jsonb_array_elements(NEW.state->'players') x WHERE NOT EXISTS(SELECT 1 FROM jsonb_array_elements(OLD.state->'players') y WHERE y->>'id'=x->>'id')) THEN RETURN NEW; END IF;
 IF OLD.state#>>'{settings,status}'<>'Inschrijving open' OR OLD.state#>>'{settings,registrationClosesAt}' IS NULL OR (OLD.state#>>'{settings,registrationClosesAt}')::timestamptz<=clock_timestamp() OR jsonb_array_length(OLD.state->'draw')>0 THEN RAISE EXCEPTION 'De inschrijving is gesloten'; END IF;
 SELECT coalesce(participant_limit,32) INTO lim FROM optsch_waitlist.settings WHERE competition='ohc' AND edition_id=OLD.registration_edition;
 IF jsonb_array_length(NEW.state->'players')>coalesce(lim,32) OR EXISTS(SELECT 1 FROM optsch_waitlist.entries WHERE competition='ohc' AND edition_id=OLD.registration_edition AND status IN ('waiting','offered')) THEN RAISE EXCEPTION 'Gebruik het centrale wachtlijstbeheer'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER waitlist_guard_ohc BEFORE UPDATE OF state ON public.ohc_events FOR EACH ROW EXECUTE FUNCTION optsch_waitlist.guard_ohc_registration();
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA optsch_waitlist FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION public.optsch_cup_demote(text,text,timestamptz),public.optsch_cup_update_availability(text,text,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.optsch_cup_demote(text,text,timestamptz),public.optsch_cup_update_availability(text,text,jsonb) TO authenticated;
