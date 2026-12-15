-- Supercup edition artwork selection (already applied to production).
alter table public.supercup_editions add column if not exists logo_variant text not null default 'normal';
alter table public.supercup_editions drop constraint if exists supercup_editions_logo_variant_check;
alter table public.supercup_editions add constraint supercup_editions_logo_variant_check check (logo_variant = 'normal' or (logo_variant = 'jubileum' and year in (2029,2034)));
