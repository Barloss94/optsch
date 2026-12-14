\set ON_ERROR_STOP on
BEGIN;
DO $$
DECLARE s uuid; e uuid; o uuid; sn uuid; p uuid; rid uuid; i int; j int; a uuid[]:='{}'; n int; picks jsonb; draw text[]; draw2 text[]; src jsonb:='[{"key":"ranking","label":"Rankingseizoen"},{"key":"osc","label":"OSC"},{"key":"ranking_period_1","label":"Rankingperiode 1"},{"key":"ranking_period_2","label":"Rankingperiode 2"},{"key":"ranking_period_3","label":"Rankingperiode 3"},{"key":"ranking_period_4","label":"Rankingperiode 4"},{"key":"ranking_finale","label":"Rankingfinale"}]';
BEGIN
 INSERT INTO public.seasons(name,year,is_active,best_results_count,variable_rules) VALUES('Synthetic test',2027,true,24,'{"regulation_version":2027,"periods":[{"best":6,"rounds":[1,2,3,4,5,6,7,8]},{"best":6,"rounds":[9,10,11,12,13,14,15,16]},{"best":6,"rounds":[17,18,19,22,23,24,25,26]},{"best":6,"rounds":[27,28,29,30,31,32,33,34]}]}') RETURNING id INTO s;
 FOR i IN 1..50 LOOP
  INSERT INTO public.players(season_id,name) VALUES(s,'Test '||i) RETURNING id INTO p;
  a:=array_append(a,p);
  INSERT INTO public.optsch_players(id,display_name) VALUES(p,'Test '||i);
  INSERT INTO public.optsch_player_sources(source,source_player_id,player_id,match_method) VALUES('ranking',p,p,'test'),('osc',p,p,'test');
 END LOOP;
 FOR i IN 1..34 LOOP
  INSERT INTO public.rounds(season_id,round_number,player_count,double_points) VALUES(s,i,50,i IN(8,16,26,34)) RETURNING id INTO rid;
  INSERT INTO public.tournament_schedule(season_id,round_number,round_id,round_date) VALUES(s,i,rid,'2027-02-08'::date+i);
  FOR j IN 1..50 LOOP
   INSERT INTO public.round_results(season_id,round_id,round_number,position,player_id) VALUES(s,rid,i,j,a[j]);
  END LOOP;
 END LOOP;
 INSERT INTO public.tournament_schedule(season_id,schedule_type,round_date) VALUES(s,'final_provisional','2027-11-27');
 n:=public.snapshot_finale_qualifications_if_ready(s);
 IF n<>32 THEN RAISE EXCEPTION 'expected 32 finalists+reserves, got %',n;END IF;
 IF (SELECT count(*) FROM public.finale_qualifications WHERE season_id=s AND qualification_type='finalist')<>27 THEN RAISE EXCEPTION 'finalists';END IF;
 IF (SELECT titles FROM optsch_season_internal.rule2027_standings WHERE season_id=s AND scope=0 AND player_id=a[1])<>4 THEN RAISE EXCEPTION 'period titles';END IF;
 IF (SELECT points FROM optsch_season_internal.rule2027_standings WHERE season_id=s AND scope=0 AND player_id=a[1])<>1820 THEN RAISE EXCEPTION 'best 24 scoring';END IF;
 draw:=optsch_season_internal.rule2027_draw(s,'test','fixed',ARRAY['a','b','c','d']);
 draw2:=optsch_season_internal.rule2027_draw(s,'test','fixed',ARRAY['a','b','c','d']);
 IF draw IS DISTINCT FROM draw2 OR (SELECT count(DISTINCT x) FROM unnest(draw) x)<>4 THEN RAISE EXCEPTION 'persistent draw';END IF;
 FOR i IN 20..25 LOOP INSERT INTO public.declined_finalists(season_id,player_id,player_name) VALUES(s,a[i],'Test');END LOOP;
 IF (SELECT count(*) FROM public.finale_current_finalists(s,NULL))<>26 THEN RAISE EXCEPTION 'reserve exhaustion';END IF;
 INSERT INTO public.final_results(season_id,position,player_id) SELECT s,row_number() OVER(ORDER BY rank_position),player_id FROM public.finale_current_finalists(s,NULL);
 INSERT INTO osc.seasons(naam,jaar) VALUES('Test',2027) RETURNING id INTO o;
 INSERT INTO osc.sngs(round_id,naam,season_id,ronde_type,status) VALUES(gen_random_uuid(),'Test final',o,'finale','afgerond') RETURNING id INTO sn;
 INSERT INTO osc.sng_players(sng_id,player_id,eindpositie) VALUES(sn,a[1],1),(sn,a[2],2);
 PERFORM optsch_cup_dates.validate_sources(src);
 INSERT INTO public.supercup_editions(year,qualification_sources) VALUES(2027,src) RETURNING id INTO e;
 IF NOT optsch_cup_dates.rule2027_ready(e) THEN RAISE EXCEPTION 'cup readiness';END IF;
 PERFORM optsch_cup_dates.sync_qualifiers(e);
 IF NOT optsch_cup_dates.rule2027_finalized(e) THEN RAISE EXCEPTION 'cup not finalized';END IF;
 IF (SELECT count(*) FROM public.supercup_qualifiers WHERE edition_id=e)<>2 THEN RAISE EXCEPTION '2-stop';END IF;
 IF NOT EXISTS(SELECT 1 FROM public.supercup_qualifiers WHERE edition_id=e AND qualification='ranking_finale' AND player_id=a[1]) THEN RAISE EXCEPTION 'finale retains ticket';END IF;
 PERFORM public.optsch_supercup_withdraw_2027(e,a[2]);
 PERFORM optsch_cup_dates.sync_qualifiers(e);
 IF (SELECT count(*) FROM public.supercup_qualifiers WHERE edition_id=e)<>1 THEN RAISE EXCEPTION 'withdrawal must not reassign';END IF;
 RAISE NOTICE 'All database integration assertions passed';
END $$;
ROLLBACK;
