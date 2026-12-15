-- Payment recording stays disabled. Allow only the privacy minimisation step of the
-- verified self-removal transaction on archived rows, never new payment activity.
CREATE OR REPLACE FUNCTION public.optsch_guard_disabled_ranking_payments() RETURNS trigger
LANGUAGE plpgsql SET search_path='' AS $$
BEGIN
 IF public.optsch_ranking_payments_enabled(NEW.season_id) THEN RETURN NEW; END IF;
 IF TG_OP='UPDATE' AND current_user='postgres' AND auth.uid() IS NOT NULL AND EXISTS(
  SELECT 1 FROM optsch_identity_internal.account_removal_requests r WHERE r.user_id=auth.uid() AND r.state='challenge'
 ) THEN
  IF TG_TABLE_NAME='round_payments' THEN
   IF (to_jsonb(NEW)-'transaction_id'-'paid_at')=(to_jsonb(OLD)-'transaction_id'-'paid_at')
    AND NEW.transaction_id IS NULL AND NEW.paid_at IS NULL
    AND EXISTS(SELECT 1 FROM public.players p JOIN public.optsch_player_sources s ON s.source='ranking' AND s.source_player_id=p.id
     JOIN public.optsch_account_players a ON a.player_id=s.player_id WHERE p.id=OLD.player_id AND p.archived_after_account_removal AND a.user_id=auth.uid())
   THEN RETURN NEW; END IF;
  ELSIF TG_TABLE_NAME='payment_transactions' THEN
   IF OLD.source='manual' AND NEW.payment_reference IS NULL AND (to_jsonb(NEW)-'payment_reference')=(to_jsonb(OLD)-'payment_reference')
   AND EXISTS(SELECT 1 FROM public.round_payments rp WHERE rp.transaction_id=OLD.id)
   AND NOT EXISTS(SELECT 1 FROM public.round_payments rp WHERE rp.transaction_id=OLD.id AND NOT EXISTS(
    SELECT 1 FROM public.players p JOIN public.optsch_player_sources s ON s.source='ranking' AND s.source_player_id=p.id
     JOIN public.optsch_account_players a ON a.player_id=s.player_id WHERE p.id=rp.player_id AND p.archived_after_account_removal AND a.user_id=auth.uid()))
   THEN RETURN NEW; END IF;
  END IF;
 END IF;
 RAISE EXCEPTION 'Het betalingssysteem is uitgeschakeld voor dit seizoen';
END $$;
