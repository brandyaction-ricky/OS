begin;
-- Earlier releases have no machine-readable proof. Do not classify legacy history as overdue.
create table public.os_release_notice_start (
  singleton boolean primary key default true check (singleton),
  tracked_from timestamptz not null default now()
);
alter table public.os_release_notice_start enable row level security;
revoke all on table public.os_release_notice_start from public, anon, authenticated;
grant select on table public.os_release_notice_start to service_role;
insert into public.os_release_notice_start default values;
-- A receipt is server evidence, never a value supplied by a record editor.
create table public.os_release_notice_receipts (
  log_id uuid primary key references public.os_records(id) on delete cascade,
  deployment_id uuid unique references public.os_records(id) on delete set null,
  log_version integer not null,
  room text check (room in ('edu','myin')),
  state text not null default 'sending' check (state in ('sending','sent','failed','unknown')),
  message_ids bigint[] not null default '{}',
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  check (state <> 'sent' or (room is not null and cardinality(message_ids)>0 and array_position(message_ids,null) is null and 0 < all(message_ids) and finished_at is not null))
);
alter table public.os_release_notice_receipts enable row level security;
revoke all on table public.os_release_notice_receipts from public, anon, authenticated;
grant select, insert, update on table public.os_release_notice_receipts to service_role;
commit;
