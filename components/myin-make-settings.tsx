"use client";
import { useEffect, useState } from "react";
import { apiRequest } from "@/lib/api-client";
import { BROLL_LOOKS, brollLookName, type BrollLook } from "@/lib/broll-storyboard";
import { localVoiceBlocker, placeName, RENDER_PC_ONLY, renderPcName, renderPcOnly, type LocalRenderStatus } from "@/lib/myin-local";
import { CostTag } from "./cost-notice";
import { DraftPlacePicker, type DraftPlace } from "./myin-local-render";
import { EarlierStylePick } from "./myin-run-record";
import { ago, sinceIso, type StaffJobStatus } from "./youtube-production-steps";

// 제작 설정 (직원 요청 2026-11-05): 채널 모양, 기획표를 쓰는 AI, 만드는 곳, GPT 화면 검사를 영상을 시작할 때 한 번 정한다. 단계 사이에는
// 다시 묻지 않고, 바꾸면 그다음 단계부터 따른다. 새 영상은 이 브라우저에서 지난번에 고른 값으로 시작한다.
// 로건 11-13 (대표 11-16): 기획표 확인 「자동」 — the storyboard that passes the OS check goes straight to the scene pictures; 「사람이 확인」 waits as before.
// 음성도 내 컴퓨터에서 (로건 요청 11-16): where the longform voice is made — the render PC, or the chooser's computer once it has the voice tools.
// 화면 스타일 (대표 2026-12-12): a B-roll video is drawn 기본 or 「감성 유지판」; the storyboard is written for it.
// 문장별 연기 지시 (대표 2026-12-16, 음성 로직 정본 §2): asked once when the voice starts; on and off make two voices of the same 원고.
// On by default (대표 2026-12-16 「켠 버전이 나은 것 같애」 after the side-by-side samples).
export interface MakeSettings { place: DraftPlace; voice: DraftPlace; screenCheck: boolean; confirm: "auto" | "person"; look?: BrollLook; voiceDirs?: boolean }
export interface RunSettings extends MakeSettings { name: string }
const KEY = "myin-make-settings";
export function lastSettings(): MakeSettings {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? "null") as Partial<MakeSettings> | null;
    return { place: saved?.place === "local" ? "local" : "pc", voice: saved?.voice === "local" ? "local" : "pc", screenCheck: saved?.screenCheck !== false, confirm: saved?.confirm === "person" ? "person" : "auto",
      ...(saved?.look && saved.look in BROLL_LOOKS ? { look: saved.look } : {}), voiceDirs: saved?.voiceDirs !== false };
  } catch { return { place: "pc", voice: "pc", screenCheck: true, confirm: "auto", voiceDirs: true }; }
}
export function rememberSettings(settings: MakeSettings) {
  try { localStorage.setItem(KEY, JSON.stringify(settings)); } catch { /* private window: next video starts from the defaults */ }
}

/** 장면 그림 (편집 화면에서 「완성」) is for the longform engine only; the others stop twice for a person. */
export const TWO_PRESSES = "미리보기가 나오면 「미리보기 확인 완료」, 그다음 「전체 영상 만들기」 — 이렇게 두 번은 사람이 눌러요";
type Style = { id: string; name: string; version: number };
export function MyinMakeSettings({ sourceId, token, short, run, fresh, editing, onEditing, styles, styleId, onStyle, broll = false, plainVoice = false, pd = "담당자", pictures = true, dirsAmount = null, value, onChange, localPc, onLocalConnected, onSaved }: {
  sourceId: string; token: string | null; short: boolean;
  /** B-roll 에세이형: asks 화면 스타일. */ broll?: boolean; /** 담백판: no 문장별 연기 지시 to choose. */ plainVoice?: boolean;
  run: { id: string; localReady: boolean; layout?: string | null; renderer?: string | null; news?: boolean; pc?: string | null; localVoice?: { name: string } | null; settings?: RunSettings | null; style?: { name: string; version: number } | null; storyboardLook?: string | null } | null;
  /** Who checks the 기획표 (담당 PD). */ pd?: string; /** The video stops at the editor screen (장면 그림 → 「완성」). */ pictures?: boolean;
  /** 문장별 연기 지시 for this 원고, 원. */ dirsAmount?: number | null;
  /** No video yet (or a changed script): the card is the first thing to fill in and the start button takes it. */ fresh: boolean;
  editing: boolean; onEditing: (open: boolean) => void;
  styles: Style[]; styleId: string; onStyle: (id: string) => void;
  value: MakeSettings; onChange: (value: MakeSettings) => void;
  localPc: LocalRenderStatus | null; onLocalConnected: () => void; onSaved: () => void;
}) {
  const [myAi, setMyAi] = useState<StaffJobStatus["myAi"] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const open = fresh || editing;
  /** A form with an engine of its own (관점 전달형 · 베마이 · r16): its voice and its video are both made on a render PC. */
  const ownEngine = !short && (!pictures || Boolean(!fresh && run?.renderer));
  useEffect(() => {
    if (!token || !open) return;
    apiRequest<StaffJobStatus>(`/api/v1/content/youtube-automation/ai-jobs?sourceId=${sourceId}&task=storyboard`, { token })
      .then((status) => setMyAi(status.myAi), () => setMyAi(null));
  }, [token, sourceId, open]);
  const save = async () => {
    if (!run) return;
    setBusy(true); setError("");
    try {
      await apiRequest("/api/v1/content/youtube-automation/myin", { method: "PATCH", token, body: JSON.stringify({ action: "settings", runId: run.id, ...value }) });
      rememberSettings(value); onEditing(false); onSaved();
    } catch (reason) { setError(reason instanceof Error ? reason.message : "제작 설정을 저장하지 못했어요."); }
    finally { setBusy(false); }
  };
  const seen = sinceIso(myAi?.lastUsedAt ?? null);
  const current = run?.settings;
  return <section className="yt-note" id="myin-settings" aria-label="제작 설정">
    <div className="yt-run-head"><strong>제작 설정</strong>
      {!open && run ? <button type="button" className="secondary-button compact" onClick={() => onEditing(true)}>바꾸기</button> : null}</div>
    {!open && run ? <small>{run.style ? `채널 모양 ${run.style.name} · v${run.style.version} · ` : ""}만드는 곳 {placeName(current, run)}{short ? "" : ` · 음성 ${run.localVoice ? `${run.localVoice.name}님 컴퓨터` : renderPcName(run)}`} · GPT 화면 검사 {(current?.screenCheck ?? true) ? "켬" : "끔"}
      {short ? "" : ` · 기획표 확인 ${(current?.confirm ?? "auto") === "auto" ? "자동" : "사람이 확인"}`}
      {broll ? ` · 화면 스타일 ${brollLookName(current?.look)}` : ""}
      {current ? "" : " · 이 영상은 제작 설정 전에 시작해서 기본값을 따라요"}</small> : null}
    {open ? <>
      <small>한 번 정하면 단계마다 다시 묻지 않아요. 바꾸면 그다음 단계부터 따라요.</small>
      {fresh && styles.length ? <div className="yt-actions"><label className="yt-style-pick">채널 모양<select value={styleId} onChange={(event) => onStyle(event.target.value)}>
        <option value="">기본 (고르지 않음)</option>{styles.map((style) => <option key={style.id} value={style.id}>{style.name} · v{style.version}</option>)}</select></label>
        <EarlierStylePick sourceId={sourceId} token={token} styles={styles} onPick={onStyle} /></div>
        : run?.style ? <small>채널 모양 {run.style.name} · v{run.style.version} · 음성을 시작할 때 영상에 고정돼요</small> : null}
      <small>기획표를 쓰는 AI · 내 AI · {!myAi ? "확인하는 중" : !myAi.keys ? "아직 연결하지 않았어요(2단계에서 연결 방법을 보여 줘요)" : seen === null ? "연결됨 · 아직 OS를 확인한 적 없음" : `연결됨 · ${ago(seen)} 전에 마지막으로 확인`}</small>
      {short || ownEngine ? <small>{short ? "만드는 곳 · 영상 만드는 컴퓨터 (숏폼은 세로 엔진이 있는 컴퓨터에서만 만들어요)" : `음성과 영상을 만드는 곳 · 영상 만드는 컴퓨터 (${RENDER_PC_ONLY})`}</small>
        : <>
          <fieldset className="yt-choice"><legend>음성 만드는 곳</legend>
            <label><input type="radio" name={`myin-voice-${sourceId}`} checked={value.voice !== "local"} onChange={() => onChange({ ...value, voice: "pc" })} />영상 만드는 컴퓨터</label>
            <label><input type="radio" name={`myin-voice-${sourceId}`} checked={value.voice === "local"} disabled={Boolean(localVoiceBlocker(localPc))} onChange={() => onChange({ ...value, voice: "local" })} />
              내 컴퓨터 <small>{localVoiceBlocker(localPc) ?? "음성 · 받아쓰기 · 자막을 이 컴퓨터에서 만들어요. 문장 고치기도 이 컴퓨터에서 해요."}</small></label></fieldset>
          {!fresh && run && renderPcOnly(run) ? <small>영상 만드는 곳 · 영상 만드는 컴퓨터 ({RENDER_PC_ONLY})</small> : <DraftPlacePicker label="만드는 곳 (미리보기 · 자료 준비 · 전체 영상)" value={value.place} onChange={(place) => onChange({ ...value, place })} status={localPc} ready token={token} onConnected={onLocalConnected} />}</>}
      {fresh && !short && !plainVoice ? <label className="yt-check"><input type="checkbox" checked={Boolean(value.voiceDirs)} onChange={(event) => onChange({ ...value, voiceDirs: event.target.checked })} />
        문장마다 연기 지시를 붙여 읽어요 <CostTag kind="paid" amount={dirsAmount} upTo /> <small>처음부터 켜져 있어요. 끄면 이 비용은 들지 않아요. AI가 문장마다 「설명하듯」「단호하게」 같은 지시를 하나씩 골라요. 원고 글자는 그대로예요.</small></label> : null}
      <label className="yt-check"><input type="checkbox" checked={value.screenCheck} onChange={(event) => onChange({ ...value, screenCheck: event.target.checked })} />
        점검 시트가 나오면 GPT가 바로 화면을 검사해요 <CostTag kind="paid" /> <small>급하면 끄고 바로 편집으로 넘어가요. 빈 화면 · 그리기 오류 검사는 언제나 해요(무료).</small></label>
      {broll ? <fieldset className="yt-choice"><legend>화면 스타일</legend>
        <label><input type="radio" name={`myin-look-${sourceId}`} checked={!value.look} onChange={() => onChange({ ...value, look: undefined })} />
          기본 <small>지금까지의 B-roll 화면 그대로예요.</small></label>
        <label><input type="radio" name={`myin-look-${sourceId}`} checked={value.look === "gamsung"} onChange={() => onChange({ ...value, look: "gamsung" })} />
          감성 유지판 <small>큰 아래 자막에 노랑 핵심어 · 명조 번호 카드와 종이 넘기는 소리 · 연구자 말은 검은 바탕 인용 카드 · 나열하는 말은 짧은 장면 여러 개.</small></label>
        <label><input type="radio" name={`myin-look-${sourceId}`} checked={value.look === "screen"} onChange={() => onChange({ ...value, look: "screen" })} />
          익숙한 화면 <small>실사 클립 대신 카톡 · 휴대폰 설정 · 영수증 같은 화면과 사진 · 옛날 영화 움짤 · 실제 웹페이지가 말에 맞춰 나와요. 사진과 웹페이지는 OS가 찾아 넣고 출처도 적어요. 아래 자막 · 음악은 화면에 넣지 않아요(자막 파일은 따로 나와요).</small></label>
        {run?.storyboardLook != null && run.storyboardLook !== (value.look ?? "") ? <small className="yt-warn">지금 기획표는 「{brollLookName(run.storyboardLook)}」으로 만들었어요. 바꾼 스타일은 기획표를 다시 받아야(미리보기 확인의 「수정 요청」) 영상에 나와요.</small> : null}
      </fieldset> : null}
      {short ? <small>사람이 확인하는 단계 · 기획표 확인 · 미리보기 확인</small>
        : <fieldset className="yt-choice"><legend>기획표 확인</legend>
          <label><input type="radio" name={`myin-confirm-${sourceId}`} checked={value.confirm === "auto"} onChange={() => onChange({ ...value, confirm: "auto" })} />
            자동 <small>{pictures ? "OS 검사를 통과하면 바로 장면 그림까지 가요. 사람은 편집 화면에서 보고 「완성」만 눌러요." : `OS 검사를 통과하면 바로 미리보기까지 가요. ${TWO_PRESSES}.`}</small></label>
          <label><input type="radio" name={`myin-confirm-${sourceId}`} checked={value.confirm === "person"} onChange={() => onChange({ ...value, confirm: "person" })} />
            사람이 확인 <small>기획표가 나오면 {pd === "담당자" ? "담당자가" : `${pd} 님이`} 확인을 눌러야 넘어가요.</small></label></fieldset>}
      {!fresh && run ? <div className="yt-actions"><button type="button" className="primary-button" disabled={busy} onClick={() => void save()}>{busy ? "저장 중…" : "저장"}</button>
        <button type="button" className="secondary-button" disabled={busy} onClick={() => onEditing(false)}>닫기</button></div> : null}
      {error ? <p className="inline-alert" role="alert">{error}</p> : null}
    </> : null}
  </section>;
}

/** The one line a step keeps in place of its own picker: where the next step is made, and a way back to the card. */
export function SettingsLine({ text, onChange }: { text: string; onChange: () => void }) {
  return <div className="yt-actions"><small>{text}</small>
    <button type="button" className="secondary-button compact" onClick={onChange}>바꾸기</button></div>;
}
