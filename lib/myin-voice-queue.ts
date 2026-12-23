// 대기 순서 (로건 요청 94ba5545, 2026-11-17; 영상 QA 4단계 2026-12-22): a render PC makes one thing at a time, so a video that waits says what
// the PC is on now, how many are ahead and about when it starts — at every step, not only the voice.
export interface VoiceQueue { pcOn: boolean; ahead: number; minutes: number; now: { title: string; stage: string; left: number } | null }

/** What a step's length depends on; `seconds` = the voice's length (made, or estimated from the 원고), `make` = the paragraphs to voice. */
export interface StepRun { stage: string | null; short?: boolean; renderer?: string | null; paragraphs: number; make?: number; seconds: number; fixes?: number; quick?: boolean }
// The first reading takes about 2.5 minutes a video minute; then the 쉼 점검 has about 15 caught sentences read again, longer in long paragraphs.
const REREAD_SENTENCES = 15;
const reread = (run: StepRun, sentences: number) => sentences * (0.15 + 0.045 * run.seconds / Math.max(1, run.paragraphs));
/** Full video, minutes a video minute (median of 26 days on the four render PCs, 2026-12-22). */
const FINAL_RATE: Record<string, number> = { broll: 1.2, basic: 0.3 };
/** 풀링 r16: the preview already draws the whole 1080p video, minutes a video minute; ④ then checks again and takes that file (tools/r16/r16.py). */
const R16_PREVIEW_RATE = 4;
/**
 * About how many minutes a render PC spends on a step, counted from what the last videos really took (2026-11-26 ~ 12-22): the step bar and
 * the queue read this one table. ponytail: 베마이's full-video rate and r16's are from one video each; count again when there are a few more.
 */
export function stepMinutes(run: StepRun): number {
  const minutes = run.seconds / 60;
  if (run.stage === "words_pending") return run.short ? 8
    : run.fixes ? Math.max(3, Math.ceil(reread(run, run.fixes)))
    : Math.max(3, Math.ceil((2.5 * minutes + reread(run, REREAD_SENTENCES)) * (run.make ?? run.paragraphs) / Math.max(1, run.paragraphs)));
  if (run.renderer === "r16" && run.stage === "clips_pending") return Math.max(3, Math.ceil(minutes * R16_PREVIEW_RATE));
  if (run.renderer === "r16" && run.stage === "final_pending") return 4;
  if (run.stage === "final_pending") return run.short ? 8 : Math.max(2, Math.ceil(minutes * (FINAL_RATE[run.renderer ?? ""] ?? 1) * (run.quick ? 0.45 : 1)));
  return { breath_pending: 5, cta_pending: 2, prep_pending: 3, clips_pending: run.short ? 5 : 3 }[run.stage ?? ""] ?? 5;
}

const DOING: Record<string, string> = { words_pending: "음성을 만드는", final_pending: "전체 영상을 만드는", prep_pending: "자료를 준비하는", clips_pending: "장면 그림을 만드는",
  cta_pending: "구독 대사를 만드는", breath_pending: "숨 자리를 고르는" };
const about = (minutes: number) => minutes >= 10 ? Math.round(minutes / 5) * 5 : minutes;
const clock = (at: number) => new Intl.DateTimeFormat("ko-KR", { hour: "numeric", minute: "2-digit", timeZone: "Asia/Seoul" }).format(new Date(at));
export function queueText(q: VoiceQueue, from = Date.now()) {
  if (!q.pcOn) return `영상 만드는 컴퓨터가 꺼져 있어요 · 켜지면 ${q.ahead ? `앞의 작업 ${q.ahead}건 다음에` : "바로"} 만들어요`;
  const now = q.now ? `영상 만드는 컴퓨터가 지금 ${q.now.title ? `「${q.now.title.length > 20 ? `${q.now.title.slice(0, 20).trimEnd()}…` : q.now.title}」 ` : "다른 "}${DOING[q.now.stage] ?? "작업을 하는"} 중(약 ${about(q.now.left)}분 남음)` : "";
  const ahead = q.ahead ? `앞에 ${q.ahead}건` : "";
  const start = q.minutes > 0 ? `약 ${about(q.minutes)}분 뒤(${clock(from + q.minutes * 60_000)}쯤) 시작` : "곧 시작";
  return [now, ahead, start].filter(Boolean).join(" · ");
}
