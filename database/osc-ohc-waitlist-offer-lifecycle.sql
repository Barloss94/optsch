-- Internal offer lifecycle, shared by OHC and OSC.
-- The competition adapter must lock and validate the actual roster/draw in the
-- same transaction before calling these functions. Do not schedule until that
-- adapter is in place: a waitlist acceptance must never bypass the draw rules.
ALTER TABLE optsch_waitlist.entries ADD COLUMN payload jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(payload)='object');
ALTER TABLE optsch_waitlist.entries ADD COLUMN account_id uuid REFERENCES auth.users(id) ON DELETE SET NULL;
CREATE UNIQUE INDEX optsch_waitlist_account_once ON optsch_waitlist.entries(competition,edition_id,account_id) WHERE account_id IS NOT NULL AND status IN ('waiting','offered','accepted');

CREATE FUNCTION optsch_waitlist.respond(p_id uuid,p_accept boolean,p_slot_still_eligible boolean,p_now timestamptz DEFAULT clock_timestamp())
RETURNS optsch_waitlist.entries LANGUAGE plpgsql SET search_path=''
AS $$ DECLARE e optsch_waitlist.entries;
BEGIN
 IF p_accept IS NULL OR p_slot_still_eligible IS NULL THEN RAISE EXCEPTION 'Ongeldige reactie'; END IF;
 SELECT * INTO STRICT e FROM optsch_waitlist.entries WHERE id=p_id;
 PERFORM 1 FROM optsch_waitlist.settings WHERE competition=e.competition AND edition_id=e.edition_id FOR UPDATE;
 SELECT * INTO STRICT e FROM optsch_waitlist.entries WHERE id=p_id FOR UPDATE;
 IF e.status<>'offered' THEN RAISE EXCEPTION 'Dit aanbod is niet meer beschikbaar'; END IF;
 IF p_now>=e.deadline_at THEN RAISE EXCEPTION 'De reactietermijn is verlopen'; END IF;
 IF p_accept AND NOT p_slot_still_eligible THEN RAISE EXCEPTION 'Deze plaats mag niet meer worden vervangen'; END IF;
 UPDATE optsch_waitlist.entries SET status=CASE WHEN p_accept THEN 'accepted' ELSE 'declined' END,responded_at=p_now WHERE id=p_id RETURNING * INTO e;
 IF NOT p_accept AND p_slot_still_eligible THEN PERFORM optsch_waitlist.offer_next(e.competition,e.edition_id,e.replacement_ref,p_now); END IF;
 RETURN e;
END $$;

CREATE FUNCTION optsch_waitlist.expire(p_id uuid,p_slot_still_eligible boolean,p_now timestamptz DEFAULT clock_timestamp())
RETURNS optsch_waitlist.entries LANGUAGE plpgsql SET search_path=''
AS $$ DECLARE e optsch_waitlist.entries;
BEGIN
 SELECT * INTO STRICT e FROM optsch_waitlist.entries WHERE id=p_id;
 PERFORM 1 FROM optsch_waitlist.settings WHERE competition=e.competition AND edition_id=e.edition_id FOR UPDATE;
 SELECT * INTO STRICT e FROM optsch_waitlist.entries WHERE id=p_id FOR UPDATE;
 IF e.status<>'offered' OR p_now<e.deadline_at THEN RETURN e; END IF;
 UPDATE optsch_waitlist.entries SET status='expired',responded_at=p_now WHERE id=p_id RETURNING * INTO e;
 IF p_slot_still_eligible IS TRUE THEN PERFORM optsch_waitlist.offer_next(e.competition,e.edition_id,e.replacement_ref,p_now); END IF;
 RETURN e;
END $$;

CREATE FUNCTION optsch_waitlist.extend(p_id uuid,p_new_deadline timestamptz,p_now timestamptz DEFAULT clock_timestamp())
RETURNS optsch_waitlist.entries LANGUAGE plpgsql SET search_path=''
AS $$ DECLARE e optsch_waitlist.entries; rounded timestamptz;
BEGIN
 SELECT * INTO STRICT e FROM optsch_waitlist.entries WHERE id=p_id;
 PERFORM 1 FROM optsch_waitlist.settings WHERE competition=e.competition AND edition_id=e.edition_id FOR UPDATE;
 SELECT * INTO STRICT e FROM optsch_waitlist.entries WHERE id=p_id FOR UPDATE;
 IF e.status<>'offered' OR p_now>=e.deadline_at THEN RAISE EXCEPTION 'Dit aanbod kan niet meer worden verlengd'; END IF;
 rounded:=optsch_waitlist.response_deadline(p_new_deadline,0);
 IF rounded IS NULL OR rounded<=e.deadline_at THEN RAISE EXCEPTION 'Kies een latere deadline'; END IF;
 UPDATE optsch_waitlist.entries SET deadline_at=rounded,reminder_sent_at=NULL WHERE id=p_id RETURNING * INTO e;
 RETURN e;
END $$;

CREATE FUNCTION optsch_waitlist.reminders_due(p_now timestamptz DEFAULT clock_timestamp())
RETURNS SETOF optsch_waitlist.entries LANGUAGE sql STABLE SET search_path=''
AS $$ SELECT * FROM optsch_waitlist.entries WHERE status='offered' AND reminder_sent_at IS NULL AND p_now>=deadline_at-interval '12 hours' AND p_now<deadline_at ORDER BY deadline_at,id $$;

REVOKE ALL ON ALL FUNCTIONS IN SCHEMA optsch_waitlist FROM PUBLIC, anon, authenticated;
REVOKE ALL ON ALL TABLES IN SCHEMA optsch_waitlist FROM PUBLIC, anon, authenticated;
