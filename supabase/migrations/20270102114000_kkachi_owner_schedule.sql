begin;
-- A human reservation is distinct from the generic review checklist and reminder calendar.
create table public.os_kkachi_approvals (
 id uuid primary key default gen_random_uuid(),
 owner_id uuid not null references public.os_profiles(id),
 publication_id uuid not null references public.os_records(id),
 source_version integer not null check(source_version>0),
 video_revision integer not null check(video_revision>0),
 media_proof text not null check(media_proof ~ '^[a-f0-9]{64}$'),
 account_key text not null check(account_key ~ '^[a-f0-9]{64}$'),
 external_account_id text not null,
 account_updated_at timestamptz not null,
 due_at timestamptz not null check((due_at at time zone 'Asia/Seoul')::time=time '20:00'),
 approved_at timestamptz not null default clock_timestamp(),
 state text not null default 'approved' check(state in ('approved','cancelled','changed','claimed','held')),
 decided_at timestamptz,
 operation_id uuid,
 check (approved_at < due_at)
);
alter table public.os_kkachi_approvals enable row level security;
revoke all on public.os_kkachi_approvals from public, anon, authenticated;
grant select,insert,update on public.os_kkachi_approvals to service_role;
create unique index os_kkachi_one_slot on public.os_kkachi_approvals(external_account_id,due_at)
  where state in ('approved','claimed');
create unique index os_kkachi_one_story on public.os_kkachi_approvals(publication_id)
  where state in ('approved','claimed');

-- Editing a draft, re-rendering or re-linking never carries its old consent forward.
create function public.os_kkachi_clear_approval() returns trigger
language plpgsql security definer set search_path=public,pg_temp as $$
begin
 if tg_table_name='os_records' then
  update public.os_kkachi_approvals set state='changed',decided_at=clock_timestamp()
   where publication_id=old.id and state='approved';
 elsif tg_table_name='os_threads_video_jobs' then
  update public.os_kkachi_approvals set state='changed',decided_at=clock_timestamp()
   where publication_id=old.publication_id and state='approved';
 else
  update public.os_kkachi_approvals set state='changed',decided_at=clock_timestamp()
   where external_account_id=old.external_account_id and owner_id=old.owner_id and state='approved';
 end if;
 return null;
end $$;
revoke all on function public.os_kkachi_clear_approval() from public,anon,authenticated;
create trigger os_kkachi_record_changed after update on public.os_records
 for each row when (old.record_type='content_publish' and old.title like '[AI까치%')
 execute function public.os_kkachi_clear_approval();
create trigger os_kkachi_video_changed after update or delete on public.os_threads_video_jobs
 for each row execute function public.os_kkachi_clear_approval();
create trigger os_kkachi_connection_changed after update of updated_at,status,account_name,external_account_id,owner_id,encrypted_access_token,scopes,team_shared or delete on public.os_meta_connections
 for each row when (old.platform='threads') execute function public.os_kkachi_clear_approval();

-- Both insertion and consumption compare the exact server-side versions under lock.
create function public.os_kkachi_schedule_command(
 p_action text, p_owner uuid, p_record uuid, p_version integer, p_revision integer, p_proof text,
 p_external text, p_account_key text, p_connected timestamptz, p_due timestamptz,
 p_id uuid default null, p_operation uuid default null
) returns jsonb language plpgsql security invoker set search_path=public,pg_temp as $$
declare
 rec public.os_records; job public.os_threads_video_jobs; conn public.os_meta_connections;
 slot public.os_kkachi_approvals; run public.os_threads_publication_runs;
 original timestamptz; moment timestamptz;
begin
 select * into strict rec from public.os_records where id=p_record and owner_id=p_owner
   and record_type='content_publish' and metadata->>'space'='personal' and metadata->>'channel'='threads'
   and metadata->>'shared' is distinct from 'team' and title like '[AI까치%' and archived_at is null
   and status in ('draft','blocked') and version=p_version for update;
 if p_action='cancel' then
  update public.os_kkachi_approvals set state='cancelled',decided_at=clock_timestamp()
   where id=p_id and publication_id=p_record and owner_id=p_owner and source_version=p_version
   and state='approved';
  if not found then raise exception 'KKACHI_CHANGED'; end if;
  -- Invalidate an old tab and a delayed replay of the original click.
  update public.os_records set updated_by=p_owner where id=p_record;
  return jsonb_build_object('state','cancelled');
 end if;
 select * into strict job from public.os_threads_video_jobs where publication_id=p_record
   and owner_id=p_owner and revision=p_revision and payload->>'stage'='ready'
   and payload->>'source'=rec.metadata->>'kkachiNews' and payload->>'korean'='true'
   and payload#>>'{screening,originalAudio}'='true'
   and payload#>>'{screening,rendered}'=payload->>'digest'
   and payload#>>'{screening,publishedAt}'=rec.metadata->>'kkachiDate'
   and jsonb_array_length(payload->'cues')>0 and length(trim(payload->>'rights'))>0;
 original:=(job.payload#>>'{screening,publishedAt}')::timestamptz;
 select * into strict conn from public.os_meta_connections where owner_id=p_owner
   and platform='threads' and external_account_id=p_external and lower(ltrim(account_name,'@'))='ai.kkachi'
   and 'threads_content_publish'=any(scopes) and status='connected' and updated_at=p_connected and account_type<>'MOCK'
   and token_expires_at>p_due for share;
 moment:=clock_timestamp();
 if original is null or original>moment or original+interval '72 hours'<greatest(moment,p_due)
   or not exists(select 1 from public.os_profiles where id=p_owner and is_active)
   or exists(select 1 from public.os_publication_events where platform='threads' and event in ('published','url_recorded')
        and (publish_record_id=p_record or ((external_account_id=p_external or lower(ltrim(account_handle,'@'))='ai.kkachi')
          and at>=p_due-interval '20 hours' and at<p_due+interval '4 hours')))
   or exists(select 1 from public.os_threads_publication_runs where mode='live' and
      (publication_id=p_record or (external_account_id=p_external and
       (state in ('running','uncertain') or coalesce(completed_at,started_at)>=p_due-interval '20 hours'
          and coalesce(completed_at,started_at)<p_due+interval '4 hours'))))
   then raise exception 'KKACHI_BLOCKED'; end if;
 if p_action='approve' then
  if p_due<=moment or p_due>moment+interval '24 hours' or p_id is not null or p_operation is not null
    then raise exception 'KKACHI_TIME'; end if;
  insert into public.os_kkachi_approvals(owner_id,publication_id,source_version,video_revision,
    media_proof,external_account_id,account_key,account_updated_at,due_at)
   values(p_owner,p_record,p_version,p_revision,p_proof,p_external,p_account_key,p_connected,p_due)
   returning * into slot;
  return jsonb_build_object('state','approved','approval',slot.id);
 end if;
 if p_action is distinct from 'claim' or p_operation is null or moment<p_due or moment>=p_due+interval '1 minute'
   then raise exception 'KKACHI_TIME'; end if;
 update public.os_kkachi_approvals set state='claimed',decided_at=moment,operation_id=p_operation
   where id=p_id and publication_id=p_record and owner_id=p_owner and state='approved' and due_at=p_due
     and source_version=p_version and video_revision=p_revision and media_proof=p_proof
     and external_account_id=p_external and account_key=p_account_key and account_updated_at=p_connected
   returning * into strict slot;
 -- Log the actual single owner action, never fabricate five individual checklist clicks.
 insert into public.os_content_review_log(owner_id,publish_record_id,content_version,result,checks,note,created_by,created_at)
 values(p_owner,p_record,p_version,'ready',jsonb_build_array(jsonb_build_object('key','kkachiSchedule',
  'by','me','ok',true,'approval',slot.id,'due',slot.due_at)), 'AI까치 원고·영상 예약 발행 승인',p_owner,slot.approved_at);
 update public.os_records set status='ready',stage='approved',updated_by=p_owner
   where id=p_record returning * into strict rec;
 select * into strict run from public.os_threads_publication_claim(p_owner,p_record,rec.version,
   p_owner,p_external,conn.account_name,'live',p_operation);
 if run.operation_id is distinct from p_operation or run.state<>'running' then raise exception 'KKACHI_CHANGED'; end if;
 return to_jsonb(run);
end $$;
revoke all on function public.os_kkachi_schedule_command(text,uuid,uuid,integer,integer,text,text,text,timestamptz,timestamptz,uuid,uuid) from public,anon,authenticated;
grant execute on function public.os_kkachi_schedule_command(text,uuid,uuid,integer,integer,text,text,text,timestamptz,timestamptz,uuid,uuid) to service_role;
commit;
