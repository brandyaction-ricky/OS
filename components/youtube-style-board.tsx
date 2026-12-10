"use client";
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Check, Search, X } from "lucide-react";
import { apiRequest } from "@/lib/api-client";
import { partDrawable, STYLE_PART_KINDS, stylePartsOf, type StylePart, type StylePartKind } from "@/lib/myin-parts";
import { boardKit, KIT_MOTION, KIT_SCOPE_LABEL, KIT_SCOPES, type ChannelKit, type ChannelStyle, type KitDraft, type KitScope } from "@/lib/youtube-process/channel-style";
import { formatOfWebScope, themeKnobs, type ThemeKnob, type ThemeValue } from "@/lib/web-short-theme";
import { useSession } from "./session-provider";
import { errorMessage } from "./youtube-process-data";

// 채널 스타일 보드 1단계 (OS 문서 「채널 스타일 보드 설계 v0.1」, 대표 2026-12-08): the 부품 창고 on the left, the channel's bundle and its
// defaults beside it, 확정 and the proposals on the right. A person picks (AI cannot pick taste); 확정 is the 대표's, and new videos of
// that channel and format pin the confirmed version when their voice starts.
type CatalogItem = { type: string; name: string; kind: string };
type Board = { styles: ChannelStyle[]; version: number; admin: boolean; catalog: CatalogItem[]; catalogAt: string | null };
const DEMO: Board = { styles: [{ id: "00000000-0000-4000-8000-000000000001", name: "브랜디액션", channel: "브랜디액션", tone: null, ending: "talk", logo: false, version: 1, updatedAt: "", by: "" }],
  version: 1, admin: true, catalog: [], catalogAt: null };
const SOURCE: Record<StylePart["source"], string> = { r5: "r5 원본", engine: "엔진 도식 창고" };
const same = (a: KitDraft, b: KitDraft | undefined) => Boolean(b) && JSON.stringify([a.parts, a.defaults, a.theme ?? {}]) === JSON.stringify([b!.parts, b!.defaults, b!.theme ?? {}]);
const knobStep = (knob: ThemeKnob) => Number.isInteger(knob.canon) && (knob.max ?? 0) - (knob.min ?? 0) > 5 ? 1 : 0.01;

export function YoutubeStyleBoardScreen() {
  const { accessToken, demo } = useSession();
  const [board, setBoard] = useState<Board | null>(null);
  const [styleId, setStyleId] = useState(""), [scope, setScope] = useState<KitScope>("view");
  const [draft, setDraft] = useState<KitDraft | null>(null);
  const [kind, setKind] = useState<StylePartKind | "all">("all"), [query, setQuery] = useState(""), [onlyDrawable, setOnlyDrawable] = useState(false);
  const [busy, setBusy] = useState(false), [error, setError] = useState(""), [saved, setSaved] = useState("");
  useEffect(() => {
    if (demo || !accessToken) { setBoard(DEMO); return; }
    apiRequest<Board>("/api/v1/content/youtube/style-board", { token: accessToken }).then(setBoard, reason => setError(errorMessage(reason)));
  }, [accessToken, demo]);
  const index = board ? Math.max(0, board.styles.findIndex(card => card.id === styleId)) : 0;
  const card = board?.styles[index];
  const kit: ChannelKit | null = card ? boardKit(card, scope, index === 0) : null;
  // The draft follows the picked channel and format until the person changes it.
  useEffect(() => { setDraft(kit ? structuredClone(kit.draft) : null); setSaved(""); }, [card?.id, scope, board?.version]); // eslint-disable-line react-hooks/exhaustive-deps
  const drawable = useMemo(() => new Set((board?.catalog ?? []).map(item => item.type)), [board]);
  const parts = useMemo(() => stylePartsOf(board?.catalog ?? []), [board]);
  const byId = useMemo(() => new Map(parts.map(part => [part.id, part])), [parts]);
  // Without the render PC's list (demo, or none reported yet) every r5 part with a scene reads as drawable.
  const can = (part: StylePart) => board?.catalog.length ? partDrawable(part, drawable) : Boolean(part.scene);
  if (!board) return error ? <p className="yp-errline" role="alert">{error}</p> : <p className="yp-hint" role="status">불러오는 중이에요…</p>;
  if (!card || !kit || !draft) return <p className="yp-hint">채널 카드가 아직 없어요. <Link className="yp-lnk" href="/content/links">채널/링크 관리 › 채널</Link>에서 먼저 만들어 주세요.</p>;

  const picked = new Set(draft.parts.map(row => row.id));
  const shown = parts.filter(part => (kind === "all" || part.kind === kind) && (!onlyDrawable || can(part))
    && (!query.trim() || `${part.id} ${part.name}`.toLowerCase().includes(query.trim().toLowerCase())));
  const toggle = (id: string) => { setSaved(""); setDraft(d => d && ({ ...d, parts: d.parts.some(row => row.id === id) ? d.parts.filter(row => row.id !== id) : [...d.parts, { id, note: "" }] })); };
  const note = (id: string, value: string) => { setSaved(""); setDraft(d => d && ({ ...d, parts: d.parts.map(row => row.id === id ? { ...row, note: value } : row) })); };
  const setDefault = (patch: Partial<KitDraft["defaults"]>) => { setSaved(""); setDraft(d => d && ({ ...d, defaults: { ...d.defaults, ...patch } })); };
  const changed = !same(draft, kit.draft), confirmedSame = same(draft, kit.confirmed);
  // 숏폼 포맷 (web short): the bundle keeps the format's design values instead of parts — a value equal to the canon is not kept
  const format = formatOfWebScope(scope);
  const knobs = format ? themeKnobs(format) : [];
  const theme = draft.theme ?? {};
  const setValue = (knob: ThemeKnob, raw: string | null) => { setSaved(""); setDraft(d => { if (!d) return d;
    const rest = Object.fromEntries(Object.entries(d.theme ?? {}).filter(([path]) => path !== knob.path));
    const value: ThemeValue | null = raw === null ? null : knob.kind === "color" ? raw.toUpperCase() : Math.min(knob.max!, Math.max(knob.min!, Number(raw)));
    return { ...d, theme: value === null || value === knob.canon || (typeof value === "number" && !Number.isFinite(value)) ? rest : { ...rest, [knob.path]: value } }; }); };
  const themed = knobs.filter(knob => knob.path in theme);
  const save = async (confirm: boolean) => {
    setBusy(true); setError("");
    try {
      if (demo || !accessToken) {
        const next = { ...kit, draft, ...(confirm && !confirmedSame ? { confirmed: { ...structuredClone(draft), version: (kit.confirmed?.version ?? 0) + 1, at: new Date().toISOString(), by: "데모" } } : {}) };
        setBoard(b => b && ({ ...b, version: b.version + 1, styles: b.styles.map(row => row.id === card.id ? { ...row, kits: { ...row.kits, [scope]: next } } : row) }));
      } else setBoard(await apiRequest<Board>("/api/v1/content/youtube/style-board", { method: "PUT", token: accessToken,
        body: JSON.stringify({ expectedVersion: board.version, styleId: card.id, scope, draft, confirm }) }));
      setSaved(confirm ? format ? "확정했어요. 이 채널의 이 포맷 새 영상은 이 값으로 그려져요." : "확정했어요. 이 채널의 새 영상 기획표가 이 묶음에서 먼저 골라요." : "초안을 저장했어요.");
    } catch (reason) { setError(errorMessage(reason)); } finally { setBusy(false); }
  };
  const decide = async (proposalId: string, approve: boolean) => {
    if (demo || !accessToken) return;
    setBusy(true); setError("");
    try { setBoard(await apiRequest<Board>("/api/v1/content/youtube/style-board", { method: "POST", token: accessToken, body: JSON.stringify({ action: "proposal", expectedVersion: board.version, styleId: card.id, scope, proposalId, approve }) })); }
    catch (reason) { setError(errorMessage(reason)); } finally { setBusy(false); }
  };
  const waiting = (kit.proposals ?? []).filter(row => row.state === "waiting");
  const fixes = (kit.fixes ?? []).slice(-5).reverse();

  return <div className="yp-sb">
    <div className="yp-sb-top">
      <div className="yp-seg2" role="group" aria-label="채널">{board.styles.map((row, at) => <button key={row.id} type="button" className={row.id === card.id ? "yp-on" : ""} aria-pressed={row.id === card.id} onClick={() => setStyleId(row.id)}>{row.name}{at === 0 ? " · 기본 채널" : ""}</button>)}</div>
      <div className="yp-seg2" role="group" aria-label="영상 형식">{KIT_SCOPES.filter(item => !formatOfWebScope(item)).map(item => { const done = card.kits?.[item]?.confirmed;
        return <button key={item} type="button" className={item === scope ? "yp-on" : ""} aria-pressed={item === scope} onClick={() => setScope(item)}>{KIT_SCOPE_LABEL[item]}{done ? ` · v${done.version}` : ""}</button>; })}</div>
      {/* 숏폼 포맷: picked by its picture (the nine formats of the 대본 step + the 기본 one) */}
      <div className="yp-sb-formats" role="group" aria-label="숏폼 포맷">{KIT_SCOPES.filter(item => formatOfWebScope(item)).map(item => { const done = card.kits?.[item]?.confirmed, key = formatOfWebScope(item)!;
        return <button key={item} type="button" className={item === scope ? "yp-on" : ""} aria-pressed={item === scope} onClick={() => setScope(item)}>
          {/* eslint-disable-next-line @next/next/no-img-element -- a small static still of the format */}
          {key === "classic" ? <span className="yp-sb-noshot" aria-hidden="true">기본</span> : <img src={`/web-short-formats/${key}.jpg`} alt="" width={54} height={96} />}
          <span>{KIT_SCOPE_LABEL[item].replace(/^숏폼 · /, "").replace(/ \(.*$/, "")}{done ? <b> v{done.version}</b> : null}</span></button>; })}</div>
    </div>
    <div className="yp-sb-cols">
      {format ? <><section className="yp-card yp-sb-store" aria-label="이 포맷의 값">
        <div className="yp-card-h">이 포맷의 값 <span className="yp-muted yp-sb-light">글자 크기 · 색 · 속도 · 음악 — 바꾸면 이 채널의 이 포맷 영상에 적용</span><span className="yp-sp" /><span className="yp-muted yp-sb-light">{knobs.length}개</span></div>
        <div className="yp-card-b yp-sb-web">
          {/* eslint-disable-next-line @next/next/no-img-element -- a small static still of the format */}
          {format === "classic" ? null : <img className="yp-sb-shot" src={`/web-short-formats/${format}.jpg`} alt={`${KIT_SCOPE_LABEL[scope]} 예시 화면`} width={180} height={320} />}
          <ul className="yp-sb-knobs">{knobs.map(knob => { const value = theme[knob.path] ?? knob.canon;
            return <li key={knob.path} className={knob.path in theme ? "yp-on" : ""}><span>{knob.label}</span>
              {knob.kind === "color" ? <input type="color" aria-label={knob.label} value={String(value)} onChange={event => setValue(knob, event.target.value)} />
                : <input className="yp-in" type="number" aria-label={knob.label} value={Number(value)} min={knob.min} max={knob.max} step={knobStep(knob)} onChange={event => setValue(knob, event.target.value)} />}
              <span className="yp-muted yp-sb-small">{knob.kind === "color" ? `처음 값 ${knob.canon}` : `처음 값 ${knob.canon} · ${knob.min}~${knob.max}`}</span></li>; })}</ul>
        </div>
      </section>
      <section className="yp-card yp-sb-kit" aria-label="이 채널이 바꾼 값">
        <div className="yp-card-h">이 채널이 바꾼 값 <span className="yp-muted yp-sb-light">{card.name} · {KIT_SCOPE_LABEL[scope]}</span><span className="yp-sp" />
          <span className="yp-tag">{themed.length}개</span>{kit.confirmed ? <span className="yp-tag yp-acc">확정 v{kit.confirmed.version}</span> : <span className="yp-tag yp-warn">아직 확정 안 함</span>}</div>
        <div className="yp-card-b">
          {themed.length ? <ol className="yp-sb-picked">{themed.map(knob => <li key={knob.path}><span className="yp-sb-id">{knob.kind === "color" ? <svg width="16" height="16" aria-hidden="true"><rect width="16" height="16" rx="4" fill={String(theme[knob.path])} /></svg> : "값"}</span>
            <div><span className="yp-sb-pname">{knob.label}</span><span className="yp-muted yp-sb-small">{String(knob.canon)} → <b>{String(theme[knob.path])}</b></span></div>
            <button type="button" className="yp-ib" aria-label={`${knob.label} 처음 값으로`} onClick={() => setValue(knob, null)}><X size={14} /></button></li>)}</ol>
            : <p className="yp-muted">아직 바꾼 값이 없어 처음 값 그대로 그려요. 왼쪽에서 직접 바꾸거나, 숏폼을 보고 「말로 고치기」에서 「포맷 기본값에도」를 누르면 여기에 쌓여요.</p>}
          <p className="yp-hint yp-sb-mt">값은 안전 범위 안에서만 바뀌고, 그린 뒤 글자가 겹치거나 화면 밖으로 나가면 검사가 알려 줘요. 문장 · 사진 · 장면 순서는 값이 아니라 대본과 기획표에서 고쳐요.</p>
        </div>
      </section></> : <><section className="yp-card yp-sb-store" aria-label="부품 창고">
        <div className="yp-card-h">부품 창고 <span className="yp-muted yp-sb-light">r5 원본 + 엔진 도식 · 눌러서 묶음에 넣기</span><span className="yp-sp" /><span className="yp-muted yp-sb-light">{shown.length}/{parts.length}개</span></div>
        <div className="yp-card-b">
          <div className="yp-chips" role="group" aria-label="부품 종류"><button type="button" className={`yp-chip${kind === "all" ? " yp-on" : ""}`} onClick={() => setKind("all")}>전체</button>
            {STYLE_PART_KINDS.map(([key, name]) => { const count = parts.filter(part => part.kind === key).length;
              return <button key={key} type="button" className={`yp-chip${kind === key ? " yp-on" : ""}`} onClick={() => setKind(key)}>{name} {key}{count ? ` ${count}` : " · 준비 중"}</button>; })}</div>
          <div className="yp-sb-find"><div className="yp-fbsearch-field"><Search size={14} aria-hidden="true" /><input className="yp-in" value={query} onChange={event => setQuery(event.target.value)} placeholder="번호나 이름 찾기 (예: S19, 빙산)" aria-label="부품 찾기" /></div>
            <label className="yp-cbx"><input type="checkbox" checked={onlyDrawable} onChange={event => setOnlyDrawable(event.target.checked)} /> 엔진 가능만</label></div>
          {shown.length ? <div className="yp-sb-grid">{shown.map(part => { const on = picked.has(part.id), ok = can(part);
            return <button key={part.id} type="button" className={`yp-sb-part${on ? " yp-on" : ""}`} aria-pressed={on} onClick={() => toggle(part.id)} title={part.scene ? `기획표에서: ${part.scene}` : "지금 엔진에는 이 장면이 없어요"}>
              <span className="yp-sb-thumb" aria-hidden="true">{part.source === "r5" ? part.id : part.kind}{on ? <Check size={14} className="yp-sb-check" /> : null}</span>
              <span className="yp-sb-name">{part.source === "r5" ? `${part.id} ` : ""}{part.name}</span>
              <span className="yp-sb-meta"><span>{SOURCE[part.source]}</span><span className={`yp-tag${ok ? " yp-ok" : " yp-warn"}`}>{ok ? "엔진 가능" : "개발 필요"}</span></span>
            </button>; })}</div>
            : <p className="yp-muted yp-sb-mt">{kind !== "all" && !parts.some(part => part.kind === kind) ? "이 종류는 레퍼런스 실측(2단계)에서 채워요." : "맞는 부품이 없어요."}</p>}
          {!board.catalog.length && !demo ? <p className="yp-hint">영상 만드는 컴퓨터가 도식 목록을 아직 안 보내서, 장면이 있는 r5 부품을 모두 「엔진 가능」으로 보여요.</p> : null}
        </div>
      </section>

      <section className="yp-card yp-sb-kit" aria-label="이 채널의 묶음">
        <div className="yp-card-h">이 채널의 묶음 <span className="yp-muted yp-sb-light">{card.name} · {KIT_SCOPE_LABEL[scope]}</span><span className="yp-sp" />
          <span className="yp-tag">{draft.parts.length}개</span>{kit.confirmed ? <span className="yp-tag yp-acc">확정 v{kit.confirmed.version}</span> : <span className="yp-tag yp-warn">아직 확정 안 함</span>}</div>
        <div className="yp-card-b">
          {draft.parts.length ? <ol className="yp-sb-picked">{draft.parts.map(row => { const part = byId.get(row.id);
            return <li key={row.id}><span className="yp-sb-id">{row.id.startsWith("lib_") ? "D" : row.id}</span>
              <div><span className="yp-sb-pname">{part?.name ?? row.id}{part && !can(part) ? <span className="yp-tag yp-warn yp-sb-ml">개발 필요</span> : null}</span>
                <input className="yp-in" maxLength={120} value={row.note} placeholder="메모 한 줄 (예: 어두운 바탕만, 강조색은 강조어에만)" aria-label={`${row.id} 메모`} onChange={event => note(row.id, event.target.value)} /></div>
              <button type="button" className="yp-ib" aria-label={`${row.id} 빼기`} onClick={() => toggle(row.id)}><X size={14} /></button></li>; })}</ol>
            : <p className="yp-muted">왼쪽 창고에서 부품을 눌러 넣어요. 처음 한 번 10~15개면 충분해요.</p>}
          {index === 0 && scope === "view" && !card.kits?.view ? <p className="yp-hint">지금 관점형 영상이 쓰는 기본 묶음 15개로 시작했어요. 확정하기 전까지 기획표는 지금처럼 이 15개를 써요.</p> : null}
          <div className="yp-sb-defaults"><b>채널 기본값</b> <span className="yp-hint yp-sb-flat">이 채널 영상의 기획표에 매번 함께 들어가요</span>
            <dl className="yp-kv"><dt>색</dt><dd><span className="yp-sb-swatches" aria-hidden="true">{(card.tone ? [card.tone.key, card.tone.ink, card.tone.page] : ["#2F65D9", "#1E2430", "#F6F8FC", "#101010"]).map(color => <svg key={color} width="16" height="16" aria-hidden="true"><rect width="16" height="16" rx="4" fill={color} /></svg>)}</span>
              {card.tone ? "채널 카드의 도식 색" : "r5 색 그대로 (메인 파랑 #2F65D9)"} · 강조색은 강조어에만 <Link className="yp-lnk" href="/content/links">채널 카드에서 바꾸기</Link></dd></dl>
            <label><span>자막</span><input className="yp-in" maxLength={120} value={draft.defaults.subtitle} placeholder="비우면 r5 그대로 (한 줄 · 1프레임 먼저)" onChange={event => setDefault({ subtitle: event.target.value })} /></label>
            <label><span>움직임 느낌</span><select className="yp-in" value={draft.defaults.motion} onChange={event => setDefault({ motion: event.target.value as KitDraft["defaults"]["motion"] })}>
              {(Object.keys(KIT_MOTION) as (keyof typeof KIT_MOTION)[]).map(key => <option key={key} value={key}>{KIT_MOTION[key]}</option>)}</select></label>
            <label><span>B-roll 종류</span><input className="yp-in" maxLength={120} value={draft.defaults.broll} placeholder="예: 손 · 책상 실사, 사람 얼굴 정면은 피함" onChange={event => setDefault({ broll: event.target.value })} /></label>
            <label><span>음악 결</span><input className="yp-in" maxLength={120} value={draft.defaults.music} placeholder="예: 낮은 피아노, 말 아래로" onChange={event => setDefault({ music: event.target.value })} /></label>
          </div>
        </div>
      </section></>}

      <aside className="yp-sb-side">
        <section className="yp-card"><div className="yp-card-h">확정</div><div className="yp-card-b yp-sb-confirm">
          <p className="yp-muted">{kit.confirmed ? `지금 쓰는 ${format ? "값" : "묶음"}: v${kit.confirmed.version} · ${kit.confirmed.by} · ${kit.confirmed.at.slice(0, 10)}` : format ? "확정한 값이 없어 이 포맷은 처음 값 그대로 그려요." : "확정한 묶음이 없어 이 채널 영상은 지금처럼 만들어요."}</p>
          <button type="button" className="yp-btn" disabled={busy || !changed} onClick={() => void save(false)}>{changed ? "초안 저장" : "초안 저장됨"}</button>
          <button type="button" className="yp-btn yp-pri" disabled={busy || !board.admin || !(format ? themed.length || kit.confirmed : draft.parts.length) || confirmedSame} onClick={() => void save(true)}>
            {confirmedSame ? `확정됨 (v${kit.confirmed!.version})` : `이 ${format ? "값" : "묶음"}으로 확정 (v${(kit.confirmed?.version ?? 0) + 1})`}</button>
          <p className="yp-hint yp-sb-flat">{!board.admin ? "확정은 대표 계정이 해요. 초안으로 저장해 두면 대표가 보고 확정해요." : format ? "확정하면 이 채널의 이 포맷 새 영상이 이 값으로 그려져요. 만들고 있는 영상은 시작할 때의 값 그대로예요." : "확정하면 이 채널의 새 영상 기획표가 이 묶음에서 먼저 골라요. 만들고 있는 영상은 시작할 때의 묶음 그대로예요."}</p>
          {saved ? <p className="yp-hint yp-sb-flat" role="status">{saved}</p> : null}
          {error ? <div className="yp-errline" role="alert">{error}</div> : null}
        </div></section>
        <section className="yp-card"><div className="yp-card-h">같은 지적 두 번 → 제안 {waiting.length ? <span className="yp-tag yp-warn">{waiting.length}</span> : null}</div><div className="yp-card-b">
          {waiting.length ? waiting.map(row => <div key={row.id} className="yp-sb-prop">
            <p>{format ? null : <b>{row.part} </b>}{row.aspect} — 「{row.change}」 <span className="yp-muted">· {row.count}번 지적</span></p>
            <p className="yp-hint yp-sb-note">{format ? "승인하면 이 값이 이 채널의 이 포맷 기본값으로 확정돼요." : "승인하면 이 부품 메모가 바뀐 묶음이 다음 버전으로 확정돼요."}</p>
            {board.admin ? <div className="yp-row-btns"><button type="button" className="yp-btn yp-sm yp-pri" disabled={busy} onClick={() => void decide(row.id, true)}>승인</button>
              <button type="button" className="yp-btn yp-sm" disabled={busy} onClick={() => void decide(row.id, false)}>그대로 두기</button></div> : <span className="yp-tag yp-warn">대표 승인 대기</span>}
          </div>) : <p className="yp-muted">{format ? "숏폼의 「말로 고치기」에서 같은 값을 다른 영상에서 두 번 고치면 여기에 떠요." : "최종 검토의 「말로 고치기」에서 같은 부품 · 같은 지적이 다른 영상에서 두 번 나오면 여기에 떠요."}</p>}
          {fixes.length ? <details className="yp-sb-fixes"><summary className="yp-hint">최근 지적 {kit.fixes!.length}개</summary><ul>{fixes.map(row => <li key={`${row.at}-${row.part}`}>{format ? null : <b>{row.part} </b>}{row.change} <span className="yp-muted">· {row.by} · {row.at.slice(5, 10)}</span></li>)}</ul></details> : null}
        </div></section>
      </aside>
    </div>
  </div>;
}
