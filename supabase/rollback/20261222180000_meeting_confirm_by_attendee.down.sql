-- Puts back the three functions of 20261222180000_meeting_confirm_by_attendee.sql: only the writer or an admin confirms,
-- 「해결」 returns to 미결, no notice at review. Meetings confirmed meanwhile and their records stay as they are.
begin;

do $migration$
declare
  target record;
  def text;
begin
  for target in select * from (values
    ('public.os_knowledge_workflow_command(jsonb)',
     $a$if m.status<>'review' or not(m.owner_id=u or public.os_is_admin()) or exists($a$,
     $b$if m.status<>'review' or exists($b$),
    ('public.os_knowledge_workflow_command(jsonb)',
     $a$if m.status='review' and not(m.owner_id=u or public.os_is_admin()) then raise exception 'OS_MEETING_REVIEW_LOCKED' using errcode='42501'; end if;$a$,
     $b$-- review: any attendee may save (2026-12-22)$b$),
    ('public.os_team_command(jsonb)',
     $a$item||jsonb_build_object('state','pending')$a$,
     $b$item||jsonb_build_object('state',case when item->>'state'='discarded' then 'discarded' else 'pending' end)$b$),
    ('public.os_workspace_meeting_notice()',
     $a$new.status in ('active','done') then$a$,
     $b$new.status in ('active','review','done') then$b$),
    ('public.os_workspace_meeting_notice()',
     $a$new.id,'knowledge_update',$a$,
     $b$new.id,case when new.status='review' then 'knowledge_review' else 'knowledge_update' end,$b$)
  ) as edits(signature, after_text, before_text)
  loop
    def := pg_get_functiondef(target.signature::regprocedure);
    if position(target.after_text in def) > 0 then continue; end if;
    if (length(def) - length(replace(def, target.before_text, ''))) / length(target.before_text) <> 1 then
      raise exception 'MEETING_CONFIRM_ROLLBACK_CHANGED: % (%)', target.signature, left(target.before_text, 60);
    end if;
    execute replace(def, target.before_text, target.after_text);
  end loop;
end $migration$;

commit;
