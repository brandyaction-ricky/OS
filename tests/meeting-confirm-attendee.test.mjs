import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { presentNotification } from "../lib/notifications.ts";
import { canConfirmMeeting, confirmCarried, unresolvedOpenItems } from "../lib/team/meeting-merge.ts";

const read = path => readFile(new URL(`../${path}`, import.meta.url), "utf8");
const meeting = { attendees: ["writer", "guest"] };

test("any attendee and an admin may confirm, nobody else", () => {
  assert.equal(canConfirmMeeting(meeting, "guest", false), true);
  assert.equal(canConfirmMeeting(meeting, "stranger", false), false);
  assert.equal(canConfirmMeeting(meeting, undefined, false), false);
  assert.equal(canConfirmMeeting(meeting, "stranger", true), true);
});

test("a 지난 미결 closed as 해결 does not come back; 업무로 leaves the 미결 too", () => {
  const open = (text, resolution) => ({ id: text, kind: "open", text, state: "pending", carried: true, resolution });
  const items = [open("끝난 것", "resolved"), open("할 일", "task"), open("다음", "next")].map(confirmCarried);
  assert.deepEqual(unresolvedOpenItems([{ starts_at: "2026-12-21", metadata: { items } }]).map(item => item.text), ["다음"]);
});

test("a meeting waiting for confirmation is announced as 회의 확정 대기 and opens its review", () => {
  const row = { id: "n", created_at: "2026-12-22", metadata: { sourceType: "record", sourceId: "m", reason: "knowledge_review", readAt: "" } };
  const source = { id: "m", title: "마이인 회의", record_type: "meeting", metadata: { workspace: "knowledge" } };
  assert.deepEqual(presentNotification(row, source), { id: "n", title: "마이인 회의", reason: "meeting_confirm", href: "/organization/meetings?meeting=m&step=review", createdAt: "2026-12-22", readAt: "" });
  assert.equal(presentNotification({ ...row, metadata: { ...row.metadata, reason: "knowledge_update" } }, source).reason, "knowledge_update");
});

test("the migration keeps a discarded 미결 closed and its rollback holds the same edits", async () => {
  const [up, down, screen] = await Promise.all([read("supabase/migrations/20261222180000_meeting_confirm_by_attendee.sql"),
    read("supabase/rollback/20261222180000_meeting_confirm_by_attendee.down.sql"), read("components/team/meeting-actions.tsx")]);
  assert.match(up, /case when item->>'state'='discarded' then 'discarded' else 'pending' end/);
  const edits = sql => sql.slice(sql.indexOf("(values"), sql.indexOf(") as edits"));
  assert.equal(edits(up), edits(down));
  assert.doesNotMatch(screen, /ownerName/);
});
