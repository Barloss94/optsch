CREATE OR REPLACE FUNCTION public.optsch_xp_result_awards(p_competition text,p_year integer)
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO ''
AS $function$
BEGIN
  IF auth.uid() IS NULL OR public.optsch_is_approved_user() IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'Geen toegang tot XP-uitslagen' USING ERRCODE='42501';
  END IF;
  IF p_competition IS NULL OR p_competition NOT IN ('ranking','osc','ohc','supercup')
    OR p_year IS NULL OR p_year NOT BETWEEN 2000 AND 2200 THEN
    RAISE EXCEPTION 'Ongeldige competitie of seizoen' USING ERRCODE='22023';
  END IF;
  RETURN coalesce((
    SELECT jsonb_agg(jsonb_build_object(
      'result_key',a.result_key,'player_ref',a.source_player_ref,'xp',a.xp
    ) ORDER BY a.result_key,a.source_player_ref)
    FROM optsch_xp.result_awards a
    WHERE a.competition=p_competition AND a.season_year=p_year
  ),'[]'::jsonb);
END;
$function$;

REVOKE ALL ON FUNCTION public.optsch_xp_result_awards(text,integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.optsch_xp_result_awards(text,integer) TO authenticated;
