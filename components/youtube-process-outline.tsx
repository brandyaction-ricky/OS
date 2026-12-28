"use client";
import { CanonRail } from "./canon-rail";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { apiRequest } from "@/lib/api-client";
import { Clock, Eye, Headphones, Info, List, Lock, MessageSquare, Sparkles } from "lucide-react";
import { actingLines, actingMissing, chapterMissing, myinCleanScript, skippedLines, skippedMissing } from "@/lib/myin-script";
import { pairWords, thumbWords, wordsNotIn } from "@/lib/youtube-page-places";
import { projectName } from "@/lib/youtube-process/project";
import { lengthEstimate, minSec, PLAN_FIELD, outlineMissing, paragraphTimes, quoteFromSelection, runtimeError, scriptChars, scriptKey, shotLine, shotList, SPEC_OPTIONS, specOption, ypFormat, ypPace, ypPullStyle, ypScriptLocked, KEY_FORMS, keyFormOf, purposeClash, ypPurpose, ypPurposeNow, ypR16, ypViewFamily, type ShotKind, type YpOutline, type YpScriptNote } from "@/lib/youtube-process/stages";
import { checkScriptBody, scriptTooShort } from "@/lib/youtube-script-check";
import { checkScriptStyle, parseStyleRules } from "@/lib/youtube-script-style";
import { newsClipCheckMissing, newsClipsMissing, newsJobInserts, newsSpoken } from "@/lib/youtube-process/news-format";
import { NewsClipPrep, useNewsClips, type NewsClipAct } from "./youtube-news-clips";
import { KnowledgeRichEditor, type KnowledgeRichEditorMethods } from "./knowledge-rich-editor";
import { JobLine, SendDialog, useStaffJob } from "./youtube-process-ai";
import { DirectionCard } from "./youtube-process-direction";
import { GateBanner, hhmm, LockedStep, stepAction, Subject, useYpBundle, YpFrame, YpSection } from "./youtube-process-frame";
import { YtCard, YtLookPicker } from "./youtube-process-media";
import { FlowView } from "./youtube-process-toc";
import { flowText } from "@/lib/youtube-process/flow";
import { useRefFacts } from "./youtube-process-refs";
import { ScriptReview2 } from "./youtube-process-review2";
import { PdCheck } from "./youtube-process-pd-check";
import { CanonFeedback } from "./canon-feedback";
import { ScriptNotes } from "./youtube-script-notes";
import { listenSentences, ScriptListen } from "./youtube-script-listen";
import { ScriptSteps, StepNoteField, StepRecord } from "./youtube-script-steps";
import { aiReviewed, bracketLines, bracketMissing, review2Missing, reviewOf, stepNotesMissing, viewStepsMissing } from "@/lib/youtube-script-steps";
import { BracketLines, ViewpointPanel } from "./youtube-viewpoint";
import { channelOf } from "@/lib/youtube-process/channel-style";
import { useChannelCards } from "./youtube-channel-styles";

/** Each note's passage as a DOM range in the editor: its quote matched with marks and spaces left out, the words before it deciding
 *  between repeats (none when the 원고 no longer has it). */
/** Puts a box at its spot in the 원고 column (set on the element: the screens keep no inline styles). */
const placeAt = (spot: { top: number; left: number }) => (element: HTMLElement | null) => {
  if (element) { element.style.top = `${spot.top}px`; element.style.left = `${spot.left}px`; }
};

function noteRangesIn(box: HTMLElement, notes: YpScriptNote[]) {
  const skip = /[\s*_~`]/, chars: { node: Text; offset: number }[] = []; let text = "";
  const walker = document.createTreeWalker(box, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode() as Text | null; node; node = walker.nextNode() as Text | null)
    for (let index = 0; index < node.data.length; index += 1) if (!skip.test(node.data[index])) { chars.push({ node, offset: index }); text += node.data[index]; }
  return notes.flatMap(note => {
    const want = note.quote.replace(/[\s*_~`]/g, ""), lead = note.before.replace(/[\s*_~`]/g, "").slice(-20), hits: number[] = [];
    for (let at = want ? text.indexOf(want) : -1; at >= 0; at = text.indexOf(want, at + 1)) hits.push(at);
    const at = hits.length > 1 ? hits.find(hit => text.slice(0, hit).endsWith(lead)) ?? -1 : hits[0] ?? -1;
    if (at < 0) return [];
    const range = document.createRange(), end = chars[at + want.length - 1];
    range.setStart(chars[at].node, chars[at].offset); range.setEnd(end.node, end.offset + 1);
    return [{ id: note.id, range }];
  });
}

const WHY: Record<string, string> = { manual: "", ai: " · 내 AI", make: " · 제작 시작", restore: " · 되돌림", kept: " · 새 원고 넣기 전" };

/** S4 구성안: 영상 스펙 · 원고 (versions, 예상 길이, 내 AI 원고). No 대표 컨펌; [다음: 제작] moves on (4-5). */
export function YoutubeOutlineScreen({ header }: { header: ReactNode }) {
  const page = useYpBundle();
  const [form, setForm] = useState<YpOutline | null>(null);
  const [dirty, setDirty] = useState(false);
  const [savedAt, setSavedAt] = useState("");
  const [viewV, setViewV] = useState<number | null>(null);
  const [bySentence, setBySentence] = useState(false); // 문장별 보기 (요청 2026-12-28): one sentence a line, to read; the 원고 itself is not touched
  const [listen, setListen] = useState(false); // 미리 듣기 (직원 요청 12-09): the browser voice reads the 원고 before the OS voice is made
  const [editorKey, setEditorKey] = useState(0);
  const editor = useRef<KnowledgeRichEditorMethods>(null);
  const [tab, setTab] = useState<"flow" | "refs">("flow");
  const refFacts = useRefFacts(tab === "refs" ? page.client : null, (page.bundle?.stages.plan.data.extraRefs ?? []).filter(ref => !ref.title));
  const [send, setSend] = useState(false);
  const [moving, setMoving] = useState(false);
  const [notesOpen, setNotesOpen] = useState(false);
  // 구간 의견 (수정 요청 2026-11-12): 의견 모드 on, the passage just dragged, and the notes on their way to 내 AI.
  const [noteMode, setNoteMode] = useState(false);
  // 직원 요청 11-13: the box opens under the passage (not at the top, which lost the place in a long 원고), and a passage with notes
  // is marked in the 원고 — clicking it shows them there (peek).
  const [pick, setPick] = useState<{ quote: string; before: string; after: string; top: number; left: number } | null>(null);
  const [pickNote, setPickNote] = useState("");
  const [pickError, setPickError] = useState<{ text: string; top: number; left: number } | null>(null);
  const [peek, setPeek] = useState<{ ids: string[]; top: number; left: number } | null>(null);
  const noteWrap = useRef<HTMLDivElement>(null);
  const noteInput = useRef<HTMLTextAreaElement>(null);
  const noteRanges = useRef<{ id: string; range: Range }[]>([]);
  // 구간 의견 → 내 AI: the notes to send, and 「새로 받기」 over a 수정안 that already came.
  const [ask, setAsk] = useState<{ ids: string[]; fresh: boolean } | null>(null);
  const askFor = (ids: string[], fresh = false) => setAsk({ ids, fresh });
  const [noteBusy, setNoteBusy] = useState(false);
  const editorBox = useRef<HTMLDivElement>(null);
  const editRev = useRef(0);
  const router = useRouter();
  const saving = useRef(false);
  const timer = useRef<number | null>(null);
  const outline = page.bundle?.stages.outline;
  useEffect(() => { if (outline && !dirty) setForm(outline.data); }, [outline, dirty]);
  const project = page.bundle?.project;
  const editable = Boolean(project && ["outline", "make", "review"].includes(project.yp.stage));
  const reloadAll = useCallback(() => { setDirty(false); setEditorKey(key => key + 1); void page.reload(); }, [page]);
  const job = useStaffJob(page, "script", reloadAll);
  // A 수정안 does not touch the 원고, so the editor stays as it is; only the notes come back.
  const notesJob = useStaffJob(page, "script-notes", () => void page.reload());
  const inJob = notesJob.open ? notesJob.status?.job?.notes ?? [] : [];
  const viewpointJob = useStaffJob(page, "viewpoint", () => void page.reload());
  const [askViewpoint, setAskViewpoint] = useState(false);
  // Logan's test (A-5): once the voice exists, its real length sits next to the estimate.
  const [voiceSec, setVoiceSec] = useState<number | null>(null);
  const projectId = project?.id, token = page.accessToken, demo = page.demo;
  useEffect(() => {
    if (!projectId || demo) return;
    let live = true;
    apiRequest<{ run: { words: { durationSeconds: number } | null } | null }>(`/api/v1/content/youtube-automation/myin?sourceId=${encodeURIComponent(projectId)}`, { token })
      .then(result => { if (live) setVoiceSec(result.run?.words?.durationSeconds ?? null); }, () => undefined);
    return () => { live = false; };
  }, [projectId, token, demo]);

  // The 2.5 s autosave and the blur save can overlap: each save reads the latest version (a stale one was a false "먼저 고쳤어요"),
  // and a save asked for while one is running runs right after it with the newest text.
  const latest = useRef(outline), latestForm = useRef(form), again = useRef(false), noteTurn = useRef<Promise<unknown>>(Promise.resolve());
  useEffect(() => { latest.current = outline; }, [outline]);
  useEffect(() => { latestForm.current = form; }, [form]);
  // 클립 준비 rides along, so a clip saved while another save is on its way is sent again with it (never dropped).
  const body = (current: YpOutline) => ({ spec: current.spec, script: current.script, ...(current.clips ? { clips: current.clips } : {}) });
  const save = async (patch: Record<string, unknown>, next?: YpOutline): Promise<boolean> => {
    if (!page.client || !project || !latest.current) return false;
    if (saving.current) { again.current = true; return false; }
    saving.current = true;
    const rev = editRev.current;
    try {
      const result = await page.client.saveStage(project.id, "outline", latest.current.version, patch);
      latest.current = result.stage;
      page.setBundle(current => current ? { ...current, project: result.project, stages: { ...current.stages, outline: result.stage } } : current);
      setSavedAt(hhmm());
      if (editRev.current === rev) { setDirty(false); if (next) setForm(result.stage.data); }
      return true;
    } catch (reason) { page.fail(reason); return false; } finally {
      saving.current = false;
      const current = latestForm.current;
      if (again.current) { again.current = false; if (current && editRev.current !== rev) void save(body(current)); }
    }
  };
  const saveNow = (extra: Record<string, unknown> = {}) => { if (timer.current) window.clearTimeout(timer.current); if (form) void save({ spec: form.spec, script: form.script, ...extra }, form); };
  const edit = (patch: Partial<YpOutline>) => {
    editRev.current += 1;
    setForm(current => current ? { ...current, ...patch } : current); setDirty(true);
    if (timer.current) window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => { const current = latestForm.current; if (current) void save(body(current)); }, 2500);
  };
  useEffect(() => () => { if (timer.current) window.clearTimeout(timer.current); }, []);

  const move = async () => {
    if (!page.client || !project) return;
    setMoving(true);
    try {
      if (dirty && form) await save({ spec: form.spec, script: form.script });
      const next = await page.client.move(project.id, "make", page.bundle!.project.version);
      page.setBundle(current => current ? { ...current, project: next } : current);
      router.push(`/content/make?project=${encodeURIComponent(project.id)}`);
    } catch (reason) { page.fail(reason); } finally { setMoving(false); }
  };

  // 관문 1 on the 원고 as it will be spoken (자동 영상 only); the OS counts it again with the canon (정본 겹침) on 다음: 제작 and on v13 음성.
  const spokenOnly = project?.yp.topic.type === "anim";
  // 최신정보형: only the 낭독 lines are checked and timed (news-format.ts); 제작 waits for every clip's address and part (클립 준비).
  const news = ypPullStyle(page.bundle?.stages.plan.data) === "news";
  const newsClips = useNewsClips(page, news);
  // The OS reads the saved 원고 and clips: what was just typed is saved first.
  const actOnClip = async (input: NewsClipAct) => {
    while (saving.current) await new Promise(done => window.setTimeout(done, 100));
    if (latestForm.current && !await save(body(latestForm.current))) return;
    await newsClips.act(input);
  };
  // 관점형 원고 (대표 2026-12-16): only the 제출 형식 rules here; the 말투 is the 말투 기계 검사 below.
  const viewFamily = ypViewFamily(page.bundle?.stages.plan.data);
  const spoken = useCallback((md: string) => news ? newsSpoken(md) : md, [news]);
  const script = form?.script ?? "", runtime = form?.spec.runtimeMin ?? null;
  const checked = useMemo(() => spokenOnly && scriptChars(script) ? [skippedMissing(spoken(script)), ...checkScriptBody(myinCleanScript(spoken(script)).spoken, runtime, null, "", false, news, viewFamily).issues].filter(Boolean) : [], [spokenOnly, script, runtime, spoken, news, viewFamily]);
  // 말투 기계 검사 (대표 2026-12-15): the rules come from one OS document; the OS runs the same check again on 다음: 제작 and on the voice.
  const [styleRules, setStyleRules] = useState("");
  const [stepsDoc, setStepsDoc] = useState("");
  useEffect(() => {
    if (!spokenOnly || demo) return;
    let live = true;
    apiRequest<{ rules: string; steps?: string }>("/api/v1/content/youtube/script-style", { token }).then(result => { if (live) { setStyleRules(result.rules); setStepsDoc(result.steps ?? ""); } }, () => undefined);
    return () => { live = false; };
  }, [spokenOnly, token, demo]);
  const keeps = form?.styleKeeps;
  const styled = useMemo(() => spokenOnly && styleRules && scriptChars(script) ? checkScriptStyle(myinCleanScript(spoken(script)).spoken, parseStyleRules(styleRules), keeps) : [], [spokenOnly, styleRules, script, spoken, keeps]);
  // 0줄은 통과가 아니다 (대표 2026-12-15): how many 낭독 lines the checks read.
  const readLines = useMemo(() => spokenOnly ? myinCleanScript(spoken(script)).spoken.filter(line => line.trim()).length : 0, [spokenOnly, script, spoken]);
  const notRead = spokenOnly && scriptChars(script) > 0 && !readLines;
  const channelName = channelOf(useChannelCards(), project?.yp.topic.channel)?.name ?? "";
  // 관점형 원고 (대표 2026-12-16): 관점 한 장 확인 → 쓰기 → 검사 → 확인 (all by the 담당자, 대표 2026-12-18), each step from its record; 〔 〕 left in a 낭독 line holds 제작.
  const view = spokenOnly && ypViewFamily(page.bundle?.stages.plan.data);
  // 영상 목적 (관점형 정본 3절, 대표 2026-12-22): picked once on 주제; a confirmed 관점 한 장 keeps the one it was confirmed for.
  const topicRole = project?.yp.topic.role, purpose = ypPurpose(topicRole, page.bundle?.stages.plan.data, form?.viewpoint), clash = purposeClash(topicRole, page.bundle?.stages.plan.data);
  // 원고 잠금 (요청 2026-12-28): the whole 원고 칸, not only 「내 AI로 원고 쓰기」, waits for the 관점 한 장's 확인; the OS refuses it the same way.
  const locked = Boolean(form) && ypScriptLocked(project?.yp.stage ?? "", project?.yp.topic.type, page.bundle?.stages.plan.data, form), writable = editable && !locked;
  // 한 장과 원고가 다릅니다: only words can be held against each other here — a changed meaning is still for a person to see.
  const basic = ypPullStyle(page.bundle?.stages.plan.data) === "basic", thumbCopy = page.bundle?.stages.plan.data.confirmed?.A?.thumb?.copy ?? "", pageMd = form?.viewpoint?.md ?? "";
  const apart = view && form?.viewpoint && scriptChars(script) ? [["개념어 쌍", wordsNotIn(pairWords(form.viewpoint.pair), script)], ["썸네일 낱말", basic ? wordsNotIn(thumbWords(pageMd, thumbCopy), script) : []]].filter(([, words]) => words.length) as [string, string[]][] : [];
  const keyFormName = purpose === "판매형" ? `${KEY_FORMS[keyFormOf(form?.keyForm)].name}${form?.keyForm ? "" : " (아직 고르지 않아 기본으로 봐요)"}` : "";
  const brackets = useMemo(() => spokenOnly ? bracketLines(myinCleanScript(spoken(script)).spoken) : [], [spokenOnly, script, spoken]);
  const acting = useMemo(() => spokenOnly ? actingMissing(actingLines(myinCleanScript(spoken(script)).spoken)) : "", [spokenOnly, script, spoken]);
  const noChapter = spokenOnly && scriptChars(script) && !news && ypR16(page.bundle?.stages.plan.data) ? chapterMissing(script) : "";
  const review2Now = page.bundle?.stages.review2.data, keyNow = scriptKey(script);
  const judgedFor = reviewOf(review2Now, keyNow, form?.notes, script), reviewed = judgedFor === "this", olderReview = judgedFor === "older";
  const missing = form ? outlineMissing(form) || (notRead ? "원고에서 낭독 줄을 하나도 읽지 못했어요. 낭독할 문장을 넣어 주세요" : "") || (checked.length ? `원고 형식 검사에서 걸린 곳 ${checked.length}건을 고쳐 주세요` : "")
    || (styled.length ? `말투 기계 검사에서 걸린 줄 ${styled.length}개를 고쳐 주세요` : "") || (news ? newsClipsMissing(form.script, form.clips) : "") || (news ? newsClipCheckMissing(newsJobInserts(form.script, form.clips), newsClips.checks) : "") || (spokenOnly ? bracketMissing(brackets) || acting || noChapter || (news ? "" : scriptTooShort(myinCleanScript(spoken(script)).spoken, runtime)) || (view ? viewStepsMissing(form, reviewed, olderReview) : stepNotesMissing(form.stepNotes)) || review2Missing(review2Now, keyNow, form.notes, script) : "") : "";
  const action = page.bundle ? stepAction(page, 2, project?.yp.stage === "outline" ? { kind: "button", label: "다음: 제작", reason: missing, busy: moving, onClick: () => void move() } : { kind: "status", status: "구성안 끝남" }) : null;
  const current = form?.versions.at(-1)?.v ?? 0;
  const viewing = viewV && viewV !== current ? form?.versions.find(item => item.v === viewV) ?? null : null;
  const manuscriptVersion = viewing ?? form?.versions.at(-1);
  const hasAiSource = manuscriptVersion?.why === "ai" && (viewing || manuscriptVersion.md === form?.script);
  const legacySource = manuscriptVersion?.at === form?.ai?.at ? form?.ai : undefined;
  const review = page.bundle?.stages.review2.data;
  const reviewKey = scriptKey(viewing?.md ?? script);
  const judgement = review?.state === "done" && review.key === reviewKey ? review : [...(review?.history ?? [])].reverse().find(item => item.key === reviewKey);
  const pulling = ypPace(page.bundle?.stages.plan.data);
  const estimate = form ? lengthEstimate(spoken(viewing?.md ?? form.script), form.spec.runtimeMin, viewing ? null : voiceSec, pulling) : null;
  // 로건 QA 10/30: a 최종 검토 note at 00:56 had nowhere to point in 4,609 letters — each spoken paragraph with its number and time.
  const skippedRows = form && spokenOnly ? skippedLines(spoken(viewing?.md ?? form.script)) : [];
  const paragraphs = form ? paragraphTimes(myinCleanScript(spoken(viewing?.md ?? form.script)).spoken.map(text => shotLine(text)?.before ?? text).filter(Boolean), viewing ? null : voiceSec, pulling) : [];
  // 실사 촬영 콘티 (로건 QA 10/30): the [샷] · [B롤] · [인서트] lines of the 원고, under the paragraph they follow.
  const shots = form && project?.yp.topic.type === "live" ? shotList(viewing?.md ?? form.script) : [];
  const downloadShots = () => {
    const cell = (value: string | number) => `"${String(value).replace(/"/g, '""')}"`;
    const csv = "\uFEFF" + [["문단", "대사", "종류", "내용"], ...shots.map(row => [row.n || "시작 전", row.line, row.kind, row.text])].map(row => row.map(cell).join(",")).join("\r\n");
    const link = document.createElement("a");
    link.href = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" })); link.download = `촬영 콘티 · ${project ? projectName(project) : "원고"}.csv`;
    link.click(); URL.revokeObjectURL(link.href);
  };
  const confirmed = page.bundle?.stages.plan.data.confirmed;
  const plan = page.bundle?.stages.plan.data;
  const anim = project?.yp.topic.type !== "live";
  const aiOpen = job.open || Boolean(job.status?.job && job.status.job.status === "blocked");

  // 의견 모드: U turns it on unless a letter is being typed somewhere (원고, 한글 조합, any input); Esc drops the draft, then the mode.
  const noting = writable && !viewing, noteOn = noteMode && noting;
  const pickRef = useRef<unknown>(null);
  useEffect(() => { pickRef.current = pick ?? peek ?? pickError; }, [pick, peek, pickError]);
  useEffect(() => {
    if (!noting) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") { if (pickRef.current) { setPick(null); setPeek(null); setPickError(null); } else setNoteMode(false); return; }
      if (event.key !== "u" && event.key !== "U") return;
      if (event.isComposing || event.keyCode === 229 || event.ctrlKey || event.metaKey || event.altKey) return;
      const target = event.target as HTMLElement | null;
      if (target?.closest("input, textarea, select, [contenteditable='true'], [contenteditable='']")) return;
      event.preventDefault(); setNoteMode(true);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [noting]);
  useEffect(() => () => { if (typeof CSS !== "undefined" && "highlights" in CSS) { CSS.highlights.delete("yp-note"); CSS.highlights.delete("yp-notes"); } }, []);
  const editorRoot = () => editorBox.current?.querySelector<HTMLElement>("[contenteditable]") ?? null;
  /** Where a box opens: just under `rect`, inside the 원고 column (it scrolls with the page, so the place is kept). */
  const spotUnder = (rect: { bottom: number; left: number }) => {
    const wrap = noteWrap.current?.getBoundingClientRect();
    return wrap ? { top: rect.bottom - wrap.top + 6, left: Math.max(0, Math.min(rect.left - wrap.left, wrap.width - 320)) } : { top: 0, left: 0 };
  };
  const capture = () => {
    const box = editorRoot(), selection = window.getSelection();
    if (!noteOn || !form || !box || !selection || selection.isCollapsed || !selection.rangeCount) return;
    const range = selection.getRangeAt(0);
    if (!box.contains(range.commonAncestorContainer) || !range.toString().trim()) return;
    const spot = spotUnder(range.getBoundingClientRect());
    setPeek(null);
    if (range.toString().length > 600) { setPick(null); setPickError({ text: "의견을 남길 구간은 600자 이내로 골라 주세요.", ...spot }); return; }
    const head = document.createRange(); head.setStart(box, 0); head.setEnd(range.startContainer, range.startOffset);
    const found = quoteFromSelection(form.script, range.toString(), head.toString().slice(-80));
    if ("problem" in found) { setPick(null); setPickError({ text: `${found.problem}.`, ...spot }); return; }
    setPick({ ...found, ...spot }); setPickError(null); setPickNote("");
  };
  // The box takes the cursor without scrolling the page (the old box at the top pulled a long 원고 back up when it took the cursor).
  useEffect(() => { if (pick) noteInput.current?.focus({ preventScroll: true }); }, [pick]);
  // A click (no drag) on a marked passage opens its notes there; anywhere else closes them.
  const peekAt = (event: React.MouseEvent) => {
    const selection = window.getSelection();
    if (!selection?.isCollapsed || !selection.rangeCount) return capture();
    const { startContainer, startOffset } = selection.getRangeAt(0);
    const ids = noteRanges.current.filter(({ range }) => { try { return range.isPointInRange(startContainer, startOffset); } catch { return false; } }).map(({ id }) => id);
    setPeek(ids.length ? { ids, ...spotUnder({ bottom: event.clientY + 8, left: event.clientX - 20 }) } : null);
  };
  // Live notes marked in the 원고 (CSS highlight: the editor's own text is not touched), again whenever the editor's text changes — it
  // fills in after the page opens, so marking once on load found nothing (11-16) — and when the notes change.
  useEffect(() => {
    const host = editorBox.current;
    if (!host || typeof CSS === "undefined" || !("highlights" in CSS)) return;
    const notes = viewing ? [] : (form?.notes ?? []).filter(note => note.state === "open" || note.state === "proposed");
    let timer = 0;
    const mark = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        const box = host.querySelector<HTMLElement>("[contenteditable]");
        noteRanges.current = box ? noteRangesIn(box, notes) : [];
        if (noteRanges.current.length) CSS.highlights.set("yp-notes", new Highlight(...noteRanges.current.map(({ range }) => range)));
        else CSS.highlights.delete("yp-notes");
      }, 250);
    };
    mark();
    const watch = new MutationObserver(mark);
    watch.observe(host, { childList: true, subtree: true, characterData: true });
    return () => { watch.disconnect(); window.clearTimeout(timer); };
  }, [form?.notes, viewing]);
  // Notes save with the 원고 as it is on screen, so a note never points at text the server has not seen.
  const notePatch = (patch: Record<string, unknown>, remount = false) => {
    // One at a time, in the order pressed, each after the save already on its way: a press while one was saving was dropped (제작 QA 12-23).
    const turn = noteTurn.current.then(async () => {
      while (saving.current) await new Promise(resolve => setTimeout(resolve, 100));
      const now = latestForm.current;
      if (!now) return false;
      if (timer.current) window.clearTimeout(timer.current);
      setNoteBusy(true);
      const ok = await save({ spec: now.spec, script: now.script, ...patch }, now);
      setNoteBusy(false);
      if (ok && remount) setEditorKey(key => key + 1);
      return ok;
    });
    noteTurn.current = turn.catch(() => false);
    return turn;
  };
  // 〔 〕 잠금: the settled sentence takes the 낭독 line's place in the 원고 (the editor reopens on the new text).
  const replaceLine = (line: string, next: string) => {
    if (!form) return;
    const rows = form.script.split("\n"), at = rows.findIndex(row => row.includes(line));
    if (at < 0) { page.setError("원고에서 그 줄을 찾지 못했어요. 원고가 바뀌었을 수 있어요."); return; }
    rows[at] = rows[at].replace(line, next);
    const script = rows.join("\n");
    if (timer.current) window.clearTimeout(timer.current);
    editRev.current += 1; setNoteBusy(true);
    void save({ spec: form.spec, script }, { ...form, script }).then(ok => { setNoteBusy(false); if (ok) { setForm(current => current ? { ...current, script } : current); setEditorKey(key => key + 1); } });
  };
  const addNote = async () => {
    if (pick && pickNote.trim() && await notePatch({ note: { quote: pick.quote, before: pick.before, after: pick.after, text: pickNote.trim() } })) { setPick(null); setPickNote(""); window.getSelection()?.removeAllRanges(); }
  };
  // 「전부 반영」 is one save: one new version, so 다시 검수 runs once.
  const applyNotes = (ids: string[]) => {
    if (project?.yp.stage !== "outline" && anim && !window.confirm("원고를 고치면 바뀐 문단만 음성을 다시 만들어요(그 문단 음성 비용만 들어요). 장면 기획표는 이어받고 바뀐 장면만 다시 맞춰요. 그 뒤 미리보기 확인과 완성 영상은 다시 거쳐요. 이미 만든 최종본은 그대로 남아요. 반영할까요?")) return;
    void notePatch(ids.length === 1 ? { applyNote: ids[0] } : { applyNotes: ids }, true);
  };
  // 모아 보기 → the passage in the editor, marked with the CSS highlight (the editor's own text is not touched).
  const showNote = (note: YpScriptNote) => { setBySentence(false); window.setTimeout(() => reveal(note), 0); };
  const reveal = (note: YpScriptNote) => {
    const box = editorRoot();
    const range = box ? noteRangesIn(box, [note])[0]?.range : undefined;
    if (!range) { page.setError("편집기에서 이 구간을 찾지 못했어요. 원고가 바뀌었을 수 있어요."); return; }
    if ("highlights" in CSS) CSS.highlights.set("yp-note", new Highlight(range));
    range.startContainer.parentElement?.scrollIntoView({ block: "center", behavior: "smooth" });
  };
  const peeked = peek ? (form?.notes ?? []).filter(note => peek.ids.includes(note.id)) : [];

  return <YpFrame page={page} view={2} action={action} header={header} title="구성안" sub={project?.yp.stage === "outline" ? "러닝타임을 정하고 원고를 써요." : "제작이 시작된 원고예요. 고치면 버전이 남아요."} savedAt={savedAt}
    todo={form && project?.yp.stage === "outline" ? [{ label: "러닝타임", done: form.spec.runtimeMin !== null && !runtimeError(form.spec.runtimeMin) }, ...(view ? [{ label: "관점 한 장 확인", done: Boolean(form.viewpoint?.confirmedAt) }] : []), { label: "원고", done: scriptChars(form.script) > 0 }] : undefined}
    onSave={editable ? () => saveNow() : undefined} saveDisabled={!dirty}>
    {page.bundle && form && project ? ["topic", "draft"].includes(project.yp.stage) ? <LockedStep page={page} name="구성안" /> : <>
      {project.yp.stage === "outline" && project.yp.gates.draft.state !== "ok" ? <GateBanner page={page} gate="draft" /> : null}
      {project.yp.stage !== "outline" && editable && anim ? <div className="yp-note yp-warn" role="status"><Info size={16} className="yp-i" aria-hidden="true" /><div>고치면 바뀐 문단만 음성을 다시 만들어요(그 문단 비용만). 미리보기 확인과 완성 영상은 다시 거치고, 이미 만든 최종본은 남아요.</div></div> : null}
      <Subject page={page} gate={project.yp.stage === "outline" ? "draft" : undefined} />
      <DirectionCard page={page} />
      {spokenOnly && stepsDoc ? <ScriptSteps doc={stepsDoc} channel={channelName}
        foot={view ? "6단계 관점 한 장 확인, 8단계 기계 점검 0곳과 따로 검사 기록, 〔 〕 0개, GPT 두 번째 검수 지적 정리(채택해 반영 또는 무시+이유)가 있어야 「다음: 제작」이 열려요. 검수는 첫 원고만 저절로 돌고, 고친 판은 금액을 보고 「다시 검수」를 눌러야 돌아요." : "7단계 「읽은 절」과 8단계 「따로 검사」, GPT 두 번째 검수 지적 정리(채택해 반영 또는 무시+이유)가 있어야 「다음: 제작」이 열려요."}
        done={n => {
          const stage = project.yp.stage, hasScript = scriptChars(form.script) > 0, machine = hasScript && readLines > 0 && !styled.length && !checked.length;
          if (stage !== "outline") return n <= 9 || ["review", "upload", "shorts", "done"].includes(stage);
          // 관점형 원고: each step from its record (대표 2026-12-16); 9단계 확인 is 「다음: 제작」 itself, by the channel 담당자 (대표 2026-12-18).
          if (view) return n <= 5 || ({ 6: Boolean(form.viewpoint?.confirmedAt), 7: Boolean(form.ai?.jobId), 8: machine && (reviewed || aiReviewed(form.ai?.review)) } as Record<number, boolean>)[n] === true;
          return n <= 5 || ({ 6: hasScript, 7: hasScript && Boolean(form.stepNotes?.read?.trim()), 8: machine && Boolean(form.stepNotes?.review?.trim()) } as Record<number, boolean>)[n] === true;
        }}
        detail={n => {
          const steps = editable && project.yp.stage === "outline" && !viewing;
          const machineLine = !scriptChars(script) ? "원고를 넣으면 OS가 바로 기계 점검을 해요." : notRead ? "낭독 줄을 하나도 읽지 못했어요. 0줄은 통과가 아니에요." : `기계 점검: 낭독 줄 ${readLines}줄 · 걸린 줄 ${styled.length + checked.length}개`;
          if (!view) return n === 7 ? <StepNoteField label="읽은 절을 적어 주세요" hint="예: 원고 공정 정본 §8, [형식] 풀링형 2절" value={form.stepNotes?.read ?? ""} editable={steps} busy={noteBusy} save={text => void notePatch({ stepNotes: { read: text } })} />
            : n === 8 ? <><p className="yp-steps-check">{machineLine}</p><StepNoteField label="따로 검사 결과를 적어 주세요" hint="예: 지적 6곳 · 고친 곳 6곳 (검사한 사람)" value={form.stepNotes?.review ?? ""} editable={steps} busy={noteBusy} save={text => void notePatch({ stepNotes: { review: text } })} /></> : null;
          const readLine = form.ai?.review?.split("\n").find(line => line.includes("읽은 절"))?.trim();
          return n === 6 ? <StepRecord rows={[[Boolean(form.viewpoint), form.viewpoint ? `관점 한 장 · ${form.viewpoint.by}` : "관점 한 장이 아직 없어요 (아래 「관점 한 장」)"], [Boolean(form.viewpoint?.confirmedAt), form.viewpoint?.confirmedAt ? `확인 · ${form.viewpoint.confirmedBy}` : "확인 전 (담당자가 확인)"]]} />
            : n === 7 ? <StepRecord rows={[[Boolean(form.ai?.jobId), form.ai?.jobId ? `내 AI가 쓴 원고 · ${form.ai.by} · ${form.ai.model}` : "내 AI 쓰기 기록이 아직 없어요"], [Boolean(readLine), readLine ?? "읽은 절 보고가 없어요"]]} />
            : n === 8 ? <StepRecord rows={[[scriptChars(script) > 0 && readLines > 0 && !styled.length && !checked.length, machineLine], [reviewed || aiReviewed(form.ai?.review), reviewed ? "따로 검사: 두 번째 검수 기록이 있어요" : aiReviewed(form.ai?.review) ? "따로 검사: 내 AI의 검사 기록이 있어요 (아래 「AI 작업 기록 보기」)" : olderReview ? "따로 검사: 원고를 고치기 전 판의 두 번째 검수예요. 남은 지적을 정리하거나 「다시 검수」를 눌러 주세요" : "따로 검사 기록이 없어요"]]} />
            : n === 9 ? <StepRecord rows={[[!brackets.length, brackets.length ? `〔 〕가 남은 낭독 줄 ${brackets.length}개` : "〔 〕 남은 줄 없음"], [project.yp.stage !== "outline", "담당자가 읽고 「다음: 제작」을 누르면 끝나요"]]} />
            : null;
        }} /> : null}
      <div className="yp-wrap2"><div>
        <YpSection n={1} title="영상 스펙" need className="yp-compact">
          <div className="yp-spec1">
            <span className="yp-sp1"><span className="yp-sp1-l">러닝타임</span><input className="yp-in yp-sel1" inputMode="numeric" maxLength={3} style={{ width: 64 }} aria-label="러닝타임 분" placeholder="1~120" readOnly={!editable}
              value={form.spec.runtimeMin ?? ""} onChange={event => { const value = event.target.value.replace(/\D/g, ""); edit({ spec: { ...form.spec, runtimeMin: value ? Number(value) : null } }); }} /><span>분</span></span>
            {(["res", "fps", "ratio"] as const).map(key => <span key={key} className="yp-sp1"><span className="yp-dot1">·</span><span className="yp-sp1-l">{{ res: "해상도", fps: "프레임", ratio: "비율" }[key]}</span>
              <select className="yp-in yp-sel1" aria-label={key} disabled={!editable} value={specOption(project.yp.topic.type ?? "anim", key, form.spec[key])} onChange={event => edit({ spec: { ...form.spec, [key]: event.target.value } })}>{[...new Set([specOption(project.yp.topic.type ?? "anim", key, form.spec[key]), ...SPEC_OPTIONS[project.yp.topic.type ?? "anim"][key]])].map(option => <option key={option}>{option}</option>)}</select></span>)}
          </div>
          {runtimeError(form.spec.runtimeMin) ? <div className="yp-errline">{runtimeError(form.spec.runtimeMin)}</div> : null}
        </YpSection>
        {news ? <YpSection n={2} title="클립 준비" gq="원고의 [클립 n]마다 영상 주소 · 구간 · 원문 대조" need>
          <NewsClipPrep script={form.script} clips={form.clips} checks={newsClips.checks} busy={newsClips.busy} act={input => void actOnClip(input)} editable={editable && !viewing} save={clips => { editRev.current += 1; setForm(current => current ? { ...current, clips } : current); if (latestForm.current) latestForm.current = { ...latestForm.current, clips }; saveNow({ clips }); }} /></YpSection> : null}
        {view ? <YpSection n={news ? 3 : 2} title="관점 한 장" need id="yp-viewpoint">
          <ViewpointPanel viewpoint={form.viewpoint} planAt={project.yp.gates.draft.decidedAt} purpose={purpose} keyForm={form.keyForm} clash={form.viewpoint?.confirmedAt ? "" : clash} pickForm={keyForm => void notePatch({ keyForm })} editable={editable && project.yp.stage === "outline" && !viewing} busy={noteBusy} job={viewpointJob}
            places={basic ? { copy: thumbCopy, script: form.script } : undefined} ask={() => setAskViewpoint(true)} save={(md, confirm, pair) => void notePatch({ viewpoint: { md, confirm, ...(pair ? { pair } : {}) } })} /></YpSection> : null}
        <YpSection n={(news ? 3 : 2) + (view ? 1 : 0)} title="원고" need extra={<span className="yp-sec-acts">
          {paragraphs.length ? <button type="button" className={`yp-btn yp-sm${listen ? " yp-on" : ""}`} aria-pressed={listen} title="기기 기본 목소리로 원고를 문단마다 읽어요 (비용 없음)" onClick={() => setListen(on => !on)}><Headphones size={14} aria-hidden="true" /> 미리 듣기</button> : null}
          {paragraphs.length ? <button type="button" className={`yp-btn yp-sm${bySentence ? " yp-on" : ""}`} aria-pressed={bySentence} title="원고는 그대로 두고 한 문장을 한 줄로 보여 줘요" onClick={() => { setBySentence(on => !on); setNoteMode(false); setPick(null); setPeek(null); setPickError(null); }}><List size={14} aria-hidden="true" /> {bySentence ? "원고로 돌아가기" : "문장별 보기"}</button> : null}
          {writable && !viewing ? <>{bySentence ? null : <button type="button" className={`yp-btn yp-sm${noteOn ? " yp-on" : ""}`} aria-pressed={noteOn} title="원고에서 글을 드래그해 그 구간에 의견을 남겨요 (U · 끝내기 Esc)" onClick={() => { setNoteMode(on => !on); setPick(null); setPeek(null); setPickError(null); }}><MessageSquare size={14} aria-hidden="true" /> {noteOn ? "의견 모드 끝내기" : "의견 모드 (U)"}</button>}
          {news ? null : <button type="button" className="yp-btn yp-sm yp-pri" disabled={view && !form.viewpoint?.confirmedAt}
            title={view && !form.viewpoint?.confirmedAt ? "관점 한 장을 담당자가 확인하면 열려요" : undefined} onClick={() => setSend(true)}><Sparkles size={14} /> {form.ai ? "내 AI로 다시 쓰기" : "내 AI로 원고 쓰기"}</button>}</> : null}</span>}>
          {news ? <p className="yp-hint">작업 세션이 「[형식] 최신정보형」대로 쓴 원고를 붙여 넣어요. [클립] · [글] · [쪽지] · 원문 · 「↳ 자막」 줄은 길이에서 빠져요.</p> : null}
          {locked && editable ? <div className="yp-note yp-warn yp-script-lock" role="status"><Lock size={16} className="yp-i" aria-hidden="true" /><div><b>원고 칸이 잠겨 있어요.</b> {!form.viewpoint ? "먼저 「관점 한 장」을 만들어 확인해 주세요." : "「관점 한 장」이 아직 확인 전이에요. 읽고 「확인」을 누르면 바로 열려요."}{form.script.trim() ? " 지금 있는 원고는 그대로 있고 읽을 수만 있어요." : ""}
            <div className="yp-row-btns"><button type="button" className="yp-btn yp-sm" onClick={() => document.getElementById("yp-viewpoint")?.scrollIntoView({ block: "start", behavior: "smooth" })}>관점 한 장으로 가기</button></div></div></div> : null}
          {apart.length && !viewing ? <div className="yp-note yp-warn" role="status"><Info size={16} className="yp-i" aria-hidden="true" /><div><b>한 장과 원고가 다릅니다.</b> {apart.map(([name, words]) => `${name} ${words.map(word => `「${word}」`).join(" · ")}`).join(", ")} — 원고에 한 번도 나오지 않아요. 원고에 넣거나 한 장을 고쳐 주세요.</div></div> : null}
          <div className="yp-est"><span className="yp-tag yp-acc"><Clock size={12} aria-hidden="true" /> 예상 길이 {estimate?.label}</span><span className="yp-muted" style={{ fontSize: 13 }} title={pulling ? "공백 · 제목 줄 · 사진 · 표를 빼고 한 글자 0.148초로 셈" : "공백 · 제목 줄 · 사진 · 표를 빼고 분당 390자로 셈"}>원고 {estimate?.chars.toLocaleString()}자</span>
            {voiceSec ? <span className="yp-tag" title="영상 만드는 컴퓨터가 만든 음성의 실제 길이">실제 음성 {Math.floor(voiceSec / 60)}분 {Math.round(voiceSec % 60)}초</span> : null}
            {estimate?.verdict ? <span className={estimate.verdict.ok ? "yp-ok" : "yp-bad"}>{estimate.verdict.ok ? "✓" : "⚠"} {estimate.verdict.text}</span> : null}</div>
          {listen && paragraphs.length ? <ScriptListen texts={paragraphs.map(row => row.text)} onClose={() => setListen(false)} /> : null}
          {aiOpen ? <JobLine job={job} onRetry={() => setSend(true)} /> : null}
          {form.versions.length ? <div className="yp-vstrip yp-vrel"><b style={{ fontSize: 13, color: "var(--muted)" }}>버전</b>
            <div className="yp-vrow2">{form.versions.map(version => <span key={version.v} className={`yp-vchip${version.v === current ? " yp-cur" : ""}${viewV === version.v ? " yp-view" : ""}`}>
              <button type="button" className="yp-vo" onClick={() => { setViewV(version.v === current ? null : version.v); setEditorKey(key => key + 1); }}>{version.v === current ? "● " : ""}v{version.v} {new Date(version.at).toLocaleDateString("ko-KR", { month: "numeric", day: "numeric" })}{WHY[version.why]}{version.v === current ? " 현재" : ""}</button></span>)}</div>
            {editable && !viewing ? <button type="button" className="yp-btn yp-sm" disabled={!form.script.trim()} onClick={() => saveNow({ saveVersion: true })}>버전 남기기</button> : null}</div>
            : editable ? <div className="yp-vstrip"><span className="yp-hint">아직 남긴 버전이 없어요</span><span className="yp-sp" /><button type="button" className="yp-btn yp-sm" disabled={!form.script.trim()} onClick={() => saveNow({ saveVersion: true })}>버전 남기기</button></div> : null}
          {viewing ? <div className="yp-vbanner"><Eye size={14} aria-hidden="true" /> <b>v{viewing.v} 보는 중</b> (보기 전용) · {viewing.by}<span style={{ flex: 1 }} />
            {writable ? <button type="button" className="yp-btn yp-sm" onClick={() => { setViewV(null); setEditorKey(key => key + 1); void save({ restore: viewing.v }, form); }}>이 버전을 최신으로</button> : null}
            <button type="button" className="yp-btn yp-sm yp-pri" onClick={() => { setViewV(null); setEditorKey(key => key + 1); }}>보기 닫기</button></div> : null}
          {form.ai && form.versions.at(-1)?.why === "ai" && !viewing ? <p className="yp-hint" style={{ margin: "0 0 6px" }}><span className="yp-aitag"><Sparkles size={11} aria-hidden="true" /> AI 초안 · {form.ai.by}</span></p> : null}
          {spokenOnly && writable && !viewing && !scriptChars(form.script) ? <p className="yp-hint">「내 AI로 원고 쓰기」로 쓰거나 직접 써 주세요.</p> : null}
          {project.yp.topic.type === "live" && editable && !viewing ? <div className="yp-row-btns" style={{ margin: "0 0 6px" }}><span className="yp-muted" style={{ fontSize: 13 }}>촬영 표시</span>
            {(["샷", "B롤", "인서트"] as ShotKind[]).map(kind => <button key={kind} type="button" className="yp-btn yp-sm" title={`커서 자리에 [${kind}] 줄을 넣어요. 그 줄은 대사 · 길이 계산에서 빠지고 촬영 콘티에 모여요.`}
              onClick={() => editor.current?.insertMarkdown(` [${kind}] `)}>[{kind}]</button>)}</div> : null}
          {noteOn ? <div className="yp-note yp-gray yp-snote-mode" role="status"><MessageSquare size={16} className="yp-i" aria-hidden="true" /><div>
            <b>의견 모드</b> · 고칠 글을 드래그하면 의견 칸이 열려요. 끝내려면 Esc.</div></div> : null}
          {bySentence && paragraphs.length ? <ol className="yp-bysent" aria-label="문장별 보기">{paragraphs.map(row => <li key={row.n}><b>{row.n}문단</b>{listenSentences(row.text).map((line, i) => <p key={i}>{line}</p>)}</li>)}</ol> : null}
          <div className="yp-snote-wrap" ref={noteWrap} hidden={bySentence && paragraphs.length > 0}>
            <div className={`yp-rte yp-tall${noteOn ? " yp-noting" : ""}`} ref={editorBox} onScrollCapture={() => setPeek(null)} onMouseUp={peekAt} onKeyUp={capture} onBlur={() => { if (dirty) saveNow(); }}>
              <KnowledgeRichEditor ref={editor} key={`${editorKey}-${viewing?.v ?? "cur"}`} markdown={viewing?.md ?? form.script} accessToken={page.accessToken} disabled={!writable || Boolean(viewing)}
                onChange={markdown => { if (writable && !viewing && markdown !== form.script) edit({ script: markdown }); }} onError={message => page.setError(message)} />
            </div>
            {pickError ? <div className="yp-snote-pop" ref={placeAt(pickError)} role="alert"><span className="yp-errline">{pickError.text}</span>
              <button type="button" className="yp-btn yp-sm" onClick={() => setPickError(null)}>닫기</button></div> : null}
            {pick ? <form className="yp-snote-pop yp-snote-new" ref={placeAt(pick)} onSubmit={event => { event.preventDefault(); void addNote(); }}>
              <blockquote>{pick.quote.replace(/[*_~`]/g, "")}</blockquote>
              <textarea ref={noteInput} className="yp-in" value={pickNote} maxLength={1000} rows={3} aria-label="구간 의견" placeholder="이 구간을 어떻게 고치면 좋을지 적어 주세요"
                onChange={event => setPickNote(event.target.value)} onKeyDown={event => { if (event.key === "Escape") { event.stopPropagation(); setPick(null); } }} />
              <span className="yp-row-btns"><button type="submit" className="yp-btn yp-sm yp-pri" disabled={!pickNote.trim() || noteBusy}>{noteBusy ? "저장하는 중…" : "의견 저장"}</button>
                <button type="button" className="yp-btn yp-sm" onClick={() => setPick(null)}>취소</button></span>
            </form> : null}
            {peeked.length ? <div className="yp-snote-pop" ref={placeAt(peek!)} role="dialog" aria-label="이 구간의 의견">
              <ul className="yp-snote-list">{peeked.map(note => <li key={note.id} className="yp-snote">
                <div className="yp-snote-h"><b>{note.by}</b><span className={`yp-tag${note.state === "proposed" ? " yp-acc" : ""}`}>{note.state === "proposed" ? "수정안 도착" : "의견"}</span></div>
                <p className="yp-snote-t">{note.text}</p><p className="yp-hint yp-snote-m">v{note.v || "–"}에서 · {new Date(note.at).toLocaleString("ko-KR", { month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" })}</p></li>)}</ul>
              <span className="yp-row-btns"><span className="yp-hint">수정안 보기 · 반영은 아래 구간 의견에서 해요.</span><button type="button" className="yp-btn yp-sm" onClick={() => setPeek(null)}>닫기</button></span>
            </div> : null}
          </div>
          <p className="yp-hint"><Info size={12} aria-hidden="true" /> 마지막 20초는 최종 화면 자리로 비워 둬요.</p>
          {!viewing && (noteOn || form.notes?.length) ? <>
            {notesJob.status?.job?.status === "blocked" ? <JobLine job={notesJob} onRetry={() => askFor(notesJob.status?.job?.notes ?? [])} /> : null}
            <ScriptNotes notes={form.notes ?? []} script={form.script} editable={noting} busy={noteBusy} jobOpen={notesJob.open} inJob={inJob}
              onState={(id, state) => void notePatch({ noteState: { id, state } })} onApply={note => applyNotes([note.id])} onApplyAll={applyNotes} onAsk={askFor} onShow={showNote} projectId={project.id} format={ypFormat(plan)} /></> : null}
          {project.yp.topic.type === "live" ? <details className="yp-card" style={{ marginTop: 8 }}><summary style={{ padding: "8px 10px", cursor: "pointer", fontSize: 14 }}>촬영 콘티 ({shots.length}개)</summary>
            {shots.length ? <><table className="yp-shots"><thead><tr><th>문단</th><th>종류</th><th>내용</th><th>대사</th></tr></thead>
              <tbody>{shots.map((row, index) => <tr key={index}><td>{row.n || "—"}</td><td><span className={`yp-tag yp-shot-${row.kind === "B롤" ? "b" : row.kind === "인서트" ? "i" : "s"}`}>{row.kind}</span></td><td>{row.text || "—"}</td><td className="yp-muted">{row.line || "시작 전"}</td></tr>)}</tbody></table>
              <div className="yp-row-btns" style={{ margin: "0 10px 10px" }}><button type="button" className="yp-btn yp-sm" onClick={downloadShots}>엑셀로 내려받기 (CSV)</button></div></>
              : <p className="yp-hint" style={{ margin: "0 10px 10px" }}>원고 줄 맨 앞에 [샷] · [B롤] · [인서트]를 쓰면 여기에 문단 번호와 함께 모여요. 그 줄은 대사 · 길이 계산에서 빠져요.</p>}</details> : null}
          {paragraphs.length ? <details className="yp-card" style={{ marginTop: 8 }}><summary style={{ padding: "8px 10px", cursor: "pointer", fontSize: 14 }}>문단 번호 · {voiceSec && !viewing ? "음성 기준" : "예상"} 시각 ({paragraphs.length}문단)</summary>
            <ol className="yp-paras">{paragraphs.map(row => <li key={row.n}><b>{row.n}</b><time>{String(Math.floor(row.at / 60)).padStart(2, "0")}:{String(Math.floor(row.at % 60)).padStart(2, "0")}</time><span>{row.text}</span></li>)}</ol>
            <p className="yp-hint" style={{ margin: "0 10px 10px" }}>{voiceSec && !viewing ? `만든 음성 ${minSec(voiceSec)}을 글자 수로 나눈 시각이에요.` : pulling ? "공백 빼고 한 글자 0.148초로 센 시각이에요." : "분당 390자로 센 시각이에요."} 최종 영상은 오프닝 · 쉼이 더해져 조금 늦어요.</p></details> : null}
          {skippedRows.length ? <details className="yp-card yp-stylekeeps"><summary>목소리가 읽지 않는 줄 {skippedRows.length}개</summary>
            <ul>{skippedRows.map((line, i) => <li key={i}>{line}</li>)}</ul>
            <p className="yp-hint yp-skipped-hint">「썸네일: …」 「제목: …」 「[확인] …」처럼 메모로 보는 줄이에요. 읽어야 할 문장이 여기 있으면 맨 앞에 말을 하나 붙여 주세요.</p></details> : null}
          {checked.length && editable && !viewing ? <details className="yp-note yp-warn" role="status" style={{ display: "block" }}><summary style={{ cursor: "pointer" }}>원고 형식 검사에서 걸린 곳 {checked.length}건 — 고쳐야 제작·음성으로 넘어가요</summary>
            <ul style={{ margin: "6px 0 0", paddingLeft: 18, fontSize: 14 }}>{checked.map(issue => <li key={issue}>{issue}</li>)}</ul></details> : null}
          {!viewing ? <BracketLines lines={brackets} editable={writable} busy={noteBusy} replace={replaceLine} /> : null}
          {styled.length && editable && !viewing ? <details className="yp-note yp-warn yp-stylecheck" role="status" open><summary>말투 기계 검사에서 걸린 줄 {styled.length}개 — 고쳐야 제작·영상 만들기로 넘어가요</summary>
            <ul>{styled.map(hit => <li key={hit.line}>
              <b>{hit.rules.join(" · ")}</b> <span className="yp-muted">({hit.found.join(", ")})</span><br />{hit.line}
              {" "}<button type="button" className="yp-btn yp-sm" disabled={noteBusy} title="인용 안의 말처럼 그대로 둘 줄이면 눌러요. 누른 사람과 시각이 남아요."
                onClick={() => void notePatch({ styleKeep: { line: hit.line } })}>이 줄은 그대로 둠</button></li>)}</ul>
            <p className="yp-hint">규칙은 OS 문서 「원고 말투 기계 검사 규칙」에 있어요. 통과해도 좋은 원고라는 뜻은 아니에요. PD 체크표는 그대로 봐요.</p></details> : null}
          {keeps?.length && !viewing ? <details className="yp-card yp-stylekeeps"><summary>말투 기계 검사에서 그대로 둔 줄 {keeps.length}개</summary>
            <ul>{keeps.map(keep => <li key={keep.line}>{keep.line} <span className="yp-muted">· {keep.by} {new Date(keep.at).toLocaleString("ko-KR", { month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" })}</span></li>)}</ul></details> : null}
          {!viewing ? <ScriptReview2 page={page} outline={form} editable={writable} dirty={dirty} saving={noteBusy} saveDecision={notePatch} inJob={inJob} onRewrite={askFor} /> : null}
          {!viewing && form.script.trim() ? <PdCheck check={outline?.data.pdCheck} lines={news ? "news" : undefined} script={form.script} editable={editable} busy={noteBusy} save={notePatch} projectId={project.id} format={ypFormat(plan)}
            lengthNow={estimate && estimate.chars ? `예상 ${estimate.label}${estimate.verdict ? ` · ${estimate.verdict.text.split(" · ")[0]}` : ""}` : ""} /> : null}
          {!viewing && form.script.trim() && project ? <div className="yp-row-btns"><CanonFeedback projectId={project.id} format={ypFormat(plan)} label="원고 피드백을 정본에 반영" /></div> : null}
          {form.ai ? <details className="yp-card" open={notesOpen} onToggle={event => setNotesOpen((event.target as HTMLDetailsElement).open)} style={{ marginTop: 8 }}>
            <summary style={{ padding: "8px 10px", cursor: "pointer", fontSize: 14 }}>AI 작업 기록 보기</summary>
            {notesOpen ? <div style={{ padding: "0 12px 12px", fontSize: 14 }}>{([["자료", form.ai.materials], ["축", form.ai.axis], ["설계", form.ai.design], ["검토 기록", form.ai.review]] as const).map(([label, value]) =>
              <div key={label}><div className="yp-lbl">{label}</div><pre style={{ whiteSpace: "pre-wrap", margin: 0, fontFamily: "inherit" }}>{value}</pre></div>)}
              {form.ai.suggestions.length ? <><div className="yp-lbl">AI가 남긴 개선 제안</div><ul>{form.ai.suggestions.map(item => <li key={item}>{item}</li>)}</ul></> : null}</div> : null}
          </details> : null}
        </YpSection>
      </div>
      <aside className="yp-rside"><section className="yp-card"><div className="yp-rtabs"><button type="button" className={tab === "flow" ? "yp-on" : ""} onClick={() => setTab("flow")}>기획안</button><button type="button" className={tab === "refs" ? "yp-on" : ""} onClick={() => setTab("refs")}>참고 영상</button></div>
        <div className="yp-card-b">{tab === "flow" ? <>
          <div className="yp-muted" style={{ fontSize: 13, marginBottom: 6 }}>컨펌본 · 제목 A × 썸네일 A</div>
          <div className="yp-yt-pick"><YtLookPicker /></div>
          <YtCard page={page} thumb={confirmed?.A?.thumb} title={confirmed?.A?.title ?? ""} />
          {flowText(plan?.flow) ? <><div className="yp-lbl" style={{ marginTop: 10 }}>영상 흐름</div><FlowView md={plan?.flow} /></> : null}
          <ul className="yp-fl2" style={{ marginTop: 10 }}><li><b>{PLAN_FIELD.opening}</b>{plan?.opening || "—"}</li><li><b>{PLAN_FIELD.body}</b><div style={{ fontSize: 14, whiteSpace: "pre-wrap" }}>{plan?.body || "—"}</div></li><li><b>{PLAN_FIELD.closing}</b>{plan?.closing || "—"}</li></ul>
        </> : <ul className="yp-open-list">{[...project.yp.topic.refs, ...(plan?.extraRefs ?? [])].map((ref, index) => <li key={`${ref.url}-${index}`}><a href={ref.url} target="_blank" rel="noreferrer">{ref.title ?? refFacts(ref)?.title ?? ref.url}</a></li>)}
          {!project.yp.topic.refs.length && !plan?.extraRefs.length ? <li className="yp-pempty">없음</li> : null}</ul>}</div></section>
        <CanonRail refs={hasAiSource ? manuscriptVersion?.trace ?? legacySource?.trace : undefined} legacy={hasAiSource ? legacySource?.canonBundle : undefined} check={(viewing?.md ?? script).trim() ? (judgement ? (judgement.pass ? "두 번째 검수 통과" : "두 번째 검수 · 수정 필요") : "두 번째 검수 전") : undefined} pending={!form.script.trim()} /></aside></div>
      <SendDialog page={page} task="script" open={send} onClose={() => setSend(false)} job={job} defaults={{ minutes: form.spec.runtimeMin ?? 10, role: purpose, keyForm: keyFormName }} />
      <SendDialog page={page} task="viewpoint" open={askViewpoint} onClose={() => setAskViewpoint(false)} job={viewpointJob} defaults={{ role: ypPurposeNow(topicRole, plan, form.viewpoint), keyForm: keyFormName }} />
      <SendDialog page={page} task="script-notes" open={Boolean(ask?.ids.length)} onClose={() => setAsk(null)} job={notesJob} extra={ask?.ids.length ? { notes: ask.ids, ...(ask.fresh ? { fresh: true } : {}) } : undefined} />
    </> : null}
  </YpFrame>;
}
