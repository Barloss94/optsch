BEGIN;
DO $$
DECLARE uid uuid; sid0 uuid; sid1 uuid; c uuid; season_id_test uuid; rid uuid; player_id_test uuid; person_id_test uuid; new_rank uuid; new_person uuid; new_uid uuid;
 choice text; label text; expected text; surname text; i int:=0; previous_count int; test_count int:=0; old_xp int; tx uuid;
BEGIN
 SELECT count(*) INTO previous_count FROM auth.users;
 INSERT INTO public.seasons(name,year,is_active) VALUES('Synthetic deletion verification',2097,false) RETURNING id INTO season_id_test;
 INSERT INTO public.rounds(season_id,round_number,player_count,double_points) VALUES(season_id_test,1,3,false) RETURNING id INTO rid;
 FOREACH choice IN ARRAY ARRAY['full','short','anonymous'] LOOP
  i:=i+1; surname:=(ARRAY['Proefalpha','Proefbeta','Proefgamma'])[i]; label:='Testverwijdering '||surname;
  uid:=gen_random_uuid(); sid0:=gen_random_uuid();sid1:=gen_random_uuid();
  INSERT INTO auth.users(id,email,raw_user_meta_data) VALUES(uid,'synthetic-deletion-'||uid||'@example.invalid',jsonb_build_object('first_name','Testverwijdering','last_name',surname,'optsch_terms_version','1.0','optsch_privacy_version','1.0'));
  INSERT INTO public.players(season_id,name,preferred_name) VALUES(season_id_test,label,label) RETURNING id INTO player_id_test;
  SELECT player_id INTO STRICT person_id_test FROM public.optsch_player_sources WHERE source='ranking' AND source_player_id=player_id_test;
  INSERT INTO public.optsch_account_players(user_id,player_id) VALUES(uid,person_id_test);
  UPDATE public.profiles SET role='player',player_id=player_id_test WHERE id=uid;
  INSERT INTO public.player_aliases(season_id,player_id,alias_name,source) VALUES(season_id_test,player_id_test,label||' alias','test');
  INSERT INTO public.round_results(season_id,round_id,round_number,position,player_id,player_name,points,prize) VALUES(season_id_test,rid,1,i,player_id_test,label,100-i,0);
  UPDATE public.seasons SET is_active=true,variable_rules='{"payments_enabled":true}' WHERE id=season_id_test;
  INSERT INTO public.payment_transactions(season_id,amount,payment_reference,source,status,paid_at) VALUES(season_id_test,7.50,label||' reference','manual','paid',now()) RETURNING id INTO tx;
  INSERT INTO public.round_payments(transaction_id,season_id,round_id,player_id,amount,status,paid_at) VALUES(tx,season_id_test,rid,player_id_test,7.50,'paid',now());
  UPDATE public.seasons SET is_active=false WHERE id=season_id_test;
  INSERT INTO optsch_identity_internal.name_preferences(user_id,choice) VALUES(uid,'full');
  expected:=CASE choice WHEN 'full' THEN label WHEN 'short' THEN optsch_identity_internal.short_display_name(label,'Testverwijdering') ELSE 'Anonieme speler' END;
  INSERT INTO auth.sessions(id,user_id,created_at,updated_at) VALUES(sid0,uid,clock_timestamp()-interval '10 minutes',clock_timestamp()-interval '10 minutes');
  PERFORM set_config('request.jwt.claim.sub',uid::text,true);
  PERFORM set_config('request.jwt.claims',jsonb_build_object('sub',uid,'session_id',sid0,'aal','aal1','amr',jsonb_build_array(jsonb_build_object('method','password','timestamp',floor(extract(epoch from clock_timestamp()-interval '10 minutes')))))::text,true);
  c:=public.optsch_begin_account_removal(choice);
  BEGIN
   PERFORM public.optsch_execute_account_removal(c,'VERWIJDER MIJN ACCOUNT',true);
   RAISE EXCEPTION 'Old session was accepted';
  EXCEPTION WHEN insufficient_privilege THEN test_count:=test_count+1; END;
  INSERT INTO auth.sessions(id,user_id,created_at,updated_at) VALUES(sid1,uid,clock_timestamp(),clock_timestamp());
  PERFORM set_config('request.jwt.claims',jsonb_build_object('sub',uid,'session_id',sid1,'aal','aal1','amr',jsonb_build_array(jsonb_build_object('method','password','timestamp',floor(extract(epoch from clock_timestamp())))))::text,true);
  BEGIN
   PERFORM public.optsch_execute_account_removal(c,'VERWIJDER MIJN ACCOUNT',false);
   RAISE EXCEPTION 'Missing acknowledgement was accepted';
  EXCEPTION WHEN insufficient_privilege THEN test_count:=test_count+1; END;
  IF NOT public.optsch_execute_account_removal(c,'VERWIJDER MIJN ACCOUNT',true) THEN RAISE EXCEPTION 'Removal returned false'; END IF;
  IF EXISTS(SELECT 1 FROM auth.users WHERE id=uid) OR EXISTS(SELECT 1 FROM auth.sessions WHERE user_id=uid)
   OR EXISTS(SELECT 1 FROM public.profiles WHERE id=uid) OR EXISTS(SELECT 1 FROM public.optsch_account_players WHERE user_id=uid)
   OR EXISTS(SELECT 1 FROM public.optsch_terms_acceptances WHERE user_id=uid) OR EXISTS(SELECT 1 FROM public.optsch_privacy_acknowledgements WHERE user_id=uid)
   OR EXISTS(SELECT 1 FROM optsch_identity_internal.name_preferences WHERE user_id=uid) OR EXISTS(SELECT 1 FROM public.player_aliases WHERE player_id=player_id_test)
  THEN RAISE EXCEPTION 'Account information remains'; END IF;
  IF NOT EXISTS(SELECT 1 FROM public.players WHERE id=player_id_test AND name=expected AND preferred_name=expected AND archived_after_account_removal AND NOT active)
   OR NOT EXISTS(SELECT 1 FROM public.optsch_players WHERE id=person_id_test AND display_name=expected AND archived_after_account_removal)
   OR NOT EXISTS(SELECT 1 FROM public.round_results WHERE player_id=player_id_test AND position=i AND points=100-i AND player_name=expected)
  THEN RAISE EXCEPTION 'Historical result or label incorrect'; END IF;
  IF NOT EXISTS(SELECT 1 FROM public.round_payments WHERE player_id=player_id_test AND amount=7.50 AND transaction_id IS NULL AND paid_at IS NULL)
   OR NOT EXISTS(SELECT 1 FROM public.payment_transactions WHERE id=tx AND amount=7.50 AND payment_reference IS NULL)
  THEN RAISE EXCEPTION 'Manual participation accounting was not detached'; END IF;
  test_count:=test_count+1;
  INSERT INTO public.players(season_id,name,preferred_name) VALUES(season_id_test,label,label) RETURNING id INTO new_rank;
  SELECT player_id INTO STRICT new_person FROM public.optsch_player_sources WHERE source='ranking' AND source_player_id=new_rank;
  IF new_person=person_id_test OR EXISTS(SELECT 1 FROM public.round_results WHERE player_id=new_rank) THEN RAISE EXCEPTION 'New registration inherited history'; END IF;
  new_uid:=gen_random_uuid();
  INSERT INTO auth.users(id,email,raw_user_meta_data) VALUES(new_uid,'synthetic-deletion-new-'||new_uid||'@example.invalid',jsonb_build_object('first_name','Testverwijdering','last_name',surname));
  BEGIN
   INSERT INTO public.optsch_account_players(user_id,player_id) VALUES(new_uid,person_id_test);
   RAISE EXCEPTION 'Archived account link was accepted';
  EXCEPTION WHEN insufficient_privilege THEN test_count:=test_count+1; END;
  INSERT INTO public.optsch_account_players(user_id,player_id) VALUES(new_uid,new_person);
  test_count:=test_count+1;
 END LOOP;
 IF (SELECT count(*) FROM auth.users)<>previous_count+3 THEN RAISE EXCEPTION 'Unexpected number of accounts during synthetic verification'; END IF;
 IF test_count<>15 THEN RAISE EXCEPTION 'Unexpected assertion count: %',test_count; END IF;
 RAISE NOTICE '15 synthetic assertions passed; rollback all fixture data';
END $$;
ROLLBACK;
SELECT '15 synthetic assertions passed; all fixture changes rolled back' AS result;
