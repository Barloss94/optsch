DO $test$
DECLARE manager uuid; sid uuid:=gen_random_uuid(); eid uuid:=gen_random_uuid(); r jsonb; k text:='cup:'||eid;
BEGIN
 SELECT id INTO STRICT manager FROM public.profiles WHERE role='admin' LIMIT 1;
 PERFORM set_config('request.jwt.claim.sub',manager::text,true);
 PERFORM set_config('request.jwt.claims',jsonb_build_object('sub',manager,'role','authenticated')::text,true);
 BEGIN
 INSERT INTO public.seasons(id,name,year,is_active) VALUES(sid,'Synthetic calendar',2097,false);
 INSERT INTO public.tournament_schedule(season_id,round_date,schedule_type) VALUES(sid,'2097-11-23 13:00:00+01','final_provisional');
 INSERT INTO public.supercup_editions(id,year,status,event_date,qualification_sources) VALUES(eid,2097,'gepland','2097-12-01',optsch_cup_dates.default_sources());
 r:=public.optsch_play_calendar('2097-11-01','supercup');
 IF NOT EXISTS(SELECT 1 FROM jsonb_array_elements(r->'entries') x WHERE x->>'id'=k AND x->>'date'='2097-11-30' AND x->>'status'='Voorgestelde datum' AND x->>'time' IS NULL) THEN RAISE EXCEPTION 'Proposal projection incorrect: %',r; END IF;
 UPDATE public.supercup_editions SET event_date='2097-12-02',date_confirmed_at=now(),start_time='20:15',date_selection_reason='common_availability' WHERE id=eid;
 IF EXISTS(SELECT 1 FROM jsonb_array_elements(public.optsch_play_calendar('2097-11-01','all')->'entries') x WHERE x->>'id'=k) THEN RAISE EXCEPTION 'Stale proposal remains';END IF;
 r:=public.optsch_play_calendar('2097-12-01','all');
 IF NOT EXISTS(SELECT 1 FROM jsonb_array_elements(r->'entries') x WHERE x->>'id'=k AND x->>'date'='2097-12-02' AND x->>'status'='Definitief' AND x->>'time'='20:15') THEN RAISE EXCEPTION 'Confirmed projection incorrect: %',r;END IF;
 RAISE EXCEPTION USING ERRCODE='P9999',MESSAGE='Rollback synthetic calendar';
 EXCEPTION WHEN SQLSTATE 'P9999' THEN NULL; END;
END $test$;
select (select count(*) from public.supercup_editions where year=2097) test_editions,(select count(*) from public.seasons where year=2097) test_seasons;