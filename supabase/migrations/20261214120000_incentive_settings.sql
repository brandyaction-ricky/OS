-- 인센티브 계산기 (2026-12-14 대표 요청, 개발 요청 67120fcd). Who is paid and at what rate must not live in code or in
-- company documents, so one settings row keeps them, and only the people listed in os_incentive_viewers may read or change it
-- (대표 결정: 정호·리키·시아). Admin role and finance access do not open it. Neither table has a policy for signed-in users:
-- the screen goes through /api/v1/finance/incentive, which checks the viewer list with the service role.
-- The viewer list starts empty: the members are added as a separate, approved data step per environment, for example
--   insert into public.os_incentive_viewers(member_id) values ('<profile id>') on conflict do nothing;
-- Additive: two new tables and one read-only function. No existing table or function changes.
begin;

create table if not exists public.os_incentive_viewers (
  member_id uuid primary key references public.os_profiles(id) on delete cascade,
  created_at timestamptz not null default now()
);

create table if not exists public.os_incentive_settings (
  id smallint primary key default 1 check (id = 1),
  config jsonb not null default '{"edu":[],"myin":[],"team":[]}'::jsonb,
  version integer not null default 1,
  updated_by uuid references public.os_profiles(id) on delete set null,
  updated_at timestamptz not null default now()
);
insert into public.os_incentive_settings(id) values (1) on conflict do nothing;

alter table public.os_incentive_viewers enable row level security;
alter table public.os_incentive_settings enable row level security;
revoke all on public.os_incentive_viewers, public.os_incentive_settings from public, anon, authenticated;

-- Lets the menu show 「인센티브 계산기」 only to a listed, active member. It reveals nothing but the caller's own yes/no.
create or replace function public.os_incentive_viewer()
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.os_incentive_viewers v join public.os_profiles p on p.id = v.member_id
    where v.member_id = auth.uid() and p.is_active
  );
$$;
revoke all on function public.os_incentive_viewer() from public, anon;
grant execute on function public.os_incentive_viewer() to authenticated;

commit;
