begin;

-- Service only. Never place object paths, bearer URLs or transcripts in shared os_records.
create table public.os_threads_video_jobs (
  publication_id uuid primary key references public.os_records(id) on delete cascade,
  owner_id uuid not null references public.os_profiles(id),
  revision integer not null check (revision > 0),
  payload jsonb not null check (payload->>'stage' in ('upload','queued','working','failed','ready','text')),
  updated_at timestamptz not null default now()
);
alter table public.os_threads_video_jobs enable row level security;
revoke all on public.os_threads_video_jobs from public,anon,authenticated;
grant select,insert,update on public.os_threads_video_jobs to service_role;
create index os_threads_video_queue on public.os_threads_video_jobs(owner_id,(payload->>'stage'),updated_at);

-- Serialize with the existing review / claim lock. A video is immutable from
-- send-to-review until the owner explicitly reopens their private draft.
create function public.os_threads_video_draft_guard() returns trigger
language plpgsql set search_path = public, pg_temp as $$
begin
  if tg_op='UPDATE' and (new.owner_id<>old.owner_id or new.publication_id<>old.publication_id or new.revision<>old.revision+1) then
    raise exception 'VIDEO_REVISION_CONFLICT';
  end if;
  perform 1 from public.os_records r where r.id=new.publication_id and r.owner_id=new.owner_id
    and r.record_type='content_publish' and r.metadata->>'space'='personal'
    and r.metadata->>'channel'='threads' and (r.metadata->>'shared') is distinct from 'team'
    and r.archived_at is null and r.status in ('draft','blocked')
    and r.title like '[AI까치%' for update;
  if not found or exists (select 1 from public.os_threads_publication_runs p
    where p.publication_id = new.publication_id and (p.state in ('running','uncertain','published')
    or (p.mode='live' and jsonb_array_length(p.checkpoint->'receipts')>0))) then
    raise exception 'VIDEO_DRAFT_LOCKED';
  end if;
  new.updated_at=now();
  return new;
end $$;
revoke all on function public.os_threads_video_draft_guard() from public,anon,authenticated;
create trigger os_threads_video_draft_guard before insert or update on public.os_threads_video_jobs
for each row execute function public.os_threads_video_draft_guard();

-- Prevent changing a draft to the text-only/team route or freezing an in-flight render.
create function public.os_threads_video_source_guard() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare job_stage text;
begin
  select payload->>'stage' into job_stage from public.os_threads_video_jobs where publication_id=old.id;
  if found and (new.title not like '[AI까치%' or new.metadata->>'shared'='team'
    or new.owner_id is distinct from old.owner_id or new.metadata->>'channel' is distinct from 'threads'
    or (new.status in ('review','ready','scheduled','published') and job_stage not in ('ready','text'))) then
    raise exception 'VIDEO_REVIEW_REQUIRED';
  end if;
  return new;
end $$;
revoke all on function public.os_threads_video_source_guard() from public,anon,authenticated;
create trigger os_threads_video_source_guard before update on public.os_records
for each row when (old.record_type='content_publish' and old.title like '[AI까치%')
execute function public.os_threads_video_source_guard();
commit;
