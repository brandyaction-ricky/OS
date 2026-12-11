// 텔레그램 「할일」 → 회의 미결 (2026-12-10, 12-11 대표 결정): 「@봇 할일 내용」 in a work room waits, and the next meeting made
// for that room's business takes it as a 미결 item. Pure parsing and formatting, shared by the webhook and the server helper.

const TODO_PREFIX = /^\/?할\s?일(?:@\w+)?(?=\s|$)/;

/** "할일 랜딩 문구 점검" · "할 일 …" · "/할일@봇 …" → "랜딩 문구 점검". Not a to-do command → null; a command with no text → "". */
export function parseTodoCommand(text: string): string | null {
  const trimmed = text.trim();
  if (!TODO_PREFIX.test(trimmed)) return null;
  return trimmed.replace(TODO_PREFIX, "").replace(/\s+/g, " ").trim();
}

/** The room → meeting business, as the room is set by /회의공유: 마이인 → 액션팀 업무 소통방, 에듀 → 마케팅 업무 소통방. */
export const TODO_BUSINESSES: Record<string, { brand: string; label: string }> = {
  myin: { brand: "마이인", label: "마이인" },
  edu: { brand: "브랜디액션 에듀", label: "브랜디액션 에듀" },
};

/** A message's own link: public groups by username, private supergroups by the t.me/c form. */
export function telegramMessageLink(chat: { id: number | string; username?: string }, messageId: number) {
  if (chat.username) return `https://t.me/${chat.username}/${messageId}`;
  const id = String(chat.id);
  return id.startsWith("-100") ? `https://t.me/c/${id.slice(4)}/${messageId}` : "";
}

/** 「- [할일] 내용 · 쓴 사람 · 방 이름 · 원래 메시지 링크」, one line. */
export function todoAgendaLine(todo: { content: string; who: string; room: string; link: string }) {
  const one = (value: string) => value.replace(/\s+/g, " ").trim();
  return [`- [할일] ${one(todo.content).slice(0, 300)}`, one(todo.who) || "구성원", one(todo.room), todo.link].filter(Boolean).join(" · ");
}

/** The part a repeat would share: the same to-do is not added twice, whoever sends it again. */
export const todoAgendaKey = (content: string) => `- [할일] ${content.replace(/\s+/g, " ").trim().slice(0, 300)} ·`;
