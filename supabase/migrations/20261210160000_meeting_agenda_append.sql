-- 텔레그램 「할일」 → 회의 안건 한 줄 (2026-12-10 대표 결정). The bot runs as the service role, and a knowledge meeting can only be
-- changed through a meeting command that checks the caller is an attendee. A staff member who is not an attendee may still add a to-do,
-- so this one narrow function appends a line to an upcoming meeting's 안건 for the service role only: nothing else changes, a finished
-- meeting is refused, and a line already there is not added twice. Additive: no table or existing function changes.
begin;
create or replace function public.os_meeting_agenda_append(p_meeting_id uuid, p_line text, p_actor uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
declare m public.os_records; agenda text; next_agenda text;
begin
  if length(btrim(coalesce(p_line,'')))=0 or length(p_line)>1000 or position(E'\n' in p_line)>0 then
    raise exception 'OS_AGENDA_LINE_INVALID' using errcode='22023'; end if;
  if not exists(select 1 from public.os_profiles where id=p_actor and is_active) then
    raise exception 'OS_AGENDA_ACTOR_INVALID' using errcode='42501'; end if;
  select * into m from public.os_records where id=p_meeting_id and record_type='meeting' and metadata->>'workspace'='knowledge'
    and archived_at is null for update;
  if not found then raise exception 'OS_MEETING_NOT_FOUND' using errcode='P0002'; end if;
  if m.status not in ('planned','active') then raise exception 'OS_MEETING_LOCKED' using errcode='42501'; end if;
  agenda:=coalesce(m.metadata->>'agenda','');
  if position(p_line in agenda)>0 then return jsonb_build_object('id',m.id,'added',false); end if;
  next_agenda:=case when btrim(agenda)='' then p_line else rtrim(agenda,E' \t\r\n')||E'\n'||p_line end;
  perform pg_catalog.set_config('os.workspace_meeting_ok','1',true);
  update public.os_records set metadata=jsonb_set(metadata,'{agenda}',to_jsonb(next_agenda)),updated_by=p_actor where id=m.id;
  -- Same document sync as meeting.save: the meeting's page shows 안건 above the notes.
  update public.os_documents set content_md=next_agenda||E'\n\n'||coalesce(m.description,'') where meeting_record_id=m.id and status<>'archived';
  perform pg_catalog.set_config('os.workspace_meeting_ok','',true);
  return jsonb_build_object('id',m.id,'added',true);
end $$;
revoke all on function public.os_meeting_agenda_append(uuid,text,uuid) from public,anon,authenticated;
grant execute on function public.os_meeting_agenda_append(uuid,text,uuid) to service_role;
commit;
