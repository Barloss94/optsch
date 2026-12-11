-- Season-specific aggregate; no player identities returned.
create or replace function public.ranking_evaluation_population(p_year integer)
returns jsonb language sql stable security invoker set search_path = '' as $$
 with season_rounds as (
   select r.id from public.rounds r join public.seasons s on s.id=r.season_id where s.year=p_year
 ), participation as (
   select rr.player_id,rr.round_id from public.round_results rr join season_rounds r on r.id=rr.round_id where rr.player_id is not null
   union
   select t.player_id,t.round_id from public.team_event_players t join season_rounds r on r.id=t.round_id where t.player_id is not null and t.finish_position is not null
 ), per_player as (
   select player_id,count(*) as played from participation group by player_id
 )
 select case when not exists (select 1 from public.seasons where year=p_year) then null else jsonb_build_object(
   'season',p_year,'minimumParticipations',11,
   'eligiblePlayers',count(*) filter(where played>10),
   'uniquePlayers',count(*),
   'participations',(select count(*) from participation),
   'rounds',(select count(distinct round_id) from participation),
   'calculatedAt',now()
 ) end from per_player;
$$;
revoke all on function public.ranking_evaluation_population(integer) from public,anon,authenticated;
grant execute on function public.ranking_evaluation_population(integer) to service_role;
