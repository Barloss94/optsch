
DO $test$
DECLARE manager uuid; sid uuid:=gen_random_uuid(); rid uuid:=gen_random_uuid(); sn uuid:=gen_random_uuid(); a jsonb; b jsonb; c jsonb; e optsch_waitlist.entries; tag text:='Synthetic OSC bye test '||gen_random_uuid()::text; top1 uuid; top2 uuid;
BEGIN
 BEGIN
 SELECT id INTO STRICT manager FROM public.profiles WHERE role='admin' LIMIT 1;
 PERFORM set_config('request.jwt.claim.sub',manager::text,true);
 PERFORM set_config('request.jwt.claims',jsonb_build_object('sub',manager,'role','authenticated')::text,true);
 IF EXISTS(SELECT 1 FROM osc.seasons WHERE status='actief') THEN RAISE EXCEPTION 'An active OSC exists; synthetic test aborted'; END IF;
 SELECT ps.player_id INTO STRICT top1 FROM public.finale_qualifications fq JOIN public.seasons s ON s.id=fq.season_id JOIN public.optsch_player_sources ps ON ps.source='ranking' AND ps.source_player_id=fq.player_id WHERE s.year=2026 AND fq.rank_position=1;
 SELECT ps.player_id INTO STRICT top2 FROM public.finale_qualifications fq JOIN public.seasons s ON s.id=fq.season_id JOIN public.optsch_player_sources ps ON ps.source='ranking' AND ps.source_player_id=fq.player_id WHERE s.year=2026 AND fq.rank_position=2;
 INSERT INTO osc.seasons(id,naam,status,jaar,inschrijving_deadline,max_spelers) VALUES(sid,tag,'actief',2027,clock_timestamp()+interval '1 day',2);
 a:=public.optsch_cup_register('osc','{}',tag||' A');
 b:=public.optsch_cup_register('osc','{}',tag||' B');
 c:=public.optsch_cup_register('osc','{}',tag||' C');
 UPDATE public.optsch_player_sources SET player_id=top1 WHERE source='osc' AND source_player_id=(a->>'id')::uuid;
 IF NOT EXISTS(SELECT 1 FROM optsch_waitlist.osc_annual_byes(sid) b WHERE b.player_id=(a->>'id')::uuid) THEN RAISE EXCEPTION 'Test bye not found'; END IF;
 INSERT INTO osc.rounds(id,season_id,ronde_type,status,sort_order) VALUES(rid,sid,'voorronde','actief',1);
 INSERT INTO osc.sngs(id,season_id,round_id,ronde_type,naam,datum,status,locked) VALUES(sn,sid,rid,'voorronde',tag,clock_timestamp()+interval '3 days','gepland',false);
 INSERT INTO osc.sng_players(sng_id,player_id,season_id,round_id,status) VALUES(sn,(b->>'id')::uuid,sid,rid,'ingedeeld');
 PERFORM public.optsch_cup_withdraw('osc',a->>'id');
 SELECT * INTO STRICT e FROM optsch_waitlist.entries WHERE id=(c->>'id')::uuid;
 IF e.status<>'offered' THEN RAISE EXCEPTION 'OSC bye offer failed: %',e.status; END IF;
 PERFORM public.optsch_cup_respond(e.id,true);
 IF NOT EXISTS(SELECT 1 FROM osc.sng_players WHERE sng_id=sn AND player_id=e.id) THEN RAISE EXCEPTION 'OSC bye replacement must play qualifier'; END IF;
 UPDATE public.optsch_player_sources SET player_id=top2 WHERE source='osc' AND source_player_id=e.id;
 IF EXISTS(SELECT 1 FROM optsch_waitlist.osc_annual_byes(sid) b WHERE b.player_id=e.id) THEN RAISE EXCEPTION 'OSC replacement must not receive bye'; END IF;
 RAISE EXCEPTION USING ERRCODE='P9999',MESSAGE='Rollback all synthetic records';
 EXCEPTION WHEN SQLSTATE 'P9999' THEN NULL;
 END;
END $test$;
select (select count(*) from optsch_waitlist.entries) entries,(select count(*) from osc.seasons where jaar=2027 and status='actief') active_osc_2027;
