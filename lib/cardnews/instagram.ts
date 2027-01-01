// 내보내기 › 인스타에 바로 올리기 (요청 2027-01-01): the confirmed cards and their caption go up through Instagram's own API after a person
// looks at the post and approves it. Shared by the server, the screen and the demo store.
import type { PublishCheckpoint } from "../channel-publishing.ts";
import type { YpCards } from "../youtube-process/stages.ts";
import { toonUploads, type CardDraft } from "./formats.ts";
import { cardPublicationProgress } from "./cards.ts";

/** One try at a post, kept on the cards record: who approved it, to which account, and how far it got. practice = nothing leaves OS. */
export interface CardInstagramRun {
  id: string; episode: number; mode: "practice" | "live"; state: "running" | "failed" | "uncertain" | "done";
  at: string; by: string; sig: string; account: string; checkpoint: PublishCheckpoint; error?: string; permalink?: string;
}
export interface CardInstagramStatus { mode: "practice" | "live"; accounts: { ownerId: string; accountKey: string; name: string }[] }

/** What Instagram takes in one post (Meta 문서 2027-01-01): 2–20 pictures, 2,200 letters, 30 hashtags, 20 @. */
const LIMIT = { min: 2, max: 20, text: 2200, tags: 30, mentions: 20 };
/** The server stops at 5 minutes: a run still 「올리는 중」 after this was cut off. */
const RUN_MS = 10 * 60_000;

/** The caption as it goes up: the text, then the hashtags. */
export const cardPostText = (draft: Pick<CardDraft, "caption" | "hashtags">) =>
  [draft.caption.trim(), draft.hashtags.map(tag => `#${tag.replace(/^#/, "")}`).join(" ")].filter(Boolean).join("\n\n");

/** One post of the draft (웹툰형: one 화): which cards, the text, and why it cannot go up ("" = it can). */
export function cardPost(draft: Pick<CardDraft, "format" | "slides" | "caption" | "hashtags">, episode: number) {
  const range = toonUploads(draft)[episode - 1];
  if (!range) return null;
  const text = cardPostText(draft), count = range.to - range.from;
  const problem = count < LIMIT.min || count > LIMIT.max ? `인스타에는 한 번에 ${LIMIT.min}~${LIMIT.max}장을 올릴 수 있어요 (지금 ${count}장).`
    : [...text].length > LIMIT.text ? `캡션과 해시태그를 합쳐 ${LIMIT.text.toLocaleString("ko-KR")}자까지예요 (지금 ${[...text].length.toLocaleString("ko-KR")}자).`
    : (text.match(/#[^\s#]+/g)?.length ?? 0) > LIMIT.tags ? `해시태그는 ${LIMIT.tags}개까지예요.`
    : (text.match(/@[\w.]+/g)?.length ?? 0) > LIMIT.mentions ? `@로 부르는 계정은 ${LIMIT.mentions}개까지예요.` : "";
  return { ...range, text, problem };
}

/** The last try of a 화 as it stands now: one cut off midway says so, and whether the post may be up already. */
export function cardInstagramRun(cards: Pick<YpCards, "instagram">, episode: number, now: number): CardInstagramRun | null {
  const run = cards.instagram?.find(row => row.episode === episode);
  if (!run || run.state !== "running" || now - Date.parse(run.at) < RUN_MS) return run ?? null;
  return { ...run, state: run.checkpoint.container?.phase === "publishing" ? "uncertain" : "failed", error: "올리는 중에 멈췄어요." };
}

/** Why a 화 cannot be sent now, or "". absent: the person looked at Instagram and the post is not there. A practice never stands in a live post's way. */
export function cardInstagramBlocked(cards: YpCards, episode: number, mode: "practice" | "live", now: number, absent = false) {
  if (cardPublicationProgress(cards).posts.some(post => post.episode === episode)) return "이미 게시 주소가 있는 카드예요. 두 번 올리지 않아요.";
  const run = cardInstagramRun(cards, episode, now);
  if (run?.state === "running") return "지금 올리는 중이에요. 잠시 뒤 다시 불러와 주세요.";
  if (!run || run.mode !== "live" || mode !== "live") return run?.mode === "live" && run.state !== "failed" ? "실제로 올린 기록이 있는 카드예요." : "";
  if (run.state === "done") return "이미 올린 카드예요. 두 번 올리지 않아요.";
  return run.state === "uncertain" && !absent ? "올라갔는지 확인하지 못했어요. 인스타에서 먼저 확인해 주세요." : "";
}
