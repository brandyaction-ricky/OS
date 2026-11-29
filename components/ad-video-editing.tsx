"use client";
import { auditAdVideo } from "@/lib/ad-video-editing.mjs";
import type { YpShortBrief, YpShortScene } from "@/lib/youtube-process/short";

export function AdVideoEditing({ brief, scenes, editable, onChange }: {
  brief: YpShortBrief; scenes: YpShortScene[]; editable: boolean; onChange: (mode: "basic" | "dynamic") => void;
}) {
  const dynamic = brief.adEditing === "dynamic";
  const qa = auditAdVideo(scenes, brief.duration);
  return <section className="ad-video-editing" aria-label="광고 편집과 가독성 점검">
    <div><b>영상의 리듬</b><p className="yp-hint">화면은 움직이고, 메시지는 짧게 나눠 전달해요.</p></div>
    <div className="ad-video-editing-options" role="group" aria-label="광고 편집 방식">
      <button type="button" className={`yp-btn${dynamic ? " yp-pri" : ""}`} aria-pressed={dynamic} disabled={!editable} onClick={() => onChange("dynamic")}>광고 리듬 · 추천</button>
      <button type="button" className={`yp-btn${!dynamic ? " yp-pri" : ""}`} aria-pressed={!dynamic} disabled={!editable} onClick={() => onChange("basic")}>기본 편집</button>
    </div>
    <p className="yp-hint">{dynamic ? "확대·축소·이동을 번갈아 적용하고, 자막은 두 줄 이내로 나눠 보여줘요. 첫 메시지와 마지막 문구는 더 크게 강조해요. 음성 속도와 장면 길이는 유지합니다." : "이미지와 자막을 장면 내내 고정해 보여줘요. 기존 영상은 다시 만들기 전까지 유지됩니다."}</p>
    {dynamic && scenes.some(scene => scene.diagram) && <p className="yp-hint">도식 장면은 도식 자체의 움직임과 자막을 유지해요.</p>}
    {dynamic && scenes.length > 0 && <>
      <div className="ad-video-audit" role="status">
        <b>{qa.blockers.length ? "자막 시간을 먼저 확인해 주세요" : qa.warnings.length ? "제작 전 다듬으면 좋아요" : "자막을 읽을 시간이 확보됐어요"}</b>
        {!!(qa.blockers.length + qa.warnings.length) && <ul>{[...qa.blockers, ...qa.warnings.slice(0,3)].map((message, index) => <li key={index}>{message}</li>)}</ul>}
        {qa.warnings.length > 3 && <details><summary>개선 제안 {qa.warnings.length-3}개 더 보기</summary><ul>{qa.warnings.slice(3).map((message,index)=><li key={index}>{message}</li>)}</ul></details>}
      </div>
      <details className="yp-more-fields"><summary>장면별 움직임 · 자막 순서 확인</summary>
        <p className="yp-hint">장면 시간에 맞춘 문구 전환입니다. 내레이션 단어별 싱크는 완성본에서 확인해 주세요.</p>
        <ol className="ad-video-beats">{qa.timeline.map((scene, index) => <li key={index}><b>장면 {index + 1} · {Number(scene.seconds.toFixed(1))}초 · {scene.motion}</b>
          {scene.beats.map((beat, at) => <p key={at}><span>{beat.start.toFixed(1)}–{beat.end.toFixed(1)}초</span> {beat.text}</p>)}</li>)}</ol>
      </details>
    </>}
  </section>;
}
