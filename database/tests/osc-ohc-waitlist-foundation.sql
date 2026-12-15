DO $test$
DECLARE e uuid:=gen_random_uuid(); a uuid; b uuid; chosen optsch_waitlist.entries;
BEGIN
 BEGIN
  INSERT INTO optsch_waitlist.settings(competition,edition_id) VALUES('osc',e),('ohc',e);
  INSERT INTO optsch_waitlist.entries(competition,edition_id,source_ref,registered_at) VALUES('osc',e,'first','2026-12-01 12:00+01') RETURNING id INTO a;
  INSERT INTO optsch_waitlist.entries(competition,edition_id,source_ref,registered_at) VALUES('osc',e,'second','2026-12-02 12:00+01') RETURNING id INTO b;
  INSERT INTO optsch_waitlist.entries(competition,edition_id,source_ref,registered_at) VALUES('ohc',e,'other','2026-11-01 12:00+01');
  chosen:=optsch_waitlist.offer_next('osc',e,'slot1','2026-12-15 22:01+01');
  IF chosen.id IS DISTINCT FROM a OR chosen.deadline_at IS DISTINCT FROM '2026-12-17 22:15+01'::timestamptz THEN RAISE EXCEPTION 'FIFO/deadline test failed'; END IF;
  chosen:=optsch_waitlist.offer_next('osc',e,'slot1','2026-12-15 23:00+01');
  IF chosen.id IS DISTINCT FROM a THEN RAISE EXCEPTION 'Duplicate offer test failed'; END IF;
  chosen:=optsch_waitlist.offer_next('osc',e,'slot2','2026-12-15 23:00+01');
  IF chosen.id IS DISTINCT FROM b THEN RAISE EXCEPTION 'Second offer test failed'; END IF;
  chosen:=optsch_waitlist.offer_next('ohc',e,'slot1','2026-12-15 23:00+01');
  IF chosen.source_ref IS DISTINCT FROM 'other' THEN RAISE EXCEPTION 'Competition isolation test failed'; END IF;
  BEGIN
   UPDATE optsch_waitlist.entries SET registered_at=clock_timestamp() WHERE id=a;
   RAISE EXCEPTION 'Mutation should be blocked';
  EXCEPTION WHEN raise_exception THEN
   IF SQLERRM <> 'De oorspronkelijke inschrijving en inschrijftijd mogen niet worden gewijzigd' THEN RAISE; END IF;
  END;
  RAISE EXCEPTION USING ERRCODE='P9999', MESSAGE='Rollback test fixture';
 EXCEPTION WHEN SQLSTATE 'P9999' THEN NULL;
 END;
END $test$;
select (select count(*) from optsch_waitlist.entries) as persisted_entries, (select count(*) from optsch_waitlist.settings) as persisted_settings, has_schema_privilege('authenticated','optsch_waitlist','USAGE') as authenticated_schema_access, has_schema_privilege('anon','optsch_waitlist','USAGE') as anonymous_schema_access;