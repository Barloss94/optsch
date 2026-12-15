
DO $test$
DECLARE manager uuid; sid uuid:=gen_random_uuid(); c jsonb; o public.ohc_events; blank jsonb; tag text:='Synthetic registration period '||gen_random_uuid()::text; t timestamptz:=clock_timestamp(); comp text;
BEGIN
 BEGIN
 SELECT id INTO STRICT manager FROM public.profiles WHERE role='admin' LIMIT 1;
 PERFORM set_config('request.jwt.claim.sub',manager::text,true);
 PERFORM set_config('request.jwt.claims',jsonb_build_object('sub',manager,'role','authenticated')::text,true);
 IF EXISTS(SELECT 1 FROM osc.seasons WHERE status='actief') THEN RAISE EXCEPTION 'Active OSC exists; synthetic test aborted'; END IF;
 INSERT INTO osc.seasons(id,naam,status,jaar,inschrijving_deadline,max_spelers) VALUES(sid,tag,'actief',2099,t+interval '2 days',10);
 SELECT * INTO STRICT o FROM public.ohc_events WHERE slug='2026';
 blank:=public.ohc_blank_state();
 UPDATE public.ohc_events SET state=blank,version=version+1 WHERE id=o.id;
 UPDATE public.ohc_public_events SET state=public.ohc_sanitize_state(blank) WHERE event_id=o.id;
 FOREACH comp IN ARRAY ARRAY['osc','ohc'] LOOP
  PERFORM public.optsch_cup_registration_period(comp,t+interval '2 days',10,t+interval '1 day');
  c:=public.optsch_cup_registration_state(comp);
  IF (c->>'open')::boolean IS DISTINCT FROM false OR (c->>'window_enabled')::boolean IS DISTINCT FROM true OR (c->>'opens_at')::timestamptz IS DISTINCT FROM t+interval '1 day' THEN RAISE EXCEPTION '% future opening failed: %',comp,c; END IF;
  BEGIN PERFORM public.optsch_cup_register(comp,'{}',tag||comp); RAISE EXCEPTION 'Unexpected registration success';
  EXCEPTION WHEN raise_exception THEN IF SQLERRM<>'De inschrijving is gesloten' THEN RAISE; END IF; END;
  BEGIN PERFORM public.optsch_cup_registration_period(comp,t+interval '1 day',10,t+interval '2 days'); RAISE EXCEPTION 'Unexpected invalid window success';
  EXCEPTION WHEN raise_exception THEN IF SQLERRM<>'De opening moet vóór de sluiting liggen' THEN RAISE; END IF; END;
  PERFORM public.optsch_cup_registration_period(comp,t+interval '2 days',10,t-interval '1 hour');
  c:=public.optsch_cup_registration_state(comp);
  IF (c->>'open')::boolean IS DISTINCT FROM true THEN RAISE EXCEPTION '% open period failed',comp; END IF;
  IF (public.optsch_cup_register(comp,'{}',tag||comp)->>'status') IS DISTINCT FROM 'accepted' THEN RAISE EXCEPTION '% open registration failed',comp; END IF;
  PERFORM public.optsch_cup_registration_period(comp,t-interval '1 minute',10,t-interval '1 hour');
  c:=public.optsch_cup_registration_state(comp);
  IF (c->>'open')::boolean IS DISTINCT FROM false THEN RAISE EXCEPTION '% closed period failed',comp; END IF;
  BEGIN PERFORM public.optsch_cup_register(comp,'{}',tag||comp||' closed'); RAISE EXCEPTION 'Unexpected registration success';
  EXCEPTION WHEN raise_exception THEN IF SQLERRM<>'De inschrijving is gesloten' THEN RAISE; END IF; END;
  PERFORM public.optsch_cup_registration_period(comp,t+interval '2 days',10,NULL);
  IF (public.optsch_cup_registration_state(comp)->>'open')::boolean IS DISTINCT FROM true THEN RAISE EXCEPTION '% legacy immediate opening failed',comp; END IF;
 END LOOP;
 RAISE EXCEPTION USING ERRCODE='P9999',MESSAGE='Rollback all synthetic records';
 EXCEPTION WHEN SQLSTATE 'P9999' THEN NULL;
 END;
END $test$;
select (select count(*) from optsch_waitlist.entries) entries,(select count(*) from osc.seasons where jaar=2099) synthetic_seasons,(select jsonb_array_length(state->'players') from public.ohc_events where slug='2026') current_ohc_players,has_function_privilege('anon','public.optsch_cup_registration_period(text,timestamptz,integer,timestamptz)','EXECUTE') anon_period;
