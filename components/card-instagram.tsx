"use client";
import Link from "next/link";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { ExternalLink, Send, X } from "lucide-react";
import { toonUploads, type CardDraft } from "@/lib/cardnews/formats";
import { cardInstagramBlocked, cardInstagramRun, cardPost, type CardInstagramRun, type CardInstagramStatus } from "@/lib/cardnews/instagram";
import { YpSection, type YpPage } from "./youtube-process-frame";

const when = (at: string) => new Date(at).toLocaleString("ko-KR", { month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" });

/** 내보내기 › 인스타에 바로 올리기 (요청 2027-01-01): see the post as it will go up, approve it, and OS posts it. */
export function CardInstagram({ page, draft, issue, preview }: { page: YpPage; draft: CardDraft; issue: string; preview: (index: number) => ReactNode }) {
  const { client, bundle } = page, project = bundle!.project, cards = bundle!.stages.cards.data, sig = cards.confirmed?.sig ?? "";
  const [status, setStatus] = useState<CardInstagramStatus | null>(null);
  const [failed, setFailed] = useState("");
  const [open, setOpen] = useState<{ episode: number; absent: boolean } | null>(null);
  const [account, setAccount] = useState("");
  const [sending, setSending] = useState(0);
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    let live = true;
    client?.cardInstagram(project.id).then(result => { if (!live) return; setStatus(result); setAccount(result.accounts.length === 1 ? result.accounts[0].accountKey : ""); },
      reason => { if (live) setFailed(reason instanceof Error ? reason.message : "인스타 연결을 확인하지 못했어요."); });
    return () => { live = false; };
  }, [client, project.id]);
  useEffect(() => { if (open) dialog.current?.showModal(); else dialog.current?.close(); }, [open]);

  const practice = status?.mode !== "live", now = Date.now(), episodes = toonUploads(draft).length;
  const post = open ? cardPost(draft, open.episode) : null;
  const picked = status?.accounts.find(row => row.accountKey === account);
  const send = async () => {
    if (!open || !client) return;
    const { episode, absent } = open;
    setOpen(null); setSending(episode);
    try {
      const stage = await client.postCardInstagram(project.id, { episode, sig, confirm: true, ...(picked ? { account: { ownerId: picked.ownerId, accountKey: picked.accountKey } } : {}), ...(absent ? { absent: true } : {}) });
      page.setBundle(current => current?.project.id === project.id ? { ...current, stages: { ...current.stages, cards: stage } } : current);
    } catch (reason) { page.fail(reason); } finally { setSending(0); }
  };
  const said = (run: CardInstagramRun) => run.state === "running" ? "올리는 중이에요. 1~2분 걸려요."
    : run.state === "failed" ? `못 올렸어요 · ${run.error ?? ""}`
    : run.state === "uncertain" ? `올라갔는지 확인하지 못했어요. 인스타에서 @${run.account}에 올라갔는지 봐 주세요. 있으면 아래에 주소를 남기고, 없으면 다시 올려 주세요.`
    : run.mode === "practice" ? `연습을 마쳤어요 · ${run.by} 승인 · ${when(run.at)} · 이미지를 인스타가 받는 형식(JPEG)으로 만들어 밖에서 열리는 것까지 확인했어요. 실제로는 올라가지 않았어요.`
    : `올렸어요 · ${run.by} 승인 · ${when(run.at)} · @${run.account}${run.permalink ? "" : " · 주소를 받지 못했어요. 아래에 주소를 남겨 주세요."}`;

  return <YpSection n={2} title="인스타에 바로 올리기" gq={!status ? "" : practice ? "연습 중 · 실제로 올라가지 않아요" : "확인하고 승인하면 OS가 올려요"}>
    {failed ? <p className="yp-hint" role="alert">{failed}</p> : null}
    {status && !practice && !status.accounts.length ? <p className="yp-hint">올릴 수 있는 인스타 계정이 없어요. <Link href="/settings/account">내 계정</Link>에서 게시용으로 연결하거나, 연결한 사람에게 팀 공유를 부탁해 주세요.</p> : null}
    {status ? <ul className="yp-card-ig">{Array.from({ length: episodes }, (_, at) => at + 1).map(episode => {
      const run = cardInstagramRun(cards, episode, now), plan = cardPost(draft, episode)!, unclear = run?.state === "uncertain";
      const stop = issue || plan.problem || cardInstagramBlocked(cards, episode, status.mode, now, unclear), up = run?.state === "done" && run.mode === "live";
      return <li key={episode}>
        {episodes > 1 ? <b>{draft.slides[plan.from].fields.episode?.trim() || `${episode}화`}</b> : null}
        {sending === episode ? <p role="status">{practice ? "연습으로 올리는 중이에요." : "올리는 중이에요."} 1~2분 걸려요. 이 화면을 열어 두세요.</p>
          : run ? <p role="status" className={run.state === "failed" || unclear ? "yp-card-ig-bad" : undefined}>{said(run)}</p> : null}
        {up || sending === episode ? null : stop && run?.state !== "running" ? <p className="yp-hint">{stop}</p> : null}
        <div className="yp-row-btns">
          {up && run.permalink ? <a className="yp-btn" href={run.permalink} target="_blank" rel="noreferrer"><ExternalLink size={14} aria-hidden="true" /> 인스타에서 보기</a> : null}
          {run?.state === "running" && !sending ? <button type="button" className="yp-btn" onClick={() => void page.reload()}>결과 다시 보기</button> : null}
          {up || run?.state === "running" ? null : <button type="button" className="yp-btn yp-pri" disabled={Boolean(stop || sending) || (!practice && !status.accounts.length)} onClick={() => setOpen({ episode, absent: unclear })}>
            <Send size={14} aria-hidden="true" /> {practice ? "연습으로 올려 보기" : unclear ? "인스타에 없어요 · 다시 올리기" : "인스타에 올리기"}</button>}
        </div>
      </li>;
    })}</ul> : null}
    <dialog ref={dialog} className="yp-modal yp-wide" aria-labelledby="yp-card-ig-title" onClose={() => setOpen(null)}>
      <div className="yp-modal-h"><span id="yp-card-ig-title">{practice ? "연습으로 올려 보기" : "인스타에 올리기"}</span><span className="yp-sp" /><button type="button" className="yp-ib" aria-label="닫기" onClick={() => setOpen(null)}><X size={14} /></button></div>
      {post ? <div className="yp-modal-b yp-card-ig-post">
        {practice ? <p className="yp-note">연습이에요. 실제 인스타에는 올라가지 않아요.</p>
          : <label className="yp-lbl">올릴 계정 <select className="yp-in yp-w-auto" value={account} onChange={event => setAccount(event.target.value)}>
            {status!.accounts.length === 1 ? null : <option value="">계정을 골라 주세요</option>}{status!.accounts.map(row => <option key={row.accountKey} value={row.accountKey}>@{row.name}</option>)}</select></label>}
        <div><b>카드 {post.to - post.from}장</b> <span className="yp-gq">왼쪽부터 이 순서로 올라가요</span></div>
        <ol className="yp-card-strip">{Array.from({ length: post.to - post.from }, (_, at) => <li key={at}>{preview(post.from + at)}<span>{at + 1}</span></li>)}</ol>
        <div><b>캡션</b> <span className="yp-gq">{[...post.text].length.toLocaleString("ko-KR")} / 2,200자</span></div>
        <p className="yp-card-ig-text">{post.text || "캡션 없이 올라가요."}</p>
      </div> : null}
      <div className="yp-modal-f"><button type="button" className="yp-btn" onClick={() => setOpen(null)}>취소</button>
        <button type="button" className="yp-btn yp-pri" disabled={!practice && !picked} onClick={() => void send()}>{practice ? "승인하고 연습하기" : picked ? `승인하고 @${picked.name}에 올리기` : "승인하고 올리기"}</button></div>
    </dialog>
  </YpSection>;
}
