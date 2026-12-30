import test from "node:test";
import assert from "node:assert/strict";
import { needsNoticeCheck, releaseNotices, releaseReminder, sendWithReceipts } from "../lib/release-notices.ts";

const now = Date.parse("2026-12-14T04:30:00Z");
const deployment = { id:"d", title:"release", parent_id:"p", stage:"production", status:"ready", record_type:"deployment",
  version:1, created_at:new Date(now-600000).toISOString(), metadata:{commitSha:"ABCD123",requestId:"req"} };
const log = { ...deployment, id:"l", record_type:"development_log", status:"completed", metadata:{commitSha:"abcd123456",requestId:"req"} };
const proof = { log_id:"l", room:"edu", state:"sent", message_ids:[555], started_at:log.created_at };
const state = (records, receipts = []) => releaseNotices(records, receipts, now).find(r => r.deploymentId==="d")?.state;

test("only successful production deployments need completion logs, with a five minute grace period", () => {
  assert.equal(state([deployment]),"missing");
  assert.equal(state([{...deployment,created_at:new Date(now).toISOString()}]),"pending");
  for (const status of ["failed","deploying","rolled_back"]) assert.equal(state([{...deployment,status}]),undefined);
  for (const stage of ["local","dev"]) assert.deepEqual(releaseNotices([{...deployment,stage},{...log,stage}],[]),[]);
  assert.equal(releaseReminder(deployment).releaseNotice.deploymentId,"d");
  assert.equal(releaseReminder(log).releaseNotice.logId,"l");
  assert.deepEqual(releaseReminder({...log,stage:"dev"}),{});
});

test("same project, request and unambiguous short SHA are necessary", () => {
  assert.equal(state([deployment,log],[proof]),"sent");
  for (const change of [{stage:"dev"},{status:"review"},{parent_id:"q"},{metadata:{...log.metadata,requestId:"other"}},{metadata:{...log.metadata,commitSha:"fffffff"}}])
    assert.equal(state([deployment,{...log,...change}],[proof]),"missing");
  assert.equal(state([deployment,{...log,metadata:{requestId:"req"}}],[proof]),"check");
  assert.equal(state([deployment,{...log,metadata:{commitSha:"abcd123"}}],[proof]),"check");
  assert.equal(state([deployment,{...deployment,id:"other"},log],[proof]),"check");
  assert.equal(state([deployment,{...deployment,id:"other"},{...log,metadata:{...log.metadata,deploymentRecordId:"d"}}],[proof]),"sent");
  assert.equal(state([deployment,log,{...log,id:"duplicate"}],[proof]),"check");
});

test("legacy, stale, incomplete and failed evidence are never counted as confirmed", () => {
  const both = [deployment,log];
  assert.equal(state(both),"unknown");
  for (const change of [{state:"unknown"},{room:null},{message_ids:[]},{state:"sending"}])
    assert.equal(state(both,[{...proof,...change}]),"unknown");
  assert.equal(state(both,[{...proof,state:"failed"}]),"failed");
  assert.equal(state(both,[{...proof,state:"sending",started_at:new Date(now).toISOString()}]),"pending");
});

test("a delivered notice counts as sent without a deployment record or after its log was edited", () => {
  assert.equal(state([deployment,{...log,version:3}],[proof]),"sent");
  assert.equal(releaseNotices([log],[proof],now)[0].state,"sent");
  assert.equal(releaseNotices([log],[],now)[0].state,"unknown");
});

test("확인 필요 counts only notices that did not go out in the last seven days", () => {
  const notice = (state,days) => ({state,createdAt:new Date(now-days*86400000).toISOString()});
  for (const s of ["missing","check","failed","unknown"]) {
    assert.equal(needsNoticeCheck(notice(s,6.9),now),true);
    assert.equal(needsNoticeCheck(notice(s,7.1),now),false);
  }
  for (const s of ["sent","pending"]) assert.equal(needsNoticeCheck(notice(s,0),now),false);
});

const sent = id => Response.json({ok:true,result:{message_id:42,chat:{id:Number(id)}}});
test("deduplicate targets, require Telegram's response for the exact chat, never retry uncertain sends", async () => {
  let calls = 0;
  assert.deepEqual(await sendWithReceipts(["-12","-12"],async id => {calls++;return sent(id);}),{state:"sent",message_ids:[42]});
  assert.equal(calls,1);
  assert.equal((await sendWithReceipts([],async () => sent(0))).state,"failed");
  assert.equal((await sendWithReceipts(["1"],async () => Response.json({ok:false},{status:403}))).state,"failed");
  for (const response of [sent("2"),new Response("bad"),Response.json({ok:true}),Response.json({ok:true,result:{chat:{id:1},message_id:0}})])
    assert.equal((await sendWithReceipts(["1"],async () => response)).state,"unknown");
  const partial = await sendWithReceipts(["1","2"],async id => {calls++;if(id==="2") throw new Error("timeout");return sent(id);});
  assert.deepEqual(partial,{state:"unknown",message_ids:[42]});
  assert.equal(calls,3);
});
