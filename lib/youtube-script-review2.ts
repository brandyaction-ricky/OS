// 원고 「두 번째 검수」 (owner 2026-10-29): GPT judges 원고 검수 정본 관문 2~6 as the 별도 판정 of 원고 공정 정본 §12-3 — it gets
// the 원고 and the two canons the gates name (검수 정본; 말투 정본 for 관문 6), never the writing notes, the design or earlier verdicts.
import { z } from "zod";
import { myinCleanScript } from "./myin-script.ts";
import type { YpReview2 } from "./youtube-process/stages.ts";

export const REVIEW2_GATES = [2, 3, 4, 5, 6] as const;
export const REVIEW2_GATE_NAME: Record<(typeof REVIEW2_GATES)[number], string> = { 2: "약속", 3: "전진", 4: "장면과 도구", 5: "사실과 재료", 6: "청각 이해" };

/** The spoken 원고 with its paragraphs numbered from 1 (the numbers the judgement points at) and its section headings kept. */
export function numberedScript(md: string) {
  let n = 0;
  const lines = myinCleanScript(md).paras.map((para) => para.startsWith("#SECTION ") ? `## ${para.slice(9)}` : `[${++n}] ${para}`);
  return { text: lines.join("\n\n"), paragraphs: n };
}

const RULES = `당신은 [원고 공정 정본] §12-3이 말하는 「별도 판정」입니다. 이 원고를 쓴 과정·설계표·기대 답·앞선 판정은 받지 않았고, 받은 것은 아래 판정 기준 문서 두 편과 원고뿐입니다.

[원고 검수 정본]의 관문 2~6을 이 원고에 적용해 관문마다 통과/반려를 냅니다. 관문 6(청각 이해)은 [원고 말투 정본]도 기준으로 씁니다. 관문 1(형식)은 OS가 이미 코드로 셌으니 판정하지 않습니다.

지킬 것
- 지적마다 문단 번호(원고 앞의 [n])와 그 문단의 원문 문장을 그대로 붙입니다(quote). 교정안(fix)은 그 문장 하나에 대한 한 문장까지입니다. 문단을 다시 써 주지 않습니다.
- 반려 사유(reason)는 무엇이 비었는지 구조 문제로 씁니다(검수 정본 §0-4). 등급(상·중·하)과 통과 기준은 검수 정본 §0-5와 각 관문의 기준을 따릅니다. 하 등급은 목록만 넘기고 통과를 막지 않습니다.
- 관문 5: 원문 링크를 열 수 없습니다. 링크로만 확인되는 것은 반려하지 말고 doubts에 "확인 필요: …"로 적습니다. 원고 안에서 판단되는 것(식별 정보 없는 연구 인용, 출처 없는 1인칭 경험, 가격 언급, 성별 단정, 만든 후기 등)은 판정합니다.
- 관문 5 직무 장면: 직업·연차 사례(○년 차 개발자·디자이너·영업·팀장 등)는 그 직무 현직자가 들어도 맞는지 당신이 아는 실무로 판정합니다. 그 직무에서 당연한 일을 문제처럼 말하거나 실제로는 그렇게 일하지 않는 장면은 상, 어색하게 들리는 정도는 중입니다. 확실하지 않으면 doubts에 "현직자 확인 필요: n번 문단"으로 적습니다.
- 우리 IP 용어(IP 사슬·6대 욕구·세부욕구)의 정의 문서는 이번 판정에 주지 않았습니다. 대조는 하지 말고, 쓰인 문단을 doubts에 "IP 용어 대조 필요: n번 문단"으로 적습니다.
- 영상의 역할(유입형·전환형·판매형)은 주지 않았습니다. 원고에서 분명히 드러나지 않으면 역할 정합은 판정하지 않습니다.
- 대표가 라이브에서 말하는 입말(근데·그래서로 여는 문장, 정말·진짜·너무, "~거든요", "~한 거죠")은 말투 정본이 정한 목소리입니다. 이것만으로 관문 6을 걸지 않습니다.
- 결함이 없으면 억지로 채우지 않습니다. 대신 doubts에 "맞아 보이는데 틀렸을 만한 것 / 빠진 것 / 확인 안 된 가정"을 하나씩 적습니다(검수 정본 §0-6). doubts는 많아야 5개, 가장 중요한 것부터 적습니다.
- 모든 문장은 한국어로, 직원이 바로 읽고 고칠 수 있는 쉬운 말로 씁니다.`;

// 관점형 원고 (대표 2026-12-15 「원고 쓰는 순서」 10단계): the 검수 정본 was written for 키풀링형, so a 관점형 원고 is judged by 관점형 정본 first.
const PERSPECTIVE_RULES = `이 원고는 관점형입니다(관점형 정본 v0.4로 씀). 아래 [관점형 정본 v0.4]가 [원고 검수 정본] · [원고 말투 정본]보다 앞섭니다.
- 관문 3·4의 짜임(키풀링형 구조, CTA, 장면 수 같은 형식)은 관점형 정본과 다르면 판정하지 않습니다.
- 관문 6(청각 이해)은 관점형 정본 0절 「쓰기 전후 절차」·1절 「입말」 쌍과 9-4 AI식 꼴을 기준으로 봅니다. 글말·보고 말투(낱말·까닭·가운데 같은 정본 낱말), 출처를 옮겨 적은 말투, 미리 막는 말·해명, 앞 문단과 이어지지 않는 문단 첫 문장을 찾아 지적합니다.`;

/** The stable part first (rules and canons: OpenAI caches a repeated prefix), then this video's 제목 and 원고. */
/** channel (다채널 3단계): a video of another channel is judged with its channel and 목적 정본 too, which win where they differ. */
export function review2Prompt(canons: { review: string; tone: string; perspective?: string }, video: { title: string; thumbCopy: string; script: string },
  channel?: { text: string; title: string; content: string }) {
  const numbered = numberedScript(video.script);
  return {
    prefix: `${RULES}\n\n=== [원고 검수 정본] ===\n${canons.review}\n\n=== [원고 말투 정본] ===\n${canons.tone}`
      + (canons.perspective ? `\n\n${PERSPECTIVE_RULES}\n\n=== [관점형 정본 v0.4] ===\n${canons.perspective}` : "")
      + (channel ? `\n\n=== [이 영상의 채널] ===\n${channel.text}\n\n=== [${channel.title}] ===\n${channel.content}` : ""),
    prompt: `=== 이 영상 ===\n제목: ${video.title || "(없음)"}\n썸네일 카피: ${video.thumbCopy || "(없음)"}\n\n=== 원고 (문단 ${numbered.paragraphs}개) ===\n${numbered.text}`,
    paragraphs: numbered.paragraphs,
  };
}

const item = { type: "object", additionalProperties: false, required: ["paragraph", "quote", "grade", "reason", "fix"], properties: {
  paragraph: { type: "integer" }, quote: { type: "string" }, grade: { type: "string", enum: ["상", "중", "하"] }, reason: { type: "string" }, fix: { type: "string" } } };
export const REVIEW2_SCHEMA = { type: "object", additionalProperties: false, required: ["gates", "doubts"], properties: {
  gates: { type: "array", items: { type: "object", additionalProperties: false, required: ["gate", "pass", "items"], properties: {
    gate: { type: "integer", enum: [...REVIEW2_GATES] }, pass: { type: "boolean" }, items: { type: "array", items: item } } } },
  doubts: { type: "array", items: { type: "string" } } } };

const resultSchema = z.object({
  gates: z.array(z.object({ gate: z.number().int(), pass: z.boolean(),
    items: z.array(z.object({ paragraph: z.number().int(), quote: z.string(), grade: z.enum(["상", "중", "하"]), reason: z.string(), fix: z.string() })) })),
  doubts: z.array(z.string()),
});
// The 2026-10-29 calibration on the owner's lecture wrote 14 doubts: a long answer is cut, not thrown away.
const cut = (text: string) => text.slice(0, 600);

/** GPT's JSON as the stored judgement: every gate 2~6 exactly once, items pointing at real paragraphs; null when it is not that. */
export function parseReview2(text: string, paragraphs: number): Pick<YpReview2, "pass" | "gates" | "doubts"> | null {
  let parsed: z.infer<typeof resultSchema>;
  try { parsed = resultSchema.parse(JSON.parse(text)); } catch { return null; }
  const gates = REVIEW2_GATES.map((gate) => parsed.gates.find((row) => row.gate === gate));
  if (gates.some((row) => !row) || parsed.gates.length !== REVIEW2_GATES.length) return null;
  const kept = gates.map((row, i) => ({ ...row!, gate: REVIEW2_GATES[i], items: row!.items.filter((it) => it.paragraph >= 1 && it.paragraph <= paragraphs).slice(0, 20)
    .map((it) => ({ ...it, quote: cut(it.quote), reason: cut(it.reason), fix: cut(it.fix) })) }));
  return { pass: kept.every((row) => row.pass), gates: kept, doubts: parsed.doubts.slice(0, 5).map(cut) };
}

/** Match unchanged paragraphs only when their position or unique content is unambiguous. */
export function reviewDelta(previous: YpReview2, keys: string[]) {
  const old = previous.paragraphKeys;
  if (previous.state !== "done" || !old?.length || !keys.length || previous.gates.some(gate => !gate.pass && !gate.items.length)) return null;
  const positions = new Map<number, number>();
  const changed: number[] = [];
  keys.forEach((key, index) => {
    const oldIndex = old.length === keys.length && old[index] === key ? index : old.indexOf(key);
    if (oldIndex < 0 || (oldIndex !== index && (old.lastIndexOf(key) !== oldIndex || keys.indexOf(key) !== keys.lastIndexOf(key))) || positions.has(oldIndex + 1)) changed.push(index + 1);
    else positions.set(oldIndex + 1, index + 1);
  });
  if (!changed.length || changed.length === keys.length) return null;
  return { positions, changed };
}

export function mergeDelta(previous: YpReview2, fresh: NonNullable<ReturnType<typeof parseReview2>>, delta: NonNullable<ReturnType<typeof reviewDelta>>) {
  const gates = fresh.gates.map(gate => {
    const before = previous.gates.find(old => old.gate === gate.gate);
    const retained = (before?.items ?? []).flatMap(item => {
      const paragraph = delta.positions.get(item.paragraph);
      return paragraph ? [{ ...item, paragraph }] : [];
    });
    const items = [...retained, ...gate.items.filter(item => delta.changed.includes(item.paragraph))].sort((a, b) => a.paragraph - b.paragraph);
    return { ...gate, items, pass: gate.pass && !(before?.pass === false && retained.some(item => item.grade !== "하")) };
  });
  return { ...fresh, gates, pass: gates.every(gate => gate.pass), doubts: [...new Set([...previous.doubts, ...fresh.doubts])].slice(-5) };
}
