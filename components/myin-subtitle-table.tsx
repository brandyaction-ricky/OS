"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { ApiRequestError } from "@/lib/api-client";
import { sheetCells, sheetCrop } from "@/lib/myin-scene-notes";
import { SUBTITLE_BREAK, joinQuotes, subtitleNotes, type SubtitleRow } from "@/lib/myin-subtitles";
import type { SceneSheets } from "./myin-scene-notes";
import { subtitleAt, type SubtitleState } from "./myin-subtitle-edit";

/** The 점검 시트 the scene pictures are cut from (none before the ③ preparation) and how to read them. */
export interface SubtitlePictures { sheets: SceneSheets | null; columns: 3 | 4; open: () => void }
const PER_SHEET = 12;
const linesOf = (texts: string[]) => texts.flatMap((text) => text.split("\n")).map((line) => line.trim()).filter(Boolean);
const same = (a: string[], b: string[]) => a.length === b.length && a.every((line, i) => line === b[i]);
/** Where two lines meet: a space, unless one is there. */
const joint = (before: string, after: string) => !before || !after || /\s$/.test(before) || /^\s/.test(after) ? "" : " ";

/**
 * 장면별 자막 표 (수정 요청 2026-12-30): each scene with the subtitles that start in it, one a line in a plain text box — so 줄바꿈 is the split,
 * 지우기 at a line's start the joining, and 되돌리기 · 한글 입력 are the browser's own. What is written is saved by itself a second later; the
 * times beside the lines come back with the save.
 */
export function MyinSubtitleTable({ state, title, pictures, send, onReload }: { state: SubtitleState; title: string; pictures: SubtitlePictures;
  send: (lines: string[]) => Promise<SubtitleState>; onReload: () => Promise<void> }) {
  // The scenes with their subtitles, as they were when the list was last read; saving what is typed here does not lay them out again.
  const layout = useMemo(() => {
    // Before the 장면 기획표 there are no scenes: a few sentences a box, times and subtitles only.
    const boxes = [{ n: 0, start: 0, at: "" }], scenes = state.scenes.length ? state.scenes : boxes;
    if (scenes === boxes) state.rows.reduce((held, row, k) => k && held >= 5 && state.rows[k - 1].stop ? (boxes.push({ n: 0, start: row.start, at: "" }), 1) : held + 1, 0);
    const groups = scenes.map(() => [] as string[]);
    for (const row of state.rows) groups[Math.max(0, scenes.findLastIndex((scene) => scene.start <= row.start + (scene.n ? 0.15 : 0)))].push(row.text);
    return { scenes, texts: groups.map((group) => group.join("\n")) };
  }, [state]);
  const [shown, setShown] = useState(layout);
  const [texts, setTexts] = useState(layout.texts);
  const [only, setOnly] = useState<Set<number> | null>(null);
  const [note, setNote] = useState<"" | "waiting" | "saving" | "saved">("");
  const [error, setError] = useState<{ text: string; moved: boolean } | null>(null);
  const latest = useRef(texts), mine = useRef(false), read = useRef(state), saved = useRef(state), timer = useRef(0), sending = useRef(false), composing = useRef(false);
  const boxes = useRef<(HTMLTextAreaElement | null)[]>([]);
  useEffect(() => {
    saved.current = state;
    if (read.current === state) return;
    read.current = state;
    if (mine.current) { mine.current = false; return; }   // what was typed here came back saved: the boxes already read so
    latest.current = layout.texts;
    setShown(layout); setTexts(layout.texts); setOnly(null); setNote(""); setError(null);
  }, [state, layout]);
  const push = async (join = false) => {
    window.clearTimeout(timer.current);
    if (sending.current || composing.current) { later(); return; }
    const lines = linesOf(latest.current);
    if (!join && same(lines, saved.current.rows.map((row) => row.text))) { setNote((now) => now === "waiting" ? "" : now); setError(null); return; }
    sending.current = true; mine.current = !join; setNote("saving"); setError(null);
    try {
      const next = await send(join ? joinQuotes(saved.current.rows.map((row) => row.text), saved.current.rows.map((row) => row.stop)) : lines);
      saved.current = next; sending.current = false;
      setNote("saved");
      if (!join && !same(linesOf(latest.current), lines)) later();
    } catch (reason) {
      sending.current = mine.current = false; setNote("");
      setError({ text: reason instanceof Error ? reason.message : "저장하지 못했어요.", moved: reason instanceof ApiRequestError && reason.code === "MYIN_SUBTITLES_MOVED" });
    }
  };
  const last = useRef(push);
  useEffect(() => { last.current = push; });
  const later = () => { window.clearTimeout(timer.current); timer.current = window.setTimeout(() => void last.current(), 900); };
  const dirty = !same(linesOf(texts), state.rows.map((row) => row.text));
  // Leaving the screen with a change still unsaved: save it, and ask before the tab closes.
  useEffect(() => () => { window.clearTimeout(timer.current); void last.current(); }, []);
  useEffect(() => {
    if (!dirty) return;
    const ask = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", ask);
    return () => window.removeEventListener("beforeunload", ask);
  }, [dirty]);

  const locked = !state.open || state.ownEngine;
  const change = (k: number, text: string) => {
    latest.current = latest.current.map((one, j) => j === k ? text : one);
    setTexts(latest.current); setNote("waiting"); later();
  };
  /** 지우기 where two lines meet: the browser would glue the words together, so a space is left between them (its own undo keeps working). */
  const keys = (k: number, event: React.KeyboardEvent<HTMLTextAreaElement>) => {
    const box = event.currentTarget, at = box.selectionStart;
    if (locked || event.nativeEvent.isComposing || event.keyCode === 229 || event.metaKey || event.ctrlKey || event.altKey || at !== box.selectionEnd) return;
    const meet = event.key === "Backspace" ? at - 1 : event.key === "Delete" ? at : -1;
    if (meet >= 0 && box.value[meet] === "\n") {
      event.preventDefault();
      const space = joint(box.value.slice(0, meet).split("\n").at(-1)!, box.value.slice(meet + 1).split("\n")[0]);
      box.setSelectionRange(meet, meet + 1);
      document.execCommand(space ? "insertText" : "delete", false, space || undefined);
    } else if (event.key === "Backspace" && at === 0) {
      // The first line of a scene goes up to the last line before it.
      let j = k - 1;
      while (j >= 0 && !(boxes.current[j] && latest.current[j].trim())) j--;
      const up = boxes.current[j];
      if (!up) return;
      event.preventDefault();
      const end = box.value.indexOf("\n"), first = end < 0 ? box.value : box.value.slice(0, end), space = joint(up.value, first);
      composing.current = true;   // two boxes change as one: nothing is saved in between
      if (box.value) { box.setSelectionRange(0, end < 0 ? box.value.length : end + 1); document.execCommand("delete"); }
      up.focus(); up.setSelectionRange(up.value.length, up.value.length);
      if (first) document.execCommand("insertText", false, space + first);
      up.setSelectionRange(up.value.length - first.length, up.value.length - first.length);
      composing.current = false;
    }
  };

  // Each written line's subtitle as last saved: by its place from the start, or from the end past what is being changed.
  const all = linesOf(texts), rows = state.rows;
  const rowOf = (j: number) => { const back = rows.length - all.length + j; return rows[j]?.text === all[j] ? j : rows[back]?.text === all[j] ? back : -1; };
  const breaks = state.issues.filter((issue) => issue.note === SUBTITLE_BREAK).map((issue) => issue.row);
  // 글자 수 · 표시 시간은 지금 자막으로 다시 세고, the check list's other lines are kept without the words they repeat.
  const notesOf = (k: number) => [...state.issues.filter((issue) => issue.row === k && !/^(표시|읽기 속도|\d+자)/.test(issue.note)).map((issue) => issue.note.replace(/ '.*$/, "")), ...subtitleNotes(rows[k])];
  const cells = pictures.sheets ? sheetCells(pictures.sheets) : [];
  const picture = (n: number, at: string) => {
    const cell = pictures.sheets?.scenes[n - 1]?.at === at ? cells.indexOf(n) : -1, url = pictures.sheets?.urls[Math.floor(cell / PER_SHEET)];
    // eslint-disable-next-line @next/next/no-img-element -- short-lived signed URLs from private storage; one sheet image cut by CSS
    return cell < 0 || !url ? null : <div className="yt-scene-cell"><img src={url} alt={`장면 ${n}`} loading="lazy" style={sheetCrop(cell % PER_SHEET, pictures.columns, PER_SHEET)} /></div>;
  };
  let line = 0;
  const scenes = shown.scenes.map((scene, k) => {
    const written = (texts[k] ?? "").split("\n"), marks = written.map((text) => text.trim() ? rowOf(line++) : -1);
    return { ...scene, k, written, marks };
  });
  const showBroken = () => setOnly(new Set(scenes.filter(({ marks }) => marks.some((k) => breaks.includes(k) || breaks.includes(k - 1))).map(({ k }) => k)));
  const pictured = scenes.some(({ n, at }) => picture(n, at));
  const download = () => {
    const cell = (value: string) => `"${(/^[=+\-@]/.test(value) ? `'${value}` : value).replaceAll('"', '""')}"`;
    const placeOf = (row: SubtitleRow) => state.scenes[Math.max(0, state.scenes.findLastIndex((scene) => scene.start <= row.start + 0.15))]?.n ?? "";
    const table = [["장면", "시작", "끝", "자막", "확인할 점"], ...rows.map((row, k) => [String(placeOf(row)), row.start.toFixed(2), row.end.toFixed(2), row.text, notesOf(k).join(" · ")])];
    const link = document.createElement("a");
    link.href = URL.createObjectURL(new Blob([`\ufeff${table.map((row) => row.map(cell).join(",")).join("\r\n")}`], { type: "text/csv;charset=utf-8" }));
    link.download = `${(title.replace(/[\\/:*?"<>|]/g, " ").trim() || "영상").slice(0, 60)} 장면별 자막.csv`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 60_000);
  };
  return <>
    {locked ? null : <p className="yt-note">한 줄이 자막 하나예요. Enter를 누르면 그 자리에서 둘로 나뉘고, 줄 맨 앞에서 Delete(윈도우는 Backspace)를 누르면 윗줄과 합쳐져요. 저절로 저장되고, 뜨는 시각은 목소리에 맞춰 정해져요. 목소리는 그대로이고 비용도 들지 않아요.</p>}
    <div className="yt-cap-bar">
      <div className="yp-seg2" role="group" aria-label="볼 자막">
        <button type="button" className={only ? "" : "yp-on"} aria-pressed={!only} onClick={() => setOnly(null)}>전체</button>
        <button type="button" className={only ? "yp-on" : ""} aria-pressed={Boolean(only)} onClick={showBroken}>말이 끊긴 곳만 {breaks.length}</button></div>
      {breaks.length && !locked ? <button type="button" className="secondary-button compact" disabled={dirty || note === "saving"} onClick={() => void push(true)}>끊긴 말 {breaks.length}곳 한 자막으로 모으기</button> : null}
      <button type="button" className="secondary-button compact" disabled={dirty} onClick={download}>표 내려받기</button>
      <small role="status">{note === "waiting" || note === "saving" ? "저장하는 중…" : note === "saved" ? "저장했어요" : ""}</small></div>
    {error ? <p className="inline-alert danger" role="alert">{error.text} <button type="button" className="secondary-button compact" onClick={() => void (error.moved ? onReload() : push())}>{error.moved ? "자막 다시 불러오기" : "다시 저장"}</button></p> : null}
    {only && !only.size ? <p>말이 끊긴 자막이 없어요.</p> : null}
    <ol className={`yt-caps${pictured ? " yt-pictured" : ""}`}>{scenes.filter(({ k }) => !only || only.has(k)).map(({ k, n, start, at, written, marks }) => <li key={k}>
      {n ? <div className="yt-cap-no"><strong>장면 {n}</strong><small>{subtitleAt(start)}</small></div> : null}
      {pictured ? picture(n, at) ?? <span /> : null}
      <div className="yt-cap-lines">
        <div className="yt-cap-times" aria-hidden="true">{marks.map((mark, j) => <span key={j} className={mark >= 0 && notesOf(mark).length ? "yt-bad" : ""}>{mark < 0 ? "·" : subtitleAt(rows[mark].start)}</span>)}</div>
        <textarea ref={(box) => { boxes.current[k] = box; }} className="yp-in" aria-label={n ? `장면 ${n} 자막` : "자막"} wrap="off" spellCheck={false} rows={written.length} readOnly={locked} value={texts[k] ?? ""}
          placeholder="앞 자막이 이어져요" onChange={(event) => change(k, event.target.value)} onKeyDown={(event) => keys(k, event)} onBlur={() => void last.current()}
          onCompositionStart={() => { composing.current = true; }} onCompositionEnd={() => { composing.current = false; later(); }} />
        {marks.some((mark) => mark >= 0 && notesOf(mark).length) ? <ul>{marks.map((mark, j) => mark >= 0 && notesOf(mark).length ? <li key={j}>{written.length > 1 ? `${j + 1}번째 줄 · ` : ""}{notesOf(mark).join(" · ")}</li> : null)}</ul> : null}
      </div></li>)}</ol>
  </>;
}
