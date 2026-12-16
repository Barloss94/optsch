BEGIN;

-- A submitted tag is a hint for the reviewer, never proof of profile ownership.
CREATE OR REPLACE FUNCTION public.optsch_resubmit_registration(
  p_first_name text, p_last_name text, p_terms_version text,
  p_privacy_version text, p_pokerrrr2_id text
) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO ''
AS $function$
DECLARE
  v_tag text := nullif(btrim(p_pokerrrr2_id), '');
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Log eerst in om je opnieuw te registreren' USING ERRCODE = '42501';
  END IF;
  IF v_tag IS NOT NULL AND v_tag !~ '^#[A-Z0-9]{5}$' THEN
    RAISE EXCEPTION 'Ongeldig Pokerrrr2-ID' USING ERRCODE = '22023';
  END IF;
  IF NOT public.optsch_resubmit_registration(
    p_first_name, p_last_name, p_terms_version, p_privacy_version
  ) THEN
    RETURN false;
  END IF;
  UPDATE auth.users
  SET raw_user_meta_data = CASE WHEN v_tag IS NULL
    THEN coalesce(raw_user_meta_data, '{}'::jsonb) - 'optsch_pokerrrr2_id'
    ELSE jsonb_set(coalesce(raw_user_meta_data, '{}'::jsonb), '{optsch_pokerrrr2_id}', to_jsonb(v_tag))
  END
  WHERE id = auth.uid();
  RETURN true;
END;
$function$;

REVOKE ALL ON FUNCTION public.optsch_resubmit_registration(text,text,text,text,text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.optsch_resubmit_registration(text,text,text,text,text) TO authenticated;

CREATE OR REPLACE FUNCTION public.optsch_unlinked_registered_accounts() RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO ''
AS $function$
DECLARE v_rows jsonb;
BEGIN
  IF auth.uid() IS NULL OR public.optsch_is_general_manager() IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'Geen rechten om accountkoppelingen in te zien' USING ERRCODE = '42501';
  END IF;
  SELECT coalesce(jsonb_agg(jsonb_build_object(
    'id', p.id, 'name', coalesce(nullif(p.display_name, ''), p.email),
    'email', p.email, 'role', p.role, 'pokerrrr2_id', submitted.tag,
    'suggested_player', CASE WHEN candidate.id IS NOT NULL THEN
      jsonb_build_object('id', candidate.id, 'name', candidate.display_name)
    END,
    'pokerrrr2_match', CASE
      WHEN submitted.tag IS NULL THEN NULL
      WHEN matches.total = 0 THEN 'unknown'
      WHEN matches.total > 1 THEN 'ambiguous'
      WHEN candidate.id IS NULL THEN 'unavailable'
      ELSE 'matched'
    END
  ) ORDER BY p.created_at), '[]'::jsonb) INTO v_rows
  FROM public.profiles p
  LEFT JOIN auth.users u ON u.id = p.id
  CROSS JOIN LATERAL (
    SELECT CASE WHEN u.email_confirmed_at IS NOT NULL AND u.deleted_at IS NULL
      AND u.email = p.email
      AND u.raw_user_meta_data->>'optsch_pokerrrr2_id' ~ '^#[A-Z0-9]{5}$'
      THEN u.raw_user_meta_data->>'optsch_pokerrrr2_id' END AS tag
  ) submitted
  CROSS JOIN LATERAL (
    SELECT count(DISTINCT cp.id) AS total, array_agg(DISTINCT cp.id) AS ids
    FROM public.player_aliases a
    JOIN public.players rp ON rp.id = a.player_id AND rp.season_id = a.season_id
    JOIN public.optsch_player_sources s ON s.source = 'ranking' AND s.source_player_id = rp.id
    JOIN public.optsch_players cp ON cp.id = s.player_id
    WHERE a.source = 'pokerrrr2' AND lower(a.alias_name) = lower(submitted.tag)
      AND NOT rp.archived_after_account_removal AND NOT cp.archived_after_account_removal
  ) matches
  LEFT JOIN public.optsch_players candidate ON matches.total = 1 AND candidate.id = matches.ids[1]
    AND candidate.display_name <> 'Cashgame-deelnemer'
    AND NOT EXISTS (SELECT 1 FROM public.optsch_account_players ac WHERE ac.player_id = candidate.id)
  WHERE p.role IN ('viewer', 'player')
    AND NOT EXISTS (SELECT 1 FROM optsch_identity_internal.registration_rejections r WHERE r.guest_id = p.id)
    AND NOT EXISTS (SELECT 1 FROM public.optsch_account_players ac WHERE ac.user_id = p.id);
  RETURN v_rows;
END;
$function$;

COMMIT;
