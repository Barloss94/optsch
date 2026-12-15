-- DISPOSABLE TEST DATABASE ONLY. No production schemas or records are used.
\set ON_ERROR_STOP on
BEGIN;
CREATE SCHEMA auth;
CREATE SCHEMA optsch_identity_internal;
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('test.account_uid',true),'')::uuid $$;
CREATE FUNCTION public.optsch_ranking_payments_enabled(uuid) RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT false $$;
CREATE TABLE optsch_identity_internal.account_removal_requests(user_id uuid,state text);
CREATE TABLE public.players(id uuid PRIMARY KEY,archived_after_account_removal boolean);
CREATE TABLE public.optsch_player_sources(source text,source_player_id uuid,player_id uuid);
CREATE TABLE public.optsch_account_players(user_id uuid,player_id uuid);
CREATE TABLE public.payment_transactions(id uuid PRIMARY KEY,season_id uuid,source text,payment_reference text,amount numeric,paid_at timestamptz);
CREATE TABLE public.round_payments(id uuid PRIMARY KEY,season_id uuid,player_id uuid,transaction_id uuid,paid_at timestamptz,amount numeric,status text);
CREATE TABLE public.payments(id uuid PRIMARY KEY,season_id uuid,amount numeric);
INSERT INTO public.players VALUES('10000000-0000-0000-0000-000000000001',true),('10000000-0000-0000-0000-000000000002',true);
INSERT INTO public.optsch_player_sources VALUES('ranking','10000000-0000-0000-0000-000000000001','20000000-0000-0000-0000-000000000001'),('ranking','10000000-0000-0000-0000-000000000002','20000000-0000-0000-0000-000000000002');
INSERT INTO public.optsch_account_players VALUES('30000000-0000-0000-0000-000000000001','20000000-0000-0000-0000-000000000001'),('30000000-0000-0000-0000-000000000002','20000000-0000-0000-0000-000000000002');
INSERT INTO optsch_identity_internal.account_removal_requests VALUES('30000000-0000-0000-0000-000000000001','challenge');
INSERT INTO public.payment_transactions VALUES
('40000000-0000-0000-0000-000000000001','50000000-0000-0000-0000-000000000001','manual','private reference',7.50,now()),
('40000000-0000-0000-0000-000000000002','50000000-0000-0000-0000-000000000001','manual','other reference',7.50,now()),
('40000000-0000-0000-0000-000000000003','50000000-0000-0000-0000-000000000001','bunq','bank reference',7.50,now());
INSERT INTO public.round_payments VALUES
(gen_random_uuid(),'50000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000001','40000000-0000-0000-0000-000000000001',now(),7.50,'paid'),
(gen_random_uuid(),'50000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000002','40000000-0000-0000-0000-000000000002',now(),7.50,'paid'),
(gen_random_uuid(),'50000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000001','40000000-0000-0000-0000-000000000003',now(),7.50,'paid');
\ir ../account-removal-payment-minimisation.sql
CREATE TRIGGER guard_tx BEFORE INSERT OR UPDATE ON public.payment_transactions FOR EACH ROW EXECUTE FUNCTION public.optsch_guard_disabled_ranking_payments();
CREATE TRIGGER guard_rp BEFORE INSERT OR UPDATE ON public.round_payments FOR EACH ROW EXECUTE FUNCTION public.optsch_guard_disabled_ranking_payments();
CREATE TRIGGER guard_p BEFORE INSERT OR UPDATE ON public.payments FOR EACH ROW EXECUTE FUNCTION public.optsch_guard_disabled_ranking_payments();
SELECT set_config('test.account_uid','30000000-0000-0000-0000-000000000001',true);
DO $$
BEGIN
 UPDATE public.payment_transactions SET payment_reference=NULL WHERE id='40000000-0000-0000-0000-000000000001';
 UPDATE public.round_payments SET transaction_id=NULL,paid_at=NULL WHERE transaction_id='40000000-0000-0000-0000-000000000001';
 IF NOT EXISTS(SELECT 1 FROM public.payment_transactions WHERE id='40000000-0000-0000-0000-000000000001' AND amount=7.50 AND payment_reference IS NULL)
 OR NOT EXISTS(SELECT 1 FROM public.round_payments WHERE player_id='10000000-0000-0000-0000-000000000001' AND amount=7.50 AND status='paid' AND paid_at IS NULL AND transaction_id IS NULL) THEN RAISE EXCEPTION 'Privacy cleanup failed';END IF;
 BEGIN
  UPDATE public.payment_transactions SET payment_reference=NULL WHERE id='40000000-0000-0000-0000-000000000002';
  RAISE EXCEPTION 'Unexpected success for another player';
 EXCEPTION WHEN raise_exception THEN IF SQLERRM<>'Het betalingssysteem is uitgeschakeld voor dit seizoen' THEN RAISE;END IF;END;
 BEGIN
  UPDATE public.payment_transactions SET payment_reference=NULL WHERE id='40000000-0000-0000-0000-000000000003';
  RAISE EXCEPTION 'Unexpected bank transaction change';
 EXCEPTION WHEN raise_exception THEN IF SQLERRM<>'Het betalingssysteem is uitgeschakeld voor dit seizoen' THEN RAISE;END IF;END;
 BEGIN
  UPDATE public.round_payments SET amount=1 WHERE player_id='10000000-0000-0000-0000-000000000001';
  RAISE EXCEPTION 'Unexpected payment amount change';
 EXCEPTION WHEN raise_exception THEN IF SQLERRM<>'Het betalingssysteem is uitgeschakeld voor dit seizoen' THEN RAISE;END IF;END;
 BEGIN
  INSERT INTO public.payments VALUES(gen_random_uuid(),'50000000-0000-0000-0000-000000000001',1);
  RAISE EXCEPTION 'Unexpected new payment';
 EXCEPTION WHEN raise_exception THEN IF SQLERRM<>'Het betalingssysteem is uitgeschakeld voor dit seizoen' THEN RAISE;END IF;END;
 RAISE NOTICE 'Privacy cleanup allowed; other account, bank transaction, amount and new payment blocked';
END $$;
ROLLBACK;
