// 대기 순서 (로건 요청 94ba5545, 2026-11-17; 영상 QA 4단계 2026-12-22): a render PC makes one thing at a time, so a video that waits says what
// the PC is on now, how many are ahead and about when it starts — at every step, not only the voice.
// ahead: every video that goes first on that PC, the one being made included. stuck: a PC that could take it is on and idle, and has not.
export interface VoiceQueue { pcOn: boolean; ahead: number; minutes: number; stuck?: boolean; /** a first voice waits for the PC with an earlier voice of the video (앞 음성 다시 쓰기) */ kept?: boolean; now: { title: string; stage: string; left: number; passed?: number } | null }

/** What a step's length depends on; `seconds` = the voice's length (made, or estimated from the 원고), `make` = the paragraphs to voice. */
export interface StepRun { stage: string | null; short?: boolean; renderer?: string | null; paragraphs: number; make?: number; seconds: number; fixes?: number; quick?: boolean; /** the 쉼 점검's second reading */ again?: boolean }
// The first reading takes about 2.5 minutes a video minute; then the 쉼 점검 has about 15 caught sentences read again, longer in long paragraphs.
const REREAD_SENTENCES = 15;
const firstReading = (run: StepRun) => 2.5 * run.seconds / 60;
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
    : Math.max(3, Math.ceil((firstReading(run) + reread(run, REREAD_SENTENCES)) * (run.make ?? run.paragraphs) / Math.max(1, run.paragraphs)));
  if (run.renderer === "r16" && run.stage === "clips_pending") return Math.max(3, Math.ceil(minutes * R16_PREVIEW_RATE));
  if (run.renderer === "r16" && run.stage === "final_pending") return 4;
  if (run.stage === "final_pending") return run.short ? 8 : Math.max(2, Math.ceil(minutes * (FINAL_RATE[run.renderer ?? ""] ?? 1) * (run.quick ? 0.45 : 1)));
  // 베마이 draws from pictures it already has: ready in half a minute, the preview in 1–2 (12-22 ~ 12-29).
  if (run.renderer === "basic" && (run.stage === "prep_pending" || run.stage === "clips_pending")) return run.stage === "prep_pending" ? 1 : 2;
  return { breath_pending: 5, cta_pending: 2, prep_pending: 3, clips_pending: run.short ? 5 : 3 }[run.stage ?? ""] ?? 5;
}

/**
 * 남은 시간 (요청 2026-12-29): minutes surely still to come after the part being done now. A first reading is half paragraphs, half checks
 * (seven longforms of 12-22 ~ 12-28: 11~16 minutes read, 9~14 checked), then the caught sentences are read again.
 */
function restAfter(run: StepRun, typical: number, doing?: string) {
  if (run.stage !== "words_pending") return doing === "drawing" ? Math.min(2, typical * 0.2) : 0;
  if (run.fixes || run.again) return doing === "voice fix" ? 2 : 0;
  if (run.short) return doing === "narration" ? typical / 2 : 0;
  const read = firstReading(run), again = reread(run, REREAD_SENTENCES);
  return typical * ((doing === "narration" ? read / 2 : 0) + again) / (read + again);
}
/** The counted part at its own pace with what comes after it; with nothing counted, the usual time less what has passed, never less than what is surely still to come. */
export function minutesLeft(run: StepRun, typical: number, passed: number, job?: { step: string; left?: number } | null) {
  const rest = restAfter(run, typical, job?.step);
  return Math.max(1, Math.ceil(job?.left !== undefined ? job.left + rest : Math.max(typical - passed, rest)));
}

/**
 * Which render PC gets to a waiting video first: how many videos go before it there and in how many minutes it starts. Each video ahead goes
 * to the PC that can take it and is free soonest, as the PCs themselves pick. null = no PC that can take it.
 */
export function placeInLine(pcs: { name: string; busy: boolean; left: number }[], before: { on: string[]; minutes: number }[], mine: string[]) {
  const line = new Map(pcs.map((pc) => [pc.name, { ahead: pc.busy ? 1 : 0, minutes: pc.left }]));
  const first = (on: string[]) => on.flatMap((name) => { const at = line.get(name); return at ? [{ name, ...at }] : []; }).sort((a, b) => a.minutes - b.minutes)[0] ?? null;
  for (const item of before) { const at = first(item.on); if (at) line.set(at.name, { ahead: at.ahead + 1, minutes: at.minutes + item.minutes }); }
  return first(mine);
}

const STAGE_NAME: Record<string, string> = { words_pending: "음성", final_pending: "전체 영상", prep_pending: "자료 준비", clips_pending: "미리보기", cta_pending: "구독 대사", breath_pending: "숨 자리" };
const DOING: Record<string, string> = { words_pending: "음성을 만드는", final_pending: "전체 영상을 만드는", prep_pending: "자료를 준비하는", clips_pending: "장면 그림을 만드는",
  cta_pending: "구독 대사를 만드는", breath_pending: "숨 자리를 고르는" };
const about = (minutes: number) => minutes >= 10 ? Math.round(minutes / 5) * 5 : minutes;
const clock = (at: number) => new Intl.DateTimeFormat("ko-KR", { hour: "numeric", minute: "2-digit", timeZone: "Asia/Seoul" }).format(new Date(at));
export function queueText(q: VoiceQueue, from = Date.now()) {
  if (!q.pcOn) return `영상 만드는 컴퓨터가 꺼져 있어요 · 켜지면 ${q.ahead ? `앞의 작업 ${q.ahead}건 다음에` : "바로"} 만들어요`;
  const now = q.now ? `영상 만드는 컴퓨터가 지금 ${q.now.title ? `「${q.now.title.length > 20 ? `${q.now.title.slice(0, 20).trimEnd()}…` : q.now.title}」 ` : "다른 "}${DOING[q.now.stage] ?? "작업을 하는"} 중(약 ${about(q.now.left)}분 남음)` : "";
  const ahead = q.ahead ? `앞에 ${q.ahead}건` : "";
  if (q.stuck) return "영상 만드는 컴퓨터가 켜져 있는데 아직 가져가지 않았어요";
  const start = q.minutes > 0 ? `약 ${about(q.minutes)}분 뒤(${clock(from + q.minutes * 60_000)}쯤) 시작` : "곧 시작";
  return [now, ahead, start].filter(Boolean).join(" · ");
}

// ── 「지금 단계」 카드: 진행률 · 남은 시간 · 단계별 시간 (요청 2026-12-29) ──
/** What of the step at work is really finished, as its computer counted it: the bar and the % come from this only, never from the time. */
export interface StepCount { unit: string; done: number; total: number }
/** The staff AI's storyboard, minutes from taken to handed in (medians of the longforms of 2026-12-13 ~ 12-29); a fix 2–9. */
const STORY: Record<string, number> = { r16: 7, broll: 11, basic: 5, web: 2 };
export const storyboardMinutes = (run: { renderer?: string | null; storyboard?: unknown }) => run.storyboard ? 5 : STORY[run.renderer ?? ""] ?? 8;
/** Minutes a storyboard usually waits before an AI takes it (the same videos' median). */
const PICKUP = 7;
const span = (minutes: number) => minutes >= 60 ? `${Math.floor(minutes / 60)}시간${minutes % 60 ? ` ${minutes % 60}분` : ""}` : `${minutes}분`;
export const countText = (c: StepCount) => c.unit === "초" ? `영상 ${c.total}초 중 ${c.done}초 그림` : `${c.total}${c.unit} 중 ${c.done}${c.unit} 완료`;
export const percentOf = (c: StepCount) => Math.floor(100 * c.done / c.total);

export interface MakeFacts {
  /** 1~5, as the card counts them; `turn`: work (a computer or an AI has it or will take it), person, stopped, finished. */
  stepNo: number; turn: "work" | "person" | "stopped" | "finished"; run: StepRun; storyboard: boolean;
  /** The step waits for its computer; minutes it has waited, or been worked on. */
  waiting: boolean; waited: number; passed: number | null;
  /** The step's usual minutes and, once at work, what is left of it. */
  typical: number | null; left: number | null; queue: VoiceQueue | null; count: StepCount | null; doing: string | null;
  /** Real seconds of the finished steps, by stage (run.took). */
  took: Record<string, number>;
  /** Minutes an AI has been at the storyboard; null = none took it yet. */
  story: number | null; who: string; maker: string;
}
export interface MakeRow { n: number; label: string; state: "done" | "now" | "next"; note: string }
export interface MakeView { title: string; due: string; line: string; count: StepCount | null; late: boolean; rows: MakeRow[] }

const STEPS = ["음성 · 받아쓰기 · 자막", "장면 기획표", "미리보기", "자료 준비", "전체 영상"];
/** The stages whose real time is a step's; step 3 counts once its preview is out. */
const TOOK: string[][] = [["words_pending"], ["storyboard"], ["clips_pending", "prep_pending"], ["prep_again", "cta_pending"], ["final_pending"]];
const TITLE: Record<string, string> = { voice_pending: "음성 만드는 중", breath_pending: "숨 자리 고르는 중", words_pending: "음성 만드는 중", cta_pending: "구독 대사 만드는 중", clips_pending: "미리보기 만드는 중", final_pending: "전체 영상 만드는 중" };
/** What the computer is on when there is nothing to count. */
const PART: Record<string, string> = { "voice check": "문단을 다 읽고 발음 · 쉼을 확인하는 중", "voice fix": "어색하게 쉰 문장을 다시 읽는 중", "voice cut": "롱폼 음성을 자르는 중", upload: "만든 것을 올리는 중", download: "자료를 받는 중", mixing: "소리를 입히는 중" };

export function makeView(f: MakeFacts, from = Date.now()): MakeView {
  const minutes = (stage: string) => stepMinutes({ ...f.run, stage }), story = storyboardMinutes({ renderer: f.run.renderer, storyboard: f.storyboard });
  const preview = minutes("prep_pending") + minutes("clips_pending"), stage = f.run.stage ?? "";
  // A voice back in line for its 쉼 점검 has only those sentences left.
  const typical = f.waiting && f.run.again ? Math.max(3, Math.ceil(reread(f.run, REREAD_SENTENCES))) : f.typical ?? minutes(stage);
  const at = (left: number) => `${clock(from + left * 60_000)}쯤`;
  const usual = [typical, story, preview, minutes("prep_pending"), minutes("final_pending")];
  if (f.stepNo !== 1) usual[0] = minutes("words_pending");
  // Minutes to this step's end; unknown while no computer can take it.
  const drafts = f.stepNo === 3 && stage === "prep_pending" ? minutes("clips_pending") : f.stepNo === 3 && stage === "words_pending" ? preview : 0;
  const known = f.turn === "work" && !(f.waiting && (!f.queue || f.queue.stuck || !f.queue.pcOn));
  const end = !known ? null : f.stepNo === 2 ? (f.story === null ? PICKUP + story : Math.max(1, story - f.story))
    : (f.waiting ? f.queue!.minutes + typical : f.left ?? Math.max(1, typical - (f.passed ?? 0))) + drafts;
  const due = end === null ? "" : f.stepNo <= 3 ? `미리보기 예상 ${clock(from + (end + (f.stepNo === 1 ? PICKUP + story : 0) + (f.stepNo < 3 ? preview : 0)) * 60_000)}`
    : f.stepNo === 5 ? `완성 예상 ${clock(from + end * 60_000)}` : "";

  const percent = f.count && !f.waiting ? ` · ${percentOf(f.count)}%` : "";
  const q = f.queue, title = f.waiting
    ? `${q ? "" : `${f.maker} `}차례를 기다리는 중${!q ? "" : !q.pcOn ? " · 영상 만드는 컴퓨터가 꺼져 있어요" : q.ahead ? ` · 앞에 ${q.ahead}건` : q.stuck ? " · 아직 가져가지 않았어요" : " · 곧 시작해요"}`
    : `${f.stepNo}/5 ${stage === "prep_pending" ? (f.stepNo === 4 ? "자료 준비하는 중" : "미리보기 준비 · 점검하는 중") : stage === "words_pending" && f.run.again ? "어색하게 쉰 문장 다시 읽는 중" : stage === "words_pending" && f.run.fixes ? "고친 문장 다시 만드는 중" : TITLE[stage] ?? "만드는 중"}${percent}`;
  const name = q?.now?.title ? `「${q.now.title.length > 24 ? `${q.now.title.slice(0, 24).trimEnd()}…` : q.now.title}」` : "다른 작업";
  const line = f.turn !== "work" || f.stepNo === 2 ? ""
    : f.waiting ? (!q ? `${f.maker}가 켜져 있으면 가져가요` : !q.pcOn ? queueText(q, from) : q.stuck ? "컴퓨터는 켜져 있어요. 5분이 넘어도 그대로면 개발 담당에게 알려 주세요"
      : q.now ? `지금 만드는 영상: ${name} ${STAGE_NAME[q.now.stage] ?? ""}${q.now.passed === undefined ? "" : ` · ${span(q.now.passed)}째`} · ${at(q.minutes)} 우리 차례${q.kept ? " · 앞에 만든 음성을 다시 쓰려고 그 컴퓨터를 기다려요" : ""}` : "영상 만드는 컴퓨터가 1분 안에 가져가요")
    : [f.count ? countText(f.count) : f.doing ? PART[f.doing] : "", f.passed === null ? "" : `${span(f.passed)}째`, end === null ? "" : `${span(end)}쯤 남았어요`].filter(Boolean).join(" · ");

  const checks = f.who === "담당자" ? "담당자가 확인" : `${f.who} 님이 확인`;
  const rows = STEPS.map((label, i): MakeRow => {
    const n = i + 1, spent = TOOK[i].filter((key) => f.took[key] !== undefined), real = spent.includes(TOOK[i][0]) ? Math.max(1, Math.round(spent.reduce((sum, key) => sum + f.took[key], 0) / 60)) : null;
    if (n < f.stepNo || f.turn === "finished") return { n, label, state: "done", note: real === null ? "끝남" : `${span(real)} 걸렸어요` };
    if (n > f.stepNo) return { n, label, state: "next", note: `약 ${span(usual[i])}${n === 3 ? ` · 나오면 ${checks}` : ""}` };
    const note = f.turn === "stopped" ? "멈춤" : f.turn === "person" ? `${real === null ? "" : `${span(real)} 걸렸어요 · `}${f.who === "담당자" ? "담당자" : `${f.who} 님`} 차례예요`
      : n === 2 ? (f.story === null ? "AI가 가져가기를 기다리는 중" : `${span(f.story)}째 · ${at(end!)} 끝`)
      : f.waiting ? `${span(f.waited)}째 대기 · 시작하면 약 ${span(typical + drafts)}`
      : [f.count ? `${f.count.done}/${f.count.total}${f.count.unit}` : f.passed === null ? "" : `${span(f.passed)}째`, end === null ? "" : `${at(end)} 끝`].filter(Boolean).join(" · ");
    return { n, label, state: "now", note };
  });
  const late = f.turn === "work" && !f.waiting && f.stepNo !== 2 && f.passed !== null && f.left !== null && f.passed + f.left > typical * 1.2 + 2;
  return { title, due, line, count: f.waiting || f.turn !== "work" ? null : f.count, late, rows };
}
