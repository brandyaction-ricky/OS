-- B-roll 클립 창고 (대표 2026-11-29, 「B-roll 에세이형」): the owner's own videos stay on the computer that keeps them; a clip is only
-- (source file, start, end) with a three-frame strip in os-content-media/broll/ and the AI's tags. Additive only: a new table, read by
-- staff (partners excluded; they pick clips on the B-roll 기획표), written only by the server (worker import, AI tags, 빼 두기, used-in).

create table if not exists public.os_broll_clips (
  id text primary key check (id ~ '^[0-9a-f]{12}-[0-9]{3}$'),
  source text not null check (source ~ '^[0-9a-f]{12}$'),
  file text not null check (char_length(file) between 1 and 500),
  start_s numeric(9,2) not null check (start_s >= 0),
  end_s numeric(9,2) not null check (end_s > start_s),
  width integer not null check (width > 0),
  height integer not null check (height > 0),
  fps numeric(6,2),
  bitrate integer,
  brightness numeric(4,3),
  thumb_path text not null check (char_length(thumb_path) <= 300),
  tags jsonb not null default '{}'::jsonb,
  tag_text text not null default '' check (char_length(tag_text) <= 600),
  excluded boolean not null default false,
  exclude_reason text not null default '' check (char_length(exclude_reason) <= 200),
  used jsonb not null default '[]'::jsonb,
  tagged_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists os_broll_clips_source on public.os_broll_clips (source);
create index if not exists os_broll_clips_untagged on public.os_broll_clips (created_at) where tagged_at is null;

alter table public.os_broll_clips enable row level security;
drop policy if exists os_broll_clips_read on public.os_broll_clips;
create policy os_broll_clips_read on public.os_broll_clips for select to authenticated using (public.os_is_staff());
revoke all on public.os_broll_clips from anon;
grant select on public.os_broll_clips to authenticated;
