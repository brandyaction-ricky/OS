-- 영상 찾기 (대표 2026-12-16, 뷰트랩식): additive only, two new tables read and written by the server alone.
-- os_yt_finder_videos: one row per found YouTube video with its view count over time (points = [[epoch seconds, views], …]),
-- so 노출 확률 (recent daily gain ÷ average daily gain since upload) can be worked out. Search finds are re-measured for 3 days,
-- collected ones every day; older points thin to one a day.
-- os_yt_finder_marks: who collected (수집) or removed (영상 제거 · 채널 제거) what; a collect mark carries that person's folder and memo;
-- watch_channel = a channel added to 채널 분석 (the team's list).
begin;
create table if not exists public.os_yt_finder_videos (
  id text primary key check (id ~ '^[A-Za-z0-9_-]{11}$'),
  channel_id text not null check (char_length(channel_id) between 1 and 64),
  info jsonb not null default '{}'::jsonb,
  views bigint not null default 0 check (views >= 0),
  points jsonb not null default '[]'::jsonb,
  collected boolean not null default false,
  first_seen_at timestamptz not null default now(),
  measured_at timestamptz not null default now(),
  watch_until timestamptz not null default now() + interval '3 days'
);
create index if not exists os_yt_finder_videos_channel on public.os_yt_finder_videos (channel_id);
create index if not exists os_yt_finder_videos_due on public.os_yt_finder_videos (measured_at) where collected;
create index if not exists os_yt_finder_videos_watch on public.os_yt_finder_videos (watch_until, measured_at);

create table if not exists public.os_yt_finder_marks (
  user_id uuid not null,
  kind text not null check (kind in ('collect', 'hide_video', 'hide_channel', 'watch_channel')),
  target text not null check (char_length(target) between 1 and 64),
  by_name text not null default '' check (char_length(by_name) <= 80),
  label text not null default '' check (char_length(label) <= 300),
  folder text not null default '' check (char_length(folder) <= 40),
  memo text not null default '' check (char_length(memo) <= 300),
  created_at timestamptz not null default now(),
  primary key (user_id, kind, target)
);
create index if not exists os_yt_finder_marks_collect on public.os_yt_finder_marks (created_at desc) where kind = 'collect';
create index if not exists os_yt_finder_marks_watch on public.os_yt_finder_marks (created_at desc) where kind = 'watch_channel';

alter table public.os_yt_finder_videos enable row level security;
alter table public.os_yt_finder_marks enable row level security;
revoke all on table public.os_yt_finder_videos from public, anon, authenticated;
revoke all on table public.os_yt_finder_marks from public, anon, authenticated;
grant select, insert, update, delete on table public.os_yt_finder_videos to service_role;
grant select, insert, update, delete on table public.os_yt_finder_marks to service_role;
commit;
