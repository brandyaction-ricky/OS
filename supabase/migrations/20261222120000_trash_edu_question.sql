-- 교육 질문답변 (2026-12-22): when a question is deleted or made private in EDU, the daily import moves its OS summary to the trash.
-- A status change needs a signed-in person (os_set_document_status); this runs that same function as the document's own owner, for
-- documents the import made and nothing else. Server key only.
create or replace function public.os_trash_edu_question(p_document_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare d public.os_documents;
begin
  select * into d from public.os_documents where id = p_document_id and source = 'edu_question';
  if not found then raise exception 'OS_DOC_NOT_FOUND' using errcode = 'P0002'; end if;
  perform public.os_agent_as_owner(d.owner_id);
  perform public.os_set_document_status(d.id, 'archived'::public.os_doc_status, '에듀에서 지워졌거나 비공개로 바뀐 질문 (자동)');
  perform public.os_agent_as_owner(null);
end;
$$;
revoke all on function public.os_trash_edu_question(uuid) from public, anon, authenticated;
grant execute on function public.os_trash_edu_question(uuid) to service_role;
