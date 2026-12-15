"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Image as ImageIcon, Film, Plus } from "lucide-react";
import { apiRequest } from "@/lib/api-client";
import { AD_IMAGE_STEPS, AD_VIDEO_STEPS, type AdAspect, type AdSetup } from "@/lib/ad-production";
import { emptyImageCreative, imageBriefProblems, type ImageBrief } from "@/lib/image-creative/model";
import { nextAction } from "@/lib/youtube-process/next";
import { projectName, stepHref, type YpProject, type YpTrashed } from "@/lib/youtube-process/project";
import type { YpClient } from "./youtube-process-data";
import { useSession } from "./session-provider";
import { useImageProductCatalog } from "./use-image-product-catalog";
import { ImageProductFields } from "./image-product-fields";
import { loadDemoImages, saveNewDemoAd, demoImageRow } from "./image-creative-demo";
import type { ImageProjectRow, ImageProjectBundle } from "./image-creative-workspace";
import "./ad-production.css";
import { quickAdDefaults } from "@/lib/ad-quick-start";
import { AdSourceStudio } from "./ad-source-studio";

type Kind = "video" | "image";
type Bucket = "open" | "stalled" | "done" | "trash";
type Row = {
  id: string;
  title: string;
  kind: Kind;
  step: number;
  updated: string;
  test: boolean;
  href: string;
  finished: boolean;
  trash: boolean;
};
const tabs: [Bucket, string][] = [
  ["open", "진행 중"],
  ["stalled", "멈춤"],
  ["done", "끝난 광고"],
  ["trash", "휴지통"],
];
const stepForVideo = (p: YpProject) =>
  ({ topic: 2, draft: 3, outline: 3, make: 4, review: 5, upload: 6, shorts: 6, done: 6 })[p.yp.stage];
export function AdLibrary({
  projects,
  bin,
  client,
  onCopy,
  onTrash,
  onRefresh,
  error,
}: {
  projects: YpProject[] | null;
  bin: (YpTrashed & { canManage: boolean })[];
  client: YpClient | null;
  onCopy: (p: YpProject) => void;
  onTrash: (p: YpProject) => void;
  onRefresh: () => void;
  error: string;
}) {
  const { demo, accessToken, profile } = useSession();
  const [images, setImages] = useState<ImageProjectRow[]>([]),
    [deleted, setDeleted] = useState<ImageProjectRow[]>([]);
  const [bucket, setBucket] = useState<Bucket>("open"),
    [kind, setKind] = useState<Kind | "all">("all"),
    [query, setQuery] = useState("");
  const [reuse, setReuse] = useState<{ setup: AdSetup; kind: Kind } | null>(null);
  const [create, setCreate] = useState(false),
    [issue, setIssue] = useState(""),
    [attempt, setAttempt] = useState(0),
    [ready, setReady] = useState(false);
  useEffect(() => {
    if (!demo && !accessToken) return;
    const abort = new AbortController();
    async function read() {
      if (demo) {
        const rows = loadDemoImages().map(demoImageRow);
        setImages(rows.filter((r) => !r.archivedAt));
        setDeleted(rows.filter((r) => r.archivedAt));
      } else {
        const [live, trash] = await Promise.all(
          ["", "/trash"].map((path) =>
            apiRequest<{ projects: ImageProjectRow[] }>("/api/v1/content/image-creatives" + path, {
              token: accessToken,
              signal: abort.signal,
            }),
          ),
        );
        if (abort.signal.aborted) return;
        setImages(live.projects);
        setDeleted(trash.projects);
      }
      setReady(true);
      setIssue("");
    }
    void read().catch((e) => {
      if (!abort.signal.aborted) setIssue(e.message);
    });
    return () => abort.abort();
  }, [demo, accessToken, attempt]);
  const video = (p: YpProject, trash = false): Row => ({
    id: p.id,
    title: projectName(p),
    kind: "video",
    step: stepForVideo(p),
    updated: p.yp.contentUpdatedAt,
    test: !!p.yp.isTest,
    href: p.yp.stage === "done" ? stepHref(5, p.id) : nextAction(p).href,
    finished: !!p.yp.adRelease,
    trash,
  });
  const img = (p: ImageProjectRow, trash = false): Row => ({
    id: p.id,
    title: p.title,
    kind: "image",
    step: p.step ?? 2,
    updated: p.updatedAt ?? "",
    test: !!p.isTest,
    href: "/content/images?project=" + encodeURIComponent(p.id),
    finished: !!p.released,
    trash,
  });
  const rows = [
    ...(projects ?? []).map((p) => video(p)),
    ...bin.map((b) => video(b.project, true)),
    ...images.map((p) => img(p)),
    ...deleted.map((p) => img(p, true)),
  ];
  const inBucket = (r: Row, b: Bucket) =>
    b === "trash"
      ? r.trash
      : !r.trash &&
        (b === "done"
          ? r.finished
          : !r.finished && (b !== "stalled" || Date.now() - Date.parse(r.updated) >= 7 * 86400000));
  const typed = rows.filter(
    (r) =>
      (kind === "all" || kind === r.kind) &&
      r.title.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()),
  );
  const shown = typed.filter((r) => inBucket(r, bucket)).sort((a, b) => b.updated.localeCompare(a.updated));
  async function newFormat(row: Row) {
    try {
      const setup =
        row.kind === "video"
          ? projects?.find((p) => p.id === row.id)?.yp.adSetup
          : (demo
              ? loadDemoImages().find((b) => b.project.id === row.id)
              : await apiRequest<ImageProjectBundle>("/api/v1/content/image-creatives/" + row.id, {
                  token: accessToken,
                })
            )?.state?.adSetup;
      if (!setup) {
        setIssue("이전 광고에 확인한 상품 근거가 없어요. 새 광고에서 근거를 입력해 주세요.");
        return;
      }
      setReuse({ setup, kind: row.kind === "video" ? "image" : "video" });
      setCreate(true);
    } catch (e) {
      setIssue((e as Error).message);
    }
  }
  if (create && client) return <NewAd client={client} reuse={reuse} cancel={() => setCreate(false)} />;
  return (
    <section className="ad-library">
      <header className="ad-library-head">
        <h1 className="page-title">내 광고</h1>
        <button
          className="yp-btn yp-pri"
          disabled={!client}
          onClick={() => {
            setReuse(null);
            setCreate(true);
          }}
        >
          <Plus size={16} /> 정본으로 광고 만들기
        </button>
      </header>
      <AdSourceStudio />
      <h2>기존 단계별 광고</h2>
      <div className="ad-library-tools">
        <div className="yp-seg2" aria-label="광고 상태">
          {tabs.map(([key, label]) => (
            <button
              type="button"
              key={key}
              className={bucket === key ? "yp-on" : ""}
              aria-pressed={bucket === key}
              onClick={() => setBucket(key)}
            >
              {label} {typed.filter((r) => inBucket(r, key)).length}
            </button>
          ))}
        </div>
        <div className="ad-kinds" role="group" aria-label="광고 형식">
          {(
            [
              ["all", "전체"],
              ["video", "영상"],
              ["image", "이미지"],
            ] as const
          ).map(([value, label]) => (
            <button
              type="button"
              className={kind === value ? "yp-btn yp-sm yp-pri" : "yp-btn yp-sm"}
              key={value}
              aria-pressed={kind === value}
              onClick={() => setKind(value)}
            >
              {label}
            </button>
          ))}
        </div>
        <input
          className="yp-in"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="광고 이름으로 찾기"
          aria-label="광고 이름"
        />
      </div>
      {bucket === "stalled" && <p>최근 7일 동안 수정하지 않은 진행 중 광고입니다.</p>}
      {(issue || error) && (
        <p role="alert">
          {issue || error}{" "}
          <button
            className="yp-btn"
            onClick={() => {
              setAttempt((n) => n + 1);
              onRefresh();
            }}
          >
            다시 불러오기
          </button>
        </p>
      )}
      <div className="ad-library-list">
        {shown.map((r) => {
          const p = projects?.find((p) => r.kind === "video" && p.id === r.id);
          const step = (r.kind === "video" ? AD_VIDEO_STEPS : AD_IMAGE_STEPS)[r.step - 1];
          return (
            <article className="ad-row" data-medium={r.kind} key={r.kind + r.id}>
              <div className="ad-row-main">
                <div className="ad-labels">
                  <span className="ad-medium">
                    {r.kind === "video" ? <Film size={16} /> : <ImageIcon size={16} />}
                    {r.kind === "video" ? "영상 광고" : "이미지 광고"}
                  </span>
                  {r.test && <span className="yp-tag">시험</span>}
                </div>
                <strong>{r.title}</strong>
                <small>
                  {bucket === "stalled" && "7일 이상 변경 없음 · "}
                  {r.finished ? "집행 기록 완료" : r.step + "/6 · " + step}
                  {r.updated && " · " + new Date(r.updated).toLocaleDateString("ko-KR") + " 수정"}
                </small>
              </div>
              {r.trash ? (
                r.kind === "image" ? (
                  <Link className="yp-btn" href="/content/images?view=trash">
                    휴지통에서 보기
                  </Link>
                ) : (
                  bin.find((b) => b.project.id === r.id)?.canManage && (
                    <button
                      className="yp-btn"
                      onClick={async () => {
                        try {
                          await client!.restore(r.id);
                          onRefresh();
                        } catch (e) {
                          setIssue((e as Error).message);
                        }
                      }}
                    >
                      복구
                    </button>
                  )
                )
              ) : (
                <>
                  <Link className="yp-btn yp-pri" href={r.href}>
                    {r.finished ? "집행 기록 보기" : step + " 열기"}
                  </Link>
                  {
                    <details>
                      <summary>더 보기</summary>
                      <button type="button" className="yp-btn" onClick={() => void newFormat(r)}>
                        같은 캠페인으로 {r.kind === "video" ? "이미지" : "영상"} 만들기
                      </button>
                      {p && (
                        <>
                          <button className="yp-btn" onClick={() => onCopy(p)}>
                            복제
                          </button>
                          {(demo ||
                            profile?.role === "admin" ||
                            [p.ownerId, p.assigneeId].includes(profile?.id ?? "")) && (
                            <button className="yp-btn" onClick={() => onTrash(p)}>
                              휴지통으로
                            </button>
                          )}
                        </>
                      )}
                    </details>
                  }
                </>
              )}
            </article>
          );
        })}
      </div>
      {!shown.length && !issue && !error && (
        <p className="yp-pempty" role="status">
          {ready && projects ? "조건에 맞는 광고가 없어요." : "광고를 불러오고 있어요…"}
        </p>
      )}
      <Link className="yp-lnk" href="/content/projects?view=discover&platform=short">
        지난 광고와 주제 살펴보기
      </Link>
    </section>
  );
}

function NewAd({
  client,
  cancel,
  reuse,
}: {
  client: YpClient;
  cancel: () => void;
  reuse: { setup: AdSetup; kind: Kind } | null;
}) {
  const router = useRouter(),
    { demo, accessToken } = useSession(),
    catalog = useImageProductCatalog(false, undefined);
  const [brief, setBrief] = useState<ImageBrief>(() => ({
      ...emptyImageCreative().brief,
      ...(reuse && {
        product: reuse.setup.product,
        objective: reuse.setup.goal,
        offer: reuse.setup.offer ?? "",
        audience: reuse.setup.audience ?? "",
        brand: reuse.setup.brand ?? "",
        ...(reuse.setup.productSource ? {productSource:reuse.setup.productSource} : {}),
      }),
    })),
    [kind, setKind] = useState<Kind>(reuse?.kind ?? "video");
  const [name, setName] = useState(""),
    [campaign, setCampaign] = useState(reuse?.setup.campaign ?? ""),
    [landing, setLanding] = useState(reuse?.setup.landingUrl ?? ""),
    [path, setPath] = useState<"free" | "paid">(reuse?.setup.path ?? "free");
  const [request, setRequest] = useState("");
  const campaignId = useRef("");
  const [test, setTest] = useState(false),
    [sizes, setSizes] = useState<AdAspect[]>([reuse?.kind === "image" ? "4x5" : "9x16"]),
    [evidence, setEvidence] = useState(reuse?.setup.evidence ?? "");
  const [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const base = kind === "video" ? "9x16" : "4x5";
  async function start() {
    if (busy) return;
    setError("");
    setBusy(true);
    try {
      campaignId.current ||= `ad-${crypto.randomUUID()}`;
      const defaults = quickAdDefaults(brief, kind, request, campaignId.current);
      const title = name.trim() || defaults.title;
      const facts = evidence.trim() || defaults.evidence,
        updated = { ...brief, facts, mainMessage: request.trim(), landingUrl: landing.trim() };
      const setup: AdSetup = {
        product: brief.product,
        brand: brief.brand,
        audience: brief.audience,
        offer: brief.offer,
        evidence: facts,
        goal: brief.objective,
        landingUrl: updated.landingUrl,
        campaign: campaign.trim() || defaults.campaign,
        aspects: sizes,
        path,
        ...(brief.productSource ? {productSource:brief.productSource} : {}),
      };
      const { adSetupSchema } = await import("@/lib/ad-production-schema");
      if (!adSetupSchema.safeParse(setup).success)
        throw new Error("상품·목표·제공 내용을 확인해 주세요. 연결 주소를 넣었다면 HTTPS 주소여야 해요.");
      const issue = imageBriefProblems(updated, true)[0];
      if (issue) throw new Error(issue);
      await catalog.verify(updated);
      if (kind === "video") {
        const p = await client.create({
          kind: "short",
          purpose: "ad",
          title,
          note: request.trim(),
          target: brief.audience.slice(0, 300),
          adSetup: setup,
          isTest: test,
        });
        router.push(stepHref(0, p.id));
      } else {
        const p = demo
          ? saveNewDemoAd(title, updated, setup, test)
          : await apiRequest<{ project: ImageProjectRow }>("/api/v1/content/image-creatives", {
              method: "POST",
              token: accessToken,
              body: JSON.stringify({ title, brief: updated, adSetup: setup, isTest: test }),
            });
        router.push("/content/images?project=" + encodeURIComponent(p.project.id));
      }
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  }
  return <form className="panel panel-pad-lg ad-setup ad-quick-start" onSubmit={event => { event.preventDefault(); void start(); }}>
    <header className="ad-library-head"><div><h1>새 광고</h1><p>상품을 고르면 정본의 타겟·제공 내용·목표를 가져와요.</p></div>
      <button className="secondary-button" type="button" onClick={cancel} disabled={busy}>목록으로</button></header>
    <fieldset disabled={busy}><legend>1. 상품과 형식</legend>
      <div className="ad-format-options">{(["video", "image"] as const).map(k => <label key={k}>
        <input type="radio" name="kind" checked={kind === k} onChange={() => {setKind(k);setSizes([k === "video" ? "9x16" : "4x5"]);}} />
        {k === "video" ? <Film size={18} /> : <ImageIcon size={18} />}{k === "video" ? "영상 · 30초" : "이미지 한 장"}
      </label>)}</div>
      <ImageProductFields compact brief={brief} catalog={catalog} sample={demo} disabled={busy} setBrief={next => {
        if (next.product !== brief.product || next.offer !== brief.offer) {
          setEvidence(""); setLanding("");
          setPath(quickAdDefaults(next, kind, "", "").path ?? "free");
        }
        setBrief(next);
      }} />
    </fieldset>
    <fieldset disabled={busy}><legend>2. 이번 광고 요청 <small>선택</small></legend>
      <label>이번에 강조할 내용<textarea className="field" rows={3} maxLength={2000} value={request} onChange={e => setRequest(e.target.value)}
        placeholder="원하는 메시지나 장면이 있으면 한두 문장만 적어 주세요. 비워 두면 선택한 상품 정보를 사용해요." /></label>
    </fieldset>
    <details className="ic-details ad-quick-options"><summary>세부 설정 · 필요할 때만 변경</summary>
      <fieldset disabled={busy}><legend>광고 관리</legend>
        <label>광고 이름 · 비워 두면 자동<input className="field" maxLength={120} value={name} onChange={e => setName(e.target.value)} /></label>
        <label>캠페인 이름 · 비워 두면 자동<input className="field" maxLength={120} value={campaign} onChange={e => setCampaign(e.target.value)} /></label>
        <label>연결 페이지 · 내보내기에서 입력 가능<input type="url" className="field" value={landing} onChange={e => setLanding(e.target.value)} placeholder="https://" /></label>
        <label>광고에 사용할 근거 · 비워 두면 상품 제공 내용 사용<textarea className="field" rows={3} maxLength={2000} value={evidence}
          onChange={e => setEvidence(e.target.value)} placeholder={brief.offer || "확인한 상품 정보만 적어 주세요."} /></label>
        <label>광고 경로<select className="field" value={path} onChange={e => setPath(e.target.value as typeof path)}><option value="free">무료 경험 후 구매</option><option value="paid">유료 상품 구매</option></select></label>
        <div className="ic-row" role="group" aria-label="출력 크기">{(["9x16", "4x5", "1x1"] as AdAspect[]).map(a => <label key={a}>
          <input type="checkbox" disabled={a === base} checked={sizes.includes(a)} onChange={e => setSizes(old => e.target.checked ? [...old, a] : old.filter(s => s !== a))} />{a.replace("x", ":")}{a === base ? " 기본" : ""}
        </label>)}</div>
        <label><input type="checkbox" checked={test} onChange={e => setTest(e.target.checked)} /> 시험 광고</label>
      </fieldset>
    </details>
    <div className="ad-quick-footer"><p>기본 규격과 관리 이름은 자동으로 설정합니다. 제작 후 내용과 이미지를 검토할 수 있어요.</p>
      <button className="primary-button" disabled={busy || !brief.product.trim()}>{busy ? "설정 저장 중…" : kind === "video" ? "이 설정으로 영상 광고 시작" : "이 설정으로 이미지 광고 시작"}</button></div>
    {error && <p role="alert">{error}</p>}
  </form>;
}
