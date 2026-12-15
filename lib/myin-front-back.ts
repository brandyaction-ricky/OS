// 첫 화면 · 끝 화면 (영상 시스템 피드백 8번 — 6편 시험, 2026-12-01): a long-form auto video opens on the picture its thumbnail A was
// made from and ends on the next-video card (the same video the YouTube end screen points to), with one 「돌려 볼 장면」 in the body.
// The storyboard AI is told what it has (the thumbnail picture, the next-video list); the OS fills the files and checks the three rules.
/** The thumbnail picture in the run's 우리 이미지: a situation scene's photo by this name is that picture. */
export const THUMB_OPENING = "ours_thumb.png";
export interface NextVideo { id: string; title: string }
/** 구독을 가장 많이 만든 3편 (8번 §6-4): the next video until the script's last line names one. */
export const NEXT_FALLBACK: NextVideo[] = [
  { id: "Gt8sl7lfFQs", title: "하고싶은 일을 찾게 되는 현실적인 과정 (심리학 기반 3단계)" },
  { id: "j6ur3-i1Rdo", title: "애매한 재능을 나만의 독보적인 재능으로 바꾸는 3단계 (강점 심리학 기반)" },
  { id: "WF_3MMlOmJA", title: "직업, 적성, 진로 찾는법? 이 영상 하나만 보셔도 됩니다. (평생직업 1,2편 몰아보기)" },
];
export const VIDEO_ID = /^[\w-]{11}$/;
/** The next video's thumbnail as a storyboard photo the render PC can fetch. */
export const nextVideoFile = (id: string) => `next_${id}.jpg`;
export const nextVideoUrl = (id: string) => `https://i.ytimg.com/vi/${id}/hqdefault.jpg`;

type Scene = Record<string, unknown> & { type?: unknown };
const photoFile = (scene: Scene) => (scene.photo && typeof scene.photo === "object" ? (scene.photo as { file?: unknown }).file : undefined);
/** 렌더 전 검수 1 · 4 · 5: the first scene after the 0-second opening is the thumbnail picture, one scene is marked rewatch, the end screen is a next video. */
export function frontBackIssues(scenes: Scene[], ctx: { thumb: boolean; nextIds: string[] }) {
  const issues: string[] = [];
  // An opening with acts is turned into text decks by the engine and shown before the thumbnail picture: only the 0-second placeholder.
  const opening = scenes[0]?.type === "opening" ? scenes[0] : null, acts = Array.isArray(opening?.acts) ? opening.acts as { panel?: unknown }[] : [];
  if (opening && !(acts.length === 1 && acts[0].panel === "none"))
    issues.push('opening은 0초 자리표시 하나로 둡니다(acts 한 개, "panel": "none", 글자는 첫 말 그대로). 같은 첫 말에서 썸네일 그림 장면이 시작합니다.');
  const body = scenes.filter((scene) => !(scene.type === "opening" && scenes.indexOf(scene) === 0));
  const first = body[0];
  if (ctx.thumb ? !(first?.type === "situation" && photoFile(first) === THUMB_OPENING) : !(first?.type === "situation" && typeof photoFile(first) === "string"))
    issues.push(ctx.thumb ? `첫 장면(0초 오프닝 다음)은 썸네일 그림(${THUMB_OPENING})을 크게 보여 주는 situation 장면이어야 합니다.`
      : "첫 장면(0초 오프닝 다음)은 원고 첫 문단 장면에 맞는 사진 한 장의 situation 장면이어야 합니다(빈 화면 · 글자만 금지).");
  const rewatch = scenes.filter((scene) => scene.rewatch === true).length;
  if (rewatch !== 1) issues.push(`「돌려 볼 장면」(체크표 · 비교표 · 질문 목록)에 "rewatch": true를 정확히 1개 표시합니다(지금 ${rewatch}개).`);
  const end = scenes.findLast((scene) => scene.type === "endscreen");
  const next = end?.next as { id?: unknown; title?: unknown } | undefined;
  // A channel with no upload yet (채널 셋, 2026-12-14) has no next video to show: its end screen goes without the card.
  if (ctx.nextIds.length && (!end || typeof next?.id !== "string" || !ctx.nextIds.includes(next.id) || typeof next.title !== "string" || !next.title.trim()))
    issues.push(`마지막 endscreen은 다음 영상 카드입니다: "next": {"id", "title"} — 아래 「이어서 볼 영상 후보」에 있는 영상만 씁니다.`);
  return issues;
}

/** The next video's thumbnail into the end card and the storyboard's photo list (our own channel's picture, fetched by the render PC). */
export function withNextVideo<T extends { storyboard: Record<string, unknown>; assets: { kind: string; file: string; url: string; source: string; license: string; use: string }[] }>(value: T): T {
  const scenes = (value.storyboard.scenes ?? []) as Scene[];
  const end = scenes.findLast((scene) => scene.type === "endscreen");
  const next = end?.next as { id?: string; title?: string; file?: string } | undefined;
  if (!end || !next?.id || !VIDEO_ID.test(next.id)) return value;
  const file = nextVideoFile(next.id);
  end.next = { ...next, file };
  const asset = { kind: "situations", file, url: nextVideoUrl(next.id), source: "브랜디액션 유튜브 채널 썸네일", license: "자사 채널", use: "마지막 다음 영상 카드" };
  return { ...value, assets: [...value.assets.filter((a) => a.file !== file), asset] };
}
