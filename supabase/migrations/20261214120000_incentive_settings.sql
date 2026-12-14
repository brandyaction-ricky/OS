-- 인센티브 계산기 (2026-12-14 대표 요청, 개발 요청 67120fcd). Who is paid and at what rate must not live in code or in
-- company documents, so one settings row keeps them. Only full finance access (admin or 재무 권한, 대표 결정) may read or
-- change it: the table has no policy for signed-in users, and /api/v1/finance/incentive checks finance access and reads it
-- with the service role. Additive: one new table. No existing table or function changes.
begin;

create table if not exists public.os_incentive_settings (
  id smallint primary key default 1 check (id = 1),
  config jsonb not null default '{"edu":[],"myin":[],"team":[]}'::jsonb,
  version integer not null default 1,
  updated_by uuid references public.os_profiles(id) on delete set null,
  updated_at timestamptz not null default now()
);
insert into public.os_incentive_settings(id) values (1) on conflict do nothing;

alter table public.os_incentive_settings enable row level security;
revoke all on public.os_incentive_settings from public, anon, authenticated;

commit;
