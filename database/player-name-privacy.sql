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
 IF preference='full' THEN RETURN full_name; END IF;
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
 RETURN jsonb_build_object('approved',true,'needs_choice',selected IS NULL,'choice',selected,'full_name',full_name,'short_name',short_name);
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
   FROM public.optsch_external_player_sources e JOIN public.optsch_players p ON p.id=e.player_id WHERE e.source='ohc');
 ELSIF p_source='supercup' THEN
  RETURN (SELECT coalesce(jsonb_object_agg(q.id::text,optsch_identity_internal.person_display_name(coalesce((SELECT p.id FROM public.optsch_players p WHERE p.id=q.player_id),(SELECT s.player_id FROM public.optsch_player_sources s WHERE s.source='ranking' AND s.source_player_id=q.player_id)),q.player_name_snapshot)),'{}'::jsonb) FROM public.supercup_qualifiers q WHERE q.player_id IS NOT NULL);
 ELSE RAISE EXCEPTION 'Onbekende competitie'; END IF;
END $$;
REVOKE ALL ON FUNCTION public.optsch_list_display_names(text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.optsch_list_display_names(text) TO authenticated;
REVOKE ALL ON FUNCTION optsch_identity_internal.short_display_name(text,text),optsch_identity_internal.person_display_name(uuid,text),optsch_identity_internal.source_display_name(text,uuid,text),optsch_identity_internal.ohc_display_name(uuid,text,text) FROM PUBLIC,anon,authenticated;
