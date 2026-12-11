create table public.ranking_evaluation_settings (
  survey_key text primary key check (survey_key='ranking_2026'),
  phase text not null default 'draft' check (phase in ('draft','open','closed'))
);
insert into public.ranking_evaluation_settings (survey_key) values ('ranking_2026');
create table public.ranking_evaluation_responses (
  id uuid primary key default gen_random_uuid(),
  is_test boolean not null default false,
  answers jsonb not null check (jsonb_typeof(answers)='object' and octet_length(answers::text)<=100000)
);
alter table public.ranking_evaluation_settings enable row level security;
alter table public.ranking_evaluation_responses enable row level security;
revoke all on public.ranking_evaluation_settings, public.ranking_evaluation_responses from public, anon, authenticated;
grant select, update on public.ranking_evaluation_settings to service_role;
grant select, insert, delete on public.ranking_evaluation_responses to service_role;
create function public.ranking_evaluation_submit(p_answers jsonb,p_test boolean)
returns boolean language plpgsql security invoker set search_path = '' as $$
declare v_phase text;
begin
  if not p_test then
    select phase into v_phase from public.ranking_evaluation_settings where survey_key='ranking_2026' for share;
    if v_phase is distinct from 'open' then return false; end if;
  end if;
  insert into public.ranking_evaluation_responses(answers,is_test) values(p_answers,p_test);
  return true;
end;
$$;
revoke all on function public.ranking_evaluation_submit(jsonb,boolean) from public,anon,authenticated;
grant execute on function public.ranking_evaluation_submit(jsonb,boolean) to service_role;
create function public.ranking_evaluation_transition(p_phase text)
returns boolean language plpgsql security invoker set search_path = '' as $$
declare affected integer;
begin
  update public.ranking_evaluation_settings set phase=p_phase
    where survey_key='ranking_2026' and ((phase='draft' and p_phase='open') or (phase='open' and p_phase='closed'));
  get diagnostics affected=row_count;
  return affected=1;
end;
$$;
revoke all on function public.ranking_evaluation_transition(text) from public,anon,authenticated;
grant execute on function public.ranking_evaluation_transition(text) to service_role;