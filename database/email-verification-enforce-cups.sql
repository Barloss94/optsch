CREATE SCHEMA optsch_action_guard;
REVOKE ALL ON SCHEMA optsch_action_guard FROM PUBLIC,anon,authenticated;
GRANT USAGE ON SCHEMA optsch_action_guard TO authenticated;
CREATE FUNCTION optsch_action_guard.require_action(p_action text,p_target jsonb DEFAULT '{}'::jsonb) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 PERFORM optsch_email_security.require_action(p_action,p_target);
END $$;
REVOKE ALL ON FUNCTION optsch_action_guard.require_action(text,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION optsch_action_guard.require_action(text,jsonb) TO authenticated;
CREATE OR REPLACE FUNCTION public.ohc_archive_and_start_new(p_event_id uuid, p_expected_version integer, p_archive_title text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare
 v_current public.ohc_events%rowtype;
 v_archive_id uuid;
 v_archive_time timestamptz;
 v_title text;
 v_version integer;
begin
 PERFORM optsch_action_guard.require_action('ohc_archive_and_start_new',jsonb_build_object('p_event_id',p_event_id,'p_expected_version',p_expected_version,'p_archive_title',p_archive_title));
 if auth.uid() is null or not public.ohc_is_admin() then
   raise exception 'Geen OHC-beheerrechten' using errcode='42501';
 end if;
 select * into v_current from public.ohc_events
 where id=p_event_id and version=p_expected_version for update;
 if not found then
   raise exception 'OHC_CONFLICT: het toernooi is intussen gewijzigd. Vernieuw eerst de pagina.' using errcode='40001';
 end if;
 if coalesce(pg_catalog.jsonb_array_length(v_current.state->'players'),0)=0
    and coalesce(pg_catalog.jsonb_array_length(v_current.state->'draw'),0)=0 then
   raise exception 'Een leeg toernooi hoeft niet gearchiveerd te worden.' using errcode='22023';
 end if;
 v_title:=coalesce(
   nullif(pg_catalog.btrim(p_archive_title),''),
   nullif(v_current.state#>>'{settings,title}',''),
   'OPTSCH HEADS-UP CUP'
 );
 if pg_catalog.length(v_title)>100 then
   raise exception 'De archiefnaam is maximaal 100 tekens lang.' using errcode='22023';
 end if;
 insert into public.ohc_archives(source_event_id,source_slug,title,source_version,state,archived_by)
 values(v_current.id,v_current.slug,v_title,v_current.version,v_current.state,auth.uid())
 returning id,archived_at into v_archive_id,v_archive_time;
 insert into public.ohc_archive_public(id,title,archived_at,state)
 values(v_archive_id,v_title,v_archive_time,public.ohc_sanitize_state(v_current.state));
 update public.ohc_events
 set state=public.ohc_blank_state(),version=version+1,updated_at=now()
 where id=v_current.id
 returning version into v_version;
 update public.ohc_public_events
 set state=public.ohc_sanitize_state(public.ohc_blank_state()),updated_at=now()
 where event_id=v_current.id;
 if not found then raise exception 'OHC-publicatie ontbreekt' using errcode='P0001'; end if;
 return pg_catalog.jsonb_build_object(
   'archive_id',v_archive_id,'version',v_version,'title',v_title
 );
end;
$function$;
CREATE OR REPLACE FUNCTION public.ohc_reset_current(p_event_id uuid, p_expected_version integer)
 RETURNS integer
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare v_version integer;
begin
 PERFORM optsch_action_guard.require_action('ohc_reset_current',jsonb_build_object('p_event_id',p_event_id,'p_expected_version',p_expected_version));
 if auth.uid() is null or not public.ohc_is_admin() then
   raise exception 'Geen OHC-beheerrechten' using errcode='42501';
 end if;
 update public.ohc_events
 set state=public.ohc_blank_state(),version=version+1,updated_at=now()
 where id=p_event_id and version=p_expected_version
 returning version into v_version;
 if v_version is null then
   raise exception 'OHC_CONFLICT: het toernooi is intussen gewijzigd. Vernieuw eerst de pagina.' using errcode='40001';
 end if;
 update public.ohc_public_events
 set state=public.ohc_sanitize_state(public.ohc_blank_state()),updated_at=now()
 where event_id=p_event_id;
 if not found then raise exception 'OHC-publicatie ontbreekt' using errcode='P0001'; end if;
 return v_version;
end;
$function$;
CREATE OR REPLACE FUNCTION public.ohc_save_state(p_event_id uuid, p_expected_version integer, p_state jsonb)
 RETURNS integer
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare v_version integer; v_saved_state jsonb; v_previous jsonb;
begin
 if auth.uid() is null or not public.ohc_is_admin() then
   raise exception 'Geen OHC-beheerrechten' using errcode='42501';
 end if;


 perform public.ohc_validate_state(p_state);
 SELECT e.state INTO v_previous FROM public.ohc_events e WHERE e.id=p_event_id AND e.version=p_expected_version FOR UPDATE;
 IF FOUND THEN
 IF (coalesce(jsonb_array_length(v_previous->'players'),0)>0 OR coalesce(jsonb_array_length(v_previous->'draw'),0)>0)
 AND coalesce(jsonb_array_length(p_state->'players'),0)=0 AND coalesce(jsonb_array_length(p_state->'draw'),0)=0
 THEN RAISE EXCEPTION 'Gebruik de afzonderlijk beveiligde reset- of archieffunctie.' USING ERRCODE='42501'; END IF;
 IF ((v_previous->'settings')-ARRAY['resultText','roundDeadlines','status']) IS DISTINCT FROM ((p_state->'settings')-ARRAY['resultText','roundDeadlines','status'])
 OR EXISTS(SELECT 1 FROM jsonb_each(coalesce(v_previous->'results','{}'::jsonb)) r WHERE r.value IS DISTINCT FROM (p_state->'results'->r.key))
 OR EXISTS(SELECT 1 FROM jsonb_each(coalesce(v_previous->'schedule','{}'::jsonb)) r WHERE r.value IS DISTINCT FROM (p_state->'schedule'->r.key))
 THEN PERFORM optsch_action_guard.require_action('correct_results');
 ELSE PERFORM optsch_action_guard.require_action('new_results'); END IF;
 END IF;
 
 IF EXISTS(SELECT 1 FROM public.ohc_events e WHERE e.id=p_event_id AND e.version=p_expected_version
   AND (jsonb_array_length(e.state->'players')>0 OR jsonb_array_length(e.state->'draw')>0)
   AND (coalesce(e.state#>>'{settings,buyInCents}','1250')::integer<>coalesce(p_state#>>'{settings,buyInCents}','1250')::integer))
 THEN RAISE EXCEPTION 'De buy-in staat vast zodra deelnemers geregistreerd zijn of de loting is uitgevoerd'; END IF;
 
 update public.ohc_events
 set state=p_state,version=version+1,updated_at=now()
 where id=p_event_id and version=p_expected_version
 returning version,state into v_version,v_saved_state;
 if v_version is null then
   raise exception 'OHC_CONFLICT: er is al een nieuwere versie. Vernieuw de gegevens.' using errcode='40001';
 end if;
 update public.ohc_public_events
 set state=public.ohc_sanitize_state(v_saved_state),updated_at=now()
 where event_id=p_event_id;
 if not found then raise exception 'OHC-publicatie ontbreekt' using errcode='P0001'; end if;
 return v_version;
end;
$function$;
CREATE OR REPLACE FUNCTION public.optsch_save_competition_season_draft(p_year integer, p_competition text, p_revision integer, p_settings jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE v public.optsch_joint_season_plans%rowtype; merged jsonb; amount numeric; d date;
BEGIN
 PERFORM optsch_email_security.require_action('change_rules');
 IF p_competition NOT IN ('ranking','osc','supercup') OR NOT public.optsch_is_module_manager(p_competition) THEN RAISE EXCEPTION 'Geen competitiebeheerrechten' USING ERRCODE='42501';END IF;
 IF jsonb_typeof(p_settings) IS DISTINCT FROM 'object' THEN RAISE EXCEPTION 'Ongeldige instellingen';END IF;
 PERFORM pg_advisory_xact_lock(hashtext('optsch-joint:'||p_year));
 SELECT * INTO v FROM public.optsch_joint_season_plans WHERE year=p_year FOR UPDATE;
 IF v.id IS NULL OR v.status<>'concept' THEN RAISE EXCEPTION 'Geen open conceptseizoen';END IF;
 IF v.revision IS DISTINCT FROM p_revision THEN RAISE EXCEPTION 'Concept inmiddels gewijzigd. Vernieuw eerst.' USING ERRCODE='40001';END IF;
 IF p_competition='ranking' THEN
  IF EXISTS(SELECT 1 FROM jsonb_object_keys(p_settings) k WHERE k NOT IN ('payments_enabled','supercup_contribution','supercup_period_contribution','supercup_shipping_cost','period_champion_prize','season_podium_prizes','buy_in','best_results_count','copy_players','final_pot_contribution','round_count','cycle_days','double_every','max_finalists','max_waitlist','base_final_stack','total_final_stack','bonus_points','special_multiplier','host_fees','host_fee_thresholds','team_fee','paid_percentage','max_paid_places','payout_1','payout_2','payout_3','payout_4','payout_5','payout_6','periods','direct_period_finalists','summer_before_name','summer_after_name','summer_before_format','summer_after_format','summer_before_double','summer_after_double','custom_final_payout','final_payout_percentages')) THEN RAISE EXCEPTION 'Onbekende Rankinginstelling';END IF;
 ELSIF p_competition='osc' THEN
  IF EXISTS(SELECT 1 FROM jsonb_object_keys(p_settings) k WHERE k NOT IN ('buy_in','qualifiers','max_players','costs','supercup_contribution','registration_opens_at','registration_closes_at','round_pot_percentages','preliminary_payout_percentages','voorronde_payout_percentages','kwartfinale_payout_percentages','halve_finale_payout_percentages','final_payout_percentages')) THEN RAISE EXCEPTION 'Onbekende OSC-instelling';END IF;
 ELSE
  IF EXISTS(SELECT 1 FROM jsonb_object_keys(p_settings) k WHERE k NOT IN ('event_date','qualification_sources','first_prize','second_prize')) THEN RAISE EXCEPTION 'Onbekende Supercupinstelling';END IF;
 END IF;

 IF p_competition='ranking' AND p_settings?'payments_enabled' AND p_settings->'payments_enabled' IS DISTINCT FROM coalesce(v.settings#>'{ranking,payments_enabled}','false'::jsonb) AND NOT EXISTS(SELECT 1 FROM public.profiles WHERE id=auth.uid() AND role='admin') THEN RAISE EXCEPTION 'Alleen de hoofdbeheerder mag het betalingssysteem wijzigen' USING ERRCODE='42501';END IF;
 merged:=coalesce(v.settings->p_competition,'{}'::jsonb)||p_settings;
 IF p_competition IN ('ranking','osc') THEN
  amount:=(merged->>'buy_in')::numeric;IF amount IS NULL OR amount<=0 OR amount>1000 THEN RAISE EXCEPTION 'Ongeldige buy-in';END IF;
 END IF;
 IF p_competition='ranking' THEN
  amount:=coalesce((merged->>'final_pot_contribution')::numeric,2.50);
  IF amount<0 OR amount>=(merged->>'buy_in')::numeric OR mod(amount*100,25)<>0 OR mod((merged->>'buy_in')::numeric*100,25)<>0 THEN RAISE EXCEPTION 'De finalepotbijdrage moet lager zijn dan de buy-in; gebruik stappen van €0,25';END IF;
  amount:=(merged->>'best_results_count')::numeric;IF amount IS NULL OR amount<1 OR amount>coalesce((merged->>'round_count')::int,34) OR amount<>trunc(amount) THEN RAISE EXCEPTION 'Kies 1–34 meetellende resultaten';END IF;
  IF jsonb_typeof(merged->'copy_players') IS DISTINCT FROM 'boolean' THEN RAISE EXCEPTION 'Ongeldige keuze spelers meenemen';END IF;
 ELSIF p_competition='osc' THEN
  PERFORM optsch_season_internal.osc_registration_local_time(merged->>'registration_opens_at');
  PERFORM optsch_season_internal.osc_registration_local_time(merged->>'registration_closes_at');
  IF optsch_season_internal.osc_registration_local_time(merged->>'registration_opens_at')>=optsch_season_internal.osc_registration_local_time(merged->>'registration_closes_at') THEN RAISE EXCEPTION 'De opening moet vóór de sluiting liggen'; END IF;
  amount:=(merged->>'qualifiers')::numeric;IF amount IS NULL OR amount<4 OR amount>7 OR amount<>trunc(amount) THEN RAISE EXCEPTION 'Kies 4–7 kwalificatie-SNG’s';END IF;
  amount:=(merged->>'max_players')::numeric;IF amount IS NULL OR amount<9 OR amount>100 OR amount<>trunc(amount) THEN RAISE EXCEPTION 'Kies 9–100 deelnemers';END IF;
  amount:=coalesce((merged->>'costs')::numeric,0);IF amount<0 OR amount>10000 THEN RAISE EXCEPTION 'Ongeldige kosten';END IF;
 ELSE
  IF coalesce(p_settings->>'event_date','')<>'' THEN RAISE EXCEPTION 'De Supercupdatum wordt automatisch bepaald via beschikbaarheid';END IF;
  merged:=merged||jsonb_build_object('event_date','');
  d:=nullif(merged->>'event_date','')::date;
  IF d IS NOT NULL AND d<=(SELECT max((x->>'date')::date) FROM jsonb_array_elements(v.calendar) x WHERE x->>'type'='ranking_final') THEN RAISE EXCEPTION 'Supercup moet na de Rankingfinale vallen';END IF;
 END IF;
 IF p_competition='ranking' THEN merged:=(merged-'double_every')||jsonb_build_object('special_multiplier',2);END IF; PERFORM optsch_season_internal.validate_variable_rules(p_competition,merged); IF v.settings->p_competition IS DISTINCT FROM merged THEN
  UPDATE public.optsch_joint_season_plans SET settings=jsonb_set(settings,ARRAY[p_competition],merged,true),revision=revision+1,updated_at=now() WHERE id=v.id RETURNING * INTO v;
 END IF;
 RETURN jsonb_build_object('year',v.year,'revision',v.revision,'settings',v.settings->p_competition,'calendar_needs_review',(p_competition='ranking' AND (p_settings ? 'round_count' OR p_settings ? 'cycle_days' OR p_settings ? 'periods' OR p_settings ? 'summer_before_format' OR p_settings ? 'summer_after_format' OR p_settings ? 'summer_before_name' OR p_settings ? 'summer_after_name' OR p_settings ? 'summer_before_double' OR p_settings ? 'summer_after_double')) OR p_competition='osc' AND (SELECT count(*) FROM jsonb_array_elements(v.calendar) x WHERE x->>'type'='osc_qual')<>coalesce((merged->>'qualifiers')::int,0));
END $function$;
CREATE OR REPLACE FUNCTION public.optsch_supercup_reschedule(p_edition_id uuid, p_date date, p_reason text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE e public.supercup_editions%rowtype; today date:=(now() AT TIME ZONE 'Europe/Amsterdam')::date; r text:=btrim(coalesce(p_reason,''));
BEGIN
 PERFORM optsch_email_security.require_action('change_final_calendar');
 IF auth.uid() IS NULL OR NOT public.optsch_is_module_manager('supercup') THEN RAISE EXCEPTION 'Geen Supercup-beheerrechten' USING ERRCODE='42501';END IF;
 SELECT * INTO e FROM public.supercup_editions WHERE id=p_edition_id FOR UPDATE;
 IF e.id IS NULL OR e.archived_at IS NOT NULL OR e.status='afgerond' OR e.date_confirmed_at IS NULL THEN RAISE EXCEPTION 'Alleen een vastgestelde speeldatum van een lopende editie kan worden verplaatst';END IF;
 IF p_date IS NULL OR p_date<today OR p_date<=optsch_cup_dates.finale_date(e.id) THEN RAISE EXCEPTION 'Kies een toekomstige datum na de Rankingfinale';END IF;
 IF length(r)<5 OR length(r)>500 THEN RAISE EXCEPTION 'Vermeld het verzoek van de spelers (5–500 tekens)';END IF;
 IF p_date=e.event_date THEN RETURN public.optsch_supercup_date_state(e.id);END IF;
 INSERT INTO optsch_cup_dates.date_changes(edition_id,old_date,new_date,reason,changed_by) VALUES(e.id,e.event_date,p_date,r,auth.uid());
 UPDATE public.supercup_editions SET event_date=p_date,date_confirmed_at=clock_timestamp(),date_selection_reason='rescheduled_by_manager',updated_at=now() WHERE id=e.id;
 RETURN public.optsch_supercup_date_state(e.id);
END $function$;
CREATE OR REPLACE FUNCTION public.optsch_supercup_save_extra_results(p_edition_id uuid, p_key text, p_players uuid[])
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE e public.supercup_editions%rowtype;
BEGIN
 PERFORM optsch_email_security.require_action('change_qualification');
 IF NOT public.optsch_is_module_manager('supercup') THEN RAISE EXCEPTION 'Geen Supercupbeheerrechten' USING ERRCODE='42501';END IF;
 SELECT * INTO e FROM public.supercup_editions WHERE id=p_edition_id FOR UPDATE;
 IF e.id IS NULL OR e.archived_at IS NOT NULL OR e.status='afgerond' OR e.date_confirmed_at IS NOT NULL THEN RAISE EXCEPTION 'Deelnemerslijst is gesloten';END IF;
 IF optsch_cup_dates.is_2027(e.id) AND optsch_cup_dates.rule2027_finalized(e.id) THEN RAISE EXCEPTION 'De kwalificaties zijn definitief'; END IF;
 IF p_key !~ '^extra_' OR NOT EXISTS(SELECT 1 FROM jsonb_array_elements(e.qualification_sources) x WHERE x->>'key'=p_key) THEN RAISE EXCEPTION 'Geen aangesloten extra competitie';END IF;
 IF p_players IS NULL OR cardinality(p_players) NOT BETWEEN 1 AND 1000 OR (SELECT count(DISTINCT x) FROM unnest(p_players) x)<>cardinality(p_players) OR EXISTS(SELECT 1 FROM unnest(p_players) x WHERE NOT EXISTS(SELECT 1 FROM public.optsch_players p WHERE p.id=x)) THEN RAISE EXCEPTION 'Vul een unieke, geordende einduitslag in';END IF;
 DELETE FROM optsch_cup_dates.extra_results WHERE edition_id=e.id AND competition_key=p_key;
 INSERT INTO optsch_cup_dates.extra_results(edition_id,competition_key,player_id,position) SELECT e.id,p_key,x,ord FROM unnest(p_players) WITH ORDINALITY t(x,ord);
 PERFORM optsch_cup_dates.sync_qualifiers(e.id);
 PERFORM optsch_cup_dates.resolve(e.id);
 PERFORM optsch_cup_dates.notify_open(e.id);
END $function$;
CREATE OR REPLACE FUNCTION public.supercup_save_results(p_edition_id uuid, p_results jsonb)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE e public.supercup_editions%rowtype; n int;
BEGIN
 IF NOT public.optsch_is_module_manager('supercup') THEN RAISE EXCEPTION 'Geen Supercupbeheerrechten' USING ERRCODE='42501';END IF;
 SELECT * INTO e FROM public.supercup_editions WHERE id=p_edition_id FOR UPDATE;
 IF e.id IS NULL THEN RAISE EXCEPTION 'Editie niet gevonden';END IF;
 IF EXISTS(SELECT 1 FROM public.supercup_qualifiers WHERE edition_id=e.id AND finish_position IS NOT NULL) THEN
 PERFORM optsch_email_security.require_action('correct_results');
 ELSE PERFORM optsch_email_security.require_action('new_results'); END IF;
 IF optsch_cup_dates.is_2027(e.id) THEN IF NOT optsch_cup_dates.rule2027_finalized(e.id) THEN RAISE EXCEPTION 'De kwalificaties zijn nog niet definitief';END IF;SELECT count(*) INTO n FROM public.supercup_qualifiers WHERE edition_id=e.id;IF n=0 THEN RAISE EXCEPTION 'Geen deelnemers';END IF; ELSE n:=jsonb_array_length(e.qualification_sources);END IF;
 IF jsonb_typeof(p_results) IS DISTINCT FROM 'array' OR jsonb_array_length(p_results)<>n THEN RAISE EXCEPTION 'Vul alle % eindposities in',n;END IF;
 IF (SELECT count(DISTINCT player_id) FROM public.supercup_qualifiers WHERE edition_id=e.id)<>n THEN RAISE EXCEPTION 'Nog niet alle deelnemers zijn gekwalificeerd';END IF;
 IF EXISTS(SELECT 1 FROM jsonb_array_elements(p_results) x WHERE coalesce(x->>'position','') !~ '^[0-9]{1,2}$' OR coalesce((x->>'position')::int,0) NOT BETWEEN 1 AND n)
 OR (SELECT count(DISTINCT (x->>'position')::int) FROM jsonb_array_elements(p_results) x)<>n
 OR (SELECT count(DISTINCT x->>'id') FROM jsonb_array_elements(p_results) x)<>n
 OR (SELECT count(*) FROM public.supercup_qualifiers q JOIN jsonb_array_elements(p_results) x ON x->>'id'=q.id::text WHERE q.edition_id=e.id)<>n THEN RAISE EXCEPTION 'Ongeldige deelnemers of dubbele eindposities';END IF;
 UPDATE public.supercup_qualifiers q SET finish_position=(x->>'position')::smallint FROM jsonb_array_elements(p_results) x WHERE q.edition_id=e.id AND q.id::text=x->>'id';
 UPDATE public.supercup_editions SET status='afgerond',updated_at=now() WHERE id=e.id;
END $function$;
