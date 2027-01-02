"use client";

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { apiRequest } from "@/lib/api-client";
import { getBrowserSupabase } from "@/lib/supabase/client";
import type { OsRecord } from "@/lib/record-types";
import { sourceLink, videoSources, type VideoPreview } from "@/lib/threads-video";
import { KkachiApproval } from "./kkachi-approval";
import { useSession } from "./session-provider";
import styles from "./threads-video-review.module.css";

const clock = (s: number) =>
  [Math.floor(s / 60), Math.floor(s % 60)].map((x) => String(x).padStart(2, "0")).join(":");
const failures: Record<string, string> = {
  storage: "원본과 보관함 연결을 확인해 주세요.",
  input: "MP4 형식과 선택한 구간을 확인해 주세요.",
  speech: "목소리를 인식하지 못했어요. 소리가 없는 시연은 자막 없이 준비할 수 있어요.",
  translation: "번역 결과와 원문 구간이 맞지 않아요.",
  render: "자막을 영상에 넣지 못했어요.",
};
export function VideoProof({
  media,
  children,
  onLoaded,
  onCorrect,
}: {
  media: VideoPreview;
  children: ReactNode;
  onLoaded?: (ok: boolean) => void;
  onCorrect?: (lines: string[] | null) => void;
}) {
  const player = useRef<HTMLVideoElement>(null);
  const [playing, setPlaying] = useState(false),
    [seconds, setSeconds] = useState(0);
  const [active, setActive] = useState(-1),
    [broken, setBroken] = useState(false);
  const [lines, setLines] = useState(() => media.cues?.map((c) => c.ko) ?? []);
  const timeline = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const wrap = timeline.current,
      row = wrap?.children[active] as HTMLElement | undefined;
    if (!wrap || !row || (wrap.contains(document.activeElement) && document.activeElement?.tagName === "TEXTAREA"))
      return;
    const parent = wrap.getBoundingClientRect(),
      bounds = row.getBoundingClientRect();
    if (bounds.top < parent.top || bounds.bottom > parent.bottom) wrap.scrollTop += bounds.top - parent.top;
  }, [active]);
  const source = sourceLink(media.source ?? "") ??
    (media.source && /^https:\/\/github\.com\/[\w-]+\/[\w.-]+\/blob\/[\w./-]+$/.test(media.source)
      ? {platform:"GitHub",url:media.source} : null);
  const toggle = () => {
    const el = player.current;
    if (el) {
      if (el.paused) void el.play().catch(() => {});
      else el.pause();
    }
  };
  const seek = (s: number) => {
    if (player.current) {
      player.current.currentTime = s;
      void player.current.play().catch(() => {});
    }
  };
  return (
    <div className={styles.split}>
      <div className={styles.preview}>
        {media.playback ? (
          <>
            <video
              ref={player}
              preload="auto"
              playsInline
              onClick={toggle}
              onPlay={() => setPlaying(true)}
              onPause={() => setPlaying(false)}
              src={media.playback}
              aria-label="첫 글에 첨부될 최종 영상"
              onLoadedData={() => {
                setBroken(false);
                onLoaded?.(true);
              }}
              onError={() => {
                setBroken(true);
                onLoaded?.(false);
              }}
              onTimeUpdate={(e) => {
                const s = e.currentTarget.currentTime;
                setSeconds(s);
                setActive(media.cues?.findIndex((c) => c.start <= s && c.end > s) ?? -1);
              }}
            />
            <div className={styles.player}>
              <button type="button" onClick={toggle} aria-label={playing ? "일시 정지" : "영상 재생"}>
                {playing ? "Ⅱ" : "▶"}
              </button>
              <input
                type="range"
                aria-label="영상 재생 위치"
                min="0"
                max={media.duration}
                step="0.05"
                value={seconds}
                onChange={(e) => {
                  if (player.current) player.current.currentTime = Number(e.target.value);
                }}
              />
              <span>
                {clock(seconds)} / {clock(media.duration ?? 0)}
              </span>
              <button
                type="button"
                aria-label="영상 전체 화면"
                onClick={() => {
                  const v = player.current as (HTMLVideoElement & { webkitEnterFullscreen?: () => void }) | null;
                  if (!v) return;
                  if (v.webkitEnterFullscreen) {
                    v.webkitEnterFullscreen();
                    return;
                  }
                  if (v.requestFullscreen) {
                    v.controls = true;
                    const clear = () => {
                      if (!document.fullscreenElement) {
                        v.controls = false;
                        document.removeEventListener("fullscreenchange", clear);
                      }
                    };
                    document.addEventListener("fullscreenchange", clear);
                    void v.requestFullscreen().catch(clear);
                  }
                }}
              >
                ⛶
              </button>
            </div>
            {broken ? <p role="alert">재생할 수 없어요. 아래에서 상태를 다시 확인해 주세요.</p> : null}
            <div className={styles.caption}>
              <span>첫 글 첨부 · {media.korean ? "한글 자막" : "원본 음성"}</span>
              {source ? (
                <a
                  href={
                    source.url +
                    (source.platform === "YouTube" && media.start ? "&t=" + Math.floor(media.start) + "s" : "")
                  }
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  {source.platform} 출처 ↗
                </a>
              ) : null}
            </div>
            {source?.platform === "GitHub" && media.rights ? <details><summary>원본 및 이용 조건</summary><p style={{overflowWrap:"anywhere"}}>{media.rights}</p></details> : null}
            {media.cues?.length ? (
              <details open className={styles.cues}>
                <summary>원문과 한글 자막 · {lines.length}구간</summary>
                <div ref={timeline}>
                  {media.cues.map((cue, i) => (
                    <div key={i} className={active === i ? styles.playing : undefined}>
                      <button
                        type="button"
                        onClick={() => seek(cue.start)}
                        aria-label={clock(cue.start) + "부터 재생"}
                      >
                        ▶ {clock(cue.start)}
                      </button>
                      <small>{cue.original}</small>
                      {onCorrect ? (
                        <textarea
                          aria-label={i + 1 + "번 한글 자막"}
                          rows={2}
                          maxLength={240}
                          value={lines[i]}
                          onChange={(e) => {
                            const next = lines.map((v, n) => (i === n ? e.target.value : v));
                            setLines(next);
                            onCorrect(next.some((v, n) => v !== media.cues?.[n].ko) ? next : null);
                          }}
                        />
                      ) : (
                        <p>{cue.ko}</p>
                      )}
                    </div>
                  ))}
                </div>
              </details>
            ) : null}
          </>
        ) : (
          <strong>{media.stage === "text" ? "글만 게시" : "영상 준비 중"}</strong>
        )}
      </div>
      <div className={styles.copy}>{children}</div>
    </div>
  );
}
type Props = {
  item: OsRecord;
  dirty: boolean;
  onReload: () => Promise<unknown>;
  busy: boolean;
  children: ReactNode;
  issue: string | null;
  checks: ReadonlyArray<readonly [string, string]>;
  act: (action: string, body: Record<string, unknown>) => Promise<unknown>;
};
export function ThreadsVideoReview({ item, dirty, children, issue, checks, act, busy, onReload }: Props) {
  const { accessToken } = useSession();
  const url = "/api/v1/content/automation/threads-video/" + item.id;
  const sources = videoSources(item.metadata.claims);
  const [source, setSource] = useState(sources[0]?.url ?? ""),
    [start, setStart] = useState(String(sources[0]?.start ?? 0)),
    [end, setEnd] = useState("");
  const [korean, setKorean] = useState(true),
    [rights, setRights] = useState(""),
    [permitted, setPermitted] = useState(false);
  const [file, setFile] = useState<File | null>(null),
    [media, setMedia] = useState<VideoPreview | null>(null);
  const [checked, setChecked] = useState<string[]>([]),
    [lines, setLines] = useState<string[] | null>(null);
  const [loaded, setLoaded] = useState(""),
    [message, setMessage] = useState(""),
    [saving, setSaving] = useState(false);
  const request = useRef(0);
  const refresh = useCallback(async () => {
    if (!accessToken) return;
    const key = ++request.current;
    try {
      const next = await apiRequest<VideoPreview>(url, { token: accessToken, cache: "no-store" });
      if (key !== request.current) return;
      if (next.version !== item.version) throw Error("다른 화면에서 수정됐어요. 원고를 새로고침해 주세요.");
      setMedia(next);
      setChecked([]);
      setLines(null);
      setMessage("");
    } catch (e) {
      if (key === request.current) {
        setMessage(e instanceof Error ? e.message : "영상 연결을 확인해 주세요.");
        setMedia(null);
      }
    }
  }, [accessToken, url, item.version]);
  useEffect(() => {
    void refresh();
  }, [refresh]);
  const waiting = media?.stage === "queued" || media?.stage === "working";
  useEffect(() => {
    if (saving || (!waiting && media?.stage !== "empty")) return;
    const t = setInterval(
      () => {
        if (!document.hidden) void refresh();
      },
      waiting ? 5000 : 30000,
    );
    return () => clearInterval(t);
  }, [waiting, media?.stage, refresh, saving]);
  const disabled = busy || saving || dirty || !media;
  const change = async (input: Record<string, unknown>, upload?: File) => {
    if (disabled) return;
    setSaving(true);
    setMessage("");
    ++request.current;
    const post = (cmd: Record<string, unknown>, revision: number) =>
      apiRequest<{ path: string; token: string; revision: number }>(url, {
        method: "POST",
        token: accessToken,
        body: JSON.stringify({ version: item.version, revision, input: cmd }),
      });
    try {
      if (upload && (!upload.size || upload.size > 512 * 1024 * 1024))
        throw Error("512MB 이하의 MP4를 선택해 주세요.");
      const res = await post(input, media.revision);
      if (upload) {
        const client = getBrowserSupabase();
        if (!client) throw Error("영상 보관함에 연결할 수 없어요.");
        const { error } = await client.storage
          .from("os-content-media")
          .uploadToSignedUrl(res.path, res.token, upload, { contentType: "video/mp4", upsert: false });
        if (error) throw Error("원본을 올리지 못했어요. 파일과 연결 상태를 확인해 주세요.");
        await post({ action: "finishUpload" }, res.revision);
        setFile(null);
      }
      await refresh();
    } catch (e) {
      await refresh();
      setMessage(e instanceof Error ? e.message : "영상 준비에 실패했어요.");
    } finally {
      setSaving(false);
    }
  };
  const editable = ["draft", "blocked"].includes(item.status);
  const ready =
    !!media?.proof &&
    (media.stage === "text" || (media.playback && media.playback === loaded)) &&
    !disabled &&
    !issue &&
    !lines;
  const step = media?.stage;
  const label = !media
    ? "연결 확인"
    : step === "ready"
      ? "영상 준비 완료"
      : step === "text"
        ? "영상 없음"
        : step === "queued"
          ? "처리 대기"
          : step === "working"
            ? "영상 제작 중"
            : step === "failed"
              ? "준비 실패"
              : "원본 대기";
  return (
    <section className={styles.panel} aria-label="AI까치 원고와 영상 검수">
      <div className={styles.head}>
        <strong>@ai.kkachi</strong>
        <span role="status">{label}</span>
      </div>
      {dirty ? <p>편집한 원고를 먼저 저장해 주세요.</p> : null}
      {media?.stage === "ready" ? (
        <VideoProof
          key={(media.playback ?? "") + media.revision}
          media={media}
          onLoaded={(ok) => setLoaded(ok ? media.playback! : "")}
          onCorrect={editable && !saving ? setLines : undefined}
        >
          {children}
        </VideoProof>
      ) : (
        children
      )}
      {issue ? <p role="status">{issue}</p> : null}
      {media?.stale ? <p>원고가 바뀌었어요. 영상과 원고가 맞는지 다시 확인해 주세요.</p> : null}
      {waiting ? <p>창을 닫아도 작업은 계속돼요. 완성된 영상을 확인하기 전에는 발행할 수 없어요.</p> : null}
      {media?.error ? <p role="alert">{failures[media.error] ?? "영상을 다시 준비해 주세요."}</p> : null}
      {message ? <p role="alert">{message}</p> : null}
      {editable && media ? (
        <>
          {lines ? (
            <button
              type="button"
              className="primary-button"
              disabled={disabled || lines.some((l) => !l.trim())}
              onClick={() => void change({ action: "correct", lines })}
            >
              수정한 자막으로 영상 다시 만들기
            </button>
          ) : null}
          {!lines && (step === "failed" || step === "working" || (step === "ready" && media.stale)) ? (
            <button
              type="button"
              className="secondary-button"
              disabled={disabled}
              onClick={() => void change({ action: "retry" })}
            >
              {step === "ready"
                ? "현재 원고에 이 영상 연결"
                : step === "working"
                  ? "30분 이상 멈췄다면 다시 시작"
                  : "다시 준비하기"}
            </button>
          ) : null}
          {step === "empty" || step === "upload" ? (
            <p>출처와 일치하는 원본이 아직 연결되지 않았어요. 아래에서 원본을 올릴 수 있어요.</p>
          ) : null}
          <details className={styles.setup}>
            <summary>{step === "ready" ? "원본 교체" : "원본 영상 연결하기"}</summary>
            <fieldset disabled={disabled}>
              <button className="secondary-button" type="button" onClick={() => void change({ action: "library" })}>
                보관함에서 출처로 찾기
              </button>
              <label>
                원본 출처
                <input
                  type="url"
                  value={source}
                  placeholder="YouTube, X, LinkedIn 게시물 주소"
                  onChange={(e) => {
                    setSource(e.target.value);
                    setStart(String(videoSources([{ source: e.target.value }])[0]?.start ?? 0));
                  }}
                />
              </label>
              <label>
                원본 MP4 · 최대 512MB
                <input type="file" accept="video/mp4" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
              </label>
              <div className={styles.times}>
                <label>
                  시작(초)
                  <input type="number" min="0" value={start} onChange={(e) => setStart(e.target.value)} />
                </label>
                <label>
                  끝(초)
                  <input
                    type="number"
                    min="0"
                    placeholder="영상 끝까지"
                    value={end}
                    onChange={(e) => setEnd(e.target.value)}
                  />
                </label>
              </div>
              <small>최대 5분까지 가능해요. 이미 자른 영상은 시작을 0으로 맞춰 주세요.</small>
              <label>
                <input type="checkbox" checked={korean} onChange={(e) => setKorean(e.target.checked)} /> 음성을 인식해
                한글 자막 넣기
              </label>
              <label>
                사용 근거
                <input
                  value={rights}
                  maxLength={350}
                  onChange={(e) => setRights(e.target.value)}
                  placeholder="직접 촬영 또는 원작자 허락 내역"
                />
              </label>
              <label>
                <input type="checkbox" checked={permitted} onChange={(e) => setPermitted(e.target.checked)} /> 영상
                편집과 재게시 권한을 확인했어요.{korean ? " 자막 작업 시 음성과 대사가 OpenAI로 전송돼요." : ""}
              </label>
              <button
                className="primary-button"
                type="button"
                disabled={!permitted || !file || !sourceLink(source) || rights.trim().length < 4}
                onClick={() =>
                  void change(
                    {
                      action: "upload",
                      source,
                      start: Number(start),
                      end: end ? Number(end) : null,
                      korean,
                      rights,
                      permitted,
                    },
                    file!,
                  )
                }
              >
                원본 올리고 영상 준비하기
              </button>
            </fieldset>
          </details>
          {!sources.length && (step === "empty" || (step === "text" && media.stale)) ? (
            <button
              type="button"
              className="secondary-button"
              disabled={disabled}
              onClick={() => void change({ action: "text", confirmed: true })}
            >
              영상이 없는 소식으로 확인
            </button>
          ) : null}
        </>
      ) : null}
      {editable && !!item.metadata.kkachiNews ? (
        <KkachiApproval
          id={item.id}
          version={item.version}
          proof={media?.proof}
          ready={Boolean(ready)}
          dirty={dirty || !!lines}
          onReload={onReload}
        />
      ) : null}
      <div className={styles.actions}>
        <button
          type="button"
          className="secondary-button"
          disabled={saving || busy || !!lines}
          onClick={() => void refresh()}
        >
          {saving ? "저장 중…" : "영상 상태 확인"}
        </button>
        {editable && !item.metadata.kkachiNews ? (
          <button
            type="button"
            className="primary-button"
            disabled={!ready}
            onClick={() => void act("send-to-review", { version: item.version, mediaProof: media?.proof })}
          >
            이 화면에서 최종 확인
          </button>
        ) : null}
      </div>
      {item.status === "review" ? (
        <fieldset className={styles.checks} disabled={disabled}>
          <legend>발행 전 확인</legend>
          {checks.map(([key, label]) => (
            <label key={key}>
              <input
                type="checkbox"
                checked={checked.includes(key)}
                onChange={(e) => setChecked(e.target.checked ? [...checked, key] : checked.filter((x) => x !== key))}
              />{" "}
              {label}
            </label>
          ))}
          <button
            type="button"
            className="primary-button"
            disabled={!ready || checked.length !== checks.length}
            onClick={() =>
              void act("review", {
                version: item.version,
                mediaProof: media?.proof,
                result: "ready",
                checks: checked.map((key) => ({ key, ok: true, by: "me" })),
              })
            }
          >
            검수 완료 · 발행 준비
          </button>
          <small>여기서는 게시되지 않아요. 다음 단계에서 계정과 최종본을 확인하고 발행하세요.</small>
        </fieldset>
      ) : null}
    </section>
  );
}
