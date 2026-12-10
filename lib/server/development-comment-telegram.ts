import { newRequestRoom, newRequestText, releaseLogRooms, releaseLogText, requestCommentRooms, requestCommentText, type CommentRoom } from "@/lib/development-comment-telegram";
import { createServiceSupabase } from "@/lib/supabase/server";

/** Sends one text, as the bot, to every room set for those businesses (os_telegram_chats.meeting_share_business). Returns how many got it. */
async function sendToRooms(token: string, rooms: CommentRoom[], text: string, label: string) {
  if (!rooms.length) return 0;
  const { data: chats } = await createServiceSupabase().from("os_telegram_chats").select("external_chat_id").in("meeting_share_business", rooms);
  let sent = 0;
  for (const chat of chats ?? []) {
    const response = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, { method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ chat_id: chat.external_chat_id, text, link_preview_options: { is_disabled: true } }), signal: AbortSignal.timeout(15_000) }).catch(() => null);
    if (response?.ok) sent += 1; else console.warn(`[telegram] ${label} not sent`, response?.status ?? "network");
  }
  return sent;
}

/** 수정 요청 댓글 → 텔레그램 업무 소통방. Returns how many rooms got it (0: no bot token, no room set for that business). */
export async function shareRequestComment(input: { requestId: string; title: string; projectId: string | null; author: string; mentionIds: string[]; body: string; origin: string }) {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  if (!token || !input.mentionIds.length) return 0;
  const supabase = createServiceSupabase();
  const [{ data: project }, { data: people }, { data: linked }] = await Promise.all([
    input.projectId ? supabase.from("os_records").select("title,brand").eq("id", input.projectId).maybeSingle() : Promise.resolve({ data: null }),
    supabase.from("os_profiles").select("id,display_name,email,affiliation").in("id", input.mentionIds),
    supabase.from("os_telegram_users").select("profile_id,username").in("profile_id", input.mentionIds).eq("status", "approved"),
  ]);
  const rooms = requestCommentRooms(project ?? {}, (people ?? []).map((person) => String(person.affiliation ?? "")));
  const usernames = new Map((linked ?? []).filter((row) => row.username).map((row) => [row.profile_id, row.username as string]));
  const byId = new Map((people ?? []).map((person) => [person.id, String(person.display_name || person.email || "구성원").split("@")[0]]));
  const text = requestCommentText({ author: input.author, title: input.title, body: input.body,
    mentions: input.mentionIds.map((id) => ({ name: byId.get(id) ?? "구성원", username: usernames.get(id) })),
    url: `${input.origin}/knowledge/development?request=${input.requestId}` });
  return sendToRooms(token, rooms, text, "request comment");
}

/** 운영 · 완료 개발 로그 → 그 프로젝트 사업의 업무 소통방. A company-wide project (브랜디액션 OS, TIPS) goes to the requester's room, 액션팀 without a request. */
export async function shareReleaseLog(log: { id: string; title: string; parent_id?: string | null; metadata?: Record<string, unknown> | null }, origin: string) {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  if (!token || !log.parent_id) return 0;
  const supabase = createServiceSupabase();
  const requestId = typeof log.metadata?.requestId === "string" ? log.metadata.requestId : null;
  const [{ data: project }, { data: request }] = await Promise.all([
    supabase.from("os_records").select("title,brand").eq("id", log.parent_id).maybeSingle(),
    requestId ? supabase.from("os_records").select("created_by,metadata").eq("id", requestId).maybeSingle() : Promise.resolve({ data: null }),
  ]);
  const { data: requester } = request?.created_by
    ? await supabase.from("os_profiles").select("affiliation").eq("id", request.created_by).maybeSingle()
    : { data: null };
  // ponytail: the request's 쉬운 설명 is read once, at save time; a log saved before the request is resolved goes out with the title alone.
  const plain = String(log.metadata?.plainSummary || request?.metadata?.plainSummary || "");
  const text = releaseLogText({ project: String(project?.title || project?.brand || ""), title: log.title, plain,
    url: `${origin}/knowledge/development?project=${log.parent_id}&tab=history` });
  return sendToRooms(token, releaseLogRooms(project ?? {}, requester?.affiliation as string | null | undefined), text, "release log");
}

/** 새 개발 요청 → 그 사업의 업무 소통방 (에듀 → 마케팅, 그 밖 → 액션팀). Called once, right after the request is first saved. */
export async function shareNewRequest(request: { id: string; title: string; description?: string | null; priority?: string | null; parent_id?: string | null; metadata?: Record<string, unknown> | null },
  requester: string, origin: string) {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  if (!token) return 0;
  const { data: project } = request.parent_id
    ? await createServiceSupabase().from("os_records").select("title,brand").eq("id", request.parent_id).maybeSingle()
    : { data: null };
  const text = newRequestText({ project: String(project?.title || project?.brand || ""), title: request.title, category: String(request.metadata?.category ?? ""),
    priority: String(request.priority ?? "normal"), requester, body: request.description, attachments: request.metadata?.attachmentPath || request.metadata?.attachmentUrl ? 1 : 0,
    url: `${origin}/knowledge/development?request=${request.id}` });
  return sendToRooms(token, [newRequestRoom(project ?? {})], text, "new request");
}
