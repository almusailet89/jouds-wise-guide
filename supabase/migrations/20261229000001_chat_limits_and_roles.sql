-- 1. Chat usage was never counted: the key pointed at profiles.id, but every row is
--    written with the auth user id, so each insert was refused.
alter table public.usage_counters drop constraint if exists usage_counters_user_id_fkey;
alter table public.usage_counters add constraint usage_counters_user_id_fkey
  foreign key (user_id) references auth.users(id) on delete cascade;

-- Count one request in a single step, so parallel requests cannot share a count.
create or replace function public.increment_ai_usage(p_user_id uuid)
returns integer language sql security definer set search_path = '' as $$
  insert into public.usage_counters as c (user_id, window_hour, ai_requests)
  values (p_user_id, date_trunc('hour', now()), 1)
  on conflict (user_id, window_hour) do update set ai_requests = c.ai_requests + 1
  returning ai_requests
$$;
revoke all on function public.increment_ai_usage(uuid) from public, anon, authenticated;
grant execute on function public.increment_ai_usage(uuid) to service_role;

-- 2. Last plan seen in Stripe, so limits do not need a Stripe call on every request.
create table if not exists public.stripe_plan_cache (
  user_id uuid primary key references auth.users(id) on delete cascade,
  tier text check (tier in ('essential', 'signature')),
  period_end timestamptz,
  checked_at timestamptz not null default now()
);
alter table public.stripe_plan_cache enable row level security; -- no policies: server only
revoke all on public.stripe_plan_cache from anon, authenticated;
grant all on public.stripe_plan_cache to service_role;

-- 3. One role per person. The old (user_id, role) rule let a role change add a second
--    row or fail, instead of replacing the first.
alter table public.user_roles drop constraint if exists user_roles_user_id_key;
alter table public.user_roles add constraint user_roles_user_id_key unique (user_id);
alter table public.user_roles drop constraint if exists user_roles_user_id_role_key;

create or replace function public.handle_new_user_role()
returns trigger language plpgsql security definer set search_path to 'public' as $$
begin
  insert into public.user_roles (user_id, role) values (new.user_id, 'user')
  on conflict (user_id) do nothing;
  return new;
end $$;
