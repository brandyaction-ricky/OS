"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { Maximize2, Scissors, X } from "lucide-react";
import { apiRequest } from "@/lib/api-client";
import { SUPABASE_URL } from "@/lib/config";
import { editorScreenDoc } from "@/lib/editor-screen-doc";
import { useCostConfirm, useCostModels, voiceEstimate } from "./cost-notice";
import { md } from "./youtube-process-frame";

const ROUTE = "/api/v1/content/youtube-automation/editor";
const STORE = "editor-screen:";
type Lock = { name: string; pc: string; since: string } | null;
type Screen = { versions: { name: string }[]; lock: Lock; saves: { list: unknown[]; pending: { label: string } | null }; edits: { status: string }[] };

/** Who is editing, a 완성 on its way, hand edits not in a final yet — the same few words on the 제작 tab and over the screen. */
function ScreenTags({ s }: { s: Screen }) {
  const waiting = s.edits.filter(e => e.status === "queued").length;
  return <>
    {s.lock ? <span className="yp-tag yp-acc">{s.lock.name} 편집 중</span> : null}
    {s.saves.pending ? <span className="yp-tag yp-warn">{s.saves.pending.label} 완성 중</span>
      : waiting ? <span className="yp-tag yp-warn">완성 전 손 편집 {waiting}개</span> : null}
  </>;
}

/**
 * 편집 화면 이식 ② (2026-11-05, 대표 결정 「그대로 띄우기」): the editor screen made on a member's computer opens over the 제작 tab, in a
 * sandboxed frame. The frame asks this page for everything (public/editor-screen-shim.js); this page answers from the OS with the
 * viewer's own sign-in, only for the asks below. It opens once the editing computer has put a version's files up.
 */
export function EditorScreenEntry({ token, projectId, title, onFinal, finals = 0, inline = false, paidOk = false }: { token: string | null; projectId: string; title: string; onFinal: () => void;
  /** Finished versions in 제작: after the first one the card stays (로건 11-13: it vanished once v1 replaced the scene pictures). */ finals?: number;
  /** 로건 11-13 「제작 탭 = 편집 화면 하나」: the screen sits in the page once it has a version (크게 보기 puts it over the window). */ inline?: boolean;
  /** The paid steps were approved when the video started: the first 「완성」 asks no more. */ paidOk?: boolean }) {
  const [screen, setScreen] = useState<Screen | null>(null);
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const read = useCallback(() => {
    if (!token) return () => undefined;
    let live = true;
    apiRequest<Screen>(`${ROUTE}?projectId=${projectId}&view=screen`, { token }).then(s => { if (live) setScreen(s); }, () => undefined);
    return () => { live = false; };
  }, [token, projectId]);
  useEffect(read, [read]);
  // In the page the screen comes as soon as the scene pictures (v0) are up: read again every 30 seconds until it has a version.
  const waiting = inline && !screen?.versions.length;
  useEffect(() => {
    if (!waiting) return;
    const timer = window.setInterval(() => void read(), 30_000);
    return () => window.clearInterval(timer);
  }, [waiting, read]);
  const close = useCallback(() => { setOpen(false); read(); button.current?.focus(); }, [read]);
  // Nothing to show until a computer opened the editor or put files up.
  if (!token || !screen || (!screen.versions.length && !screen.lock && !finals)) return null;
  const ready = screen.versions.length > 0;
  if (inline && ready) return <EditorScreen token={token} projectId={projectId} title={title} first={screen} onState={setScreen} onFinal={onFinal} onClose={read} inline paidOk={paidOk} />;
  // 장면 그림 v0: before the first final the screen holds each scene's picture; 완성 makes the moving video (v1) in the OS.
  const draft = !screen.saves.list.length && screen.versions.some(v => v.name === "v0");
  return <><div className="yp-card yp-escreen-entry">
    <div className="yp-card-b yp-escreen-row">
      <Scissors size={18} aria-hidden="true" />
      <div className="yp-escreen-txt">
        <b>편집 화면</b>
        <span className="yp-muted">{draft ? "장면 그림으로 먼저 고쳐요. 「완성」을 누르면 움직이는 첫 최종본(v1)을 만들어요." : ready ? "손으로 자르고 옮긴 뒤 「완성」을 누르면 새 최종본이 돼요."
          : finals ? `최종본 v${finals}은 아래 「지금 단계」에서 바로 재생돼요. 고칠 곳은 최종 검토에서 그 시간에 의견으로 남기면 돼요. 이 화면은 편집기를 설치한 컴퓨터에서 편집기를 켰을 때만 열려요.` : "편집하는 컴퓨터가 편집 재료를 올리면 열 수 있어요."}</span>
        <div className="yp-escreen-tags"><ScreenTags s={screen} /></div>
      </div>
      <button ref={button} type="button" className="yp-btn yp-pri" disabled={!ready} onClick={() => setOpen(true)}>편집 화면 열기</button>
    </div>
  </div>
  {open ? <EditorScreen token={token} projectId={projectId} title={title} first={screen} onState={setScreen} onFinal={onFinal} onClose={close} paidOk={paidOk} /> : null}</>;
}

/** A finished version exists (the screen's 완성 then confirms an edit on the editing computer, no paid step in the OS). */
const hasFinal = (s: Screen) => s.saves.list.length > 0;

function EditorScreen({ token, projectId, title, first, onState, onFinal, onClose, inline = false, paidOk = false }: { token: string; projectId: string; title: string; first: Screen;
  onState: (s: Screen) => void; onFinal: () => void; onClose: () => void; inline?: boolean; paidOk?: boolean }) {
  const frame = useRef<HTMLIFrameElement>(null);
  const lock = useRef<Lock>(first.lock);
  const [doc, setDoc] = useState<string | null>(null);
  const [made, setMade] = useState<{ by: string | null; at: string | null } | null>(null);
  const [error, setError] = useState("");
  const [tries, setTries] = useState(0);
  const [screen, setScreen] = useState(first);
  // The screen asked for the whole window (its own full-screen button where the browser's is not allowed): the bar steps aside.
  const [full, setFull] = useState(false);
  // In the page (inline): 크게 보기 puts the same frame over the window, so nothing in it is lost; 작게 보기 brings it back.
  const [big, setBig] = useState(false);
  const over = !inline || big;
  // 장면 그림 v0's 완성 starts paid steps (구독 대사 voice, the full render): asked here, over the screen, before it goes.
  const cost = useCostConfirm(), { myinVoice } = useCostModels();
  const beforeFinal = useRef(!hasFinal(first));

  useEffect(() => {
    let live = true;
    setError(""); setDoc(null);
    apiRequest<{ files: Record<string, string>; by: string | null; at: string | null }>(`${ROUTE}?projectId=${projectId}&view=screen_code`, { token }).then(code => {
      if (!live) return;
      const store: Record<string, string> = {};
      try { for (const key of Object.keys(localStorage)) if (key.startsWith(STORE)) store[key.slice(STORE.length)] = localStorage.getItem(key) ?? ""; } catch { /* the screen starts with its defaults */ }
      const page = editorScreenDoc(code.files, { origin: location.origin, storage: SUPABASE_URL, store });
      if (!page) setError("편집 화면 파일이 아직 OS에 없어요. 화면을 만든 분이 올리면 열려요.");
      else { setDoc(page); setMade({ by: code.by, at: code.at }); }
    }, reason => { if (live) setError(reason instanceof Error ? reason.message : "편집 화면을 열지 못했어요."); });
    return () => { live = false; };
  }, [token, projectId, tries]);

  // The page behind does not scroll while the screen is over it (Esc stays the screen's own key).
  useEffect(() => {
    if (!over) return;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = overflow; };
  }, [over]);

  const answer = useCallback(async (op: string, body: Record<string, unknown>) => {
    const get = <T,>(query: string) => apiRequest<T>(`${ROUTE}?projectId=${projectId}&${query}`, { token });
    const post = <T,>(action: string, rest: Record<string, unknown>) => apiRequest<T>(ROUTE, { token, method: "POST", body: JSON.stringify({ action, projectId, ...rest }) });
    if (op === "state") { const s = await get<Screen>("view=screen"); lock.current = s.lock; beforeFinal.current = !hasFinal(s); setScreen(s); onState(s); return s; }
    if (op === "files") return get(`view=screen_files&version=${encodeURIComponent(String(body.version))}`);
    if (op === "edit") return { id: (await post<{ orderId: string }>("order", { text: String(body.text || "손 편집"), ...(body.version ? { version: body.version } : {}), manual: body.manual })).orderId };
    if (op === "cancel") return post("edit_cancel", { orderId: body.id });
    if (op === "save") {
      if (beforeFinal.current && !paidOk && !await cost.confirm({ model: myinVoice, amount: voiceEstimate("가".repeat(600), myinVoice).krw, upTo: true,
        detail: "구독 대사 음성(300자까지, 끊긴 문장은 한 번 더)을 만들고 1080p 30fps 전체 영상까지 이어서 만들어요", ok: "완성하기" }))
        throw new Error("완성을 취소했어요.");
      return post("save", {});
    }
    if (op === "base") return post("base", { version: body.version ?? null });
    if (op === "say") return { id: (await post<{ sayId: string }>("say", { sentences: [String(body.text ?? "")], takes: 3 })).sayId };
    if (op === "say_status") return post("say_status", { sayId: body.id });
    if (op === "image") {
      // A picture goes where the editing computer's own pictures go: only the person who opened the editor on it can put one.
      const file = body.file, pc = lock.current?.pc;
      if (!(file instanceof Blob)) throw new Error("사진 파일이 아니에요.");
      if (!pc) throw new Error("편집하는 컴퓨터에서 편집기를 열었을 때만 사진을 넣을 수 있어요.");
      const slot = await post<{ file: string; path: string; uploadUrl: string }>("image_upload", { pc, type: file.type });
      const put = await fetch(slot.uploadUrl, { method: "PUT", headers: { "content-type": file.type, "x-upsert": "true" }, body: file });
      if (!put.ok) throw new Error("사진을 올리지 못했어요.");
      return { file: (await post<{ file: string }>("image_saved", { pc, file: slot.file, path: slot.path })).file };
    }
    throw new Error("OS 편집 화면에서는 아직 못 쓰는 기능이에요.");
  }, [token, projectId, onState, cost, myinVoice, paidOk]);

  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      const win = frame.current?.contentWindow, d = event.data;
      if (!win || event.source !== win || !d) return;
      if (typeof d.fs === "boolean") { setFull(d.fs); return; }
      if (d.os !== "editor" || typeof d.op !== "string") return;
      if (d.op === "store") {
        try { if (d.body?.value == null) localStorage.removeItem(STORE + d.body?.key); else localStorage.setItem(STORE + d.body.key, String(d.body.value).slice(0, 2000)); } catch { /* kept for this visit only */ }
        return;
      }
      if (d.op === "final") { onFinal(); return; }
      answer(d.op, d.body ?? {}).then(result => win.postMessage({ os: "editor", id: d.id, result }, "*"),
        reason => win.postMessage({ os: "editor", id: d.id, error: reason instanceof Error ? reason.message : "OS에 닿지 않아요.", status: (reason as { status?: number }).status ?? 500 }, "*"));
    };
    addEventListener("message", onMessage);
    return () => removeEventListener("message", onMessage);
  }, [answer, onFinal]);

  return <div className={over ? "yp-escreen" : "yp-escreen yp-escreen-inline"} role={over ? "dialog" : "region"} aria-modal={over ? true : undefined} aria-label={`${title} 편집 화면`}>
    {full ? null : <div className="yp-escreen-bar">
      <Scissors size={16} aria-hidden="true" />
      <b title={title}>{title}</b>
      <ScreenTags s={screen} />
      <span className="yp-sp" />
      {made?.at ? <span className="yp-muted yp-escreen-made" title={made.by ? `${made.by}님이 올린 편집 화면` : undefined}>화면 {md(made.at)} 올림</span> : null}
      {inline ? <button type="button" className="yp-btn yp-sm" onClick={() => setBig(on => !on)}>{big ? <><X size={14} aria-hidden="true" /> 작게 보기</> : <><Maximize2 size={14} aria-hidden="true" /> 크게 보기</>}</button>
        : <button type="button" className="yp-btn yp-sm" onClick={onClose}><X size={14} aria-hidden="true" /> 닫기</button>}
    </div>}
    {doc ? <iframe ref={frame} title={`${title} 편집 화면`} srcDoc={doc} sandbox="allow-scripts allow-modals" allow="fullscreen; clipboard-write" allowFullScreen
      onLoad={() => { if (over) frame.current?.focus(); }} />
      : <div className="yp-escreen-wait" role={error ? "alert" : "status"}>
        {error ? <><span>{error}</span><button type="button" className="yp-btn" onClick={() => setTries(n => n + 1)}>다시 열기</button></> : <span>편집 화면을 여는 중이에요…</span>}
      </div>}
    {cost.element}
  </div>;
}
