-- Season 3, server-side ranking and qualification. Run together with the cup migration.
-- Private storage: no client writes or access to random draws.
CREATE TABLE IF NOT EXISTS optsch_season_internal.rule2027_draws (
 context_id uuid NOT NULL, scope text NOT NULL, signature text NOT NULL,
 choices text[] NOT NULL, outcome text[] NOT NULL, drawn_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(context_id,scope,signature)
);
REVOKE ALL ON optsch_season_internal.rule2027_draws FROM PUBLIC, anon, authenticated;
CREATE TABLE IF NOT EXISTS optsch_season_internal.rule2027_standings (
 season_id uuid NOT NULL REFERENCES public.seasons(id) ON DELETE CASCADE,
 scope integer NOT NULL CHECK(scope BETWEEN 0 AND 4),
 player_id uuid NOT NULL REFERENCES public.players(id) ON DELETE CASCADE,
 rank_position integer NOT NULL, points integer NOT NULL, played integer NOT NULL,
 titles integer NOT NULL, sport_key numeric[] NOT NULL,
 PRIMARY KEY(season_id,scope,player_id),
 UNIQUE(season_id,scope,rank_position)
);
REVOKE ALL ON optsch_season_internal.rule2027_standings FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION optsch_season_internal.rule2027_draw(p_context uuid,p_scope text,p_signature text,p_choices text[])
RETURNS text[] LANGUAGE plpgsql SET search_path TO '' AS $$
DECLARE result text[]; i int; j int; random_bytes bytea; v bigint; cutoff bigint; tmp text;
BEGIN
 IF cardinality(p_choices)<2 THEN RETURN p_choices; END IF;
 PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_context::text||':'||p_scope||':'||p_signature,2027));
 SELECT d.outcome INTO result FROM optsch_season_internal.rule2027_draws d
 WHERE d.context_id=p_context AND d.scope=p_scope AND d.signature=p_signature;
 IF FOUND THEN RETURN result; END IF;
 result:=p_choices;
 -- Rejection sampling avoids modulo bias; Fisher-Yates with pgcrypto CSPRNG.
 FOR i IN REVERSE cardinality(result)..2 LOOP
  cutoff:=4294967296-(4294967296::bigint%i);
  LOOP
   random_bytes:=extensions.gen_random_bytes(4);
   v:=get_byte(random_bytes,0)::bigint*16777216+get_byte(random_bytes,1)::bigint*65536+
       get_byte(random_bytes,2)::bigint*256+get_byte(random_bytes,3)::bigint;
   EXIT WHEN v<cutoff;
  END LOOP;
  j:=(v%i)::integer+1;tmp:=result[i];result[i]:=result[j];result[j]:=tmp;
 END LOOP;
 INSERT INTO optsch_season_internal.rule2027_draws(context_id,scope,signature,choices,outcome)
 VALUES(p_context,p_scope,p_signature,p_choices,result);
 RETURN result;
END $$;
REVOKE ALL ON FUNCTION optsch_season_internal.rule2027_draw(uuid,text,text,text[]) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION optsch_season_internal.rule2027_scope_rounds(p_season uuid,p_scope integer)
RETURNS TABLE(round_number integer) LANGUAGE sql STABLE SET search_path TO '' AS $$
 SELECT t.round_number FROM public.tournament_schedule t
 JOIN public.seasons s ON s.id=t.season_id
 WHERE t.season_id=p_season AND t.round_number IS NOT NULL AND
 (p_scope=0 OR EXISTS(SELECT 1 FROM jsonb_array_elements_text(s.variable_rules->'periods'->(p_scope-1)->'rounds') x WHERE x::integer=t.round_number))
$$;

CREATE OR REPLACE FUNCTION optsch_season_internal.rule2027_scope_ready(p_season uuid,p_scope integer)
RETURNS boolean LANGUAGE sql STABLE SET search_path TO '' AS $$
 SELECT (SELECT count(*) FROM optsch_season_internal.rule2027_scope_rounds(p_season,p_scope))=CASE WHEN p_scope=0 THEN 34 ELSE 8 END
 AND NOT EXISTS(
  SELECT 1 FROM optsch_season_internal.rule2027_scope_rounds(p_season,p_scope) w
  LEFT JOIN public.rounds r ON r.season_id=p_season AND r.round_number=w.round_number
  WHERE r.id IS NULL OR coalesce(r.player_count,0)<=0 OR
   (r.round_type='team_event' AND (
     (SELECT count(*) FROM public.team_event_players t WHERE t.round_id=r.id AND t.finish_position>0)<>r.player_count
     OR NOT EXISTS(SELECT 1 FROM public.team_event_teams t WHERE t.round_id=r.id)
     OR EXISTS(SELECT 1 FROM public.team_event_teams t WHERE t.round_id=r.id AND t.final_position IS NULL)
   ))
   OR (r.round_type<>'team_event' AND
     (SELECT count(*) FROM public.round_results rr WHERE rr.round_id=r.id AND rr.player_id IS NOT NULL AND rr.position>0)<>r.player_count)
 )
$$;

CREATE OR REPLACE FUNCTION optsch_season_internal.rule2027_refresh_scope(p_season uuid,p_scope integer)
RETURNS void LANGUAGE plpgsql SET search_path TO '' AS $$
BEGIN
 DELETE FROM optsch_season_internal.rule2027_standings WHERE season_id=p_season AND scope=p_scope;
 IF NOT optsch_season_internal.rule2027_scope_ready(p_season,p_scope) THEN RETURN; END IF;
 INSERT INTO optsch_season_internal.rule2027_standings(season_id,scope,player_id,rank_position,points,played,titles,sport_key)
 WITH raw_scores AS (
  SELECT rr.player_id,r.round_number,rr.position::int pos,public.optsch_round_score(p_season,rr.position,r.player_count,r.double_points) points
  FROM public.round_results rr JOIN public.rounds r ON r.id=rr.round_id
  JOIN optsch_season_internal.rule2027_scope_rounds(p_season,p_scope) w ON w.round_number=r.round_number
  WHERE rr.season_id=p_season AND rr.player_id IS NOT NULL AND rr.position>0 AND r.round_type<>'team_event'
  UNION ALL
  SELECT t.player_id,r.round_number,e.final_position::int,coalesce(e.ranking_points,0)::int
  FROM public.team_event_players t JOIN public.team_event_teams e ON e.id=t.team_id JOIN public.rounds r ON r.id=t.round_id
  JOIN optsch_season_internal.rule2027_scope_rounds(p_season,p_scope) w ON w.round_number=r.round_number
  WHERE t.season_id=p_season AND r.round_type='team_event' AND t.finish_position>0 AND e.final_position>0
   AND (SELECT count(*) FROM public.team_event_players m WHERE m.team_id=e.id AND m.finish_position>0)=2
 ), scored AS (
  SELECT a.*,row_number() OVER(PARTITION BY a.player_id ORDER BY a.points DESC,a.round_number) AS seq FROM raw_scores a
 ), totals AS (
  SELECT a.player_id,sum(a.points) FILTER(WHERE a.seq<=CASE WHEN p_scope=0 THEN 24 ELSE 6 END)::int points,
  count(*)::int played,
  array_agg(a.pos ORDER BY a.pos) FILTER(WHERE a.seq<=CASE WHEN p_scope=0 THEN 24 ELSE 6 END) positions,
  CASE WHEN p_scope=0 THEN (SELECT count(*)::int FROM optsch_season_internal.rule2027_standings w WHERE w.season_id=p_season AND w.scope>0 AND w.player_id=a.player_id AND w.rank_position=1) ELSE 0 END titles
  FROM scored a GROUP BY a.player_id
 ), keys AS (
  SELECT t.*,ARRAY[t.points::numeric,CASE WHEN t.points>0 THEN -t.played::numeric ELSE 0 END,t.titles::numeric] ||
   ARRAY(SELECT (SELECT count(*)::numeric FROM unnest(t.positions) pos WHERE pos=k) FROM generate_series(1,(SELECT coalesce(max(pos),0) FROM raw_scores)) k) AS sk
  FROM totals t
 ), groups AS (
  SELECT sk,array_agg(player_id::text ORDER BY player_id) ids FROM keys GROUP BY sk
 ), draws AS MATERIALIZED (
  SELECT sk,optsch_season_internal.rule2027_draw(p_season,'ranking:'||p_scope,
   encode(extensions.digest(jsonb_build_array(sk,ids)::text,'sha256'),'hex'),ids) AS outcome FROM groups
 )
 SELECT p_season,p_scope,k.player_id,row_number() OVER(ORDER BY k.sk DESC,array_position(d.outcome,k.player_id::text))::int,
  k.points,k.played,k.titles,k.sk FROM keys k JOIN draws d USING(sk);
END $$;

CREATE OR REPLACE FUNCTION optsch_season_internal.rule2027_snapshot(p_season uuid)
RETURNS integer LANGUAGE plpgsql SET search_path TO '' AS $$
DECLARE i int; n int; champions int; target int; inserted int;
BEGIN
 PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_season::text,2027));
 IF EXISTS(SELECT 1 FROM public.finale_settings fs WHERE fs.season_id=p_season AND fs.finale_locked)
  AND EXISTS(SELECT 1 FROM public.finale_qualifications q WHERE q.season_id=p_season) THEN RETURN 0; END IF;
 FOR i IN 1..4 LOOP PERFORM optsch_season_internal.rule2027_refresh_scope(p_season,i); END LOOP;
 PERFORM optsch_season_internal.rule2027_refresh_scope(p_season,0);
 IF NOT optsch_season_internal.rule2027_scope_ready(p_season,0) THEN
  -- Do not issue access codes or create qualification snapshots for an incomplete season.
  RETURN 0;
 END IF;
 SELECT count(*)::int,count(*) FILTER(WHERE titles>0)::int INTO n,champions
 FROM optsch_season_internal.rule2027_standings WHERE season_id=p_season AND scope=0 AND (titles>0 OR played>=5);
 target:=least(n,27,greatest(champions,9*round((4+greatest(0,n-4)/2.0)/9)::int));
 DELETE FROM public.finale_qualifications WHERE season_id=p_season;
 INSERT INTO public.finale_qualifications(season_id,player_id,rank_position,qualification_type,qualification_reason)
 SELECT p_season,o.player_id,o.rank_position,CASE WHEN o.seq<=target THEN 'finalist' ELSE 'waitlist' END,
 CASE WHEN o.titles>0 THEN 'Periodekampioen' ELSE 'Algemene stand' END
 FROM (
  SELECT s.*,row_number() OVER(ORDER BY (s.titles>0) DESC,s.rank_position) seq
  FROM optsch_season_internal.rule2027_standings s
  WHERE s.season_id=p_season AND s.scope=0 AND (s.titles>0 OR s.played>=5)
 ) o WHERE o.seq<=target+5 ORDER BY o.rank_position;
 GET DIAGNOSTICS inserted=ROW_COUNT;RETURN inserted;
END $$;
REVOKE ALL ON FUNCTION optsch_season_internal.rule2027_scope_rounds(uuid,integer) FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION optsch_season_internal.rule2027_scope_ready(uuid,integer) FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION optsch_season_internal.rule2027_refresh_scope(uuid,integer) FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION optsch_season_internal.rule2027_snapshot(uuid) FROM PUBLIC,anon,authenticated;

-- Read-only RPC for the Ranking UI. No permission to trigger or repeat a draw.
CREATE OR REPLACE FUNCTION public.optsch_ranking_2027_official(p_season uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO '' AS $$
BEGIN
 IF auth.uid() IS NULL OR NOT EXISTS(SELECT 1 FROM public.profiles p WHERE p.id=auth.uid() AND p.role IN ('admin','player')) THEN RAISE EXCEPTION 'Geen toegang' USING ERRCODE='42501'; END IF;
 RETURN jsonb_build_object(
 'season',coalesce((SELECT jsonb_object_agg(player_id::text,rank_position) FROM optsch_season_internal.rule2027_standings WHERE season_id=p_season AND scope=0),'{}'::jsonb),
 'periods',coalesce((SELECT jsonb_object_agg(scope::text,positions) FROM (SELECT scope,jsonb_object_agg(player_id::text,rank_position) positions FROM optsch_season_internal.rule2027_standings WHERE season_id=p_season AND scope>0 GROUP BY scope) p),'{}'::jsonb));
END $$;
REVOKE ALL ON FUNCTION public.optsch_ranking_2027_official(uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.optsch_ranking_2027_official(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.snapshot_finale_qualifications_if_ready(p_season_id uuid DEFAULT NULL::uuid)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_season_id uuid;
  v_last_planned_round_number integer;
  v_last_round_id uuid;
  v_last_round_type text;
  v_player_count integer;
  v_result_count integer;
  v_team_player_count integer;
  v_team_finished_count integer;
  v_team_count integer;
  v_team_complete_count integer;
  v_finale_locked boolean := false;
  v_inserted integer := 0;
begin
  select s.id
  into v_season_id
  from public.seasons s
  where s.is_active = true
    and (
      p_season_id is null
      or s.id = p_season_id
    )
  limit 1;

  if v_season_id is null then
    return 0;
  end if;

  IF EXISTS(SELECT 1 FROM public.seasons s WHERE s.id=v_season_id AND s.year=2027 AND s.variable_rules->>'regulation_version'='2027') THEN RETURN optsch_season_internal.rule2027_snapshot(v_season_id); END IF;

  if not exists (
    select 1
    from public.tournament_schedule ts
    where ts.season_id = v_season_id
      and ts.schedule_type in (
        'final_confirmed',
        'final_provisional'
      )
  ) then
    return 0;
  end if;

  select max(ts.round_number)
  into v_last_planned_round_number
  from public.tournament_schedule ts
  where ts.season_id = v_season_id
    and ts.round_number is not null
    and ts.schedule_type not in (
      'final_confirmed',
      'final_provisional'
    );

  if v_last_planned_round_number is null then
    return 0;
  end if;

  select
    r.id,
    r.round_type,
    coalesce(r.player_count, 0)
  into
    v_last_round_id,
    v_last_round_type,
    v_player_count
  from public.rounds r
  where r.season_id = v_season_id
    and r.round_number =
      v_last_planned_round_number
  limit 1;

  if v_last_round_id is null then
    return 0;
  end if;

  if v_last_round_type = 'team_event' then
    select
      count(*),
      count(*) filter (
        where tep.finish_position is not null
      )
    into
      v_team_player_count,
      v_team_finished_count
    from public.team_event_players tep
    where tep.round_id = v_last_round_id;

    select
      count(*),
      count(*) filter (
        where tet.final_position is not null
      )
    into
      v_team_count,
      v_team_complete_count
    from public.team_event_teams tet
    where tet.round_id = v_last_round_id;

    if v_team_player_count = 0
       or v_team_finished_count <> v_team_player_count
       or v_team_count = 0
       or v_team_complete_count <> v_team_count then
      return 0;
    end if;
  else
    if v_player_count <= 0 then
      return 0;
    end if;

    select count(*)
    into v_result_count
    from public.round_results rr
    where rr.round_id = v_last_round_id
      and rr.player_id is not null;

    if v_result_count < v_player_count then
      return 0;
    end if;
  end if;


  IF EXISTS(SELECT 1 FROM public.seasons s WHERE s.id=v_season_id AND s.variable_rules IS NOT NULL) AND EXISTS(
   SELECT 1 FROM public.rounds r WHERE r.season_id=v_season_id AND (
    coalesce(r.player_count,0)<=0 OR (r.round_type='team_event' AND ((SELECT count(*) FROM public.team_event_players t WHERE t.round_id=r.id AND t.finish_position>0)<>r.player_count OR NOT EXISTS(SELECT 1 FROM public.team_event_teams t WHERE t.round_id=r.id) OR EXISTS(SELECT 1 FROM public.team_event_teams t WHERE t.round_id=r.id AND t.final_position IS NULL))) OR
    (r.round_type<>'team_event' AND (SELECT count(*) FROM public.round_results rr WHERE rr.round_id=r.id AND rr.player_id IS NOT NULL AND rr.position>0)<>r.player_count)))
  THEN RETURN 0;END IF;
  select coalesce(fs.finale_locked, false)
  into v_finale_locked
  from public.finale_settings fs
  where fs.season_id = v_season_id;

  if coalesce(v_finale_locked, false)
     and exists (
       select 1
       from public.finale_qualifications fq
       where fq.season_id = v_season_id
     ) then
    return 0;
  end if;

  delete from public.finale_qualifications
  where season_id = v_season_id;

  with player_round_points as (
    select
      rr.player_id,
      rr.round_number,
      public.optsch_round_score(rr.season_id,rr.position,r.player_count,r.double_points) as points
    from public.round_results rr
    join public.rounds r
      on r.id = rr.round_id
    where rr.season_id = v_season_id
      and rr.player_id is not null
      and r.round_type <> 'team_event'

    union all

    select
      tep.player_id,
      r.round_number,
      coalesce(tet.ranking_points, 0)::integer as points
    from public.team_event_players tep
    join public.team_event_teams tet
      on tet.id = tep.team_id
    join public.rounds r
      on r.id = tep.round_id
    where tep.season_id = v_season_id
      and r.round_type = 'team_event'
      and tep.finish_position is not null
      and tet.final_position is not null
      and (
        select count(*)
        from public.team_event_players team_member
        where team_member.team_id = tet.id
          and team_member.finish_position is not null
      ) = 2
  ),
  ranked_results as (
    select
      prp.player_id,
      prp.round_number,
      prp.points,
      row_number() over (
        partition by prp.player_id
        order by
          prp.points desc,
          prp.round_number asc
      ) as score_rank
    from player_round_points prp
  ),
  totals as (
    select
      p.id as player_id,
      coalesce(
        sum(
          case
            when rr.score_rank <= coalesce((select best_results_count from public.seasons where id=v_season_id),20)
              then rr.points
            else 0
          end
        ),
        0
      )::integer as total_points,
      count(rr.round_number)::integer as played_rounds,
      coalesce(
        p.preferred_name,
        p.name,
        ''
      ) as display_name
    from public.players p
    left join ranked_results rr
      on rr.player_id = p.id
    where p.season_id = v_season_id
    group by
      p.id,
      p.preferred_name,
      p.name
  ),
  final_ranking as (
    select
      t.*,
      row_number() over (
        order by
          t.total_points desc,
          t.played_rounds asc,
          t.display_name asc
      )::integer as rank_position
    from totals t where t.played_rounds>0
  )

  , period_scores AS (
   SELECT z.ordinality AS period_number,prp.player_id,prp.points,prp.round_number,
     row_number() OVER(PARTITION BY z.ordinality,prp.player_id ORDER BY prp.points DESC,prp.round_number) AS score_rank,
     (z.value->>'best')::int AS best
   FROM public.seasons s CROSS JOIN LATERAL jsonb_array_elements(coalesce(s.variable_rules->'periods','[]'::jsonb)) WITH ORDINALITY z
   CROSS JOIN LATERAL jsonb_array_elements_text(z.value->'rounds') rr
   JOIN player_round_points prp ON prp.round_number=rr.value::int
   WHERE s.id=v_season_id AND coalesce((s.variable_rules->>'direct_period_finalists')::boolean,false)
  ), period_totals AS (
   SELECT period_number,player_id,sum(points) FILTER(WHERE score_rank<=best) AS total_points,count(*) AS played
   FROM period_scores GROUP BY period_number,player_id
  ), period_winners AS (
   SELECT DISTINCT ON (period_number) pt.period_number,pt.player_id FROM period_totals pt JOIN final_ranking fr ON fr.player_id=pt.player_id
   ORDER BY period_number,pt.total_points DESC,pt.played,fr.display_name COLLATE pg_catalog."C",fr.player_id
  ), eligible AS (
   SELECT fr.*,EXISTS(SELECT 1 FROM period_winners w WHERE w.player_id=fr.player_id) AS period_winner
   FROM final_ranking fr
  ), ordered AS (
   SELECT e.*,row_number() OVER(ORDER BY e.period_winner DESC,e.rank_position) AS qualification_order FROM eligible e
  )
  insert into public.finale_qualifications (
    season_id,
    player_id,
    rank_position,
    qualification_type, qualification_reason
  )
  select
    v_season_id,
    fr.player_id,
    fr.rank_position,
    case
      when fr.qualification_order <= coalesce((select max_finalists from public.seasons where id=v_season_id),27)
        then 'finalist'
      else 'waitlist'
    end, CASE WHEN fr.period_winner THEN 'Periodekampioen' ELSE 'Algemene stand' END
  from ordered fr
  where fr.qualification_order <= coalesce((select max_finalists+max_waitlist from public.seasons where id=v_season_id),32)
  order by fr.rank_position;

  get diagnostics v_inserted = row_count;

  return v_inserted;
end;
$function$
;
CREATE OR REPLACE FUNCTION public.finale_current_finalists(p_season_id uuid, p_candidate uuid DEFAULT NULL::uuid)
 RETURNS TABLE(player_id uuid, rank_position integer, qualification_type text)
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
  with eligible as (
    select q.player_id,q.rank_position,q.qualification_type,
      coalesce(r.status='confirmed',false) as confirmed
    from public.finale_qualifications q
    left join public.finale_registrations r on r.season_id=q.season_id and r.player_id=q.player_id
    where q.season_id=p_season_id and (q.player_id=p_candidate or not exists (
      select 1 from public.declined_finalists d where d.season_id=q.season_id and d.player_id=q.player_id
    ))
  )
  select e.player_id,e.rank_position,e.qualification_type from eligible e
  order by case when e.confirmed then 0 when e.qualification_type='finalist' then 1 else 2 end,e.rank_position
  limit CASE WHEN EXISTS(SELECT 1 FROM public.seasons s WHERE s.id=p_season_id AND s.year=2027 AND s.variable_rules->>'regulation_version'='2027') THEN (SELECT count(*) FROM public.finale_qualifications q WHERE q.season_id=p_season_id AND q.qualification_type='finalist') ELSE coalesce((select max_finalists from public.seasons where id=p_season_id),27) END
$function$
;
