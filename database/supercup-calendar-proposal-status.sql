-- Project the official Supercup date, or the same proposal as the availability form.
CREATE OR REPLACE FUNCTION public.optsch_play_calendar(p_month date, p_competition text DEFAULT 'all'::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE finish date; can_cash boolean; entries_json jsonb;
BEGIN
 IF auth.uid() IS NULL OR NOT public.optsch_is_approved_user() THEN RAISE EXCEPTION 'Geen toegang tot de speelkalender' USING ERRCODE='42501'; END IF;
 IF p_month IS NULL OR p_month<>date_trunc('month',p_month)::date OR p_month<date '2020-01-01' OR p_month>date '2100-12-01' THEN RAISE EXCEPTION 'Ongeldige kalendermaand'; END IF;
 IF p_competition IS NULL OR p_competition NOT IN ('all','ranking','osc','ohc','supercup','cashgame') THEN RAISE EXCEPTION 'Onbekende competitie'; END IF;
 can_cash:=public.is_cashgame_manager();
 IF p_competition='cashgame' AND NOT can_cash THEN RAISE EXCEPTION 'Geen C-gamebeheerrechten' USING ERRCODE='42501'; END IF;
 finish:=(p_month+interval '1 month')::date;
 WITH rank_schedule AS (
 SELECT 'ranking'::text competition,'ranking:'||t.id AS event_id,(t.round_date AT TIME ZONE 'Europe/Amsterdam')::date AS play_date,to_char(t.round_date AT TIME ZONE 'Europe/Amsterdam','HH24:MI') AS play_time,
 CASE WHEN t.schedule_type IN ('final_confirmed','final_provisional') THEN 'Rankingfinale' ELSE 'Ronde '||coalesce(t.round_number::text,'?')||CASE WHEN nullif(btrim(t.special_name),'') IS NOT NULL THEN ' · '||t.special_name WHEN t.schedule_type='team_event' THEN ' · Team Event' WHEN t.period_end IS NOT NULL THEN ' · Periodeafsluiting '||t.period_end ELSE '' END END AS label,
 CASE WHEN EXISTS(SELECT 1 FROM public.round_results r WHERE r.round_id=t.round_id) OR EXISTS(SELECT 1 FROM public.team_event_players r WHERE r.round_id=t.round_id AND r.finish_position>0) OR (t.schedule_type IN ('final_confirmed','final_provisional') AND EXISTS(SELECT 1 FROM public.final_results f WHERE f.season_id=t.season_id AND f.position=1 AND f.player_id IS NOT NULL)) THEN 'Gespeeld' WHEN t.schedule_type='final_provisional' THEN 'Voorlopig' ELSE 'Gepland' END AS status,
 CASE WHEN t.double_points THEN 'Dubbele punten' ELSE NULL END AS detail
 FROM public.tournament_schedule t WHERE p_competition IN ('all','ranking') AND (t.round_date AT TIME ZONE 'Europe/Amsterdam')::date>=p_month AND (t.round_date AT TIME ZONE 'Europe/Amsterdam')::date<finish
 ), rank_actual AS (
 SELECT 'ranking','round:'||r.id,(r.round_date AT TIME ZONE 'Europe/Amsterdam')::date,to_char(r.round_date AT TIME ZONE 'Europe/Amsterdam','HH24:MI'),'Ronde '||r.round_number||CASE WHEN r.round_type='team_event' THEN ' · Team Event' ELSE '' END,
 CASE WHEN EXISTS(SELECT 1 FROM public.round_results rr WHERE rr.round_id=r.id) OR EXISTS(SELECT 1 FROM public.team_event_players e WHERE e.round_id=r.id AND e.finish_position>0) THEN 'Gespeeld' ELSE 'Gepland' END,CASE WHEN r.double_points THEN 'Dubbele punten' ELSE NULL END
 FROM public.rounds r WHERE p_competition IN ('all','ranking') AND (r.round_date AT TIME ZONE 'Europe/Amsterdam')::date>=p_month AND (r.round_date AT TIME ZONE 'Europe/Amsterdam')::date<finish
 AND NOT EXISTS(SELECT 1 FROM public.tournament_schedule t WHERE t.season_id=r.season_id AND (t.round_id=r.id OR t.round_number=r.round_number))
 ), osc_seasons AS (
 SELECT s.*,EXISTS(SELECT 1 FROM osc.sngs x WHERE x.season_id=s.id AND x.ronde_type='voorronde' AND x.status<>'geannuleerd') AS has_qual,
 (EXISTS(SELECT 1 FROM osc.sngs x WHERE x.season_id=s.id AND x.ronde_type='voorronde' AND x.status<>'geannuleerd') AND NOT EXISTS(SELECT 1 FROM osc.sngs x WHERE x.season_id=s.id AND x.ronde_type='voorronde' AND x.status<>'geannuleerd' AND NOT(coalesce(x.locked,false) OR x.status='afgerond'))) AS qual_final,
 EXISTS(SELECT 1 FROM osc.sngs x WHERE x.season_id=s.id AND x.ronde_type<>'voorronde' AND x.status<>'geannuleerd' AND (x.locked OR x.status='afgerond')) AS later_final
 FROM osc.seasons s WHERE p_competition IN ('all','osc')
 ), osc_actual AS (
 SELECT 'osc','osc:'||x.id,(x.datum AT TIME ZONE 'Europe/Amsterdam')::date,CASE WHEN to_char(x.datum AT TIME ZONE 'UTC','HH24:MI')='00:00' THEN NULL ELSE to_char(x.datum AT TIME ZONE 'Europe/Amsterdam','HH24:MI') END,
 coalesce(nullif(x.naam,''),CASE x.ronde_type WHEN 'voorronde' THEN 'Kwalificatie' WHEN 'kwartfinale' THEN 'Kwartfinale' WHEN 'halve_finale' THEN 'Halve finale' ELSE 'Finale' END),
 CASE WHEN x.status='geannuleerd' THEN 'Geannuleerd' WHEN x.status='afgerond' THEN 'Gespeeld' WHEN x.locked THEN 'Definitief' ELSE 'Voorlopig ingedeeld' END,NULL::text
 FROM osc.sngs x JOIN osc_seasons s ON s.id=x.season_id WHERE x.datum IS NOT NULL AND (x.datum AT TIME ZONE 'Europe/Amsterdam')::date>=p_month AND (x.datum AT TIME ZONE 'Europe/Amsterdam')::date<finish
 ), osc_reserved AS (
 SELECT 'osc','osc-reserve:'||s.id||':'||(v->>'date'),(v->>'date')::date,NULL::text,'Kwalificatie',
 CASE WHEN s.qual_final OR (NOT s.has_qual AND s.later_final) THEN 'Vervallen door indeling' ELSE 'Gereserveerd' END,CASE WHEN v->>'source'='extra' THEN 'Extra dag buiten de speelcyclus' ELSE 'Speelcyclus' END
 FROM osc_seasons s CROSS JOIN LATERAL jsonb_array_elements(CASE WHEN jsonb_typeof(s.instellingen_json->'qualification_reservations')='array' THEN s.instellingen_json->'qualification_reservations' ELSE '[]'::jsonb END) v
 WHERE (v->>'date')::date>=p_month AND (v->>'date')::date<finish
 AND NOT EXISTS(SELECT 1 FROM osc.sngs x WHERE x.season_id=s.id AND x.ronde_type='voorronde' AND (x.datum AT TIME ZONE 'Europe/Amsterdam')::date=(v->>'date')::date AND x.status<>'geannuleerd')
 ), osc_fixed AS (
 SELECT 'osc','osc-date:'||s.id||':'||phase.kind||':'||d.dt,d.dt::date,NULL::text,phase.label,'Gepland',NULL::text
 FROM osc_seasons s CROSS JOIN LATERAL (VALUES
 ('voorronde','Kwalificatie',CASE WHEN jsonb_typeof(s.instellingen_json->'qualification_reservations')='array' THEN '[]'::jsonb ELSE s.instellingen_json#>'{speeldata,ronde1}' END),
 ('kwartfinale','Kwartfinale',coalesce(s.instellingen_json#>'{speeldata,kwartfinale}',s.instellingen_json#>'{speeldata,kwartfinales}')),
 ('halve_finale','Halve finale',coalesce(s.instellingen_json#>'{speeldata,halve_finale}',s.instellingen_json#>'{speeldata,halve_finales}')),('finale','Finale',s.instellingen_json#>'{speeldata,finale}')) phase(kind,label,dates)
 CROSS JOIN LATERAL jsonb_array_elements_text(CASE WHEN jsonb_typeof(phase.dates)='array' THEN phase.dates ELSE '[]'::jsonb END) d(dt)
 WHERE s.status='actief' AND d.dt::date>=p_month AND d.dt::date<finish AND NOT EXISTS(SELECT 1 FROM osc.sngs x WHERE x.season_id=s.id AND x.ronde_type=phase.kind)
 ), ohc_state AS (
 SELECT event_id AS eid,state FROM public.ohc_public_events WHERE p_competition IN ('all','ohc')
 UNION ALL SELECT id,state FROM public.ohc_archive_public WHERE p_competition IN ('all','ohc')
 ), ohc_matches AS (
 SELECT s.eid,s.state,k.key,k.value,split_part(k.key,':',1)::int AS r,split_part(k.key,':',2)::int AS idx,(ln(greatest(2,jsonb_array_length(coalesce(s.state->'draw','[]'))))/ln(2))::int-1 AS last_round
 FROM ohc_state s CROSS JOIN LATERAL jsonb_each(CASE WHEN jsonb_typeof(s.state->'schedule')='object' THEN s.state->'schedule' ELSE '{}'::jsonb END) k
 WHERE k.key ~ '^[0-9]+:[0-9]+$' AND k.value->>'date' ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' AND jsonb_array_length(coalesce(s.state->'draw','[]'))>0
 AND (split_part(k.key,':',1)<>'0' OR (s.state->'draw'->(split_part(k.key,':',2)::int*2)<>'null'::jsonb AND s.state->'draw'->(split_part(k.key,':',2)::int*2+1)<>'null'::jsonb))
 ), ohc_numbered AS (
 SELECT m.*,row_number() OVER(PARTITION BY eid,r ORDER BY value->>'date',coalesce(value->>'time','20:00'),idx) AS duel FROM ohc_matches m
 ), ohc_rows AS (
 SELECT 'ohc','ohc:'||eid||':'||key,(value->>'date')::date,coalesce(nullif(value->>'time',''),'20:00'),CASE WHEN r=last_round AND idx=1 THEN 'Bronsfinale' WHEN r=last_round THEN 'Finale' ELSE 'Ronde '||(r+1)||' · duel '||duel END,
 CASE WHEN state->'results'->>key IS NOT NULL AND state->'results'->>key<>'' THEN 'Gespeeld' WHEN value->>'provisional'='true' OR value->>'requiresAgreement'='true' OR value->>'conditionalOnWinners'='true' THEN 'Voorlopig' ELSE 'Gepland' END,NULL::text FROM ohc_numbered WHERE (value->>'date')::date>=p_month AND (value->>'date')::date<finish
 ), cup_rows AS (
 SELECT 'supercup','cup:'||e.id,d.play_date,CASE WHEN e.date_confirmed_at IS NOT NULL OR e.status='afgerond' THEN to_char(e.start_time,'HH24:MI') ELSE NULL END,'Supercup '||e.year,CASE WHEN e.status='afgerond' THEN 'Gespeeld' WHEN e.date_confirmed_at IS NOT NULL THEN 'Definitief' ELSE 'Voorgestelde datum' END,NULL::text
 FROM public.supercup_editions e CROSS JOIN LATERAL (SELECT CASE WHEN e.date_confirmed_at IS NOT NULL OR e.status='afgerond' OR e.archived_at IS NOT NULL THEN e.event_date ELSE coalesce(optsch_cup_dates.finale_date(e.id)+7,e.event_date) END AS play_date) d
 WHERE p_competition IN ('all','supercup') AND d.play_date>=p_month AND d.play_date<finish
 ), cash_rows AS (
 SELECT 'cashgame','cash-played:'||id,session_date,CASE WHEN manual_start ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}' THEN substring(manual_start FROM 12 FOR 5) ELSE NULL END,'C-game','Gespeeld',NULL::text
 FROM public.cashgame_sessions WHERE can_cash AND p_competition IN ('all','cashgame') AND session_date>=p_month AND session_date<finish
 UNION ALL SELECT 'cashgame','cash-schedule:'||d.dt::date,d.dt::date,to_char(s.start_time,'HH24:MI'),'C-game',CASE WHEN s.game_date IS NOT NULL THEN 'Gepland' ELSE 'Voorstel' END,NULL::text
 FROM generate_series(p_month::timestamp,(finish-1)::timestamp,interval '1 day') d(dt) LEFT JOIN public.cashgame_schedule s ON s.game_date=d.dt::date
 WHERE can_cash AND p_competition IN ('all','cashgame') AND (extract(isodow FROM d.dt)=5 OR s.game_date IS NOT NULL) AND d.dt::date>=(now() AT TIME ZONE 'Europe/Amsterdam')::date AND NOT EXISTS(SELECT 1 FROM public.cashgame_sessions c WHERE c.session_date=d.dt::date)
 ), all_rows AS (
 SELECT * FROM rank_schedule UNION ALL SELECT * FROM rank_actual UNION ALL SELECT * FROM osc_actual UNION ALL SELECT * FROM osc_reserved UNION ALL SELECT * FROM osc_fixed UNION ALL SELECT * FROM ohc_rows UNION ALL SELECT * FROM cup_rows UNION ALL SELECT * FROM cash_rows
 )
 SELECT coalesce(jsonb_agg(jsonb_build_object('id',event_id,'competition',competition,'date',play_date,'time',play_time,'label',label,'status',status,'detail',detail) ORDER BY play_date,play_time NULLS LAST,competition,label,event_id),'[]') INTO entries_json FROM all_rows;
 RETURN jsonb_build_object('entries',entries_json,'cashgame',can_cash);
END $function$
;
