"use client";
import { useState } from "react";
import { apiRequest } from "@/lib/api-client";
import { R5_PARTS } from "@/lib/myin-parts";
import { CostTag, tokenEstimate, useCostModels } from "./cost-notice";
import type { SceneMark } from "./youtube-process-data";
import { errorMessage } from "./youtube-process-data";
import { useSession } from "./session-provider";

// 고치기 (채널 스타일 보드 설계 v0.1 1단계 ④): the storyboard scenes of this version as a strip (number · r5 part · 12-second alert); a scene
// opens its part card, and 「말로 고치기」 turns the person's words into a part number and numbers. The fix itself is a 최종 검토 note — the
// editing AI takes it like any other — so nothing new reaches the video; 「채널 묶음에도」 also keeps it on the channel bundle (draft).
const LONG = 12;
const fmt = (seconds: number) => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, "0")}`;
interface Preview { part: string; aspect: string; change: string; line: string; channel: string | null; scope: string | null }

export function StyleFixPanel({ projectId, marks, duration, time, onSeek, onNote }: {
  projectId: string; marks: SceneMark[]; duration: number; time: number; onSeek: (seconds: number) => void;
  onNote: (text: string, t: number) => Promise<boolean>;
}) {
  const { accessToken, demo } = useSession();
  const haiku = useCostModels().haiku;
  const [picked, setPicked] = useState<number | null>(null);
  const [words, setWords] = useState("");
  const [preview, setPreview] = useState<Preview | null>(null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState("");
  const [error, setError] = useState("");
  if (!marks.length || !duration) return null;
  const scenes = marks.map((mark, index) => ({ ...mark, end: marks[index + 1]?.start ?? duration }));
  const here = scenes.filter(scene => scene.start <= time + 0.05).at(-1);
  const scene = scenes.find(row => row.n === picked) ?? null;
  const parts = scene?.part ? scene.part.split("→").map(id => id.trim()).filter(Boolean) : [];
  const long = scenes.filter(row => row.end - row.start > LONG).length;

  const open = (n: number) => { const row = scenes.find(item => item.n === n); setPicked(n); setPreview(null); setDone(""); setError(""); if (row) onSeek(row.start); };
  const ask = async () => {
    if (!scene || !words.trim()) return;
    setBusy(true); setError(""); setDone("");
    try {
      setPreview(demo || !accessToken
        ? { part: parts[0] ?? "", aspect: "크기", change: "강조어 크기 1.0 → 1.3배", line: "강조어가 작아서 잘 안 보여요. 1.3배로 키워 주세요.", channel: "브랜디액션", scope: "view" }
        : await apiRequest<Preview>("/api/v1/content/youtube/style-board", { method: "POST", token: accessToken,
          body: JSON.stringify({ action: "preview", projectId, scene: scene.n, part: scene.part ?? "", text: words.trim() }) }));
    } catch (reason) { setError(errorMessage(reason)); } finally { setBusy(false); }
  };
  const send = async (toKit: boolean) => {
    if (!scene || !preview) return;
    setBusy(true); setError("");
    try {
      const note = `${scene.n}장면${preview.part ? ` ${preview.part}` : ""} · ${preview.change}${preview.line ? ` — ${preview.line}` : ""}`;
      if (!await onNote(note, Math.round(scene.start * 10) / 10)) return;
      let tail = toKit ? " 채널 묶음 초안에도 적었어요 (대표가 확정하면 다음 영상부터)." : "";
      if (!demo && accessToken) {
        const logged = await apiRequest<{ kept: boolean; proposal: { count: number } | null }>("/api/v1/content/youtube/style-board", { method: "POST", token: accessToken,
          body: JSON.stringify({ action: "log", projectId, part: preview.part, aspect: preview.aspect, change: preview.change, toKit }) }).catch(() => null);
        if (logged?.proposal) tail += ` 같은 지적이 영상 ${logged.proposal.count}편에서 나와, 채널 기본값을 바꾸자는 제안을 대표께 올렸어요.`;
      }
      setDone(`의견으로 남겼어요. 영상 편집 AI가 이 의견을 읽고 고쳐요.${tail}`);
      setWords(""); setPreview(null);
    } catch (reason) { setError(errorMessage(reason)); } finally { setBusy(false); }
  };

  return <div className="yp-card yp-fxw">
    <div className="yp-card-h"><b>장면 줄 · 고치기</b><span className="yp-muted yp-sb-small">장면 {scenes.length}개{long ? ` · 12초 넘는 장면 ${long}개` : ""}</span></div>
    <div className="yp-card-b">
      <div className="yp-fx-strip" role="group" aria-label="장면 줄">
        {scenes.map(row => {
          const over = row.end - row.start > LONG;
          return <button key={row.n} type="button" aria-pressed={picked === row.n} className={`yp-fx-scene yp-fx-w${Math.min(3, Math.floor((row.end - row.start) / 4))}${over ? " yp-long" : ""}${picked === row.n ? " yp-on" : here?.n === row.n && picked === null ? " yp-on" : ""}`}
            title={`${row.n}장면 · ${fmt(row.start)}${row.part ? ` · ${row.part}` : ""}${over ? ` · ${Math.round(row.end - row.start)}초 (12초 넘음)` : ""}`}
            onClick={() => open(row.n)}>{over ? "⚠ " : ""}{row.n}{row.part ? ` ${row.part.split("→")[0]}` : ""}</button>;
        })}
      </div>
      {scene ? <div className="yp-fx">
        <div className="yp-fx-card">
          <div>
            <p className="yp-sb-mb"><b>{scene.n}장면</b> <span className="yp-muted">{fmt(scene.start)}–{fmt(scene.end)} · {Math.round(scene.end - scene.start)}초</span>
              {scene.end - scene.start > LONG ? <span className="yp-tag yp-warn yp-sb-ml">12초 넘음 · 그림이 오래 멈춰 있어요</span> : null}</p>
            {parts.length ? parts.map(id => <p key={id} className="yp-sb-row"><span className="yp-tag yp-acc">{id}</span> {R5_PARTS.find(part => part.id === id)?.name ?? "엔진 도식"}</p>)
              : <p className="yp-muted">이 장면은 부품 번호가 없어요 (사진 · B-roll 등)</p>}
          </div>
          <div className="yp-fx-ask">
            <label htmlFor="yp-fx-words" className="yp-sb-13">말로 고치기</label>
            <textarea id="yp-fx-words" className="yp-in" rows={2} value={words} maxLength={500} onChange={event => { setWords(event.target.value); setPreview(null); }}
              placeholder="예: 강조 글자가 작아서 안 보여요 / 그림이 말보다 먼저 나와요" />
            <div className="yp-row-btns"><button type="button" className="yp-btn yp-sm" disabled={busy || !words.trim()} onClick={() => void ask()}>{busy && !preview ? "바꾸는 중…" : "부품 번호와 숫자로 바꾸기"}</button>
              <CostTag kind="paid" amount={tokenEstimate(haiku, 2_000, 600)} /></div>
          </div>
        </div>
        {preview ? <div className="yp-fx-ai">
          <b>{scene.n}장면{preview.part ? ` ${preview.part}` : ""} · {preview.change}</b>
          {preview.line ? <div className="yp-muted">{preview.line}</div> : null}
          <div className="yp-row-btns yp-sb-mt">
            <button type="button" className="yp-btn yp-sm yp-pri" disabled={busy} onClick={() => void send(false)}>이 영상만 고치기</button>
            <button type="button" className="yp-btn yp-sm" disabled={busy || !preview.part || !preview.channel} title={preview.channel ? `「${preview.channel}」 묶음 초안의 ${preview.part} 메모도 바꿔요` : "이 영상은 채널 묶음이 없어요"}
              onClick={() => void send(true)}>채널 묶음에도 반영</button>
          </div>
        </div> : null}
      </div> : <p className="yp-hint yp-sb-mt">장면을 누르면 그 자리로 가고, 그 장면의 부품 카드가 열려요. ⚠는 12초가 넘는 장면이에요.</p>}
      {done ? <p className="yp-muted yp-sb-mt yp-sb-13">{done}</p> : null}
      {error ? <p className="yp-errline yp-sb-mt">{error}</p> : null}
    </div>
  </div>;
}
