import type { SupabaseClient } from "@supabase/supabase-js";
import type { OsRecord } from "../record-types";
import {
  dailyProcessMessage,
  processBoardUrl,
  type ProcessEntity,
  koreaDay,
  parseProcess,
  processChange,
  processSummary,
  processView,
  uniqueMember,
} from "../team/work-process";
import { telegramMessageLink } from "../telegram-todo";

type Sender = { chat: string; author: string; actor: string };
type Message = {
  message_id: number;
  chat: { id: number; username?: string };
  reply_to_message?: { message_id?: number };
};
const help = "이 메시지에 답장해 업무를 수정하세요.\n예) 2번 완료 · 2번 기한 1/15 · 2번 담당 이름";
const unavailable = "이 방에서 승인된 구성원만 공정을 변경할 수 있어요.";
const invalid = "이미 처리했거나 확인 시간이 지났어요. 공정판을 확인해 주세요.";

async function isRoom(db: SupabaseClient, chat: string) {
  if (!chat || chat !== process.env.TELEGRAM_PROCESS_CHAT_ID?.trim()) return false;
  const { data, error } = await db
    .from("os_telegram_chats")
    .select("meeting_share_business")
    .eq("external_chat_id", chat)
    .maybeSingle();
  return !error && data?.meeting_share_business === "edu";
}
async function staff(db: SupabaseClient) {
  const { data, error } = await db
    .from("os_profiles")
    .select("id,display_name,role")
    .eq("is_active", true)
    .eq("is_shared_account", false)
    .eq("member_kind", "staff");
  if (error) throw error;
  return data as { id: string; display_name: string; role: string }[];
}

export async function processMessage(db: SupabaseClient, sender: Sender, message: Message, text: string) {
  const { chat, author, actor } = sender;
  const initial = /^(?:\[.*업무\s*공정.*\]|공정\s*등록)/.test(text);
  const reply = message.reply_to_message?.message_id;
  if (!initial && (!reply || !/^(?:공정\s+)?#?\d+번?\s+/.test(text))) return null;
  if (!actor) return { text: unavailable };
  if (!(await isRoom(db, chat))) return initial ? { text: unavailable } : null;
  const members = await staff(db);
  const profile = members.find((m) => m.id === actor);
  if (!profile) return { text: unavailable };
  const today = koreaDay();
  if (initial) {
    let plan;
    try {
      plan = parseProcess(text, today);
    } catch (e) {
      return { text: e instanceof Error ? e.message : "공정 양식을 확인해 주세요." };
    }
    const last_day = plan.milestones
      .map((d) => d.day)
      .sort()
      .at(-1)!;
    if (last_day < today) return { text: "기준 날짜가 모두 지났어요. 일정을 확인해 주세요." };
    const lines = plan.lines.map((line) => ({ ...line, member: uniqueMember(line.person, members) }));
    const unmapped = [...new Set(lines.filter((line) => !line.member).map((line) => line.person))];
    const notice = unmapped.length ? "\n\n계정 연결 없이 이름만 표시됩니다. " + unmapped.join(", ") : "";
    const preview =
      processSummary(plan, today, true) +
      notice +
      "\n\n승인하면 OS 업무와 팀 일정에 등록하고 " +
      last_day +
      "까지 매일 오전 9시에 이 방에 게시합니다. 30분 안에 확인하세요.";
    if (preview.length > 3900) return { text: "공정이 너무 깁니다. 메모를 줄여 한 번에 등록해 주세요." };
    const { data, error } = await db
      .from("os_process_plans")
      .insert({
        chat,
        author,
        actor,
        message_id: message.message_id,
        source_link: telegramMessageLink(message.chat, message.message_id),
        cohort: plan.cohort,
        plan: { ...plan, lines },
        last_day,
      })
      .select("id")
      .single();
    if (error?.code === "23505") return { text: "이미 받은 공정입니다. 기존 미리보기를 확인해 주세요." };
    if (error) throw error;
    return {
      text: preview,
      keyboard: {
        inline_keyboard: [
          [
            { text: "✅ 승인", callback_data: "process:" + data.id + ":yes" },
            { text: "취소", callback_data: "process:" + data.id + ":no" },
          ],
        ],
      },
    };
  }
  // Resolve only a reply to a message actually posted by this process, in this room.
  const { data: post, error } = await db
    .from("os_process_posts")
    .select("day,os_process_plans!inner(chat,actor,task_ids,state,last_day)")
    .eq("message_id", reply)
    .eq("os_process_plans.chat", chat)
    .eq("os_process_plans.state", "active")
    .maybeSingle();
  if (error) throw error;
  if (!post) return null;
  const plan = Array.isArray(post.os_process_plans) ? post.os_process_plans[0] : post.os_process_plans;
  if (post.day !== today || plan.last_day < today) return { text: "오늘 게시된 공정에 답장해 주세요." };
  let change;
  try {
    change = processChange(text, today);
  } catch {
    return { text: "기한을 월/일로 확인해 주세요." };
  }
  if (!change) return { text: help };
  const { data: task, error: readError } = await db
    .from("os_records")
    .select("id,version,assignee_id,metadata,status,due_date")
    .in("id", plan.task_ids)
    .eq("record_type", "task")
    .is("archived_at", null)
    .eq("metadata->>processNumber", String(change.number))
    .maybeSingle();
  if (readError) throw readError;
  if (!task || ["cancelled", "archived"].includes(task.status)) return { text: "업무 번호를 확인해 주세요." };
  if (actor !== plan.actor && profile.role !== "admin" && actor !== task.assignee_id)
    return { text: "담당자나 공정 등록자, 관리자만 수정할 수 있어요." };
  const assignee = change.person ? uniqueMember(change.person, members) : null;
  if (change.person && !assignee)
    return { text: "담당자를 한 명으로 확인할 수 없어요. 기존 담당자를 유지했습니다. 공정판에서 선택해 주세요." };
  const patch = change.person
    ? {
        assignee_id: assignee,
        metadata: { ...task.metadata, processPerson: change.person },
      }
    : change.due
      ? { due_date: change.due, metadata: { ...task.metadata, processReview: false } }
      : { status: change.status };
  const { data: saved, error: saveError } = await db
    .from("os_records")
    .update({ ...patch, updated_by: actor })
    .eq("id", task.id)
    .eq("version", task.version)
    .is("archived_at", null)
    .select("id")
    .maybeSingle();
  if (saveError) throw saveError;
  return {
    text: saved ? change.number + "번 업무에 반영했어요." : "그 사이 업무가 바뀌었어요. 다시 확인해 주세요.",
  };
}

export async function confirmProcess(db: SupabaseClient, sender: Sender, id: string, approve: boolean) {
  const { chat, author, actor } = sender;
  if (!(await isRoom(db, chat)) || !(await staff(db)).some((m) => m.id === actor)) return { text: unavailable };
  if (!approve) {
    const { data, error } = await db
      .from("os_process_plans")
      .update({ state: "cancelled" })
      .match({ id, chat, author, actor, state: "draft" })
      .select("id")
      .maybeSingle();
    if (error) throw error;
    return data ? { text: "공정 등록을 취소했어요.", replace: true } : { text: invalid };
  }
  const { data, error } = await db.rpc("os_confirm_process", {
    p_id: id,
    p_chat: chat,
    p_actor: actor,
    p_author: author,
  });
  if (error?.code === "23505") return { text: "이 기수는 이미 등록되어 있어요." };
  if (error) throw error;
  return data
    ? { text: "공정을 등록했어요. 매일 오전 9시에 확인하세요.\n" + processBoardUrl(), replace: true }
    : { text: invalid };
}

export async function publishProcesses(
  db: SupabaseClient,
  send: (chat: string, text: string, entities: ProcessEntity[]) => Promise<number>,
  now = new Date(),
) {
  const chat = process.env.TELEGRAM_PROCESS_CHAT_ID?.trim(),
    day = koreaDay(now);
  if (!chat || now.getUTCHours() !== 0 || !(await isRoom(db, chat))) return 0;
  const { data: plans, error } = await db
    .from("os_process_plans")
    .select("id,task_ids,plan,cohort")
    .eq("chat", chat)
    .eq("state", "active")
    .gte("last_day", day);
  if (error) throw error;
  let sent = 0;
  for (const p of plans) {
    const { data, error: readError } = await db
      .from("os_records")
      .select("id,assignee_id,title,status,due_date,description,metadata")
      .eq("record_type", "task")
      .in("id", p.task_ids)
      .is("archived_at", null);
    if (readError) throw readError;
    if (!data.length) continue;
    const view = processView(data as OsRecord[], await staff(db));
    // Only an approved plan can provide the header or agenda for a post.
    const { text: body, entities } = dailyProcessMessage(
      { ...view, cohort: p.cohort, milestones: p.plan.milestones, agenda: p.plan.agenda },
      day,
    );
    const label = "공정판 보기 · 메모와 다음 담당 ↗";
    const text = body + "\n\n" + help + "\n" + label;
    entities.push({
      type: "text_link",
      offset: text.length - label.length,
      length: label.length,
      url: processBoardUrl(p.cohort),
    });
    const key = { plan_id: p.id, day };
    // Claim before sending. An ambiguous send must never cause automatic duplicate publication.
    const claim = await db.from("os_process_posts").insert(key);
    if (claim.error?.code === "23505") continue;
    if (claim.error) throw claim.error;
    const message_id = await send(chat, text, entities);
    const receipt = await db.from("os_process_posts").update({ message_id }).match(key).select("day").single();
    if (receipt.error) throw receipt.error;
    sent++;
  }
  return sent;
}
