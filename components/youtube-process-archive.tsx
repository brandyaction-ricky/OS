"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ExternalLink, Images, ListChecks, Plus, SlidersHorizontal, Table2, X } from "lucide-react";
import { MoreMenu, useRows } from "./youtube-process-menu";
import { apiRequest, ApiRequestError } from "@/lib/api-client";
import { newThreadsReference, type ThreadsReferenceItem } from "@/lib/threads-reference";
import { instagramEmbed, threadsPicture } from "@/lib/instagram-embed";
import { parseYoutubeRef, stepHref } from "@/lib/youtube-process/project";
import { cardGrade, DEFAULT_GRADE_BOUNDS, GRADE_FILTERS, GRADES, gradePasses, stillCounting, versusUsual, type CardGrade, type Grade, type GradeBounds, type GradeFilter } from "@/lib/archive-grade";
import { cardPlace, categoryText, CATEGORIZE_MAX, editCategories, NO_PLACE, placeLabel, titleLabel, withSeen, type ArchiveChannel } from "@/lib/archive-category";
import { useSession } from "./session-provider";

/** One reference card: the document's header block (텔레그램 수집, 1단계) read back by the server. */
interface ArchiveCard {
  id: string; version: number; title: string; createdAt: string; link: string; platform: string; format: string; topic: string; room: string; who: string;
  at: string; channel: string; thumbnail: string; image: string; views: string; likes: string; mentions: number; state: string; note: string;
  followers?: string; avgViews?: string; avgLikes?: string; checkedAt?: string; comments?: string; reachNote?: string;
  /** 「채널 이름·카테고리」 a person chose, empty until then (lib/archive-category.ts) */
  label?: string;
}
interface ArchiveList { cards: ArchiveCard[]; topics: string[]; states: string[]; truncated: boolean; grades?: GradeBounds; channels?: ArchiveChannel[] }

const DEMO: ArchiveList = {
  topics: ["후킹·대본 구조", "썸네일·제목", "채널·계정 포맷", "영상 연출·편집", "AI 툴·자동화", "마케팅·세일즈 사례", "콘텐츠 주제 소재", "미분류"],
  states: ["새로 들어옴", "검토함", "주제 후보", "사용함", "보관"], truncated: false,
  cards: [
    { id: "demo-a1", version: 1, title: "첫 3초에 질문을 던지는 릴스", createdAt: "2026-11-16T07:12:00.000Z", link: "https://instagram.com/reel/DEMO1", platform: "Instagram", format: "숏폼",
      topic: "후킹·대본 구조", room: "인스타 아카이빙", who: "직원A", at: "2026-11-16T07:12:00.000Z", channel: "@demo.account", thumbnail: "", image: "", views: "", likes: "",
      mentions: 1, state: "새로 들어옴", note: "#후킹 첫 3초 질문 → 바로 답 안 줌. 우리 숏폼 도입에 써 보면 좋겠어요" },
    { id: "demo-a2", version: 1, title: "썸네일 글자 두 줄 비교", createdAt: "2026-11-15T03:00:00.000Z", link: "https://youtube.com/watch?v=DemoVideo01", platform: "YouTube", format: "롱폼",
      topic: "썸네일·제목", room: "썸네일 아카이빙", who: "직원B", at: "2026-11-15T03:00:00.000Z", channel: "데모 채널", thumbnail: "", image: "", views: "182000", likes: "4100", followers: "15000", avgViews: "21000",
      mentions: 0, state: "검토함", note: "큰 숫자 + 짧은 질문" },
    { id: "demo-a3", version: 1, title: "자막 자동 정렬 툴", createdAt: "2026-11-10T09:30:00.000Z", link: "https://example.com/tool", platform: "기타", format: "툴·기타",
      topic: "AI 툴·자동화", room: "AI방", who: "직원A", at: "2026-11-10T09:30:00.000Z", channel: "", thumbnail: "", image: "", views: "", likes: "", mentions: 0,
      state: "새로 들어옴", note: "편집 시간 줄일 수 있을지" },
    ...([["[마이인·공부 습관] 하루 10분 복습표", "12000", "새로 들어옴", "인스타 아카이빙"], ["[마이인·공부 습관] 아침에 외우면 남는 것", "340000", "새로 들어옴", "AI방"],
      ["[마이인·공부 습관] 필기 세 줄 요약", "56000", "검토함", "인스타 아카이빙"], ["[마이인·첫 출근] 첫날 물어보면 좋은 것 다섯 가지", "98000", "새로 들어옴", "인스타 아카이빙"],
      ["[마이인·첫 출근] 인사 메일 예시", "7400", "검토함", "AI방"]] as const).map(([title, views, state, room], i): ArchiveCard => ({ id: `demo-c${i}`, version: 1, title,
        createdAt: "2026-11-12T02:00:00.000Z", link: `https://example.com/card/${i}`, platform: "기타", format: "숏폼", topic: i % 2 ? "마케팅·세일즈 사례" : "콘텐츠 주제 소재", room, who: "직원B",
        at: "2026-11-12T02:00:00.000Z", channel: "@demo.account", thumbnail: "", image: "", views, likes: "", mentions: 0, state, note: "데모 카드" })),
  ],
  channels: [{ id: "demo-ch1", name: "데모 채널", categories: [] }, { id: "demo-ch2", name: "마이인", categories: [] }],
};
const ALL = "전체";
const HIDDEN = "보관";
const PERIODS = [["all", "전체 기간"], ["7", "지난 7일"], ["30", "지난 30일"]] as const;
const day = (iso: string) => iso ? new Date(iso).toLocaleString("ko-KR", { month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" }) : "";
const count = (value: string | number | null | undefined) => value && Number(value) ? Number(value).toLocaleString("ko-KR") : "";
// 성과 등급 (개발 요청 2026-12-10, 뷰트랩식): a badge with dots, Great 5 ~ Worst 1.
const SORTS = [["new", "최신 등록순"], ["views", "조회수"], ["likes", "좋아요"], ["perf", "성과도"], ["contrib", "기여도"]] as const;
type Sort = (typeof SORTS)[number][0];
const urlParam = (key: string) => typeof window === "undefined" ? "" : new URLSearchParams(window.location.search).get(key) ?? "";
const asFilter = (value: string): GradeFilter => (GRADE_FILTERS as readonly string[]).includes(value) ? value as GradeFilter : "전체";
const Badge = ({ label, grade }: { label: string; grade: Grade | null }) => grade
  ? <span className={`yp-arc-grade yp-arc-g${GRADES.indexOf(grade)}`} title={`${label} ${grade}`}><small>{label}</small> {grade} <i aria-hidden="true">{"●".repeat(GRADES.indexOf(grade) + 1)}</i></span>
  : null;
const BOUND_ROWS = [["perfViews", "성과도 (조회 ÷ 팔로워, 배)"], ["perfLikes", "성과도 (게시물 좋아요 ÷ 팔로워, 비율)"], ["contrib", "기여도 (÷ 계정 평균, 배)"]] as const;
interface Meeting { id: string; title: string; brand: string; status: string; startsAt: string | null }
interface PlanVideo { id: string; title: string; kind: string }
const DEMO_MEETINGS: Meeting[] = [{ id: "demo-m1", title: "주간 콘텐츠 회의", brand: "브랜디액션", status: "planned", startsAt: "2026-11-18T01:00:00.000Z" }];
const DEMO_VIDEOS: PlanVideo[] = [{ id: "demo-v1", title: "데모 영상", kind: "롱폼 애니메이션" }];
/** A card picked onto something: a meeting's 안건 (대표 2026-11-16) or a 기획안's 참고 영상 for its 썸네일 후보 (대표 2026-11-17). */
const PICKS = {
  meeting: { list: "/api/v1/content/archive?meetings=1", field: "meetingId", label: "붙일 회의", go: "붙이기", finding: "다가오는 회의를 찾는 중…",
    none: "예정된 회의가 없어요. 회의를 먼저 만들어 주세요." },
  video: { list: "/api/v1/content/archive?videos=1", field: "projectId", label: "넣을 영상", go: "넣기", finding: "기획안 단계 영상을 찾는 중…",
    none: "기획안 단계 영상이 없어요. 주제를 컨펌하면 기획안이 열려요." },
} as const;
interface Pickable { id: string; title: string; label: string }
const asMeeting = (meeting: Meeting): Pickable => ({ id: meeting.id, title: meeting.title,
  label: `${meeting.startsAt ? `${day(meeting.startsAt)} · ` : ""}${meeting.brand ? `${meeting.brand} · ` : ""}${meeting.title}${meeting.status === "active" ? " (진행 중)" : ""}` });
const asVideo = (video: PlanVideo): Pickable => ({ id: video.id, title: video.title, label: `${video.title}${video.kind ? ` · ${video.kind}` : ""}` });
/** A choice in the 카테고리 lists: 「채널 id|카테고리」, or out of every channel. */
const NONE = "none";
const REFERENCE_PLATFORM: Record<string, ThreadsReferenceItem["platform"]> = { Threads: "threads", Instagram: "instagram", YouTube: "youtube", TikTok: "tiktok" };
/** A login wall's 「Instagram」 is no title: the note's first line (or the link) names the card instead. */
const nameOf = (card: ArchiveCard) => card.title && card.title !== card.platform ? card.title : card.note.split("\n")[0] || card.link || "레퍼런스";

/**
 * 아카이브 (수정 요청 2026-11-13, 2단계): what the team drops in the Telegram archive rooms — links and pictures with a one-line note —
 * sorted into eight topic folders. Gallery first (picture, title, link, who · room · when on every card), a table as the second view.
 * 상태 and 주제 are the two things people change; moving a card to another folder is the answer the AI's guess yields to.
 */
export function YoutubeArchiveScreen() {
  const { accessToken, demo, profile } = useSession();
  const [list, setList] = useState<ArchiveList | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState("");
  const [view, setView] = useState<"gallery" | "table">("gallery");
  const [topic, setTopic] = useState(ALL);
  const [pick, setPick] = useState({ room: ALL, who: ALL, platform: ALL, format: ALL, state: ALL, ourChannel: ALL });
  const [period, setPeriod] = useState<(typeof PERIODS)[number][0]>("all");
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [query, setQuery] = useState("");
  // 성과도 · 기여도 · 정렬 (and 플랫폼) stay in the address, so a refresh or a shared link keeps them.
  const [perf, setPerf] = useState<GradeFilter>("전체");
  const [contrib, setContrib] = useState<GradeFilter>("전체");
  const [sort, setSort] = useState<Sort>("new");
  const [bounds, setBounds] = useState<GradeBounds | null>(null);
  const [reach, setReach] = useState("");
  // 채널별 카테고리 (개발 요청 2026-12-30): the chosen ones, cards picked to change together, and the list's own 추가 · 이름 바꾸기.
  const [cats, setCats] = useState<string[]>([]);
  const [picking, setPicking] = useState(false);
  const [picked, setPicked] = useState<string[]>([]);
  const [moveTo, setMoveTo] = useState("");
  const [names, setNames] = useState({ add: "", from: "", to: "" });
  const [note, setNote] = useState<{ at: "cards" | "list"; text: string; bad?: boolean } | null>(null);
  useEffect(() => {
    setPerf(asFilter(urlParam("perf"))); setContrib(asFilter(urlParam("contrib")));
    const sorted = urlParam("sort"); if (SORTS.some(([value]) => value === sorted)) setSort(sorted as Sort);
    const platform = urlParam("platform"); if (platform) setPick((now) => ({ ...now, platform }));
    const channel = urlParam("channel"); if (channel) { setPick((now) => ({ ...now, ourChannel: channel })); setCats(urlParam("category").split("|").filter(Boolean)); }
  }, []);
  useEffect(() => {
    const url = new URL(window.location.href);
    for (const [key, value, none] of [["perf", perf, "전체"], ["contrib", contrib, "전체"], ["sort", sort, "new"], ["platform", pick.platform, ALL],
      ["channel", pick.ourChannel, ALL], ["category", cats.join("|"), ""]] as const) {
      if (value === none) url.searchParams.delete(key); else url.searchParams.set(key, value);
    }
    if (url.href !== window.location.href) window.history.replaceState(window.history.state, "", url);
  }, [perf, contrib, sort, pick.platform, pick.ourChannel, cats]);
  const [sent, setSent] = useState<{ id: string; text: string; href: string } | null>(null);
  // 회의 안건으로 · 썸네일 참고로: what the card goes onto, picked on the card.
  const [pickFor, setPickFor] = useState<{ id: string; kind: keyof typeof PICKS; items: Pickable[] | null; chosen: string } | null>(null);
  // 새로 만들기 (대표 2026-12-08 「노션처럼」): 제목 · 본문 · 영상 링크, typed in a page that opens over the list.
  const pageDialog = useRef<HTMLDialogElement>(null);
  const [page, setPage] = useState({ title: "", body: "", link: "", topic: "" });
  const [pageError, setPageError] = useState("");
  const [made, setMade] = useState("");
  const load = useCallback(async () => {
    if (demo) { setList((now) => now ?? DEMO); return; }
    try { setList(await apiRequest<ArchiveList>("/api/v1/content/archive", { token: accessToken })); setError(""); }
    catch (reason) { setError(reason instanceof Error ? reason.message : "아카이브를 불러오지 못했어요."); }
  }, [accessToken, demo]);
  useEffect(() => { void load(); }, [load]);

  const change = async (card: ArchiveCard, patch: { state?: string; topic?: string }) => {
    setBusy(card.id); setError("");
    try {
      if (demo) setList((now) => now && { ...now, cards: now.cards.map((item) => item.id === card.id ? { ...item, ...patch, version: item.version + 1 } : item) });
      else { await apiRequest("/api/v1/content/archive", { method: "PATCH", token: accessToken, body: JSON.stringify({ id: card.id, version: card.version, ...patch }) }); await load(); }
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "바꾸지 못했어요.");
      if (reason instanceof ApiRequestError && reason.status === 409) await load();
    } finally { setBusy(""); }
  };

  // 3단계 (수정 요청 2026-11-13): a card goes on into the screens that use it; each way turns it 주제 후보.
  const send = async (card: ArchiveCard, way: "kept" | "short" | "threads") => {
    setBusy(card.id); setError(""); setSent(null);
    try {
      if (way === "kept") {
        const done = demo ? { existed: false } : await apiRequest<{ existed: boolean }>("/api/v1/content/archive", { method: "POST", token: accessToken, body: JSON.stringify({ id: card.id }) });
        setSent({ id: card.id, text: done.existed ? "이미 담아 둔 영상이에요. 주제 후보로 표시했어요." : "담아 둔 영상에 넣었어요.", href: "/content/projects?view=discover&platform=longform" });
        if (demo) await change(card, { state: "주제 후보" }); else await load();
        return;
      }
      if (way === "threads") {
        const item: ThreadsReferenceItem = { ...newThreadsReference(), url: card.link, title: nameOf(card).slice(0, 240), platform: REFERENCE_PLATFORM[card.platform] ?? "other",
          author: card.channel.slice(0, 240), readNote: `텔레그램 아카이브 · ${card.room} · ${card.who}${card.note ? `: ${card.note}` : ""}`.slice(0, 3000) };
        if (!demo) await apiRequest("/api/v1/content/automation/topics", { method: "POST", token: accessToken, body: JSON.stringify({ title: item.title, source: "reference",
          sourceRef: item.url, kind: "threads_reference", editorial_workflow: "threads_reference_v1", reference_items: [item], requestId: crypto.randomUUID() }) });
        setSent({ id: card.id, text: "내 스레드 글감(레퍼런스 수집)에 넣었어요. 나에게만 보여요.", href: "/automation/references" });
      }
      if (card.state !== "주제 후보") await change(card, { state: "주제 후보" });
      if (way === "short") window.location.assign(`/content/projects?view=discover&platform=${way}&link=${encodeURIComponent(card.link)}`);
    } catch (reason) { setError(reason instanceof Error ? reason.message : "보내지 못했어요."); }
    finally { setBusy(""); }
  };

  const openPick = async (card: ArchiveCard, kind: keyof typeof PICKS) => {
    setPickFor({ id: card.id, kind, items: null, chosen: "" }); setError(""); setSent(null);
    try {
      const items = kind === "meeting"
        ? (demo ? DEMO_MEETINGS : (await apiRequest<{ meetings: Meeting[] }>(PICKS.meeting.list, { token: accessToken })).meetings).map(asMeeting)
        : (demo ? DEMO_VIDEOS : (await apiRequest<{ videos: PlanVideo[] }>(PICKS.video.list, { token: accessToken })).videos).map(asVideo);
      setPickFor({ id: card.id, kind, items, chosen: items[0]?.id ?? "" });
    } catch (reason) { setPickFor(null); setError(reason instanceof Error ? reason.message : "목록을 불러오지 못했어요."); }
  };
  const attach = async (card: ArchiveCard) => {
    const kind = pickFor?.kind, item = pickFor?.items?.find((row) => row.id === pickFor.chosen);
    if (!kind || !item) return;
    setBusy(card.id); setError("");
    try {
      const done = demo ? { added: true } : await apiRequest<{ added: boolean }>("/api/v1/content/archive", { method: "POST", token: accessToken,
        body: JSON.stringify({ id: card.id, [PICKS[kind].field]: item.id }) });
      setSent(kind === "meeting" ? { id: card.id, text: done.added ? `「${item.title}」 안건 끝에 붙였어요.` : `「${item.title}」 안건에 이미 있어요.`, href: "" }
        : { id: card.id, href: stepHref(1, item.id), text: done.added ? `「${item.title}」 기획안 참고 영상에 넣었어요. 썸네일 후보를 만들 때 AI가 이 썸네일을 읽어요.`
          : `「${item.title}」 기획안에 이미 있는 영상이에요.` });
      setPickFor(null);
    } catch (reason) { setError(reason instanceof Error ? reason.message : "넣지 못했어요."); }
    finally { setBusy(""); }
  };

  const openPage = () => {
    setPage({ title: "", body: "", link: "", topic: topic === ALL ? "" : topic }); setPageError(""); setMade("");
    pageDialog.current?.showModal();
  };
  const savePage = async () => {
    setBusy("page"); setPageError("");
    try {
      if (demo) setList((now) => now && { ...now, cards: [{ ...DEMO.cards[2], id: `demo-${Date.now()}`, title: page.title.trim(), note: page.body.trim(), link: page.link.trim(),
        topic: page.topic, room: "직접 작성", who: "나", platform: page.link.trim() ? "기타" : "직접 작성", format: page.link.trim() ? "툴·기타" : "메모", at: new Date().toISOString() }, ...now.cards] });
      else { await apiRequest("/api/v1/content/archive", { method: "POST", token: accessToken, body: JSON.stringify(page) }); await load(); }
      setMade(`「${page.title.trim()}」 페이지를 만들었어요.`);
      pageDialog.current?.close();
    } catch (reason) { setPageError(reason instanceof Error ? reason.message : "만들지 못했어요."); }
    finally { setBusy(""); }
  };

  const channels = useMemo(() => withSeen(list?.channels ?? [], (list?.cards ?? []).flatMap((card) => [titleLabel(card.title), card.label ?? ""])), [list]);
  const cards = useMemo(() => (list?.cards ?? []).map((card) => ({ ...card, ...cardPlace(card.title, card.label ?? "", channels) })), [list, channels]);
  const edges = list?.grades ?? DEFAULT_GRADE_BOUNDS;
  const grades = useMemo(() => new Map(cards.map((card) => [card.id, cardGrade(card, edges)])), [cards, edges]);
  const gradeOf = (card: ArchiveCard) => grades.get(card.id) as CardGrade;
  const isAdmin = profile?.role === "admin";
  const saveBounds = async () => {
    if (!bounds) return;
    setBusy("grades"); setError("");
    try {
      if (!demo) await apiRequest("/api/v1/content/archive", { method: "PATCH", token: accessToken, body: JSON.stringify({ grades: bounds }) });
      setList((now) => now && { ...now, grades: bounds }); setBounds(null);
    } catch (reason) { setError(reason instanceof Error ? reason.message : "등급 기준을 저장하지 못했어요."); }
    finally { setBusy(""); }
  };
  const fillReach = async () => {
    setBusy("reach"); setError(""); setReach("유튜브 영상 카드의 수치를 읽는 중이에요…");
    try {
      const done = demo ? { videos: 0, filled: 0 } : await apiRequest<{ videos: number; filled: number }>("/api/v1/content/archive", { method: "POST", token: accessToken, body: JSON.stringify({ reach: "youtube" }) });
      setReach(`유튜브 영상 카드 ${done.videos}장 중 ${done.filled}장에 조회수 · 좋아요 · 구독자 수 · 채널 평균 조회수를 채웠어요.`);
      await load();
    } catch (reason) { setReach(""); setError(reason instanceof Error ? reason.message : "수치를 채우지 못했어요."); }
    finally { setBusy(""); }
  };
  const fillInstagram = async () => {
    setBusy("reach"); setError(""); setReach("인스타 카드의 수치를 읽는 중이에요… 최대 4분 걸려요.");
    try {
      const done = demo ? { cards: 0, filled: 0, noted: 0, stopped: "" } : await apiRequest<{ cards: number; filled: number; noted: number; stopped: string }>("/api/v1/content/archive", { method: "POST", token: accessToken, body: JSON.stringify({ reach: "instagram" }) });
      setReach(`인스타 카드 ${done.cards}장 중 ${done.filled}장에 수치를 채웠어요. ${done.noted}장은 못 가져온 이유를 적었어요.`
        + (done.stopped === "limit" ? " 인스타 호출 한도에 걸려 멈췄어요. 남은 카드는 내일 자동으로 이어서 채워요." : done.stopped === "time" ? " 시간이 다 돼 멈췄어요. 한 번 더 누르면 이어서 채워요." : ""));
      await load();
    } catch (reason) { setReach(""); setError(reason instanceof Error ? reason.message : "수치를 채우지 못했어요."); }
    finally { setBusy(""); }
  };
  const move = async (ids: string[], value: string) => {
    const cut = value.indexOf("|"), place = value === NONE ? null : { channel: value.slice(0, cut), category: value.slice(cut + 1) };
    const targets = cards.filter((card) => ids.includes(card.id));
    setBusy(targets.length === 1 ? targets[0].id : "cards"); setError(""); setNote(null);
    try {
      let failed: string[] = [];
      if (demo) { const label = place ? placeLabel(channels.find((row) => row.id === place.channel)?.name ?? "", place.category) : NO_PLACE;
        setList((now) => now && { ...now, cards: now.cards.map((card) => ids.includes(card.id) ? { ...card, label, version: card.version + 1 } : card) }); }
      else {
        ({ failed } = await apiRequest<{ failed: string[] }>("/api/v1/content/archive", { method: "PATCH", token: accessToken,
          body: JSON.stringify({ place, cards: targets.map(({ id, version }) => ({ id, version })) }) }));
        await load();
      }
      setPicked((now) => now.filter((id) => failed.includes(id) || !ids.includes(id)));
      const done = targets.length - failed.length;
      setNote({ at: "cards", bad: failed.length > 0, text: `${done ? `카드 ${done}장의 카테고리를 바꿨어요.` : ""}${failed.length
        ? ` ${failed.length}장은 그 사이 다른 사람이 바꿨거나 볼 수 없는 카드라 그대로예요. 목록을 새로 불러왔으니 다시 바꿔 주세요.` : ""}`.trim() });
    } catch (reason) { setNote({ at: "cards", bad: true, text: reason instanceof Error ? reason.message : "카테고리를 바꾸지 못했어요." }); }
    finally { setBusy(""); }
  };
  const channel = channels.find((row) => row.id === pick.ourChannel);
  const saveCategory = async (typed: string, from?: string) => {
    if (!channel) return;
    const name = categoryText(typed);
    setBusy("category"); setNote(null);
    try {
      if (demo) { const categories = editCategories(channel.categories, name, from);
        setList((now) => now && { ...now, channels: now.channels?.map((row) => row.id === channel.id ? { ...row, categories } : row) }); }
      else { await apiRequest("/api/v1/content/archive", { method: "PATCH", token: accessToken, body: JSON.stringify({ category: { channel: channel.id, name, from } }) }); await load(); }
      if (from) setCats((now) => now.map((value) => value === from ? name : value));
      setNames({ add: "", from: "", to: "" });
      setNote({ at: "list", text: from ? `「${from}」 이름을 바꿨어요. 새 이름: 「${name}」` : `「${name}」 카테고리를 추가했어요.` });
    } catch (reason) { setNote({ at: "list", bad: true, text: reason instanceof Error ? reason.message : "카테고리를 저장하지 못했어요." }); }
    finally { setBusy(""); }
  };
  const options = (key: keyof typeof pick) => [...new Set(cards.map((card) => card[key]).filter(Boolean))].sort();
  const filtered = Object.values(pick).filter((value) => value !== ALL).length + [period !== "all", perf !== GRADE_FILTERS[0], contrib !== GRADE_FILTERS[0]].filter(Boolean).length;
  const since = period === "all" ? 0 : Date.now() - Number(period) * 86_400_000;
  const words = query.trim().toLowerCase();
  // 「보관」 cards (a person's 보관, or a 잡담 photo the room hook kept as 보관, 2026-12-09) stay out until 상태 「보관」 is chosen.
  const inView = pick.state === HIDDEN ? cards : cards.filter((card) => card.state !== HIDDEN);
  const hidden = cards.length - cards.filter((card) => card.state !== HIDDEN).length;
  const inChannel = channel ? inView.filter((card) => card.ourChannel === channel.id) : [];
  const chips = (channel?.categories ?? []).map(({ name }) => ({ name, n: inChannel.filter((card) => card.category === name).length })).sort((a, b) => b.n - a.n);
  const onCats = cats.filter((name) => chips.some((chip) => chip.name === name));
  const shown = inView.filter((card) => (topic === ALL || card.topic === topic)
    && (!onCats.length || onCats.includes(card.category))
    && (Object.keys(pick) as (keyof typeof pick)[]).every((key) => pick[key] === ALL || card[key] === pick[key])
    && (!since || Date.parse(card.at || card.createdAt) >= since)
    && (!words || [card.title, card.note, card.channel, card.who, card.room, card.link, card.place].join(" ").toLowerCase().includes(words))
    && gradePasses(gradeOf(card).perf, perf) && gradePasses(gradeOf(card).contrib, contrib));
  // Highest first; a card with no number goes last.
  const sortKey = (card: ArchiveCard) => { const grade = gradeOf(card);
    return sort === "views" ? Number(card.views) || -1 : sort === "likes" ? Number(card.likes) || -1 : sort === "perf" ? grade.perfRatio ?? -1 : grade.contribRatio ?? -1; };
  if (sort !== "new") shown.sort((a, b) => sortKey(b) - sortKey(a));
  const { rows, more } = useRows(shown, 24);
  const chosen = shown.filter((card) => picked.includes(card.id));   // only what the filters still show is changed
  const gradeSelect = (label: string, value: GradeFilter, set: (next: GradeFilter) => void) => <label className="yp-arc-f"><span>{label}</span>
    <select className="yp-in" value={value} onChange={(event) => set(event.target.value as GradeFilter)}>{GRADE_FILTERS.map((option) => <option key={option}>{option}</option>)}</select></label>;
  const sortHead = (key: Sort, label: string) => <th aria-sort={sort === key ? "descending" : undefined}>
    <button type="button" className="yp-arc-sort" onClick={() => setSort(sort === key ? "new" : key)}>{label}{sort === key ? " ↓" : ""}</button></th>;
  const reaction = (card: ArchiveCard) => { const grade = gradeOf(card);
    return grade.value === null && !grade.perf && !grade.contrib ? <span className="yp-tag yp-arc-none" title={card.reachNote || undefined}>수치 없음{card.reachNote ? ` · ${card.reachNote}` : ""}</span>
      : <>{grade.value !== null ? <span className="yp-tag">{grade.basis} {count(grade.value)}</span> : null}<Badge label="성과도" grade={grade.perf} /><Badge label="기여도" grade={grade.contrib} />
        {grade.perf || grade.contrib ? <small className="yp-arc-basis">{grade.basis} 기준</small> : null}
        {Number(card.comments) > 0 ? <small className="yp-arc-basis">댓글 {count(Number(card.comments))}</small> : null}
        {stillCounting(card) ? <small className="yp-arc-basis" title="들어온 지 7일이 안 돼 수치가 아직 바뀌어요. 7일 차 값이 확정값이에요.">집계 중</small> : null}</>; };
  const select = (key: keyof typeof pick, label: string) => <label className="yp-arc-f"><span>{label}</span>
    <select className="yp-in" value={pick[key]} onChange={(event) => setPick((now) => ({ ...now, [key]: event.target.value }))}>
      <option value={ALL}>{ALL}</option>{options(key).map((value) => <option key={value}>{value}</option>)}</select></label>;
  const placeOptions = <>{channels.flatMap((row) => row.categories.map(({ name }) => <option key={`${row.id}|${name}`} value={`${row.id}|${name}`}>{row.name} · {name}</option>))}
    <option value={NONE}>채널 카테고리 없음</option></>;
  const noteLine = (at: "cards" | "list") => note?.at === at && note.text ? <span className={note.bad ? "yp-errline" : "yp-hint"} role={note.bad ? "alert" : "status"}>{note.text}</span> : null;
  const check = (card: ArchiveCard) => picking ? <label className="yp-cbx"><input type="checkbox" aria-label={`${nameOf(card)} 고르기`} checked={picked.includes(card.id)}
    onChange={(event) => setPicked((now) => event.target.checked ? [...now, card.id] : now.filter((id) => id !== card.id))} /> 고르기</label> : null;
  const controls = (card: (typeof cards)[number]) => <span className="yp-arc-acts">
    {channels.length ? <select className="yp-in yp-arc-place" aria-label="채널 카테고리" value={card.category ? `${card.ourChannel}|${card.category}` : NONE} disabled={busy === card.id || busy === "cards"}
      onChange={(event) => void move([card.id], event.target.value)}>{placeOptions}</select> : null}
    <select className="yp-in" aria-label="주제 폴더" value={card.topic} disabled={busy === card.id} onChange={(event) => void change(card, { topic: event.target.value })}>
      {(list?.topics ?? []).map((value) => <option key={value}>{value}</option>)}</select>
    <select className="yp-in" aria-label="상태" value={card.state} disabled={busy === card.id} onChange={(event) => void change(card, { state: event.target.value })}>
      {(list?.states ?? []).map((value) => <option key={value}>{value}</option>)}</select>
  </span>;
  const pickButton = (card: ArchiveCard, kind: keyof typeof PICKS, text: string) => {
    const open = pickFor?.id === card.id && pickFor.kind === kind;
    return <button type="button" disabled={busy === card.id} onClick={() => open ? setPickFor(null) : void openPick(card, kind)}>{text}</button>;
  };
  const ways = (card: ArchiveCard) => {
    const video = Boolean(parseYoutubeRef(card.link)) && card.format !== "채널", short = card.format === "숏폼";
    return <span className="yp-arc-links">
      {video ? <button type="button" className="yp-btn yp-sm" disabled={busy === card.id} onClick={() => void send(card, "kept")}>담아 둔 영상에 담기</button> : null}
      {short ? <button type="button" className="yp-btn yp-sm" disabled={busy === card.id} onClick={() => void send(card, "short")}>숏폼으로 시작</button> : null}
      {/* 광고 영상 경로 통일 (수정 요청 2026-12-15): an ad starts from the 숏폼's 「숏폼 쓰임: 광고」 chip, not from here. */}
      {card.link ? <a className="yp-btn yp-sm" href={card.link} target="_blank" rel="noreferrer"><ExternalLink size={12} aria-hidden="true" /> 원본</a> : null}
      <MoreMenu label={`${nameOf(card)} 더 보기`}>
        {/^https:\/\//.test(card.link) ? <button type="button" disabled={busy === card.id} onClick={() => void send(card, "threads")}>스레드 글감으로</button> : null}
        {video ? pickButton(card, "video", "썸네일 참고로") : null}
        {pickButton(card, "meeting", "회의 안건으로")}
        {demo ? null : <a href={`/knowledge?document=${encodeURIComponent(card.id)}`}>문서 열기</a>}
      </MoreMenu>
      {pickFor?.id === card.id ? <span className="yp-arc-meeting">{pickFor.items === null ? <span className="yp-hint" role="status">{PICKS[pickFor.kind].finding}</span>
        : !pickFor.items.length ? <span className="yp-hint">{PICKS[pickFor.kind].none}</span>
        : <><select className="yp-in" aria-label={PICKS[pickFor.kind].label} value={pickFor.chosen} onChange={(event) => setPickFor({ ...pickFor, chosen: event.target.value })}>
            {pickFor.items.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}</select>
          <button type="button" className="yp-btn yp-sm yp-pri" disabled={busy === card.id || !pickFor.chosen} onClick={() => void attach(card)}>{PICKS[pickFor.kind].go}</button></>}</span> : null}
      {sent?.id === card.id ? <span className="yp-hint" role="status">{sent.text}{sent.href ? <> <a href={sent.href}>열기</a></> : null}</span> : null}
    </span>;
  };
  // A picture first; an Instagram link with none shows Instagram's own embed (a reel's cover, an account's grid), uncovered on click.
  const picture = (card: ArchiveCard) => {
    const src = card.image || card.thumbnail, embed = src ? null : instagramEmbed(card.link);
    // eslint-disable-next-line @next/next/no-img-element -- the platform's own thumbnail or a short-lived signed address
    if (src) return <img className={`yp-arc-pic${card.platform === "YouTube" ? "" : " yp-arc-fit"}`} src={src} alt="" loading="lazy" referrerPolicy="no-referrer" />;
    if (embed) return <a className="yp-arc-pic yp-arc-embed" href={card.link} target="_blank" rel="noreferrer" aria-label={`${nameOf(card)} 원본 보기`}>
      <span className={`yp-arc-ig yp-arc-ig-${embed.kind}`}><iframe src={embed.src} title={`${card.platform} 미리보기`} loading="lazy" scrolling="no" tabIndex={-1} /></span></a>;
    const threads = threadsPicture(card.link);
    // A Threads picture that cannot be found hides itself, so the card shows its kind as before.
    // eslint-disable-next-line @next/next/no-img-element -- Threads' picture through our redirect (its own address expires)
    return <div className="yp-arc-pic yp-arc-nopic" aria-hidden="true">{card.platform} · {card.format}{threads ? <img className="yp-arc-th" src={threads} alt="" loading="lazy" referrerPolicy="no-referrer" onError={(event) => { event.currentTarget.hidden = true; }} /> : null}</div>;
  };

  return <div className="yp-arc">
    <p className="yp-hint">텔레그램 아카이브 방에 올린 링크와 사진이 모여요. 폴더는 AI가 고르고, 옮기면 그대로 남아요.</p>
    {error ? <p className="yp-errline" role="alert">{error}</p> : null}
    {made ? <p className="yp-hint" role="status">{made}</p> : null}
    {hidden > 0 && pick.state !== HIDDEN ? <p className="yp-hint">보관한 카드 {hidden}장은 빼고 보여요. 필터 › 상태에서 「보관」을 고르면 보여요.</p> : null}
    <div className="yp-arc-topics" role="group" aria-label="주제 폴더">
      {[ALL, ...(list?.topics ?? [])].map((value) => { const n = value === ALL ? inView.length : inView.filter((card) => card.topic === value).length;
        return <button key={value} type="button" className={`yp-arc-topic${topic === value ? " yp-on" : ""}`} aria-pressed={topic === value} onClick={() => setTopic(value)}>{value} <b>{n}</b></button>; })}
    </div>
    <div className="yp-arc-filters">
      <label className="yp-arc-q"><input className="yp-in" type="search" value={query} placeholder="제목 · 코멘트 · 채널 · 사람으로 찾기" aria-label="찾기" onChange={(event) => setQuery(event.target.value)} /></label>
      <button type="button" className="yp-btn" aria-expanded={filtersOpen} onClick={() => setFiltersOpen(!filtersOpen)}><SlidersHorizontal size={14} aria-hidden="true" /> 필터{filtered ? ` ${filtered}` : ""}</button>
      <select className="yp-in yp-w-auto" aria-label="정렬" value={sort} onChange={(event) => setSort(event.target.value as Sort)}>
        {SORTS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select>
      <div className="yp-seg2" role="group" aria-label="보기">
        <button type="button" className={view === "gallery" ? "yp-on" : ""} aria-pressed={view === "gallery"} onClick={() => setView("gallery")}><Images size={13} aria-hidden="true" /> 갤러리</button>
        <button type="button" className={view === "table" ? "yp-on" : ""} aria-pressed={view === "table"} onClick={() => setView("table")}><Table2 size={13} aria-hidden="true" /> 표</button>
      </div>
      {channels.length ? <button type="button" className="yp-btn" onClick={() => { setPicking(!picking); setPicked([]); setMoveTo(""); setNote(null); }}>
        <ListChecks size={14} aria-hidden="true" /> {picking ? "고르기 끝내기" : "여러 장 고르기"}</button> : null}
      <button type="button" className="yp-btn yp-pri" disabled={!list} onClick={openPage}><Plus size={14} aria-hidden="true" /> 새로 만들기</button>
    </div>
    {filtersOpen ? <div className="yp-arc-more">
      {channels.length ? <label className="yp-arc-f"><span>채널</span><select className="yp-in" value={pick.ourChannel}
        onChange={(event) => { setPick((now) => ({ ...now, ourChannel: event.target.value })); setCats([]); setNote(null); }}>
        <option value={ALL}>{ALL}</option>{channels.map((row) => <option key={row.id} value={row.id}>{row.name}</option>)}</select></label> : null}
      {select("room", "방")}{select("who", "올린 사람")}{select("platform", "플랫폼")}{select("format", "형식")}{select("state", "상태")}
      <label className="yp-arc-f"><span>기간</span><select className="yp-in" value={period} onChange={(event) => setPeriod(event.target.value as typeof period)}>
        {PERIODS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
      {gradeSelect("성과도", perf, setPerf)}{gradeSelect("기여도", contrib, setContrib)}
    </div> : null}
    {channel ? <>
      <div className="yp-arc-topics" role="group" aria-label={`${channel.name} 카테고리`}>
        <button type="button" className={`yp-arc-topic${onCats.length ? "" : " yp-on"}`} aria-pressed={!onCats.length} onClick={() => setCats([])}>{channel.name} 전체 <b>{inChannel.length}</b></button>
        {chips.map(({ name, n }) => { const on = onCats.includes(name);
          return <button key={name} type="button" className={`yp-arc-topic${on ? " yp-on" : ""}`} aria-pressed={on} onClick={() => setCats(on ? onCats.filter((value) => value !== name) : [...onCats, name])}>{name} <b>{n}</b></button>; })}
      </div>
      <details className="yp-arc-bounds yp-arc-cat">
        <summary>{channel.name} 카테고리 추가 · 이름 바꾸기</summary>
        <form className="yp-arc-links" onSubmit={(event) => { event.preventDefault(); void saveCategory(names.add); }}>
          <input className="yp-in" aria-label="새 카테고리 이름" placeholder="새 카테고리 이름" required maxLength={20} value={names.add} onChange={(event) => setNames({ ...names, add: event.target.value })} />
          <button className="yp-btn yp-sm" disabled={busy === "category"}>추가</button></form>
        {chips.length ? <form className="yp-arc-links" onSubmit={(event) => { event.preventDefault(); void saveCategory(names.to, names.from); }}>
          <select className="yp-in" aria-label="이름을 바꿀 카테고리" required value={names.from} onChange={(event) => setNames({ ...names, from: event.target.value, to: event.target.value })}>
            <option value="" disabled>이름을 바꿀 카테고리</option>{chips.map(({ name }) => <option key={name}>{name}</option>)}</select>
          <input className="yp-in" aria-label="바꿀 이름" placeholder="바꿀 이름" required maxLength={20} value={names.to} onChange={(event) => setNames({ ...names, to: event.target.value })} />
          <button className="yp-btn yp-sm" disabled={busy === "category"}>이름 바꾸기</button></form> : null}
        {noteLine("list") ?? <p className="yp-hint">이름을 바꾸면 그 안에 있던 카드도 새 이름으로 함께 바뀌어요.</p>}
      </details></> : null}
    {picking ? null : noteLine("cards")}
    <div className="yp-arc-list">
    {!list ? <p className="yp-hint" role="status">불러오는 중이에요…</p>
      : !shown.length ? <p className="yp-hint">{cards.length ? "조건에 맞는 카드가 없어요." : "아직 모인 링크가 없어요. 아카이브 방에 링크를 올리면 1분 안에 여기 나타나요."}</p>
      : view === "gallery" ? <><ul className="yp-arc-grid">{rows.map((card) => <li key={card.id} className="yp-arc-card">
        {picture(card)}
        <div className="yp-arc-body">
          {check(card)}
          <b className="yp-arc-title">{nameOf(card)}</b>
          <span className="yp-arc-meta">{card.who} · {card.room} · {day(card.at || card.createdAt)}</span>
          <span className="yp-arc-chips"><span className="yp-tag">{card.platform}</span><span className="yp-tag">{card.format}</span>
            {card.channel ? <span className="yp-tag">{card.channel}</span> : null}
            {card.mentions ? <span className="yp-tag yp-acc">추가 언급 {card.mentions}</span> : null}</span>
          <span className="yp-arc-chips">{reaction(card)}</span>
          {versusUsual(gradeOf(card).contribRatio) ? <span className="yp-arc-meta">{versusUsual(gradeOf(card).contribRatio)}</span> : null}
          {card.note ? <p className="yp-arc-note">{card.note}</p> : null}
          {controls(card)}{ways(card)}
        </div>
      </li>)}
      </ul>{more}</>
      : <div className="yp-arc-table"><table><thead><tr><th>제목</th><th>주제</th><th>카테고리</th><th>형식</th><th>플랫폼</th>{sortHead("views", "조회수")}{sortHead("likes", "좋아요")}<th>팔로워</th>
        {sortHead("perf", "성과도")}{sortHead("contrib", "기여도")}<th>올린 사람</th><th>방</th><th>게시일</th><th>상태</th><th>원본</th></tr></thead>
        <tbody>{rows.map((card) => { const grade = gradeOf(card);
          return <tr key={card.id}><td>{check(card)} {nameOf(card)}{card.mentions ? <small> · 추가 언급 {card.mentions}</small> : null}</td><td>{card.topic}</td><td>{card.place || "–"}</td><td>{card.format}</td>
          <td>{card.platform}</td><td>{count(card.views) || "–"}</td><td>{count(card.likes) || "–"}</td><td>{count(card.followers) || "–"}</td>
          <td>{grade.perf ? <Badge label={grade.basis} grade={grade.perf} /> : <small>수치 없음</small>}</td><td>{grade.contrib ? <Badge label={grade.basis} grade={grade.contrib} /> : <small>수치 없음</small>}</td>
          <td>{card.who}</td><td>{card.room}</td><td>{day(card.at || card.createdAt)}</td><td>{card.state}</td>
          <td>{card.link ? <a href={card.link} target="_blank" rel="noreferrer">열기</a> : "–"}</td></tr>; })}</tbody></table>{more}</div>}
    {picking ? <div className="yp-st-bar yp-arc-bulk" role="group" aria-label="고른 카드 카테고리 바꾸기">
      <b>{chosen.length}장 골랐어요</b>
      <button type="button" className="yp-btn yp-sm" onClick={() => setPicked([...new Set([...picked, ...rows.map((card) => card.id)])])}>지금 보이는 {rows.length}장 모두 고르기</button>
      <select className="yp-in" aria-label="옮길 카테고리" value={moveTo} onChange={(event) => setMoveTo(event.target.value)}><option value="" disabled>옮길 카테고리</option>{placeOptions}</select>
      <button type="button" className="yp-btn yp-sm yp-pri" disabled={busy === "cards" || !chosen.length || chosen.length > CATEGORIZE_MAX || !moveTo} onClick={() => void move(chosen.map((card) => card.id), moveTo)}>
        {busy === "cards" ? "바꾸는 중…" : "한 번에 바꾸기"}</button>
      {chosen.length > CATEGORIZE_MAX ? <span className="yp-errline" role="alert">한 번에 {CATEGORIZE_MAX}장까지 바꿀 수 있어요. 몇 장을 빼 주세요.</span> : noteLine("cards")}
    </div> : null}
    </div>
    {list?.truncated ? <p className="yp-hint">최근 2,000장까지 보여요.</p> : null}
    {list ? <details className="yp-arc-bounds">
      <summary>성과 등급은 어떻게 매기나요?</summary>
      <p className="yp-hint">성과도 = 조회수 ÷ 팔로워 수, 기여도 = 조회수 ÷ 그 계정 평균 조회수예요. 인스타 게시물은 좋아요로 계산하고, 7일 차 값이 확정값이에요(그 전엔 「집계 중」).</p>
      <table><thead><tr><th>기준</th>{GRADES.slice(1).map((grade) => <th key={grade}>{grade} 부터</th>)}</tr></thead>
        <tbody>{BOUND_ROWS.map(([key, label]) => <tr key={key}><td>{label}</td>{(bounds ?? edges)[key].map((value, i) => <td key={i}>{bounds
          ? <input className="yp-in" type="number" step="any" min="0" aria-label={`${label} ${GRADES[i + 1]} 경계`} value={value}
              onChange={(event) => setBounds({ ...bounds, [key]: bounds[key].map((old, j) => j === i ? Number(event.target.value) : old) })} />
          : value}</td>)}</tr>)}</tbody></table>
      {isAdmin ? <span className="yp-arc-links">
        {bounds ? <><button type="button" className="yp-btn yp-sm yp-pri" disabled={busy === "grades"} onClick={() => void saveBounds()}>기준 저장</button>
          <button type="button" className="yp-btn yp-sm" onClick={() => setBounds(null)}>취소</button></>
          : <button type="button" className="yp-btn yp-sm" onClick={() => setBounds(edges)}>기준 바꾸기</button>}
        <button type="button" className="yp-btn yp-sm" disabled={busy === "reach"} onClick={() => void fillReach()}>유튜브 수치 채우기</button>
        <button type="button" className="yp-btn yp-sm" disabled={busy === "reach"} onClick={() => void fillInstagram()}>인스타 수치 채우기</button>
        {reach ? <span className="yp-hint" role="status">{reach}</span> : null}</span> : null}
    </details> : null}
    <dialog ref={pageDialog} className="yp-modal yp-arc-page" aria-label="새 페이지" onClose={() => setPageError("")}>
      <div className="yp-modal-h"><span>새 페이지</span><span className="yp-sp" /><button type="button" className="yp-ib" aria-label="닫기" onClick={() => pageDialog.current?.close()}><X size={14} /></button></div>
      <div className="yp-modal-b">
        <input className="yp-arc-page-title" aria-label="제목" placeholder="제목 없음" maxLength={120} value={page.title} onChange={(event) => setPage((now) => ({ ...now, title: event.target.value }))} />
        <label className="yp-lbl">영상 링크<input className="yp-in" type="url" inputMode="url" placeholder="https://youtube.com/watch?v=… · 인스타 · 틱톡 · 스레드" value={page.link}
          onChange={(event) => setPage((now) => ({ ...now, link: event.target.value }))} /></label>
        <label className="yp-lbl">주제 폴더<select className="yp-in" value={page.topic} onChange={(event) => setPage((now) => ({ ...now, topic: event.target.value }))}>
          <option value="" disabled>폴더를 골라 주세요</option>{(list?.topics ?? []).map((value) => <option key={value}>{value}</option>)}</select></label>
        <label className="yp-lbl">본문<textarea className="yp-in" rows={10} maxLength={20_000} placeholder="왜 담았는지, 어디가 좋은지 자유롭게 써 주세요." value={page.body}
          onChange={(event) => setPage((now) => ({ ...now, body: event.target.value }))} /></label>
        {pageError ? <p className="yp-errline" role="alert">{pageError}</p> : null}
      </div>
      <div className="yp-modal-f"><button type="button" className="yp-btn" onClick={() => pageDialog.current?.close()}>취소</button>
        <button type="button" className="yp-btn yp-pri" disabled={busy === "page" || !page.title.trim() || !page.topic} onClick={() => void savePage()}>{busy === "page" ? "만드는 중…" : "만들기"}</button></div>
    </dialog>
  </div>;
}
