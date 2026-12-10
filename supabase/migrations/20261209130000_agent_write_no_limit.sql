-- 대표 결정 2026-12-09: no count limit on what a staff member's AI key writes. An AI trash is a move to 휴지통 (restorable) and every
-- edit keeps its old version, so the per-minute / per-24h caps only stopped real work (e.g. moving 29 reference cards). Data-only:
-- the service-only config table already exists; the largest integer means "no limit" to os_assert_agent_write_access.
insert into public.os_agent_write_rate_limits (bucket, minute_limit, day_limit, note, updated_at)
values
  ('knowledge.create', 2147483647, 2147483647, '한도 없음 (대표 2026-12-09)', now()),
  ('knowledge.update', 2147483647, 2147483647, '한도 없음 (대표 2026-12-09)', now()),
  ('knowledge.move',   2147483647, 2147483647, '한도 없음 (대표 2026-12-09)', now()),
  ('knowledge.delete', 2147483647, 2147483647, '한도 없음 (대표 2026-12-09)', now())
on conflict (bucket) do update
  set minute_limit = excluded.minute_limit, day_limit = excluded.day_limit, note = excluded.note, updated_at = excluded.updated_at;
