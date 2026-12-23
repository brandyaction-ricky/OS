// 풀링 r16 HTML 엔진 설계본(plan.json)을 OS가 제출 때 보는 것 (2026-12-21). The engine checks the rest on the render PC.

export type R16Clip = { excluded: boolean; tagged?: boolean; portrait?: boolean };
type R16Scene = { id?: unknown; type?: unknown; need?: unknown; broll?: unknown; img?: unknown; video?: unknown; still?: unknown };
const scenesOf = (plan: unknown) => { const s = (plan as { scenes?: unknown } | null)?.scenes; return Array.isArray(s) ? s as R16Scene[] : []; };

/** B-roll warehouse clips the plan puts behind its scenes. */
/** The check's lines apart: what the engine already settled itself (a clip left out because letters covered a face — tools/r16/r16.py `draw` —
 *  and the music it laid, or that it found none — r16.py `music`) is told to the PD, not counted as something to fix: counted, it sent the
 *  storyboard back each round and kept the full video from starting. */
export function r16Notes(lines: string[]) {
  const settled = (line: string) => line.includes("배경 영상을 빼고 글만 보여요") || /^(그리기 오류 )?배경음악/.test(line);
  return { misses: lines.filter((line) => !settled(line)), notes: lines.filter(settled).map((line) => line.replace(/^그리기 오류 /, "")) };
}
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
