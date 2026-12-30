// 텔레그램 아카이브 (수정 요청 2026-11-13): the links and one-line notes the team drops in its archive rooms, kept as OS reference
// documents in 03_Content/레퍼런스/{주제 폴더}. The rooms stay as they are, so a link is sorted by its kind (형식) and its topic, not by
// the room it came from. Pure helpers here; the webhook does the reading and writing (lib/server/telegram-archive.ts).
import { createHash } from "node:crypto";
import { reactionLine } from "./archive-grade.ts";

/** Where a card came from: a Telegram room, or 「새로 만들기」 on the archive screen (2026-12-08). The same link is one card either way. */
export const ARCHIVE_SOURCES = ["telegram", "archive"] as const;
export const ARCHIVE_PAGE_ROOM = "직접 작성";
/** The eight topic folders (2026-11-13 decision); a person moving a card to another folder is the answer. */
export const ARCHIVE_TOPICS = ["후킹·대본 구조", "썸네일·제목", "채널·계정 포맷", "영상 연출·편집", "AI 툴·자동화", "마케팅·세일즈 사례", "콘텐츠 주제 소재", "미분류"] as const;
export type ArchiveTopic = (typeof ARCHIVE_TOPICS)[number];
export const ARCHIVE_STATES = ["새로 들어옴", "검토함", "주제 후보", "사용함", "보관"] as const;
/** 보관 cards stay out of the archive's first view (choose 상태 「보관」 to see them). */
export const ARCHIVE_HIDDEN_STATE = "보관";
/** A first-word tag decides the folder without asking the AI. */
const TAG_TOPIC: Record<string, ArchiveTopic> = { 후킹: "후킹·대본 구조", 썸네일: "썸네일·제목", 채널: "채널·계정 포맷", 연출: "영상 연출·편집",
  ai툴: "AI 툴·자동화", 마케팅: "마케팅·세일즈 사례", 주제: "콘텐츠 주제 소재" };
const TRACKING = /^(si|igsh|igshid|img_index|utm_[a-z]+|fbclid|gclid|feature|pp|ab_channel|s|xmt|xtok|slof|_r|_t|ref|ref_src|share_id|is_from_webapp|sender_device)$/i;

/** The archive rooms: a comma list of chat ids from the environment (they are internal identifiers, never in the code). */
export const archiveChats = (value: string | undefined) => new Set((value ?? "").split(",").map((id) => id.trim()).filter((id) => /^-?\d+$/.test(id)));

/** Every http(s) link in a message, without the punctuation a sentence leaves after it. */
export function messageLinks(text: string) {
  return [...new Set((text.match(/https?:\/\/[^\s<>"'「」]+/gi) ?? []).map((url) => url.replace(/[).,;!?…·、。」』]+$/u, "")))];
}

/** One link however it was shared: lower-case host without www, tracking tails dropped (?si=, img_index, utm_*), youtu.be and shorts kept apart. */
export function normalizeLink(raw: string) {
  let url: URL;
  try { url = new URL(raw); } catch { return raw.trim(); }
  url.hash = "";
  url.hostname = url.hostname.toLowerCase().replace(/^(www|m)\./, "");
  if (url.hostname === "youtu.be") { const id = url.pathname.slice(1); url = new URL(`https://youtube.com/watch?v=${id}`); }
  for (const key of [...url.searchParams.keys()]) if (TRACKING.test(key)) url.searchParams.delete(key);
  url.searchParams.sort();
  const text = url.toString().replace(/\?$/, "");
  return text.endsWith("/") && url.pathname !== "/" ? text.slice(0, -1) : text;
}
/** The key a link is found again by (a tag on its document). */
export const linkKey = (normalized: string) => `ref:${createHash("sha256").update(normalized).digest("hex").slice(0, 16)}`;
/** The video id of a normalized YouTube watch · Shorts · live link (youtu.be is already a watch link), or "". */
export function youtubeVideoId(normalized: string) {
  try {
    const url = new URL(normalized);
    const id = url.hostname === "youtube.com" ? (url.pathname === "/watch" ? url.searchParams.get("v") : url.pathname.match(/^\/(?:shorts|live)\/([^/]+)/)?.[1]) : null;
    return id && /^[\w-]{11}$/.test(id) ? id : "";
  } catch { return ""; }
}
/**
 * Every tag one source may already carry (2026-12-16 수정 요청): a YouTube video is one video whether it came as a watch, Shorts or
 * youtu.be link or with a start time, so it is found by its id and by the keys its earlier documents were tagged with.
 */
export function linkKeys(normalized: string) {
  const id = youtubeVideoId(normalized);
  return id ? [...new Set([`yt:${id}`, linkKey(`https://youtube.com/watch?v=${id}`), linkKey(`https://youtube.com/shorts/${id}`), linkKey(normalized)])] : [linkKey(normalized)];
}

export function platformOf(url: string) {
  const host = (() => { try { return new URL(url).hostname.replace(/^(www|m)\./, ""); } catch { return ""; } })();
  if (/(^|\.)youtube\.com$|^youtu\.be$/.test(host)) return "YouTube";
  if (/(^|\.)instagram\.com$/.test(host)) return "Instagram";
  if (/(^|\.)tiktok\.com$/.test(host)) return "TikTok";
  if (/(^|\.)threads\.(net|com)$/.test(host)) return "Threads";
  if (/(^|\.)(x|twitter)\.com$/.test(host)) return "X";
  return "기타";
}

/** 형식 from the link alone: reels, shorts and TikTok are 숏폼, a YouTube video 롱폼, a profile 채널, an image with no link 썸네일. */
export function formatOf(url: string | null) {
  if (!url) return "썸네일";
  const platform = platformOf(url), path = (() => { try { return new URL(url).pathname; } catch { return ""; } })();
  if (platform === "TikTok") return /\/video\//.test(path) ? "숏폼" : "채널";
  if (platform === "Instagram") return /^\/(reel|reels)\//.test(path) ? "숏폼" : /^\/(p|tv)\//.test(path) ? "게시물" : "채널";
  // a youtu.be short address is always one video (the hook normalizes it to /watch; the temporary collection kept it as posted)
  if (platform === "YouTube") return /^\/shorts\//.test(path) ? "숏폼" : /^\/watch/.test(path) || /^\/live\//.test(path) || /youtu\.be$/.test(new URL(url).hostname) ? "롱폼" : "채널";
  if (platform === "Threads") return "스레드";
  if (platform === "X") return "게시물";
  return "툴·기타";
}

/** The account a profile or post link belongs to (@name), when its address says so. */
export function handleOf(url: string) {
  try {
    const { pathname } = new URL(url), platform = platformOf(url), first = pathname.split("/").filter(Boolean)[0] ?? "";
    if (platform === "Instagram") return /^(p|reel|reels|tv|stories|explore)$/.test(first) || !first ? "" : `@${first}`;
    if (platform === "Threads" || platform === "TikTok" || platform === "YouTube") return first.startsWith("@") ? first : "";
    return "";
  } catch { return ""; }
}
/** What a login wall answers for every page (「Instagram」, its logo) says nothing about the link: such a title or picture is left out. */
export function usefulFact(platform: string, kind: "title" | "channel" | "thumbnail", value: string) {
  const text = value.trim();
  if (!text) return "";
  if (kind === "thumbnail") return /static\.cdninstagram\.com\/rsrc\.php|\/rsrc\.php\/|threads\.(net|com)\/.*logo|favicon/i.test(text) ? "" : text;
  return new RegExp(`^(log ?in|로그인)?[\\s•|·-]*(${platform}|instagram|threads|tiktok)([\\s•|·-]*(log ?in|로그인|make your day))?$`, "i").test(text) ? "" : text;
}

/** A first word such as #후킹 or #AI툴 (spaces and case ignored) names the folder. */
export function tagTopic(text: string): ArchiveTopic | null {
  const tag = text.trim().match(/^#([^\s#]+)/)?.[1]?.toLowerCase().replace(/\s+/g, "");
  return tag ? TAG_TOPIC[tag] ?? null : null;
}

/** 잡담 사진 (수정 요청 2026-12-09): a photo with no link and no first-word tag, from a room other than 썸네일 아카이빙, may be a chat capture.
 *  The AI that picks its folder also says 자료 or 잡담; 잡담 is kept as 「보관」, out of the first view. Links, tagged photos and the 썸네일
 *  room's photos are never asked. */
export const chatterCandidate = (input: { link: string | null; room: string; comment: string }) => !input.link && !/썸네일/.test(input.room) && !tagTopic(input.comment);

/** Account details in a note (아이디 · 비밀번호 · pw: …) are never stored: the whole note is replaced. */
export function safeComment(text: string) {
  return /(아이디|비번|비밀번호|패스워드|password|passwd|\bpw\b|\bid\b)\s*[:：=]|id\s*\/\s*pw/i.test(text) ? "(계정 정보 제외)" : text;
}

/** The note around the links: the message without them, its tag kept (it is part of what the person wrote). */
export const commentOf = (text: string, links: string[]) => links.reduce((rest, link) => rest.split(link).join(" "), text).replace(/[ \t]+/g, " ").replace(/\n{3,}/g, "\n\n").trim();

export interface ArchiveMention { at: string; room: string; who: string; comment: string; receipt: string }
export interface ArchiveCard {
  link: string | null; platform: string; format: string; topic: ArchiveTopic; title: string; channel: string; thumbnail: string;
  views: number | null; likes: number | null; image: string; first: ArchiveMention;
  /** a YouTube video's channel: subscribers and its average views (총 조회수 ÷ 영상 수), for the 성과 등급 */
  followers?: number | null; avgViews?: number | null;
  /** an Instagram post (2026-12-13): its comments, the account's average likes, and why no numbers came when none did */
  comments?: number | null; avgLikes?: number | null; reachNote?: string;
  /** set when the AI read a photo as 잡담: the card starts 「보관」 */
  chatter?: boolean;
}

const line = (key: string, value: string | number | null) => value === null || value === "" ? [] : [`${key}: ${String(value).replace(/\n/g, " ")}`];
const mentionLine = (m: ArchiveMention) => `- ${m.at.slice(0, 16).replace("T", " ")} · ${m.room} · ${m.who}${m.comment ? ` — ${m.comment.replace(/\n+/g, " ")}` : ""} (${m.receipt})`;

/** The reference document: a header block the archive screen reads (링크 · 플랫폼 · 형식 · 주제 · 방 · 올린 사람 · 상태 …), then the note. */
export function archiveDocument(card: ArchiveCard, source: (typeof ARCHIVE_SOURCES)[number] = "telegram") {
  const title = (card.title || card.first.comment.split("\n")[0] || `${card.platform} ${card.format}`).slice(0, 120);
  const header = ["---", `source: ${source}`, ...line("링크", card.link), ...line("플랫폼", card.platform), ...line("형식", card.format), ...line("주제", card.topic),
    ...line("방", card.first.room), ...line("올린 사람", card.first.who), ...line("올린 시각", card.first.at), ...line("채널", card.channel), ...line("썸네일", card.thumbnail),
    ...line("이미지", card.image), ...line("수집 시점 조회수", card.views), ...line("수집 시점 좋아요", card.likes),
    ...line("수집 시점 댓글", card.comments ?? null), ...line("팔로워 수", card.followers ?? null), ...line("계정 평균 조회수", card.avgViews ?? null),
    ...line("계정 평균 좋아요", card.avgLikes ?? null), ...line("반응 확인일", card.views !== null || card.likes !== null ? card.first.at.slice(0, 10) : null), ...line("수치 메모", card.reachNote || null),
    ...(card.chatter ? ["자동 정리: 잡담으로 보이는 사진이라 보관 (상태를 바꾸면 다시 보여요)", `상태: ${ARCHIVE_HIDDEN_STATE}`] : ["상태: 새로 들어옴"]), "---"];
  const body = [`# ${title}`, "", card.first.comment ? card.first.comment.split("\n").map((row) => `> ${row}`).join("\n") : "", "",
    card.link ? `[원본 열기](${card.link})` : "", "", "## 올린 기록", mentionLine(source === "telegram" ? card.first : { ...card.first, comment: "" })];
  return { title, content: [...header, "", ...body].filter((row, i, rows) => row !== "" || rows[i - 1] !== "").join("\n").trim() + "\n" };
}

/** Another mention of the same link joins its document (once per message), as 「추가 언급」. */
export function withMention(content: string, mention: ArchiveMention) {
  if (content.includes(`(${mention.receipt})`)) return null;
  const count = (content.match(/^- .* \(telegram:/gm) ?? []).length;
  const next = `${content.trimEnd()}\n${mentionLine(mention)}\n`;
  return /^추가 언급: \d+$/m.test(next) ? next.replace(/^추가 언급: \d+$/m, `추가 언급: ${count}`) : next.replace(/^상태: /m, `추가 언급: ${count}\n상태: `);
}

// ── 2단계 아카이브 화면 (수정 요청 2026-11-13): a reference document read back as a card, and the two things people change on it ──
const KEYS: Record<string, keyof ArchiveFields> = { 링크: "link", url: "link", link: "link", 플랫폼: "platform", platform: "platform", 형식: "format", format: "format",
  주제: "topic", 주제폴더: "topic", topic: "topic", 방: "room", room: "room", 올린사람: "who", 올린이: "who", author: "who", 올린시각: "at", at: "at", 시각: "at",
  // 매일 리서치 cards name the account in 「작성자: "@name"」 (219 of 225 Instagram cards, 12-15): read as the 채널 Business Discovery needs.
  채널: "channel", channel: "channel", 작성자: "channel", 썸네일: "thumbnail", thumbnail: "thumbnail", 이미지: "image", image: "image", 수집시점조회수: "views", views: "views",
  수집시점좋아요: "likes", likes: "likes", 추가언급: "mentions", 상태: "state", state: "state",
  // 성과 등급 (2026-12-10): the account's size and its own average, beside the card's numbers
  조회수: "views", 좋아요수: "likes", 팔로워수: "followers", 구독자수: "followers", followers: "followers", 계정평균조회수: "avgViews", 계정평균좋아요: "avgLikes",
  반응확인일: "checkedAt", 댓글수: "comments", 수집시점댓글: "comments", 수치메모: "reachNote",
  // 채널별 카테고리 (2026-12-30): 「채널 이름·카테고리」, or 「없음」 (lib/archive-category.ts)
  채널분류: "label",
  // the temporary collection (before the room hook, 2026-11-13): 분류 for 형식 and the day it was posted
  분류: "format", date: "at" };
export interface ArchiveFields { link: string; platform: string; format: string; topic: string; room: string; who: string; at: string; channel: string;
  thumbnail: string; image: string; views: string; likes: string; mentions: string; state: string; followers: string; avgViews: string; avgLikes: string; checkedAt: string; comments: string; reachNote: string; label: string }

/** The header block (key: value lines between ---), the quoted note and the 추가 언급 count; keys read with or without spaces. */
export function readArchive(content: string) {
  const fields = Object.fromEntries(Object.values(KEYS).map((key) => [key, ""])) as unknown as ArchiveFields;
  const head = content.match(/^---\n([\s\S]*?)\n---/);
  for (const row of (head?.[1] ?? "").split("\n")) {
    const at = row.indexOf(":");
    if (at < 1) continue;
    const key = KEYS[row.slice(0, at).replace(/\s+/g, "").toLowerCase()] ?? KEYS[row.slice(0, at).replace(/\s+/g, "")];
    if (key && !fields[key]) fields[key] = row.slice(at + 1).trim().replace(/^"(.*)"$/, "$1");
  }
  // The temporary collection wrote its note under 「## 코멘트」, a lower-case 플랫폼 and 「-」 for no link: read as the room hook writes them.
  const note = content.split("\n").filter((row) => row.startsWith(">")).map((row) => row.replace(/^>\s?/, "")).join("\n").trim()
    || (content.match(/(?:^|\n)## 코멘트\n([\s\S]*?)(?=\n## |\s*$)/)?.[1] ?? "").trim().replace(/^\(코멘트 없음\)$/, "");
  const link = /^https?:\/\//.test(fields.link) ? fields.link : "";
  // A card with its numbers only in a 「반응: 조회 267.4만 · 좋아요 4,432」 line reads them from there.
  const reaction = reactionLine(content);
  if (!fields.views && reaction.views) fields.views = String(reaction.views);
  if (!fields.likes && reaction.likes) fields.likes = String(reaction.likes);
  const known = link ? platformOf(link) : "";
  return { ...fields, link, note, platform: known || fields.platform, format: link ? formatOf(link) : fields.format || formatOf(null),
    state: fields.state || "새로 들어옴", topic: ARCHIVE_TOPICS.includes(fields.topic as ArchiveTopic) ? fields.topic : "미분류", mentions: Number(fields.mentions) || 0 };
}

/** A document title without the temporary collection's 「[레퍼런스]」 prefix. */
export const cardTitle = (title: unknown) => String(title ?? "").replace(/^\[레퍼런스\]\s*/, "");

/** A new 상태 or 주제: the header line changes and the change is written down with who made it. */
/** One header line set (changed in place, or added at the end of the block; a page typed without a block gets one). */
function withHeader(content: string, key: string, value: string) {
  const head = content.match(/^---\n[\s\S]*?\n---/)?.[0], row = `${key}: ${value}`;
  if (!head) return `---\n${row}\n---\n\n${content}`;
  const line = new RegExp(`^${key}\\s*:.*$`, "m");
  // functions, so a 「$」 in a value stays as written
  const next = line.test(head) ? head.replace(line, () => row) : head.replace(/\n---$/, () => `\n${row}\n---`);
  return content.replace(head, () => next);
}

/** 성과 등급 (2026-12-10): the numbers read for a card, as header lines with the day they were read. Empty ones stay as they were. */
export function withArchiveNumbers(content: string, numbers: { views?: number | null; likes?: number | null; followers?: number | null; avgViews?: number | null;
  comments?: number | null; avgLikes?: number | null }, day: string) {
  const keys = { views: "수집 시점 조회수", likes: "수집 시점 좋아요", comments: "수집 시점 댓글", followers: "팔로워 수", avgViews: "계정 평균 조회수", avgLikes: "계정 평균 좋아요" } as const;
  let next = content;
  for (const [field, key] of Object.entries(keys)) { const value = numbers[field as keyof typeof keys]; if (value) next = withHeader(next, key, String(value)); }
  // the day moves on even when the numbers did not (a recheck that changed nothing still counts as read)
  return Object.values(numbers).some(Boolean) ? withHeader(next, "반응 확인일", day) : content;
}

/** Why a card has no numbers (개인 계정 · 비공개 · 삭제 · 못 찾음), or the account name found for it. */
export const withArchiveHeader = (content: string, key: "수치 메모" | "채널", value: string) => withHeader(content, key, value);


export function withArchiveChange(content: string, change: { state?: string; topic?: string; label?: string }, who: string, at: string) {
  let next = content;
  const set = (key: string, value: string) => { next = withHeader(next, key, value); };
  const notes: string[] = [];
  if (change.state) { set("상태", change.state); notes.push(`상태 → ${change.state}`); }
  if (change.topic) { set("주제", change.topic); notes.push(`주제 → ${change.topic}`); }
  if (change.label) { set("채널 분류", change.label); notes.push(`채널 카테고리 → ${change.label}`); }
  if (!notes.length) return content;
  const log = `- ${at.slice(0, 16).replace("T", " ")} · ${who} · ${notes.join(" · ")}`;
  return /^## 바꾼 기록$/m.test(next) ? `${next.trimEnd()}\n${log}\n` : `${next.trimEnd()}\n\n## 바꾼 기록\n${log}\n`;
}
