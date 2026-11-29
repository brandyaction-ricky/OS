"use client";

import { useCallback, useEffect, useId, useRef, useState } from "react";
import { Sparkles } from "lucide-react";
import { apiRequest } from "@/lib/api-client";
import { imageEstimate } from "@/lib/cost";
import type { VideoImageInput, VideoImageResult, VideoImageTarget } from "@/lib/video-scene-images";
import { CostTag, useCostConfirm, useCostModels } from "./cost-notice";
import "./video-scene-image-generator.css";

const API = "/api/v1/content/video-images";
const message = (error: unknown) => error instanceof Error ? error.message : "이미지 작업을 처리하지 못했어요.";

/** Mount with a target key. Generation saves a candidate; only onApply changes the video. */
export function VideoSceneImageGenerator({ target, initialPrompt, narration = "", aspect: initialAspect, token, demo = false, disabled = false, applyLabel = "이 장면에 적용", onApply }: {
  target: VideoImageTarget; initialPrompt: string; narration?: string; aspect: VideoImageInput["aspect"];
  token: string | null; demo?: boolean; disabled?: boolean; applyLabel?: string; onApply: (image: File) => Promise<void>;
}) {
  const label = useId(), cost = useCostConfirm(), models = useCostModels();
  const [prompt, setPrompt] = useState(initialPrompt.slice(0, 3000)), [aspect, setAspect] = useState(initialAspect);
  const [quality, setQuality] = useState<VideoImageInput["quality"]>("medium");
  const [rows, setRows] = useState<VideoImageResult[]>([]), [selected, setSelected] = useState("");
  const [busy, setBusy] = useState(""), [error, setError] = useState(""), [notice, setNotice] = useState("");
  const locked = useRef(false), mounted = useRef(true), requestId = useRef<{ id: string; input: string } | null>(null);
  const targetKey = JSON.stringify(target);
  const url = `${API}?target=${encodeURIComponent(targetKey)}`;
  const refresh = useCallback(async () => {
    if (demo || !token) return;
    const result = await apiRequest<{ images: VideoImageResult[] }>(url, { token });
    if (mounted.current) setRows(result.images);
  }, [demo, token, url]);
  useEffect(() => {
    mounted.current = true;
    void refresh().catch(reason => { if (mounted.current) setError(message(reason)); });
    return () => { mounted.current = false; };
  }, [refresh]);
  const active = rows.some(row => row.activeUntil && row.activeUntil > Date.now());
  useEffect(() => {
    if (!active) return;
    const timer = window.setInterval(() => void refresh().catch(reason => setError(message(reason))), 5000);
    return () => window.clearInterval(timer);
  }, [active, refresh]);
  const upsert = (row: VideoImageResult) => {
    if (!mounted.current) return;
    setRows(old => [row, ...old.filter(item => item.id !== row.id)].slice(0, 12)); setSelected(row.id);
  };
  const generate = async (retry?: VideoImageResult) => {
    if (locked.current || disabled || demo || !token) return;
    locked.current = true; setBusy("confirm"); setError(""); setNotice("");
    let candidate = retry;
    try {
      const chosenQuality = retry?.input.quality ?? quality;
      if (!await cost.confirm({ model: models.image, amount: imageEstimate(models.image, chosenQuality, 0),
        detail: "장면 이미지 1장", note: retry ? "다시 생성하면 비용이 발생할 수 있어요. 기존 장면 이미지는 적용 전까지 유지돼요." : "생성 결과를 확인한 뒤 장면에 적용해요.", ok: "이미지 생성" })) return;
      setBusy("generate");
      if (!candidate) {
        const input: VideoImageInput = { target, prompt: prompt.trim(), narration: narration.slice(0, 3000), aspect, quality };
        const serialized = JSON.stringify(input);
        if (requestId.current?.input !== serialized) requestId.current = { id: crypto.randomUUID(), input: serialized };
        candidate = await apiRequest<VideoImageResult>(url, { method: "POST", token, body: JSON.stringify({ action: "create", id: requestId.current.id, input }) });
        upsert(candidate); requestId.current = null;
      }
      upsert(await apiRequest<VideoImageResult>(url, { method: "POST", token, body: JSON.stringify({ action: "generate", id: candidate.id, version: candidate.version }) }));
      if (mounted.current) setNotice("이미지가 준비됐어요. 확인 후 장면에 적용해 주세요.");
    } catch (reason) {
      if (mounted.current) setError(message(reason));
      // Read recovery only: a lost response must never automatically start another paid attempt.
      if (candidate) await apiRequest<VideoImageResult>(`${API}?id=${candidate.id}`, { token }).then(upsert, () => undefined);
    } finally { locked.current = false; if (mounted.current) setBusy(""); }
  };
  const chosen = rows.find(row => row.id === selected) ?? rows[0];
  const apply = async () => {
    if (!chosen?.url || locked.current || disabled) return;
    locked.current = true; setBusy("apply"); setError(""); setNotice("");
    try {
      // Refresh signed URLs before using an older result. Never send a browser-provided URL to a server fetch proxy.
      const latest = await apiRequest<VideoImageResult>(`${API}?id=${chosen.id}`, { token });
      if (!latest.url) throw new Error("이미지가 아직 준비되지 않았어요.");
      const response = await fetch(latest.url);
      if (!response.ok) throw new Error("이미지를 내려받지 못했어요. 다시 시도해 주세요.");
      await onApply(new File([await response.blob()], `scene-${target.scene || "image"}.png`, { type: "image/png" }));
      if (mounted.current) setNotice("장면에 적용하고 저장했어요.");
    } catch (reason) { if (mounted.current) setError(message(reason)); }
    finally { locked.current = false; if (mounted.current) setBusy(""); }
  };
  return <section className="video-image-generator" aria-labelledby={label}>
    <header><strong id={label}><Sparkles size={16} aria-hidden="true" /> AI로 장면 이미지 만들기</strong><span>요청 → 미리보기 → 적용</span></header>
    <p>장면 설명을 바탕으로 이미지 한 장을 만들어요. 적용하기 전까지 기존 이미지는 유지됩니다.</p>
    <label>이미지 요청<textarea rows={3} maxLength={3000} value={prompt} disabled={Boolean(busy) || disabled}
      placeholder="화면에 보여줄 대상, 행동, 배경과 원하는 느낌을 적어 주세요." onChange={event => setPrompt(event.target.value)} /></label>
    {narration && <details><summary>함께 참고할 장면 내용</summary><p>{narration}</p></details>}
    <details><summary>이미지 설정 · {aspect} · {quality === "medium" ? "기본 품질" : "고화질"}</summary><div className="video-image-options">
      <label>이미지 비율<select value={aspect} disabled={Boolean(busy) || disabled} onChange={e => setAspect(e.target.value as typeof aspect)}>
        <option value="9:16">세로 9:16</option><option value="16:9">가로 16:9</option><option value="1:1">정사각형 1:1</option><option value="4:5">피드 4:5</option>
      </select></label>
      <label>품질<select value={quality} disabled={Boolean(busy) || disabled} onChange={e => setQuality(e.target.value as typeof quality)}><option value="medium">기본</option><option value="high">고화질</option></select></label>
    </div></details>
    <div className="video-image-options">
      <CostTag kind="paid" what="이미지 1장" amount={imageEstimate(models.image, quality, 0)} />
      <button type="button" className="primary-button" disabled={Boolean(busy) || active || disabled || demo || !token || prompt.trim().length < 2} onClick={() => void generate()}>새 이미지 만들기</button>
    </div>
    {demo && <p>체험 화면에서는 요청 내용을 살펴볼 수 있어요. 실제 생성은 로그인 후 사용할 수 있습니다.</p>}
    {(busy === "generate" || active) && <p role="status">이미지를 생성하고 있어요. 몇 분 걸릴 수 있습니다. 화면을 다시 열어도 저장된 결과를 확인할 수 있어요.</p>}
    {!!rows.length && <div className="video-image-results">
      <label>내 생성 기록<select value={chosen?.id ?? ""} disabled={Boolean(busy)} onChange={e => { setSelected(e.target.value); setNotice(""); }}>
        {rows.map(row => <option key={row.id} value={row.id}>{row.status === "done" ? "완료" : row.activeUntil ? "생성 중" : row.attempts ? "재시도 가능" : "요청 저장됨"} · {row.input.prompt.slice(0, 50)}</option>)}
      </select></label>
      {chosen?.url ? <figure>{/* eslint-disable-next-line @next/next/no-img-element -- private signed generated asset */}
        <img src={chosen.url} alt={`AI 생성 장면 이미지: ${chosen.input.prompt}`} /><figcaption>{chosen.input.prompt}</figcaption>
        <button type="button" className="primary-button" disabled={Boolean(busy) || disabled} onClick={() => void apply()}>{busy === "apply" ? "적용하고 저장하는 중…" : applyLabel}</button>
      </figure> : chosen && !chosen.activeUntil && <div><p>{chosen.error || (chosen.attempts ? "작업이 중단됐어요. 결과가 저장되지 않았습니다." : "요청이 저장됐어요. 생성하려면 아래 버튼을 눌러 주세요.")}</p>
        <button type="button" className="secondary-button" disabled={Boolean(busy) || active || disabled || chosen.attempts >= 3} onClick={() => void generate(chosen)}>{chosen.attempts ? "이 요청으로 다시 생성" : "저장된 요청 생성"}</button>
      </div>}
    </div>}
    {error && <p role="alert">{error} <button type="button" className="secondary-button compact" disabled={Boolean(busy)} onClick={() => void refresh().then(() => setError(""), reason => setError(message(reason)))}>결과 다시 불러오기</button></p>}
    {notice && <p role="status">{notice}</p>}
    {cost.element}
  </section>;
}
