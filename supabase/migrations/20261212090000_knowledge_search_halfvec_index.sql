-- 지식 검색의 의미 검색 단계가 4초를 넘던 문제 (2026-12-12, 운영 읽기 전용 측정).
--   * os_search_knowledge: mean 1.2 s, max 48.7 s over ~14,600 calls; the app gives up at 4 s, the database keeps going (service_role
--     statement_timeout 60 s), so searches made together pile up.
--   * the vector index os_document_chunks_embedding_hnsw is 575 MB; shared_buffers is 320 MB. Each search reads much of it from disk.
--   * a function-level statement_timeout does not stop the statement already running (tested with a temporary function).
-- Step 1 of 3, additive: an HNSW index on a half-precision copy of each 1536-dimension embedding (about half the size).
-- Nothing reads it until step 2. On the live database run it alone, outside a transaction, as
--   set maintenance_work_mem = '256MB';
--   create index concurrently if not exists os_document_chunks_embedding_half_hnsw on ...;
-- Step 3 (separate approval, after step 2 is checked): drop os_document_chunks_embedding_hnsw.
-- Undo: supabase/rollback/20261212090100_knowledge_search_halfvec.down.sql
create index if not exists os_document_chunks_embedding_half_hnsw
  on public.os_document_chunks using hnsw ((embedding::extensions.halfvec(1536)) extensions.halfvec_cosine_ops)
  with (m = 16, ef_construction = 64);
