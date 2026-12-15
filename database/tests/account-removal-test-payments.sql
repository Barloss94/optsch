-- Rollback-only integration check. Run in an isolated database without an active Ranking season.
-- No existing player, season or transaction is used as a fixture.
BEGIN;
DO $$
DECLARE
 uid uuid; sid0 uuid; sid1 uuid; c uuid; season_id_test uuid; rid uuid;
 player_id_test uuid; person_id_test uuid; other_id uuid; tx uuid; manual_tx uuid; second_round uuid;
 choice text:='anonymous'; surname text:='Betaalproef'; label text:='Testverwijdering Betaalproef'; i int:=1;
BEGIN
 INSERT INTO public.seasons(name,year,is_active,variable_rules)
 VALUES('Synthetic payment removal',2098,true,'{"payments_enabled":true}') RETURNING id INTO season_id_test;
 INSERT INTO public.rounds(season_id,round_number,player_count,double_points) VALUES(season_id_test,1,2,false) RETURNING id INTO rid;
 INSERT INTO public.rounds(season_id,round_number,player_count,double_points) VALUES(season_id_test,2,2,false) RETURNING id INTO second_round;
 uid:=gen_random_uuid(); sid0:=gen_random_uuid();sid1:=gen_random_uuid();
 INSERT INTO auth.users(id,email,raw_user_meta_data) VALUES(uid,'synthetic-deletion-'||uid||'@example.invalid',jsonb_build_object('first_name','Testverwijdering','last_name',surname,'optsch_terms_version','1.0','optsch_privacy_version','1.0'));
 INSERT INTO public.players(season_id,name,preferred_name) VALUES(season_id_test,label,label) RETURNING id INTO player_id_test;
 SELECT player_id INTO STRICT person_id_test FROM public.optsch_player_sources WHERE source='ranking' AND source_player_id=player_id_test;
 INSERT INTO public.optsch_account_players(user_id,player_id) VALUES(uid,person_id_test);
 UPDATE public.profiles SET role='player',player_id=player_id_test WHERE id=uid;
 INSERT INTO public.round_results(season_id,round_id,round_number,position,player_id,player_name,points,prize) VALUES(season_id_test,rid,1,i,player_id_test,label,100-i,0);
 INSERT INTO optsch_identity_internal.name_preferences(user_id,choice) VALUES(uid,'full');
 INSERT INTO auth.sessions(id,user_id,created_at,updated_at) VALUES(sid0,uid,clock_timestamp()-interval '10 minutes',clock_timestamp()-interval '10 minutes');
 PERFORM set_config('request.jwt.claim.sub',uid::text,true);
 PERFORM set_config('request.jwt.claims',jsonb_build_object('sub',uid,'session_id',sid0,'aal','aal1','amr',jsonb_build_array(jsonb_build_object('method','password','timestamp',floor(extract(epoch from clock_timestamp()-interval '10 minutes')))))::text,true);
 c:=public.optsch_begin_account_removal(choice);
 INSERT INTO auth.sessions(id,user_id,created_at,updated_at) VALUES(sid1,uid,clock_timestamp(),clock_timestamp());
 PERFORM set_config('request.jwt.claims',jsonb_build_object('sub',uid,'session_id',sid1,'aal','aal1','amr',jsonb_build_array(jsonb_build_object('method','password','timestamp',floor(extract(epoch from clock_timestamp())))))::text,true);

 INSERT INTO public.players(season_id,name,preferred_name) VALUES(season_id_test,'Other fixture','Other fixture') RETURNING id INTO other_id;
 INSERT INTO public.payment_transactions(season_id,amount,payment_reference,bunq_payment_id,source,status)
 VALUES(season_id_test,7.50,'sample reference','synthetic-bank-id','bunq','paid') RETURNING id INTO tx;
 INSERT INTO public.payment_transactions(season_id,amount,payment_reference,source,status)
 VALUES(season_id_test,7.50,'sample cash','manual','paid') RETURNING id INTO manual_tx;
 INSERT INTO public.round_payments(transaction_id,season_id,round_id,player_id,amount,status) VALUES
 (tx,season_id_test,rid,player_id_test,7.50,'paid'),
 (manual_tx,season_id_test,second_round,player_id_test,7.50,'paid');
 UPDATE public.seasons SET is_active=false WHERE id=season_id_test;
 -- A disabled system by itself must never classify new bank activity as a test.
 BEGIN
  PERFORM public.optsch_execute_account_removal(c,'VERWIJDER MIJN ACCOUNT',true);
  RAISE EXCEPTION 'Unmarked bank transaction was accepted';
 EXCEPTION WHEN raise_exception THEN
  IF position('betaalregistratie' in SQLERRM)=0 THEN RAISE; END IF;
 END;
 INSERT INTO optsch_identity_internal.ranking_test_transactions(transaction_id) VALUES(tx);
 -- Roll back each negative fixture before continuing.
 BEGIN
  UPDATE public.seasons SET is_active=true WHERE id=season_id_test;
  INSERT INTO public.round_payments(transaction_id,season_id,round_id,player_id,amount,status)
  VALUES(tx,season_id_test,rid,other_id,7.50,'paid');
  UPDATE public.seasons SET is_active=false WHERE id=season_id_test;
  PERFORM public.optsch_execute_account_removal(c,'VERWIJDER MIJN ACCOUNT',true);
  RAISE EXCEPTION 'Shared payment was accepted';
 EXCEPTION WHEN raise_exception THEN
  IF position('betaalregistratie' in SQLERRM)=0 THEN RAISE; END IF;
 END;
 BEGIN
  UPDATE public.seasons SET is_active=true WHERE id=season_id_test;
  UPDATE public.round_payments SET status='pending' WHERE transaction_id=tx;
  UPDATE public.seasons SET is_active=false WHERE id=season_id_test;
  PERFORM public.optsch_execute_account_removal(c,'VERWIJDER MIJN ACCOUNT',true);
  RAISE EXCEPTION 'Unsettled payment was accepted';
 EXCEPTION WHEN raise_exception THEN
  IF position('betaalregistratie' in SQLERRM)=0 THEN RAISE; END IF;
 END;
 BEGIN
  UPDATE public.payment_transactions SET amount=1 WHERE id=tx;
  RAISE EXCEPTION 'Payment writes enabled';
 EXCEPTION WHEN raise_exception THEN
  IF position('uitgeschakeld' in SQLERRM)=0 THEN RAISE; END IF;
 END;
 IF NOT EXISTS(SELECT 1 FROM public.payment_transactions WHERE id=tx AND bunq_payment_id='synthetic-bank-id'
  AND payment_reference='sample reference') THEN RAISE EXCEPTION 'Premature redaction'; END IF;
 IF NOT public.optsch_execute_account_removal(c,'VERWIJDER MIJN ACCOUNT',true)
  THEN RAISE EXCEPTION 'Removal failed'; END IF;
 IF EXISTS(SELECT 1 FROM auth.users WHERE id=uid)
  OR (SELECT count(*) FROM public.payment_transactions WHERE id IN (tx,manual_tx) AND amount=7.50 AND status='paid'
   AND payment_reference IS NULL AND bunq_payment_id IS NULL)<>2
  OR (SELECT count(*) FROM public.round_payments WHERE player_id=player_id_test AND amount=7.50 AND status='paid'
   AND transaction_id IS NULL AND paid_at IS NULL)<>2
  OR NOT EXISTS(SELECT 1 FROM public.round_results WHERE player_id=player_id_test AND points=99 AND player_name='Anonieme speler')
  OR public.optsch_ranking_payments_enabled(season_id_test)
  THEN RAISE EXCEPTION 'Unexpected outcome after payment unlink'; END IF;
END $$;
ROLLBACK;
SELECT 'Payment removal assertions passed, rolled back' AS result;
