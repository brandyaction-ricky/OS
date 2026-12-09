-- 라클 시기 매출 (OS 개발 요청 2026-12-09): GA4's 라이브클래스 day × touch rows (2026-06-01 ~ 10-29), loaded once so 영상별 매출 reaches
-- before 마이인's first sale (10-19). Company money: the rows are loaded from a local file in the SQL editor, never kept in this public
-- repo. Only the server (service role) reads them; the API decides who sees totals, like 마이인's sales. A re-run of the load adds no row
-- (one row per day and touch). Never mixed into 마이인's ledger: GA counts fewer than were paid.
create table if not exists public.os_liveklass_ga_sales (
  day date not null,
  source text not null,
  medium text not null,
  campaign text not null,
  content text not null,
  orders integer not null default 0 check (orders >= 0),
  revenue bigint not null default 0 check (revenue >= 0),
  origin text not null default 'liveklass_ga',
  loaded_at timestamptz not null default now(),
  primary key (day, source, medium, campaign, content)
);
alter table public.os_liveklass_ga_sales enable row level security;
revoke all on public.os_liveklass_ga_sales from public, anon, authenticated;
grant all on public.os_liveklass_ga_sales to service_role;
