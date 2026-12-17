import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { runInNewContext } from "node:vm";
import * as crypto from "node:crypto";
import test from "node:test";
import ts from "typescript";

class ApiError extends Error { constructor(status, code, message) { super(message); this.status=status; this.code=code; } }
const read = path => readFile(new URL(`../${path}`, import.meta.url), "utf8");
async function moduleOf(path, modules, globals={}) {
  const source=await read(path), compiled=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
  const result={exports:{}};
  runInNewContext(`(function(require,module,exports){${compiled}\n})`,{ Buffer,URLSearchParams,AbortSignal,...globals })(key=>{if(!(key in modules))throw Error(`Missing test dependency: ${key}`);return modules[key];},result,result.exports);
  return result.exports;
}
const access=await moduleOf("lib/server/channel-access.ts",{"@/lib/http":{ApiError},"@/lib/supabase/server":{}});
const owner={id:"owner",type:"user",role:"member"}, colleague={id:"colleague",type:"user",role:"member"}, admin={id:"admin",type:"user",role:"admin"};

test("private channels are usable by owners only; shared channels by human members, never agents",()=>{
  for(const team_shared of [false,true])for(const actor of [owner,colleague,admin,{...owner,type:"agent"}]){
    const connection={owner_id:"owner",team_shared};
    assert.equal(access.canUseConnection(actor,connection),actor.type==="user"&&(actor.id==="owner"||team_shared));
    assert.equal(access.canManageConnection(actor,connection,"share"),actor.type==="user"&&actor.id==="owner");
    assert.equal(access.canManageConnection(actor,connection,"reconnect"),actor.type==="user"&&actor.id==="owner");
    assert.equal(access.canManageConnection(actor,connection,"disconnect"),actor.type==="user"&&(actor.id==="owner"||actor.role==="admin"));
  }
  assert.throws(()=>access.assertConnectionAccess(colleague,{owner_id:"owner"}),error=>error.status===403);
});

async function metaSetup() {
  const env={META_TOKEN_ENCRYPTION_KEY:"unit-test-only-not-a-real-secret"}, counters={fetch:0,write:0,audit:0};
  const api=await moduleOf("lib/server/meta-oauth.ts",{
    "node:crypto":crypto,"@/lib/http":{ApiError},
    "./channel-access":{...access,assertActiveChannelOwner:async()=>{},auditChannelAction:async()=>{counters.audit++;}},
    "@/lib/supabase/server":{createServiceSupabase:()=>({from:()=>{const builder={update:()=>{counters.write++;return builder;},eq:()=>builder,then:resolve=>Promise.resolve({error:null}).then(resolve)};return builder;}})},
  },{process:{env},fetch:async()=>{counters.fetch++;throw Error("Unexpected provider call");}});
  return {module:api,env,counters};
}
const connection={owner_id:"owner",platform:"threads",external_account_id:"external-private-id",account_name:"모의 계정",account_type:"MOCK",scopes:[],encrypted_access_token:"token-must-never-escape",token_expires_at:new Date(Date.now()+86400000).toISOString(),team_shared:false,status:"connected",connected_at:"2026-10-03",updated_at:"2026-10-03",last_success_at:null,last_error_code:null};

test("Meta tokens use authenticated encryption, unique nonces and reject corruption",async()=>{
  const {module}=await metaSetup();
  const first=module.encryptMetaToken("private-test-value"),second=module.encryptMetaToken("private-test-value");
  assert.notEqual(first,second);assert.equal(module.decryptMetaToken(first),"private-test-value");
  assert.throws(()=>module.decryptMetaToken(first.replace(/^v1/,"v2")),error=>error.code==="META_TOKEN_INVALID");
  const parts=first.split(".");parts[2]=Buffer.alloc(16).toString("base64url");
  assert.throws(()=>module.decryptMetaToken(parts.join(".")),error=>error.code==="META_TOKEN_INVALID");
});

test("OAuth state binds owner, platform, nonce and ten-minute expiry",async()=>{
  const {module,env}=await metaSetup();
  const state=module.createMetaState("owner","instagram");
  assert.equal(module.verifyMetaState(state.cookie,state.nonce).ownerId,"owner");
  assert.equal(module.verifyMetaState(state.cookie,state.nonce).platform,"instagram");
  assert.throws(()=>module.verifyMetaState(state.cookie,"wrong"));
  assert.throws(()=>module.verifyMetaState(`${state.cookie}invalid`,state.nonce));
  const payload=Buffer.from(JSON.stringify({ownerId:"owner",platform:"instagram",nonce:state.nonce,expiresAt:1})).toString("base64url");
  const key=crypto.createHmac("sha256","brandyaction-meta-token-v1").update(env.META_TOKEN_ENCRYPTION_KEY).digest();
  const signature=crypto.createHmac("sha256",key).update(payload).digest("base64url");
  assert.throws(()=>module.verifyMetaState(`${payload}.${signature}`,state.nonce));
});

test("public channel projection never returns credentials or external identity",async()=>{
  const {module}=await metaSetup();const result=module.publicMetaConnection(connection);
  assert.equal(result.expiresSoon,true);assert.equal(result.mock,true);
  assert.doesNotMatch(JSON.stringify(result),/token-must|external-private|encrypted|scopes/);
  assert.equal(module.publicMetaConnection({...connection,token_expires_at:"2000-01-01"}).status,"expired");
});

test("mock tests never call providers; mismatched live connections cannot claim success",async()=>{
  const {module,env,counters}=await metaSetup();
  assert.equal(module.metaMode(),"mock");
  await module.testMetaConnection(owner,connection);
  assert.equal(counters.fetch,0);assert.equal(counters.write,1);assert.equal(counters.audit,1);
  await assert.rejects(module.testMetaConnection(owner,{...connection,account_type:"THREADS"}),error=>error.code==="META_MODE_MISMATCH");
  await assert.rejects(module.refreshMetaConnection(owner,{...connection,account_type:"THREADS"}),error=>error.code==="META_MODE_MISMATCH");
  assert.equal(counters.write,1);assert.equal(counters.audit,1);
  env.META_MODE="live";
  assert.throws(()=>module.metaAccessToken(connection),error=>error.code==="META_MOCK_CONNECTION");
  assert.equal(counters.fetch,0);
});

test("channel migration is additive, service-only and rejects duplicate channel identities atomically",async()=>{
  const sql=await read("supabase/migrations/20261003044602_final_os_channel_connections.sql");
  assert.match(sql,/primary key \(owner_id, platform\)/);
  assert.match(sql,/unique \(platform, external_account_id\)/);
  assert.match(sql,/create unique index.*os_youtube_connections \(channel_id\)/);
  assert.match(sql,/enable row level security/);assert.match(sql,/revoke all.*public, anon, authenticated/);
  assert.doesNotMatch(sql,/\b(drop table|drop column|delete from|truncate|update public\.)\b/i);
  for(const path of ["app/api/v1/records/route.ts","app/api/v1/agent-records/route.ts"]){const source=await read(path);assert.equal((source.match(/CHANNEL_API_REQUIRED/g)??[]).length,3);}
});

test("company inventory rejects members before reading tokens; regular inventory filters private channels",async()=>{
  let actor=colleague, reads=0;
  const meta=await metaSetup();
  const api=await moduleOf("app/api/v1/channels/route.ts",{
    "next/server":{NextResponse:Response},"@/lib/http":{ApiError,apiErrorResponse:error=>Response.json({code:error.code},{status:error.status??500})},
    "@/lib/server/auth":{authenticateRequest:async()=>actor},"@/lib/server/channel-access":access,
    "@/lib/server/meta-oauth":meta.module,
    "@/lib/server/instagram-unified":{unifiedEnabled:()=>false},
    "@/lib/server/youtube-oauth":{YOUTUBE_ANALYTICS_SCOPE:"https://www.googleapis.com/auth/yt-analytics.readonly"},
    "@/lib/supabase/server":{createServiceSupabase:()=>({from:table=>{reads++;const builder={select:()=>builder,or:()=>builder,then:resolve=>Promise.resolve({data:table==="os_meta_connections"?[connection,{...connection,owner_id:"shared",team_shared:true}]:[],error:null}).then(resolve)};return builder;}})},
  },{URL,Response});
  assert.equal((await api.GET(new Request("https://os.example/api/v1/channels?scope=company"))).status,403);
  assert.equal(reads,0);
  const regular=await (await api.GET(new Request("https://os.example/api/v1/channels"))).json();
  assert.equal(regular.connections.length,1);assert.equal(regular.connections[0].ownerId,"shared");
  actor=admin;
  const company=await (await api.GET(new Request("https://os.example/api/v1/channels?scope=company"))).json();
  assert.equal(company.connections.length,2);
  assert.doesNotMatch(JSON.stringify(company),/token-must|encrypted|external-private/);
});

async function unifiedSetup({ profile = { role: "admin", is_active: true }, existing = [], failId, conflict } = {}) {
  const { module: oauth, env } = await metaSetup();
  Object.assign(env, { META_MODE: "live", OS_PUBLIC_URL: "https://unit.invalid", META_INSTAGRAM_UNIFIED_APP_ID: "31", META_INSTAGRAM_UNIFIED_CONFIG_ID: "32" });
  const accounts = [{ id: "101", username: "alpha" }, { id: "102", username: "beta" }];
  const writes = [], audits = [], reads = [], exchanges = [];
  const db = { from(table) {
    const builder = {
      select: () => builder, eq: () => builder, maybeSingle: async () => ({ data: profile }),
      upsert(rows, options) {
        assert.equal(table, "os_meta_connections");
        assert.equal(options.onConflict, "owner_id,platform,external_account_id");
        assert.equal(options.defaultToNull, false);
        writes.push(rows);
        return { select: async () => conflict ? { error: { code: "23505" } } : { data: rows } };
      },
      then: resolve => resolve({ data: existing }),
    };
    return builder;
  } };
  const api = await moduleOf("lib/server/instagram-unified-connections.ts", {
    "@/lib/http": { ApiError }, "@/lib/supabase/server": { createServiceSupabase: () => db },
    "./meta-oauth": oauth, "./channel-access": { auditChannelAction: async (...args) => audits.push(args) },
    "./instagram-unified": {
      exchangeUnifiedCode: async (...args) => {
        exchanges.push(args);
        return { token: "test-bearer", businessId: "test-business", expiresAt: "2099-01-01T00:00:00Z", accounts };
      },
      readUnifiedMedia: async (token, account) => {
        assert.equal(token, "test-bearer");
        if (account.id === failId) throw Error("no access");
        reads.push(account.id);
        return { data: [{ username: account.username }] };
      },
    },
  }, { process: { env } });
  return { ...api, oauth, env, writes, audits, reads, exchanges, save: () => api.saveUnifiedConnections("admin", "test-code") };
}

test("unified consent verifies both feeds before one private upsert and preserves sharing on renewal", async () => {
  const api = await unifiedSetup({ existing: [{ external_account_id: "101", account_type: "INSTAGRAM_UNIFIED_READ",
    account_name: "alpha", team_shared: true, connected_at: "2025-01-01" }] });
  await api.save();
  assert.deepEqual(api.exchanges, [["test-code", "https://unit.invalid/api/v1/meta/callback"]]);
  assert.deepEqual(api.reads, ["101", "102"]);
  assert.equal(api.writes.length, 1);
  const [one, two] = api.writes[0];
  assert.equal(one.connected_at, "2025-01-01");
  assert.notEqual(one.encrypted_access_token, two.encrypted_access_token);
  assert.equal(api.audits.length, 1);
  for (const row of [one, two]) {
    assert.equal("team_shared" in row, false);
    assert.equal(row.scopes.join(","), "instagram_basic");
    assert.equal((await api.readUnifiedHistory(row)).data[0].username, row.account_name);
    assert.throws(() => api.oauth.metaAccessToken(row), { code: "META_HISTORY_ONLY" });
    await assert.rejects(api.oauth.refreshMetaConnection(admin, row), { code: "META_HISTORY_ONLY" });
    assert.doesNotMatch(JSON.stringify([row, api.audits]), /test-bearer|test-code|test-business/);
    assert.doesNotMatch(JSON.stringify(api.oauth.publicMetaConnection(row)), /encrypted_access_token|external_account_id/);
  }
  for (const override of [{ encrypted_access_token: two.encrypted_access_token }, { owner_id: "other" }, { account_name: "beta" },
    { token_expires_at: "invalid" }, { platform: "threads" }, { scopes: ["instagram_basic", "extra"] }]) {
    await assert.rejects(api.readUnifiedHistory({ ...one, ...override }));
  }
  api.env.META_INSTAGRAM_UNIFIED_CONFIG_ID = "other";
  await assert.rejects(api.readUnifiedHistory(one), { code: "META_TOKEN_INVALID" });
  assert.deepEqual(api.reads, ["101", "102", "101", "102"]);
});

test("inactive or demoted owners, ambiguous ids, incomplete feeds and cross-owner conflicts fail closed", async () => {
  for (const profile of [{ is_active: false, role: "admin" }, { is_active: true, role: "member" },
    { role: "admin", is_active: true, must_change_password: true }]) {
    const api = await unifiedSetup({ profile });
    await assert.rejects(api.save(), { code: "CHANNEL_ACCESS_DENIED" });
    assert.equal(api.exchanges.length, 0);
  }
  for (const options of [{ failId: "102" }, { existing: [{ account_name: "alpha", external_account_id: "105" }] },
    { existing: [{ account_name: "alpha", external_account_id: "101", account_type: "BUSINESS" }] }]) {
    const api = await unifiedSetup(options);
    await assert.rejects(api.save());
    assert.equal(api.writes.length, 0);
    assert.equal(api.audits.length, 0);
  }
  const api = await unifiedSetup({ conflict: true });
  await assert.rejects(api.save(), { code: "CHANNEL_ALREADY_CONNECTED" });
  assert.equal(api.audits.length, 0);
});
