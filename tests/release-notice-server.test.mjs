import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { runInNewContext } from "node:vm";
import test from "node:test";
import ts from "typescript";
import { createClient } from "@supabase/supabase-js";
import * as telegram from "../lib/development-comment-telegram.ts";
import * as notices from "../lib/release-notices.ts";

const log = { id: "log", title: "개선", parent_id: "project", version: 1, metadata: { deploymentRecordId: "deploy" } };
async function load(file, client, send, token = "test") {
  const modules = {
    "@/lib/development-comment-telegram": telegram, "@/lib/release-notices": notices,
    "@/lib/supabase/server": {createServiceSupabase: () => client},
  };
  const source = await readFile(new URL("../lib/server/" + file + ".ts", import.meta.url),"utf8");
  const code = ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
  const exports = {};
  runInNewContext(code,{exports, require: name => modules[name], fetch:send, process:{env:{TELEGRAM_BOT_TOKEN:token}}, AbortSignal,console});
  return exports;
}
const db = handler => createClient("https://example.invalid","test",{global:{fetch:handler},auth:{persistSession:false,autoRefreshToken:false}});

test("announcement runs only after a unique claim and saves just the verified room and message number", async () => {
  const calls = [];
  let receipt;
  const client = db(async (url, init) => {
    const table = new URL(url).pathname.split("/").pop();
    if (table === "os_records") return Response.json([{title:"브랜디에듀"}]);
    if (table === "os_telegram_chats") return Response.json([{external_chat_id:"-70025"}]);
    if (table !== "os_release_notice_receipts") throw new Error("unexpected query");
    if (init.method === "POST") {
      calls.push("claim");
      if (receipt) return Response.json({code:"23505"},{status:409});
      receipt = JSON.parse(init.body);
    } else if (init.method === "PATCH") {
      calls.push("save");
      Object.assign(receipt, JSON.parse(init.body));
    }
    return new Response(null,{status:201});
  });
  const { shareReleaseLog } = await load("development-comment-telegram",client,async (_url,init) => {
    calls.push("send");
    assert.equal(JSON.parse(init.body).chat_id,"-70025");
    return Response.json({ok:true,result:{chat:{id:-70025},message_id:7}});
  });
  assert.equal(await shareReleaseLog(log,"https://example.invalid"),1);
  assert.equal(await shareReleaseLog({...log,id:"duplicate"},"https://example.invalid"),0);
  assert.deepEqual(calls,["claim","send","save","claim"]);
  assert.equal(receipt.state,"sent");
  assert.equal(receipt.deployment_id,"deploy");
  assert.equal(receipt.room,"edu");
  assert.deepEqual(receipt.message_ids,[7]);
  assert.equal(JSON.stringify(receipt).includes("-70025"),false);
});

test("a missing token leaves failed evidence without a send", async () => {
  const operations = [];
  const client = db(async (_url,init) => { operations.push(JSON.parse(init.body)); return new Response(null,{status:201}); });
  const { shareReleaseLog } = await load("development-comment-telegram",client,async () => assert.fail("unexpected call"),"");
  assert.equal(await shareReleaseLog(log,"https://example.invalid"),0);
  assert.equal(operations[1].state,"failed");
});

test("receipt lookup uses only visible logs, scopes deployment reads and distinguishes an unavailable database", async () => {
  const created_at = "2026-01-10T00:00:00Z";
  const row = {created_at,version:1,parent_id:"project",stage:"production",commitSha:"abcdef1"};
  let detail, scope;
  const service = db(async url => {
    if (String(url).includes("os_release_notice_start")) return Response.json({tracked_from:created_at});
    detail = new URL(url).searchParams.get("log_id");
    return Response.json([{log_id:"visible",log_version:1,state:"sent",room:"edu",message_ids:[9]}]);
  });
  const reader = db(async url => {
    scope = new URL(url).searchParams;
    return Response.json([{...row,id:"d",record_type:"deployment",status:"ready"},{...row,id:"visible",record_type:"development_log",status:"completed"}]);
  });
  const { readReleaseNotices } = await load("release-notices",service);
  const result = await readReleaseNotices(reader,"project");
  assert.equal(result.available,true);
  assert.equal(result.items[0].state,"sent");
  assert.equal(scope.get("parent_id"),"eq.project");
  assert.equal(scope.get("created_at"),"gte."+created_at);
  assert.equal(detail,"in.(visible)");
  const unavailable = await readReleaseNotices(db(async()=>Response.json({message:"fail"},{status:500})));
  assert.equal(unavailable.available,false);
  assert.equal(unavailable.unresolved,null);
});
