import { after } from "next/server";
import { ApiError } from "@/lib/http";
import { projectName, type YpProject } from "@/lib/youtube-process/project";
import { KEY_FORMS, keyFormOf, purposeName, scriptKey, ypFormat, ypPurpose, ypViewFamily, type YpReview2 } from "@/lib/youtube-process/stages";
import { processBundle } from "@/lib/youtube-process/canon-trace";
import { GPT_TIERS, type GptTier } from "@/lib/youtube-process/gpt-draft";
import { mergeDelta, numberedScript, paragraphKeysOf, parseReview2, reviewDelta, review2Prompt, review2Schema, REVIEW2_GATES, REVIEW2_SALE_GATES, REVIEW2_VIEW_GATES } from "@/lib/youtube-script-review2";
import type { RequestActor } from "./auth";
import { generateContentText } from "./content-model";
import { creditTier } from "./openai-credit";
import { tokenEstimate } from "@/lib/cost";
import { readStages, writeStage } from "./youtube-process-stages";
import { brollWritingText, scriptCanonDocs, SPEAKER_ROLE, viewCanonText } from "./youtube-script-canon";
import { roleDoc } from "./canon-roles";
import { channelContext } from "./channel-canon";

// 원고 「두 번째 검수」 (owner 2026-10-29, 방식 A): runs by itself when the first staff AI 원고 lands (영상 QA 2/7, 대표 2026-12-21: only
// that once; every later 판 waits for [다시 검수], pressed with its price in view), and again from [다시 검수].
// Since 2026-12-20 (대표 「둘 다 막아」) 다음: 제작 needs a passing judgement of the current 원고 (review2Missing).
const RUNNING_MS = 12 * 60_000;
type Who = { supabase: RequestActor["supabase"]; id: string; team: string };

/** Judges the 구성안's current 원고 and saves the result in its own record (running first, so a second press does not pay twice). */
// GPT-6 Astra on high effort took 216 s on a 6,700-letter 원고 and ran past 300 s on another (calibration 2026-10-29).
export async function reviewScript(who: Who, project: YpProject, tier: GptTier, timeoutMs = 600_000, auto = false) {
  if (!process.env.OPENAI_API_KEY?.trim()) throw new ApiError(503, "OPENAI_NOT_CONFIGURED", "OpenAI 연결이 아직 없어서 두 번째 검수를 할 수 없어요.");
  const stages = await readStages(who.supabase, project);
  const script = stages.outline.data.script;
  if (!script.trim()) throw new ApiError(409, "SCRIPT_EMPTY", "원고를 먼저 넣어 주세요.");
  const key = scriptKey(script), current = stages.review2;
  if (auto && current.data.state !== "none") return current;
  const { model, effort } = GPT_TIERS[tier];
  const outline = stages.outline.data;
  const version = outline.versions.at(-1);
  const isGenerated = version?.why === "ai" && version.md === script && (version.trace !== undefined || version.at === outline.ai?.at);
  const trace = isGenerated ? version.trace ?? (version.at === outline.ai?.at ? outline.ai.trace : undefined) : undefined;
  const source: YpReview2["source"] = { version: version?.v ?? 0, origin: isGenerated ? "ai" : "human", by: version?.by ?? "", bundle: processBundle(trace), trace };
  const sameSource = current.data.source?.origin === source.origin && current.data.source?.version === source.version;
  // 관점형 family (대표 2026-12-15) is judged on 관점형 정본's own gates; a judgement on the other gates is not reused or merged.
  const view = ypViewFamily(stages.plan.data);
  // The 영상 목적 the 원고 was written for, as the 원고 job takes it (2026-12-17 · 2026-12-22 「목적 하나」).
  const purpose = ypPurpose(project.yp.topic.role, stages.plan.data, outline.viewpoint), sale = view && purpose !== "유입형";
  // 키콘텐츠 is also judged on the order of its 키 포맷 (방법형 unless picked), so a judgement for another one is done whole again.
  const form = sale && purpose === "판매형" ? keyFormOf(outline.keyForm) : undefined;
  const saleKey = !sale ? undefined : form ? `${purpose} · ${form}` : purpose, oldKey = !sale ? undefined : form ? `${purpose} · method` : purpose;
  const want: readonly number[] = view ? sale ? REVIEW2_SALE_GATES : REVIEW2_VIEW_GATES : REVIEW2_GATES;
  const sameGates = (current.data.sale ?? oldKey) === saleKey && current.data.gates.every(gate => want.includes(gate.gate)) && (current.data.state !== "done" || want.every(gate => current.data.gates.some(row => row.gate === gate)));
  if (current.data.state === "done" && current.data.key === key && sameSource && sameGates) return current;
  if (current.data.state === "running" && current.data.key === key && sameSource && Date.now() - Date.parse(current.data.at) < RUNNING_MS) return current;
  const lines = numberedScript(script).text.split("\n\n").filter(line => /^\[\d+\]/.test(line));
  const paragraphKeys = paragraphKeysOf(script);
  // 다시 검수 (영상 QA 1/7): only the paragraphs that changed, a new AI 판 too; a whole rewrite still gets a full judgement.
  const delta = !sameGates ? null : reviewDelta(current.data, paragraphKeys);
  const history = [...(current.data.history ?? [])];
  if (current.data.state === "done") {
    const { source: oldSource, key: oldKey, at, pass, gates } = current.data;
    history.push({ source: oldSource, key: oldKey, at, pass, gates });
  }
  const runsBefore = (current.data.history?.length ?? 0) + (current.data.state === "done" ? 1 : 0);
  const tally = current.data.tally ?? { runs: runsBefore, won: 0, ...(runsBefore ? { partial: true } : {}) };
  let billed = 0, paid = false;
  const base = { history: history.slice(-20), source, paragraphKeys, tally, ...(delta ? { reviewedParagraphs: delta.changed } : {}), ...(saleKey ? { sale: saleKey } : {}), at: new Date().toISOString(), model, key, gates: [], doubts: [] };
  const running = await writeStage(who.supabase, who.id, who.team, project, "review2", current, { ...base, state: "running" } satisfies YpReview2);
  let data: YpReview2;
  try {
    // 관점형 is judged on 관점형 정본 alone: the four old 원고 정본 are not opened, so their state cannot stop it.
    const canons = view ? null : await scriptCanonDocs(who.supabase);
    const speaker = await roleDoc(who.supabase, SPEAKER_ROLE, true);
    const pick = stages.plan.data.confirmed?.A;
    const channel = await channelContext(project.id);
    const { data: canon } = channel?.canon ? await who.supabase.from("os_documents").select("content_md").eq("id", channel.canon.id).maybeSingle() : { data: null };
    const { prefix, prompt, paragraphs } = review2Prompt({ review: canons?.["youtube.editing"] ?? "", tone: canons?.["script.voice"] ?? "" },
      { title: pick?.title || projectName(project), thumbCopy: pick?.thumb?.copy || pick?.thumb?.screen || "", script },
      channel ? { text: channel.text, title: channel.canon?.title ?? `「${channel.card.name}」 채널 카드`, content: String(canon?.content_md ?? "").slice(0, 40_000) } : undefined,
      view ? await viewCanonText().then(text => text || Promise.reject(new ApiError(503, "VIEW_CANON_MISSING", "「[공통] 집필 — 관점형」 문서를 찾지 못했어요."))) : undefined,
      sale ? { purpose: purposeName(purpose), ...(form ? { form: KEY_FORMS[form].name } : {}) } : undefined,
      // B-roll 에세이형 (대표 2026-12-21): judged on its own 집필 정본, with 관점형 where that document points.
      view && ypFormat(stages.plan.data) === "broll" ? await brollWritingText().then(text => text || Promise.reject(new ApiError(503, "BROLL_CANON_MISSING", "「[공통] 집필 — 관점 전달형」 문서를 찾지 못했어요."))) : undefined,
      outline.viewpoint?.confirmedAt ? outline.viewpoint.md : undefined,
      { title: speaker.title, content: String(speaker.content_md ?? "") });
    const scope = delta ? `${prompt.split("=== 원고 (")[0]}=== 바뀐 문단 ===\n${delta.changed.map(n => lines[n - 1]).join("\n\n")}\n위 번호의 문단만 검수합니다. 제공되지 않은 문단에 대해 추측하지 마세요. 이 문단들은 담당자가 앞 검수의 교정안대로 고친 것일 수 있습니다. 교정안대로 고친 문장을 다른 이유로 다시 걸지 말고, 그 문장에는 상 등급 결함만 짚습니다.` : prompt;
    const text = await generateContentText({ model, cachedPrefix: prefix, prompt: scope, jsonSchema: review2Schema(want), maxTokens: 32_000, effort, timeoutMs,
      onUsage: ({ input, output }) => { paid = true; billed = tokenEstimate(model, input, output) ?? 0; } });
    const result = parseReview2(text, paragraphs, want);
    data = result ? { ...base, state: "done", ...(delta ? mergeDelta(current.data, result, delta) : result) } : { ...base, state: "failed", error: "GPT 답을 읽지 못했어요. 다시 검수해 주세요." };
  } catch (error) {
    data = { ...base, state: "failed", error: error instanceof ApiError ? error.message : "GPT 검수를 끝내지 못했어요. 다시 검수해 주세요." };
  }
  data.at = new Date().toISOString();
  if (paid) data.tally = { ...tally, runs: tally.runs + 1, won: tally.won + billed };
  const saved = await writeStage(who.supabase, who.id, who.team, project, "review2", running, data).catch(async () => {
    // Someone saved this record meanwhile: a newer 원고's judgement that is still running wins, anything else is overwritten.
    const latest = (await readStages(who.supabase, project)).review2;
    if (latest.data.at !== base.at || latest.data.state !== "running" || latest.data.key !== key) return null;
    return writeStage(who.supabase, who.id, who.team, project, "review2", latest, data);
  });
  return saved ? { ...saved, data } : (await readStages(who.supabase, project)).review2;
}

/** After the response that saved a staff AI's 원고: the judgement must not hold up the AI's own complete call (the routes that
 * save one allow 800 s for it). */
export function scheduleScriptReview(who: Who, project: YpProject) {
  if (!process.env.OPENAI_API_KEY?.trim()) return;
  after(() => creditTier().then(tier => reviewScript(who, project, tier, undefined, true)).then(() => undefined, (error) => console.error(`script review2 failed: ${project.id}: ${error instanceof Error ? error.message : error}`)));
}
