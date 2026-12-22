import { CLAUDE_SMART_MODEL, OPENAI_ANSWER_MODEL } from "@/lib/config";
import { ApiError } from "@/lib/http";
import { generateContentText, hasClaudeKey } from "@/lib/server/content-model";
import { withMeetingTerms } from "@/lib/meeting-review";
import { MEETING_TERM_SETTING_KEY, validMeetingTerms, type MeetingTerm } from "@/lib/meeting-term-settings";
import type { SupabaseClient } from "@supabase/supabase-js";

// Shared by the web meeting workspace (app/api/v1/meeting-summary) and the
// Telegram /회의기록 command, so both surfaces extract meetings the same way.

export interface MeetingTodo { title: string; assignee: string; dueDate: string; dueLabel: string; topic?: string }
/** 결정 하나의 안건 이름, 텔레그램에 나갈 짧은 줄, 실행할 일인데 맡은 사람이 없는지 (2026-12-22 요청). Same order as decisions. */
export interface DecisionDetail { topic: string; brief: string; needsOwner: boolean }
/** 지난 미결 하나에 대한 AI 제안 (2026-12-17 요청): 해결 · 업무로 · 다음 회의로, 근거가 된 회의 내용 한 줄. */
export interface CarriedReview { id: string; action: "resolved" | "task" | "next" | "parked"; reason: string; assignee: string; dueDate: string; sameAs?: string }
export interface MeetingSummary { summary: string; decisions: string[]; decisionDetails?: DecisionDetail[]; pending: string[]; todos: MeetingTodo[]; carried: CarriedReview[] }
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
    return title ? [{ title, assignee: String(row.assignee ?? "").trim(), dueDate: /^\d{4}-\d{2}-\d{2}$/.test(String(row.dueDate ?? "")) ? String(row.dueDate) : "", dueLabel: String(row.dueLabel ?? "").trim(), topic: String(row.topic ?? "").trim().slice(0, 30) }] : [];
  }).slice(0, 20) : [];
  // Only proposals for the 미결 actually sent, one each; an unknown action is no proposal (the person decides, it stays 미결).
  const carried: CarriedReview[] = Array.isArray(item.carried) ? item.carried.flatMap((entry) => {
    const row = entry && typeof entry === "object" ? entry as Record<string, unknown> : {};
    const id = String(row.id ?? ""), action = String(row.action ?? "");
    if (!carriedIds.includes(id) || !["resolved", "task", "next", "parked"].includes(action)) return [];
    return [{ id, action: action as CarriedReview["action"], reason: String(row.reason ?? "").trim().slice(0, 300), assignee: String(row.assignee ?? "").trim(), dueDate: /^\d{4}-\d{2}-\d{2}$/.test(String(row.dueDate ?? "")) ? String(row.dueDate) : "",
      ...(carriedIds.includes(String(row.sameAs ?? "")) && row.sameAs !== id ? { sameAs: String(row.sameAs) } : {}) }];
  }).filter((entry, index, all) => all.findIndex(other => other.id === entry.id) === index) : [];
  // The OpenAI fallback answers plain strings, Claude objects with the 안건 of each decision.
  const decided = (Array.isArray(item.decisions) ? item.decisions : []).map((entry): Record<string, unknown> => entry && typeof entry === "object" ? entry as Record<string, unknown> : { text: entry })
    .map(row => ({ text: String(row.text ?? "").trim(), topic: String(row.topic ?? "").trim().slice(0, 30), brief: String(row.brief ?? "").trim().slice(0, 200), needsOwner: row.needsOwner === true })).filter(row => row.text).slice(0, 20);
  return { summary: String(item.summary ?? fallback.summary).trim(), decisions: decided.map(row => row.text), decisionDetails: decided.map(({ topic, brief, needsOwner }) => ({ topic, brief, needsOwner })), pending: strings(item.pending), todos, carried };
}

const SUMMARY_SCHEMA = { type: "object", additionalProperties: false, properties: { summary: { type: "string" }, decisions: { type: "array", items: { type: "object", additionalProperties: false, properties: { text: { type: "string" }, topic: { type: "string" }, brief: { type: "string" }, needsOwner: { type: "boolean" } }, required: ["text", "topic", "brief", "needsOwner"] } }, pending: { type: "array", items: { type: "string" } }, todos: { type: "array", items: { type: "object", additionalProperties: false, properties: { title: { type: "string" }, assignee: { type: "string" }, dueDate: { type: "string" }, dueLabel: { type: "string" }, topic: { type: "string" } }, required: ["title", "assignee", "dueDate", "dueLabel", "topic"] } },
  carried: { type: "array", items: { type: "object", additionalProperties: false, properties: { id: { type: "string" }, action: { type: "string", enum: ["resolved", "task", "next", "parked"] }, reason: { type: "string" }, assignee: { type: "string" }, dueDate: { type: "string" }, sameAs: { type: "string" } }, required: ["id", "action", "reason", "assignee", "dueDate", "sameAs"] } } }, required: ["summary", "decisions", "pending", "todos", "carried"] };

export interface MeetingSummaryContext { business?: string; people?: string[]; terms?: MeetingTerm[]; /** context: where the 미결 came from and what an earlier meeting proposed */ carried?: Array<{ id: string; text: string; context?: string }>; /** recent decisions and tasks of the business */ background?: string[] }

/** 회사 설정의 「회의 용어 사전」 (설정 화면에서 관리). Unreadable → none: the summary still runs on the default terms. */
export async function loadMeetingTerms(supabase: SupabaseClient): Promise<MeetingTerm[]> {
  const { data } = await supabase.from("os_records").select("metadata").eq("record_type", "company_setting")
    .eq("metadata->>settingKey", MEETING_TERM_SETTING_KEY).is("archived_at", null).order("updated_at", { ascending: false }).limit(1).maybeSingle();
  return validMeetingTerms(data?.metadata?.terms);
}


// Claude reads the whole transcript (auto speech-to-text, so it has misheard words) and writes
// a topic summary plus decision / task / open candidates. Names only from the roster.
function claudeMeetingPrompt(transcript: string, date: string, { business, people = [], terms = [], carried = [], background = [] }: MeetingSummaryContext) {
  return `브랜디액션 사내 회의록을 정리합니다. 회의일 ${date}${business ? `, 사업 ${business}` : ""}.
원문은 음성 자동 전사라 잘못 들린 단어가 섞여 있습니다(예: "마인"·"마이 인"은 "마이인", "브랜디 에듀"는 "브랜디에듀", "OS"는 사내 업무 시스템). 문맥으로 바로잡되 원문에 없는 내용은 만들지 마세요.
${terms.length ? `회사 용어 사전(왼쪽처럼 들리거나 적힌 말은 오른쪽으로 씁니다): ${terms.map(term => `${term.from} → ${term.to}`).join(", ")}.
` : ""}${people.length ? `구성원 이름: ${people.join(", ")}. 담당자는 이 이름 중에서 원문에 나온 사람만 쓰고, 없으면 비워 두세요.
` : ""}
- summary: 논의 주제별로 "### 주제" 한 줄 뒤에 "- " 글머리표 2~5개. 주제는 3~8개. 잡담·인사·녹음 확인 말은 빼고, 숫자·기한·이유는 남깁니다.
- decisions: 회의에서 정하거나 합의한 것, 그리고 회의에서 방향을 잡은 것("~로 바꾸자", "~부터 해 보자", "~는 안 한다"). text는 "~하기로 했다"처럼 한 문장.
  - topic: 그 결정이 속한 안건 이름(2~12자, 예: 보고서, KPI, 광고 소재). 안건은 회의 전체에서 3~6개로 묶습니다: 가까운 것은 넓은 이름 하나로 합치고(예: 원고·음성·촬영 → 유튜브 제작), 한 안건에는 결정을 3개 안팎으로 둡니다. 같은 안건은 글자까지 같게 씁니다.
  - brief: 텔레그램에 나갈 짧은 한 줄(40자 안팎, 끝은 "~하기"나 명사). 정한 것만 쓰고 논의 과정·배경·의견 차이는 뺍니다. 숫자·날짜·사람은 남깁니다.
  - needsOwner: 이번에 만들거나 고치거나 확인할 일이 정해졌는데 원문에 맡은 사람이 없으면 true. 방향·원칙·방식이나 "나중에 해 보자"면 false.
- todos: 원문에서 특정 사람이 맡았거나("제가 할게요", "○○님이 ~해 주세요") 기한이 정해진 실행 일만. 맡은 사람도 기한도 없는 방향·방침은 todos가 아니라 decisions에 넣습니다. title은 "무엇을 한다"로 끝나는 한 문장(동사로 끝). 담당자·기한은 원문에 있을 때만. 상대 기한은 회의일 기준 YYYY-MM-DD, 애매하면 dueDate는 비우고 원문 표현을 dueLabel에. topic은 decisions와 같은 안건 이름.
- pending: 결론 없이 다음 회의로 넘어간 질문·확인할 것.
- 같은 내용을 여러 칸에 중복해 넣지 마세요. 담당자나 기한을 절대 추측하지 마세요.
${carried.length ? `- carried: 아래 「지난 미결」 하나마다 한 줄씩, id를 그대로 씁니다. 오늘 원문에서 결론이 났으면 "resolved", 누가 하기로 했으면 "task"(담당·기한은 원문에 있을 때만), 이야기했지만 못 정했거나 확실하지 않으면 "next"(다음 회의 안건), 이야기가 없었으면 "parked"(보관함). reason은 근거가 된 원문 내용 한 줄(이야기가 없었으면 "오늘 회의에서 이야기 없음"). 지난 미결과 같은 내용은 decisions·todos·pending에 다시 넣지 마세요.
  - 오늘 이야기가 없어도 아래 「최근 정한 것과 업무」에 그 미결의 답이 분명히 있으면(그 미결이 나온 날과 그 뒤의 결정, 끝난 업무) "resolved"로 하고, reason에 날짜와 그 결정·업무를 적습니다. 그 일을 하는 업무가 아직 진행 중이면 "parked", reason은 "업무 「…」 진행 중". 낱말만 겹치고 답이 아니면 쓰지 마세요.
  - 이야기가 없었어도 다음 회의에서 꼭 정해야 할 것은 "next"로 추천합니다: 기한이 가까웠거나, 오늘 정한 일이나 진행 중인 업무가 그 답을 기다리는 것. 이렇게 추천하는 것은 전체에서 3건까지만 하고, reason에 왜 다음에 다뤄야 하는지 적습니다("이야기 없음"이라고 쓰지 않습니다).
  - 괄호 안은 그 미결이 나온 회의와 이전 회의의 제안입니다. 오늘 이야기로 다시 열린 것이 아니면 이전의 해결 제안을 따릅니다.
  - sameAs: 표현만 다를 뿐 답 하나로 함께 끝나는 다른 지난 미결이 있으면, 둘 중 더 자세한 쪽의 id를 덜 자세한 쪽에 적습니다. 자세한 쪽과 나머지는 빈 문자열. 주제만 비슷하면 묶지 않습니다.

지난 미결:
${carried.map(item => `${item.id}: ${item.text}${item.context ? ` (${item.context})` : ""}`).join("\n")}
${background.length ? `
최근 정한 것과 업무(지난 미결 판단에만 쓰고 요약·결정·업무에 옮기지 않습니다):
${background.join("\n")}
` : ""}` : "- carried: 빈 배열.\n"}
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
