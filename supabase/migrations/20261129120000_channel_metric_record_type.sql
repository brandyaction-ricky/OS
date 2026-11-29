-- 채널 하루 기록 (2026-11-29): one record per YouTube channel per day lives in its own record type, so the 성과 page
-- (which reads content_metric) never counts it as a video. Additive: the old list plus 'channel_metric'; no row changes.
begin;
alter table public.os_records drop constraint if exists os_records_record_type_check;
alter table public.os_records add constraint os_records_record_type_check check (record_type in (
  'project','task','goal','kpi','decision','meeting','ai_job',
  'development_log','deployment','development_comment','development_notification','notification',
  'content_topic','content_script','content_package','content_short','content_publish','content_metric','content_comment','content_asset',
  'skill','knowledge_link','revenue','funnel','crm_action','customer','brand','connection','access_rule',
  'company_setting','channel','leave_balance','leave_request','expense','contract','subscription','company_document',
  'content_feedback','channel_metric'
));
commit;
