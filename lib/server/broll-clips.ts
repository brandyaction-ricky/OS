// B-roll 클립 창고 (대표 2026-11-29, 「B-roll 에세이형 정본」 §2): the computer that keeps the owner's videos sends clip rows with their
// three-frame strips (tools/broll/import.py); Claude Haiku tags each strip (place · action · time · mood · who is seen) and marks what the
// canon keeps off screen (a face from the front, another person's face, a sign, a plate, a readable screen) as 빼 둠. The B-roll 기획표
// finds clips by these tags; a 촬영본 used in one of the last five videos rests (restingOrigins).
import { z } from "zod";
import { CLAUDE_FAST_MODEL } from "@/lib/config";
import { ApiError } from "@/lib/http";
import { generateContentText } from "@/lib/server/content-model";
import { createServiceSupabase } from "@/lib/supabase/server";
import { BROLL_PEOPLE, brollAllPages, brollExcludeReason, brollTagText, type BrollRow, type BrollTags } from "@/lib/broll";

const BUCKET = "os-content-media";
const TAG_BATCH = 8;       // strips per Claude call
const TAG_CALLS = 3;       // calls at once per request
export const BROLL_TAG_MODEL = CLAUDE_FAST_MODEL;

export const brollClipSchema = z.object({
  id: z.string().regex(/^[0-9a-f]{12}-\d{3}$/), source: z.string().regex(/^[0-9a-f]{12}$/), file: z.string().min(1).max(500),
  start: z.number().min(0), end: z.number().positive(), w: z.number().int().positive(), h: z.number().int().positive(),
  fps: z.number().nonnegative().optional(), bitrate: z.number().int().nonnegative().optional(), brightness: z.number().min(0).max(1).optional(),
  thumb: z.string().max(200_000), // base64 jpeg strip (960×180)
}).strict().refine((c) => c.end > c.start, "end must be after start");
export type BrollClipInput = z.infer<typeof brollClipSchema>;

const tagSchema = {
  type: "object", additionalProperties: false, required: ["clips"],
  properties: { clips: { type: "array", items: { type: "object", additionalProperties: false,
    required: ["id", "summary", "place", "action", "time", "mood", "people", "otherFaces", "faceFocus", "sign", "plate", "screen", "shaky", "graphic"],
    properties: {
      id: { type: "string" }, summary: { type: "string" }, place: { type: "string" }, action: { type: "string" }, time: { type: "string" },
      mood: { type: "string" }, people: { type: "string", enum: [...BROLL_PEOPLE] }, otherFaces: { type: "boolean" }, faceFocus: { type: "boolean" }, sign: { type: "boolean" },
      plate: { type: "boolean" }, screen: { type: "boolean" }, shaky: { type: "boolean" }, graphic: { type: "boolean" },
    } } } },
};
const tagPrompt = (ids: string[]) => `B-roll 영상 창고의 클립 ${ids.length}개입니다. 그림마다 한 클립의 앞 · 가운데 · 끝 세 장면을 가로로 이어 붙였어요(세로 영상은 칸 가운데).
그림은 아래 id 순서대로예요: ${ids.join(", ")}
클립마다 아래를 짧은 한국어로 적어 주세요. 보이는 것만 적고 추측하지 않아요.
- summary: 장면 한 줄(40자 이내, 예: 「밤 물가 난간을 따라 걷는 뒷모습」)
- place: 장소 한두 단어(예: 카페, 차 안, 길, 지하 주차장, 물가, 전시장, 잔디밭, 사무실, 집, 하늘)
- action: 하는 일 한두 단어(예: 걷기, 운전, 앉아 있음, 키보드 치기, 풍경만)
- time: 낮 · 저녁 · 밤 · 실내 중 하나
- mood: 분위기 한 단어(예: 차분함, 쓸쓸함, 활기, 따뜻함, 긴장)
- people: 사람이 어떻게 보이는지(없음 · 뒷모습 · 손·몸 일부 · 옆모습 · 얼굴 정면). 세 장면 중 한 번이라도 얼굴이 정면으로 알아볼 만큼 보이면 「얼굴 정면」, 옆에서라도 얼굴(눈 · 코 · 입 · 볼)이 보이면 「옆모습」. 뒤통수 · 등 · 손만 보이면 「뒷모습」이나 「손·몸 일부」.
- otherFaces: 알아볼 수 있는 다른 사람 얼굴이 보이면 true
- faceFocus: 한 사람의 얼굴이 장면의 주인공처럼 잡히면 true — 얼굴이 크게(화면 높이의 5분의 1 넘게) 보이거나, 한 사람 얼굴에 초점 · 구도가 모여 있을 때. 여러 사람이 함께 잡혀 누구 한 사람에게 쏠리지 않거나(회의 · 강의 · 행사 전경), 얼굴이 작게 스치듯 보이면 false. 얼굴이 안 보이면 false
- sign: 상호 · 간판 글자가 읽히면 true
- plate: 자동차 번호판이 읽히면 true
- screen: 휴대폰 · 모니터 · 노트북 · 태블릿 화면이나 화이트보드 · 메모 · 노트 · 서류에서 민감한 정보가 읽히면 true — 사람 이름 · 전화번호 · 이메일 · 주소 · 계좌, 메신저 · 문자 대화, 매출 · 금액 같은 회사 숫자, 고객 명단, 회사 내부 문서 · 회의 메모. 읽히지 않을 만큼 작거나 흐린 글자, 일반 웹페이지 · 코드 · 그림 · 디자인 작업 화면, 꺼진 화면은 false
- shaky: 화면이 심하게 흔들리거나 초점이 나가 있으면 true
- graphic: 카메라로 찍은 실제 장면이 아니면 true(발표 슬라이드, 화면 녹화, 자막·글자만 있는 화면, 그래픽·애니메이션 등). 크로마키 촬영본도 true — 배경 전체가 초록 · 파란 단색이거나, 휴대폰 · 모니터 · 노트북 화면 부분만 초록 · 파란 단색으로 비어 있는 장면(나중에 합성하려고 찍은 것)`;

/** Rows and strips from the warehouse computer; a clip already in the table keeps its tags. */
export async function addBrollClips(clips: BrollClipInput[]) {
  if (!clips.length) return { added: 0 };
  const service = createServiceSupabase();
  const { data: known, error: knownError } = await service.from("os_broll_clips").select("id").in("id", clips.map((c) => c.id));
  if (knownError) throw new ApiError(500, "BROLL_READ_FAILED", "클립 창고를 읽지 못했습니다.");
  const fresh = clips.filter((c) => !(known ?? []).some((k) => k.id === c.id));
  for (const c of fresh) {
    const { error } = await service.storage.from(BUCKET).upload(`broll/${c.id}.jpg`, Buffer.from(c.thumb, "base64"), { contentType: "image/jpeg", upsert: true });
    if (error) throw new ApiError(500, "BROLL_THUMB_UPLOAD_FAILED", "클립 미리보기를 올리지 못했습니다.");
  }
  if (fresh.length) {
    const { error } = await service.from("os_broll_clips").insert(fresh.map((c) => ({ id: c.id, source: c.source, file: c.file, start_s: c.start, end_s: c.end,
      width: c.w, height: c.h, fps: c.fps ?? null, bitrate: c.bitrate ?? null, brightness: c.brightness ?? null, thumb_path: `broll/${c.id}.jpg` })));
    if (error) throw new ApiError(500, "BROLL_INSERT_FAILED", "클립을 창고에 넣지 못했습니다.");
  }
  return { added: fresh.length };
}

/** Tags up to TAG_BATCH × TAG_CALLS untagged clips; the warehouse computer calls again while `left` > 0. */
export async function tagBrollClips() {
  const service = createServiceSupabase();
  const { data: rows, error } = await service.from("os_broll_clips").select("id,thumb_path,width,height,excluded,exclude_reason").is("tagged_at", null).order("created_at").limit(TAG_BATCH * TAG_CALLS);
  if (error) throw new ApiError(500, "BROLL_READ_FAILED", "클립 창고를 읽지 못했습니다.");
  const batches = Array.from({ length: Math.ceil((rows ?? []).length / TAG_BATCH) }, (_, i) => (rows ?? []).slice(i * TAG_BATCH, (i + 1) * TAG_BATCH));
  const done = await Promise.allSettled(batches.map(async (batch) => {
    const images = await Promise.all(batch.map(async (r) => {
      const { data, error: e } = await service.storage.from(BUCKET).download(r.thumb_path);
      if (e || !data) throw new ApiError(500, "BROLL_THUMB_MISSING", "클립 미리보기를 찾지 못했습니다.");
      return `data:image/jpeg;base64,${Buffer.from(await data.arrayBuffer()).toString("base64")}`;
    }));
    try { return await saveTags(service, batch, await describeClips(batch.map((r) => r.id), images)); }
    catch (reason) {
      if (!cutOff(reason)) throw reason;
      // An answer cut off at the token limit (oldest-first, so it would block every later call): each clip of that batch alone; a clip
      // that still cannot be described is kept out of storyboards with a reason a person can see and undo on the 클립 창고 screen.
      const one = await Promise.all(batch.map(async (r, i) => {
        try { return await saveTags(service, [r], await describeClips([r.id], [images[i]])); }
        catch (single) {
          if (!cutOff(single)) throw single;
          const at = new Date().toISOString();
          await service.from("os_broll_clips").update({ excluded: true, exclude_reason: "AI 태그 실패", tagged_at: at, updated_at: at }).eq("id", r.id);
          return 0;
        }
      }));
      return one.reduce((a, b) => a + b, 0);
    }
  }));
  const failed = done.filter((d): d is PromiseRejectedResult => d.status === "rejected");
  if (failed.length && failed.length === done.length) throw failed[0].reason;
  const { count } = await service.from("os_broll_clips").select("id", { count: "exact", head: true }).is("tagged_at", null);
  return { tagged: done.reduce((a, d) => a + (d.status === "fulfilled" ? d.value : 0), 0), left: count ?? 0 };
}

const cutOff = (reason: unknown) => reason instanceof SyntaxError || (reason instanceof ApiError && reason.code === "CLAUDE_OUTPUT_TRUNCATED");

async function describeClips(ids: string[], images: string[]) {
  const text = await generateContentText({ prompt: tagPrompt(ids), model: BROLL_TAG_MODEL, jsonSchema: tagSchema, maxTokens: 600 * ids.length + 400, images, timeoutMs: 90_000 });
  return (JSON.parse(text) as { clips: (BrollTags & { id: string })[] }).clips;
}

async function saveTags(service: ReturnType<typeof createServiceSupabase>, rows: { id: string; width: number; height: number; excluded?: boolean; exclude_reason?: string }[],
  clips: (BrollTags & { id: string })[]) {
  const at = new Date().toISOString();
  let n = 0;
  for (const { id, width, height, excluded, exclude_reason } of rows) {
    const t = clips.find((c) => c.id === id);
    if (!t) continue;
    const tags: BrollTags = { summary: t.summary, place: t.place, action: t.action, time: t.time, mood: t.mood, people: t.people, otherFaces: t.otherFaces, faceFocus: t.faceFocus, sign: t.sign, plate: t.plate, screen: t.screen, shaky: t.shaky, graphic: t.graphic };
    // A person's 빼 둠 (setBrollExcluded, possibly before the AI got to the clip) stays: it overrides the AI's call either way.
    const reason = excluded && exclude_reason?.endsWith(" 빼 둠") ? exclude_reason : brollExcludeReason(tags, { w: width, h: height });
    const { error: e } = await service.from("os_broll_clips").update({ tags, tag_text: brollTagText(tags), excluded: Boolean(reason), exclude_reason: reason, tagged_at: at, updated_at: at }).eq("id", id);
    if (!e) n++;
  }
  return n;
}

/** The video (project) each run belongs to: the run record's parent. A run not found stays its own video. */
export async function brollVideoOf(runIds: string[], client = createServiceSupabase()) {
  const ids = [...new Set(runIds)], videos = new Map<string, string>();
  for (let i = 0; i < ids.length; i += 100) {
    const { data, error } = await client.from("os_records").select("id,parent_id").in("id", ids.slice(i, i + 100));
    if (error) throw new ApiError(500, "BROLL_READ_FAILED", "클립을 쓴 영상을 읽지 못했습니다.");
    for (const r of data ?? []) if (r.parent_id) videos.set(String(r.id), String(r.parent_id));
  }
  return videos;
}

/** Usable clips (tagged, not 빼 둠) as the ranking reads them, every page, each use marked with its video (restingOrigins counts videos).
 * ponytail: the whole table per search; a trigram index / SQL search if it gets slow. */
export async function usableBrollRows(client = createServiceSupabase()) {
  const { rows, error } = await brollAllPages((from, to, count) => client.from("os_broll_clips").select("id,file,tag_text,used,width,height,start_s,end_s", count ? { count: "exact" } : undefined)
    .eq("excluded", false).not("tagged_at", "is", null).order("id").range(from, to));
  if (error) throw new ApiError(500, "BROLL_READ_FAILED", "클립 창고를 읽지 못했습니다.");
  const videos = await brollVideoOf((rows as BrollRow[]).flatMap((r) => (r.used ?? []).map((u) => u.runId)), client);
  return (rows as BrollRow[]).map((r) => ({ ...r, used: (r.used ?? []).map((u) => ({ ...u, video: videos.get(u.runId) ?? u.runId })) }));
}

/** The warehouse screen: newest first, with signed strips; `excluded` shows the 빼 둔 clips. */
export async function listBrollClips(client: ReturnType<typeof createServiceSupabase>, opts: { q?: string; excluded?: boolean; page?: number }) {
  const size = 48, page = Math.max(0, opts.page ?? 0);
  let query = client.from("os_broll_clips").select("id,file,start_s,end_s,width,height,tag_text,excluded,exclude_reason,thumb_path,tagged_at", { count: "exact" })
    .eq("excluded", Boolean(opts.excluded)).order("created_at", { ascending: false }).range(page * size, page * size + size - 1);
  for (const w of (opts.q ?? "").split(/\s+/).filter(Boolean).slice(0, 5)) query = query.ilike("tag_text", `%${w.replace(/[%_]/g, "")}%`);
  const { data, error, count } = await query;
  if (error) throw new ApiError(500, "BROLL_READ_FAILED", "클립 창고를 읽지 못했습니다.");
  const service = createServiceSupabase();
  const paths = (data ?? []).map((r) => r.thumb_path as string);
  const { data: signed } = paths.length ? await service.storage.from(BUCKET).createSignedUrls(paths, 3600) : { data: [] };
  return { total: count ?? 0, page, size, clips: (data ?? []).map((r, i) => ({ id: r.id, file: r.file, start: Number(r.start_s), end: Number(r.end_s), portrait: r.height > r.width,
    scene: r.tag_text, excluded: r.excluded, reason: r.exclude_reason, tagged: Boolean(r.tagged_at), thumb: signed?.[i]?.signedUrl ?? null })) };
}

/** 다시 태그 (대표 2026-11-30): the clips go back to untagged, so the next 「tag」 rounds read them with today's prompt and rules — every kept
 * clip, or with `reason` only the clips the AI left out for that reason (a rule that got looser). A person's 빼 둠 survives (saveTags). */
export async function retagBrollClips(reason?: string) {
  const reset = createServiceSupabase().from("os_broll_clips").update({ tagged_at: null }, { count: "exact" }).not("tagged_at", "is", null);
  const { count, error } = await (reason ? reset.eq("excluded", true).ilike("exclude_reason", `%${reason.replace(/[%_]/g, "")}%`).not("exclude_reason", "ilike", "% 빼 둠")
    : reset.eq("excluded", false));
  if (error) throw new ApiError(500, "BROLL_UPDATE_FAILED", "클립을 다시 태그하도록 바꾸지 못했습니다.");
  return { reset: count ?? 0 };
}

/** 빼 두기 / 다시 쓰기 from the warehouse screen (a person's call overrides the AI's). */
export async function setBrollExcluded(id: string, excluded: boolean, who: string) {
  const { data, error } = await createServiceSupabase().from("os_broll_clips")
    .update({ excluded, exclude_reason: excluded ? `${who} 빼 둠` : "", updated_at: new Date().toISOString() }).eq("id", id).select("id").maybeSingle();
  if (error) throw new ApiError(500, "BROLL_UPDATE_FAILED", "클립을 바꾸지 못했습니다.");
  if (!data) throw new ApiError(404, "BROLL_CLIP_NOT_FOUND", "그 클립이 창고에 없습니다.");
  return { id, excluded };
}
