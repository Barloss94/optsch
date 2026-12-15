
CREATE TABLE optsch_waitlist.vacancies (
 competition text NOT NULL,edition_id uuid NOT NULL,ref text NOT NULL,
 kind text NOT NULL CHECK(kind IN ('pre','osc_sng','osc_bye','ohc_duel','none')),
 target text, status text NOT NULL DEFAULT 'open' CHECK(status IN ('open','filled','closed')),
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(), PRIMARY KEY(competition,edition_id,ref),
 FOREIGN KEY(competition,edition_id) REFERENCES optsch_waitlist.settings(competition,edition_id)
);
ALTER TABLE optsch_waitlist.vacancies ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON optsch_waitlist.vacancies FROM PUBLIC,anon,authenticated;
CREATE FUNCTION optsch_waitlist.slot_eligible(p_comp text,p_ed uuid,p_ref text) RETURNS boolean LANGUAGE plpgsql SET search_path='' AS $$
DECLARE v optsch_waitlist.vacancies; c jsonb; o public.ohc_events; sn osc.sngs; idx integer;
BEGIN
 SELECT * INTO v FROM optsch_waitlist.vacancies WHERE competition=p_comp AND edition_id=p_ed AND ref=p_ref AND status='open';
 IF NOT FOUND THEN RETURN false; END IF;
 c:=optsch_waitlist.context(p_comp);
 IF c IS NULL OR (c->>'edition')::uuid<>p_ed THEN RETURN false; END IF;
 IF v.kind='pre' THEN RETURN NOT (c->>'drawn')::boolean AND ((c->>'limit') IS NULL OR (c->>'count')::int<(c->>'limit')::int); END IF;
 IF v.kind IN ('osc_sng','osc_bye') THEN
 SELECT * INTO sn FROM osc.sngs WHERE id=v.target::uuid AND season_id=p_ed FOR UPDATE;
 RETURN FOUND AND sn.ronde_type='voorronde' AND sn.status='gepland' AND NOT sn.locked
 AND NOT EXISTS(SELECT 1 FROM osc.sng_players sp WHERE sp.sng_id=sn.id AND (sp.eindpositie IS NOT NULL OR sp.positie IS NOT NULL OR sp.payout IS NOT NULL OR coalesce(sp.geplaatst,false)))
 AND NOT EXISTS(SELECT 1 FROM osc.sngs ss WHERE ss.season_id=p_ed AND ss.ronde_type<>'voorronde' AND ss.status IN ('gepland','bezig','afgerond'))
 AND (v.kind<>'osc_bye' OR (SELECT count(*) FROM osc.sng_players sp WHERE sp.sng_id=sn.id)<9);
 ELSIF v.kind='ohc_duel' THEN
 SELECT * INTO o FROM public.ohc_events WHERE registration_edition=p_ed FOR UPDATE;
 idx:=v.target::integer;
 RETURN FOUND AND o.state->'draw'->>idx=p_ref AND o.state->'draw'->>(idx # 1) IS NOT NULL AND NOT ((o.state->'results') ? ('0:'||(idx/2)::text))
 AND NOT EXISTS(SELECT 1 FROM jsonb_each(o.state->'results') r WHERE r.key NOT LIKE '0:%');
 END IF;
 RETURN false;
END $$;
CREATE FUNCTION optsch_waitlist.notify_offer(p_id uuid,p_reminder boolean DEFAULT false) RETURNS void LANGUAGE plpgsql SET search_path='' AS $$
DECLARE e optsch_waitlist.entries; key text; msg text; dest text; users uuid[]; mins integer;
BEGIN
 SELECT * INTO STRICT e FROM optsch_waitlist.entries WHERE id=p_id;
 IF e.status<>'offered' THEN RETURN; END IF;
 mins:=greatest(0,ceil(extract(epoch FROM(e.deadline_at-clock_timestamp()))/60)::int);
 key:='waitlist:'||e.id||CASE WHEN p_reminder THEN ':reminder:'||extract(epoch FROM e.deadline_at)::bigint ELSE ':offer' END;
 dest:='inschrijven/?competitie='||e.competition;
 msg:='Reageer uiterlijk '||to_char(e.deadline_at AT TIME ZONE 'Europe/Amsterdam','DD-MM-YYYY HH24:MI')||' uur. Nog '||(mins/60)||' uur en '||(mins%60)||' minuten bij verzending.';
 users:=CASE WHEN e.account_id IS NULL THEN '{}'::uuid[] ELSE ARRAY[e.account_id] END;
 PERFORM optsch_notify.add_event(key||':player',e.competition||'_waitlist',upper(e.competition)||CASE WHEN p_reminder THEN ' – herinnering deelname' ELSE ' – er is een plaats vrijgekomen' END,msg||' Bevestig of weiger je deelname.',dest,users,false,false,NULL);
 PERFORM optsch_notify.add_event(key||':admin','admin_'||e.competition||'_waitlist',upper(e.competition)||' – informeer wachtlijstspeler','Informeer '||coalesce(e.payload->>'name','de speler')||' over de vrijgekomen plaats. '||msg,dest,optsch_notify.managers(e.competition),false,false,NULL);
 IF p_reminder THEN UPDATE optsch_waitlist.entries SET reminder_sent_at=clock_timestamp() WHERE id=e.id; END IF;
END $$;
CREATE FUNCTION optsch_waitlist.offer_trigger() RETURNS trigger LANGUAGE plpgsql SET search_path='' AS $$
BEGIN
 IF NEW.status='offered' AND OLD.status IS DISTINCT FROM NEW.status THEN PERFORM optsch_waitlist.notify_offer(NEW.id); END IF;
 IF OLD.status='offered' AND NEW.status<>'offered' THEN
 UPDATE optsch_notify.events SET resolved_at=clock_timestamp() WHERE event_key LIKE 'waitlist:'||NEW.id||':%' AND resolved_at IS NULL;
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER waitlist_offer_notify AFTER UPDATE OF status ON optsch_waitlist.entries FOR EACH ROW EXECUTE FUNCTION optsch_waitlist.offer_trigger();
CREATE FUNCTION public.optsch_cup_withdraw(p_comp text,p_ref text) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE c jsonb; ed uuid; u uuid:=auth.uid(); manager boolean; r record; o public.ohc_events; sn osc.sngs; idx integer; kind text:='none'; target text; e optsch_waitlist.entries; st jsonb; own boolean;
BEGIN
 IF u IS NULL OR NOT public.optsch_is_approved_user() THEN RAISE EXCEPTION 'Geen toegang'; END IF;
 manager:=public.optsch_is_module_manager(p_comp); c:=optsch_waitlist.context(p_comp);
 IF c IS NULL THEN RAISE EXCEPTION 'Geen actieve editie'; END IF; ed:=(c->>'edition')::uuid;
 INSERT INTO optsch_waitlist.settings(competition,edition_id) VALUES(p_comp,ed) ON CONFLICT DO NOTHING;
 PERFORM 1 FROM optsch_waitlist.settings WHERE competition=p_comp AND edition_id=ed FOR UPDATE;
 SELECT * INTO r FROM optsch_waitlist.roster(p_comp,ed) WHERE ref=p_ref;
 IF NOT FOUND THEN
 SELECT * INTO e FROM optsch_waitlist.entries WHERE competition=p_comp AND edition_id=ed AND source_ref=p_ref AND status IN ('waiting','offered') FOR UPDATE;
 IF NOT FOUND OR NOT (manager OR e.account_id IS NOT DISTINCT FROM u) THEN RAISE EXCEPTION 'Geen toegang of inschrijving niet gevonden'; END IF;
 IF e.status='offered' THEN
  IF clock_timestamp()>=e.deadline_at THEN PERFORM optsch_waitlist.expire(e.id,optsch_waitlist.slot_eligible(p_comp,ed,e.replacement_ref)); ELSE PERFORM optsch_waitlist.respond(e.id,false,optsch_waitlist.slot_eligible(p_comp,ed,e.replacement_ref)); END IF;
 ELSE UPDATE optsch_waitlist.entries SET status='withdrawn',responded_at=clock_timestamp() WHERE id=e.id; END IF;
 RETURN jsonb_build_object('status','withdrawn');
 END IF;
 IF NOT (manager OR r.account_id IS NOT DISTINCT FROM u) THEN RAISE EXCEPTION 'Geen toegang'; END IF;
 IF EXISTS(SELECT 1 FROM optsch_waitlist.vacancies WHERE competition=p_comp AND edition_id=ed AND ref=p_ref) THEN RAISE EXCEPTION 'Deze afmelding is al verwerkt'; END IF;
 IF NOT (c->>'drawn')::boolean THEN
 kind:='pre';
 IF p_comp='osc' THEN UPDATE osc.players SET status='Inactief' WHERE id=p_ref::uuid;
 ELSE SELECT * INTO STRICT o FROM public.ohc_events WHERE registration_edition=ed; st:=jsonb_set(o.state,'{players}',coalesce((SELECT jsonb_agg(x) FROM jsonb_array_elements(o.state->'players') x WHERE x->>'id'<>p_ref),'[]'::jsonb)); PERFORM optsch_waitlist.write_ohc(ed,st); END IF;
 ELSIF p_comp='osc' THEN
 SELECT s.* INTO sn FROM osc.sngs s JOIN osc.sng_players sp ON sp.sng_id=s.id WHERE sp.player_id=p_ref::uuid AND s.season_id=ed AND s.ronde_type='voorronde' ORDER BY s.datum LIMIT 1 FOR UPDATE OF s;
 IF FOUND THEN kind:='osc_sng'; target:=sn.id::text;
 ELSIF NOT EXISTS(SELECT 1 FROM osc.sng_players sp JOIN osc.sngs s ON s.id=sp.sng_id WHERE sp.player_id=p_ref::uuid AND s.season_id=ed) THEN
 -- No direct bye transfer: place a substitute in the last scheduled qualifier, only if there is space.
 SELECT s.* INTO sn FROM osc.sngs s WHERE s.season_id=ed AND s.ronde_type='voorronde' ORDER BY s.datum DESC NULLS LAST,s.id DESC LIMIT 1 FOR UPDATE;
 IF FOUND AND sn.status='gepland' AND NOT sn.locked THEN kind:='osc_bye'; target:=sn.id::text; END IF;
 END IF;
 ELSIF p_comp='ohc' THEN
 SELECT * INTO STRICT o FROM public.ohc_events WHERE registration_edition=ed;
 SELECT ordinality::int-1 INTO idx FROM jsonb_array_elements_text(o.state->'draw') WITH ORDINALITY a(value,ordinality) WHERE value=p_ref;
 IF idx IS NOT NULL AND o.state->'draw'->>(idx # 1) IS NOT NULL THEN kind:='ohc_duel'; target:=idx::text; END IF;
 END IF;
 INSERT INTO optsch_waitlist.vacancies(competition,edition_id,ref,kind,target) VALUES(p_comp,ed,p_ref,kind,target);
 IF NOT optsch_waitlist.slot_eligible(p_comp,ed,p_ref) THEN UPDATE optsch_waitlist.vacancies SET status='closed' WHERE competition=p_comp AND edition_id=ed AND ref=p_ref; ELSE
 IF p_comp='osc' THEN UPDATE osc.players SET status='Inactief' WHERE id=p_ref::uuid; END IF;
 e:=optsch_waitlist.offer_next(p_comp,ed,p_ref);
 END IF;
 UPDATE optsch_waitlist.entries SET status='withdrawn',responded_at=clock_timestamp() WHERE competition=p_comp AND edition_id=ed AND source_ref=p_ref AND status='accepted';
 PERFORM optsch_notify.add_event('withdraw:'||p_comp||':'||ed||':'||p_ref,'admin_'||p_comp||'_waitlist',upper(p_comp)||' – afmelding',r.label||' heeft zich afgemeld. '||CASE WHEN kind='none' THEN 'Geen automatische vervanging mogelijk.' ELSE 'Controleer de vrijgekomen plaats in het wachtlijstbeheer.' END,'inschrijven/?competitie='||p_comp,optsch_notify.managers(p_comp),false,false,NULL);
 RETURN jsonb_build_object('status','withdrawn','offered',e.id IS NOT NULL,'replacement_allowed',optsch_waitlist.slot_eligible(p_comp,ed,p_ref));
END $$;
CREATE FUNCTION public.optsch_cup_respond(p_id uuid,p_accept boolean) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE e optsch_waitlist.entries; v optsch_waitlist.vacancies; c jsonb; u uuid:=auth.uid(); eligible boolean; av jsonb;
BEGIN
 IF u IS NULL OR NOT public.optsch_is_approved_user() THEN RAISE EXCEPTION 'Geen toegang'; END IF;
 SELECT * INTO STRICT e FROM optsch_waitlist.entries WHERE id=p_id;
 IF NOT (e.account_id IS NOT DISTINCT FROM u OR public.optsch_is_module_manager(e.competition)) THEN RAISE EXCEPTION 'Geen toegang'; END IF;
 c:=optsch_waitlist.context(e.competition); IF c IS NULL OR (c->>'edition')::uuid<>e.edition_id THEN RAISE EXCEPTION 'Deze editie is niet meer actief'; END IF;
 PERFORM 1 FROM optsch_waitlist.settings WHERE competition=e.competition AND edition_id=e.edition_id FOR UPDATE;
 SELECT * INTO STRICT e FROM optsch_waitlist.entries WHERE id=p_id FOR UPDATE;
 eligible:=optsch_waitlist.slot_eligible(e.competition,e.edition_id,e.replacement_ref);
 SELECT * INTO v FROM optsch_waitlist.vacancies WHERE competition=e.competition AND edition_id=e.edition_id AND ref=e.replacement_ref;
 e:=optsch_waitlist.respond(p_id,p_accept,eligible);
 IF p_accept THEN
 av:=e.payload->'availability';
 PERFORM optsch_waitlist.add_roster(e.competition,e.edition_id,e.id,e.payload->>'name',av,e.account_id,CASE WHEN v.kind='pre' OR v.kind='osc_bye' THEN NULL ELSE v.ref END);
 IF v.kind='osc_bye' THEN
 INSERT INTO osc.sng_players(sng_id,player_id,season_id,round_id,status) SELECT s.id,e.id,e.edition_id,s.round_id,'ingedeeld' FROM osc.sngs s WHERE s.id=v.target::uuid;
 END IF;
 UPDATE optsch_waitlist.vacancies SET status='filled' WHERE competition=e.competition AND edition_id=e.edition_id AND ref=v.ref;
 END IF;
 RETURN jsonb_build_object('status',e.status);
END $$;
CREATE FUNCTION optsch_waitlist.tick() RETURNS void LANGUAGE plpgsql SET search_path='' AS $$
DECLARE e optsch_waitlist.entries; v optsch_waitlist.vacancies; c jsonb; comp text; eligible boolean;
BEGIN
 FOREACH comp IN ARRAY ARRAY['osc','ohc'] LOOP
 c:=optsch_waitlist.context(comp);
 IF c IS NULL THEN CONTINUE; END IF;
 PERFORM 1 FROM optsch_waitlist.settings WHERE competition=comp AND edition_id=(c->>'edition')::uuid FOR UPDATE;
 FOR e IN SELECT * FROM optsch_waitlist.entries WHERE competition=comp AND edition_id=(c->>'edition')::uuid AND status='offered' ORDER BY deadline_at LOOP
 eligible:=optsch_waitlist.slot_eligible(comp,e.edition_id,e.replacement_ref);
 IF NOT eligible THEN
  UPDATE optsch_waitlist.entries SET status='waiting',offered_at=NULL,deadline_at=NULL,replacement_ref=NULL,reminder_sent_at=NULL WHERE id=e.id;
  UPDATE optsch_waitlist.vacancies SET status='closed' WHERE competition=comp AND edition_id=e.edition_id AND ref=e.replacement_ref;
 ELSIF e.deadline_at<=clock_timestamp() THEN PERFORM optsch_waitlist.expire(e.id,true);
 ELSIF e.reminder_sent_at IS NULL AND e.deadline_at-clock_timestamp()<=interval '12 hours' THEN PERFORM optsch_waitlist.notify_offer(e.id,true);
 END IF;
 END LOOP;
 FOR v IN SELECT * FROM optsch_waitlist.vacancies WHERE competition=comp AND edition_id=(c->>'edition')::uuid AND status='open' ORDER BY created_at LOOP
 IF optsch_waitlist.slot_eligible(comp,v.edition_id,v.ref) THEN PERFORM optsch_waitlist.offer_next(comp,v.edition_id,v.ref); END IF;
 END LOOP;
 END LOOP;
END $$;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA optsch_waitlist FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION public.optsch_cup_withdraw(text,text),public.optsch_cup_respond(uuid,boolean) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.optsch_cup_withdraw(text,text),public.optsch_cup_respond(uuid,boolean) TO authenticated;
SELECT cron.schedule('optsch-cup-waitlists','* * * * *','SELECT optsch_waitlist.tick()');
