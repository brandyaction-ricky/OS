"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { apiRequest, uploadContentMedia } from "@/lib/api-client";
import { applyMusicChange, fits, MUSIC_ROLES, MUSIC_ROLE_KEYS, placeSummary, songState, type MusicChange, type MusicRole, type MusicSong, type MusicState, type MusicStore } from "@/lib/music-store";
import { useSession } from "./session-provider";

const API = "/api/v1/content/youtube/music";
type Place = { key: string; channel: string; look: string };
type Data = MusicStore & { places: Place[] };
const TABS: Record<MusicState, { label: string; empty: string }> = {
  ready: { label: "쓸 수 있는 곡", empty: "아직 자리를 정한 곡이 없어요. 「판정 대기」에서 곡을 듣고 자리를 눌러 주세요." },
  waiting: { label: "판정 대기", empty: "기다리는 곡이 없어요. 「곡 올리기」로 올리면 여기에 들어와요." },
  out: { label: "빼 둔 곡", empty: "빼 둔 곡이 없어요." },
};
const clock = (n: number) => `${Math.floor(n / 60)}:${String(Math.floor(n % 60)).padStart(2, "0")}`;
const wrong = (reason: unknown, text: string) => reason instanceof Error ? reason.message : text;
const MAX_BYTES = 150_000_000;

/** Seconds until the sound ends: a silent tail would leave the video without music there. */
async function audibleSeconds(file: File) {
  const sound = await new OfflineAudioContext(1, 1, 22_050).decodeAudioData(await file.arrayBuffer());
  const channels = Array.from({ length: sound.numberOfChannels }, (_, i) => sound.getChannelData(i));
  let end = sound.length - 1;
  while (end > 0 && channels.every((channel) => Math.abs(channel[end]) < 0.002)) end -= 1;
  return Math.round(end / sound.sampleRate * 10) / 10;
}

/** The channels that have a place, for 「쓸 수 있는 채널」: [card id, name]. */
const channelsOf = (places: Place[]) => [...new Map(places.map((row) => [row.key.split(":")[0], row.channel]))];
const ONLY_HINT = "Artlist처럼 회사가 등록한 채널에서만 쓸 수 있는 곡은 그 채널을 골라요. 다른 채널 영상에는 들어가지 않아요.";
function OnlyPick({ id, value, places, ask, onPick }: { id: string; value: string | null; places: Place[]; ask?: boolean; onPick: (value: string) => void }) {
  return <select id={id} className="yp-in" value={value ?? "ask"} onChange={(event) => onPick(event.target.value)}>
    {ask && value === null ? <option value="ask" disabled>골라 주세요</option> : null}<option value="">모든 채널</option>{channelsOf(places).map(([key, name]) => <option key={key} value={key}>{name}에서만</option>)}</select>;
}

const demoSong = (n: number, title: string, artist: string, slots: string[]): MusicSong => ({ id: `00000000-0000-4000-8000-00000000000${n}`, title, artist, path: "", seconds: 170 + n * 20, start: n * 4, source: "예시 출처", memo: n === 1 ? "첫 장면에 잘 맞는 드럼" : "", slots, added: { by: "예시", at: "2026-12-24T00:00:00Z" } });
const DEMO: Data = { places: [{ key: "00000000-0000-4000-8000-000000000001:view", channel: "예시 채널", look: "관점형" }, { key: "00000000-0000-4000-8000-000000000002:broll", channel: "둘째 채널", look: "관점 전달형" }], moods: {},
  songs: [demoSong(1, "예시 곡 하나", "만든 사람", ["00000000-0000-4000-8000-000000000001:view:opening"]), demoSong(2, "예시 곡 둘", "만든 사람", ["00000000-0000-4000-8000-000000000001:view:body", "00000000-0000-4000-8000-000000000002:broll:body"]), demoSong(3, "아직 안 정한 곡", "", []), { ...demoSong(4, "둘째 채널 전용 곡", "만든 사람", []), only: "00000000-0000-4000-8000-000000000002" }] };

/** 음악 창고 (직원 요청 2026-12-24): put songs in, listen, and give each its place per channel · 형식; new videos play only these. */
export function YoutubeMusicScreen() {
  const { accessToken, demo } = useSession();
  const [data, setData] = useState<Data | null>(null), [error, setError] = useState(""), [busy, setBusy] = useState("");
  const [tab, setTab] = useState<MusicState>("ready"), [at, setAt] = useState(""), [adding, setAdding] = useState(false);
  const [playing, setPlaying] = useState<{ id: string; url: string } | null>(null), [editing, setEditing] = useState("");
  useEffect(() => {
    if (demo) { setData(DEMO); return; }
    apiRequest<Data>(API, { token: accessToken }).then(setData, (reason) => setError(wrong(reason, "음악 창고를 열지 못했어요.")));
  }, [accessToken, demo]);
  const change = useCallback(async (input: MusicChange, key: string) => {
    setBusy(key); setError("");
    try {
      const next = demo ? applyMusicChange(data!, input, { name: "예시", now: new Date().toISOString(), newId: crypto.randomUUID() })
        : await apiRequest<MusicStore>(API, { method: "POST", token: accessToken, body: JSON.stringify(input) });
      setData((now) => now && { ...now, songs: next.songs, moods: next.moods });
      return true;
    } catch (reason) { setError(wrong(reason, "바꾸지 못했어요.")); return false; }
    finally { setBusy(""); }
  }, [accessToken, data, demo]);
  const listen = async (song: MusicSong) => {
    if (playing?.id === song.id) { setPlaying(null); return; }
    setBusy(`listen-${song.id}`); setError("");
    try { setPlaying({ id: song.id, url: (await apiRequest<{ url: string }>(`${API}?listen=${song.id}`, { token: accessToken })).url }); }
    catch (reason) { setError(wrong(reason, "곡을 틀지 못했어요.")); }
    finally { setBusy(""); }
  };
  if (!data) return error ? <p className="yp-errline" role="alert">{error}</p> : <p className="yp-hint" role="status">불러오는 중이에요…</p>;
  const place = data.places.find((row) => row.key === at) ?? data.places[0];
  const shown = data.songs.filter((song) => songState(song) === tab);
  const onlyName = (song: MusicSong) => song.only ? `${channelsOf(data.places).find(([key]) => key === song.only)?.[1] ?? "없어진 채널"}에서만` : "";
  const label = (key: string) => { const row = data.places.find((one) => one.key === key); return row ? `${row.channel} · ${row.look}` : "없어진 자리"; };
  return <>
    {place ? <PlaceBar key={place.key} data={data} place={place} busy={busy === "mood"} onPick={setAt} onMood={(text) => change({ action: "mood", place: place.key, text }, "mood")} /> : null}
    <div className="yp-music-bar">
      <div className="yp-seg2" role="tablist" aria-label="곡 상태">{(Object.keys(TABS) as MusicState[]).map((key) => <button key={key} type="button" role="tab" aria-selected={tab === key} className={tab === key ? "yp-on" : ""}
        onClick={() => { setTab(key); setPlaying(null); setEditing(""); }}>{TABS[key].label} {data.songs.filter((song) => songState(song) === key).length}</button>)}</div>
      <button type="button" className="yp-btn yp-pri" aria-expanded={adding} onClick={() => setAdding(!adding)}>곡 올리기</button>
    </div>
    {adding ? <AddSongs token={accessToken} demo={demo} places={data.places} onAdd={(input) => change(input, "add")} onDone={() => setTab("waiting")} /> : null}
    {error ? <p className="yp-errline" role="alert">{error}</p> : null}
    {!shown.length ? <p className="yp-pempty">{TABS[tab].empty}</p> : <ul className="yp-music-list">{shown.map((song) => {
      const others = [...new Set(song.slots.map((slot) => slot.slice(0, slot.lastIndexOf(":"))))].filter((key) => key !== place?.key);
      const roles = place ? MUSIC_ROLE_KEYS.filter((role) => song.slots.includes(`${place.key}:${role}`)) : [];
      const toggle = (role: MusicRole) => place && change({ action: "slots", id: song.id, place: place.key, roles: roles.includes(role) ? roles.filter((one) => one !== role) : [...roles, role] }, song.id);
      return <li key={song.id} className="yp-card yp-music-song"><div className="yp-card-b">
        <div className="yp-music-head"><div className="yp-music-name"><b>{song.title}</b>{song.artist ? <span className="yp-muted">{song.artist}</span> : null}
          <small className="yp-muted">{clock(song.start)}부터 {clock(song.seconds)}까지 써요 · {song.source || "출처를 아직 안 적었어요"}</small>
          {song.only && (song.out || !place || fits(song, place.key)) ? <small className="yp-music-only">{onlyName(song)} 써요</small> : null}
          {song.memo ? <small>{song.memo}</small> : null}
          {song.out ? <small className="yp-warn-t">뺀 이유: {song.out.reason || "적지 않음"} · {song.out.by}</small> : null}</div>
          <button type="button" className="yp-btn yp-sm" disabled={demo || busy === `listen-${song.id}`} aria-pressed={playing?.id === song.id} onClick={() => void listen(song)}>{playing?.id === song.id ? "그만 듣기" : "듣기"}</button></div>
        {playing?.id === song.id ? <audio className="yp-music-play" controls autoPlay src={playing.url} aria-label={`${song.title} 듣기`} onLoadedMetadata={(event) => { event.currentTarget.currentTime = song.start; }} /> : null}
        {editing === song.id ? <EditSong song={song} places={data.places} busy={busy === song.id} onCancel={() => setEditing("")} onSave={async (input) => { if (await change(input, song.id)) setEditing(""); }} /> : <>
          {!song.out && place && !fits(song, place.key) ? <p className="yp-hint">{onlyName(song)} 쓰는 곡이라 {place.channel} 영상에는 넣을 수 없어요.</p>
            : !song.out && place ? <div className="yp-music-slots" role="group" aria-label={`${song.title}: ${place.channel} ${place.look} 영상에서 쓸 자리`}><span className="yp-muted">{place.channel} · {place.look}에서</span>
            {MUSIC_ROLE_KEYS.map((role) => <button key={role} type="button" className={`yp-chip${roles.includes(role) ? " yp-on" : ""}`} aria-pressed={roles.includes(role)} disabled={busy === song.id} onClick={() => void toggle(role)}>{MUSIC_ROLES[role]}</button>)}</div> : null}
          {others.length && !song.out ? <small className="yp-muted">다른 자리: {others.map((key) => `${label(key)} (${MUSIC_ROLE_KEYS.filter((role) => song.slots.includes(`${key}:${role}`)).map((role) => MUSIC_ROLES[role]).join(" · ")})`).join(", ")}</small> : null}
          <div className="yp-row-btns"><button type="button" className="yp-btn yp-sm" onClick={() => setEditing(song.id)}>정보 고치기</button>
            {song.out ? <button type="button" className="yp-btn yp-sm" disabled={busy === song.id} onClick={() => void change({ action: "back", id: song.id }, song.id)}>다시 쓰기</button>
              : <OutButton busy={busy === song.id} onOut={(reason) => change({ action: "out", id: song.id, reason }, song.id)} />}</div></>}
      </div></li>;
    })}</ul>}
  </>;
}

/** The channel · 형식 being decided, how many songs it has, and what a video does where one is missing. */
function PlaceBar({ data, place, busy, onPick, onMood }: { data: Data; place: Place; busy: boolean; onPick: (key: string) => void; onMood: (text: string) => Promise<boolean> }) {
  const saved = data.moods[place.key] ?? "", [mood, setMood] = useState(saved);
  const sum = placeSummary(data.songs, place.key), none = MUSIC_ROLE_KEYS.filter((role) => !sum[role]), storeOnly = !/:(broll|basic)$/.test(place.key);
  return <div className="yp-card yp-music-place"><div className="yp-card-b">
    <div className="yp-music-pick"><label className="yp-lbl" htmlFor="music-place">어느 영상의 음악인가요?</label>
      <select id="music-place" className="yp-in" value={place.key} onChange={(event) => onPick(event.target.value)}>{data.places.map((row) => <option key={row.key} value={row.key}>{row.channel} · {row.look}</option>)}</select></div>
    <p className="yp-music-sum"><b>오프닝 {sum.opening}곡 · 본론 {sum.body}곡{sum.body ? ` (모두 ${clock(sum.bodySeconds)})` : ""} · 엔딩 {sum.ending}곡</b></p>
    <p className="yp-hint">{none.length === 3 ? `아직 정한 곡이 없어요. ${storeOnly ? "풀링 r16 엔진으로 만드는 영상은 배경음악 없이 나가요. 기본 화면으로 만들면 영상 엔진에 있던 기본 곡이 들어가요." : "음악이 빠지지는 않고, 영상 엔진에 있던 기본 곡이 들어가요."}` : `새 영상을 만들 때 OS가 여기서 정한 곡을 골라요. 최근 영상에 쓴 곡은 뒤로 미뤄요.${none.length ? ` ${none.map((role) => MUSIC_ROLES[role]).join(" · ")} 자리는 정한 곡이 없어서 ${storeOnly ? "풀링 r16 엔진 영상은 다른 자리의 곡이 이어지고, 기본 화면 영상은 엔진에 있던 기본 곡이 들어가요" : "다른 자리의 곡이 이어져요"}.` : ""}`}</p>
    <form className="yp-music-mood" onSubmit={(event) => { event.preventDefault(); void onMood(mood.trim()); }}>
      <label htmlFor="music-mood">이 영상들의 음악 분위기 <span className="yp-muted">사람이 곡을 고를 때 보는 기준이에요</span></label>
      <input id="music-mood" className="yp-in" value={mood} maxLength={200} placeholder="예: 차분한 피아노, 너무 밝지 않게" onChange={(event) => setMood(event.target.value)} />
      <button type="submit" className="yp-btn" disabled={busy || mood.trim() === saved}>{busy ? "저장 중…" : "분위기 저장"}</button></form>
  </div></div>;
}

function OutButton({ busy, onOut }: { busy: boolean; onOut: (reason: string) => Promise<boolean> }) {
  const [open, setOpen] = useState(false), [reason, setReason] = useState("");
  if (!open) return <button type="button" className="yp-btn yp-sm" onClick={() => setOpen(true)}>빼 두기</button>;
  return <form className="yp-music-out" onSubmit={(event) => { event.preventDefault(); void onOut(reason.trim()); }}>
    <input className="yp-in" autoFocus value={reason} maxLength={200} aria-label="빼는 이유" placeholder="빼는 이유 (안 적어도 돼요)" onChange={(event) => setReason(event.target.value)} />
    <button type="submit" className="yp-btn yp-sm" disabled={busy}>빼 두기</button><button type="button" className="yp-btn yp-sm" onClick={() => setOpen(false)}>취소</button>
    <small className="yp-muted">다음에 만드는 영상부터 쓰지 않아요. 이미 만든 영상은 그대로예요.</small></form>;
}

function EditSong({ song, places, busy, onSave, onCancel }: { song: MusicSong; places: Place[]; busy: boolean; onSave: (input: MusicChange) => void; onCancel: () => void }) {
  const [form, setForm] = useState({ title: song.title, artist: song.artist, source: song.source, memo: song.memo, start: String(song.start), only: song.only ?? "" });
  const row = (key: keyof typeof form, label: string, hint: string, extra = {}) => <label className="yp-music-field"><span>{label}</span><input className="yp-in" value={form[key]} placeholder={hint} onChange={(event) => setForm({ ...form, [key]: event.target.value })} {...extra} /></label>;
  return <form className="yp-music-edit" onSubmit={(event) => { event.preventDefault(); onSave({ action: "edit", id: song.id, title: form.title.trim(), artist: form.artist.trim(), source: form.source.trim(), memo: form.memo.trim(), start: Number(form.start) || 0, only: form.only }); }}>
    {row("title", "곡 이름", "", { required: true, maxLength: 120 })}{row("artist", "만든 사람", "", { maxLength: 120 })}
    {row("source", "출처 · 계정", "예: Artlist, 회사 계정", { maxLength: 300 })}{row("memo", "메모", "예: 드럼이 세서 오프닝에 맞음", { maxLength: 300 })}
    {row("start", "몇 초부터 쓸까요?", "0", { type: "number", min: 0, max: Math.floor(song.seconds), step: 0.5 })}
    <label className="yp-music-field"><span>쓸 수 있는 채널</span><OnlyPick id={`only-${song.id}`} value={form.only} places={places} onPick={(only) => setForm({ ...form, only })} /></label>
    <p className="yp-hint yp-music-wide">{ONLY_HINT}{form.only && song.slots.some((slot) => !fits(form, slot)) ? " 저장하면 다른 채널에 정해 둔 자리에서는 빠져요." : ""}</p>
    <div className="yp-row-btns"><button type="submit" className="yp-btn yp-sm yp-pri" disabled={busy}>{busy ? "저장 중…" : "저장"}</button><button type="button" className="yp-btn yp-sm" onClick={onCancel}>취소</button></div></form>;
}

function AddSongs({ token, demo, places, onAdd, onDone }: { token: string | null; demo: boolean; places: Place[]; onAdd: (input: MusicChange) => Promise<boolean>; onDone: () => void }) {
  const [source, setSource] = useState(""), [only, setOnly] = useState<string | null>(null), [rows, setRows] = useState<{ name: string; state: string; bad?: boolean }[]>([]), [working, setWorking] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const add = async (files: File[]) => {
    setWorking(true); setRows(files.map((file) => ({ name: file.name, state: "기다리는 중" })));
    const say = (i: number, state: string, bad = false) => setRows((now) => now.map((row, k) => k === i ? { ...row, state, bad } : row));
    let added = 0;
    for (const [i, file] of files.entries()) {
      try {
        const ext = file.name.toLowerCase().match(/\.(mp3|wav)$/)?.[1] as "mp3" | "wav" | undefined;
        if (!ext) throw new Error("mp3 · wav 파일만 올릴 수 있어요.");
        if (file.size > MAX_BYTES) throw new Error("150MB보다 큰 파일이에요. mp3로 올려 주세요.");
        say(i, "곡 길이를 재는 중");
        const seconds = await audibleSeconds(file).catch(() => { throw new Error("소리를 읽지 못했어요. 다른 파일로 올려 주세요."); });
        if (seconds < 1) throw new Error("소리가 들어 있지 않아요.");
        const { path, token: signed } = await apiRequest<{ path: string; token: string }>(API, { method: "POST", token, body: JSON.stringify({ action: "upload", ext }) });
        await uploadContentMedia(path, signed, file, ext === "mp3" ? "audio/mpeg" : "audio/wav", (percent) => say(i, `올리는 중 ${percent}%`));
        const name = file.name.replace(/\.[^.]+$/, "").replaceAll("_", " ").trim(), split = name.split(" - ");
        if (!await onAdd({ action: "add", path, seconds, start: 0, source: source.trim(), only: only ?? "", memo: "", title: (split.length > 1 ? split.slice(1).join(" - ") : name).slice(0, 120) || "이름 없는 곡", artist: split.length > 1 ? split[0].slice(0, 120) : "" })) throw new Error("목록에 넣지 못했어요. 다시 올려 주세요.");
        added += 1; say(i, "올렸어요");
      } catch (reason) { say(i, wrong(reason, "올리지 못했어요."), true); }
    }
    setWorking(false); if (input.current) input.current.value = "";
    if (added) onDone();
  };
  return <div className="yp-card yp-music-add"><div className="yp-card-b">
    <label className="yp-lbl" htmlFor="music-source">출처 · 계정</label>
    <input id="music-source" className="yp-in" value={source} maxLength={300} placeholder="예: Artlist, 회사 계정" onChange={(event) => setSource(event.target.value)} />
    <p className="yp-hint">이번에 올리는 곡에 모두 적혀요. 출처가 없는 곡은 영상에 쓸 수 없어요.</p>
    <label className="yp-lbl" htmlFor="music-only">쓸 수 있는 채널</label>
    <OnlyPick id="music-only" value={only} places={places} ask onPick={setOnly} />
    <p className="yp-hint">{ONLY_HINT}</p>
    <label className="yp-lbl" htmlFor="music-files">곡 파일</label>
    <input id="music-files" ref={input} type="file" multiple accept=".mp3,.wav,audio/mpeg,audio/wav" disabled={working || demo || only === null} onChange={(event) => { const files = [...(event.target.files ?? [])]; if (files.length) void add(files); }} />
    <p className="yp-hint">{only === null ? "쓸 수 있는 채널을 고르면 파일을 올릴 수 있어요. " : ""}mp3 · wav, 여러 곡을 한 번에 골라도 돼요. 올린 곡은 「판정 대기」에 들어가고, 자리를 정하기 전에는 영상에 쓰이지 않아요.</p>
    {rows.length ? <ul className="yp-music-rows" aria-live="polite">{rows.map((row, i) => <li key={i}><span>{row.name}</span><span className={row.bad ? "yp-warn-t" : "yp-muted"}>{row.state}</span></li>)}</ul> : null}
  </div></div>;
}
