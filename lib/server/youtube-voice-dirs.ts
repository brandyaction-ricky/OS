import { CLAUDE_SMART_MODEL } from "@/lib/config";
import { ApiError } from "@/lib/http";
import { createServiceSupabase } from "@/lib/supabase/server";
import { allowedDirections, noThreeInRow, splitSentences, type VoiceDirRows } from "@/lib/youtube-voice-dirs";
import { roleDoc } from "./canon-roles";
import { generateContentText } from "./content-model";

/** The AI picks one direction from the canon's list for each numbered sentence of the 원고 (one call per voice). */
export async function pickVoiceDirs(spoken: string[]) {
  // 유튜브 공통 음성 로직 정본, by its role (대표 2026-12-17).
  const data = await roleDoc(createServiceSupabase(), "youtube.voice", true);
  const allowed = allowedDirections(String(data.content_md ?? ""));
  if (allowed.length < 10) throw new ApiError(409, "VOICE_DIRS_CANON", `「${data.title}」에서 문장별 연기 지시 목록을 찾지 못했어요. 정본 §2를 확인해 주세요.`);
  const sentences = spoken.map((paragraph, p) => splitSentences(paragraph).map((text) => ({ p, text })));
  const flat = sentences.flat();
  let n = 0;
  const prompt = [
    "유튜브 영상 원고를 AI 목소리가 대목째 읽습니다. 번호 붙은 문장마다 앞에 붙일 짧은 연기 지시를 하나씩 고르세요.",
    "- 지시는 문장이 대목 흐름 안에서 맡은 역할(묻기 · 판정 · 설명 · 내 얘기 · 감정)에 맞게 고릅니다. 원고 글자는 바꾸지 않습니다.",
    "- 같은 지시를 세 문장 연속으로 고르지 않습니다.",
    `- dirs에는 문장 번호 순서대로 ${flat.length}개를 냅니다.`,
    "",
    ...sentences.map((rows, p) => [`[대목 ${p + 1}]`, ...rows.map(({ text }) => `${++n}. ${text}`)].join("\n")),
  ].join("\n");
  const schema = { type: "object", additionalProperties: false, required: ["dirs"], properties: { dirs: { type: "array", items: { type: "string", enum: allowed } } } };
  for (let attempt = 0; attempt < 2; attempt++) {
    const { dirs } = JSON.parse(await generateContentText({ prompt, model: CLAUDE_SMART_MODEL, jsonSchema: schema, maxTokens: 8000, timeoutMs: 120_000 })) as { dirs?: string[] };
    if (!Array.isArray(dirs) || dirs.length !== flat.length || dirs.some((dir) => !allowed.includes(dir))) continue;
    const picked = noThreeInRow(dirs);
    const rows: VoiceDirRows = {};
    flat.forEach(({ p, text }, i) => { (rows[`p${String(p).padStart(2, "0")}`] ??= []).push([picked[i], text]); });
    return { canon: { id: data.id, version: Number(data.current_version ?? 0) }, rows };
  }
  throw new ApiError(502, "VOICE_DIRS_FAILED", "문장별 연기 지시를 고르지 못했어요. 다시 시작하거나 연기 지시를 끄고 시작해 주세요.");
}
