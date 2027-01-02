// 원고 「두 번째 검수」 (owner 2026-10-29): GPT judges 원고 검수 정본 관문 2~6 as the 별도 판정 of 원고 공정 정본 §12-3 — it gets
// the 원고 and the two canons the gates name (검수 정본; 말투 정본 for 관문 6), never the writing notes, the design or earlier verdicts.
import { z } from "zod";
import { myinCleanScript } from "./myin-script.ts";
import { scriptKey, type YpReview2 } from "./youtube-process/stages.ts";

export const REVIEW2_GATES = [2, 3, 4, 5, 6] as const;
/** 관점형 family (관점형·최신정보형·베마이·B-roll 에세이형, 대표 2026-12-15): judged by 관점형 정본 1절 입말 · 9-4 · 12절 instead.
 *  B-roll 에세이형 (대표 2026-12-21): the same gates on 「[공통] 집필 — 관점 전달형」 4 · 8절, with 관점형 where its 9절 points. */
export const REVIEW2_VIEW_GATES = [7, 8, 9] as const;
/** A 판매가 들어가는 편 (키풀링 · 키 콘텐츠, 대표 2026-12-17) is also judged on 정본 3절's 지키는 선 1~11 (0절 23번: the list is part of the check). */
export const REVIEW2_SALE_GATES = [7, 8, 9, 10] as const;
export const REVIEW2_GATE_NAME: Record<number, string> = { 2: "약속", 3: "전진", 4: "장면과 도구", 5: "사실과 재료", 6: "청각 이해",
  7: "입말 (1절)", 8: "AI식 문어 꼴 (9-4)", 9: "점검표 (12절)", 10: "판매 선 (3절)" };

/** The spoken 원고 with its paragraphs numbered from 1 (the numbers the judgement points at) and its section headings kept. */
export function numberedScript(md: string) {
  let n = 0;
  const lines = myinCleanScript(md).paras.map((para) => para.startsWith("#SECTION ") ? `## ${para.slice(9)}` : `[${++n}] ${para}`);
  return { text: lines.join("\n\n"), paragraphs: n };
}

const RULES = `당신은 「[기록] 원고 공정 정본」 §12-3이 말하는 「별도 판정」입니다. 이 원고를 쓴 과정·설계표·기대 답·앞선 판정은 받지 않았고, 받은 것은 아래 판정 기준 문서 두 편과 원고뿐입니다.

「[기록] 원고 검수 정본」의 관문 2~6을 이 원고에 적용해 관문마다 통과/반려를 냅니다. 관문 6(청각 이해)은 「[기록] 원고 말투 정본」도 기준으로 씁니다. 관문 1(형식)은 OS가 이미 코드로 셌으니 판정하지 않습니다.

지킬 것
- 지적마다 문단 번호(원고 앞의 [n])와 그 문단의 원문 문장을 그대로 붙입니다(quote). 교정안(fix)은 그 문장 하나에 대한 한 문장까지입니다. 문단을 다시 써 주지 않습니다.
- 교정안(fix)은 그 문장의 뜻을 바꾸지 않는 범위에서만 냅니다. 원고에 없는 새 주장·새 사례·새 숫자를 넣으라고 하지 않습니다.
- 「담당자가 확인한 관점 한 장」이 있으면 그 명제·개념어 쌍·중심 말은 담당자가 정한 것입니다. 그 말을 바꾸거나 빼라는 지적과 교정안을 내지 않습니다.
- 반려 사유(reason)는 무엇이 비었는지 구조 문제로 씁니다(검수 정본 §0-4). 등급(상·중·하)과 통과 기준은 검수 정본 §0-5와 각 관문의 기준을 따릅니다. 하 등급은 목록만 넘기고 통과를 막지 않습니다.
- 관문 5: 원문 링크를 열 수 없습니다. 링크로만 확인되는 것은 반려하지 말고 doubts에 "확인 필요: …"로 적습니다. 원고 안에서 판단되는 것(식별 정보 없는 연구 인용, 출처 없는 1인칭 경험, 가격 언급, 성별 단정, 만든 후기 등)은 판정합니다.
- 관문 5 직무 장면: 직업·연차 사례(○년 차 개발자·디자이너·영업·팀장 등)는 그 직무 현직자가 들어도 맞는지 당신이 아는 실무로 판정합니다. 그 직무에서 당연한 일을 문제처럼 말하거나 실제로는 그렇게 일하지 않는 장면은 상, 어색하게 들리는 정도는 중입니다. 확실하지 않으면 doubts에 "현직자 확인 필요: n번 문단"으로 적습니다.
- 우리 IP 용어(IP 사슬·6대 욕구·세부욕구)의 정의 문서는 이번 판정에 주지 않았습니다. 대조는 하지 말고, 쓰인 문단을 doubts에 "IP 용어 대조 필요: n번 문단"으로 적습니다.
- 영상의 역할(유입형·전환형·판매형)은 주지 않았습니다. 원고에서 분명히 드러나지 않으면 역할 정합은 판정하지 않습니다.
- 대표가 라이브에서 말하는 입말(근데·그래서로 여는 문장, 정말·진짜·너무, "~거든요", "~한 거죠")은 말투 정본이 정한 목소리입니다. 이것만으로 관문 6을 걸지 않습니다.
- 결함이 없으면 억지로 채우지 않습니다. 대신 doubts에 "맞아 보이는데 틀렸을 만한 것 / 빠진 것 / 확인 안 된 가정"을 하나씩 적습니다(검수 정본 §0-6). doubts는 많아야 5개, 가장 중요한 것부터 적습니다.
- 모든 문장은 한국어로, 직원이 바로 읽고 고칠 수 있는 쉬운 말로 씁니다.`;

const VIEW_HEAD = `당신은 이 원고를 쓰지 않은 별도 판정자입니다. 받은 것은 아래 「[공통] 집필 — 관점형」과 원고뿐입니다.

「[공통] 집필 — 관점형」으로 이 원고를 아래 관문에서 판정해 관문마다 통과/반려를 냅니다.
- 관문 7 입말: 정본 1절의 입말 기준(대표가 고친 문장 쌍)에 비춰, 글말·설명체·딱딱한 문장이 남은 곳.
- 관문 8 AI식 문어 꼴: 정본 9-4의 꼴 목록에 든 꼴, 또는 같은 종류의 꼴이 남은 곳.
- 관문 9 점검표: 정본 12절 점검표(판별기·12-1 대표 귀 항목·12-2 꼴 점검)에서 걸리는 곳.`;
const BROLL_HEAD = `당신은 이 원고를 쓰지 않은 별도 판정자입니다. 받은 것은 아래 「[공통] 집필 — 관점 전달형」, 그 문서가 가리키는 「[공통] 집필 — 관점형」, 원고뿐입니다.

이 원고는 B-roll 화면에 얹는 관점 전달형입니다. 「[공통] 집필 — 관점 전달형」이 유일한 집필 정본이고, 관점형 정본은 그 문서 9절에 적은 번호만 따릅니다. 아래 관문에서 판정해 관문마다 통과/반려를 냅니다.
- 관문 7 입말: 관점형 정본 1절의 입말 기준(대표가 고친 문장 쌍)과 관점 전달형 정본 4절(말투)에 비춰, 글말·설명체·딱딱한 문장, 군말·반말 종결, 쿠션어·눅이는 말이 남은 곳. 판정 자리의 센 낱말 · 「~습니다」 말끝, 자문자답 · 짧은 조각 문장(4절)은 걸지 않습니다.
- 관문 8 AI식 문어 꼴: 관점형 정본 9-4의 꼴 목록에 든 꼴, 또는 같은 종류의 꼴이 남은 곳.
- 관문 9 점검표: 관점 전달형 정본 8절 점검표에서 걸리는 곳. 「3,500자 이상」 줄은 OS가 제출 때 세므로 이 관문에서 보지 않습니다.`;
const VIEW_KEEP = `

지킬 것
- 지적마다 문단 번호(원고 앞의 [n])와 그 문단의 원문 문장을 그대로 붙입니다(quote). 교정안(fix)은 그 문장 하나를 정본 입말로 바꾼 한 문장까지입니다. 문단을 다시 써 주지 않습니다.
- 교정안(fix)은 그 문장의 뜻을 바꾸지 않는 범위에서만 냅니다. 원고에 없는 새 주장·새 사례·새 숫자를 넣으라고 하지 않습니다.
- 「담당자가 확인한 관점 한 장」이 있으면 그 명제·개념어 쌍·중심 말은 담당자가 정한 것입니다. 그 말을 바꾸거나 빼라는 지적과 교정안을 내지 않습니다.
- 사유(reason)에는 정본의 어느 절·어느 꼴에 걸리는지 적습니다. 등급: 대표가 듣자마자 걸릴 곳은 상, 고치면 나아지는 곳은 중, 취향 차이는 하. 하는 목록만 넘기고 통과를 막지 않습니다.
- 정본이 쓰라고 한 거친 입말(근데·그래서로 여는 문장, 정말·진짜·너무, "~거든요", "~한 거죠")은 걸지 않습니다.
- 결함이 없으면 억지로 채우지 않습니다. 대신 doubts에 "맞아 보이는데 틀렸을 만한 것 / 빠진 것"을 하나씩 적습니다. doubts는 많아야 5개입니다.
- 모든 문장은 한국어로, 직원이 바로 읽고 고칠 수 있는 쉬운 말로 씁니다.`;
const VIEW_RULES = VIEW_HEAD + VIEW_KEEP, BROLL_RULES = BROLL_HEAD + VIEW_KEEP;

/** The stable part first (rules and canons: OpenAI caches a repeated prefix), then this video's 제목 and 원고. */
/** channel (다채널 3단계): a video of another channel is judged with its channel and 목적 정본 too, which win where they differ.
 *  sale: the 영상 목적's name when it is a 판매가 들어가는 편 (관문 10), and a 키콘텐츠's 키 포맷 (its order stays in the canon's 3절). broll: the 관점 전달형 집필 정본's body, for a B-roll 에세이형 원고. */
const SPEAKER_RULE = "원고의 1인칭(대표 자신의 경험 · 생각)은 이 문서와 대조합니다. 여기에 [실제]로 적힌 경험이 원고에 그 범위 안에서 나오면 이미 확인된 것이니 「경험 확인 여부를 모른다」 · 「출처 없는 1인칭 경험」으로 짚지 않고, 확인해 볼 것에도 적지 않습니다. [설정]은 지어낸 것이라 사실로 쓰였으면 짚습니다. 여기에 없거나 [실제]에 없는 금액 · 시점 · 상대 · 대사가 보태졌으면 어느 문장의 무엇이 이 문서에 없는지 적어 짚습니다.";
export function review2Prompt(canons: { review: string; tone: string }, video: { title: string; thumbCopy: string; script: string },
  channel?: { text: string; title: string; content: string }, view?: string, sale?: { purpose: string; form?: string }, broll?: string, viewpoint?: string,
  /** 화자 설정집 (제작 QA 12-23): which 1인칭 experiences are true, so a confirmed one is not flagged again and again. */ speaker?: { title: string; content: string }) {
  const numbered = numberedScript(video.script);
  const saleGate = sale ? `\n\n관문 10 판매 선: 이 영상의 목적은 ${sale.purpose}입니다. 판매가 들어가는 편입니다. ${broll ? "관점형 " : ""}정본 3절 「목적별 차이」에서 이 목적의 줄(말로 권하는 횟수와 자리)과 「판매가 들어가는 편(키풀링·키)에서 지키는 선」 1~11에 어긋나는 곳을 짚습니다. 사유에 몇 번 선인지 적습니다. 가격·할인·환불(4번), 재촉·가짜 마감(5번), 상품 사실 정본에 없는 상품 숫자(6번), 〔권유〕 초안 자리 밖에서 확정된 말로 쓴 권유 문장(10번)은 상입니다. 무엇을 권하는지는 아래 채널 정본의 「맺음의 권유」를 따릅니다.${sale.form ? ` 이 편은 ${sale.form}입니다. 정본 3절 「키 세 포맷 짜임」의 ${sale.form} 순서대로 흘러가는지, 첫 권유가 진단이 필요한 까닭이 나온 바로 뒤에 있는지, 두 번째 권유가 맺음에 있는지도 봅니다. 순서가 다르거나 권유 자리가 다르면 그 문단을 짚고, 권유가 두 번을 넘으면 상입니다.` : ""}` : "";
  return {
    prefix: (view && broll ? `${BROLL_RULES}${saleGate}\n\n=== [공통] 집필 — 관점 전달형 ===\n${broll}\n\n=== [공통] 집필 — 관점형 (관점 전달형 정본 9절에 적은 번호만) ===\n${view}`
      : view ? `${VIEW_RULES}${saleGate}\n\n=== [공통] 집필 — 관점형 ===\n${view}` : `${RULES}\n\n=== [기록] 원고 검수 정본 ===\n${canons.review}\n\n=== [기록] 원고 말투 정본 ===\n${canons.tone}`)
      + (channel ? `\n\n=== [이 영상의 채널] ===\n${channel.text}\n\n=== [${channel.title}] ===\n${channel.content}` : "")
      + (speaker ? `\n\n=== [${speaker.title}] ===\n${SPEAKER_RULE}\n\n${speaker.content}` : ""),
    // 영상 QA 1/7: the 관점 한 장 the 대표 confirmed travels with the 원고, so the judgement keeps its words.
    prompt: `=== 이 영상 ===\n제목: ${video.title || "(없음)"}\n썸네일 카피: ${video.thumbCopy || "(없음)"}\n\n${viewpoint?.trim() ? `=== 담당자가 확인한 관점 한 장 ===\n${viewpoint.trim().slice(0, 6000)}\n\n` : ""}=== 원고 (문단 ${numbered.paragraphs}개) ===\n${numbered.text}`,
    paragraphs: numbered.paragraphs,
  };
}

const item = { type: "object", additionalProperties: false, required: ["paragraph", "quote", "grade", "reason", "fix"], properties: {
  paragraph: { type: "integer" }, quote: { type: "string" }, grade: { type: "string", enum: ["상", "중", "하"] }, reason: { type: "string" }, fix: { type: "string" } } };
export const review2Schema = (gates: readonly number[] = REVIEW2_GATES) => ({ type: "object", additionalProperties: false, required: ["gates", "doubts"], properties: {
  gates: { type: "array", items: { type: "object", additionalProperties: false, required: ["gate", "pass", "items"], properties: {
    gate: { type: "integer", enum: [...gates] }, pass: { type: "boolean" }, items: { type: "array", items: item } } } },
  doubts: { type: "array", items: { type: "string" } } } });
export const REVIEW2_SCHEMA = review2Schema();

const resultSchema = z.object({
  gates: z.array(z.object({ gate: z.number().int(), pass: z.boolean(),
    items: z.array(z.object({ paragraph: z.number().int(), quote: z.string(), grade: z.enum(["상", "중", "하"]), reason: z.string(), fix: z.string() })) })),
  doubts: z.array(z.string()),
});
// The 2026-10-29 calibration on the owner's lecture wrote 14 doubts: a long answer is cut, not thrown away.
const cut = (text: string) => text.slice(0, 600);

/** GPT's JSON as the stored judgement: every gate 2~6 exactly once, items pointing at real paragraphs; null when it is not that. */
export function parseReview2(text: string, paragraphs: number, want: readonly number[] = REVIEW2_GATES): Pick<YpReview2, "pass" | "gates" | "doubts"> | null {
  let parsed: z.infer<typeof resultSchema>;
  try { parsed = resultSchema.parse(JSON.parse(text)); } catch { return null; }
  const gates = want.map((gate) => parsed.gates.find((row) => row.gate === gate));
  if (gates.some((row) => !row) || parsed.gates.length !== want.length) return null;
  const kept = gates.map((row, i) => ({ ...row!, gate: want[i], items: row!.items.filter((it) => it.paragraph >= 1 && it.paragraph <= paragraphs).slice(0, 20)
    .map((it) => ({ ...it, quote: cut(it.quote), reason: cut(it.reason), fix: cut(it.fix) })) }));
  return { pass: kept.every((row) => row.pass), gates: kept, doubts: parsed.doubts.slice(0, 5).map(cut) };
}

/** One key per spoken paragraph, in order: which paragraphs a judgement was made on. */
export const paragraphKeysOf = (script: string) => numberedScript(script).text.split("\n\n").filter(line => /^\[\d+\]/.test(line)).map(line => scriptKey(line.replace(/^\[\d+\] /, "")));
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
