CREATE OR REPLACE FUNCTION optsch_season_internal.osc_registration_local_time(p_value text) RETURNS timestamptz LANGUAGE plpgsql STABLE SET search_path='' AS $$
DECLARE local_ts timestamp; result_ts timestamptz;
BEGIN
 IF nullif(p_value,'') IS NULL THEN RETURN NULL; END IF;
 IF p_value !~ '^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$' THEN RAISE EXCEPTION 'Ongeldige Nederlandse inschrijfdatum of tijd'; END IF;
 local_ts:=p_value::timestamp;
 result_ts:=local_ts AT TIME ZONE 'Europe/Amsterdam';
 IF result_ts AT TIME ZONE 'Europe/Amsterdam'<>local_ts OR (result_ts-interval '1 hour') AT TIME ZONE 'Europe/Amsterdam'=local_ts OR (result_ts+interval '1 hour') AT TIME ZONE 'Europe/Amsterdam'=local_ts THEN RAISE EXCEPTION 'Ongeldige of dubbele Nederlandse tijd rond de zomer-/wintertijd'; END IF;
 RETURN result_ts;
END $$;
REVOKE ALL ON FUNCTION optsch_season_internal.osc_registration_local_time(text) FROM PUBLIC,anon,authenticated;
CREATE OR REPLACE FUNCTION public.optsch_activate_joint_plan(p_year integer)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
 plan_row public.optsch_joint_season_plans%rowtype;
 evt jsonb;
 cfg jsonb;
 kind text;
 play_date date;
 dates_seen date[] := '{}';
 rank_total integer:=0; expected_rounds integer;
 team_total integer:=0;
 qual_total integer:=0;
 quarter_total integer:=0;
 semi_total integer:=0;
 osc_final_total integer:=0;
 rank_final_total integer:=0;
 osc_final_date date;
 rank_final_date date;
 summer_from date;
 summer_to date;
 rank_response jsonb;
 osc_response jsonb;
 cup_response jsonb;
 rank_id uuid;
 osc_id uuid;
 cup_id uuid;
 round_num integer;
begin
 if (select auth.uid()) is null or not exists(
   select 1 from public.profiles p where p.id=(select auth.uid()) and p.role='admin'
 ) then raise exception 'Alleen de hoofdbeheerder kan seizoenen officieel starten';end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('optsch-joint:'||p_year));
 select * into plan_row from public.optsch_joint_season_plans
 where year=p_year for update;
 if plan_row.id is null or plan_row.status<>'concept' then
   raise exception 'Geen open conceptseizoen voor %',p_year;end if;

 IF NOT optsch_season_internal.all_approved(plan_row.id,'settings',plan_row.revision) OR jsonb_array_length(plan_row.calendar)=0 THEN RAISE EXCEPTION 'Keur eerst alle competitie-instellingen goed en genereer de gezamenlijke kalender';END IF;
 if not optsch_season_internal.all_approved(plan_row.id,'start',plan_row.revision)
 then raise exception 'Niet alle Ranking-, OSC- en Supercupbeheerders hebben akkoord gegeven op deze kalender en instellingen';end if;
 cfg:=plan_row.settings; PERFORM optsch_season_internal.validate_variable_rules('ranking',cfg->'ranking'); PERFORM optsch_season_internal.validate_variable_rules('osc',cfg->'osc'); expected_rounds:=coalesce((cfg#>>'{ranking,round_count}')::int,34);
 if pg_catalog.jsonb_typeof(plan_row.calendar)<>'array'
    or pg_catalog.jsonb_array_length(plan_row.calendar)>125
 then raise exception 'De kalender is ongeldig';end if;
 summer_from:=nullif(cfg #>> '{calendar,summer_start}','')::date;
 summer_to:=nullif(cfg #>> '{calendar,summer_end}','')::date;
 if summer_from is null or summer_to is null or summer_to-summer_from<>27
 then raise exception 'De zomerstop moet precies vier weken duren';end if;
 for evt in select value from pg_catalog.jsonb_array_elements(plan_row.calendar) loop
   kind:=evt->>'type';
   if kind not in ('ranking','team_event','osc_qual','osc_quarter','osc_semi','osc_final','ranking_final')
      or coalesce(evt->>'date','') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
   then raise exception 'Ongeldige kalenderregel';end if;
   begin
      play_date:=(evt->>'date')::date;
   exception when others then raise exception 'Ongeldige kalenderdatum';end;
   if play_date=any(dates_seen) then
      raise exception 'Twee toernooien staan op %',play_date;end if;
   dates_seen:=pg_catalog.array_append(dates_seen,play_date);
   if play_date<pg_catalog.make_date(p_year,2,1) or
      play_date>pg_catalog.make_date(p_year,11,30) then
      raise exception 'Speeldatum % valt buiten februari–november',play_date;end if;
   if play_date between summer_from and summer_to
     or play_date=pg_catalog.make_date(p_year,5,5)
     or play_date in (public.optsch_easter_date(p_year),public.optsch_easter_date(p_year)+1,
                      public.optsch_easter_date(p_year)+49,public.optsch_easter_date(p_year)+50)
     or (extract(month from play_date)=12 and extract(day from play_date) in(24,25,26,31))
   then raise exception 'Toernooidatum % valt op een uitgesloten dag',play_date;end if;
   if kind in ('ranking','team_event') then
     rank_total:=rank_total+1;
     round_num:=nullif(evt->>'round','')::integer;
     if round_num is null or round_num<1 or round_num>expected_rounds then
       raise exception 'Rankingronde heeft ongeldig nummer';end if;
   end if;
   if kind='team_event' then team_total:=team_total+1;end if;
   if kind='osc_qual' then
     qual_total:=qual_total+1;
     if extract(month from play_date) not in (3,4) then
       raise exception 'OSC-kwalificatie mag alleen in maart/april';end if;
   elsif kind='osc_quarter' then
     quarter_total:=quarter_total+1;
     if extract(month from play_date)<>6 then
       raise exception 'OSC-kwartfinales moeten in juni vallen';end if;
   elsif kind='osc_semi' then
     semi_total:=semi_total+1;
     if extract(month from play_date)<>9 then
       raise exception 'OSC-halve finales moeten in september vallen';end if;
   elsif kind='osc_final' then
     osc_final_total:=osc_final_total+1;
     osc_final_date:=play_date;
   elsif kind='ranking_final' then
     rank_final_total:=rank_final_total+1;
     rank_final_date:=play_date;
   end if;
 end loop;
 if rank_total<>expected_rounds or team_total>1 or qual_total<4 or qual_total>7
  or quarter_total<>4 or semi_total<>2
  or osc_final_total<>1 or rank_final_total<>1 then
   raise exception 'Kalender vereist het ingestelde aantal Rankingrondes, maximaal 1 Team Event, 4–7 OSC-kwalificaties, 4 kwartfinales, 2 halve finales en beide finales';end if;
 if qual_total<>coalesce(nullif(cfg #>> '{osc,qualifiers}','')::integer,-1) then
   raise exception 'Het aantal OSC-kwalificaties komt niet overeen met de instellingen';end if;
 if (select count(*) from pg_catalog.jsonb_array_elements(plan_row.calendar) x
    where x->>'type'='osc_qual'
      and extract(month from (x->>'date')::date)=3)>5 then
   raise exception 'Maximaal vijf OSC-kwalificaties per maand';end if;
 if qual_total>5 and not exists(
   select 1 from pg_catalog.jsonb_array_elements(plan_row.calendar) x
   where x->>'type'='osc_qual' and extract(month from (x->>'date')::date)=4
 ) then raise exception 'Bij zes of zeven OSC-kwalificaties moeten ook dagen in april staan';end if;
 if (select count(distinct (x->>'round')::integer)
     from pg_catalog.jsonb_array_elements(plan_row.calendar) x
     where x->>'type' in ('ranking','team_event'))<>expected_rounds then
   raise exception 'Rankingronde-nummers moeten allemaal uniek zijn';end if;
 if osc_final_date<>rank_final_date-7
    or extract(dow from osc_final_date)<>6
    or rank_final_date<>(pg_catalog.make_date(p_year,11,30)-
       ((extract(dow from pg_catalog.make_date(p_year,11,30))::int+1)%7))
 then raise exception 'OSC-finale moet de zaterdag vóór de Rankingfinale plaatsvinden';end if;
 if exists(select 1 from pg_catalog.jsonb_array_elements(plan_row.calendar) x
   where (x->>'date')::date>osc_final_date and (x->>'date')::date<rank_final_date)
 then raise exception 'Tussen beide finales mogen geen toernooien plaatsvinden';end if;
 if exists(select 1 from pg_catalog.jsonb_array_elements(plan_row.calendar) x
   where x->>'type' not in ('osc_final','ranking_final')
     and (osc_final_date-(x->>'date')::date)<3
     and (x->>'date')::date<osc_final_date)
 then raise exception 'Voor de OSC-finale moeten twee vrije dagen blijven';end if;
 if (select max((x->>'date')::date) from pg_catalog.jsonb_array_elements(plan_row.calendar) x
    where x->>'type'='osc_qual') >=
    (select min((x->>'date')::date) from pg_catalog.jsonb_array_elements(plan_row.calendar) x
    where x->>'type'='osc_quarter')
 then raise exception 'OSC-kwalificatie moet vóór de kwartfinales plaatsvinden';end if;
 if (select max((x->>'date')::date) from pg_catalog.jsonb_array_elements(plan_row.calendar) x
    where x->>'type'='osc_quarter') >=
    (select min((x->>'date')::date) from pg_catalog.jsonb_array_elements(plan_row.calendar) x
    where x->>'type'='osc_semi')
 then raise exception 'OSC-kwartfinales moeten vóór de halve finales plaatsvinden';end if;
 if (select max((x->>'date')::date) from pg_catalog.jsonb_array_elements(plan_row.calendar) x
    where x->>'type'='osc_semi') >=osc_final_date
 then raise exception 'De OSC-halve finales moeten vóór de finale plaatsvinden';end if;

 if exists(
   select 1
   from pg_catalog.jsonb_array_elements(plan_row.calendar) with ordinality x(value,ordinality)
   join pg_catalog.jsonb_array_elements(plan_row.calendar) with ordinality y(value,ordinality)
   on x.ordinality <> y.ordinality
   where x.value->>'source'='extra'
     and x.value->>'type' <> 'team_event'
     and pg_catalog.abs((x.value->>'date')::date-(y.value->>'date')::date)<2
 ) then raise exception 'Voor een extra speeldag moet minstens één volledige dag vrij zijn';end if;


 PERFORM optsch_season_internal.validate_ranking_calendar_rules(cfg,plan_row.calendar); rank_response:=public.optsch_create_season(
   'ranking',p_year,coalesce((cfg #>> '{ranking,copy_players}')::boolean,true),
   coalesce((cfg #>> '{ranking,buy_in}')::numeric,7.50),
   coalesce((cfg #>> '{ranking,best_results_count}')::integer,22));
 osc_response:=public.optsch_create_season('osc',p_year,false,
   coalesce((cfg #>> '{osc,buy_in}')::numeric,15),null);
 cup_response:=public.optsch_create_season('supercup',p_year,false,null,null);
 rank_id:=(rank_response->>'id')::uuid;
 osc_id:=(osc_response->>'id')::uuid;
 cup_id:=(cup_response->>'id')::uuid;
 update public.seasons set final_pot_contribution=coalesce((cfg #>>'{ranking,final_pot_contribution}')::numeric,2.50), max_finalists=coalesce((cfg#>>'{ranking,max_finalists}')::int,27), max_waitlist=coalesce((cfg#>>'{ranking,max_waitlist}')::int,5), base_final_stack=coalesce((cfg#>>'{ranking,base_final_stack}')::int,20000), total_final_stack=coalesce((cfg#>>'{ranking,total_final_stack}')::int,1350000), variable_rules=cfg->'ranking' where id=rank_id;

 for evt in select value from pg_catalog.jsonb_array_elements(plan_row.calendar)
 order by (value->>'date')::date loop
   if evt->>'type' in('ranking','team_event') then
     insert into public.rounds(season_id,round_number,round_date,round_type,double_points,special_slot,special_name,period_end)
     values(rank_id,(evt->>'round')::integer,(evt->>'date')::date,
       case when evt->>'type'='team_event' then 'team_event' else 'normal' end,
       coalesce((evt->>'double_points')::boolean,false),evt->>'special_slot',evt->>'special_name',(evt->>'period_end')::int);
   end if;

 end loop;
 -- Maak de goedgekeurde kalender ook beschikbaar voor de inschrijving en kwalificaties.
 UPDATE public.rounds r SET round_date=((r.round_date AT TIME ZONE 'UTC')::date + time '20:00') AT TIME ZONE 'Europe/Amsterdam',
 registration_opens_at=((r.round_date AT TIME ZONE 'UTC')::date + time '12:00') AT TIME ZONE 'Europe/Amsterdam',
 registration_closes_at=((r.round_date AT TIME ZONE 'UTC')::date + CASE WHEN r.round_type='team_event' THEN time '18:00' ELSE time '20:56' END) AT TIME ZONE 'Europe/Amsterdam'
 WHERE r.season_id=rank_id;
 INSERT INTO public.tournament_schedule(season_id,round_number,round_date,registration_opens_at,registration_closes_at,round_type,double_points,round_id,schedule_type,special_slot,special_name,period_end)
 SELECT r.season_id,r.round_number,r.round_date,r.registration_opens_at,r.registration_closes_at,r.round_type,r.double_points,r.id,CASE WHEN r.round_type='team_event' THEN 'team_event' WHEN r.double_points THEN 'double_points' ELSE 'normal' END,r.special_slot,r.special_name,r.period_end FROM public.rounds r WHERE r.season_id=rank_id;
 INSERT INTO public.tournament_schedule(season_id,round_date,round_type,schedule_type) VALUES(rank_id,(rank_final_date+time '13:00') AT TIME ZONE 'Europe/Amsterdam','normal','final_provisional');
 update osc.seasons set
     status='actief',
     inschrijving_opent_at=optsch_season_internal.osc_registration_local_time(cfg#>>'{osc,registration_opens_at}'),
     inschrijving_deadline=optsch_season_internal.osc_registration_local_time(cfg#>>'{osc,registration_closes_at}'),
     max_sng_ronde1=qual_total, kosten=coalesce((cfg #>> '{osc,costs}')::numeric,0),
     max_spelers=coalesce((cfg #>> '{osc,max_players}')::integer,63),
     instellingen_json=pg_catalog.jsonb_build_object('speeldata',
       pg_catalog.jsonb_build_object(
        'ronde1',coalesce((select pg_catalog.jsonb_agg(x->>'date' order by x->>'date')
          from pg_catalog.jsonb_array_elements(plan_row.calendar) x
          where x->>'type'='osc_qual'),'[]'::jsonb),
        'kwartfinales',coalesce((select pg_catalog.jsonb_agg(x->>'date' order by x->>'date')
          from pg_catalog.jsonb_array_elements(plan_row.calendar) x
          where x->>'type'='osc_quarter'),'[]'::jsonb),
        'halve_finales',coalesce((select pg_catalog.jsonb_agg(x->>'date' order by x->>'date')
          from pg_catalog.jsonb_array_elements(plan_row.calendar) x
          where x->>'type'='osc_semi'),'[]'::jsonb),
        'finale',pg_catalog.jsonb_build_array(osc_final_date::text)
       ))
 where id=osc_id; UPDATE osc.seasons SET instellingen_json=instellingen_json||jsonb_build_object('payout_rules',jsonb_strip_nulls(jsonb_build_object('round_pot_percentages',cfg#>'{osc,round_pot_percentages}','preliminary_payout_percentages',cfg#>'{osc,preliminary_payout_percentages}','final_payout_percentages',cfg#>'{osc,final_payout_percentages}','voorronde_payout_percentages',cfg#>'{osc,voorronde_payout_percentages}','kwartfinale_payout_percentages',cfg#>'{osc,kwartfinale_payout_percentages}','halve_finale_payout_percentages',cfg#>'{osc,halve_finale_payout_percentages}'))) WHERE id=osc_id;
 update public.supercup_editions set
    event_date=rank_final_date+7,qualification_sources=coalesce(cfg#>'{supercup,qualification_sources}',optsch_cup_dates.default_sources()),
    updated_at=now() where id=cup_id;
 update public.optsch_joint_season_plans set
   status='active', activated_at=now(),updated_at=now(),
   ranking_season_id=rank_id,osc_season_id=osc_id,supercup_edition_id=cup_id
 where id=plan_row.id;
 return pg_catalog.jsonb_build_object('year',p_year,'status','active',
   'ranking_id',rank_id,'osc_id',osc_id,'supercup_id',cup_id,
   'ranking_rounds',rank_total,'osc_qualifiers',qual_total);
end;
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
  IF EXISTS(SELECT 1 FROM jsonb_object_keys(p_settings) k WHERE k NOT IN ('payments_enabled','buy_in','best_results_count','copy_players','final_pot_contribution','round_count','cycle_days','double_every','max_finalists','max_waitlist','base_final_stack','total_final_stack','bonus_points','special_multiplier','host_fees','host_fee_thresholds','team_fee','paid_percentage','max_paid_places','payout_1','payout_2','payout_3','payout_4','payout_5','payout_6','periods','direct_period_finalists','summer_before_name','summer_after_name','summer_before_format','summer_after_format','summer_before_double','summer_after_double','custom_final_payout','final_payout_percentages')) THEN RAISE EXCEPTION 'Onbekende Rankinginstelling';END IF;
 ELSIF p_competition='osc' THEN
  IF EXISTS(SELECT 1 FROM jsonb_object_keys(p_settings) k WHERE k NOT IN ('buy_in','qualifiers','max_players','costs','registration_opens_at','registration_closes_at','round_pot_percentages','preliminary_payout_percentages','voorronde_payout_percentages','kwartfinale_payout_percentages','halve_finale_payout_percentages','final_payout_percentages')) THEN RAISE EXCEPTION 'Onbekende OSC-instelling';END IF;
 ELSE
  IF EXISTS(SELECT 1 FROM jsonb_object_keys(p_settings) k WHERE k NOT IN ('event_date','qualification_sources')) THEN RAISE EXCEPTION 'Onbekende Supercupinstelling';END IF;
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
UPDATE public.optsch_joint_season_plans SET settings=jsonb_set(settings,'{osc,registration_opens_at}',to_jsonb('2027-01-01T00:00'::text),true),updated_at=now() WHERE year=2027 AND status='concept' AND settings#>>'{osc,registration_opens_at}' IS DISTINCT FROM '2027-01-01T00:00';
