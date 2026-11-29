-- Rollback of 20261129150000_broll_clips: the B-roll 클립 창고 table goes away (the videos stay on the computer that keeps them;
-- strips in os-content-media/broll/ are left for a separate cleanup).
begin;
drop table if exists public.os_broll_clips;
delete from supabase_migrations.schema_migrations where version = '20261129150000';
commit;
