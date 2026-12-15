ALTER TABLE osc.seasons ADD COLUMN inschrijving_opent_at timestamptz;
ALTER TABLE osc.seasons ADD CONSTRAINT osc_registration_window_order CHECK(inschrijving_opent_at IS NULL OR inschrijving_deadline IS NULL OR inschrijving_opent_at<inschrijving_deadline);
CREATE OR REPLACE FUNCTION optsch_waitlist.context(p_comp text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
DECLARE o public.ohc_events; s osc.seasons; lim integer; closes timestamptz; opens timestamptz; cnt integer; drawn boolean; ed uuid; opened boolean; title text;
BEGIN
 IF p_comp='osc' THEN
 SELECT * INTO s FROM osc.seasons WHERE status='actief' ORDER BY jaar DESC NULLS LAST,created_at DESC LIMIT 1 FOR UPDATE;
 IF NOT FOUND THEN RETURN NULL; END IF;
 ed:=s.id; title:=s.naam; closes:=s.inschrijving_deadline; opens:=s.inschrijving_opent_at; lim:=nullif(s.max_spelers,0);
 SELECT count(*) INTO cnt FROM osc.players WHERE season_id=ed AND lower(status)='actief';
 SELECT EXISTS(SELECT 1 FROM osc.sng_players WHERE season_id=ed) OR EXISTS(SELECT 1 FROM osc.sngs WHERE season_id=ed AND status IN ('gepland','bezig','afgerond')) INTO drawn;
 opened:=NOT drawn;
 ELSIF p_comp='ohc' THEN
 SELECT * INTO o FROM public.ohc_events WHERE slug='2026' FOR UPDATE;
 IF NOT FOUND THEN RETURN NULL; END IF;
 ed:=o.registration_edition; title:=o.state#>>'{settings,title}'; closes:=(o.state#>>'{settings,registrationClosesAt}')::timestamptz; opens:=(o.state#>>'{settings,registrationOpensAt}')::timestamptz; lim:=32;
 cnt:=jsonb_array_length(o.state->'players'); drawn:=jsonb_array_length(o.state->'draw')>0;
 opened:=NOT drawn AND o.state#>>'{settings,status}'='Inschrijving open';
 ELSE RAISE EXCEPTION 'Onbekende competitie'; END IF;
 SELECT closes,coalesce(w.participant_limit,lim) INTO closes,lim FROM optsch_waitlist.settings w WHERE w.competition=p_comp AND w.edition_id=ed
 UNION ALL SELECT closes,lim WHERE NOT EXISTS(SELECT 1 FROM optsch_waitlist.settings w WHERE w.competition=p_comp AND w.edition_id=ed) LIMIT 1;
 IF p_comp='ohc' THEN lim:=least(coalesce(lim,32),32); END IF;
 RETURN jsonb_build_object('edition',ed,'title',title,'deadline',closes,'opens_at',opens,'window_enabled',opened,'limit',lim,'count',cnt,'drawn',drawn,'open',coalesce(opened AND closes>clock_timestamp() AND (opens IS NULL OR opens<=clock_timestamp()),false));
END $function$
;
CREATE OR REPLACE FUNCTION public.optsch_cup_registration_period(p_comp text, p_deadline timestamp with time zone, p_limit integer, p_opens_at timestamp with time zone)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE c jsonb; ed uuid; o public.ohc_events; st jsonb;
BEGIN
 IF auth.uid() IS NULL OR NOT public.optsch_is_module_manager(p_comp) THEN RAISE EXCEPTION 'Geen beheerrechten'; END IF;
 IF p_opens_at IS NOT NULL AND p_deadline IS NOT NULL AND p_opens_at>=p_deadline THEN RAISE EXCEPTION 'De opening moet vóór de sluiting liggen'; END IF;
 c:=optsch_waitlist.context(p_comp); IF c IS NULL THEN RAISE EXCEPTION 'Geen actieve editie'; END IF;
 ed:=(c->>'edition')::uuid;
 IF (c->>'drawn')::boolean THEN RAISE EXCEPTION 'De loting is al uitgevoerd'; END IF;
 IF p_limit IS NOT NULL AND (p_limit<greatest(1,(c->>'count')::int) OR (p_comp='ohc' AND p_limit>32)) THEN RAISE EXCEPTION 'Ongeldige deelnemerslimiet'; END IF;
 INSERT INTO optsch_waitlist.settings(competition,edition_id,participant_limit,registration_closes_at) VALUES(p_comp,ed,p_limit,p_deadline)
 ON CONFLICT(competition,edition_id) DO UPDATE SET participant_limit=excluded.participant_limit,registration_closes_at=excluded.registration_closes_at;
 IF p_comp='osc' THEN UPDATE osc.seasons SET inschrijving_deadline=p_deadline,inschrijving_opent_at=p_opens_at,max_spelers=coalesce(p_limit,0) WHERE id=ed;
 ELSE SELECT * INTO STRICT o FROM public.ohc_events WHERE registration_edition=ed; st:=jsonb_set(o.state,'{settings,registrationClosesAt}',coalesce(to_jsonb(p_deadline),'null'::jsonb)); st:=jsonb_set(st,'{settings,registrationOpensAt}',coalesce(to_jsonb(p_opens_at),'null'::jsonb)); IF p_deadline>clock_timestamp() THEN st:=jsonb_set(st,'{settings,status}',to_jsonb('Inschrijving open'::text)); END IF;
 PERFORM optsch_waitlist.write_ohc(ed,st); END IF;
END $function$
;
CREATE OR REPLACE FUNCTION optsch_waitlist.guard_osc_registration()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE s osc.seasons; n int; lim int;
BEGIN
 IF current_setting('optsch.waitlist_internal',true)='1' OR auth.uid() IS NULL THEN RETURN NEW; END IF;
 IF TG_OP='UPDATE' AND (lower(OLD.status)='actief' OR lower(NEW.status)<>'actief') THEN RETURN NEW; END IF;
 IF lower(NEW.status)<>'actief' THEN RETURN NEW; END IF;
 SELECT * INTO STRICT s FROM osc.seasons WHERE id=NEW.season_id FOR UPDATE;
 IF s.status<>'actief' OR s.inschrijving_deadline IS NULL OR s.inschrijving_deadline<=clock_timestamp() OR s.inschrijving_opent_at>clock_timestamp() OR EXISTS(SELECT 1 FROM osc.sngs WHERE season_id=s.id AND status IN ('gepland','bezig','afgerond')) THEN RAISE EXCEPTION 'De inschrijving is gesloten'; END IF;
 lim:=nullif(s.max_spelers,0);
 SELECT count(*) INTO n FROM osc.players WHERE season_id=s.id AND lower(status)='actief';
 IF (lim IS NOT NULL AND n>=lim) OR EXISTS(SELECT 1 FROM optsch_waitlist.entries WHERE competition='osc' AND edition_id=s.id AND status IN ('waiting','offered')) THEN RAISE EXCEPTION 'Gebruik het centrale wachtlijstbeheer'; END IF;
 RETURN NEW;
END $function$
;
CREATE OR REPLACE FUNCTION optsch_waitlist.guard_ohc_registration()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE n int; lim int;
BEGIN
 IF current_setting('optsch.waitlist_internal',true)='1' OR auth.uid() IS NULL THEN RETURN NEW; END IF;
 IF NOT EXISTS(SELECT 1 FROM jsonb_array_elements(NEW.state->'players') x WHERE NOT EXISTS(SELECT 1 FROM jsonb_array_elements(OLD.state->'players') y WHERE y->>'id'=x->>'id')) THEN RETURN NEW; END IF;
 IF OLD.state#>>'{settings,status}'<>'Inschrijving open' OR OLD.state#>>'{settings,registrationClosesAt}' IS NULL OR (OLD.state#>>'{settings,registrationClosesAt}')::timestamptz<=clock_timestamp() OR (OLD.state#>>'{settings,registrationOpensAt}')::timestamptz>clock_timestamp() OR jsonb_array_length(OLD.state->'draw')>0 THEN RAISE EXCEPTION 'De inschrijving is gesloten'; END IF;
 SELECT coalesce(participant_limit,32) INTO lim FROM optsch_waitlist.settings WHERE competition='ohc' AND edition_id=OLD.registration_edition;
 IF jsonb_array_length(NEW.state->'players')>coalesce(lim,32) OR EXISTS(SELECT 1 FROM optsch_waitlist.entries WHERE competition='ohc' AND edition_id=OLD.registration_edition AND status IN ('waiting','offered')) THEN RAISE EXCEPTION 'Gebruik het centrale wachtlijstbeheer'; END IF;
 RETURN NEW;
END $function$
;
CREATE OR REPLACE FUNCTION public.ohc_sanitize_state(p_state jsonb)
 RETURNS jsonb
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO ''
AS $function$
 select pg_catalog.jsonb_build_object(
  'players',coalesce((
   select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
    'id',p.item->>'id',
    'name',coalesce(nullif(pg_catalog.btrim(p.item->>'name'),''),'Onbekend'),
    'blocked','[]'::jsonb
   ) order by p.ordinality)
   from pg_catalog.jsonb_array_elements(coalesce(p_state->'players','[]'::jsonb))
   with ordinality as p(item,ordinality)
  ),'[]'::jsonb),
  'draw',coalesce(p_state->'draw','[]'::jsonb),
  'results',coalesce(p_state->'results','{}'::jsonb),
  'schedule',coalesce(p_state->'schedule','{}'::jsonb),
  'settings',pg_catalog.jsonb_build_object(
   'title',coalesce(p_state#>>'{settings,title}','OPTSCH HEADS-UP CUP'),
   'format','Directe knock-out',
   'status',coalesce(p_state#>>'{settings,status}','Inschrijving open'),
   'registrationOpensAt',coalesce(p_state#>'{settings,registrationOpensAt}','null'::jsonb),
   'registrationClosesAt',coalesce(p_state#>'{settings,registrationClosesAt}','null'::jsonb),
   'maxPlayers',32,
   'roundDeadlines',coalesce(p_state#>'{settings,roundDeadlines}','{}'::jsonb),
   'roundWindows',coalesce(p_state#>'{settings,roundWindows}','[]'::jsonb),
   'resultText',coalesce(p_state#>'{settings,resultText}','{}'::jsonb),
   'jubileeLogoSeason',case when p_state#>>'{settings,jubileeLogoSeason}' in ('2030','2035') then p_state#>>'{settings,jubileeLogoSeason}' else null end
  )
 );
$function$
;
CREATE OR REPLACE FUNCTION public.ohc_blank_state()
 RETURNS jsonb
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO ''
AS $function$
 select pg_catalog.jsonb_build_object(
  'players','[]'::jsonb,
  'draw','[]'::jsonb,
  'results','{}'::jsonb,
  'schedule','{}'::jsonb,
  'settings',pg_catalog.jsonb_build_object(
   'title','OPTSCH HEADS-UP CUP',
   'format','Directe knock-out',
   'status','Inschrijving open',
   'registrationOpensAt',null,
   'registrationClosesAt',null,
   'buyInCents',1250,
   'fixedCostsCents',5650,
   'maxPlayers',32,
   'prizes',public.ohc_fixed_prize_config(),
   'roundDeadlines','{}'::jsonb,
   'roundWindows','[]'::jsonb,
   'resultText','{}'::jsonb
  )
 );
$function$
;
CREATE OR REPLACE FUNCTION public.ohc_fix_registration_deadline()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
BEGIN
 IF jsonb_typeof(NEW.state->'players')<>'array' OR jsonb_array_length(NEW.state->'players')>32 THEN RAISE EXCEPTION 'OHC: maximaal 32 deelnemers toegestaan'; END IF;
 IF (NEW.state#>>'{settings,registrationOpensAt}')::timestamptz >= (NEW.state#>>'{settings,registrationClosesAt}')::timestamptz THEN RAISE EXCEPTION 'De opening moet vóór de sluiting liggen'; END IF;
 RETURN NEW;
END $function$
;
REVOKE ALL ON FUNCTION public.optsch_cup_registration_period(text,timestamptz,integer,timestamptz) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.optsch_cup_registration_period(text,timestamptz,integer,timestamptz) TO authenticated;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA optsch_waitlist FROM PUBLIC,anon,authenticated;