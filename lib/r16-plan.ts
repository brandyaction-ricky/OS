// 풀링 r16 HTML 엔진 설계본(plan.json)을 OS가 제출 때 보는 것 (2026-12-21). The engine checks the rest on the render PC.

export type R16Clip = { excluded: boolean; tagged?: boolean; portrait?: boolean };
type R16Scene = { id?: unknown; type?: unknown; need?: unknown; broll?: unknown; img?: unknown; video?: unknown; still?: unknown };
const scenesOf = (plan: unknown) => { const s = (plan as { scenes?: unknown } | null)?.scenes; return Array.isArray(s) ? s as R16Scene[] : []; };

/** B-roll warehouse clips the plan puts behind its scenes. */
/** The check's lines apart: what the engine already settled itself (a clip left out because letters covered a face — tools/r16/r16.py `draw` —
 *  the music it laid, or that it found none — r16.py `music` — and a 원문 it could not capture — `source_notes`) is told to the PD, not counted as something to fix: counted, it sent the
 *  storyboard back each round and kept the full video from starting. */
export function r16Notes(lines: string[]) {
  const settled = (line: string) => line.includes("배경 영상을 빼고 글만 보여요") || /^(그리기 오류 )?(배경음악|원문 캡처)/.test(line);
  return { misses: lines.filter((line) => !settled(line)), notes: lines.filter(settled).map((line) => line.replace(/^그리기 오류 /, "")) };
}
/** What the check catches in the voice or the engine's own timing, which no 기획표 changes (직원 요청 2026-12-28: sent to the storyboard AI three
 *  times over, it came back the same). They stop for a person instead. */
export const r16VoiceLine = (line: string) => /^(그리기 오류 )?(말 끊김|소주제 쉼|자막 빠짐|자막 다름) /.test(line);
export const R16_VOICE_LINES = "말이 쉬는 길이와 자막은 음성과 엔진이 정해서 기획표로는 못 고쳐요. 수정 요청을 보내지 말고 개발 요청으로 알려 주세요.";
/** The engine draws its ③ preview only after every check passes again, so a preview newer than the sheets settles what their check caught
 *  (직원 요청 2026-12-28: the old lines stayed on the screen beside the finished preview). */
export const r16Passed = (run: { renderer?: string; clips?: { at: string }; prepared?: { at: string } }) =>
  run.renderer === "r16" && Boolean(run.clips && run.prepared && run.clips.at > run.prepared.at);
export const r16ClipIds = (plan: unknown) => scenesOf(plan).flatMap((s) => typeof s.broll === "string" && s.broll ? [s.broll] : []);

/** Pictures (2026-12-22): the engine draws no video while a scene waits for one (`need`), and nobody fills them later in the OS, so each comes
 *  with the plan as a warehouse clip — one the warehouse has, landscape, and each 촬영본 (first 12 letters of the id) once. */
export function r16PictureIssues(plan: unknown, clips: Map<string, R16Clip>, templates: Record<string, unknown> = {}) {
  const used = new Map<string, string>();
  // the templates that show a video say so in what they take (plan_input templates[…].takes)
  const shows = (type: unknown) => !(String(type) in templates) || /video/.test(String((templates[String(type)] as { takes?: unknown } | null)?.takes ?? ""));
  return scenesOf(plan).flatMap((s) => {
    const at = String(s.id ?? "?");
    if ((s.broll || s.need && !s.img && !s.video && !s.still) && !shows(s.type)) return [`${at}: 틀 「${String(s.type)}」는 배경 영상을 보여 주지 않습니다. broll · need를 빼거나, 영상을 보여 주는 틀(vtext · silq · frameq · card)로 바꿉니다`];
    if (s.broll !== undefined && s.broll !== null && s.broll !== "") {
      const id = String(s.broll), clip = clips.get(id), origin = id.slice(0, 12), first = used.get(origin);
      used.set(origin, first ?? at);
      if (!clip || clip.excluded || clip.tagged === false) return [`${at}: broll 「${id}」는 창고에서 쓸 수 없는 클립입니다`];
      if (clip.portrait) return [`${at}: broll 「${id}」는 세로 영상입니다. 가로 클립을 고릅니다`];
      return first ? [`${at}: broll 「${id}」는 ${first}와 같은 촬영본입니다. 다른 클립을 고릅니다`] : [];
    }
    return s.need && !s.img && !s.video && !s.still ? [`${at}: 그림 자리(need)가 비어 있습니다. broll_search로 찾은 클립 id를 broll에 적거나, 그림이 필요 없는 틀로 바꾸고 need를 뺍니다`] : [];
  }).slice(0, 40);
}

type R16Words = R16Scene & { eb?: unknown; ink?: unknown; lines?: unknown; chips?: unknown };
const pictured = (s: R16Scene) => Boolean(s.broll || s.img || s.video || s.still);
const FRAMED = new Set(["frameq", "silq", "card"]);   // their page is a picture: without one the engine redraws the words on the plain page

/** Words the engine would draw wrong (제작 QA 2026-12-23): a frame without its picture becomes the plain page with its lines stuck together and
 *  its handwriting as big black letters; the small line above (eb) is [when, words] over a video but words alone on the plain page — the other
 *  shape puts 「p1s9,제가…」 on screen. */
export function r16WordIssues(plan: unknown) {
  return scenesOf(plan).flatMap((scene) => {
    const s = scene as R16Words, at = String(s.id ?? "?"), type = String(s.type), out: string[] = [], over = type === "vtext" && pictured(s);
    const sizes = Array.isArray(s.lines) ? s.lines.map((l) => Array.isArray(l) ? l[2] : undefined) : [];
    if (FRAMED.has(type) && !pictured(s) && !s.need) out.push(`${at}: 틀 「${type}」는 그림 위에 그리는 틀인데 broll이 없습니다. broll_search로 찾은 클립 id를 적거나, 그림이 필요 없는 틀로 바꿉니다`);
    if (type === "vtext" && !pictured(s) && !s.need && !sizes.length && !s.eb) out.push(`${at}: 배경 영상도 글도 없어 빈 화면이 됩니다. broll을 적거나 앞 장면에 합칩니다`);
    if (over && s.eb && !(Array.isArray(s.eb) && s.eb.length === 2)) out.push(`${at}: 배경 영상이 있는 vtext의 eb는 ["시각", "글"]로 적습니다`);
    if ((type === "say" || type === "vtext" && !over) && s.eb && typeof s.eb !== "string") out.push(`${at}: 배경 영상이 없는 장면의 eb는 시각 없이 "글"로만 적습니다(배열로 적으면 시각 글자가 화면에 나옵니다)`);
    if (type === "card" && s.ink) out.push(`${at}: card는 ink 칸을 그리지 않습니다. 손글씨는 lines에 ["시각", "글", "ink"]로 적습니다`);
    if (type === "card" && sizes.some((z) => z !== undefined && !["sm", "md", "big", "ink"].includes(String(z)))) out.push(`${at}: card 줄의 세 번째 값은 sm · md · big · ink 가운데 하나입니다`);
    if ((type === "say" || type === "vtext") && sizes.some((z) => z !== undefined && z !== null && typeof z !== "number")) out.push(`${at}: ${type} 줄의 세 번째 값은 글자 크기(숫자)입니다${type === "say" ? ". 손글씨는 ink 칸에 [\"시각\", \"글\"]로 적습니다" : ""}`);
    return out;
  }).slice(0, 30);
}

/** For the PD, not something to fix: scenes written for a background video that will be drawn as words on the plain page. */
export function r16PlainNotes(plan: unknown) {
  const plain = scenesOf(plan).filter((s) => s.type === "vtext" && !pictured(s)).map((s) => String(s.id ?? "?"));
  return plain.length ? [`배경 영상 없이 흰 바탕 글로 나오는 장면 ${plain.length}개: ${plain.join(" · ")}`] : [];
}

/** What the OS sees of a submitted plan: scenes chained start → end → END, each a template the engine has, no skeleton marker. */
export function r16PlanIssues(plan: unknown, templates: string[]) {
  const p = (plan ?? {}) as { draft?: unknown; scenes?: unknown };
  const scenes = Array.isArray(p.scenes) ? p.scenes as { id?: unknown; type?: unknown; from?: unknown; to?: unknown }[] : [];
  if (!scenes.length) return ["scenes가 비었습니다"];
  const known = new Set(templates);
  const issues = p.draft === undefined ? [] : ["draft 키를 빼야 합니다(있으면 임시 뼈대로 봅니다)"];
  scenes.forEach((sc, i) => {
    const at = `${i + 1}번 장면(${String(sc.id ?? "")})`;
    if (typeof sc.id !== "string" || !sc.id) issues.push(`${at}: id가 없습니다`);
    if (typeof sc.type !== "string" || !known.has(sc.type)) issues.push(`${at}: 엔진에 없는 틀 「${String(sc.type)}」`);
    if (typeof sc.from !== "string" || typeof sc.to !== "string") issues.push(`${at}: from · to가 없습니다`);
    else if (i + 1 < scenes.length && sc.to !== scenes[i + 1].from) issues.push(`${at}: to 「${sc.to}」 ≠ 다음 장면 from 「${String(scenes[i + 1].from)}」`);
  });
  const first = scenes[0], last = scenes[scenes.length - 1];
  if (first.from !== "start") issues.push("첫 장면 from은 start입니다");
  if (last.type !== "end" || last.from !== "end" || last.to !== "END") issues.push("마지막 장면은 end 틀(from end, to END)입니다");
  return issues.slice(0, 30);
}

/** 키콘텐츠 화면 (대표 2026-12-29, 「[공통] 집필 — 관점형」 3절): the first 권유 shows the report sample (`report` — tools/r16/r16.py key_screens draws it)
 *  and one scene is the 「돌려 볼 장면」. Only a 키콘텐츠 has the sample taken, so `report` anywhere else would be an empty page. */
export function r16KeyIssues(plan: unknown, key: boolean) {
  const scenes = scenesOf(plan) as (R16Scene & { report?: unknown; rewatch?: unknown })[], shown = scenes.filter((s) => s.report !== undefined);
  if (!key) return shown.map((s) => `${String(s.id ?? "?")}: report는 키콘텐츠에서만 씁니다`);
  const good = (row: unknown) => Array.isArray(row) && typeof row[0] === "string" && Number.isInteger(row[1]) && row[1] >= 1 && row[1] <= 5;
  const issues = shown.filter((s) => s.type !== "article" || !Array.isArray(s.report) || !s.report.length || s.report.length > 3 || !s.report.every(good))
    .map((s) => `${String(s.id ?? "?")}: report는 article 장면에 [["시각", 칸 번호 1~5], …]로 한 장면에 세 칸까지 적습니다`);
  if (!shown.length) issues.push("첫 권유에 마이인 보고서 견본 장면(article의 report)이 없습니다");
  const again = scenes.filter((s) => s.rewatch === true).length;
  if (again !== 1) issues.push(`「돌려 볼 장면」에 "rewatch": true를 정확히 1개 답니다(지금 ${again}개)`);
  return issues.slice(0, 10);
}

/** 원문 캡처 (직원 QA 2026-12-30: the 원문 of a [글] came out as our own words only): each one the render PC took (plan input `docs`, tools/r16/r16.py
 *  take_sources) is shown in an article scene, and no scene names one that is not there — the engine would leave its place empty. */
export function r16SourceIssues(plan: unknown, docs: unknown) {
  const have = Array.isArray(docs) ? docs.map(String) : [];
  const used = (scenesOf(plan) as (R16Scene & { docs?: unknown })[]).flatMap((s) => s.type === "article" && Array.isArray(s.docs) ? (s.docs as { key?: unknown; also?: { key?: unknown }[] }[]).flatMap((d) => [d?.key, ...(Array.isArray(d?.also) ? d.also.map((a) => a?.key) : [])].filter((k) => k !== undefined && k !== null).map((key) => ({ at: String(s.id ?? "?"), key: String(key) }))) : []);
  return [...have.filter((key) => !used.some((u) => u.key === key)).map((key) => `원문 캡처 「${key}」를 보여 주는 article 장면이 없습니다. 그 [글] 자리를 docs: [{"key": "${key}", …}]로 짭니다`),
    ...used.filter((u) => !have.includes(u.key)).map((u) => `${u.at}: docs의 key 「${u.key}」는 설계 입력 docs에 없습니다`)];
}

type R16Sent = { id?: string; t?: number[]; words?: [string, number][] };
type R16Input = { dur?: number; blocks?: { id?: string; t?: number | number[]; sents?: R16Sent[] }[] };

/** Seconds of a scene boundary from the plan input (the engine's R() for what the input holds); null for a pause mark (p1s2@1) or an unknown one. */
export function r16Moment(input: R16Input, anchor: unknown): number | null {
  if (anchor === "start") return 0;
  if (anchor === "end" || anchor === "END") return typeof input.dur === "number" ? input.dur - (anchor === "end" ? 3 : 0) : null;
  const m = /^([a-z0-9]+)(\$)?(?::([^+\-#*]+)(?:#(\d))?)?(?:\*([\d.]+))?((?:[+-][\d.]+)*)$/i.exec(String(anchor));
  if (!m) return null;
  const sent = input.blocks?.flatMap((b) => b.sents ?? []).find((s) => s.id === m[1]);
  const block = input.blocks?.find((b) => b.id === m[1]);
  const [from, to] = sent?.t ?? [Array.isArray(block?.t) ? block.t[0] : block?.t, undefined];
  let at = m[2] ? to : m[3] ? sent?.words?.filter(([w]) => w.includes(m[3]))[Number(m[4] ?? 1) - 1]?.[1] : from;
  if (typeof at !== "number") return null;
  if (m[5]) at += ((to ?? at) - at) * Number(m[5]);
  return at + (m[6].match(/[+-][\d.]+/g) ?? []).reduce((sum, x) => sum + Number(x), 0);
}

const OWN_LENGTH = new Set(["clip", "freeze", "article", "side", "end"]);   // as long as what they show
const bare = (s: Record<string, unknown>) => s.type === "vtext" && !(s.lines as unknown[] | undefined)?.length && !s.eb && !(s.chips as unknown[] | undefined)?.length;

/** Scene lengths in numbers (로건 2026-12-23: 96 scenes at 5.5 s on average still felt slow — 41 of them ran past 6 s): 4–6 s on average and no
 *  more than a quarter past 6 s; a scene of only the background video 2–4 s. */
export function r16LengthIssues(plan: unknown, input: R16Input) {
  const timed = scenesOf(plan).flatMap((scene) => {
    const s = scene as Record<string, unknown>, from = r16Moment(input, s.from), to = r16Moment(input, s.to);
    return from === null || to === null || OWN_LENGTH.has(String(s.type)) ? [] : [{ id: String(s.id ?? "?"), sec: to - from, bare: bare(s) }];
  });
  const issues = timed.filter((s) => s.bare && (s.sec < 1.95 || s.sec > 4.05)).map((s) => `${s.id}: 배경 영상만 나오는 장면이 ${s.sec.toFixed(1)}초입니다. 2~4초로 맞춥니다`);
  const worded = timed.filter((s) => !s.bare);
  if (worded.length < 8) return issues;
  const mean = worded.reduce((sum, s) => sum + s.sec, 0) / worded.length, long = worded.filter((s) => s.sec > 6.05).sort((a, b) => b.sec - a.sec);
  if (mean < 4 || mean > 6) issues.push(`장면 길이 평균이 ${mean.toFixed(1)}초입니다. 4~6초로 맞춥니다`);
  if (long.length > worded.length / 4) issues.push(`6초를 넘는 장면이 ${worded.length}개 중 ${long.length}개입니다. 4분의 1(${Math.floor(worded.length / 4)}개) 안으로 줄입니다 — 긴 것부터 문장 시작이나 쉼에서 나눕니다: ${long.slice(0, 12).map((s) => `${s.id} ${s.sec.toFixed(1)}초`).join(" · ")}`);
  return issues.slice(0, 20);
}
