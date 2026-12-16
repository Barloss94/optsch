-- Registration refusal preserves the account as a viewer and is reversible.
CREATE TABLE IF NOT EXISTS optsch_identity_internal.registration_rejections(
 guest_id uuid PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
 rejected_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
 rejected_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
ALTER TABLE optsch_identity_internal.registration_rejections ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE optsch_identity_internal.registration_rejections FROM PUBLIC,anon,authenticated;
CREATE OR REPLACE FUNCTION optsch_identity_internal.prevent_rejected_registration_promotion()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $$
BEGIN
 IF NEW.role <> 'viewer' AND EXISTS(SELECT 1 FROM optsch_identity_internal.registration_rejections r WHERE r.guest_id=NEW.id) THEN
  RAISE EXCEPTION 'Deze registratie is geweigerd. Neem de aanvraag eerst opnieuw in behandeling.' USING ERRCODE='42501';
 END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION optsch_identity_internal.prevent_rejected_registration_promotion() FROM PUBLIC,anon,authenticated;
DROP TRIGGER IF EXISTS optsch_prevent_rejected_registration_promotion ON public.profiles;
CREATE TRIGGER optsch_prevent_rejected_registration_promotion BEFORE UPDATE OF role ON public.profiles
FOR EACH ROW EXECUTE FUNCTION optsch_identity_internal.prevent_rejected_registration_promotion();
CREATE OR REPLACE FUNCTION public.optsch_reject_guest(p_guest_id uuid)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $$
DECLARE v_role text; v_player uuid;
BEGIN
 IF auth.uid() IS NULL OR NOT public.optsch_is_general_manager() THEN RAISE EXCEPTION 'Alleen algemene OPTSCH-beheerders mogen registraties weigeren' USING ERRCODE='42501';END IF;
 IF p_guest_id IS NULL OR p_guest_id=auth.uid() THEN RAISE EXCEPTION 'Ongeldige registratie';END IF;
 SELECT p.role,p.player_id INTO v_role,v_player FROM public.profiles p WHERE p.id=p_guest_id FOR UPDATE;
 IF NOT FOUND OR v_role<>'viewer' THEN RAISE EXCEPTION 'Dit account is niet meer in afwachting van goedkeuring';END IF;
 IF v_player IS NOT NULL OR optsch_email_security.is_privileged(p_guest_id)
 OR EXISTS(SELECT 1 FROM public.optsch_account_players a WHERE a.user_id=p_guest_id)
 OR EXISTS(SELECT 1 FROM public.optsch_guest_approvals a WHERE a.guest_id=p_guest_id)
 THEN RAISE EXCEPTION 'Alleen een nieuw, nog niet goedgekeurd of gekoppeld gastaccount kan worden geweigerd';END IF;
 IF NOT EXISTS(SELECT 1 FROM auth.users u WHERE u.id=p_guest_id AND u.deleted_at IS NULL AND u.confirmation_sent_at IS NOT NULL AND u.email_confirmed_at>=u.confirmation_sent_at) THEN RAISE EXCEPTION 'De registratie is nog niet via e-mail bevestigd';END IF;
 INSERT INTO optsch_identity_internal.registration_rejections(guest_id,rejected_by) VALUES(p_guest_id,auth.uid()) ON CONFLICT(guest_id) DO NOTHING;
 RETURN true;
END $$;
REVOKE ALL ON FUNCTION public.optsch_reject_guest(uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.optsch_reject_guest(uuid) TO authenticated;
CREATE OR REPLACE FUNCTION public.optsch_reopen_guest(p_guest_id uuid)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $$
DECLARE v_role text;
BEGIN
 IF auth.uid() IS NULL OR NOT public.optsch_is_general_manager() THEN RAISE EXCEPTION 'Alleen algemene OPTSCH-beheerders mogen registraties opnieuw in behandeling nemen' USING ERRCODE='42501';END IF;
 SELECT p.role INTO v_role FROM public.profiles p WHERE p.id=p_guest_id FOR UPDATE;
 IF NOT FOUND OR v_role<>'viewer' THEN RAISE EXCEPTION 'Dit account is geen gastaccount';END IF;
 DELETE FROM optsch_identity_internal.registration_rejections r WHERE r.guest_id=p_guest_id;
 IF NOT FOUND THEN RAISE EXCEPTION 'Deze registratie is niet geweigerd';END IF;
 RETURN true;
END $$;
REVOKE ALL ON FUNCTION public.optsch_reopen_guest(uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.optsch_reopen_guest(uuid) TO authenticated;
CREATE OR REPLACE FUNCTION public.optsch_rejected_guests()
RETURNS TABLE(id uuid,email text,display_name text,rejected_at timestamptz)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO '' AS $$
BEGIN
 IF auth.uid() IS NULL OR NOT public.optsch_is_general_manager() THEN RAISE EXCEPTION 'Geen beheerrechten' USING ERRCODE='42501';END IF;
 RETURN QUERY SELECT p.id,p.email,p.display_name,r.rejected_at FROM optsch_identity_internal.registration_rejections r JOIN public.profiles p ON p.id=r.guest_id WHERE p.role='viewer' ORDER BY r.rejected_at DESC;
END $$;
REVOKE ALL ON FUNCTION public.optsch_rejected_guests() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.optsch_rejected_guests() TO authenticated;
CREATE OR REPLACE FUNCTION public.optsch_my_registration_status()
RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO '' AS $$
 SELECT CASE WHEN p.role='viewer' AND EXISTS(SELECT 1 FROM optsch_identity_internal.registration_rejections r WHERE r.guest_id=p.id) THEN 'rejected'
 WHEN p.role='viewer' THEN 'pending' WHEN p.role IN ('player','admin') THEN 'approved' ELSE 'pending' END
 FROM public.profiles p WHERE p.id=auth.uid()
$$;
REVOKE ALL ON FUNCTION public.optsch_my_registration_status() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.optsch_my_registration_status() TO authenticated;
CREATE OR REPLACE FUNCTION public.optsch_pending_verified_guests()
 RETURNS TABLE(id uuid, email text, display_name text, created_at timestamp with time zone)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
BEGIN
 IF auth.uid() IS NULL OR NOT (public.optsch_is_general_manager() OR public.is_admin()) THEN
 RAISE EXCEPTION 'Geen beheerrechten' USING ERRCODE='42501'; END IF;
 RETURN QUERY SELECT p.id,p.email,p.display_name,p.created_at
 FROM public.profiles p JOIN auth.users u ON u.id=p.id
 WHERE p.role='viewer' AND u.deleted_at IS NULL AND u.email_confirmed_at IS NOT NULL AND u.email IS NOT NULL AND p.email=u.email AND u.confirmation_sent_at IS NOT NULL AND u.email_confirmed_at>=u.confirmation_sent_at
 AND NOT EXISTS(SELECT 1 FROM optsch_identity_internal.registration_rejections r WHERE r.guest_id=p.id)
 ORDER BY p.created_at;
END $function$;
CREATE OR REPLACE FUNCTION public.optsch_unlinked_registered_accounts()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_rows jsonb;
begin
 if not public.optsch_is_general_manager() then
  raise exception 'Geen rechten om accountkoppelingen in te zien';
 end if;
 select coalesce(pg_catalog.jsonb_agg(
   pg_catalog.jsonb_build_object(
    'id',p.id,'name',coalesce(nullif(p.display_name,''),p.email),
    'email',p.email,'role',p.role
   ) order by p.created_at),'[]'::jsonb) into v_rows
 from public.profiles p
 where p.role in('viewer','player')
  and not exists(select 1 from optsch_identity_internal.registration_rejections r where r.guest_id=p.id)
  and not exists(select 1 from public.optsch_account_players ac where ac.user_id=p.id);
 return v_rows;
end;
$function$;
CREATE OR REPLACE FUNCTION public.optsch_link_registered_player(p_user_id uuid, p_player_id uuid, p_approve boolean DEFAULT false)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
 v_profile public.profiles%rowtype;
 v_current uuid;
 v_other uuid;
 v_rank uuid;
 v_name text;
begin
 if not public.optsch_is_general_manager() or (select auth.uid()) is null then
   raise exception 'Alleen algemene OPTSCH-beheerders kunnen een websiteaccount koppelen';
 end if;
 if p_user_id is null or p_player_id is null then raise exception 'Selecteer account en speler';end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('optsch-account:'||p_user_id::text));
 select * into v_profile from public.profiles where id=p_user_id for update;
 if not found or v_profile.role not in('viewer','player') then
    raise exception 'Alleen gast- en spelersaccounts kunnen worden gekoppeld';
 end if;
 if exists(select 1 from optsch_identity_internal.registration_rejections r where r.guest_id=p_user_id) then raise exception 'Deze registratie is geweigerd. Neem de aanvraag eerst opnieuw in behandeling.' using errcode='42501';end if;
 select cp.display_name into v_name from public.optsch_players cp where cp.id=p_player_id;
 if not found then raise exception 'Spelersprofiel bestaat niet';end if;
 if v_name='Cashgame-deelnemer' and not public.optsch_is_module_manager('cashgame') then
    raise exception 'Een anoniem Cashgameprofiel mag alleen door Cashgamebeheer worden gekoppeld';
 end if;
 select a.player_id into v_current from public.optsch_account_players a
   where a.user_id=p_user_id for update;
 if v_current is not null and v_current<>p_player_id then
   raise exception 'Account is al gekoppeld aan een andere speler. Laat technisch beheer dit onderzoeken';
 end if;
 select a.user_id into v_other from public.optsch_account_players a
   where a.player_id=p_player_id;
 if v_other is not null and v_other<>p_user_id then
   raise exception 'Deze speler hoort al bij een ander websiteaccount';
 end if;
 if v_profile.player_id is not null and not exists(
   select 1 from public.optsch_player_sources s
   where s.source='ranking' and s.source_player_id=v_profile.player_id
     and s.player_id=p_player_id
 ) then
   raise exception 'Dit websiteaccount heeft al een afwijkende Rankingspeler gekoppeld';
 end if;
 insert into public.optsch_account_players(user_id,player_id,linked_by)
 values(p_user_id,p_player_id,(select auth.uid()))
 on conflict(user_id) do nothing;
 -- Een account kan gekoppeld zijn aan uitsluitend OSC/OHC/Cashgame.
 -- Kies daarom alleen een bestaande Ranking-speler, nooit een kunstmatige nieuwe.
 select s.source_player_id into v_rank
 from public.optsch_player_sources s
 join public.players p on p.id=s.source_player_id
 left join public.seasons ss on ss.id=p.season_id
 where s.source='ranking' and s.player_id=p_player_id
 order by ss.is_active desc nulls last,ss.year desc nulls last limit 1;
 update public.profiles set
   player_id=coalesce(v_rank,player_id),
   role=case when p_approve then 'player' else role end
 where id=p_user_id;
 if p_approve and v_profile.role='viewer' then
   insert into public.optsch_guest_approvals(guest_id,approved_by)
   values(p_user_id,(select auth.uid()))
   on conflict(guest_id) do nothing;
 end if;
 insert into public.optsch_identity_audit(actor_id,target_user_id,player_id,action,details)
 values((select auth.uid()),p_user_id,p_player_id,
        case when p_approve then 'link_and_approve' else 'link_account' end,
        pg_catalog.jsonb_build_object('origin','central_optsch'));
 return pg_catalog.jsonb_build_object(
    'linked',true,'approved',p_approve,'player_id',p_player_id,'name',v_name
 );
end;
$function$;
CREATE OR REPLACE FUNCTION public.optsch_approve_guest(p_guest_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
 v_previous text;
 v_email text;
begin
 if not public.optsch_is_general_manager() then
   raise exception 'Alleen algemene OPTSCH-beheerders mogen gasten goedkeuren';
 end if;
 if p_guest_id is null or p_guest_id=(select auth.uid()) then
   raise exception 'Ongeldige gast';
 end if;
 select role,email into v_previous,v_email from public.profiles
 where id=p_guest_id for update;
 if not found or v_previous<>'viewer' then
   raise exception 'Dit account is niet meer in afwachting van goedkeuring';
 end if;
 if exists(select 1 from optsch_identity_internal.registration_rejections r where r.guest_id=p_guest_id) then raise exception 'Deze registratie is geweigerd. Neem de aanvraag eerst opnieuw in behandeling.' using errcode='42501';end if;
 update public.profiles set role='player' where id=p_guest_id and role='viewer';
 insert into public.optsch_guest_approvals(guest_id,approved_by)
 values(p_guest_id,(select auth.uid()));
 return pg_catalog.jsonb_build_object('guest_id',p_guest_id,'email',v_email,'role','player');
end;
$function$;