import { CLAUDE_SMART_MODEL, OPENAI_ANSWER_MODEL } from "@/lib/config";
import { ApiError } from "@/lib/http";
import { generateContentText, hasClaudeKey } from "@/lib/server/content-model";
import { withMeetingTerms } from "@/lib/meeting-review";
import { MEETING_TERM_SETTING_KEY, validMeetingTerms, type MeetingTerm } from "@/lib/meeting-term-settings";
import type { SupabaseClient } from "@supabase/supabase-js";

// Shared by the web meeting workspace (app/api/v1/meeting-summary) and the
// Telegram /회의기록 command, so both surfaces extract meetings the same way.

export interface MeetingTodo { title: string; assignee: string; dueDate: string; dueLabel: string }
/** 지난 미결 하나에 대한 AI 제안 (2026-12-17 요청): 해결 · 업무로 · 다음 회의로, 근거가 된 회의 내용 한 줄. */
export interface CarriedReview { id: string; action: "resolved" | "task" | "next"; reason: string; assignee: string; dueDate: string }
export interface MeetingSummary { summary: string; decisions: string[]; pending: string[]; todos: MeetingTodo[]; carried: CarriedReview[] }
export interface MeetingSummaryWithMode extends MeetingSummary { mode: "ai" | "local" }

function sentences(transcript: string) {
  return transcript.split(/\n|(?<=[.!?다요])\s+/).map((line) => line.replace(/^[-*]\s*/, "").trim()).filter((line) => line.length >= 8);
}

function localSummary(transcript: string): MeetingSummary {
  const lines = sentences(transcript);
  const decisions = lines.filter((line) => /(결정|합의|확정|하기로)/.test(line)).slice(0, 8);
  const pending = lines.filter((line) => /(미정|보류|확인 필요|논의 필요|추후|아직)/.test(line)).slice(0, 8);
  const actionLines = lines.filter((line) => /(담당|까지|해야|진행|요청|확인|준비)/.test(line)).slice(0, 10);
  return {
    summary: lines.slice(0, 6).map((line) => `- ${line}`).join("\n") || "- 요약할 문장이 부족합니다.",
    decisions,
    pending,
    todos: actionLines.map((title) => ({ title, assignee: "", dueDate: "", dueLabel: "" })),
    carried: [],
  };
}

// Shared with lib/server/operating-baseline.ts — both parse the same
// Responses API output-text shape (json_schema or plain text).
export function jsonText(body: Record<string, unknown>) {
  const output = Array.isArray(body.output) ? body.output : [];
  return output.flatMap((item) => item && typeof item === "object" && Array.isArray((item as { content?: unknown[] }).content) ? (item as { content: unknown[] }).content : [])
    .filter((item) => item && typeof item === "object" && (item as { type?: string }).type === "output_text")
    .map((item) => String((item as { text?: string }).text ?? "")).join("\n").trim();
}

function normalize(value: unknown, fallback: MeetingSummary, carriedIds: string[] = []): MeetingSummary {
  if (!value || typeof value !== "object") return fallback;
  const item = value as Record<string, unknown>;
  const strings = (input: unknown) => Array.isArray(input) ? input.map(String).map((text) => text.trim()).filter(Boolean).slice(0, 20) : [];
  const todos: MeetingTodo[] = Array.isArray(item.todos) ? item.todos.flatMap((todo) => {
    if (!todo || typeof todo !== "object") return [];
    const row = todo as Record<string, unknown>;
    const title = String(row.title ?? "").trim();
    return title ? [{ title, assignee: String(row.assignee ?? "").trim(), dueDate: /^\d{4}-\d{2}-\d{2}$/.test(String(row.dueDate ?? "")) ? String(row.dueDate) : "", dueLabel: String(row.dueLabel ?? "").trim() }] : [];
  }).slice(0, 20) : [];
  // Only proposals for the 미결 actually sent, one each; an unknown action is no proposal (the person decides, it stays 미결).
  const carried: CarriedReview[] = Array.isArray(item.carried) ? item.carried.flatMap((entry) => {
    const row = entry && typeof entry === "object" ? entry as Record<string, unknown> : {};
    const id = String(row.id ?? ""), action = String(row.action ?? "");
    if (!carriedIds.includes(id) || !["resolved", "task", "next"].includes(action)) return [];
    return [{ id, action: action as CarriedReview["action"], reason: String(row.reason ?? "").trim().slice(0, 300), assignee: String(row.assignee ?? "").trim(), dueDate: /^\d{4}-\d{2}-\d{2}$/.test(String(row.dueDate ?? "")) ? String(row.dueDate) : "" }];
  }).filter((entry, index, all) => all.findIndex(other => other.id === entry.id) === index) : [];
  return { summary: String(item.summary ?? fallback.summary).trim(), decisions: strings(item.decisions), pending: strings(item.pending), todos, carried };
}

const SUMMARY_SCHEMA = { type: "object", additionalProperties: false, properties: { summary: { type: "string" }, decisions: { type: "array", items: { type: "string" } }, pending: { type: "array", items: { type: "string" } }, todos: { type: "array", items: { type: "object", additionalProperties: false, properties: { title: { type: "string" }, assignee: { type: "string" }, dueDate: { type: "string" }, dueLabel: { type: "string" } }, required: ["title", "assignee", "dueDate", "dueLabel"] } },
  carried: { type: "array", items: { type: "object", additionalProperties: false, properties: { id: { type: "string" }, action: { type: "string", enum: ["resolved", "task", "next"] }, reason: { type: "string" }, assignee: { type: "string" }, dueDate: { type: "string" } }, required: ["id", "action", "reason", "assignee", "dueDate"] } } }, required: ["summary", "decisions", "pending", "todos", "carried"] };

export interface MeetingSummaryContext { business?: string; people?: string[]; terms?: MeetingTerm[]; carried?: Array<{ id: string; text: string }> }

/** 회사 설정의 「회의 용어 사전」 (설정 화면에서 관리). Unreadable → none: the summary still runs on the default terms. */
export async function loadMeetingTerms(supabase: SupabaseClient): Promise<MeetingTerm[]> {
  const { data } = await supabase.from("os_records").select("metadata").eq("record_type", "company_setting")
    .eq("metadata->>settingKey", MEETING_TERM_SETTING_KEY).is("archived_at", null).order("updated_at", { ascending: false }).limit(1).maybeSingle();
  return validMeetingTerms(data?.metadata?.terms);
}


// Claude reads the whole transcript (auto speech-to-text, so it has misheard words) and writes
// a topic summary plus decision / task / open candidates. Names only from the roster.
function claudeMeetingPrompt(transcript: string, date: string, { business, people = [], terms = [], carried = [] }: MeetingSummaryContext) {
  return `브랜디액션 사내 회의록을 정리합니다. 회의일 ${date}${business ? `, 사업 ${business}` : ""}.
원문은 음성 자동 전사라 잘못 들린 단어가 섞여 있습니다(예: "마인"·"마이 인"은 "마이인", "브랜디 에듀"는 "브랜디에듀", "OS"는 사내 업무 시스템). 문맥으로 바로잡되 원문에 없는 내용은 만들지 마세요.
${terms.length ? `회사 용어 사전(왼쪽처럼 들리거나 적힌 말은 오른쪽으로 씁니다): ${terms.map(term => `${term.from} → ${term.to}`).join(", ")}.
` : ""}${people.length ? `구성원 이름: ${people.join(", ")}. 담당자는 이 이름 중에서 원문에 나온 사람만 쓰고, 없으면 비워 두세요.
` : ""}
- summary: 논의 주제별로 "### 주제" 한 줄 뒤에 "- " 글머리표 2~5개. 주제는 3~8개. 잡담·인사·녹음 확인 말은 빼고, 숫자·기한·이유는 남깁니다.
- decisions: 회의에서 정하거나 합의한 것, 그리고 회의에서 방향을 잡은 것("~로 바꾸자", "~부터 해 보자", "~는 안 한다"). "~하기로 했다"처럼 한 문장.
- todos: 원문에서 특정 사람이 맡았거나("제가 할게요", "○○님이 ~해 주세요") 기한이 정해진 실행 일만. 맡은 사람도 기한도 없는 방향·방침은 todos가 아니라 decisions에 넣습니다. title은 "무엇을 한다"로 끝나는 한 문장(동사로 끝). 담당자·기한은 원문에 있을 때만. 상대 기한은 회의일 기준 YYYY-MM-DD, 애매하면 dueDate는 비우고 원문 표현을 dueLabel에.
- pending: 결론 없이 다음 회의로 넘어간 질문·확인할 것.
- 같은 내용을 여러 칸에 중복해 넣지 마세요. 담당자나 기한을 절대 추측하지 마세요.
${carried.length ? `- carried: 아래 「지난 미결」 하나마다 한 줄씩, id를 그대로 씁니다. 오늘 원문에서 결론이 났으면 "resolved", 누가 하기로 했으면 "task"(담당·기한은 원문에 있을 때만), 이야기가 없었거나 못 정했거나 확실하지 않으면 "next". reason은 근거가 된 원문 내용 한 줄(이야기가 없었으면 "오늘 회의에서 이야기 없음"). 지난 미결과 같은 내용은 decisions·todos·pending에 다시 넣지 마세요.

지난 미결:
${carried.map(item => `${item.id}: ${item.text}`).join("\n")}
` : "- carried: 빈 배열.\n"}
회의 원문:
${transcript}`;
}

/**
 * 회의 원문(transcript) → {요약, 결정사항, 미결사항, todos}. 원문에 없는 담당자·기한은
 * 절대 추측하지 않는다(OPENAI_API_KEY 없거나 호출 실패 시 규칙 기반 로컬 요약으로 대체).
 */
export async function summarizeMeetingText(transcript: string, meetingDate?: string, context: MeetingSummaryContext & { strict?: boolean } = {}): Promise<MeetingSummaryWithMode> {
  const fallback = localSummary(transcript);
  const date = meetingDate && /^\d{4}-\d{2}-\d{2}$/.test(meetingDate) ? meetingDate : new Date().toISOString().slice(0, 10);
  if (hasClaudeKey()) {
    try {
      // 12-21 「AI 결과가 길이 제한에 걸렸습니다」: thinking shares the output cap, so a 1만 자 meeting with 지난 미결 ran out at 8000.
      // Low effort keeps the thinking short and 32000 leaves room for the answer (제이's analysis on the request).
      const text = await generateContentText({ prompt: claudeMeetingPrompt(transcript, date, context), model: CLAUDE_SMART_MODEL, jsonSchema: SUMMARY_SCHEMA, maxTokens: 32000, effort: "low", timeoutMs: 170_000 });
      return { ...withMeetingTerms(normalize(JSON.parse(text), fallback, (context.carried ?? []).map(item => item.id)), context.terms), mode: "ai" };
    } catch (error) {
      // 12-21 신고: a failed 자동 정리 left no trace. The reason code (never the transcript) goes to the server log.
      console.warn("[meeting-summary] claude failed", error instanceof ApiError ? error.code : error instanceof Error ? error.name : "unknown", (context.carried ?? []).length, transcript.length);
      // The web asks for strict: a rule-based copy of the first sentences is worse than a clear retry.
      if (context.strict) throw error instanceof ApiError ? error : new ApiError(502, "MEETING_SUMMARY_FAILED", "AI 정리에 실패했습니다. 잠시 뒤 다시 눌러 주세요.");
    }
  }
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) { if (context.strict) throw new ApiError(503, "MEETING_SUMMARY_UNAVAILABLE", "AI 정리를 쓸 수 없습니다. AI 키 연결을 확인해 주세요."); return { ...fallback, mode: "local" }; }
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 30_000);
  try {
    const response = await fetch("https://api.openai.com/v1/responses", {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        model: OPENAI_ANSWER_MODEL,
        instructions: `브랜디액션 사내 회의 기록 편집자입니다. 회의일은 ${date}입니다. 원문에 명시된 내용만 추출하고 담당자나 기한을 절대 추측하지 마세요. 상대 기한은 회의일을 기준으로 YYYY-MM-DD로 변환하되 불명확하면 dueDate를 비우고 원문 표현을 dueLabel에 남기세요. summary는 한국어 글머리표 문자열로 작성하세요. JSON만 출력하세요.`,
        input: transcript,
        text: { format: { type: "json_schema", name: "meeting_summary", strict: true, schema: { type: "object", additionalProperties: false, properties: { summary: { type: "string" }, decisions: { type: "array", items: { type: "string" } }, pending: { type: "array", items: { type: "string" } }, todos: { type: "array", items: { type: "object", additionalProperties: false, properties: { title: { type: "string" }, assignee: { type: "string" }, dueDate: { type: "string" }, dueLabel: { type: "string" } }, required: ["title", "assignee", "dueDate", "dueLabel"] } } }, required: ["summary", "decisions", "pending", "todos"] } } },
        max_output_tokens: 8000,
      }),
      signal: controller.signal,
    });
    const result = await response.json() as Record<string, unknown>;
    if (!response.ok || result.status === "incomplete") console.warn("[openai] meeting summary", response.status, result.status, (result.incomplete_details as { reason?: string } | undefined)?.reason ?? (result.error as { code?: string } | undefined)?.code ?? "");
    if (!response.ok) throw new Error("openai");
    const raw = jsonText(result);
    return { ...withMeetingTerms(normalize(raw ? JSON.parse(raw) : null, fallback), context.terms), mode: "ai" };
  } catch {
    if (context.strict) throw new ApiError(502, "MEETING_SUMMARY_FAILED", "AI 정리에 실패했습니다. 잠시 뒤 다시 눌러 주세요.");
    return { ...fallback, mode: "local" };
  } finally {
    clearTimeout(timeout);
  }
}
