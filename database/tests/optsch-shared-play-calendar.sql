DO $test$
DECLARE manager uuid; member uuid; r jsonb; sid uuid:=gen_random_uuid(); rd uuid;
BEGIN
 SELECT id INTO STRICT manager FROM public.profiles WHERE role='admin' LIMIT 1;
 PERFORM set_config('request.jwt.claim.sub',manager::text,true);
 PERFORM set_config('request.jwt.claims',jsonb_build_object('sub',manager,'role','authenticated')::text,true);
 r:=public.optsch_play_calendar('2026-12-01','all');
 IF jsonb_typeof(r->'entries')<>'array' OR NOT EXISTS(SELECT 1 FROM jsonb_array_elements(r->'entries') x WHERE x->>'competition'='ohc') THEN RAISE EXCEPTION 'Missing current OHC schedule';END IF;
 IF EXISTS(SELECT 1 FROM jsonb_array_elements(public.optsch_play_calendar('2026-12-01','ohc')->'entries') x WHERE x->>'competition'<>'ohc') THEN RAISE EXCEPTION 'Competition filter failed';END IF;
 SELECT id INTO member FROM public.profiles WHERE role='player' AND NOT EXISTS(SELECT 1 FROM public.optsch_module_managers m WHERE m.user_id=profiles.id AND m.module='cashgame') LIMIT 1;
 IF member IS NOT NULL THEN
 PERFORM set_config('request.jwt.claim.sub',member::text,true);
 PERFORM set_config('request.jwt.claims',jsonb_build_object('sub',member,'role','authenticated')::text,true);
 IF (public.optsch_play_calendar('2026-12-01','all')->>'cashgame')::boolean OR EXISTS(SELECT 1 FROM jsonb_array_elements(public.optsch_play_calendar('2026-12-01','all')->'entries') x WHERE x->>'competition'='cashgame') THEN RAISE EXCEPTION 'C-game privacy failed'; END IF;
 BEGIN PERFORM public.optsch_play_calendar('2026-12-01','cashgame');RAISE EXCEPTION 'Unauthorized C-game request accepted';EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 END IF;
 PERFORM set_config('request.jwt.claim.sub',manager::text,true);
 PERFORM set_config('request.jwt.claims',jsonb_build_object('sub',manager,'role','authenticated')::text,true);
 BEGIN
 INSERT INTO osc.seasons(id,naam,status,jaar,inschrijving_deadline,instellingen_json) VALUES(sid,'Calendar synthetic test','actief',2098,now()-interval '1 day','{"qualification_reservations":[{"date":"2098-03-04","source":"cycle"},{"date":"2098-03-10","source":"extra"}],"speeldata":{"ronde1":["2098-03-04","2098-03-10"]}}');
 r:=public.optsch_play_calendar('2098-03-01','osc');
 IF (SELECT count(*) FROM jsonb_array_elements(r->'entries') x WHERE x->>'status'='Gereserveerd')<>2 THEN RAISE EXCEPTION 'Reservations missing';END IF;
 SELECT id INTO rd FROM osc.rounds WHERE season_id=sid AND ronde_type='voorronde' LIMIT 1;
 IF rd IS NULL THEN INSERT INTO osc.rounds(season_id,ronde_type,sort_order) VALUES(sid,'voorronde',1) RETURNING id INTO rd;END IF;
 INSERT INTO osc.sngs(season_id,round_id,ronde_type,naam,datum,status,locked) VALUES(sid,rd,'voorronde','Kwalificatie SNG 1','2098-03-04T20:00:00+01','gepland',true);
 r:=public.optsch_play_calendar('2098-03-01','osc');
 IF NOT EXISTS(SELECT 1 FROM jsonb_array_elements(r->'entries') x WHERE x->>'date'='2098-03-10' AND x->>'status'='Vervallen door indeling') OR NOT EXISTS(SELECT 1 FROM jsonb_array_elements(r->'entries') x WHERE x->>'date'='2098-03-04' AND x->>'status'='Definitief') THEN RAISE EXCEPTION 'Canceled date not retained: %',r; END IF;
 RAISE EXCEPTION USING ERRCODE='P9999',MESSAGE='Rollback synthetic calendar';
 EXCEPTION WHEN SQLSTATE 'P9999' THEN NULL;END;
END $test$;
select has_function_privilege('anon','public.optsch_play_calendar(date,text)','EXECUTE') anon_access,(select count(*) from osc.seasons where jaar=2098) test_seasons;