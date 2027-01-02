// Optional in-memory integration test. It never reads a database URL or connects to a server.
import { createRequire } from "node:module";
import { resolve } from "node:path";
const { PGlite } = createRequire(resolve(process.env.KKACHI_PGLITE_DIR || ".", "package.json"))(
  "@electric-sql/pglite",
);
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
const p = new PGlite();
const sql = (filename) => readFileSync("supabase/migrations/" + filename + ".sql", "utf8");
const owner = "00000000-0000-4000-8000-000000000001",
  rec = "00000000-0000-4000-8000-000000000002",
  rec2 = "00000000-0000-4000-8000-000000000003",
  op = "00000000-0000-4000-8000-000000000004";
const value = async (q, params) => Object.values((await p.query(q, params)).rows[0])[0];
const claim = (act, id = null, r = rec, v = 1, rev = 1, due = "2027-01-03 11:00Z", proof = "d".repeat(64)) =>
  value("select public.os_kkachi_schedule_command($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)", [
    act,
    owner,
    r,
    v,
    rev,
    proof,
    "test",
    "a".repeat(64),
    "2026-12-29 09:00Z",
    due,
    id,
    act === "claim" ? op : null,
  ]);
try {
  await p.exec(`
create role anon; create role authenticated; create role service_role bypassrls;
create table os_profiles(id uuid primary key,is_active bool);
create table os_records(id uuid primary key, owner_id uuid, record_type text, title text, description text, metadata jsonb,version integer default 1, status text, stage text, parent_id uuid, updated_by uuid, archived_at timestamptz, source_url text);
create table os_record_events(id serial primary key,record_id uuid,snapshot jsonb);
create function bump() returns trigger language plpgsql as $$begin new.version=old.version+1;return new;end$$;
create trigger bump before update on os_records for each row execute function bump();
create function snap() returns trigger language plpgsql as $$begin insert into os_record_events(record_id,snapshot) values(new.id,to_jsonb(new));return new;end$$;
create trigger snap after update on os_records for each row execute function snap();
create table os_meta_connections(owner_id uuid,platform text,external_account_id text,account_name text,account_type text,scopes text[],encrypted_access_token text,team_shared boolean,updated_at timestamptz,status text,token_expires_at timestamptz,primary key(owner_id,platform));
create table testtime(t timestamptz); insert into testtime values ('2027-01-03 10:49Z');
create function fake_time() returns timestamptz language sql as $$select t from testtime$$;
`);
  const log = sql("20261011003653_content_automation_v07");
  await p.exec(
    log.slice(
      log.indexOf("create table public.os_publication_events"),
      log.indexOf("create index os_content_review_log_record_idx"),
    ),
  );
  for (const s of [
    "20261029052357_threads_personal_api_publication",
    "20261107150000_meta_connections_per_account",
    "20261230140500_threads_video_review",
  ])
    await p.exec(sql(s));
  await p.exec(sql("20270102114000_kkachi_owner_schedule").replaceAll("clock_timestamp()", "fake_time()"));
  await p.exec(`
insert into os_profiles values ('${owner}',true);
insert into os_meta_connections values ('${owner}','threads','test','@ai.kkachi','THREADS',array['threads_content_publish'],'fake',true,'2026-12-29 09:00Z','connected','2099-01-06');
insert into os_records (id,owner_id,title,description,status,stage,record_type,metadata)
select id::uuid,'${owner}','[AI까치] 샘플','example','draft','making','content_publish','{"space":"personal","channel":"threads","kkachiNews":"demo","kkachiDate":"2027-01-02T09:10:00Z","posts":["sample","reply"]}'::jsonb from unnest(array['${rec}','${rec2}']) x(id);
insert into os_threads_video_jobs(publication_id,owner_id,revision,payload)
select id,owner_id,1,'{"stage":"ready","korean":true,"source":"demo","digest":"d","rights":"OK","cues":[1],"screening":{"originalAudio":true,"rendered":"d","publishedAt":"2027-01-02T09:10:00Z"}}'::jsonb from os_records;
grant all on all tables in schema public to service_role;
grant all on all sequences in schema public to service_role;
set role service_role;
`);
  await p.exec("set role authenticated");
  await assert.rejects(claim("approve"), (e) => e.code === "42501");
  await assert.rejects(p.exec("select * from public.os_kkachi_approvals"), (e) => e.code === "42501");
  await p.exec("set role service_role");
  let a = await claim("approve");
  assert.equal(a.state, "approved");
  await assert.rejects(claim("approve", null, rec2), (e) => e.code === "23505");
  await assert.rejects(claim("claim", a.approval), /KKACHI_TIME/);
  assert.equal((await claim("cancel", a.approval)).state, "cancelled");
  await assert.rejects(claim("approve"));
  a = await claim("approve", null, rec, 2);
  await p.exec("update os_records set description='changed' where id='" + rec + "'");
  assert.equal(await value("select state from os_kkachi_approvals where id=$1", [a.approval]), "changed");
  a = await claim("approve", null, rec, 3);
  await p.exec("update os_threads_video_jobs set revision=2 where publication_id='" + rec + "'");
  assert.equal(await value("select state from os_kkachi_approvals where id=$1", [a.approval]), "changed");
  a = await claim("approve", null, rec, 3, 2);
  await p.exec("update os_meta_connections set status='expired'");
  assert.equal(await value("select state from os_kkachi_approvals where id=$1", [a.approval]), "changed");
  await p.exec("update os_meta_connections set status='connected'");
  a = await claim("approve", null, rec, 3, 2);
  await p.exec("update testtime set t='2027-01-03 11:01Z'");
  await assert.rejects(claim("claim", a.approval, rec, 3, 2), /KKACHI_TIME/);
  await p.exec("update testtime set t='2027-01-03 11:00:01Z'");
  await assert.rejects(claim("claim", a.approval, rec, 3, 2, undefined, "c".repeat(64)));
  assert.equal(await value("select count(*)::int from os_threads_publication_runs"), 0);
  const run = await claim("claim", a.approval, rec, 3, 2);
  assert.equal(run.state, "running");
  assert.deepEqual(run.posts, ["sample", "reply"]);
  await assert.rejects(claim("claim", a.approval, rec, 3, 2));
  await assert.rejects(claim("cancel", a.approval, rec, 3, 2));
  assert.equal(await value("select count(*)::int from os_threads_publication_runs"), 1);
  assert.equal(await value("select count(*)::int from os_content_review_log"), 1);
  console.log(
    "PASS DB: atomic reserve, unique day, early/late, cancellation, replay, content/video/account change, proof mismatch, claim + existing approval log, no second claim",
  );
} catch (e) {
  console.log(e.code, e.message, e.where, e.position, e.detail);
  process.exitCode = 1;
} finally {
  await p.close();
}
