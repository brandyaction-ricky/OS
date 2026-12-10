"use client";
import { useEffect, useRef, useState } from "react";
import { Play, Square, X } from "lucide-react";

/** 미리 듣기 (직원 요청 12-09): the browser's own Korean voice reads the 원고 paragraph by paragraph — no server, no key, no cost.
 *  It is for hearing the flow and length before the OS voice (about an hour); it is not the video's voice. */
export const LISTEN_RATES = [1, 1.25, 1.5, 1.75, 2, 2.5] as const;

/** What the voice reads: the paragraph without markdown marks (pictures, link targets, bold, escaped brackets, list and quote heads). */
export const listenText = (text: string) => text
  .replace(/!\[[^\]]*\]\([^)]*\)/g, "").replace(/\[([^\]]*)\]\([^)]*\)/g, "$1").replace(/\\(?=[[\]])/g, "")
  .replace(/\*\*|__|`/g, "").replace(/^\s*(?:[#>]+|[-*])\s+/, "").replace(/\s+/g, " ").trim();

/** One paragraph in sentences: Chrome's online voices stop on their own after about 15 seconds of one utterance. */
export const listenSentences = (text: string) => listenText(text).split(/(?<=[.!?…])\s+/).filter(Boolean);

export function ScriptListen({ texts, onClose }: { texts: string[]; onClose: () => void }) {
  const supported = typeof window !== "undefined" && "speechSynthesis" in window;
  const [at, setAt] = useState<number | null>(null);
  const [from, setFrom] = useState(0);
  const [rate, setRate] = useState<number>(1);
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);
  const [voiceName, setVoiceName] = useState("");
  const run = useRef(0); // each start counts up, so the end of an utterance from an earlier start does not move on
  const list = useRef<HTMLOListElement>(null);

  useEffect(() => {
    if (!supported) return;
    const synth = window.speechSynthesis;
    const load = () => setVoices(synth.getVoices().filter(voice => voice.lang.toLowerCase().replace("_", "-").startsWith("ko")));
    load(); synth.addEventListener("voiceschanged", load);
    return () => { synth.removeEventListener("voiceschanged", load); run.current += 1; synth.cancel(); };
  }, [supported]);
  useEffect(() => { if (at !== null) list.current?.children[at]?.scrollIntoView({ block: "nearest" }); }, [at]);

  const start = (index: number, speed = rate, name = voiceName) => {
    const synth = window.speechSynthesis, id = ++run.current, voice = voices.find(item => item.name === name);
    synth.cancel();
    const queue = texts.flatMap((text, n) => n < index ? [] : listenSentences(text).map(line => ({ n, line })));
    const next = (k: number) => {
      if (id !== run.current) return;
      if (k >= queue.length) { setAt(null); setFrom(0); return; }
      const utterance = new SpeechSynthesisUtterance(queue[k].line);
      utterance.lang = voice?.lang ?? "ko-KR"; utterance.rate = speed; if (voice) utterance.voice = voice;
      utterance.onend = () => next(k + 1);
      utterance.onerror = event => { if (id === run.current && event.error !== "interrupted" && event.error !== "canceled") setAt(null); };
      setAt(queue[k].n); setFrom(queue[k].n); synth.speak(utterance);
    };
    next(0);
  };
  const stop = () => { run.current += 1; window.speechSynthesis.cancel(); setAt(null); };
  const resume = Math.min(from, Math.max(texts.length - 1, 0));

  return <div className="yp-card yp-listen" role="region" aria-label="원고 미리 듣기">
    <div className="yp-listen-bar">
      {at === null
        ? <button type="button" className="yp-btn yp-sm yp-pri" disabled={!supported || !texts.length} onClick={() => start(resume)}><Play size={14} aria-hidden="true" /> {resume ? `${resume + 1}문단부터 듣기` : "처음부터 듣기"}</button>
        : <button type="button" className="yp-btn yp-sm" onClick={stop}><Square size={14} aria-hidden="true" /> 멈춤</button>}
      <label>속도 <select className="yp-in" value={rate} onChange={event => { const speed = Number(event.target.value); setRate(speed); if (at !== null) start(at, speed); }}>
        {LISTEN_RATES.map(speed => <option key={speed} value={speed}>{speed}배</option>)}</select></label>
      {voices.length > 1 ? <label>목소리 <select className="yp-in" value={voiceName} onChange={event => { setVoiceName(event.target.value); if (at !== null) start(at, rate, event.target.value); }}>
        <option value="">기본</option>{voices.map(voice => <option key={voice.name} value={voice.name}>{voice.name}</option>)}</select></label> : null}
      <span className="yp-sp" />
      <span className="yp-hint">기기 기본 목소리예요. 실제 영상 목소리와 달라요.</span>
      <button type="button" className="yp-btn yp-sm" aria-label="미리 듣기 닫기" onClick={onClose}><X size={14} aria-hidden="true" /></button>
    </div>
    {!supported ? <p className="yp-hint">이 브라우저는 미리 듣기를 지원하지 않아요.</p>
      : !voices.length ? <p className="yp-hint">이 기기에서 한국어 목소리를 아직 못 찾았어요. 소리가 안 나면 기기 설정에서 한국어 음성을 받아 주세요.</p> : null}
    <ol ref={list} className="yp-paras">{texts.map((text, index) => <li key={index} className={index === at ? "yp-cur" : undefined}>
      <b>{index + 1}</b><button type="button" title="여기서부터 듣기" onClick={() => start(index)}>{text}</button></li>)}</ol>
  </div>;
}
