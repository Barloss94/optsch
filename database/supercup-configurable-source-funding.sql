CREATE OR REPLACE FUNCTION optsch_cup_dates.validate_sources(v jsonb)
 RETURNS void
 LANGUAGE plpgsql
 IMMUTABLE
 SET search_path TO ''
AS $function$
BEGIN
 IF jsonb_typeof(v) IS DISTINCT FROM 'array' OR jsonb_array_length(v) NOT BETWEEN 3 AND 16 THEN RAISE EXCEPTION 'Kies 3–16 aangesloten competities';END IF;
 IF EXISTS(SELECT 1 FROM jsonb_array_elements(v) x WHERE jsonb_typeof(x) IS DISTINCT FROM 'object' OR coalesce(x->>'key','') !~ '^(ranking|osc|ranking_finale|ranking_period_[1-4]|extra_[a-z0-9_]{1,48})$' OR length(btrim(coalesce(x->>'label',''))) NOT BETWEEN 1 AND 80 OR (x->>'key' IN ('ranking','osc','ranking_finale') AND x->>'label' IS DISTINCT FROM (SELECT d->>'label' FROM jsonb_array_elements(optsch_cup_dates.default_sources()) d WHERE d->>'key'=x->>'key'))) THEN RAISE EXCEPTION 'Ongeldige competitienaam of sleutel';END IF;
 IF (SELECT count(DISTINCT x->>'key') FROM jsonb_array_elements(v) x)<>jsonb_array_length(v) OR (SELECT count(DISTINCT lower(btrim(x->>'label'))) FROM jsonb_array_elements(v) x)<>jsonb_array_length(v) THEN RAISE EXCEPTION 'Elke competitie moet uniek zijn';END IF;
 IF EXISTS(SELECT 1 FROM jsonb_array_elements(v) x WHERE (x?'slots' AND (jsonb_typeof(x->'slots') IS DISTINCT FROM 'number' OR (x->>'slots')::numeric NOT BETWEEN 1 AND 16 OR (x->>'slots')::numeric<>trunc((x->>'slots')::numeric))) OR (x?'contribution' AND (jsonb_typeof(x->'contribution') IS DISTINCT FROM 'number' OR (x->>'contribution')::numeric NOT BETWEEN 0 AND 10000 OR mod((x->>'contribution')::numeric*100,1)<>0)) OR (x->>'key' LIKE 'extra_%' AND x->>'key' LIKE '%#%')) THEN RAISE EXCEPTION 'Ongeldig aantal kwalificatieplaatsen of bijdrage'; END IF;
 IF (SELECT sum(coalesce((x->>'slots')::int,1)) FROM jsonb_array_elements(v) x)>16 THEN RAISE EXCEPTION 'Maximaal 16 kwalificatieplaatsen'; END IF;
 IF EXISTS(SELECT 1 FROM jsonb_array_elements(v) x WHERE x?'slots' OR x?'contribution') AND EXISTS(SELECT 1 FROM jsonb_array_elements(v) x WHERE NOT (x?'slots' AND x?'contribution')) THEN RAISE EXCEPTION 'Vul bij iedere competitie het aantal plaatsen en de bijdrage in'; END IF;
 IF (SELECT count(*) FROM jsonb_array_elements(v) x WHERE x->>'key' LIKE 'ranking_period_%')>0 AND (SELECT max(o)-min(o)+1 FROM jsonb_array_elements(v) WITH ORDINALITY a(x,o) WHERE x->>'key' LIKE 'ranking_period_%')<>(SELECT count(*) FROM jsonb_array_elements(v) x WHERE x->>'key' LIKE 'ranking_period_%') THEN RAISE EXCEPTION 'Houd de gelijkwaardige Rankingperiodes bij elkaar in de rangorde'; END IF;
 IF (SELECT count(*) FROM jsonb_array_elements(v) x WHERE x->>'key' IN ('ranking','osc','ranking_finale'))<>3 THEN RAISE EXCEPTION 'De drie bestaande competities blijven aangesloten';END IF;
END $function$
;

CREATE FUNCTION optsch_cup_dates.funding_configured(v jsonb) RETURNS boolean LANGUAGE sql IMMUTABLE SET search_path='' AS $$
 SELECT coalesce(jsonb_typeof(v)='array' AND EXISTS(SELECT 1 FROM jsonb_array_elements(v) x WHERE x?'contribution'),false)
$$;
CREATE FUNCTION optsch_cup_dates.source_total(v jsonb) RETURNS numeric LANGUAGE sql IMMUTABLE SET search_path='' AS $$
 SELECT coalesce(sum(coalesce((x->>'contribution')::numeric,0)),0) FROM jsonb_array_elements(coalesce(v,'[]'::jsonb)) x
$$;
CREATE FUNCTION optsch_cup_dates.source_target(v jsonb) RETURNS integer LANGUAGE sql IMMUTABLE SET search_path='' AS $$
 SELECT coalesce(sum(coalesce((x->>'slots')::int,1)),0)::int FROM jsonb_array_elements(coalesce(v,'[]'::jsonb)) x
$$;
CREATE FUNCTION optsch_cup_dates.sync_plan_funding() RETURNS trigger LANGUAGE plpgsql SET search_path='' AS $$
DECLARE v jsonb; rank_sources jsonb; osc_amount numeric; fixed numeric; per_period numeric;
BEGIN
 IF NEW.status<>'concept' THEN RETURN NEW; END IF;
 v:=NEW.settings#>'{supercup,qualification_sources}';
 IF NOT optsch_cup_dates.funding_configured(v) THEN
  IF TG_OP='UPDATE' AND optsch_cup_dates.funding_configured(OLD.settings#>'{supercup,qualification_sources}') THEN RAISE EXCEPTION 'Gebruik het Supercupmenu om aangesloten competities te wijzigen'; END IF;
  RETURN NEW;
 END IF;
 PERFORM optsch_cup_dates.validate_sources(v);
 IF NEW.year=2027 AND (SELECT count(*) FROM jsonb_array_elements(v) x WHERE x->>'key' LIKE 'ranking_period_%')<>4 THEN RAISE EXCEPTION 'De vier Rankingperiodes blijven aangesloten in 2027'; END IF;
 SELECT coalesce(jsonb_agg(x ORDER BY o),'[]'::jsonb) INTO rank_sources FROM jsonb_array_elements(v) WITH ORDINALITY a(x,o) WHERE x->>'key' IN ('ranking','ranking_finale') OR x->>'key' LIKE 'ranking_period_%';
 SELECT coalesce(sum((x->>'contribution')::numeric),0) INTO osc_amount FROM jsonb_array_elements(v) x WHERE x->>'key'='osc';
 SELECT coalesce(sum((x->>'contribution')::numeric),0) INTO fixed FROM jsonb_array_elements(rank_sources) x WHERE x->>'key' NOT LIKE 'ranking_period_%';
 SELECT CASE WHEN count(DISTINCT (x->>'contribution')::numeric)=1 THEN min((x->>'contribution')::numeric) ELSE 0 END INTO per_period FROM jsonb_array_elements(rank_sources) x WHERE x->>'key' LIKE 'ranking_period_%';
 NEW.settings:=jsonb_set(NEW.settings,'{ranking}',NEW.settings->'ranking'||jsonb_build_object('supercup_source_contributions',rank_sources,'supercup_contribution',fixed,'supercup_period_contribution',coalesce(per_period,0)),true);
 NEW.settings:=jsonb_set(NEW.settings,'{osc}',NEW.settings->'osc'||jsonb_build_object('supercup_contribution',osc_amount),true);
 RETURN NEW;
END $$;
CREATE TRIGGER a_supercup_sync_plan_funding BEFORE INSERT OR UPDATE OF settings ON public.optsch_joint_season_plans FOR EACH ROW EXECUTE FUNCTION optsch_cup_dates.sync_plan_funding();

CREATE OR REPLACE FUNCTION public.optsch_supercup_funding(p_year integer)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE cfg jsonb; st text; v jsonb; breakdown jsonb; rank_total numeric; total numeric; extra_total numeric; rank_fixed numeric; period_amount numeric; osc_fixed numeric; period_count integer;
BEGIN
 IF auth.uid() IS NULL OR NOT public.optsch_is_module_manager('supercup') THEN RAISE EXCEPTION 'Geen Supercup-beheerrechten' USING ERRCODE='42501'; END IF;
 SELECT settings,status INTO cfg,st FROM public.optsch_joint_season_plans WHERE year=p_year;
 IF NOT FOUND OR NOT (cfg->'ranking'?'supercup_contribution' OR cfg->'ranking'?'supercup_period_contribution' OR cfg->'osc'?'supercup_contribution') THEN RETURN NULL; END IF;
 rank_fixed:=coalesce((cfg#>>'{ranking,supercup_contribution}')::numeric,0);
 period_amount:=coalesce((cfg#>>'{ranking,supercup_period_contribution}')::numeric,0);
 osc_fixed:=coalesce((cfg#>>'{osc,supercup_contribution}')::numeric,0);
 period_count:=coalesce(jsonb_array_length(cfg#>'{ranking,periods}'),0);
 v:=cfg#>'{supercup,qualification_sources}';
 IF optsch_cup_dates.funding_configured(v) THEN
  breakdown:=v;
  SELECT coalesce(sum((x->>'contribution')::numeric),0) INTO rank_total FROM jsonb_array_elements(v) x WHERE x->>'key' IN ('ranking','ranking_finale') OR x->>'key' LIKE 'ranking_period_%';
  total:=optsch_cup_dates.source_total(v);
  extra_total:=total-rank_total-osc_fixed;
 ELSE rank_total:=rank_fixed+period_amount*period_count; total:=rank_total+osc_fixed; extra_total:=0; END IF;
 RETURN jsonb_build_object('sources',breakdown,'target',optsch_cup_dates.source_target(v),'extra_total',extra_total,'year',p_year,'status',st,'ranking_fixed',rank_fixed,'ranking_per_period',period_amount,'period_count',period_count,'ranking_total',rank_total,'osc_total',osc_fixed,'total',total,'shipping_cost',coalesce((cfg#>>'{ranking,supercup_shipping_cost}')::numeric,0),'first_prize',(cfg#>>'{supercup,first_prize}')::numeric,'second_prize',(cfg#>>'{supercup,second_prize}')::numeric,'ranking_total_including_shipping',rank_total+coalesce((cfg#>>'{ranking,supercup_shipping_cost}')::numeric,0));
END $function$
;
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
 cfg:=plan_row.settings; PERFORM optsch_season_internal.validate_variable_rules('ranking',cfg->'ranking'); PERFORM optsch_season_internal.validate_variable_rules('osc',cfg->'osc'); PERFORM optsch_season_internal.validate_variable_rules('supercup',cfg->'supercup'); 
 IF (cfg->'supercup'?'first_prize' OR cfg->'supercup'?'second_prize') AND
 (coalesce((cfg#>>'{supercup,first_prize}')::numeric,0)+coalesce((cfg#>>'{supercup,second_prize}')::numeric,0)) <>
 (CASE WHEN optsch_cup_dates.funding_configured(cfg#>'{supercup,qualification_sources}') THEN optsch_cup_dates.source_total(cfg#>'{supercup,qualification_sources}') ELSE (coalesce((cfg#>>'{ranking,supercup_contribution}')::numeric,0)+coalesce((cfg#>>'{ranking,supercup_period_contribution}')::numeric,0)*coalesce(jsonb_array_length(cfg#>'{ranking,periods}'),0)+coalesce((cfg#>>'{osc,supercup_contribution}')::numeric,0)) END)
 THEN RAISE EXCEPTION 'Supercupprijzen moeten samen gelijk zijn aan de begrote prijsbijdragen'; END IF;
 expected_rounds:=coalesce((cfg#>>'{ranking,round_count}')::int,34);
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
 where id=osc_id; UPDATE osc.seasons SET instellingen_json=instellingen_json||jsonb_build_object('payout_rules',jsonb_strip_nulls(jsonb_build_object('supercup_contribution',cfg#>'{osc,supercup_contribution}','round_pot_percentages',cfg#>'{osc,round_pot_percentages}','preliminary_payout_percentages',cfg#>'{osc,preliminary_payout_percentages}','final_payout_percentages',cfg#>'{osc,final_payout_percentages}','voorronde_payout_percentages',cfg#>'{osc,voorronde_payout_percentages}','kwartfinale_payout_percentages',cfg#>'{osc,kwartfinale_payout_percentages}','halve_finale_payout_percentages',cfg#>'{osc,halve_finale_payout_percentages}'))) WHERE id=osc_id;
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
CREATE OR REPLACE FUNCTION public.optsch_save_joint_plan(p_year integer, p_settings jsonb, p_calendar jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_plan public.optsch_joint_season_plans%rowtype;
begin
 if (select auth.uid()) is null or not exists (
   select 1 from public.profiles p where p.id=(select auth.uid()) and p.role='admin'
 ) then raise exception 'Alleen de hoofdbeheerder kan een concept samenstellen';end if;
 if p_year is null or p_year<2027 or p_year>2100 then raise exception 'Ongeldig seizoenjaar';end if;
 if pg_catalog.jsonb_typeof(p_settings)<>'object'
 or pg_catalog.jsonb_typeof(p_calendar)<>'array'
 or pg_catalog.jsonb_array_length(p_calendar)>125
 then raise exception 'Ongeldige instellingen of speeldagen';end if;
 if not (p_settings ? 'ranking' and p_settings ? 'osc' and p_settings ? 'supercup')
 then raise exception 'Instellingen voor alle drie de competities ontbreken';end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('optsch-joint:'||p_year));
 if exists(select 1 from public.optsch_joint_season_plans where year=p_year and status<>'concept')
 then raise exception 'Het seizoen % is geen concept meer',p_year;end if;
 if exists(select 1 from public.optsch_joint_season_plans
    where year<>p_year and status='concept')
 then raise exception 'Er bestaat al een open conceptseizoen. Rond dat eerst af';end if;
 if exists(select 1 from public.seasons where year=p_year)
    or exists(select 1 from osc.seasons where jaar=p_year)
    or exists(select 1 from public.supercup_editions where year=p_year)
 then raise exception 'Er bestaat al een seizoen % voor minstens één competitie',p_year;end if;


 IF EXISTS(SELECT 1 FROM public.optsch_joint_season_plans p WHERE year=p_year AND (p.settings-'calendar') IS DISTINCT FROM (p_settings-'calendar')) THEN RAISE EXCEPTION 'Wijzig competitie-instellingen in de eigen competitie-app';END IF;

 IF NOT EXISTS(SELECT 1 FROM public.optsch_joint_season_plans p WHERE p.year=p_year) AND (p_settings#>'{supercup,qualification_sources}' IS NULL OR (p_year>2027 AND EXISTS(SELECT 1 FROM public.supercup_editions e WHERE e.year<p_year AND optsch_cup_dates.funding_configured(e.qualification_sources)))) THEN
  p_settings:=jsonb_set(p_settings,'{supercup,qualification_sources}',coalesce((SELECT e.qualification_sources FROM public.supercup_editions e WHERE e.year<p_year ORDER BY e.year DESC LIMIT 1),optsch_cup_dates.default_sources()),true);
 END IF;
 PERFORM optsch_cup_dates.validate_sources(coalesce(p_settings#>'{supercup,qualification_sources}',optsch_cup_dates.default_sources()));
 insert into public.optsch_joint_season_plans(year,status,settings,calendar,created_by)
 values(p_year,'concept',p_settings,p_calendar,(select auth.uid()))
 on conflict(year) do update
 set revision=public.optsch_joint_season_plans.revision+
     case when public.optsch_joint_season_plans.settings is distinct from excluded.settings
       or public.optsch_joint_season_plans.calendar is distinct from excluded.calendar
       then 1 else 0 end,
     settings=excluded.settings,calendar=excluded.calendar,updated_at=now()
 where public.optsch_joint_season_plans.status='concept'
 returning * into v_plan;
 return pg_catalog.jsonb_build_object(
   'id',v_plan.id,'year',v_plan.year,'status',v_plan.status,
   'revision',v_plan.revision
 );
end;
$function$
;
REVOKE ALL ON FUNCTION optsch_cup_dates.funding_configured(jsonb),optsch_cup_dates.source_total(jsonb),optsch_cup_dates.source_target(jsonb),optsch_cup_dates.sync_plan_funding() FROM PUBLIC,anon,authenticated;
UPDATE public.optsch_joint_season_plans p SET settings=jsonb_set(p.settings,'{supercup,qualification_sources}',(SELECT jsonb_agg(x||jsonb_build_object('slots',1,'contribution',CASE x->>'key' WHEN 'ranking' THEN 35 WHEN 'osc' THEN 15 WHEN 'ranking_finale' THEN 0 ELSE 10 END) ORDER BY o) FROM jsonb_array_elements(p.settings#>'{supercup,qualification_sources}') WITH ORDINALITY a(x,o)),true),updated_at=now() WHERE year=2027 AND status='concept' AND NOT optsch_cup_dates.funding_configured(p.settings#>'{supercup,qualification_sources}');
