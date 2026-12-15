DO $test$
DECLARE e uuid:=gen_random_uuid(); a uuid; b uuid; c uuid; v optsch_waitlist.entries; n integer;
BEGIN
 BEGIN
  INSERT INTO optsch_waitlist.settings(competition,edition_id) VALUES('ohc',e);
  INSERT INTO optsch_waitlist.entries(competition,edition_id,source_ref,registered_at) VALUES('ohc',e,'first','2026-12-01 12:00+01') RETURNING id INTO a;
  INSERT INTO optsch_waitlist.entries(competition,edition_id,source_ref,registered_at) VALUES('ohc',e,'second','2026-12-02 12:00+01') RETURNING id INTO b;
  INSERT INTO optsch_waitlist.entries(competition,edition_id,source_ref,registered_at) VALUES('ohc',e,'third','2026-12-03 12:00+01') RETURNING id INTO c;
  v:=optsch_waitlist.offer_next('ohc',e,'slot','2026-12-15 22:01+01');
  v:=optsch_waitlist.respond(a,false,true,'2026-12-16 10:03+01');
  IF v.status<>'declined' THEN RAISE EXCEPTION 'Decline failed'; END IF;
  SELECT * INTO v FROM optsch_waitlist.entries WHERE id=b;
  IF v.status<>'offered' OR v.deadline_at<>'2026-12-18 10:15+01'::timestamptz THEN RAISE EXCEPTION 'Rollover failed'; END IF;
  SELECT count(*) INTO n FROM optsch_waitlist.reminders_due('2026-12-17 22:14+01') WHERE id=b;
  IF n<>0 THEN RAISE EXCEPTION 'Reminder too early'; END IF;
  SELECT count(*) INTO n FROM optsch_waitlist.reminders_due('2026-12-17 22:15+01') WHERE id=b;
  IF n<>1 THEN RAISE EXCEPTION 'Reminder missing'; END IF;
  v:=optsch_waitlist.extend(b,'2026-12-18 12:01+01','2026-12-18 10:00+01');
  IF v.deadline_at<>'2026-12-18 12:15+01'::timestamptz THEN RAISE EXCEPTION 'Extension failed'; END IF;
  v:=optsch_waitlist.expire(b,true,'2026-12-18 12:15+01');
  IF v.status<>'expired' THEN RAISE EXCEPTION 'Expiry failed'; END IF;
  SELECT * INTO v FROM optsch_waitlist.entries WHERE id=c;
  IF v.status<>'offered' OR v.deadline_at<>'2026-12-20 12:15+01'::timestamptz THEN RAISE EXCEPTION 'Expiry rollover failed'; END IF;
  BEGIN
   PERFORM optsch_waitlist.respond(c,true,false,'2026-12-19 10:00+01');
   RAISE EXCEPTION 'Ineligible replacement must fail';
  EXCEPTION WHEN raise_exception THEN
   IF SQLERRM <> 'Deze plaats mag niet meer worden vervangen' THEN RAISE; END IF;
  END;
  v:=optsch_waitlist.respond(c,true,true,'2026-12-19 10:00+01');
  IF v.status<>'accepted' THEN RAISE EXCEPTION 'Acceptance failed'; END IF;
  RAISE EXCEPTION USING ERRCODE='P9999', MESSAGE='Rollback test fixture';
 EXCEPTION WHEN SQLSTATE 'P9999' THEN NULL;
 END;
END $test$;
select (select count(*) from optsch_waitlist.entries) as persisted_entries, (select count(*) from optsch_waitlist.settings) as persisted_settings, has_schema_privilege('authenticated','optsch_waitlist','USAGE') as authenticated_schema_access, has_schema_privilege('anon','optsch_waitlist','USAGE') as anonymous_schema_access;