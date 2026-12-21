-- Only the server can stage an import or claim a daily publication.
create table public.os_process_plans (
  id uuid primary key default gen_random_uuid(),
  chat text not null,
  author text not null,
  actor uuid not null references public.os_profiles(id),
  message_id bigint not null,
  cohort text not null,
  plan jsonb not null,
  source_link text not null,
  task_ids uuid[] not null default array[]::uuid[],
  last_day date not null,
  created_at timestamptz not null default now(),
  state text not null default 'draft' check (state in ('draft','active','cancelled')),
  unique(chat, message_id)
);
create unique index os_process_one_per_cohort on public.os_process_plans(chat, cohort) where state='active';
create table public.os_process_posts (
  plan_id uuid not null references public.os_process_plans(id),
  day date not null,
  message_id bigint,
  primary key (plan_id, day)
);
alter table public.os_process_plans enable row level security;
alter table public.os_process_posts enable row level security;
revoke all on public.os_process_plans, public.os_process_posts from public, anon, authenticated;
grant select, insert, update on public.os_process_plans, public.os_process_posts to service_role;

-- Lock the preview and atomically publish exactly the rows the sender reviewed.
create function public.os_confirm_process(p_id uuid, p_chat text, p_author text, p_actor uuid)
returns boolean language plpgsql security invoker set search_path='' as $$
declare
  draft public.os_process_plans%rowtype;
begin
  select * into draft from public.os_process_plans
    where id=p_id and chat=p_chat and author=p_author and actor=p_actor and state='draft'
      and created_at > now()-interval '30 minutes' for update;
  if not found then return false; end if;
  update public.os_process_plans set state='active' where id=p_id;
  with inserted as (insert into public.os_records
    (record_type, title, description, brand, status, due_date, owner_id, assignee_id, created_by, updated_by, source_url, metadata)
  select 'task', line->>'title', line->>'note', '브랜디액션 에듀', 'planned',
    (line->>'due')::date, p_actor, (line->>'member')::uuid, p_actor, p_actor, nullif(draft.source_link,''),
    jsonb_build_object('source','telegram_process','processId',p_id,'processCohort',draft.cohort,
      'processGroup',line->>'group','processPerson',line->>'person','processNext',line->>'next',
      'processReview',line->'review','processNumber',line->'number',
      'processDates',draft.plan->'milestones','processAgenda',draft.plan->'agenda')
  from jsonb_array_elements(draft.plan->'lines') as line returning id)
  update public.os_process_plans set task_ids=(select array_agg(id) from inserted) where id=p_id and exists(select from inserted);
  if not found then raise exception 'empty process'; end if;
  return true;
end;
$$;
revoke all on function public.os_confirm_process(uuid,text,text,uuid) from public, anon, authenticated;
grant execute on function public.os_confirm_process(uuid,text,text,uuid) to service_role;
