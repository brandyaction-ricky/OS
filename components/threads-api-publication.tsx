"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { apiRequest } from "@/lib/api-client";
import type { ChannelConnection } from "@/lib/channel-types";
import type { OsRecord } from "@/lib/record-types";
import { threadsPostLength, threadsPostRole, threadsPostsProblem } from "@/lib/threads-posts";
import { kkachiItem, type VideoPreview } from "@/lib/threads-video";
import { VideoProof } from "./threads-video-review";
import { useSession } from "./session-provider";

type Publication = {
  state: "running" | "retryable" | "uncertain" | "published" | "mock_complete";
  mode: "mock" | "live";
  accountOwnerId: string; accountKey?: string; accountName: string; posts: string[];
  publishedCount: number; total: number; permalink: string; errorCode?: string;
};
type Readiness = {
  media?: VideoPreview;
  mode: "mock" | "live"; enabled: boolean; ready: boolean; reason: string;
  connections: (ChannelConnection & { publicationAccountKey?: string })[]; publication: Publication | null;
};
type Props = { item: OsRecord; onRefresh: () => Promise<void> };
// 다채널 2단계: a person may hold several Threads accounts, so a choice is the owner and the account (just the owner where no key came).
const keyOf = (row: { ownerId: string; accountKey?: string }) => row.accountKey ? `${row.ownerId}:${row.accountKey}` : row.ownerId;
const publicationKey = (publication: Publication) => keyOf({ ownerId: publication.accountOwnerId, accountKey: publication.accountKey });
const locksAccount = (publication: Publication | null | undefined) => Boolean(publication && !(publication.state === "retryable" && publication.publishedCount === 0));
const safePermalink = (value: string) => {
  try { const url = new URL(value); return url.protocol === "https:" && !url.username && !url.password && ["threads.com", "www.threads.com", "threads.net", "www.threads.net"].includes(url.hostname) ? url.href : null; }
  catch { return null; }
};

/** Only an explicit human confirmation can dispatch. Opening or refreshing reads state. */
export function ThreadsApiPublication({ item, onRefresh }: Props) {
  const { accessToken } = useSession();
  const [status, setStatus] = useState<Readiness | null>(null);
  const [loading, setLoading] = useState(true), [verified, setVerified] = useState(false), [busy, setBusy] = useState(false);
  const [accountKey, setAccountKey] = useState(""), [confirmed, setConfirmed] = useState(false);
  const [error, setError] = useState(""), [needsCheck, setNeedsCheck] = useState(false);
  const inFlight = useRef(false), sequence = useRef(0), active = useRef(true);
  useEffect(() => { active.current = true; return () => { active.current = false; }; }, []);
  const [loadedVideo,setLoadedVideo]=useState("");
  const endpoint = `/api/v1/content/automation/threads-publication/${item.id}`;
  const applyStatus = useCallback((next: Readiness) => {
    setStatus(next); setVerified(true);
    setAccountKey(previous => {
      if (locksAccount(next.publication)) return publicationKey(next.publication!);
      const available = next.connections.filter(row => row.platform === "threads" && row.status === "connected" && row.mock === (next.mode === "mock"));
      const pick = available.find(row => keyOf(row) === previous) ?? (next.publication ? available.find(row => keyOf(row) === publicationKey(next.publication!)) : undefined) ?? available[0];
      return pick ? keyOf(pick) : "";
    });
  }, []);
  const read = useCallback(async (manual = false) => {
    const request = ++sequence.current;
    setLoading(true); setVerified(false); setConfirmed(false);
    try {
      const next = await apiRequest<Readiness>(endpoint, { token: accessToken });
      if (!active.current || request !== sequence.current) return;
      applyStatus(next);
      if (manual) { setError(""); setNeedsCheck(false); }
    } catch (issue) {
      if (active.current && request === sequence.current) setError(issue instanceof Error ? issue.message : "발행 상태를 불러오지 못했습니다.");
    } finally { if (active.current && request === sequence.current) setLoading(false); }
  }, [accessToken, endpoint, applyStatus]);
  useEffect(() => { void read(); }, [read, item.version]);
  const publication = status?.publication;
  const posts = publication?.posts ?? (Array.isArray(item.metadata.posts) ? item.metadata.posts.filter((post): post is string => typeof post === "string") : []);
  const connected = status?.connections.filter(row => row.platform === "threads" && row.status === "connected" && row.mock === (status.mode === "mock")) ?? [];
  const account = connected.find(row => keyOf(row) === accountKey);
  const terminal = publication?.state === "published" || publication?.state === "mock_complete";
  const uncertain = publication?.state === "uncertain", running = publication?.state === "running";
  const retry = publication?.state === "retryable";
  const accountLocked = locksAccount(publication), partialRetry = retry && publication.publishedCount > 0;
  const approved = ["ready", "scheduled"].includes(item.status);
  const media=status?.media;
  const videoReady=!kkachiItem(item)||Boolean(media?.version===item.version&&media.proof&&(media.stage==="text"||media.playback&&loadedVideo===media.playback));
  const canPublish = Boolean(videoReady && status?.ready && status.enabled && verified && approved && account && /^[0-9a-f]{64}$/.test(account.publicationAccountKey ?? "") && !threadsPostsProblem(posts, 1)
    && !loading && !busy && !terminal && !uncertain && !running && !needsCheck);
  const permalink = publication?.permalink ? safePermalink(publication.permalink) : null;
  const submit = async () => {
    if (!canPublish || !confirmed || inFlight.current) return;
    inFlight.current = true; setBusy(true); setConfirmed(false); setError("");
    try {
      const result = await apiRequest<Readiness>(endpoint, { token: accessToken, method: "POST", body: JSON.stringify({ expectedVersion: item.version, accountOwnerId: account!.ownerId, ...(account!.accountKey ? { accountKey: account!.accountKey } : {}), expectedAccountKey: account!.publicationAccountKey, ...(media?.proof?{mediaProof:media.proof}:{}), confirm: true }) });
      if (!active.current) return;
      applyStatus(result);
      await onRefresh();
    } catch (issue) {
      if (!active.current) return;
      // A failed response is not proof that nothing was published. Never auto-retry.
      setError(issue instanceof Error ? issue.message : "발행 요청 결과를 확인하지 못했습니다.");
      setNeedsCheck(true);
      await read();
    } finally { inFlight.current = false; if (active.current) setBusy(false); }
  };

  return <section className="ca-v07-api-publish" aria-label="Threads 공식 API 발행">
    <header><div><span className="ca-v07-eyebrow">검수 다음 단계</span><h3>Threads에 발행</h3></div><button className="secondary-button" type="button" disabled={loading || busy} onClick={() => void read(true)}>발행 상태 확인</button></header>
    {kkachiItem(item)?<p>@ai.kkachi · {media?.playback?"첫 글에 아래 영상이 함께 올라가고, 나머지는 답글로 이어집니다.":"계정과 발행할 내용을 확인해 주세요."}</p>:<p>승인한 글을 Meta 공식 API로 올립니다. Aside는 미승인 초안 저장까지만 맡습니다.</p>}
    {loading ? <p role="status">게시 계정과 발행 상태를 확인하고 있습니다…</p> : null}
    {status?.mode === "mock" && (!publication || publication.mode === "mock") ? <div className="ca-v07-note">모의 검수 모드입니다. 아래 동작은 실제 Threads에 게시하지 않습니다.</div> : null}
    {publication ? <div className="ca-v07-api-progress" role="status">
      <strong>{publication.state === "published" ? "발행 완료" : publication.state === "mock_complete" ? "모의 발행 확인 완료" : uncertain ? "게시 결과 확인 필요" : running ? "발행 처리 중" : "남은 글 발행 대기"}</strong>
      <span>{publication.publishedCount}/{publication.total}개 {publication.mode === "mock" ? "모의 처리" : "게시 확인"} · @{publication.accountName.replace(/^@/, "")}</span>
      {permalink ? <a href={permalink} target="_blank" rel="noopener noreferrer">게시된 본문 보기 ↗</a> : null}
    </div> : null}
    {uncertain ? <p className="ca-v07-note">직전 요청이 실제로 게시됐는지 확인해야 합니다. 중복 게시를 막기 위해 다시 발행할 수 없습니다. 게시 계정의 결과를 확인한 뒤 관리자에게 알려주세요.</p>
      : running ? <p className="ca-v07-note">이 창을 닫아도 발행 요청이 취소되지는 않습니다. 잠시 후 ‘발행 상태 확인’을 눌러주세요.</p>
      : partialRetry ? <p className="ca-v07-note">이미 게시된 글은 다시 올리지 않습니다. 같은 계정·원고로 남은 {Math.max(0, publication!.total - publication!.publishedCount)}개를 이어 올립니다.</p>
        : retry ? <p className="ca-v07-note">아직 게시된 글이 없습니다. 게시할 계정을 다시 선택하고 원고를 확인해 주세요.</p> : null}
    {!terminal && !loading && !status?.ready && !uncertain && !running ? <div className="ca-v07-note">{status?.reason || "발행 준비를 확인해 주세요."}</div> : null}
    {!approved && !terminal ? <p><Link href={`/automation/review?sel=${item.id}`}>원고 최종 확인으로 이동 →</Link></p> : null}
    {!terminal ? <label>게시할 Threads 계정
      <select value={accountKey} disabled={busy || loading || accountLocked} onChange={event => { setAccountKey(event.target.value); setConfirmed(false); }}>
        <option value="">계정을 선택해 주세요</option>
        {connected.map(row => <option key={keyOf(row)} value={keyOf(row)}>@{row.accountName.replace(/^@/, "")}{row.teamShared ? " · 팀 공유" : " · 내 계정"}</option>)}
        {publication && !connected.some(row => keyOf(row) === publicationKey(publication)) ? <option value={publicationKey(publication)}>@{publication.accountName.replace(/^@/, "")} · 연결 확인 필요</option> : null}
      </select>
    </label> : null}
    {!terminal && !loading && !account ? <p><Link href="/settings/account">내 계정에서 Threads 연결 확인 →</Link></p> : null}
    {!terminal && !loading && account && !/^[0-9a-f]{64}$/.test(account.publicationAccountKey ?? "") ? <p className="ca-v07-note">게시 계정을 다시 확인해야 합니다. ‘발행 상태 확인’을 눌러 최신 연결을 불러와 주세요.</p> : null}
    {media?.playback?<VideoProof key={media.playback} media={media} onLoaded={ok=>{setLoadedVideo(ok?media.playback!:"");if(!ok)setConfirmed(false);}}>
      <div className="ca-v07-thread-preview">{posts.map((post,i)=><div className="ca-v07-thread-bubble" key={i}><small>{i+1}/{posts.length} · {threadsPostRole(posts,i)}</small><p>{post}</p></div>)}</div>
    </VideoProof>:<details className="ca-v07-api-preview" open>
      <summary>{terminal ? "발행한 원고" : "게시될 원고"} · {posts.length}개</summary>
      <p>본문부터 마지막 답글까지 아래 순서로 이어집니다.</p>
      <ol>{posts.map((post, index) => <li key={index}><div><strong>{threadsPostRole(posts, index)}</strong><small>{threadsPostLength(post)}/500자</small></div><p>{post}</p></li>)}</ol>
    </details>}
    {error ? <p role="alert" className="ca-v07-error">{error}</p> : null}
    {needsCheck ? <p className="ca-v07-note">다시 누르기 전에 ‘발행 상태 확인’으로 게시 결과부터 확인해 주세요.</p> : null}
    {!terminal && !uncertain && !running ? <>
      <label className="ca-v07-check"><input type="checkbox" checked={confirmed} disabled={!canPublish} onChange={event => setConfirmed(event.target.checked)} />
        <span>{account ? `@${account.accountName.replace(/^@/, "")} 계정과` : "게시 계정과"} 위 원고{media?.playback?"와 첨부 영상":""}를 직접 확인했습니다.</span></label>
      <button type="button" className="primary-button ca-v07-api-submit" disabled={!canPublish || !confirmed} onClick={() => void submit()}>
        {busy ? "발행 결과 확인 중…" : status?.mode === "mock" ? (partialRetry ? "남은 글 모의 발행" : "모의 API 발행 확인") : partialRetry ? "확인하고 남은 글 발행" : media?.playback?"승인하고 영상과 함께 발행":"확인하고 Threads에 발행"}
      </button>
    </> : null}
  </section>;
}
