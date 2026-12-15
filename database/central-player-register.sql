-- Central register: exclusively Ranking, OSC and OHC, restricted to general managers.
CREATE OR REPLACE FUNCTION public.optsch_central_player_register()
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=''
AS $$
BEGIN
 IF auth.uid() IS NULL OR NOT public.optsch_is_general_manager() THEN
  RAISE EXCEPTION 'Geen toegang tot het centraal spelersregister' USING ERRCODE='42501';
 END IF;
 RETURN (
  WITH sources AS (
   SELECT player_id,source FROM public.optsch_player_sources WHERE source IN ('ranking','osc')
   UNION
   SELECT player_id,source FROM public.optsch_external_player_sources WHERE source='ohc'
  ), grouped AS (
   SELECT player_id,jsonb_agg(source ORDER BY source) AS sources FROM sources GROUP BY player_id
  )
  SELECT coalesce(jsonb_agg(jsonb_build_object('id',p.id,'name',p.display_name,'sources',g.sources,
   'has_account',EXISTS(SELECT 1 FROM public.optsch_account_players a WHERE a.player_id=p.id),
   'accounts',COALESCE((SELECT jsonb_agg(jsonb_build_object('name',coalesce(nullif(btrim(pr.display_name),''),nullif(btrim(concat_ws(' ',pr.first_name,pr.last_name)),'')), 'email',pr.email) ORDER BY pr.display_name,pr.id)
    FROM public.optsch_account_players a JOIN public.profiles pr ON pr.id=a.user_id WHERE a.player_id=p.id),'[]'::jsonb))
   ORDER BY lower(p.display_name),p.id),'[]'::jsonb)
  FROM grouped g JOIN public.optsch_players p ON p.id=g.player_id
  WHERE p.display_name<>'Cashgame-deelnemer'
 );
END;
$$;
REVOKE ALL ON FUNCTION public.optsch_central_player_register() FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.optsch_central_player_register() TO authenticated;
