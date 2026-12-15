
ALTER TABLE optsch_waitlist.vacancies DROP CONSTRAINT vacancies_kind_check;
ALTER TABLE optsch_waitlist.vacancies ADD CONSTRAINT vacancies_kind_check CHECK(kind IN ('pre','osc_sng','osc_bye','ohc_duel','ohc_bye','none'));
CREATE OR REPLACE FUNCTION public.optsch_cup_register(p_comp text, p_availability jsonb DEFAULT '{}'::jsonb, p_name text DEFAULT NULL::text, p_registered_at timestamp with time zone DEFAULT NULL::timestamp with time zone, p_waitlist boolean DEFAULT false)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
 VALUES(rid,p_comp,ed,rid::text,coalesce(p_registered_at,clock_timestamp()),state,jsonb_build_object('name',name,'availability',p_availability),acct) RETURNING account_id INTO acct;
 IF state='accepted' THEN PERFORM optsch_waitlist.add_roster(p_comp,ed,rid,name,p_availability,acct); END IF;
 RETURN jsonb_build_object('id',rid,'status',state);
END $function$
;
CREATE OR REPLACE FUNCTION public.optsch_cup_registration_state(p_comp text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE c jsonb; ed uuid; u uuid:=auth.uid(); manager boolean; rows jsonb; roster jsonb;
BEGIN
 IF u IS NULL OR NOT public.optsch_is_approved_user() THEN RAISE EXCEPTION 'Geen toegang'; END IF;
 c:=optsch_waitlist.context(p_comp);
 IF c IS NULL THEN RETURN jsonb_build_object('available',false); END IF;
 ed:=(c->>'edition')::uuid; manager:=public.optsch_is_module_manager(p_comp);
 SELECT coalesce(jsonb_agg(jsonb_build_object('id',w.id,'name',w.payload->>'name','status',w.status,'registered_at',w.registered_at,'deadline_at',w.deadline_at,'position',w.position,'account',w.account_id IS NOT NULL,'own',w.account_id=u,'availability',w.payload->'availability') ORDER BY w.registered_at,w.id),'[]'::jsonb) INTO rows
 FROM (SELECT e.*,CASE WHEN status='waiting' THEN count(*) FILTER(WHERE status='waiting') OVER(ORDER BY registered_at,id) END position FROM optsch_waitlist.entries e WHERE competition=p_comp AND edition_id=ed) w WHERE manager OR w.account_id=u;
 SELECT coalesce(jsonb_agg(jsonb_build_object('ref',r.ref,'name',r.label,'own',r.account_id=u,'withdrawn',EXISTS(SELECT 1 FROM optsch_waitlist.vacancies v WHERE v.competition=p_comp AND v.edition_id=ed AND v.ref=r.ref),'availability',r.payload) ORDER BY r.label),'[]'::jsonb) INTO roster FROM optsch_waitlist.roster(p_comp,ed) r WHERE manager OR r.account_id=u;
 RETURN c||jsonb_build_object('available',true,'manager',manager,'entries',rows,'roster',roster,'server_now',clock_timestamp());
END $function$
;
CREATE OR REPLACE FUNCTION public.optsch_cup_registration_settings(p_comp text, p_deadline timestamp with time zone, p_limit integer DEFAULT NULL::integer)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
 ELSE SELECT * INTO STRICT o FROM public.ohc_events WHERE registration_edition=ed; st:=jsonb_set(o.state,'{settings,registrationClosesAt}',coalesce(to_jsonb(p_deadline),'null'::jsonb)); IF p_deadline>clock_timestamp() THEN st:=jsonb_set(st,'{settings,status}',to_jsonb('Inschrijving open'::text)); END IF;
 PERFORM optsch_waitlist.write_ohc(ed,st); END IF;
END $function$
;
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
 RETURN FOUND AND sn.ronde_type='voorronde' AND sn.status='gepland' AND NOT sn.locked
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
CREATE OR REPLACE FUNCTION optsch_waitlist.add_roster(p_comp text, p_ed uuid, p_ref uuid, p_name text, p_avail jsonb, p_account uuid, p_old text DEFAULT NULL::text)
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
DECLARE o public.ohc_events; st jsonb; person uuid; slot integer; matchkey text; oldp osc.players; v optsch_waitlist.vacancies; donor integer; donor_id text; previous_flag text:=current_setting('optsch.waitlist_internal',true);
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
    SELECT * INTO v FROM optsch_waitlist.vacancies WHERE competition='ohc' AND edition_id=p_ed AND ref=p_old;
    matchkey:='0:'||(slot/2)::text;
    IF v.kind='ohc_bye' THEN
     donor:=split_part(v.target,':',2)::int; donor_id:=st->'draw'->>donor;
     st:=jsonb_set(st,ARRAY['draw',slot::text],to_jsonb(donor_id));
     st:=jsonb_set(st,ARRAY['draw',donor::text],to_jsonb(p_ref::text));
     st:=jsonb_set(st,'{schedule}',(st->'schedule')-matchkey-('0:'||(donor/2)::text));
    ELSE
     st:=jsonb_set(st,ARRAY['draw',slot::text],to_jsonb(p_ref::text));
     st:=jsonb_set(st,'{schedule}',(st->'schedule')-matchkey);
    END IF;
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
 AND NOT EXISTS(SELECT 1 FROM optsch_waitlist.entries w WHERE w.competition='osc' AND w.edition_id=p_season_id AND w.id=p.id AND w.status='accepted' AND w.replacement_ref IS NOT NULL);
END $function$
;

CREATE OR REPLACE FUNCTION public.optsch_osc_annual_byes(p_season_id uuid)
RETURNS TABLE(player_id uuid,reason text) LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=''
AS $$ BEGIN
 IF auth.uid() IS NULL OR NOT public.optsch_is_module_manager('osc') THEN RAISE EXCEPTION 'Geen OSC-beheerrechten' USING ERRCODE='42501'; END IF;
 RETURN QUERY SELECT b.player_id,b.reason FROM optsch_waitlist.osc_annual_byes(p_season_id) b;
END $$;;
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
 SELECT s.* INTO sn FROM osc.sngs s WHERE s.season_id=ed AND s.ronde_type='voorronde' ORDER BY s.datum DESC NULLS LAST,s.id DESC LIMIT 1 FOR UPDATE;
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
CREATE OR REPLACE FUNCTION public.optsch_notifications_state()
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
 DECLARE u uuid:=auth.uid();
 BEGIN
 IF NOT optsch_notify.allowed(u,'player') THEN RAISE EXCEPTION 'Geen toegang'; END IF;
 RETURN jsonb_build_object(
 'public_key',(SELECT public_key FROM optsch_notify.worker_state WHERE id),
 'categories',(SELECT coalesce(jsonb_agg(jsonb_build_object('code',c.code,'label',c.label,'scope',c.scope,'enabled',coalesce(p.enabled,true)) ORDER BY c.scope,c.code),'[]'::jsonb) FROM optsch_notify.categories c LEFT JOIN optsch_notify.preferences p ON p.user_id=u AND p.code=c.code WHERE optsch_notify.allowed(u,c.scope)),
 'reminders',(SELECT coalesce(jsonb_agg(jsonb_build_object('code',r.code,'label',c.label,'hours',r.hours,'enabled',r.enabled) ORDER BY r.code),'[]'::jsonb) FROM optsch_notify.reminders r JOIN optsch_notify.categories c ON c.code=r.code WHERE optsch_notify.allowed(u,c.scope)),
 'can_announce',optsch_notify.allowed(u,'general'),
 'inbox',(SELECT coalesce(jsonb_agg(to_jsonb(x) ORDER BY x.created_at DESC),'[]'::jsonb) FROM (SELECT e.event_key,e.code,e.title,e.body,e.path,e.created_at,e.action_required,i.read_at,(SELECT w.deadline_at FROM optsch_waitlist.entries w WHERE w.id::text=split_part(e.event_key,':',2) AND e.event_key LIKE 'waitlist:%' AND w.status='offered') AS deadline_at FROM optsch_notify.inbox i JOIN optsch_notify.events e USING(event_key) JOIN optsch_notify.categories c ON c.code=e.code WHERE i.user_id=u AND optsch_notify.allowed(u,c.scope) AND e.resolved_at IS NULL ORDER BY e.created_at DESC LIMIT 100)x),
 'unread',(SELECT count(*) FROM optsch_notify.inbox i JOIN optsch_notify.events e USING(event_key) JOIN optsch_notify.categories c ON c.code=e.code WHERE i.user_id=u AND i.read_at IS NULL AND e.resolved_at IS NULL AND optsch_notify.allowed(u,c.scope)));
 END
$function$
;
CREATE FUNCTION optsch_waitlist.close_ohc_old_edition() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF NEW.registration_edition IS DISTINCT FROM OLD.registration_edition THEN
 UPDATE optsch_waitlist.entries SET status='withdrawn',responded_at=clock_timestamp() WHERE competition='ohc' AND edition_id=OLD.registration_edition AND status IN ('waiting','offered');
 UPDATE optsch_waitlist.vacancies SET status='closed' WHERE competition='ohc' AND edition_id=OLD.registration_edition AND status='open';
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER waitlist_close_ohc_edition AFTER UPDATE OF state ON public.ohc_events FOR EACH ROW EXECUTE FUNCTION optsch_waitlist.close_ohc_old_edition();
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA optsch_waitlist FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION public.optsch_osc_annual_byes(uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.optsch_osc_annual_byes(uuid) TO authenticated;
