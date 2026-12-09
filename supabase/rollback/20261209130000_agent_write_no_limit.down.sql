-- Puts the AI write limits back: without a row the function uses its built-in limits (1 min 5/20, 24 h 30/200/1000).
delete from public.os_agent_write_rate_limits where note = '한도 없음 (대표 2026-12-09)';
