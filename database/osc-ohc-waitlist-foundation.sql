-- Shared waitlist primitives for OSC and OHC. No existing participants are changed.
-- Integration with the respective draw and registration flows is deliberately separate.
CREATE SCHEMA IF NOT EXISTS optsch_waitlist;
REVOKE ALL ON SCHEMA optsch_waitlist FROM PUBLIC, anon, authenticated;
CREATE TABLE optsch_waitlist.settings (
 competition text NOT NULL CHECK (competition IN ('osc','ohc')),
 edition_id uuid NOT NULL,
 participant_limit integer CHECK (participant_limit > 0),
 response_hours integer NOT NULL DEFAULT 48 CHECK (response_hours BETWEEN 1 AND 720),
 PRIMARY KEY (competition, edition_id)
);
CREATE TABLE optsch_waitlist.entries (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 competition text NOT NULL,
 edition_id uuid NOT NULL,
 source_ref text NOT NULL CHECK (length(btrim(source_ref)) > 0),
 registered_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 status text NOT NULL DEFAULT 'waiting' CHECK (status IN ('waiting','offered','accepted','declined','expired','withdrawn')),
 offered_at timestamptz,
 deadline_at timestamptz,
 responded_at timestamptz,
 replacement_ref text,
 reminder_sent_at timestamptz,
 FOREIGN KEY (competition,edition_id) REFERENCES optsch_waitlist.settings(competition,edition_id),
 UNIQUE (competition,edition_id,source_ref),
 CHECK ((offered_at IS NULL AND deadline_at IS NULL) OR (offered_at IS NOT NULL AND deadline_at >= offered_at)),
 CHECK (status <> 'offered' OR (deadline_at IS NOT NULL AND replacement_ref IS NOT NULL))
);
CREATE INDEX optsch_waitlist_fifo ON optsch_waitlist.entries(competition,edition_id,registered_at,id) WHERE status='waiting';
CREATE UNIQUE INDEX optsch_waitlist_one_offer_per_slot ON optsch_waitlist.entries(competition,edition_id,replacement_ref) WHERE status='offered';
CREATE INDEX optsch_waitlist_deadline ON optsch_waitlist.entries(deadline_at) WHERE status='offered';
ALTER TABLE optsch_waitlist.settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE optsch_waitlist.entries ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON ALL TABLES IN SCHEMA optsch_waitlist FROM PUBLIC, anon, authenticated;
CREATE FUNCTION optsch_waitlist.response_deadline(p_offered_at timestamptz, p_hours integer DEFAULT 48)
RETURNS timestamptz LANGUAGE sql IMMUTABLE STRICT SET search_path=''
AS $$ SELECT to_timestamp(ceil((extract(epoch FROM p_offered_at) + p_hours::bigint * 3600) / 900) * 900) $$;
CREATE FUNCTION optsch_waitlist.keep_registration_order()
RETURNS trigger LANGUAGE plpgsql SET search_path=''
AS $$ BEGIN
 IF NEW.registered_at IS DISTINCT FROM OLD.registered_at OR NEW.competition IS DISTINCT FROM OLD.competition OR NEW.edition_id IS DISTINCT FROM OLD.edition_id OR NEW.source_ref IS DISTINCT FROM OLD.source_ref THEN
  RAISE EXCEPTION 'De oorspronkelijke inschrijving en inschrijftijd mogen niet worden gewijzigd';
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER keep_registration_order BEFORE UPDATE ON optsch_waitlist.entries FOR EACH ROW EXECUTE FUNCTION optsch_waitlist.keep_registration_order();
-- Internal atomic selection. The caller must first validate that the slot can legally be replaced.
-- Serialise offers within an edition, including the empty-queue case.
CREATE FUNCTION optsch_waitlist.offer_next(p_competition text,p_edition uuid,p_replacement_ref text,p_now timestamptz DEFAULT clock_timestamp())
RETURNS optsch_waitlist.entries LANGUAGE plpgsql SET search_path=''
AS $$ DECLARE hours integer; candidate optsch_waitlist.entries;
BEGIN
 SELECT response_hours INTO STRICT hours FROM optsch_waitlist.settings WHERE competition=p_competition AND edition_id=p_edition FOR UPDATE;
 IF p_replacement_ref IS NULL OR btrim(p_replacement_ref)='' THEN RAISE EXCEPTION 'Ontbrekende vervangingsplaats'; END IF;
 SELECT * INTO candidate FROM optsch_waitlist.entries WHERE competition=p_competition AND edition_id=p_edition AND replacement_ref=p_replacement_ref AND status='offered';
 IF FOUND THEN RETURN candidate; END IF;
 SELECT * INTO candidate FROM optsch_waitlist.entries WHERE competition=p_competition AND edition_id=p_edition AND status='waiting' ORDER BY registered_at,id LIMIT 1 FOR UPDATE;
 IF NOT FOUND THEN RETURN NULL; END IF;
 UPDATE optsch_waitlist.entries SET status='offered',offered_at=p_now,deadline_at=optsch_waitlist.response_deadline(p_now,hours),replacement_ref=p_replacement_ref WHERE id=candidate.id RETURNING * INTO candidate;
 RETURN candidate;
END $$;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA optsch_waitlist FROM PUBLIC, anon, authenticated;
-- Check rounding and exact quarter boundaries without touching competition data.
DO $$ BEGIN
 IF optsch_waitlist.response_deadline('2026-12-15 22:01:00+01'::timestamptz,48) <> '2026-12-17 22:15:00+01'::timestamptz
 OR optsch_waitlist.response_deadline('2026-12-15 22:15:00+01'::timestamptz,48) <> '2026-12-17 22:15:00+01'::timestamptz
 OR optsch_waitlist.response_deadline('2026-12-15 22:15:01+01'::timestamptz,48) <> '2026-12-17 22:30:00+01'::timestamptz THEN
 RAISE EXCEPTION 'Waitlist deadline rounding failed'; END IF;
END $$;
