"use client";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { ExternalLink, X } from "lucide-react";
import { apiRequest } from "@/lib/api-client";
import { bundleWords, X_BUNDLES, xPostUrl, xSearchUrl, type XLang } from "@/lib/youtube-process/x-search";
import { CostTag, tokenEstimate, useCostModels } from "./cost-notice";
import { useSession } from "./session-provider";

// 주제 찾기 › X 글 (직원 요청 2026-12-14, 대표: API 없이 X에서 검색만): the search opens on x.com in this browser, signed in with the
// staff member's own X account; a post found there comes back as a link + numbers in the new video's 전달 사항. A pasted address fills
// 글 첫머리 (a foreign one in Korean, the original below it) and 올린 날 (직원 요청 2026-12-23); the counts are not in X's public answer.
const SAVED_KEY = "yp-x-bundles";
type Post = { link: string; date: string; views: string; likes: string; marks: string; head: string; article: boolean; video: boolean; talk: string };
type Read = { url: string; date: string; head: string; original: string; lang: string; translated: boolean };
const LANGS: Record<string, string> = { en: "영어", ja: "일본어", zh: "중국어", es: "스페인어", fr: "프랑스어", de: "독일어", pt: "포르투갈어" };
const DEMO_READ = { date: "2026-12-20", head: "직장을 그만두고 1년이 지났다. 돈보다 먼저 바뀐 건 아침이었다.", original: "It has been a year since I quit my job. The first thing that changed was not money. It was my mornings.", lang: "en", translated: true };
const EMPTY: Post = { link: "", date: "", views: "", likes: "", marks: "", head: "", article: false, video: false, talk: "" };

export function XPostSearch({ bundles = X_BUNDLES, channel }: { bundles?: typeof X_BUNDLES; channel?: string }) {
  const router = useRouter();
  const [words, setWords] = useState(bundleWords(X_BUNDLES[0], "all"));
  const [lang, setLang] = useState<XLang>("all");
  const [days, setDays] = useState(7);
  const [minLikes, setMinLikes] = useState(1000);
  const [saved, setSaved] = useState<string[]>([]);
  const [post, setPost] = useState<Post>(EMPTY);
  useEffect(() => { try { setSaved(JSON.parse(localStorage.getItem(SAVED_KEY) ?? "[]")); } catch { /* 내 브라우저에만 두는 편의 기능 */ } }, []);
  const keep = (next: string[]) => { setSaved(next); try { localStorage.setItem(SAVED_KEY, JSON.stringify(next)); } catch { /* 저장 못 해도 검색은 된다 */ } };

  const ready = words.trim().length > 0;
  const href = (sort: "top" | "live") => xSearchUrl({ words, days, minLikes, lang, sort });
  const found = xPostUrl(post.link), address = found?.url ?? "";
  const { accessToken, demo } = useSession();
  const models = useCostModels();
  const [read, setRead] = useState<Read | null>(null);
  const [asking, setAsking] = useState(""), [failed, setFailed] = useState("");
  // Only what the last address filled is replaced; words the staff member typed stay.
  useEffect(() => {
    if (!address || (!demo && !accessToken)) return;
    let live = true;
    const wait = setTimeout(() => {
      setAsking(address); setFailed("");
      (demo ? Promise.resolve<Read>({ url: address, ...DEMO_READ }) : apiRequest<Read>(`/api/v1/content/finder?xpost=${encodeURIComponent(address)}`, { token: accessToken })).then(next => {
        if (!live) return;
        setRead(last => { setPost(now => ({ ...now, date: !now.date || now.date === last?.date ? next.date : now.date, head: !now.head || now.head === last?.head ? next.head : now.head })); return next; });
      }, error => { if (live) setFailed(error instanceof Error ? error.message : "X에서 글을 받지 못했어요. 첫머리를 직접 적어 주세요."); })
        .finally(() => { if (live) setAsking(""); });
    }, 400);
    return () => { live = false; clearTimeout(wait); };
  }, [address, demo, accessToken]);
  const shown = read?.url === address ? read : null;
  const field = (key: keyof Post) => ({ value: post[key] as string, onChange: (event: { target: { value: string } }) => setPost({ ...post, [key]: event.target.value }) });
  const makeVideo = () => {
    if (!found) return;
    const numbers = [post.views && `조회 ${post.views}`, post.likes && `좋아요 ${post.likes}`, post.marks && `북마크 ${post.marks}`].filter(Boolean).join(" · ");
    const note = [`근거: X 글 ${found.url}`, `글쓴이 ${found.author}${post.date ? ` · 올린 날 ${post.date}` : ""}${numbers ? ` · ${numbers}` : ""}`,
      [post.article ? "장문" : "", post.video ? "영상 첨부" : ""].filter(Boolean).join(" · "), post.head && `첫머리: ${post.head}`, shown?.translated && `원문 첫머리: ${shown.original}`, post.talk && `글쓴이 본인 영상: ${post.talk}`]
      .filter(Boolean).join("\n");
    router.push(`/content/plan?project=new&view=topic&note=${encodeURIComponent(note.slice(0, 2000))}${channel ? `&channel=${encodeURIComponent(channel)}` : ""}`);
  };

  return <>
    <section className="yp-card">
      <div className="yp-card-h"><b>X에서 글 찾기</b><span className="yp-gq">내 X 계정으로 로그인된 이 브라우저의 새 탭에서 열려요</span></div>
      <div className="yp-card-b">
      <div className="yp-chips" role="group" aria-label="검색어 묶음">
        {bundles.map(bundle => <button key={bundle.name} type="button" className={`yp-chip${words === bundleWords(bundle, lang) ? " yp-on" : ""}`} onClick={() => setWords(bundleWords(bundle, lang))}>{bundle.name}</button>)}
        {saved.map(item => <span key={item} className="yp-xs-pair">
          <button type="button" className={`yp-chip${words === item ? " yp-on" : ""}`} onClick={() => setWords(item)}>{item.length > 24 ? `${item.slice(0, 24)}…` : item}</button>
          <button type="button" className="yp-chip" aria-label={`${item} 묶음 지우기`} onClick={() => keep(saved.filter(row => row !== item))}><X size={12} aria-hidden="true" /></button></span>)}
      </div>
      <label className="yp-field"><span className="yp-fld-h"><b>검색어 · 여러 개는 OR로 이어요</b></span>
        <input className="yp-in" value={words} onChange={event => setWords(event.target.value)} placeholder="예) 커리어 OR 이직" /></label>
      <div className="yp-xs-row">
        <select className="yp-in yp-w-auto" aria-label="기간" value={days} onChange={event => setDays(Number(event.target.value))}><option value={7}>최근 7일</option><option value={14}>최근 14일</option><option value={30}>최근 30일</option></select>
        <select className="yp-in yp-w-auto" aria-label="좋아요 하한" value={minLikes} onChange={event => setMinLikes(Number(event.target.value))}>
          {[0, 100, 1000, 5000, 10000].map(value => <option key={value} value={value}>{value ? `좋아요 ${value.toLocaleString("ko-KR")} 이상` : "좋아요 상관없음"}</option>)}</select>
        <select className="yp-in yp-w-auto" aria-label="언어" value={lang} onChange={event => { const next = event.target.value as XLang; const bundle = X_BUNDLES.find(row => bundleWords(row, lang) === words); setLang(next); if (bundle) setWords(bundleWords(bundle, next)); }}>
          <option value="all">모든 언어</option><option value="ko">한국어</option><option value="en">영어</option></select>
        <span className="yp-xs-grow" />
        <button type="button" className="yp-btn yp-sm" disabled={!ready || saved.includes(words.trim()) || X_BUNDLES.some(row => bundleWords(row, lang) === words)} onClick={() => keep([...saved, words.trim()].slice(-12))}>이 검색어 저장</button>
      </div>
      <div className="yp-xs-row">
        <a className={`yp-btn yp-pri`} aria-disabled={!ready} href={ready ? href("top") : undefined} target="_blank" rel="noreferrer"><ExternalLink size={14} aria-hidden="true" /> X에서 인기순으로 보기</a>
        <a className={`yp-btn`} aria-disabled={!ready} href={ready ? href("live") : undefined} target="_blank" rel="noreferrer"><ExternalLink size={14} aria-hidden="true" /> 최신순으로 보기</a>
      </div>
      <p className="yp-hint yp-xs-hint">X는 로그인해야 검색 결과가 나와요. 처음이면 이 브라우저에서 x.com에 내 계정으로 한 번 로그인해 두세요. 조회수 순 정렬은 X에 없어서 인기순으로 보고 조회수를 직접 확인해요.</p>
      </div>
    </section>

    <section className="yp-card yp-xs-gap">
      <div className="yp-card-h"><b>찾은 글로 새 영상 만들기</b><span className="yp-gq">글 주소와 수치가 주제 단계의 전달 사항에 들어가요</span>
        <CostTag kind="paid" what="외국어 글 번역" amount={tokenEstimate(models.haiku, 800, 400)} upTo /></div>
      <div className="yp-card-b">
      <label className="yp-field"><span className="yp-fld-h"><b>X 글 주소</b></span><input className="yp-in" {...field("link")} placeholder="https://x.com/…/status/…" /></label>
      {post.link && !found ? <p className="yp-hint yp-warn-t yp-xs-hint" role="alert">X 글 하나의 주소(…/status/숫자)를 넣어 주세요.</p> : null}
      <div className="yp-xs-grid">
        <label className="yp-field"><span className="yp-fld-h"><b>올린 날</b></span><input className="yp-in" type="date" {...field("date")} /></label>
        <label className="yp-field"><span className="yp-fld-h"><b>조회수</b></span><input className="yp-in" {...field("views")} placeholder="예) 559만" /></label>
        <label className="yp-field"><span className="yp-fld-h"><b>좋아요</b></span><input className="yp-in" {...field("likes")} /></label>
        <label className="yp-field"><span className="yp-fld-h"><b>북마크</b></span><input className="yp-in" {...field("marks")} /></label>
      </div>
      <p className="yp-hint yp-xs-hint">글 첫머리와 올린 날은 주소를 넣으면 저절로 채워져요. 조회수 · 좋아요 · 북마크는 X가 무료로 내주지 않아서 직접 적어 주세요.</p>
      <label className="yp-field"><span className="yp-fld-h"><b>글 첫머리</b>{shown?.translated ? <span className="yp-gq">{LANGS[shown.lang.slice(0, 2)] ?? "외국어"} 글을 한국어로 옮겼어요</span> : null}</span>
        <textarea className="yp-in" rows={3} {...field("head")} maxLength={200} aria-busy={asking === address && Boolean(address)} /></label>
      <div role="status">
        {asking && asking === address ? <p className="yp-hint yp-xs-hint">글을 불러오는 중이에요…</p> : null}
        {shown && !shown.head ? <p className="yp-hint yp-warn-t yp-xs-hint">글자 없이 링크나 사진만 있는 글이에요. 첫머리를 직접 적어 주세요.</p> : null}
        {shown?.original && !shown.translated ? <p className="yp-hint yp-warn-t yp-xs-hint">한국어로 옮기지 못해서 원문을 넣었어요.</p> : null}
        {failed && address && !shown ? <p className="yp-hint yp-warn-t yp-xs-hint">{failed}</p> : null}
      </div>
      {shown?.translated ? <p className="yp-xs-orig" lang={shown.lang}><b>원문</b> {shown.original}</p> : null}
      <label className="yp-field"><span className="yp-fld-h"><b>글쓴이 본인이 나온 영상 (인터뷰·강연 주소나 메모)</b></span><input className="yp-in" {...field("talk")} maxLength={300} /></label>
      <div className="yp-xs-row">
        <label><input type="checkbox" checked={post.article} onChange={event => setPost({ ...post, article: event.target.checked })} /> 장문</label>
        <label><input type="checkbox" checked={post.video} onChange={event => setPost({ ...post, video: event.target.checked })} /> 영상 첨부</label>
        <span className="yp-xs-grow" />
        <button type="button" className="yp-btn yp-pri" disabled={!found} onClick={makeVideo}>새 영상으로 만들기</button>
      </div>
      </div>
    </section>
  </>;
}
