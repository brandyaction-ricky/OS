begin;
drop function if exists public.os_yt_finder_similar_thumbs(extensions.vector, integer, text);
drop index if exists public.os_yt_finder_videos_thumb_todo;
alter table public.os_yt_finder_videos drop column if exists thumb_vec;
alter table public.os_yt_finder_videos drop column if exists thumb_desc;
commit;
