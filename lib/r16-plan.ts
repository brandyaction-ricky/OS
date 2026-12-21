// 풀링 r16 HTML 엔진 설계본(plan.json)을 OS가 제출 때 보는 것 (2026-12-21). The engine checks the rest on the render PC.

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
