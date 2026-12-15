-- Display preference is separate from identity, results and account names.
CREATE TABLE IF NOT EXISTS optsch_identity_internal.name_preferences (
 user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
 choice text NOT NULL CHECK(choice IN ('full','short')),
 chosen_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE optsch_identity_internal.name_preferences ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON optsch_identity_internal.name_preferences FROM PUBLIC,anon,authenticated;

CREATE OR REPLACE FUNCTION optsch_identity_internal.short_display_name(p_full text,p_first text DEFAULT NULL)
RETURNS text LANGUAGE plpgsql IMMUTABLE SET search_path=''
AS $$
DECLARE full_name text:=btrim(regexp_replace(coalesce(p_full,''),'[[:space:]]+',' ','g'));
 first_name text; surname text; parts text[]; token text; prefix text[]:='{}'; initial text; i int;
BEGIN
 IF full_name='' THEN RETURN 'Onbekend'; END IF;
 IF strpos(full_name,' ')=0 THEN RETURN full_name; END IF;
 IF nullif(btrim(p_first),'') IS NOT NULL AND lower(left(full_name,length(btrim(p_first))+1))=lower(btrim(p_first)||' ') THEN
  first_name:=left(full_name,length(btrim(p_first)));
 ELSE first_name:=split_part(full_name,' ',1); END IF;
 surname:=btrim(substr(full_name,length(first_name)+1));
 parts:=string_to_array(surname,' ');
 FOREACH token IN ARRAY parts LOOP
  IF lower(token)=ANY(ARRAY['de','den','der','van','von','het','ten','ter','''t','te','in','op','aan','bij','v','vd']) AND initial IS NULL THEN
   prefix:=array_append(prefix,lower(token));
  ELSE initial:=upper(left(token,1))||'.'; EXIT; END IF;
 END LOOP;
 IF initial IS NULL THEN initial:=upper(left(parts[cardinality(parts)],1))||'.'; prefix:='{}'; END IF;
 IF prefix=ARRAY['van','der'] OR prefix=ARRAY['van','den'] OR prefix=ARRAY['van','de'] THEN prefix:=ARRAY['vd']; END IF;
 RETURN concat_ws(' ',first_name,nullif(array_to_string(prefix,' '),''),initial);
END $$;

CREATE OR REPLACE FUNCTION optsch_identity_internal.person_display_name(p_person uuid,p_fallback text)
RETURNS text LANGUAGE plpgsql STABLE SET search_path=''
AS $$
DECLARE full_name text; first_hint text; preference text;
BEGIN
 SELECT p.display_name,pr.first_name,np.choice INTO full_name,first_hint,preference
 FROM public.optsch_players p
 LEFT JOIN public.optsch_account_players a ON a.player_id=p.id
 LEFT JOIN public.profiles pr ON pr.id=a.user_id
 LEFT JOIN optsch_identity_internal.name_preferences np ON np.user_id=a.user_id
 WHERE p.id=p_person;
 full_name:=coalesce(nullif(btrim(full_name),''),nullif(btrim(p_fallback),''),'Onbekend');
 IF preference IS DISTINCT FROM 'short' THEN RETURN full_name; END IF;
 RETURN optsch_identity_internal.short_display_name(full_name,first_hint);
END $$;

CREATE OR REPLACE FUNCTION optsch_identity_internal.source_display_name(p_source text,p_id uuid,p_fallback text)
RETURNS text LANGUAGE sql STABLE SET search_path=''
AS $$
 SELECT optsch_identity_internal.person_display_name((SELECT s.player_id FROM public.optsch_player_sources s WHERE s.source=p_source AND s.source_player_id=p_id),p_fallback)
$$;

CREATE OR REPLACE FUNCTION optsch_identity_internal.ohc_display_name(p_event uuid,p_local text,p_fallback text)
RETURNS text LANGUAGE sql STABLE SET search_path=''
AS $$
 SELECT optsch_identity_internal.person_display_name((SELECT s.player_id FROM public.optsch_external_player_sources s
  WHERE s.source='ohc' AND s.source_ref=p_event::text||':'||p_local AND s.verified AND NOT s.private),p_fallback)
$$;

CREATE OR REPLACE FUNCTION public.optsch_my_name_privacy(p_choice text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=''
AS $$
DECLARE me public.profiles%rowtype; full_name text; short_name text; selected text;
BEGIN
 IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Log eerst in' USING ERRCODE='42501'; END IF;
 SELECT * INTO me FROM public.profiles WHERE id=auth.uid();
 IF NOT FOUND OR me.role NOT IN ('admin','player','host') THEN
  IF p_choice IS NOT NULL THEN RAISE EXCEPTION 'Account wacht op goedkeuring' USING ERRCODE='42501'; END IF;
  RETURN jsonb_build_object('approved',false,'needs_choice',false);
 END IF;
 SELECT p.display_name INTO full_name FROM public.optsch_account_players a JOIN public.optsch_players p ON p.id=a.player_id WHERE a.user_id=me.id;
 full_name:=coalesce(nullif(btrim(full_name),''),nullif(btrim(concat_ws(' ',me.first_name,me.last_name)),''),nullif(btrim(me.display_name),''),'Onbekend');
 short_name:=optsch_identity_internal.short_display_name(full_name,me.first_name);
 IF p_choice IS NOT NULL THEN
  IF p_choice NOT IN ('full','short') THEN RAISE EXCEPTION 'Ongeldige weergavenaam'; END IF;
  INSERT INTO optsch_identity_internal.name_preferences(user_id,choice) VALUES(me.id,p_choice)
  ON CONFLICT(user_id) DO UPDATE SET choice=excluded.choice,chosen_at=now();
 END IF;
 SELECT choice INTO selected FROM optsch_identity_internal.name_preferences WHERE user_id=me.id;
 RETURN jsonb_build_object('approved',true,'needs_choice',selected IS NULL,'choice',coalesce(selected,'full'),'full_name',full_name,'short_name',short_name);
END $$;
REVOKE ALL ON FUNCTION public.optsch_my_name_privacy(text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.optsch_my_name_privacy(text) TO authenticated;

-- Public-facing name lookup never returns a hidden full name.
CREATE OR REPLACE FUNCTION public.optsch_list_display_names(p_source text)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=''
AS $$
BEGIN
 IF auth.uid() IS NULL OR NOT public.optsch_is_approved_user() THEN RAISE EXCEPTION 'Geen toegang' USING ERRCODE='42501'; END IF;
 IF p_source='ranking' THEN
  RETURN (SELECT coalesce(jsonb_object_agg(p.id::text,optsch_identity_internal.source_display_name('ranking',p.id,coalesce(nullif(p.preferred_name,''),p.name))),'{}'::jsonb) FROM public.players p);
 ELSIF p_source='osc' THEN
  RETURN (SELECT coalesce(jsonb_object_agg(p.id::text,optsch_identity_internal.source_display_name('osc',p.id,p.naam)),'{}'::jsonb) FROM osc.players p);
 ELSIF p_source='ohc' THEN
  RETURN (SELECT coalesce(jsonb_object_agg(e.source_ref,optsch_identity_internal.person_display_name(CASE WHEN e.verified AND NOT e.private THEN e.player_id END, p.display_name)),'{}'::jsonb)
   FROM public.optsch_external_player_sources e JOIN public.optsch_players p ON p.id=e.player_id WHERE e.source='ohc' AND NOT e.private);
 ELSIF p_source='supercup' THEN
  RETURN (SELECT coalesce(jsonb_object_agg(q.id::text,optsch_identity_internal.person_display_name(coalesce((SELECT p.id FROM public.optsch_players p WHERE p.id=q.player_id),(SELECT s.player_id FROM public.optsch_player_sources s WHERE s.source='ranking' AND s.source_player_id=q.player_id)),q.player_name_snapshot)),'{}'::jsonb) FROM public.supercup_qualifiers q WHERE q.player_id IS NOT NULL);
 ELSE RAISE EXCEPTION 'Onbekende competitie'; END IF;
END $$;
REVOKE ALL ON FUNCTION public.optsch_list_display_names(text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.optsch_list_display_names(text) TO authenticated;
REVOKE ALL ON FUNCTION optsch_identity_internal.short_display_name(text,text),optsch_identity_internal.person_display_name(uuid,text),optsch_identity_internal.source_display_name(text,uuid,text),optsch_identity_internal.ohc_display_name(uuid,text,text) FROM PUBLIC,anon,authenticated;

-- Name-aware projections keep original historical records unchanged.
CREATE OR REPLACE VIEW public.optsch_ranking_display_players AS
SELECT p.id,p.season_id,
 CASE WHEN public.optsch_is_module_manager('ranking') THEN p.name ELSE optsch_identity_internal.source_display_name('ranking',p.id,coalesce(nullif(p.preferred_name,''),p.name)) END AS name,
 p.active,p.created_at,
 CASE WHEN public.optsch_is_module_manager('ranking') THEN p.preferred_name ELSE optsch_identity_internal.source_display_name('ranking',p.id,coalesce(nullif(p.preferred_name,''),p.name)) END AS preferred_name,
 CASE WHEN public.optsch_is_module_manager('ranking') OR EXISTS(SELECT 1 FROM public.profiles pr WHERE pr.id=auth.uid() AND pr.player_id=p.id) THEN p.payment_code ELSE NULL END AS payment_code,
 optsch_identity_internal.source_display_name('ranking',p.id,coalesce(nullif(p.preferred_name,''),p.name)) AS public_display_name
FROM public.players p WHERE public.optsch_is_approved_user() OR public.optsch_is_module_manager('ranking');
REVOKE ALL ON public.optsch_ranking_display_players FROM PUBLIC,anon,authenticated;
GRANT SELECT ON public.optsch_ranking_display_players TO authenticated;

CREATE OR REPLACE FUNCTION optsch_identity_internal.ohc_display_state(p_event uuid,p_state jsonb)
RETURNS jsonb LANGUAGE sql STABLE SET search_path=''
AS $$
 SELECT CASE WHEN jsonb_typeof(p_state->'players')='array' THEN jsonb_set(p_state,'{players}',
   coalesce((SELECT jsonb_agg(jsonb_set(x.value,'{name}',to_jsonb(optsch_identity_internal.ohc_display_name(p_event,x.value->>'id',x.value->>'name')),true) ORDER BY x.ordinality)
     FROM jsonb_array_elements(p_state->'players') WITH ORDINALITY x),'[]'::jsonb),true) ELSE p_state END
$$;
REVOKE ALL ON FUNCTION optsch_identity_internal.ohc_display_state(uuid,jsonb) FROM PUBLIC,anon,authenticated;

CREATE OR REPLACE FUNCTION public.optsch_ohc_display_event(p_archive_id uuid DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=''
AS $$
BEGIN
 IF auth.uid() IS NULL OR NOT public.optsch_is_approved_user() THEN RAISE EXCEPTION 'Geen toegang' USING ERRCODE='42501'; END IF;
 IF p_archive_id IS NULL THEN
  RETURN (SELECT jsonb_build_object('event_id',e.event_id,'state',optsch_identity_internal.ohc_display_state(e.event_id,e.state)) FROM public.ohc_public_events e WHERE e.slug='2026');
 ELSE
  RETURN (SELECT jsonb_build_object('id',b.id,'title',b.title,'archived_at',b.archived_at,'state',optsch_identity_internal.ohc_display_state(a.source_event_id,b.state)) FROM public.ohc_archive_public b JOIN public.ohc_archives a ON a.id=b.id WHERE b.id=p_archive_id);
 END IF;
END $$;
REVOKE ALL ON FUNCTION public.optsch_ohc_display_event(uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.optsch_ohc_display_event(uuid) TO authenticated;

CREATE OR REPLACE VIEW public.optsch_supercup_display_qualifiers AS
SELECT q.id,q.edition_id,q.qualification,q.player_id,
 optsch_identity_internal.person_display_name(coalesce((SELECT p.id FROM public.optsch_players p WHERE p.id=q.player_id),(SELECT s.player_id FROM public.optsch_player_sources s WHERE s.source='ranking' AND s.source_player_id=q.player_id)),q.player_name_snapshot) AS player_name_snapshot,
 q.source_season_id,q.finish_position,q.created_at,q.source_position
FROM public.supercup_qualifiers q WHERE public.optsch_is_approved_user();
REVOKE ALL ON public.optsch_supercup_display_qualifiers FROM PUBLIC,anon,authenticated;
GRANT SELECT ON public.optsch_supercup_display_qualifiers TO authenticated;

CREATE OR REPLACE FUNCTION public.optsch_my_competition_history()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE me public.profiles%rowtype; person uuid; rank_ids uuid[]; osc_ids text[]; ohc_refs text[]; rank_data jsonb; osc_data jsonb; cup_data jsonb; ohc_data jsonb:='[]'; ev record; own_ids text[]; slots text[]; nxt text[]; semi_losers text[]; losses text[]; a text; b text; w text; opp text; my_id text; match_key text; depth int; i int; total int; match_rows jsonb; label text; outcome text; opponent_name text;
BEGIN
 IF auth.uid() IS NULL OR NOT public.optsch_is_approved_user() THEN RAISE EXCEPTION 'Geen toegang tot spelersprofiel' USING ERRCODE='42501';END IF;
 SELECT * INTO STRICT me FROM public.profiles WHERE id=auth.uid();
 SELECT player_id INTO person FROM public.optsch_account_players WHERE user_id=me.id;
 IF person IS NULL THEN SELECT player_id INTO person FROM public.optsch_player_sources WHERE source='ranking' AND source_player_id=me.player_id;END IF;
 SELECT coalesce(array_agg(DISTINCT id),'{}'::uuid[]) INTO rank_ids FROM (SELECT me.player_id AS id WHERE me.player_id IS NOT NULL UNION SELECT source_player_id FROM public.optsch_player_sources WHERE source='ranking' AND player_id=person) ids;
 SELECT coalesce(array_agg(DISTINCT id),'{}'::text[]) INTO osc_ids FROM (SELECT source_player_id::text AS id FROM public.optsch_player_sources WHERE source='osc' AND player_id=person UNION SELECT source_player_id FROM public.optsch_profile_links WHERE user_id=me.id AND source='osc') ids;
 SELECT coalesce(array_agg(DISTINCT id),'{}'::text[]) INTO ohc_refs FROM (SELECT source_ref AS id FROM public.optsch_external_player_sources WHERE source='ohc' AND player_id=person AND verified AND NOT private UNION SELECT source_player_id FROM public.optsch_profile_links WHERE user_id=me.id AND source='ohc') ids;
 WITH results AS (
 SELECT r.season_id,r.round_id,r.round_number,ro.round_date AS played_at,r.position,ro.player_count AS field_size,public.optsch_round_score(r.season_id,r.position,ro.player_count,ro.double_points) AS points,r.prize,coalesce(ro.double_points,false) AS double_points,'normal'::text AS kind,NULL::integer AS team_position,NULL::text AS team_name,NULL::text AS table_name
 FROM public.round_results r JOIN public.rounds ro ON ro.id=r.round_id WHERE r.player_id=ANY(rank_ids) AND r.position>0 AND coalesce(ro.round_type,'normal')<>'team_event'
 UNION ALL
 SELECT t.season_id,t.round_id,ro.round_number,ro.round_date,t.finish_position,tt.player_count,te.ranking_points,t.prize,coalesce(ro.double_points,false),'team_event',te.final_position,te.team_name,tt.name
 FROM public.team_event_players t JOIN public.rounds ro ON ro.id=t.round_id JOIN public.team_event_teams te ON te.id=t.team_id LEFT JOIN public.team_event_tournaments tt ON tt.id=t.tournament_id
 WHERE t.player_id=ANY(rank_ids) AND t.finish_position>0 AND te.final_position IS NOT NULL AND (SELECT count(*) FROM public.team_event_players x WHERE x.team_id=te.id)=2 AND NOT EXISTS(SELECT 1 FROM public.team_event_players x WHERE x.team_id=te.id AND x.finish_position IS NULL)
 )
 SELECT coalesce(jsonb_agg(jsonb_build_object('year',s.year,'name',s.name,'active',s.is_active,'best_results_count',s.best_results_count,
 'results',(SELECT coalesce(jsonb_agg(jsonb_build_object('round',r.round_number,'date',r.played_at,'position',r.position,'field_size',r.field_size,'points',r.points,'prize',CASE WHEN public.optsch_is_module_manager('ranking') AND me.financial_stats_enabled THEN r.prize ELSE NULL END,'itm',coalesce(r.prize,0)>0,'double_points',r.double_points,'kind',r.kind,'team_position',r.team_position,'team_name',r.team_name,'table_name',r.table_name) ORDER BY r.round_number DESC,r.position),'[]') FROM results r WHERE r.season_id=s.id),
 'finale',(SELECT coalesce(jsonb_agg(jsonb_build_object('position',f.position,'prize',CASE WHEN public.optsch_is_module_manager('ranking') AND me.financial_stats_enabled THEN f.prize ELSE NULL END,'itm',coalesce(f.prize,0)>0) ORDER BY f.position),'[]') FROM public.final_results f WHERE f.season_id=s.id AND f.player_id=ANY(rank_ids) AND f.position>0),
 'snapshot_position',(SELECT min(q.rank_position) FROM public.finale_qualifications q WHERE q.season_id=s.id AND q.player_id=ANY(rank_ids)),
 'linked_records',(SELECT count(*) FROM public.players p WHERE p.season_id=s.id AND p.id=ANY(rank_ids))) ORDER BY s.year DESC),'[]') INTO rank_data
 FROM public.seasons s WHERE EXISTS(SELECT 1 FROM public.players p WHERE p.season_id=s.id AND p.id=ANY(rank_ids));
 SELECT coalesce(jsonb_agg(jsonb_build_object('year',s.jaar,'name',s.naam,'status',s.status,
 'results',(SELECT coalesce(jsonb_agg(jsonb_build_object('round',sn.ronde_type,'title',sn.naam,'date',sn.datum,'position',sp.eindpositie,'field_size',(SELECT count(*) FROM osc.sng_players x WHERE x.sng_id=sn.id),'qualified',sp.geplaatst,'busts',sp.busts,'status',sn.status,'prize',CASE WHEN public.optsch_is_module_manager('osc') THEN sp.payout ELSE NULL END) ORDER BY sn.datum DESC NULLS LAST,sn.naam),'[]') FROM osc.sng_players sp JOIN osc.sngs sn ON sn.id=sp.sng_id WHERE sn.season_id=s.id AND sp.player_id::text=ANY(osc_ids))) ORDER BY s.jaar DESC NULLS LAST),'[]') INTO osc_data
 FROM osc.seasons s WHERE EXISTS(SELECT 1 FROM osc.players p WHERE p.season_id=s.id AND p.id::text=ANY(osc_ids));
 SELECT coalesce(jsonb_agg(jsonb_build_object('year',e.year,'date',CASE WHEN e.archived_at IS NOT NULL OR e.date_confirmed_at IS NOT NULL THEN e.event_date ELSE NULL END,'status',e.status,'archived',e.archived_at IS NOT NULL,'qualification',q.qualification,'qualification_label',(SELECT x->>'label' FROM jsonb_array_elements(e.qualification_sources) x WHERE x->>'key'=q.qualification),'position',q.finish_position) ORDER BY e.year DESC),'[]')
 INTO cup_data FROM public.supercup_qualifiers q JOIN public.supercup_editions e ON e.id=q.edition_id WHERE q.player_id=person OR q.player_id=ANY(rank_ids);
 FOR ev IN
 SELECT e.event_id AS source_event_id,e.event_id AS edition_id,coalesce(nullif(e.state#>>'{settings,title}',''),e.slug) AS title,e.state,false AS archived,e.updated_at AS sort_date FROM public.ohc_public_events e
 UNION ALL SELECT a.source_event_id,b.id,b.title,b.state,true,b.archived_at FROM public.ohc_archive_public b JOIN public.ohc_archives a ON a.id=b.id
 ORDER BY sort_date DESC
 LOOP
 IF jsonb_typeof(ev.state->'players') IS DISTINCT FROM 'array' THEN CONTINUE;END IF;
 SELECT array_agg(x->>'id') INTO own_ids FROM jsonb_array_elements(ev.state->'players') x WHERE ev.source_event_id::text||':'||(x->>'id')=ANY(ohc_refs);
 IF coalesce(cardinality(own_ids),0)=0 THEN CONTINUE;END IF;
 match_rows:='[]';semi_losers:='{}';
 IF jsonb_typeof(ev.state->'draw')='array' THEN
 SELECT array_agg(CASE WHEN jsonb_typeof(x.value)='string' THEN x.value#>>'{}' ELSE NULL END ORDER BY x.ordinality) INTO slots FROM jsonb_array_elements(ev.state->'draw') WITH ORDINALITY x;
 ELSE slots:='{}';END IF;
 total:=coalesce(cardinality(slots),0);depth:=0;
 WHILE coalesce(cardinality(slots),0)>=2 AND depth<10 LOOP
 nxt:='{}';losses:='{}';
 FOR i IN 0..(cardinality(slots)/2-1+CASE WHEN cardinality(slots)=2 AND total>=4 AND cardinality(semi_losers)=2 THEN 1 ELSE 0 END) LOOP
 IF cardinality(slots)=2 AND i=1 THEN a:=semi_losers[1];b:=semi_losers[2];label:='Bronsfinale';
 ELSE a:=slots[2*i+1];b:=slots[2*i+2];label:=CASE cardinality(slots) WHEN 2 THEN 'Finale' WHEN 4 THEN 'Halve finale' WHEN 8 THEN 'Kwartfinale' ELSE 'Ronde '||(depth+1) END;END IF;
 match_key:=depth||':'||i;w:=ev.state->'results'->>match_key;
 IF w IS NULL OR NOT ((a IS NOT NULL AND w=a) OR (b IS NOT NULL AND w=b)) THEN w:=NULL;END IF;
 IF depth=0 AND (a IS NULL)<>(b IS NULL) THEN w:=coalesce(a,b);END IF;
 IF a=ANY(own_ids) OR b=ANY(own_ids) THEN
 my_id:=CASE WHEN a=ANY(own_ids) THEN a ELSE b END;opp:=CASE WHEN my_id=a THEN b ELSE a END;
 outcome:=CASE WHEN depth=0 AND opp IS NULL THEN 'Vrijloting' WHEN w=my_id THEN 'Gewonnen' WHEN w IS NOT NULL THEN 'Verloren' WHEN opp IS NULL THEN 'Wacht op tegenstander' ELSE 'Nog te spelen' END;
 SELECT optsch_identity_internal.ohc_display_name(ev.source_event_id,x->>'id',x->>'name') INTO opponent_name FROM jsonb_array_elements(ev.state->'players') x WHERE x->>'id'=opp LIMIT 1;
 match_rows:=match_rows||jsonb_build_array(jsonb_build_object('key',match_key,'round',label,'opponent',opponent_name,'outcome',outcome,'score',ev.state#>>ARRAY['settings','resultText',match_key],'date',ev.state#>>ARRAY['schedule',match_key,'date'],'time',ev.state#>>ARRAY['schedule',match_key,'time'],'provisional',ev.state#>ARRAY['schedule',match_key,'provisional']));
 END IF;
 IF NOT (cardinality(slots)=2 AND i=1) THEN nxt:=array_append(nxt,w);losses:=array_append(losses,CASE WHEN w IS NOT NULL AND a IS NOT NULL AND b IS NOT NULL THEN CASE WHEN w=a THEN b ELSE a END ELSE NULL END);END IF;
 END LOOP;
 IF cardinality(slots)=4 THEN semi_losers:=losses;END IF;
 slots:=nxt;depth:=depth+1;
 END LOOP;
 ohc_data:=ohc_data||jsonb_build_array(jsonb_build_object('edition',ev.edition_id,'title',ev.title,'archived',ev.archived,'status',ev.state#>>'{settings,status}','results',match_rows));
 END LOOP;
 RETURN jsonb_build_object('ranking',rank_data,'osc',osc_data,'ohc',ohc_data,'supercup',cup_data,'financial_stats_enabled',public.optsch_is_module_manager('ranking') AND coalesce(me.financial_stats_enabled,false),'osc_financial_enabled',public.optsch_is_module_manager('osc'),'linked',jsonb_build_object('ranking',cardinality(rank_ids)>0,'osc',cardinality(osc_ids)>0,'ohc',cardinality(ohc_refs)>0,'supercup',jsonb_array_length(cup_data)>0));
END
$function$
;

CREATE OR REPLACE FUNCTION public.optsch_my_profile_dashboard()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
 me public.profiles%rowtype;
 v_ranking jsonb;
 v_osc jsonb;
 v_ohc jsonb;
 v_cup jsonb;
 v_links jsonb;
 v_requests jsonb;
 v_person_id uuid;
begin
 if not public.optsch_is_approved_user() then
  raise exception 'Je account wacht nog op goedkeuring';end if;
 select * into me from public.profiles where id=(select auth.uid());
 if not found then raise exception 'Geen profiel gevonden';end if;
 select ac.player_id into v_person_id from public.optsch_account_players ac
 where ac.user_id=me.id;
 if v_person_id is null and me.player_id is not null then
   select source.player_id into v_person_id
   from public.optsch_player_sources source
   where source.source='ranking' and source.source_player_id=me.player_id;
 end if;
 select coalesce(pg_catalog.jsonb_agg(e.payload order by e.date_at),'[]'::jsonb) into v_ranking
 from(
  select distinct r.id,r.round_date date_at,
    pg_catalog.jsonb_build_object(
      'title','Ranking Ronde '||r.round_number,
      'date',r.round_date,'round',r.round_number,
      'status',entry.status,'season',s.year,
      'type',coalesce(r.round_type,'normal')
    ) payload
  from public.round_entries entry
  join public.rounds r on r.id=entry.round_id
  join public.seasons s on s.id=r.season_id
  where r.round_date>=now()-interval '1 day' and s.is_active
   and (
       entry.player_id=me.player_id or
       exists(select 1 from public.optsch_player_sources canonical
              where canonical.source='ranking' and canonical.player_id=v_person_id
              and canonical.source_player_id=entry.player_id) or
       exists(
         select 1 from public.optsch_player_sources oldrank
         join public.optsch_player_sources newrank on
           newrank.player_id=oldrank.player_id and newrank.source='ranking'
         where oldrank.source='ranking' and oldrank.source_player_id=me.player_id
         and newrank.source_player_id=entry.player_id
       )
   )
 ) e;
 select coalesce(pg_catalog.jsonb_agg(e.payload order by e.date_at),'[]'::jsonb) into v_osc
 from(
  select distinct s.id,s.datum date_at,
    pg_catalog.jsonb_build_object(
      'title','OSC · '||s.naam,
      'date',s.datum,'status',sp.status,'season',season.jaar
    ) payload
  from osc.sng_players sp
  join osc.sngs s on s.id=sp.sng_id
  join osc.seasons season on season.id=s.season_id
  where (
    exists(select 1 from public.optsch_player_sources canonical
      where canonical.source='osc' and canonical.player_id=v_person_id
        and canonical.source_player_id=sp.player_id) or
    exists(
      select 1 from public.optsch_player_sources ranking_link
      join public.optsch_player_sources osc_link
        on osc_link.player_id=ranking_link.player_id and osc_link.source='osc'
      where ranking_link.source='ranking'
        and ranking_link.source_player_id=me.player_id
        and osc_link.source_player_id=sp.player_id
    ) or exists(
      select 1 from public.optsch_profile_links manual_link
      where manual_link.user_id=me.id and manual_link.source='osc'
        and manual_link.source_player_id=sp.player_id::text
    )
  )
    and s.datum>=now()-interval '1 day'
    and s.status<>'afgerond'
 ) e;
 select coalesce(pg_catalog.jsonb_agg(
    pg_catalog.jsonb_build_object(
     'event_id',e.event_id,'slug',e.slug,
     'draw',e.state->'draw','players',optsch_identity_internal.ohc_display_state(e.event_id,e.state)->'players',
     'results',e.state->'results','schedule',e.state->'schedule'
    ) order by e.slug),'[]'::jsonb) into v_ohc
 from public.ohc_public_events e
 where exists(
   select 1 from public.optsch_external_player_sources auto
   where auto.source='ohc' and auto.verified=true
     and auto.player_id=v_person_id
     and auto.source_ref like e.event_id::text||':%'
     and exists(
       select 1 from pg_catalog.jsonb_array_elements(coalesce(e.state->'players','[]'::jsonb)) p
       where p->>'id'=pg_catalog.split_part(auto.source_ref,':',2)
     )
 ) or exists(
   select 1 from public.optsch_profile_links l
   where l.user_id=me.id and l.source='ohc'
     and l.source_player_id like e.event_id::text||':%'
     and exists(
       select 1 from pg_catalog.jsonb_array_elements(coalesce(e.state->'players','[]'::jsonb)) p
       where p->>'id'=pg_catalog.split_part(l.source_player_id,':',2)
     )
 );
 select coalesce(pg_catalog.jsonb_agg(
   pg_catalog.jsonb_build_object(
     'title','Supercup '||e.year,
     'date',e.event_date,'status',e.status,'qualification',q.qualification,'qualification_label',(SELECT x->>'label' FROM jsonb_array_elements(e.qualification_sources) x WHERE x->>'key'=q.qualification),
     'season',e.year
   ) order by e.year),'[]'::jsonb) into v_cup
 from public.supercup_qualifiers q
 join public.supercup_editions e on e.id=q.edition_id
 where e.archived_at is null and (
    q.player_id=v_person_id
    or q.player_id=me.player_id
    or exists(select 1 from public.optsch_player_sources canonical
       where canonical.source='ranking' and canonical.player_id=v_person_id
        and canonical.source_player_id=q.player_id)
    or exists(
      select 1 from public.optsch_player_sources oldrank
      join public.optsch_player_sources newrank on
        newrank.player_id=oldrank.player_id and newrank.source='ranking'
      where oldrank.source='ranking' and oldrank.source_player_id=me.player_id
        and newrank.source_player_id=q.player_id
    )
 );
 select coalesce(pg_catalog.jsonb_agg(
    pg_catalog.jsonb_build_object('source',l.source,'source_player_id',l.source_player_id)
    order by l.source,l.source_player_id),'[]'::jsonb) into v_links
 from (
   select manual.source,manual.source_player_id
   from public.optsch_profile_links manual where manual.user_id=me.id
   union
   select 'osc'::text,osc_link.source_player_id::text
   from public.optsch_player_sources ranking_link
   join public.optsch_player_sources osc_link
     on osc_link.player_id=ranking_link.player_id and osc_link.source='osc'
   where ranking_link.source='ranking'
     and ranking_link.source_player_id=me.player_id
   union
   select 'osc'::text,osc_source.source_player_id::text
   from public.optsch_player_sources osc_source
   where osc_source.source='osc' and osc_source.player_id=v_person_id
   union
   select 'ohc'::text,ohc_source.source_ref
   from public.optsch_external_player_sources ohc_source
   where ohc_source.source='ohc' and ohc_source.player_id=v_person_id
     and ohc_source.verified
 ) l;
 select coalesce(pg_catalog.jsonb_agg(
    pg_catalog.jsonb_build_object('source',source,'status',status)
   order by source),'[]'::jsonb) into v_requests
 from public.optsch_profile_link_requests where user_id=me.id;

 return pg_catalog.jsonb_build_object(
  'profile',pg_catalog.jsonb_build_object(
    'first_name',me.first_name,'last_name',me.last_name,
    'display_name',me.display_name,'email',me.email,
    'role',me.role,'ranking_player_id',me.player_id,
    'canonical_player_id',v_person_id
  ),
  'ranking',v_ranking,'osc',v_osc,'ohc',v_ohc,
  'supercup',v_cup,'links',v_links,'requests',v_requests
 );
end;
$function$
;

CREATE OR REPLACE FUNCTION public.optsch_osc_player_overview()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE my_person uuid; result jsonb;
BEGIN
 IF auth.uid() IS NULL OR NOT public.optsch_is_approved_user() THEN
  RAISE EXCEPTION 'Geen toegang tot het OSC-spelersoverzicht' USING ERRCODE='42501';
 END IF;
 SELECT a.player_id INTO my_person FROM public.optsch_account_players a WHERE a.user_id=auth.uid();
 IF my_person IS NULL THEN
  SELECT ps.player_id INTO my_person FROM public.profiles p JOIN public.optsch_player_sources ps ON ps.source='ranking' AND ps.source_player_id=p.player_id WHERE p.id=auth.uid();
 END IF;
 WITH seasons AS (
  SELECT id,jaar,naam,status FROM osc.seasons WHERE lower(status) IN ('actief','gearchiveerd','afgerond')
 ), players AS (
  SELECT p.id,p.season_id,optsch_identity_internal.source_display_name('osc',p.id,p.naam) AS naam,p.status,
  coalesce(ps.player_id=my_person,false) AS mine
  FROM osc.players p JOIN seasons s ON s.id=p.season_id
  LEFT JOIN public.optsch_player_sources ps ON ps.source='osc' AND ps.source_player_id=p.id
  WHERE lower(trim(coalesce(p.naam,''))) NOT IN ('test','') AND coalesce(p.naam,'') !~* '^afgemeld([[:space:]]|$)'
   AND (lower(coalesce(p.status,'')) NOT IN ('inactief','afgemeld','geannuleerd') OR EXISTS(SELECT 1 FROM osc.sng_players sp JOIN osc.sngs sn ON sn.id=sp.sng_id WHERE sp.player_id=p.id AND sn.status='afgerond' AND sp.eindpositie>0))
 ), rounds AS (
  SELECT r.id,r.season_id,r.ronde_type,r.status,r.sort_order FROM osc.rounds r JOIN seasons s ON s.id=r.season_id
 ), published AS (
  SELECT sn.id,sn.season_id,sn.round_id,sn.naam,sn.ronde_type,sn.status,
   (sn.datum AT TIME ZONE 'Europe/Amsterdam')::date AS datum
  FROM osc.sngs sn JOIN seasons s ON s.id=sn.season_id
  WHERE sn.locked IS TRUE OR sn.status IN ('afgerond','bezig')
 ), records AS (
  SELECT sn.id AS sng_id,p.id AS player_id,p.naam AS name,p.mine,
   CASE WHEN sn.status='afgerond' AND sp.eindpositie>0 THEN sp.eindpositie END AS position,
   CASE WHEN sn.status='afgerond' AND sp.eindpositie>0 THEN sp.busts END AS busts,
   CASE WHEN sn.status='afgerond' AND sp.eindpositie>0 AND sn.ronde_type<>'finale'
     AND (r.status='afgerond' OR (NOT EXISTS(SELECT 1 FROM osc.sngs pending WHERE pending.round_id=r.id AND pending.status NOT IN ('afgerond','geannuleerd')) AND EXISTS(SELECT 1 FROM osc.activity_logs l WHERE l.season_id=r.season_id AND l.actie='qualification_calculated' AND l.details_json->>'ronde_type'=r.ronde_type AND l.created_at>=(SELECT max(x.created_at) FROM osc.sngs x WHERE x.round_id=r.id))) OR EXISTS(SELECT 1 FROM osc.rounds nr JOIN osc.sngs ns ON ns.round_id=nr.id JOIN osc.sng_players np ON np.sng_id=ns.id WHERE nr.season_id=sn.season_id AND nr.sort_order>r.sort_order AND np.player_id=p.id AND (ns.locked OR ns.status IN ('afgerond','bezig')))) THEN sp.geplaatst END AS qualified
  FROM published sn JOIN osc.sng_players sp ON sp.sng_id=sn.id JOIN players p ON p.id=sp.player_id JOIN rounds r ON r.id=sn.round_id
 ), per_season AS (
  SELECT s.jaar AS year,s.naam AS name,s.status,
  coalesce((SELECT jsonb_agg(jsonb_build_object('id',p.id,'name',p.naam,'mine',p.mine) ORDER BY lower(p.naam),p.id) FROM players p WHERE p.season_id=s.id),'[]'::jsonb) participants,
  coalesce((SELECT jsonb_agg(jsonb_build_object('type',r.ronde_type,'status',r.status,'order',r.sort_order,
   'sngs',coalesce((SELECT jsonb_agg(jsonb_build_object('title',sn.naam,'date',sn.datum,'status',sn.status,'players',coalesce((SELECT jsonb_agg(jsonb_build_object('player_id',a.player_id,'name',a.name,'mine',a.mine,'position',a.position,'busts',a.busts,'qualified',a.qualified) ORDER BY a.position NULLS LAST,lower(a.name),a.player_id) FROM records a WHERE a.sng_id=sn.id),'[]'::jsonb)) ORDER BY sn.datum NULLS LAST,sn.naam,sn.id) FROM published sn WHERE sn.round_id=r.id),'[]'::jsonb))
   ORDER BY r.sort_order) FROM rounds r WHERE r.season_id=s.id),'[]'::jsonb) rounds
  FROM seasons s
 )
 SELECT jsonb_build_object('can_manage',public.optsch_is_module_manager('osc'),'seasons',coalesce((SELECT jsonb_agg(to_jsonb(s) ORDER BY s.year DESC NULLS LAST,s.name) FROM per_season s),'[]'::jsonb)) INTO result;
 RETURN result;
END
$function$
;

CREATE OR REPLACE FUNCTION public.optsch_xp_rankings()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE ref_year integer; my_person uuid; result jsonb;
BEGIN
 IF auth.uid() IS NULL OR NOT public.optsch_is_approved_user() THEN RAISE EXCEPTION 'Geen toegang tot XP-klassement' USING ERRCODE='42501';END IF;
 SELECT a.player_id INTO my_person FROM public.optsch_account_players a WHERE a.user_id=auth.uid();
 IF my_person IS NULL THEN SELECT ps.player_id INTO my_person FROM public.profiles p JOIN public.optsch_player_sources ps ON ps.source='ranking' AND ps.source_player_id=p.player_id WHERE p.id=auth.uid();END IF;
 ref_year:=extract(year from now() AT TIME ZONE 'Europe/Amsterdam')::int;
 WITH entries AS MATERIALIZED(SELECT * FROM optsch_xp.entries()),
 yearly AS (
 SELECT e.person_id,e.season_year,sum(e.xp)::integer xp,
 coalesce(sum(e.xp) FILTER(WHERE e.competition='ranking'),0)::integer ranking,
 coalesce(sum(e.xp) FILTER(WHERE e.competition='osc'),0)::integer osc,
 coalesce(sum(e.xp) FILTER(WHERE e.competition='ohc'),0)::integer ohc,
 coalesce(sum(e.xp) FILTER(WHERE e.competition='supercup'),0)::integer supercup
 FROM entries e GROUP BY e.person_id,e.season_year
 ),
 annual AS (
 SELECT y.season_year,optsch_identity_internal.person_display_name(p.id,p.display_name) name,y.person_id=my_person AS mine,y.xp,y.ranking,y.osc,y.ohc,y.supercup,rank() OVER(PARTITION BY y.season_year ORDER BY y.xp DESC) AS position
 FROM yearly y JOIN public.optsch_players p ON p.id=y.person_id
 ), lifetime AS (
 SELECT y.person_id,sum(y.xp)::integer AS raw_xp,coalesce(sum(y.xp) FILTER(WHERE y.season_year>ref_year),0)::integer AS future_xp,sum(y.xp*optsch_xp.weight(ref_year-y.season_year)) AS xp,
 sum(y.ranking*optsch_xp.weight(ref_year-y.season_year)) AS ranking,
 sum(y.osc*optsch_xp.weight(ref_year-y.season_year)) AS osc,
 sum(y.ohc*optsch_xp.weight(ref_year-y.season_year)) AS ohc,
 sum(y.supercup*optsch_xp.weight(ref_year-y.season_year)) AS supercup
 FROM yearly y GROUP BY y.person_id
 ), lifetime_ranked AS (
 SELECT optsch_identity_internal.person_display_name(p.id,p.display_name) name,l.person_id=my_person AS mine,l.raw_xp,l.future_xp,l.xp,l.ranking,l.osc,l.ohc,l.supercup,CASE WHEN l.xp>0 THEN rank() OVER(ORDER BY l.xp DESC) ELSE NULL END AS position
 FROM lifetime l JOIN public.optsch_players p ON p.id=l.person_id
 )
 SELECT jsonb_build_object('reference_year',ref_year,'future_years_provisional',true,'seasons',coalesce((SELECT jsonb_agg(season_year ORDER BY season_year DESC) FROM (SELECT DISTINCT season_year FROM annual)y),'[]'::jsonb),
 'all_time',coalesce((SELECT jsonb_agg(to_jsonb(l) ORDER BY l.position,l.name) FROM lifetime_ranked l),'[]'::jsonb),
 'seasonal',coalesce((SELECT jsonb_agg(to_jsonb(a) ORDER BY a.season_year DESC,a.position,a.name) FROM annual a),'[]'::jsonb),
 'unverified_ohc_matches',(SELECT count(*) FROM optsch_xp.ohc_matches() m WHERE NOT EXISTS(SELECT 1 FROM public.optsch_external_player_sources ps WHERE ps.source='ohc' AND ps.source_ref=m.player_ref AND ps.verified AND NOT ps.private)))
 INTO result;
 RETURN result;
END
$function$
;

-- Reject initials and abbreviated registration names at the authentication boundary.
CREATE OR REPLACE FUNCTION optsch_identity_internal.valid_registration_name(p_first text,p_last text)
RETURNS boolean LANGUAGE sql IMMUTABLE SET search_path=''
AS $body$
 SELECT coalesce(length(btrim(p_first)) BETWEEN 2 AND 80 AND length(btrim(p_last)) BETWEEN 2 AND 100
 AND strpos(p_first,'.')=0 AND strpos(p_last,'.')=0
 AND btrim(p_first) ~ $re$^[[:alpha:]]+(['’-][[:alpha:]]+)*( [[:alpha:]]+(['’-][[:alpha:]]+)*)*$re$
 AND btrim(p_last) ~ $re$^['’]?[[:alpha:]]+(['’-][[:alpha:]]+)*( ['’]?[[:alpha:]]+(['’-][[:alpha:]]+)*)*$re$
 AND NOT EXISTS(SELECT 1 FROM regexp_split_to_table(btrim(p_first),'[[:space:]-]+') t WHERE length(t)<2)
 AND NOT EXISTS(SELECT 1 FROM regexp_split_to_table(btrim(p_last),'[[:space:]-]+') t WHERE length(t)<2)
 AND lower(btrim(p_last)) !~ '(^|[[:space:]])(vd|v/d|vdr)([[:space:]]|$)',false)
$body$;
CREATE OR REPLACE FUNCTION optsch_identity_internal.validate_signup_name()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=''
AS $$
BEGIN
 IF NOT optsch_identity_internal.valid_registration_name(NEW.raw_user_meta_data->>'first_name',NEW.raw_user_meta_data->>'last_name') THEN
  RAISE EXCEPTION 'Vul je volledige voor- en achternaam in, zonder afkortingen.' USING ERRCODE='22023';
 END IF;
 NEW.raw_user_meta_data:=jsonb_set(NEW.raw_user_meta_data,'{display_name}',to_jsonb(btrim(NEW.raw_user_meta_data->>'first_name')||' '||btrim(NEW.raw_user_meta_data->>'last_name')),true);
 RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS optsch_validate_signup_name ON auth.users;
CREATE TRIGGER optsch_validate_signup_name BEFORE INSERT ON auth.users FOR EACH ROW EXECUTE FUNCTION optsch_identity_internal.validate_signup_name();
REVOKE ALL ON FUNCTION optsch_identity_internal.valid_registration_name(text,text),optsch_identity_internal.validate_signup_name() FROM PUBLIC,anon,authenticated;

CREATE OR REPLACE VIEW public.optsch_ranking_final_results AS
 SELECT id,
    season_id,
    "position",
    player_id,
    optsch_identity_internal.source_display_name('ranking',r.player_id,r.player_name) AS player_name,
CASE
            WHEN optsch_is_module_manager('ranking'::text) THEN prize
            ELSE NULL::numeric
        END AS prize,
    created_at,
    (COALESCE(prize, (0)::numeric) > (0)::numeric) AS itm
   FROM final_results r
  WHERE (optsch_is_approved_user() OR optsch_is_module_manager('ranking'::text));

CREATE OR REPLACE VIEW public.optsch_ranking_round_results AS
 SELECT id,
    season_id,
    round_id,
    round_number,
    "position",
    player_id,
    optsch_identity_internal.source_display_name('ranking',r.player_id,r.player_name) AS player_name,
points,
        CASE
            WHEN optsch_is_module_manager('ranking'::text) THEN prize
            ELSE NULL::numeric
        END AS prize,
    created_at,
    (COALESCE(prize, (0)::numeric) > (0)::numeric) AS itm
   FROM round_results r
  WHERE (optsch_is_approved_user() OR optsch_is_module_manager('ranking'::text));

-- Views execute their referenced functions with caller privileges. The safe
-- display functions run with their owner's access to identity preferences.
-- The internal schema remains unavailable to API roles.
ALTER FUNCTION optsch_identity_internal.person_display_name(uuid,text) SECURITY DEFINER;
ALTER FUNCTION optsch_identity_internal.source_display_name(text,uuid,text) SECURITY DEFINER;
GRANT EXECUTE ON FUNCTION optsch_identity_internal.person_display_name(uuid,text),optsch_identity_internal.source_display_name(text,uuid,text) TO authenticated;

-- Preserve the existing result views for legacy administration. Central lists use the dedicated name projections.
CREATE OR REPLACE VIEW public.optsch_ranking_display_final_results AS
 SELECT id,
    season_id,
    "position",
    player_id,
    optsch_identity_internal.source_display_name('ranking',r.player_id,r.player_name) AS player_name,
CASE
            WHEN optsch_is_module_manager('ranking'::text) THEN prize
            ELSE NULL::numeric
        END AS prize,
    created_at,
    (COALESCE(prize, (0)::numeric) > (0)::numeric) AS itm
   FROM final_results r
  WHERE (optsch_is_approved_user() OR optsch_is_module_manager('ranking'::text));
REVOKE ALL ON public.optsch_ranking_display_final_results FROM PUBLIC,anon,authenticated;
GRANT SELECT ON public.optsch_ranking_display_final_results TO authenticated;
CREATE OR REPLACE VIEW public.optsch_ranking_final_results AS
 SELECT id,
    season_id,
    "position",
    player_id,
    r.player_name,
CASE
            WHEN optsch_is_module_manager('ranking'::text) THEN prize
            ELSE NULL::numeric
        END AS prize,
    created_at,
    (COALESCE(prize, (0)::numeric) > (0)::numeric) AS itm
   FROM final_results r
  WHERE (optsch_is_approved_user() OR optsch_is_module_manager('ranking'::text));
CREATE OR REPLACE VIEW public.optsch_ranking_display_round_results AS
 SELECT id,
    season_id,
    round_id,
    round_number,
    "position",
    player_id,
    optsch_identity_internal.source_display_name('ranking',r.player_id,r.player_name) AS player_name,
points,
        CASE
            WHEN optsch_is_module_manager('ranking'::text) THEN prize
            ELSE NULL::numeric
        END AS prize,
    created_at,
    (COALESCE(prize, (0)::numeric) > (0)::numeric) AS itm
   FROM round_results r
  WHERE (optsch_is_approved_user() OR optsch_is_module_manager('ranking'::text));
REVOKE ALL ON public.optsch_ranking_display_round_results FROM PUBLIC,anon,authenticated;
GRANT SELECT ON public.optsch_ranking_display_round_results TO authenticated;
CREATE OR REPLACE VIEW public.optsch_ranking_round_results AS
 SELECT id,
    season_id,
    round_id,
    round_number,
    "position",
    player_id,
    r.player_name,
points,
        CASE
            WHEN optsch_is_module_manager('ranking'::text) THEN prize
            ELSE NULL::numeric
        END AS prize,
    created_at,
    (COALESCE(prize, (0)::numeric) > (0)::numeric) AS itm
   FROM round_results r
  WHERE (optsch_is_approved_user() OR optsch_is_module_manager('ranking'::text));
