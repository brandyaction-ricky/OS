-- 영상 찾기 (대표 2026-12-16, nexlev에서 가져온 것): additive only, read and written by the server alone.
-- 비슷한 썸네일 찾기 (A안): each kept video's thumbnail gets a short AI description (구도 · 인물 · 글자 · 색 · 강조) and that
-- description's embedding, so the screen finds thumbnails that look alike among the ones the OS has already seen.
begin;
alter table public.os_yt_finder_videos add column if not exists thumb_desc text check (thumb_desc is null or char_length(thumb_desc) <= 600);
alter table public.os_yt_finder_videos add column if not exists thumb_vec extensions.vector(512);
create index if not exists os_yt_finder_videos_thumb_todo on public.os_yt_finder_videos (first_seen_at desc) where thumb_vec is null;

-- ponytail: an exact scan over every described thumbnail (rows not collected leave after about a month); add an hnsw index past ~50,000 rows.
create or replace function public.os_yt_finder_similar_thumbs(p_vec extensions.vector(512), p_limit integer default 12, p_skip text default null)
returns table (id text, similarity double precision)
language sql stable security invoker set search_path = public, extensions
as $$
  select v.id, 1 - (v.thumb_vec <=> p_vec)
  from public.os_yt_finder_videos v
  where v.thumb_vec is not null and (p_skip is null or v.id <> p_skip)
  order by v.thumb_vec <=> p_vec
  limit least(greatest(p_limit, 1), 40);
$$;

revoke all on function public.os_yt_finder_similar_thumbs(extensions.vector, integer, text) from public, anon, authenticated;
grant execute on function public.os_yt_finder_similar_thumbs(extensions.vector, integer, text) to service_role;
commit;
