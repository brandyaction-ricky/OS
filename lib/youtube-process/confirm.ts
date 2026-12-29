// 유튜브 공정 v1 confirm rules (지시서 8장): who may move a gate, to where, and what the PD may edit meanwhile.
import type { YpGate, YpGateInfo, YpMeta, YpProject, YpStage } from "./project";

export const GATE_NAME: Record<YpGate, string> = { topic: "주제 컨펌", draft: "기획안 컨펌", review: "최종 검토 컨펌", shorts: "쇼츠 확정" };
/** A 숏폼's 기획안 place is its 대본, and its topic is fixed from the references' formulas (주제 확정, 2026-10-28). */
export const gateName = (gate: YpGate, kind: YpProject["yp"]["topic"]["type"]) =>
  kind === "card" && gate === "draft" ? "카드 확정" : kind === "short" && gate === "draft" ? "대본 확정" : kind === "short" && gate === "topic" ? "주제 확정" : GATE_NAME[gate];
// 쇼츠 확정 (owner decision 2026-10-25): the PD confirms the shorts scripts; the 대표 only reads the record and comments. The gate
// keeps who confirmed and when (state ok); it is never requested or waited on, so the wait · hold lists and reminders never show it.
const GATE_STAGE: Record<YpGate, YpStage> = { topic: "topic", draft: "draft", review: "review", shorts: "shorts" };
const NEXT_STAGE: Record<YpGate, YpStage> = { topic: "draft", draft: "outline", review: "upload", shorts: "shorts" };
/** A 숏폼 has no 구성안: its 대본 확정 opens 제작. A 카드뉴스 has no 제작 either: its 카드 확정 opens 최종 검토. */
export const nextStage = (gate: YpGate, yp: YpMeta): YpStage => gate === "draft" && yp.topic.type === "short" ? "make" : gate === "draft" && yp.topic.type === "card" ? "review" : NEXT_STAGE[gate];
/** Fields the approver can tick in 수정 요청, per gate (S10-1). */
export const GATE_FIELDS: Record<YpGate, Record<string, string>> = {
  topic: { "topic.title": "주제", "topic.type": "유형", "topic.target": "정밀 타겟", "topic.refs": "참고 영상", "topic.note": "전달 사항" },
  draft: { "draft.tt": "제목 · 썸네일", "draft.format": "영상 형식", "draft.flow": "영상 흐름", "draft.opening": "약속", "draft.body": "재료 · 논점 후보", "draft.closing": "남길 한 문장", "draft.note": "전달 사항 · 참고 영상" },
  review: { "make.final": "최종본", "make.thumbs": "최종 썸네일" },
  shorts: { "shorts.pick": "고른 쇼츠", "shorts.parts": "구간 · 첫 3초", "shorts.copy": "제목 · 설명" },
};
const CARD_GATE_FIELDS: Record<string, string> = { "cards.cover": "표지", "cards.slides": "장별 원고와 디자인", "cards.caption": "캡션", "cards.tags": "해시태그" };
export function gateFields(gate: YpGate, type: YpMeta["topic"]["type"]) {
  return type === "card" && (gate === "draft" || gate === "review") ? CARD_GATE_FIELDS : GATE_FIELDS[gate];
}
export type YpPdAction = "request" | "cancel" | "confirm" | "reopen";
export type YpApproverAction = "ok" | "changes" | "hold" | "revert";
/** `to`: the approver a 컨펌 요청 goes to (owner request 2026-11-02: the PD picks who to ask). */
export interface YpGateInput { actor: string; now: string; fields?: string[]; memo?: string; reason?: string; reply?: string; to?: string }

export class GateError extends Error {
  readonly code: string;
  readonly status: number;
  constructor(code: string, message: string, status = 409) { super(message); this.code = code; this.status = status; }
}

// ── Reminders (3차 결정 1): every 6 hours, never 22:00–08:00 Asia/Seoul; quiet-hour reminders wait for 08:00. ──
const KST = 9 * 3_600_000;
const kstHour = (ms: number) => new Date(ms + KST).getUTCHours();
export const quietHours = (iso: string) => { const hour = kstHour(Date.parse(iso)); return hour >= 22 || hour < 8; };
/** The next 08:00 KST at or after a quiet-hour moment. */
function nextEight(ms: number) {
  const local = new Date(ms + KST);
  const eight = Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate(), 8) - KST;
  return eight >= ms ? eight : eight + 86_400_000;
}
/** When to remind next after a reminder (or a request) at `fromIso`. */
export function nextRemindAt(fromIso: string) {
  const at = Date.parse(fromIso) + 6 * 3_600_000;
  return new Date(quietHours(new Date(at).toISOString()) ? nextEight(at) : at).toISOString();
}
/** A request during quiet hours sends nothing now and is first announced at 08:00. */
export function firstRemindAt(requestIso: string) {
  return quietHours(requestIso) ? new Date(nextEight(Date.parse(requestIso))).toISOString() : nextRemindAt(requestIso);
}

/**
 * Which fields the PD may change now: every field until the step is confirmed (owner decision 2026-10-26 — the PD confirms; and staff
 * feedback the same day — a 수정 요청 opens every field, since a new topic moves the target and references with it). The ticked
 * fields of a 수정 요청 stay as a hint (고칠 칸), not a lock.
 */
export function editableFields(project: Pick<YpProject, "yp">, gate: YpGate): string[] | "all" {
  const info = project.yp.gates[gate];
  if (project.yp.stage !== GATE_STAGE[gate]) return [];
  return info.state === "ok" ? [] : "all";
}
/** The PD may reopen a step they confirmed themselves while the video is on the very next step (로건 QA 10/30). */
export const canReopen = (project: Pick<YpProject, "yp">, gate: YpGate) => {
  const info = project.yp.gates[gate];
  return info.state === "ok" && Boolean(info.self) && project.yp.stage === nextStage(gate, project.yp);
};
/** Why a confirmed step cannot be reopened by the PD now, or "" (로건 수정 요청 11-02: say why instead of showing nothing). */
export const reopenWhy = (project: Pick<YpProject, "yp">, gate: YpGate) => {
  const info = project.yp.gates[gate];
  if (info.state !== "ok" || canReopen(project, gate)) return "";
  return info.self ? "다음 단계를 지났어요. 고치려면 대표에게 되돌리기를 부탁해요." : "대표가 컨펌한 단계예요. 고치려면 대표에게 되돌리기를 부탁해요.";
};
/** True when the PD changed the content after the last decision (an unchanged re-request needs a reason, S11-5). */
export const editedSinceDecision = (project: Pick<YpProject, "yp">, gate: YpGate) => {
  const decided = project.yp.gates[gate].decidedAt;
  return !decided || project.yp.contentUpdatedAt > decided;
};

type Prev = Pick<YpGateInfo, "state" | "fields" | "memo" | "reason">;
type GateState = YpGateInfo & { prev?: Prev; remindAt?: string; pdReply?: string; revertedFrom?: YpStage };

/** The new project state after a PD or approver action; throws GateError for anything the table in 8-1 does not allow. */
export function applyGateAction(project: Pick<YpProject, "yp">, gate: YpGate, action: YpPdAction | YpApproverAction, input: YpGateInput): YpMeta {
  const yp = project.yp;
  const info = yp.gates[gate] as GateState;
  const put = (next: GateState, stage: YpStage = yp.stage): YpMeta => ({ ...yp, stage, ...(stage !== yp.stage ? { stageEnteredAt: input.now } : {}), gates: { ...yp.gates, [gate]: next } });
  const waitingNeeded = () => { if (info.state !== "wait") throw new GateError("INVALID_TRANSITION", "대표 컨펌을 기다리는 요청이 없어요."); };
  switch (action) {
    case "request": {
      if (yp.stage !== GATE_STAGE[gate] || !["none", "changes", "hold"].includes(info.state)) throw new GateError("INVALID_TRANSITION", info.state === "wait" ? "이미 대표 컨펌을 기다리고 있어요." : "지금은 이 컨펌을 요청할 수 없어요.");
      const reply = input.reply?.trim();
      if (info.state === "changes" && !editedSinceDecision(project, gate) && !reply) throw new GateError("REPLY_REQUIRED", "고친 칸이 없어요. 다시 요청하는 이유를 한 줄 써 주세요.", 400);
      return put({ state: "wait", round: info.round + 1, requestedAt: input.now, requestedBy: input.actor, ...(input.to ? { requestedTo: input.to } : {}), remindAt: firstRemindAt(input.now),
        prev: { state: info.state, fields: info.fields, memo: info.memo, reason: info.reason }, ...(reply ? { pdReply: reply.slice(0, 200) } : {}),
        ...(info.revertedFrom ? { revertedFrom: info.revertedFrom } : {}) });
    }
    case "confirm": {
      // The PD's own confirm: from writing, a 수정 요청 or 보류, or a request still waiting from before (or a step the 대표 sent back).
      if (gate === "shorts" || yp.stage !== GATE_STAGE[gate] || info.state === "ok") throw new GateError("INVALID_TRANSITION", "지금은 이 단계를 컨펌할 수 없어요.");
      return put({ state: "ok", round: info.round + 1, requestedAt: input.now, requestedBy: input.actor, decidedAt: input.now, decidedBy: input.actor, self: true },
        info.revertedFrom ?? nextStage(gate, yp));
    }
    case "cancel": {
      waitingNeeded();
      if (info.revertedFrom && !info.prev) throw new GateError("INVALID_TRANSITION", "대표가 되돌린 결정은 PD가 취소할 수 없어요.");
      const prev = info.prev ?? { state: "none" as const };
      return put({ state: prev.state, round: info.round, ...(prev.fields ? { fields: prev.fields } : {}), ...(prev.memo ? { memo: prev.memo } : {}), ...(prev.reason ? { reason: prev.reason } : {}),
        decidedAt: info.decidedAt, decidedBy: info.decidedBy, ...(info.revertedFrom ? { revertedFrom: info.revertedFrom } : {}) });
    }
    case "ok":
      waitingNeeded();
      // A decision taken back (revert) and confirmed again returns to the step the project had reached.
      return put({ state: "ok", round: info.round, requestedAt: info.requestedAt, requestedBy: info.requestedBy, decidedAt: input.now, decidedBy: input.actor },
        info.revertedFrom ?? nextStage(gate, yp));
    case "changes": {
      const directCardReview = yp.topic.type === "card" && (gate === "draft" || gate === "review") && yp.stage === GATE_STAGE[gate] && info.state === "none";
      if (!directCardReview) waitingNeeded();
      const allowed = Object.keys({ ...GATE_FIELDS[gate], ...gateFields(gate, yp.topic.type) });
      const fields = [...new Set(input.fields ?? [])];
      if (!fields.length || fields.some(field => !allowed.includes(field))) throw new GateError("FIELDS_REQUIRED", "고칠 칸을 하나 이상 골라 주세요.", 400);
      if (!input.memo?.trim()) throw new GateError("MEMO_REQUIRED", "수정 요청 메모를 써 주세요.", 400);
      return put({ state: "changes", round: info.round, requestedAt: info.requestedAt, requestedBy: info.requestedBy, decidedAt: input.now, decidedBy: input.actor,
        fields, memo: input.memo.trim().slice(0, 1000), ...(info.revertedFrom ? { revertedFrom: info.revertedFrom } : {}) });
    }
    case "hold":
      waitingNeeded();
      if (!input.reason?.trim()) throw new GateError("MEMO_REQUIRED", "보류 사유를 한 줄 써 주세요.", 400);
      return put({ state: "hold", round: info.round, requestedAt: info.requestedAt, requestedBy: info.requestedBy, decidedAt: input.now, decidedBy: input.actor,
        reason: input.reason.trim().slice(0, 300), ...(info.revertedFrom ? { revertedFrom: info.revertedFrom } : {}) });
    case "reopen":
      // 로건 QA 10/30: a typo in a confirmed step needed someone else. The PD reopens their own 컨펌 while the video is on the very next
      // step; confirming again returns there. Anything further back stays the 대표's 되돌리기.
      if (!canReopen(project, gate)) throw new GateError("INVALID_TRANSITION", "바로 다음 단계에 있을 때 직접 컨펌한 단계만 다시 열 수 있어요.");
      return put({ state: "none", round: info.round, decidedAt: info.decidedAt, decidedBy: info.decidedBy }, GATE_STAGE[gate]);
    case "revert": {
      // 되돌리기 (KPI 기획서 2026-12-23 4쪽): a 수정 요청 or 보류 pressed by mistake goes back to the same waiting request, while nobody has moved on.
      if ((info.state === "changes" || info.state === "hold") && info.requestedAt && yp.stage === GATE_STAGE[gate])
        return put({ state: "wait", round: info.round, requestedAt: info.requestedAt, requestedBy: info.requestedBy, requestedTo: input.actor, remindAt: nextRemindAt(input.now), ...(info.revertedFrom ? { revertedFrom: info.revertedFrom } : {}) });
      if (info.state !== "ok") throw new GateError("INVALID_TRANSITION", "이미 다음으로 넘어가 되돌릴 수 없어요.");
      // D20: 최종 검토 only until the upload starts (T10 adds the upload record).
      if (gate === "review" && !["upload", "review"].includes(yp.stage)) throw new GateError("INVALID_TRANSITION", "업로드를 시작한 뒤에는 최종 검토를 되돌릴 수 없어요.");
      // A step the PD confirmed goes back to the PD as a 수정 요청 (with the 대표's memo) to fix and confirm again — no reminders to the 대표.
      if (info.self) return put({ state: "changes", round: info.round, requestedAt: info.requestedAt, requestedBy: info.requestedBy, decidedAt: input.now, decidedBy: input.actor,
        fields: [], memo: input.memo?.trim().slice(0, 1000) || "대표가 이 단계로 되돌렸어요.", revertedFrom: yp.stage }, GATE_STAGE[gate]);
      return put({ state: "wait", round: info.round, requestedAt: input.now, requestedBy: input.actor, requestedTo: input.actor, remindAt: firstRemindAt(input.now), revertedFrom: yp.stage }, GATE_STAGE[gate]);
    }
  }
}

/**
 * 컨펌 기록 (대표 2026-12-29 「완료된 건 자동 정리」): one row per video with the steps decided so far, newest first. A video stays in `fresh`
 * for a week after its last decision, or first in line for as long as a step is on hold; after that it moves to `past` by itself.
 */
export interface ConfirmStep { gate: YpGate; state: "ok" | "changes" | "hold"; at: string; by?: string; self: boolean }
export const CONFIRM_FRESH_DAYS = 7;
export function confirmLog<T extends Pick<YpProject, "yp">>(projects: T[], now = Date.now()) {
  const rows = projects.filter(project => !project.yp.isTest).flatMap(project => {
    const steps = (Object.keys(project.yp.gates) as YpGate[]).flatMap((gate): ConfirmStep[] => {
      const info = project.yp.gates[gate], at = gate === "shorts" ? project.yp.shortsLog?.at(-1)?.at : info.decidedAt;
      if (gate === "shorts") return at ? [{ gate, state: "ok", at, by: info.decidedBy, self: true }] : [];
      return at && (info.state === "ok" || info.state === "changes" || info.state === "hold") ? [{ gate, state: info.state, at, by: info.decidedBy, self: Boolean(info.self) }] : [];
    }).sort((a, b) => b.at.localeCompare(a.at));
    return steps.length ? [{ project, steps, at: steps[0].at, held: steps.some(step => step.state === "hold") }] : [];
  }).sort((a, b) => b.at.localeCompare(a.at));
  const held = rows.filter(row => row.held), rest = rows.filter(row => !row.held), recent = (row: (typeof rows)[number]) => now - Date.parse(row.at) < CONFIRM_FRESH_DAYS * 86_400_000;
  return { fresh: [...held, ...rest.filter(recent)], past: rest.filter(row => !recent(row)) };
}

/** Gates whose reminder is due; several due at once (the 08:00 morning) become one notification (8-2). */
export function dueReminders<T extends Pick<YpProject, "id" | "yp">>(projects: T[], nowIso: string) {
  return projects.flatMap(project => (Object.keys(project.yp.gates) as YpGate[])
    .filter(gate => project.yp.gates[gate].state === "wait" && ((project.yp.gates[gate] as GateState).remindAt ?? "") <= nowIso)
    .map(gate => ({ project, gate })));
}
