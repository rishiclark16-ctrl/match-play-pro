-- Onboarding and tutorials show once per person, ever (3.4).
--
-- 1. 14 profiles from April 2026 were stuck at has_onboarded = false, so the
--    app sent them to onboarding on every launch. All have names and most have
--    played. Mark them onboarded.
-- 2. tutorials_seen records which tutorials a person has seen, so a reinstall
--    or a new phone doesn't show them again. Keys: app, scorecard, ai_builder.
-- 3. mark_tutorial_seen(key) adds a key for the caller only.

update public.profiles
   set has_onboarded = true
 where has_onboarded is distinct from true
   and created_at < '2026-12-01';

alter table public.profiles
  add column if not exists tutorials_seen text[] not null default '{}';

-- Anyone who has already played has seen the app and the scorecard.
update public.profiles p
   set tutorials_seen = array['app', 'scorecard']
 where exists (select 1 from public.players pl where pl.profile_id = p.id);

create or replace function public.mark_tutorial_seen(p_key text)
returns void
language sql
security definer
set search_path = public
as $$
  update public.profiles
     set tutorials_seen = array_append(tutorials_seen, p_key)
   where id = auth.uid()
     and p_key in ('app', 'scorecard', 'ai_builder')
     and not (p_key = any(tutorials_seen));
$$;

revoke all on function public.mark_tutorial_seen(text) from public, anon;
grant execute on function public.mark_tutorial_seen(text) to authenticated;
