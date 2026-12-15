-- Fixed season awards and the editable nine-place finale distribution.
-- Trophies, plates and their actual costs are entered separately in final_expenses.
CREATE OR REPLACE FUNCTION optsch_season_internal.validate_variable_rules(p_module text, cfg jsonb)
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
DECLARE n numeric; k text; a jsonb; total numeric;
BEGIN
 IF p_module='ranking' THEN
  IF cfg?'period_champion_prize' AND (jsonb_typeof(cfg->'period_champion_prize') IS DISTINCT FROM 'number' OR (cfg->>'period_champion_prize')::numeric NOT BETWEEN 0 AND 10000 OR mod((cfg->>'period_champion_prize')::numeric*100,1)<>0) THEN RAISE EXCEPTION 'Ongeldige periodekampioensprijs'; END IF;
  IF cfg?'season_podium_prizes' THEN
   IF jsonb_typeof(cfg->'season_podium_prizes') IS DISTINCT FROM 'array' OR jsonb_array_length(cfg->'season_podium_prizes')<>3 OR EXISTS(SELECT 1 FROM jsonb_array_elements(cfg->'season_podium_prizes') x WHERE jsonb_typeof(x) IS DISTINCT FROM 'number' OR x::text::numeric NOT BETWEEN 0 AND 10000 OR mod(x::text::numeric*100,1)<>0) THEN RAISE EXCEPTION 'Ongeldige Rankingklassementprijzen'; END IF;
  END IF;
  IF cfg?'custom_final_payout' AND jsonb_typeof(cfg->'custom_final_payout') IS DISTINCT FROM 'boolean' THEN RAISE EXCEPTION 'Ongeldige finaleverdeling'; END IF;
  IF cfg->>'custom_final_payout'='true' AND NOT cfg?'final_payout_percentages' THEN RAISE EXCEPTION 'Finalepercentages ontbreken'; END IF;
 END IF;
 IF p_module IN ('ranking','osc','supercup') THEN
  FOR k IN SELECT unnest(CASE WHEN p_module='ranking' THEN ARRAY['supercup_contribution','supercup_period_contribution','supercup_shipping_cost'] WHEN p_module='osc' THEN ARRAY['supercup_contribution'] ELSE ARRAY['first_prize','second_prize'] END) LOOP
   IF cfg?k THEN
    IF jsonb_typeof(cfg->k) IS DISTINCT FROM 'number' THEN RAISE EXCEPTION 'Ongeldige Supercupbijdrage'; END IF;
    n:=(cfg->>k)::numeric;
    IF n<0 OR n>10000 OR mod(n*100,1)<>0 THEN RAISE EXCEPTION 'Ongeldige Supercupbijdrage'; END IF;
   END IF;
  END LOOP;
 END IF;




 IF p_module='supercup' THEN PERFORM optsch_cup_dates.validate_sources(coalesce(cfg->'qualification_sources',optsch_cup_dates.default_sources())); END IF; IF p_module='ranking' THEN IF cfg?'payments_enabled' AND jsonb_typeof(cfg->'payments_enabled') IS DISTINCT FROM 'boolean' THEN RAISE EXCEPTION 'Ongeldige betaalinstelling';END IF;
  IF coalesce(cfg->>'summer_before_format','pending') NOT IN ('pending','normal','team_event') OR coalesce(cfg->>'summer_after_format','pending') NOT IN ('pending','normal','team_event') OR (cfg->>'summer_before_format'='team_event' AND cfg->>'summer_after_format'='team_event') THEN RAISE EXCEPTION 'Ongeldige invulling speciale zomerrondes (maximaal één Team Event)';END IF;
  IF length(coalesce(cfg->>'summer_before_name',''))>80 OR length(coalesce(cfg->>'summer_after_name',''))>80 THEN RAISE EXCEPTION 'Naam speciale ronde is te lang';END IF;
  IF (cfg?'summer_before_double' AND jsonb_typeof(cfg->'summer_before_double')<>'boolean') OR (cfg?'summer_after_double' AND jsonb_typeof(cfg->'summer_after_double')<>'boolean') THEN RAISE EXCEPTION 'Ongeldige keuze dubbele punten';END IF;
 
  IF cfg->>'regulation_version'='2027' THEN
  IF (cfg->>'best_results_count')::int IS DISTINCT FROM 24 OR (cfg->>'round_count')::int IS DISTINCT FROM 34
   OR (cfg->>'max_finalists')::int IS DISTINCT FROM 27 OR (cfg->>'max_waitlist')::int IS DISTINCT FROM 5
   OR (cfg->>'period_bonus_stack')::int IS DISTINCT FROM 2000 OR (cfg->>'direct_period_finalists')::boolean IS DISTINCT FROM true
   OR coalesce((cfg->>'summer_before_double')::boolean,false) OR coalesce((cfg->>'summer_after_double')::boolean,false)
   OR jsonb_array_length(cfg->'periods') IS DISTINCT FROM 4 OR EXISTS(SELECT 1 FROM jsonb_array_elements(cfg->'periods') p WHERE jsonb_array_length(p->'rounds')<>8 OR (p->>'best')::int<>6)
  THEN RAISE EXCEPTION 'De goedgekeurde Rankingregels van 2027 staan vast';END IF;
 END IF;
 IF cfg?'host_fee_thresholds' THEN
   IF jsonb_typeof(cfg->'host_fee_thresholds')<>'array' OR jsonb_array_length(cfg->'host_fee_thresholds')<>3 OR EXISTS(SELECT 1 FROM jsonb_array_elements(cfg->'host_fee_thresholds') x WHERE jsonb_typeof(x)<>'number' OR x::text::numeric NOT BETWEEN 1 AND 90 OR x::text::numeric<>trunc(x::text::numeric)) OR (cfg#>>'{host_fee_thresholds,0}')::int>=(cfg#>>'{host_fee_thresholds,1}')::int OR (cfg#>>'{host_fee_thresholds,1}')::int>=(cfg#>>'{host_fee_thresholds,2}')::int THEN RAISE EXCEPTION 'Kostenstaffel vereist drie oplopende deelnemersgrenzen';END IF;
  END IF;
 
  IF cfg?'periods' THEN
   IF jsonb_typeof(cfg->'periods')<>'array' OR jsonb_array_length(cfg->'periods')>12 THEN RAISE EXCEPTION 'Maximaal twaalf Rankingperiodes';END IF;
   IF EXISTS(SELECT 1 FROM jsonb_array_elements(cfg->'periods') p WHERE jsonb_typeof(p)<>'object' OR jsonb_typeof(p->'rounds') IS DISTINCT FROM 'array' OR coalesce((p->>'best')::numeric,0)<1 OR (p->>'best')::numeric<>trunc((p->>'best')::numeric) OR (p->>'best')::numeric>jsonb_array_length(p->'rounds')) THEN RAISE EXCEPTION 'Ongeldige periode of aantal meetellende perioderesultaten';END IF;
   IF EXISTS(SELECT 1 FROM jsonb_array_elements(cfg->'periods') p CROSS JOIN LATERAL jsonb_array_elements(p->'rounds') r WHERE jsonb_typeof(r)<>'number' OR r::text::numeric<>trunc(r::text::numeric) OR r::text::numeric NOT BETWEEN 1 AND coalesce((cfg->>'round_count')::int,34)) THEN RAISE EXCEPTION 'Ongeldig rondenummer in een periode';END IF;
   IF EXISTS(SELECT r FROM jsonb_array_elements(cfg->'periods') p CROSS JOIN LATERAL jsonb_array_elements(p->'rounds') r GROUP BY r HAVING count(*)>1) THEN RAISE EXCEPTION 'Een ronde mag in maximaal één periode vallen';END IF;
   IF coalesce((cfg->>'direct_period_finalists')::boolean,false) AND jsonb_array_length(cfg->'periods')>coalesce((cfg->>'max_finalists')::int,27) THEN RAISE EXCEPTION 'Meer periodeplaatsen dan finaleplaatsen';END IF;
  END IF;
  IF cfg?'final_payout_percentages' AND (jsonb_typeof(cfg->'final_payout_percentages')<>'array' OR jsonb_array_length(cfg->'final_payout_percentages')<>9 OR EXISTS(SELECT 1 FROM jsonb_array_elements(cfg->'final_payout_percentages') x WHERE jsonb_typeof(x)<>'number' OR x::text::numeric NOT BETWEEN 0 AND 100) OR (SELECT sum(x::text::numeric) FROM jsonb_array_elements(cfg->'final_payout_percentages') x)<>100) THEN RAISE EXCEPTION 'Finaleprijzen moeten negen percentages bevatten die samen 100%% zijn';END IF;
 
  IF coalesce((cfg->>'special_multiplier')::numeric,2) NOT BETWEEN 1 AND 10 OR coalesce((cfg->>'special_multiplier')::numeric,2)<>trunc(coalesce((cfg->>'special_multiplier')::numeric,2)) THEN RAISE EXCEPTION 'Ongeldige puntenfactor';END IF;
  IF cfg?'bonus_points' THEN
   IF jsonb_typeof(cfg->'bonus_points')<>'array' OR jsonb_array_length(cfg->'bonus_points') NOT BETWEEN 1 AND 9 OR EXISTS(SELECT 1 FROM jsonb_array_elements(cfg->'bonus_points') x WHERE jsonb_typeof(x)<>'number' OR x::text::numeric NOT BETWEEN 0 AND 100 OR x::text::numeric<>trunc(x::text::numeric)) THEN RAISE EXCEPTION 'Ongeldige bonuspunten';END IF;
  END IF;
  IF cfg?'host_fees' THEN
   IF jsonb_typeof(cfg->'host_fees')<>'array' OR jsonb_array_length(cfg->'host_fees')<>4 OR EXISTS(SELECT 1 FROM jsonb_array_elements(cfg->'host_fees') x WHERE jsonb_typeof(x)<>'number' OR x::text::numeric NOT BETWEEN 0 AND 1000 OR mod(x::text::numeric*100,25)<>0) THEN RAISE EXCEPTION 'Ongeldige kostenstaffel';END IF;
  END IF;
  IF coalesce((cfg->>'team_fee')::numeric,15) NOT BETWEEN 0 AND 1000 OR mod(coalesce((cfg->>'team_fee')::numeric,15)*100,50)<>0 THEN RAISE EXCEPTION 'Ongeldige Team Event-kosten';END IF;
  IF coalesce((cfg->>'paid_percentage')::numeric,15) NOT BETWEEN 1 AND 100 THEN RAISE EXCEPTION 'Ongeldig ITM-percentage';END IF;
  IF coalesce((cfg->>'max_paid_places')::numeric,6) NOT BETWEEN 1 AND 6 OR coalesce((cfg->>'max_paid_places')::numeric,6)<>trunc(coalesce((cfg->>'max_paid_places')::numeric,6)) THEN RAISE EXCEPTION 'Kies 1–6 betaalde plaatsen';END IF;
  FOR k IN SELECT unnest(ARRAY['payout_1','payout_2','payout_3','payout_4','payout_5','payout_6']) LOOP
   a:=cfg->k;
   IF a IS NULL THEN CONTINUE;END IF;
   IF jsonb_typeof(a)<>'array' OR jsonb_array_length(a)<>right(k,1)::int OR EXISTS(SELECT 1 FROM jsonb_array_elements(a) x WHERE jsonb_typeof(x)<>'number' OR x::text::numeric NOT BETWEEN 0 AND 100) OR (SELECT sum(x::text::numeric) FROM jsonb_array_elements(a) x)<>100 THEN RAISE EXCEPTION 'Ongeldige dagprijzen: %',k;END IF;
  END LOOP;
 
  FOR k,n IN SELECT key,value::numeric FROM jsonb_each_text(cfg) WHERE key IN ('round_count','cycle_days','double_every','max_finalists','max_waitlist','base_final_stack','total_final_stack') LOOP
   IF n<>trunc(n) OR n<(CASE k WHEN 'max_waitlist' THEN 0 WHEN 'base_final_stack' THEN 100 WHEN 'total_final_stack' THEN 1000 ELSE 1 END) OR n>(CASE k WHEN 'round_count' THEN 70 WHEN 'cycle_days' THEN 14 WHEN 'double_every' THEN 70 WHEN 'max_finalists' THEN 90 WHEN 'max_waitlist' THEN 90 ELSE 100000000 END) THEN RAISE EXCEPTION 'Ongeldige instelling: %',k;END IF;
  END LOOP;
  IF coalesce((cfg->>'round_count')::int,34)<coalesce((cfg->>'best_results_count')::int,22) THEN RAISE EXCEPTION 'Meer meetellende resultaten dan voorrondes';END IF;
  IF coalesce((cfg->>'base_final_stack')::bigint,20000)*coalesce((cfg->>'max_finalists')::int,27)>coalesce((cfg->>'total_final_stack')::int,1350000) OR mod(coalesce((cfg->>'base_final_stack')::int,20000),100)<>0 OR mod(coalesce((cfg->>'total_final_stack')::int,1350000),100)<>0 THEN RAISE EXCEPTION 'Finalestacks moeten veelvouden van 100 zijn en de totale stack moet alle basisstacks dekken';END IF;
 ELSIF p_module='osc' THEN
  FOR k IN SELECT unnest(ARRAY['round_pot_percentages','preliminary_payout_percentages','voorronde_payout_percentages','kwartfinale_payout_percentages','halve_finale_payout_percentages','final_payout_percentages']) LOOP
   a:=cfg->k;
   IF a IS NULL THEN CONTINUE;END IF;
   IF jsonb_typeof(a)<>'array' OR jsonb_array_length(a)<>(CASE k WHEN 'round_pot_percentages' THEN 4 WHEN 'final_payout_percentages' THEN 9 ELSE 3 END) THEN RAISE EXCEPTION 'Onjuist aantal percentages: %',k;END IF;
   IF EXISTS(SELECT 1 FROM jsonb_array_elements(a) x WHERE jsonb_typeof(x)<>'number' OR x::text::numeric<0 OR x::text::numeric>100) THEN RAISE EXCEPTION 'Ongeldig percentage';END IF;
   SELECT sum(x::text::numeric) INTO total FROM jsonb_array_elements(a) x;
   IF total<>100 THEN RAISE EXCEPTION 'Percentages moeten samen 100%% zijn: %',k;END IF;
  END LOOP;
 END IF;
END;
$function$
;
CREATE OR REPLACE FUNCTION public.optsch_save_competition_season_draft(p_year integer, p_competition text, p_revision integer, p_settings jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE v public.optsch_joint_season_plans%rowtype; merged jsonb; amount numeric; d date;
BEGIN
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
END $function$
;
CREATE OR REPLACE FUNCTION public.optsch_set_ranking_final_payout(p_season_id uuid,p_percentages jsonb,p_expected_rules jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE s public.seasons; cfg jsonb;
BEGIN
 IF auth.uid() IS NULL OR NOT public.optsch_is_module_manager('ranking') THEN RAISE EXCEPTION 'Geen Ranking-beheerrechten' USING ERRCODE='42501'; END IF;
 SELECT * INTO STRICT s FROM public.seasons WHERE id=p_season_id FOR UPDATE;
 IF NOT s.is_active OR s.year<2027 THEN RAISE EXCEPTION 'Alleen een actief seizoen vanaf 2027 kan worden aangepast'; END IF;
 IF s.variable_rules IS DISTINCT FROM p_expected_rules THEN RAISE EXCEPTION 'De instellingen zijn gewijzigd. Vernieuw eerst.' USING ERRCODE='40001'; END IF;
 IF EXISTS(SELECT 1 FROM public.final_results WHERE season_id=s.id AND player_id IS NOT NULL) THEN RAISE EXCEPTION 'De finale-uitslag is al vastgelegd'; END IF;
 IF jsonb_typeof(p_percentages) IS DISTINCT FROM 'array' OR jsonb_array_length(p_percentages)<>9 THEN RAISE EXCEPTION 'Vul negen finalepercentages in'; END IF;
 cfg:=coalesce(s.variable_rules,'{}'::jsonb)||jsonb_build_object('custom_final_payout',true,'final_payout_percentages',p_percentages);
 PERFORM optsch_season_internal.validate_variable_rules('ranking',cfg);
 UPDATE public.seasons SET variable_rules=cfg WHERE id=s.id;
 RETURN cfg;
END $$;
REVOKE ALL ON FUNCTION public.optsch_set_ranking_final_payout(uuid,jsonb,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.optsch_set_ranking_final_payout(uuid,jsonb,jsonb) TO authenticated;
UPDATE public.optsch_joint_season_plans SET settings=jsonb_set(settings,'{ranking}',settings->'ranking'||'{"period_champion_prize":30,"season_podium_prizes":[50,40,30],"custom_final_payout":true,"final_payout_percentages":[21.90,16.81,14.16,11.95,9.95,8.19,6.86,5.53,4.65]}'::jsonb,true),updated_at=now() WHERE year=2027 AND status='concept';
