
CREATE OR REPLACE FUNCTION optsch_waitlist.slot_eligible(p_comp text, p_ed uuid, p_ref text)
 RETURNS boolean
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
DECLARE v optsch_waitlist.vacancies; c jsonb; o public.ohc_events; sn osc.sngs; idx integer; donor integer;
BEGIN
 SELECT * INTO v FROM optsch_waitlist.vacancies WHERE competition=p_comp AND edition_id=p_ed AND ref=p_ref AND status='open';
 IF NOT FOUND THEN RETURN false; END IF;
 c:=optsch_waitlist.context(p_comp);
 IF c IS NULL OR (c->>'edition')::uuid<>p_ed THEN RETURN false; END IF;
 IF v.kind='pre' THEN RETURN NOT (c->>'drawn')::boolean AND ((c->>'limit') IS NULL OR (c->>'count')::int+(SELECT count(*) FROM optsch_waitlist.entries w WHERE w.competition=p_comp AND w.edition_id=p_ed AND w.status='offered' AND w.replacement_ref<>p_ref)<(c->>'limit')::int); END IF;
 IF v.kind IN ('osc_sng','osc_bye') THEN
 SELECT * INTO sn FROM osc.sngs WHERE id=v.target::uuid AND season_id=p_ed FOR UPDATE;
 IF NOT FOUND THEN RETURN false; END IF;
 PERFORM 1 FROM osc.sng_players sp WHERE sp.sng_id=sn.id FOR UPDATE;
 RETURN sn.ronde_type='voorronde' AND sn.status='gepland' AND NOT sn.locked
 AND NOT EXISTS(SELECT 1 FROM osc.sng_players sp WHERE sp.sng_id=sn.id AND (sp.eindpositie IS NOT NULL OR sp.positie IS NOT NULL OR sp.payout IS NOT NULL OR coalesce(sp.geplaatst,false)))
 AND NOT EXISTS(SELECT 1 FROM osc.sngs ss WHERE ss.season_id=p_ed AND ss.ronde_type<>'voorronde' AND ss.status IN ('gepland','bezig','afgerond'))
 AND (v.kind<>'osc_bye' OR (SELECT count(*) FROM osc.sng_players sp WHERE sp.sng_id=sn.id)<9);
 ELSIF v.kind='ohc_bye' THEN
 SELECT * INTO o FROM public.ohc_events WHERE registration_edition=p_ed FOR UPDATE;
 idx:=split_part(v.target,':',1)::int; donor:=split_part(v.target,':',2)::int;
 RETURN FOUND AND o.state->'draw'->>idx=p_ref AND o.state->'draw'->>(idx # 1) IS NULL AND o.state->'draw'->>donor IS NOT NULL AND o.state->'draw'->>(donor # 1) IS NOT NULL
 AND NOT ((o.state->'results') ? ('0:'||(donor/2)::text)) AND NOT EXISTS(SELECT 1 FROM jsonb_each(o.state->'results') r WHERE r.key NOT LIKE '0:%')
 AND NOT EXISTS(SELECT 1 FROM optsch_waitlist.vacancies other WHERE other.competition='ohc' AND other.edition_id=p_ed AND other.ref=o.state->'draw'->>donor AND other.status='open');
 ELSIF v.kind='ohc_duel' THEN
 SELECT * INTO o FROM public.ohc_events WHERE registration_edition=p_ed FOR UPDATE;
 idx:=v.target::integer;
 RETURN FOUND AND o.state->'draw'->>idx=p_ref AND o.state->'draw'->>(idx # 1) IS NOT NULL AND NOT ((o.state->'results') ? ('0:'||(idx/2)::text))
 AND NOT EXISTS(SELECT 1 FROM jsonb_each(o.state->'results') r WHERE r.key NOT LIKE '0:%');
 END IF;
 RETURN false;
END $function$
;
CREATE OR REPLACE FUNCTION public.optsch_cup_withdraw(p_comp text, p_ref text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE c jsonb; ed uuid; u uuid:=auth.uid(); manager boolean; r record; o public.ohc_events; sn osc.sngs; idx integer; donor integer; kind text:='none'; target text; e optsch_waitlist.entries; st jsonb; own boolean;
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
 ELSIF NOT EXISTS(SELECT 1 FROM osc.sng_players sp JOIN osc.sngs s ON s.id=sp.sng_id WHERE sp.player_id=p_ref::uuid AND s.season_id=ed) AND EXISTS(SELECT 1 FROM optsch_waitlist.osc_annual_byes(ed) b WHERE b.player_id=p_ref::uuid) THEN
 -- No direct bye transfer: place a substitute in the last scheduled qualifier, only if there is space.
 SELECT s.* INTO sn FROM osc.sngs s WHERE s.season_id=ed AND s.ronde_type='voorronde' AND s.status='gepland' AND NOT s.locked AND (SELECT count(*) FROM osc.sng_players sp WHERE sp.sng_id=s.id)<9 AND NOT EXISTS(SELECT 1 FROM osc.sng_players sp WHERE sp.sng_id=s.id AND (sp.eindpositie IS NOT NULL OR sp.positie IS NOT NULL OR sp.payout IS NOT NULL OR coalesce(sp.geplaatst,false))) ORDER BY s.datum DESC NULLS LAST,s.id DESC LIMIT 1 FOR UPDATE;
 IF FOUND AND sn.status='gepland' AND NOT sn.locked THEN kind:='osc_bye'; target:=sn.id::text; END IF;
 END IF;
 ELSIF p_comp='ohc' THEN
 SELECT * INTO STRICT o FROM public.ohc_events WHERE registration_edition=ed;
 SELECT ordinality::int-1 INTO idx FROM jsonb_array_elements_text(o.state->'draw') WITH ORDINALITY a(value,ordinality) WHERE value=p_ref;
 IF idx IS NOT NULL AND o.state->'draw'->>(idx # 1) IS NOT NULL THEN kind:='ohc_duel'; target:=idx::text;
 ELSIF idx IS NOT NULL THEN
  SELECT i INTO donor FROM generate_series(0,jsonb_array_length(o.state->'draw')-1) i WHERE o.state->'draw'->>i IS NOT NULL AND o.state->'draw'->>(i # 1) IS NOT NULL AND NOT ((o.state->'results') ? ('0:'||(i/2)::text)) AND NOT EXISTS(SELECT 1 FROM optsch_waitlist.vacancies v WHERE v.competition='ohc' AND v.edition_id=ed AND v.status='open' AND (v.ref=o.state->'draw'->>i OR (v.kind='ohc_bye' AND split_part(v.target,':',2)::int=i))) ORDER BY random() LIMIT 1;
  IF donor IS NOT NULL THEN kind:='ohc_bye'; target:=idx::text||':'||donor::text; END IF;
 END IF;
 END IF;
 INSERT INTO optsch_waitlist.vacancies(competition,edition_id,ref,kind,target) VALUES(p_comp,ed,p_ref,kind,target);
 IF NOT optsch_waitlist.slot_eligible(p_comp,ed,p_ref) THEN UPDATE optsch_waitlist.vacancies SET status='closed' WHERE competition=p_comp AND edition_id=ed AND ref=p_ref; ELSE
 IF p_comp='osc' THEN UPDATE osc.players SET status='Inactief' WHERE id=p_ref::uuid; END IF;
 e:=optsch_waitlist.offer_next(p_comp,ed,p_ref);
 END IF;
 UPDATE optsch_waitlist.entries SET status='withdrawn',responded_at=clock_timestamp() WHERE competition=p_comp AND edition_id=ed AND source_ref=p_ref AND status='accepted';
 PERFORM optsch_notify.add_event('withdraw:'||p_comp||':'||ed||':'||p_ref,'admin_'||p_comp||'_waitlist',upper(p_comp)||' – afmelding',r.label||' heeft zich afgemeld. '||CASE WHEN kind='none' THEN 'Geen automatische vervanging mogelijk.' ELSE 'Controleer de vrijgekomen plaats in het wachtlijstbeheer.' END,'inschrijven/?competitie='||p_comp,optsch_notify.managers(p_comp),false,false,NULL);
 RETURN jsonb_build_object('status','withdrawn','offered',e.id IS NOT NULL,'replacement_allowed',optsch_waitlist.slot_eligible(p_comp,ed,p_ref));
END $function$
;
CREATE OR REPLACE FUNCTION optsch_waitlist.osc_annual_byes(p_season_id uuid)
 RETURNS TABLE(player_id uuid, reason text)
 LANGUAGE plpgsql
 STABLE
 SET search_path TO ''
AS $function$
DECLARE y int; rs uuid; os uuid; top_ids uuid[]; winner uuid; runner uuid; extra uuid; identities uuid[];
BEGIN
 SELECT s.jaar INTO STRICT y FROM osc.seasons s WHERE s.id=p_season_id;
 IF y IS NULL THEN RAISE EXCEPTION 'OSC-seizoen heeft geen jaartal'; END IF;
 IF y<2027 THEN RETURN; END IF;
 SELECT s.id INTO STRICT rs FROM public.seasons s WHERE s.year=y-1 AND NOT s.is_active;
 SELECT s.id INTO STRICT os FROM osc.seasons s WHERE s.jaar=y-1 AND s.status='gearchiveerd';
 SELECT array_agg(ps.player_id ORDER BY q.rank_position) INTO top_ids
 FROM (
  SELECT w.player_id,w.rank_position FROM optsch_season_internal.rule2027_standings w
  WHERE w.season_id=rs AND w.scope=0 AND w.rank_position BETWEEN 1 AND 3
  UNION ALL
  SELECT fq.player_id,fq.rank_position FROM public.finale_qualifications fq
  WHERE fq.season_id=rs AND fq.rank_position BETWEEN 1 AND 3
  AND NOT EXISTS(SELECT 1 FROM optsch_season_internal.rule2027_standings w WHERE w.season_id=rs AND w.scope=0)
 ) q LEFT JOIN public.optsch_player_sources ps ON ps.source='ranking' AND ps.source_player_id=q.player_id;
 IF cardinality(top_ids) IS DISTINCT FROM 3 OR array_position(top_ids,NULL) IS NOT NULL
 OR (SELECT count(DISTINCT x) FROM unnest(top_ids) x)<>3 THEN
 RAISE EXCEPTION 'Definitieve Ranking-top 3 of spelerkoppelingen ontbreken voor %',y-1; END IF;
 SELECT ps.player_id INTO STRICT winner FROM osc.sngs sn JOIN osc.sng_players sp ON sp.sng_id=sn.id
 LEFT JOIN public.optsch_player_sources ps ON ps.source='osc' AND ps.source_player_id=sp.player_id
 WHERE sn.season_id=os AND sn.ronde_type='finale' AND sn.status='afgerond' AND sp.eindpositie=1;
 IF winner IS NULL THEN RAISE EXCEPTION 'OSC-winnaar heeft geen centrale spelerkoppeling'; END IF;
 IF winner=ANY(top_ids) THEN
  SELECT ps.player_id INTO STRICT runner FROM osc.sngs sn JOIN osc.sng_players sp ON sp.sng_id=sn.id
  LEFT JOIN public.optsch_player_sources ps ON ps.source='osc' AND ps.source_player_id=sp.player_id
  WHERE sn.season_id=os AND sn.ronde_type='finale' AND sn.status='afgerond' AND sp.eindpositie=2;
  IF runner IS NULL OR runner=winner THEN RAISE EXCEPTION 'OSC nummer 2 ontbreekt of is ongeldig'; END IF;
  -- 2-stop: if OSC runner-up already has a Ranking bye, no further rollover.
  IF runner=ANY(top_ids) THEN extra:=NULL; ELSE extra:=runner; END IF;
 ELSE extra:=winner; END IF;
 identities:=CASE WHEN extra IS NULL THEN top_ids ELSE array_append(top_ids,extra) END;
 IF EXISTS(SELECT 1 FROM osc.players p JOIN public.optsch_player_sources ps ON ps.source='osc' AND ps.source_player_id=p.id
 WHERE p.season_id=p_season_id AND lower(p.status)='actief' AND ps.player_id=ANY(identities)
 GROUP BY ps.player_id HAVING count(*)>1) THEN RAISE EXCEPTION 'Dubbele actieve OSC-spelerkoppeling'; END IF;
 IF EXISTS(SELECT 1 FROM osc.players p WHERE p.season_id=p_season_id AND lower(p.status)='actief'
 AND NOT EXISTS(SELECT 1 FROM public.optsch_player_sources ps WHERE ps.source='osc' AND ps.source_player_id=p.id))
 THEN RAISE EXCEPTION 'Niet alle actieve OSC-spelers zijn centraal gekoppeld'; END IF;
 RETURN QUERY SELECT p.id, CASE array_position(identities,ps.player_id)
 WHEN 1 THEN 'ranking_1' WHEN 2 THEN 'ranking_2' WHEN 3 THEN 'ranking_3'
 ELSE CASE WHEN winner=ANY(top_ids) THEN 'osc_runner_up' ELSE 'osc_winner' END END
 FROM osc.players p JOIN public.optsch_player_sources ps ON ps.source='osc' AND ps.source_player_id=p.id
 WHERE p.season_id=p_season_id AND lower(p.status)='actief' AND ps.player_id=ANY(identities)
 AND NOT EXISTS(SELECT 1 FROM optsch_waitlist.vacancies v WHERE v.competition='osc' AND v.edition_id=p_season_id AND v.ref=p.id::text)
 AND NOT EXISTS(SELECT 1 FROM optsch_waitlist.entries w WHERE w.competition='osc' AND w.edition_id=p_season_id AND w.id=p.id AND w.status='accepted' AND w.replacement_ref IS NOT NULL);
END $function$
;
CREATE FUNCTION optsch_waitlist.remove_account_details() RETURNS trigger LANGUAGE plpgsql SET search_path='' AS $$
BEGIN
 IF OLD.account_id IS NOT NULL AND NEW.account_id IS NULL THEN
  NEW.payload:=jsonb_build_object('name','Verwijderd account','availability','{}'::jsonb);
  IF OLD.status IN ('waiting','offered') THEN NEW.status:='withdrawn'; NEW.responded_at:=clock_timestamp(); END IF;
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER waitlist_remove_account_details BEFORE UPDATE OF account_id ON optsch_waitlist.entries FOR EACH ROW EXECUTE FUNCTION optsch_waitlist.remove_account_details();
CREATE FUNCTION optsch_waitlist.guard_pending_osc_draw() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF EXISTS(SELECT 1 FROM optsch_waitlist.vacancies v JOIN optsch_waitlist.entries e ON e.competition=v.competition AND e.edition_id=v.edition_id AND e.replacement_ref=v.ref AND e.status='offered' WHERE v.competition='osc' AND v.edition_id=NEW.season_id AND v.kind='pre' AND v.status='open') THEN RAISE EXCEPTION 'Wacht eerst op de reactie op een openstaand wachtlijstaanbod'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER waitlist_guard_pending_osc_draw BEFORE INSERT ON osc.sngs FOR EACH ROW EXECUTE FUNCTION optsch_waitlist.guard_pending_osc_draw();
CREATE FUNCTION optsch_waitlist.guard_pending_ohc_draw() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF jsonb_array_length(OLD.state->'draw')=0 AND jsonb_array_length(NEW.state->'draw')>0
 AND EXISTS(SELECT 1 FROM optsch_waitlist.vacancies v JOIN optsch_waitlist.entries e ON e.competition=v.competition AND e.edition_id=v.edition_id AND e.replacement_ref=v.ref AND e.status='offered' WHERE v.competition='ohc' AND v.edition_id=OLD.registration_edition AND v.kind='pre' AND v.status='open') THEN RAISE EXCEPTION 'Wacht eerst op de reactie op een openstaand wachtlijstaanbod'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER waitlist_guard_pending_ohc_draw BEFORE UPDATE OF state ON public.ohc_events FOR EACH ROW EXECUTE FUNCTION optsch_waitlist.guard_pending_ohc_draw();
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA optsch_waitlist FROM PUBLIC,anon,authenticated;
