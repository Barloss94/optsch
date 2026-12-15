
-- Shared internal API; all player-facing calls are explicitly authorised.
ALTER TABLE public.ohc_events ADD COLUMN registration_edition uuid NOT NULL DEFAULT gen_random_uuid();
ALTER TABLE optsch_waitlist.settings ADD COLUMN registration_closes_at timestamptz;
ALTER TABLE optsch_waitlist.entries DROP CONSTRAINT entries_status_check;
ALTER TABLE optsch_waitlist.entries ADD CONSTRAINT entries_status_check CHECK(status IN ('waiting','offered','accepted','declined','expired','withdrawn'));
INSERT INTO optsch_notify.categories(code,label,scope) VALUES
 ('osc_waitlist','OSC – wachtlijstaanbod','player'),('ohc_waitlist','OHC – wachtlijstaanbod','player'),
 ('admin_osc_waitlist','OSC – wachtlijstspeler informeren','osc'),('admin_ohc_waitlist','OHC – wachtlijstspeler informeren','ohc') ON CONFLICT DO NOTHING;
CREATE FUNCTION optsch_waitlist.rotate_ohc_edition() RETURNS trigger LANGUAGE plpgsql SET search_path='' AS $$
BEGIN
 IF NEW.state#>>'{settings,registrationClosesAt}' IS NULL AND jsonb_array_length(NEW.state->'players')=0
 AND jsonb_array_length(NEW.state->'draw')=0 AND (OLD.state#>>'{settings,registrationClosesAt}' IS NOT NULL OR jsonb_array_length(OLD.state->'players')>0 OR jsonb_array_length(OLD.state->'draw')>0)
 THEN NEW.registration_edition:=gen_random_uuid(); END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER z_waitlist_rotate_ohc BEFORE UPDATE OF state ON public.ohc_events FOR EACH ROW EXECUTE FUNCTION optsch_waitlist.rotate_ohc_edition();
CREATE OR REPLACE FUNCTION public.ohc_fix_registration_deadline() RETURNS trigger LANGUAGE plpgsql SET search_path='' AS $$
BEGIN
 IF jsonb_typeof(NEW.state->'players')<>'array' OR jsonb_array_length(NEW.state->'players')>32 THEN RAISE EXCEPTION 'OHC: maximaal 32 deelnemers toegestaan'; END IF;
 RETURN NEW;
END $$;
CREATE FUNCTION optsch_waitlist.context(p_comp text) RETURNS jsonb LANGUAGE plpgsql SET search_path='' AS $$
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
 SELECT coalesce(w.registration_closes_at,closes),coalesce(w.participant_limit,lim) INTO closes,lim FROM optsch_waitlist.settings w WHERE w.competition=p_comp AND w.edition_id=ed
 UNION ALL SELECT closes,lim WHERE NOT EXISTS(SELECT 1 FROM optsch_waitlist.settings w WHERE w.competition=p_comp AND w.edition_id=ed) LIMIT 1;
 IF p_comp='ohc' THEN lim:=least(coalesce(lim,32),32); END IF;
 RETURN jsonb_build_object('edition',ed,'title',title,'deadline',closes,'limit',lim,'count',cnt,'drawn',drawn,'open',coalesce(opened AND closes>clock_timestamp(),false));
END $$;
CREATE FUNCTION optsch_waitlist.roster(p_comp text,p_ed uuid) RETURNS TABLE(ref text,label text,account_id uuid,payload jsonb) LANGUAGE sql STABLE SET search_path='' AS $$
 SELECT p.id::text,p.naam,(optsch_notify.people('osc',ARRAY[p.id::text]))[1],p.beschikbaarheid_json
 FROM osc.players p WHERE p_comp='osc' AND p.season_id=p_ed AND lower(p.status)='actief'
 UNION ALL
 SELECT x->>'id',x->>'name',(optsch_notify.people('ohc',ARRAY[o.id::text||':'||(x->>'id')]))[1],jsonb_build_object('blocked',coalesce(x->'blocked','[]'::jsonb))
 FROM public.ohc_events o CROSS JOIN LATERAL jsonb_array_elements(o.state->'players') x WHERE p_comp='ohc' AND o.registration_edition=p_ed
$$;
CREATE FUNCTION optsch_waitlist.write_ohc(p_ed uuid,p_state jsonb) RETURNS void LANGUAGE plpgsql SET search_path='' AS $$
DECLARE saved public.ohc_events;
BEGIN
 PERFORM public.ohc_validate_state(p_state);
 UPDATE public.ohc_events SET state=p_state,version=version+1,updated_at=now() WHERE registration_edition=p_ed RETURNING * INTO STRICT saved;
 UPDATE public.ohc_public_events SET state=public.ohc_sanitize_state(saved.state),updated_at=now() WHERE event_id=saved.id;
 IF NOT FOUND THEN RAISE EXCEPTION 'OHC-publicatie ontbreekt'; END IF;
END $$;
CREATE FUNCTION optsch_waitlist.add_roster(p_comp text,p_ed uuid,p_ref uuid,p_name text,p_avail jsonb,p_account uuid,p_old text DEFAULT NULL)
RETURNS void LANGUAGE plpgsql SET search_path='' AS $$
DECLARE o public.ohc_events; st jsonb; person uuid; slot integer; matchkey text; oldp osc.players;
BEGIN
 IF p_account IS NOT NULL THEN SELECT player_id INTO STRICT person FROM public.optsch_account_players WHERE user_id=p_account; END IF;
 IF p_comp='osc' THEN
  INSERT INTO osc.players(id,season_id,naam,status,beschikbaarheid_json) VALUES(p_ref,p_ed,p_name,'actief',p_avail);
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
END $$;
CREATE FUNCTION optsch_waitlist.validate_availability(p_comp text,p_avail jsonb) RETURNS jsonb LANGUAGE plpgsql SET search_path='' AS $$
DECLARE blocked jsonb; a jsonb; k text; v jsonb;
BEGIN
 IF jsonb_typeof(p_avail)<>'object' OR length(p_avail::text)>10000 THEN RAISE EXCEPTION 'Ongeldige beschikbaarheid'; END IF;
 IF p_comp='ohc' THEN
 blocked:=coalesce(p_avail->'blocked','[]'::jsonb);
 IF jsonb_typeof(blocked)<>'array' OR jsonb_array_length(blocked)>6 OR EXISTS(SELECT 1 FROM jsonb_array_elements(blocked) x WHERE x::text NOT IN ('0','1','2','3','4','5','6')) THEN RAISE EXCEPTION 'Kies minstens één beschikbare weekdag'; END IF;
 RETURN jsonb_build_object('blocked',blocked);
 END IF;
 a:=coalesce(p_avail->'verhinderd','{}'::jsonb);
 IF jsonb_typeof(a)<>'object' THEN RAISE EXCEPTION 'Ongeldige verhinderingen'; END IF;
 FOR k,v IN SELECT key,value FROM jsonb_each(a) LOOP
 IF k NOT IN ('ronde1','voorronde','kwartfinale','kwartfinales','halveFinale','halve_finale','halve_finales','finale') OR jsonb_typeof(v)<>'array' OR EXISTS(SELECT 1 FROM jsonb_array_elements_text(v) d WHERE d !~ '^\d{4}-\d{2}-\d{2}$') THEN RAISE EXCEPTION 'Ongeldige OSC-speeldag'; END IF;
 END LOOP;
 RETURN jsonb_build_object('verhinderd',a);
END $$;
CREATE FUNCTION public.optsch_cup_register(p_comp text,p_availability jsonb DEFAULT '{}'::jsonb,p_name text DEFAULT NULL,p_registered_at timestamptz DEFAULT NULL,p_waitlist boolean DEFAULT false) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE u uuid:=auth.uid(); manager boolean; c jsonb; ed uuid; name text; person uuid; rid uuid:=gen_random_uuid(); lim integer; n integer; state text; acct uuid; prior text;
BEGIN
 IF u IS NULL OR NOT public.optsch_is_approved_user() THEN RAISE EXCEPTION 'Geen toegang' USING ERRCODE='42501'; END IF;
 manager:=public.optsch_is_module_manager(p_comp);
 IF p_name IS NOT NULL OR p_registered_at IS NOT NULL OR p_waitlist THEN IF NOT manager THEN RAISE EXCEPTION 'Geen beheerrechten'; END IF; END IF;
 c:=optsch_waitlist.context(p_comp);
 IF c IS NULL OR NOT (c->>'open')::boolean THEN RAISE EXCEPTION 'De inschrijving is gesloten'; END IF;
 ed:=(c->>'edition')::uuid; lim:=(c->>'limit')::int;
 IF p_registered_at>clock_timestamp() THEN RAISE EXCEPTION 'Inschrijftijd ligt in de toekomst'; END IF;
 IF p_name IS NULL THEN
 SELECT a.player_id,p.display_name INTO person,name FROM public.optsch_account_players a JOIN public.optsch_players p ON p.id=a.player_id WHERE a.user_id=u AND NOT p.archived_after_account_removal;
 IF person IS NULL THEN RAISE EXCEPTION 'Koppel eerst je spelersprofiel'; END IF;
 acct:=u;
 ELSE name:=btrim(p_name); END IF;
 IF length(coalesce(name,'')) NOT BETWEEN 2 AND 100 THEN RAISE EXCEPTION 'Ongeldige naam'; END IF;
 IF EXISTS(SELECT 1 FROM optsch_waitlist.roster(p_comp,ed) r WHERE lower(btrim(r.label))=lower(name) OR (acct IS NOT NULL AND r.account_id=acct))
 OR EXISTS(SELECT 1 FROM optsch_waitlist.entries w WHERE w.competition=p_comp AND w.edition_id=ed AND w.status IN ('waiting','offered','accepted') AND (lower(w.payload->>'name')=lower(name) OR (acct IS NOT NULL AND w.account_id=acct))) THEN RAISE EXCEPTION 'Deze speler is al ingeschreven'; END IF;
 p_availability:=optsch_waitlist.validate_availability(p_comp,p_availability);
 INSERT INTO optsch_waitlist.settings(competition,edition_id) VALUES(p_comp,ed) ON CONFLICT DO NOTHING;
 PERFORM 1 FROM optsch_waitlist.settings WHERE competition=p_comp AND edition_id=ed FOR UPDATE;
 n:=(c->>'count')::int+(SELECT count(*) FROM optsch_waitlist.entries WHERE competition=p_comp AND edition_id=ed AND status='offered');
 state:=CASE WHEN p_waitlist OR (lim IS NOT NULL AND n>=lim) OR EXISTS(SELECT 1 FROM optsch_waitlist.entries WHERE competition=p_comp AND edition_id=ed AND status='waiting') THEN 'waiting' ELSE 'accepted' END;
 INSERT INTO optsch_waitlist.entries(id,competition,edition_id,source_ref,registered_at,status,payload,account_id)
 VALUES(rid,p_comp,ed,rid::text,coalesce(p_registered_at,clock_timestamp()),state,jsonb_build_object('name',name,'availability',p_availability),acct);
 IF state='accepted' THEN PERFORM optsch_waitlist.add_roster(p_comp,ed,rid,name,p_availability,acct); END IF;
 RETURN jsonb_build_object('id',rid,'status',state);
END $$;
CREATE FUNCTION public.optsch_cup_registration_state(p_comp text) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE c jsonb; ed uuid; u uuid:=auth.uid(); manager boolean; rows jsonb; roster jsonb;
BEGIN
 IF u IS NULL OR NOT public.optsch_is_approved_user() THEN RAISE EXCEPTION 'Geen toegang'; END IF;
 c:=optsch_waitlist.context(p_comp);
 IF c IS NULL THEN RETURN jsonb_build_object('available',false); END IF;
 ed:=(c->>'edition')::uuid; manager:=public.optsch_is_module_manager(p_comp);
 SELECT coalesce(jsonb_agg(jsonb_build_object('id',w.id,'name',w.payload->>'name','status',w.status,'registered_at',w.registered_at,'deadline_at',w.deadline_at,'position',w.position,'account',w.account_id IS NOT NULL,'availability',w.payload->'availability') ORDER BY w.registered_at,w.id),'[]'::jsonb) INTO rows
 FROM (SELECT e.*,CASE WHEN status='waiting' THEN count(*) FILTER(WHERE status='waiting') OVER(ORDER BY registered_at,id) END position FROM optsch_waitlist.entries e WHERE competition=p_comp AND edition_id=ed) w WHERE manager OR w.account_id=u;
 SELECT coalesce(jsonb_agg(jsonb_build_object('ref',r.ref,'name',r.label,'own',r.account_id=u,'availability',r.payload) ORDER BY r.label),'[]'::jsonb) INTO roster FROM optsch_waitlist.roster(p_comp,ed) r WHERE manager OR r.account_id=u;
 RETURN c||jsonb_build_object('available',true,'manager',manager,'entries',rows,'roster',roster,'server_now',clock_timestamp());
END $$;
CREATE FUNCTION public.optsch_cup_registration_settings(p_comp text,p_deadline timestamptz,p_limit integer DEFAULT NULL) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE c jsonb; ed uuid; o public.ohc_events; st jsonb;
BEGIN
 IF auth.uid() IS NULL OR NOT public.optsch_is_module_manager(p_comp) THEN RAISE EXCEPTION 'Geen beheerrechten'; END IF;
 c:=optsch_waitlist.context(p_comp); IF c IS NULL THEN RAISE EXCEPTION 'Geen actieve editie'; END IF;
 ed:=(c->>'edition')::uuid;
 IF (c->>'drawn')::boolean THEN RAISE EXCEPTION 'De loting is al uitgevoerd'; END IF;
 IF p_limit IS NOT NULL AND (p_limit<greatest(1,(c->>'count')::int) OR (p_comp='ohc' AND p_limit>32)) THEN RAISE EXCEPTION 'Ongeldige deelnemerslimiet'; END IF;
 INSERT INTO optsch_waitlist.settings(competition,edition_id,participant_limit,registration_closes_at) VALUES(p_comp,ed,p_limit,p_deadline)
 ON CONFLICT(competition,edition_id) DO UPDATE SET participant_limit=excluded.participant_limit,registration_closes_at=excluded.registration_closes_at;
 IF p_comp='osc' THEN UPDATE osc.seasons SET inschrijving_deadline=p_deadline,max_spelers=coalesce(p_limit,0) WHERE id=ed;
 ELSE SELECT * INTO STRICT o FROM public.ohc_events WHERE registration_edition=ed; st:=jsonb_set(o.state,'{settings,registrationClosesAt}',coalesce(to_jsonb(p_deadline),'null'::jsonb)); PERFORM optsch_waitlist.write_ohc(ed,st); END IF;
END $$;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA optsch_waitlist FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION public.optsch_cup_register(text,jsonb,text,timestamptz,boolean),public.optsch_cup_registration_state(text),public.optsch_cup_registration_settings(text,timestamptz,integer) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.optsch_cup_register(text,jsonb,text,timestamptz,boolean),public.optsch_cup_registration_state(text),public.optsch_cup_registration_settings(text,timestamptz,integer) TO authenticated;
