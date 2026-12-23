// 채널 모양 (유쓰 요청 5/8, 2026-11-02): per channel, the look Logan's engine already takes from a storyboard — the diagram tone (his
// 톤앤매너: base · key · ink · page), how the video ends (talk · outro) and the MYIN logo — chosen when a video's voice is started and
// pinned to it with its version, so changing the 틀 later never touches a video already being made. The 업로드 채널 it is meant for is
// compared with the one the video goes up on. Fonts and the subtitle box are fixed in his engine; they join once it takes them.
import { z } from "zod";
import { WEB_SHORT_FORMATS, type WebShortFormat } from "../web-short-formats.ts";
import { formatOfWebScope, WEB_KIT_SCOPES, webKitScope, type ThemeValue } from "../web-short-theme.ts";
import { VIEW_BUNDLE } from "../myin-parts.ts";
import { plain } from "./sources.ts";
import { thumbLookSchema } from "./thumb-edit.ts";
import { THUMB_FRAMES } from "./thumb-style.ts";

/** 롱폼 기본 형식 on a channel card (영상의 모습, startLook): "" = 관점형. key · pulling are names from before 2026-12-22, kept so an old card still opens. */
export const LONGFORM_FORMATS = ["", "key", "pulling", "broll", "basic"] as const;
export const LONGFORM_LABEL: Record<(typeof LONGFORM_FORMATS)[number], string> = { "": "관점형", key: "키형 (예전 이름)", pulling: "관점형 (예전 이름: 풀링형)", broll: "관점 전달형", basic: "베마이 관점형" };

// 채널 카드 (다채널 설계 1단계, 2026-11-07, OS 문서 「다채널 콘텐츠 운영 설계」): the same list grew into the channel itself — what it is for
// (목적, which 목적 정본 it will read), its one-line concept, its own topic axis and the formats it runs. A project picks its channel; the
// first card is the 기본 채널, and every project made before channels belongs to it. Step 2: the channel's voice (a Fish Audio voice id;
// empty = the OS's own voice) — the render PC reads whatever voice the OS sends with the job, so no machine changes per channel.
const hex = z.string().regex(/^#[0-9A-Fa-f]{6}$/, "색은 #RRGGBB 로 적어 주세요");
export const channelToneSchema = z.object({ base: z.enum(["myin", "card"]), key: hex, ink: hex, page: hex }).strict();
export const CHANNEL_FORMATS = ["long", "short", "card", "threads"] as const;
export type ChannelFormat = (typeof CHANNEL_FORMATS)[number];
export const CHANNEL_FORMAT_LABEL: Record<ChannelFormat, string> = { long: "롱폼", short: "숏폼", card: "카드뉴스", threads: "스레드" };
export const CHANNEL_COLUMNS = ["myin", "edu", "none"] as const;
export type ChannelColumn = (typeof CHANNEL_COLUMNS)[number];
export const CHANNEL_COLUMN_LABEL: Record<ChannelColumn, string> = { myin: "마이인 아티클", edu: "브랜디에듀 아티클", none: "올리지 않음" };
export const channelStyleInput = z.object({
  id: z.string().uuid(), name: z.string().trim().min(1).max(30), channel: z.string().trim().max(60),
  tone: channelToneSchema.nullable(), ending: z.enum(["talk", "outro"]), logo: z.boolean(),
  purpose: z.string().trim().max(40).default(""), concept: z.string().trim().max(200).default(""), topics: z.string().trim().max(300).default(""),
  formats: z.array(z.enum(CHANNEL_FORMATS)).min(1, "운영 형식을 하나 이상 골라 주세요").max(CHANNEL_FORMATS.length).default([...CHANNEL_FORMATS]),
  voice: z.string().trim().max(64).regex(/^[A-Za-z0-9_-]*$/, "목소리 ID는 영문 · 숫자로 적어 주세요").default(""),
  // The YouTube channel (its id, from a connection) this channel's videos go up on; empty = matched by name, else the first.
  youtube: z.string().trim().max(64).regex(/^[A-Za-z0-9_-]*$/).default(""),
  // 대표 2026-12-14 (채널 셋을 똑같이): per channel, the 설명란 · 고정 댓글 틀 (empty on the 기본 채널 = the 마이인 틀 it always had),
  // where the SEO 칼럼 goes after the upload, and the thumbnail's 기본 틀 and accent colour.
  desc: z.string().max(3000).default(""), pinned: z.string().max(1000).default(""),
  column: z.enum(CHANNEL_COLUMNS).default("myin"),
  thumbFrame: z.enum(["", ...THUMB_FRAMES]).default("spec"), thumbAccent: z.union([hex, z.literal("")]).default(""),
  // 콜라주형 조립 설정 (대표 2026-12-17 2안): this channel's picture · 속마음 자리 · line colours · tone · letter limit; a video may change it.
  thumbLook: thumbLookSchema.optional(),
  // 채널별 롱폼 형식 (2026-12-14, 채널 정본 2절): a new longform on this channel starts in it; "" = 관점형.
  longform: z.enum(LONGFORM_FORMATS).default(""),
  // 채널별 주제 찾기 (2026-12-14): its 분류, a line each 「이름: 검색어, 검색어」 (parseDiscoverCategories); empty on the 기본 채널 = A~L.
  discover: z.string().max(1500).default(""),
  // 채널 정본 (대표 2026-12-17 「둘 다 진행」): the document this channel's AI reads as its 채널 정본, picked by id so it can be renamed.
  canonId: z.union([z.string().uuid(), z.literal("")]).default(""),
}).strict();
export type ChannelStyleInput = z.infer<typeof channelStyleInput>;
/** Cards saved before 2026-11-07 have no purpose · concept · topics · formats · voice: read them as empty and every format. */
type CardFields = "purpose" | "concept" | "topics" | "formats" | "voice" | "youtube" | "desc" | "pinned" | "column" | "thumbFrame" | "thumbAccent" | "longform" | "discover" | "canonId";
export interface ChannelStyle extends Omit<ChannelStyleInput, CardFields>, Partial<Pick<ChannelStyleInput, CardFields>> { version: number; updatedAt: string; by: string;
  /** 채널 스타일 보드: the channel's bundle per video format (kept apart from the card's version). */ kits?: Partial<Record<KitScope, ChannelKit>> }

// 채널 스타일 보드 1단계 (설계 v0.1 §3-2, 대표 2026-12-08): per channel and video format, the parts a person picked from the 창고 with a
// one-line note each, and the channel defaults. The draft is edited freely; 확정 copies it as the next version, and a video pins the
// confirmed version when its voice starts (like pinStyle), so a later change never reaches a video being made.
export const KIT_SCOPES = ["view", "lecture", "long", "broll", "short", ...WEB_KIT_SCOPES] as const;
export type KitScope = (typeof KIT_SCOPES)[number];
export const KIT_SCOPE_LABEL = { view: "관점형 롱폼", lecture: "강의형 롱폼", long: "그 밖의 롱폼", broll: "관점 전달형", short: "숏폼 (세로 큰 글자)",
  ...Object.fromEntries(WEB_KIT_SCOPES.map((scope) => [scope, `숏폼 · ${WEB_SHORT_FORMATS[formatOfWebScope(scope)!].name}`])) } as Record<KitScope, string>;
/** The format a run's bundle comes from; a web short's is its 숏폼 포맷 (that bundle keeps design values — `theme` — not parts). */
export const kitScopeOf = (run: { layout?: string | null; renderer?: string | null; shortFormat?: WebShortFormat | null }, pull: "view" | "lecture" | null): KitScope | null =>
  run.renderer === "web" ? webKitScope(run.shortFormat) : run.layout === "short" ? "short" : run.renderer === "broll" ? "broll" : pull ?? "long";
export const KIT_MOTION = { calm: "r5 기본보다 차분하게 (등장 0.45초 쪽)", r5: "r5 기본 (등장 0.30–0.45초, 튕김 없음)", brisk: "r5 안에서 빠르게 (등장 0.30초 쪽)" } as const;
const line = (max: number) => z.string().trim().max(max).default("");
export const kitDraftSchema = z.object({
  parts: z.array(z.object({ id: z.string().regex(/^(?:[SDTMXBA]\d{2}|lib_[a-z0-9_]{1,60})$/), note: line(120) }).strict()).max(40),
  defaults: z.object({ subtitle: line(120), motion: z.enum(["calm", "r5", "brisk"]).default("r5"), broll: line(120), music: line(120) }).strict(),
  /** A web short format's changed design values (lib/web-short-theme.ts: path → value); the other formats have none. */
  theme: z.record(z.string().max(80), z.union([z.number().finite(), z.string().regex(/^#[0-9A-Fa-f]{6}$/)])).refine((map) => Object.keys(map).length <= 60).optional(),
}).strict();
export type KitDraft = z.infer<typeof kitDraftSchema>;
export interface KitConfirmed extends KitDraft { version: number; at: string; by: string }
/** A fix said in words on the 고치기 panel, turned into a part number and a change (kept for 「같은 지적 두 번」). */
export interface KitFix { part: string; aspect: string; change: string; projectId: string; at: string; by: string; to?: ThemeValue }
/** 같은 지적 두 번 → 채널 묶음 기본값을 바꾸자는 제안: waits for the 대표 (admin) before the bundle changes. */
export interface KitProposal { id: string; part: string; aspect: string; change: string; count: number; at: string; state: "waiting" | "approved" | "dismissed"; decidedBy?: string; to?: ThemeValue }
export interface ChannelKit { draft: KitDraft; confirmed?: KitConfirmed; fixes?: KitFix[]; proposals?: KitProposal[] }
export const KIT_DEFAULTS: KitDraft["defaults"] = { subtitle: "", motion: "r5", broll: "", music: "" };
export const KIT_FIXES_KEPT = 60;
/** A channel's bundle for a format on the board; the 기본 채널 starts 관점형 from the starting bundle that was the 관점형 default (12-08). */
export const boardKit = (card: Pick<ChannelStyle, "kits">, scope: KitScope, isDefault: boolean): ChannelKit =>
  card.kits?.[scope] ?? { draft: { parts: isDefault && scope === "view" ? VIEW_BUNDLE.map((row) => ({ ...row })) : [], defaults: { ...KIT_DEFAULTS } } };
/** A fix's aspect (the AI picks one), so two notes about the same part and the same thing count as the same 지적. */
export const KIT_ASPECTS = ["크기", "색", "시간", "위치", "움직임", "글자", "그 밖"] as const;

/** A 「같은 지적」 means the same part and aspect from another video; the second makes a proposal unless one is waiting or was decided since. */
export function withFix(kit: ChannelKit, fix: KitFix, id: string): { kit: ChannelKit; proposal: KitProposal | null } {
  const fixes = [...(kit.fixes ?? []), fix].slice(-KIT_FIXES_KEPT);
  const same = fixes.filter((row) => row.part === fix.part && row.aspect === fix.aspect);
  const videos = new Set(same.map((row) => row.projectId)).size;
  const open = (kit.proposals ?? []).find((row) => row.part === fix.part && row.aspect === fix.aspect && row.state === "waiting");
  if (open) { const proposal = { ...open, count: same.length, change: fix.change, ...(fix.to !== undefined ? { to: fix.to } : {}) }; return { kit: { ...kit, fixes, proposals: (kit.proposals ?? []).map((row) => row.id === open.id ? proposal : row) }, proposal }; }
  const decided = (kit.proposals ?? []).filter((row) => row.part === fix.part && row.aspect === fix.aspect).at(-1);
  const since = decided ? same.filter((row) => row.at > decided.at) : same;
  if (videos < 2 || new Set(since.map((row) => row.projectId)).size < 2) return { kit: { ...kit, fixes }, proposal: null };
  const proposal: KitProposal = { id, part: fix.part, aspect: fix.aspect, change: fix.change, count: since.length, at: fix.at, state: "waiting", ...(fix.to !== undefined ? { to: fix.to } : {}) };
  return { kit: { ...kit, fixes, proposals: [...(kit.proposals ?? []), proposal].slice(-20) }, proposal };
}
/** 확정: the draft as the next version (a draft equal to the confirmed one keeps its version). */
export function confirmKit(kit: ChannelKit, by: string, at: string): ChannelKit {
  const same = kit.confirmed && JSON.stringify([kit.confirmed.parts, kit.confirmed.defaults, kit.confirmed.theme ?? {}]) === JSON.stringify([kit.draft.parts, kit.draft.defaults, kit.draft.theme ?? {}]);
  return same ? kit : { ...kit, confirmed: { ...structuredClone(kit.draft), version: (kit.confirmed?.version ?? 0) + 1, at, by } };
}
/**
 * 제안 승인: the part's note becomes the change (the part joins the bundle if missing) in the confirmed bundle, as its next version, and in
 * the draft — other unconfirmed draft edits stay a draft.
 */
export function approveProposal(kit: ChannelKit, proposalId: string, approve: boolean, by: string, at: string): ChannelKit {
  const proposal = (kit.proposals ?? []).find((row) => row.id === proposalId && row.state === "waiting");
  if (!proposal) return kit;
  const proposals = (kit.proposals ?? []).map((row) => row.id === proposalId ? { ...row, state: approve ? "approved" as const : "dismissed" as const, decidedBy: by, at } : row);
  if (!approve) return { ...kit, proposals };
  const note = proposal.change.slice(0, 120);
  const withNote = (parts: KitDraft["parts"]) => parts.some((row) => row.id === proposal.part) ? parts.map((row) => row.id === proposal.part ? { ...row, note } : row) : [...parts, { id: proposal.part, note }];
  const base = kit.confirmed ?? kit.draft;
  // a web short format's proposal is a value (`to`), not a note on a part
  const themed = (draft: KitDraft): Pick<KitDraft, "parts" | "theme"> => proposal.to !== undefined ? { parts: draft.parts, theme: { ...draft.theme, [proposal.part]: proposal.to } }
    : { parts: withNote(draft.parts), ...(draft.theme ? { theme: draft.theme } : {}) };
  return { ...kit, proposals, draft: { ...kit.draft, ...themed(kit.draft) },
    confirmed: { ...themed(base), defaults: structuredClone(base.defaults), version: (kit.confirmed?.version ?? 0) + 1, at, by } };
}
/** 「포맷 기본값에도」: a web short format's values into the draft; the 대표's also into the confirmed bundle as its next version (other draft edits stay a draft). */
export function withTheme(kit: ChannelKit, theme: NonNullable<KitDraft["theme"]>, confirm: { by: string; at: string } | null): ChannelKit {
  const put = (draft: KitDraft): KitDraft => ({ parts: draft.parts, defaults: draft.defaults, theme: { ...draft.theme, ...theme } });
  return { ...kit, draft: put(kit.draft), ...(confirm ? { confirmed: { ...put(structuredClone(kit.confirmed ?? kit.draft)), version: (kit.confirmed?.version ?? 0) + 1, ...confirm } } : {}) };
}
/** What a video keeps of its channel's bundle when its voice starts; null when the channel has not confirmed one for that format. */
export function pinKit(card: Pick<ChannelStyle, "id" | "name" | "kits"> | undefined, scope: KitScope | null) {
  const kit = scope ? card?.kits?.[scope]?.confirmed : undefined;
  return kit && scope ? { channel: card!.id, name: card!.name, scope, version: kit.version, parts: kit.parts, defaults: kit.defaults, ...(kit.theme ? { theme: kit.theme } : {}) } : null;
}
export type PinnedKit = NonNullable<ReturnType<typeof pinKit>>;
/** The pinned bundle as the storyboard card reads it (defaults named in words). */
export const kitForCard = (kit: PinnedKit) => ({ channel: kit.name, scopeLabel: KIT_SCOPE_LABEL[kit.scope], version: kit.version, parts: kit.parts,
  defaults: { 자막: kit.defaults.subtitle, 움직임: KIT_MOTION[kit.defaults.motion], "B-roll": kit.defaults.broll, 음악: kit.defaults.music, 강조색: "강조어에만 씁니다(문장 전체 · 배경에 쓰지 않음)" } });
/** What a video keeps of the style it was started with. */
export type PinnedStyle = Pick<ChannelStyle, "id" | "name" | "version" | "channel" | "tone" | "ending" | "logo">;

/** The formats a channel runs; a card from before formats runs them all. */
export const channelFormats = (style: Pick<ChannelStyle, "formats"> | null | undefined): ChannelFormat[] => style?.formats?.length ? style.formats : [...CHANNEL_FORMATS];
/** The format a project kind belongs to. */
export const formatOfKind = (kind: "live" | "anim" | "short" | "card"): ChannelFormat => kind === "short" || kind === "card" ? kind : "long";
/** A project's channel: the card it picked, else the 기본 채널 (the first card) — projects made before channels belong to it. */
export const channelOf = <T extends { id: string }>(styles: T[], id: string | null | undefined): T | undefined => styles.find(style => style.id === id) ?? styles[0];
/** The 기본 채널 holds every older project, so a save may not remove it or move another card above it. */
export const keepsDefault = (prev: Pick<ChannelStyle, "id">[], input: Pick<ChannelStyle, "id">[]) => !prev.length || input[0]?.id === prev[0].id;

/** The list saved: a card that changed gets the next version; an unchanged one keeps its version. */
export function nextStyles(prev: ChannelStyle[], input: ChannelStyleInput[], by: string, at: string): ChannelStyle[] {
  // plain: the database gives an object's keys back in its own order, which is not a change (thumbLook · tone).
  const look = (style: ChannelStyle | ChannelStyleInput) => plain([style.name, style.channel, style.tone, style.ending, style.logo,
    style.purpose ?? "", style.concept ?? "", style.topics ?? "", channelFormats(style), style.voice ?? "", style.youtube ?? "",
    style.desc ?? "", style.pinned ?? "", style.column ?? "myin", style.thumbFrame ?? "spec", style.thumbAccent ?? "", style.longform ?? "", style.discover ?? "", style.canonId ?? "", style.thumbLook ?? null]);
  return input.map((style) => {
    const before = prev.find((row) => row.id === style.id);
    // The board's bundles are saved by their own route; the card editor never sends them, so they carry over.
    return before && look(before) === look(style) ? before : { ...style, ...(before?.kits ? { kits: before.kits } : {}), version: (before?.version ?? 0) + 1, updatedAt: at, by };
  });
}

export const pinStyle = ({ id, name, version, channel, tone, ending, logo }: ChannelStyle): PinnedStyle => ({ id, name, version, channel, tone, ending, logo });
/** The 업로드 채널 differs from the one the style was made for (both named): told to the person, never decided for them. */
export const channelMismatch = (style: Pick<PinnedStyle, "channel"> | null | undefined, uploadChannel: string | null | undefined) =>
  Boolean(style?.channel && uploadChannel && style.channel.trim() !== uploadChannel.trim());

/** What an AI reads first for a channel that is not the 기본 채널: its card, then its channel 정본 (opened by doc_id) when there is one. */
export function channelBriefText(card: ChannelStyle, canon: { id: string; title: string } | null, longform = false, cover = "") {
  const head = [`## 이 영상의 채널 — 「${card.name}」 (먼저 읽기)`, `- 운영 형식: ${channelFormats(card).map(format => CHANNEL_FORMAT_LABEL[format]).join(" · ")}`];
  // 유튜브 롱폼 (정본 위계, 대표 2026-12-16): the channel 정본 holds the 입구 · 맺음의 권유 · 담당 only; the 원고 rules sit above it.
  if (longform) return [...head,
    canon ? `- 채널 정본: 「${canon.title}」 (doc_id: ${canon.id}) — 이 채널의 입구(주제 범위) · 맺음의 권유 · 담당 · 링크를 이 문서가 정합니다.` : "",
    "- 아래 「정본 위계」에서 채널 정본의 자리는 3번입니다. 원고의 말투 · 짜임은 채널 정본이 아니라 위계 1번 문서를 따르고, 마이인 진단 · 링크를 권할지는 채널 정본을 따릅니다.",
    // 대표 2026-12-16: who is in the thumbnail and how follows the 채널 정본's 「제목과 표지」 line, ahead of the packaging canon and the frame's 공통 블록.
    cover ? `- 썸네일 속 사람의 표현(얼굴 · 뒷모습)은 채널 정본의 이 줄을 따릅니다. 「[공통] 제목·썸네일」이나 아래 틀의 공통 블록이 다르게 말해도(「표정이 읽히게」 · 「얼굴이 보이는 실사 인물」) 그림 프롬프트의 사람은 이 줄대로 씁니다:\n  ${cover}` : "",
  ].filter(Boolean).join("\n");
  return [...head,
    canon ? `- 채널 정본: 「${canon.title}」 (doc_id: ${canon.id}) — 이 채널의 타겟 · 메시지 · 말투 · 행동 유도 · 링크 · 금지 표현은 이 문서를 따릅니다.` : "",
    `- 아래 작업 카드가 여는 정본들은 기본 채널(브랜디액션) 기준이에요. 구성 · 분량 · 제출 형식은 그대로 따르고${canon ? ", 내용이 채널 정본과 다르면 채널 정본이 이깁니다" : ""}. 브랜디액션의 말투 · 타겟은 가져오지 않고, 마이인 진단 · 마이인 링크 · 마이인 표현은 채널 정본이 쓰라고 할 때만 씁니다.`,
  ].filter(Boolean).join("\n");
}
