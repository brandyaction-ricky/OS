import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";

// The approved copy belongs to the editor. Only the three approved examples
// (not the reference posts, source links or surrounding OS text) are installed.
export const voiceEdition = "kkachi-voice-1";
const fingerprint = "d12b0d55ab4d74919f860c375f9a7c8b60b49a7535dbbce6469e5aef84730f5e";
const file = new URL("../kkachi-voice-examples.json", import.meta.url);
export function verifyExamples(data) {
  if (createHash("sha256").update(JSON.stringify(data)).digest("hex") !== fingerprint)
    throw Error("unverified voice examples");
  return data;
}
const samples = existsSync(file) ? verifyExamples(JSON.parse(readFileSync(file, "utf8"))) : [];
export function requireVoiceExamples() {
  if (!samples.length) throw Error("missing voice examples");
}
const key = (line) => line.replace(/[^가-힣a-z0-9]/giu, "").toLowerCase();
const sampleLines = new Set(samples.flat().map(key));
export function repeatsExample(posts) {
  return posts.some((post) => post.split(/\n+/).some((line) => sampleLines.has(key(line))));
}

export const voiceGuide = [
  "AI까치 문체 " + voiceEdition + ". 막 본 AI 소식을 옆 사람에게 들려주듯 쓴다. 아래 세 전개 중 취재한 사실과 가장 잘 맞는 하나를 고른다.",
  "① 결과부터 보여 주고 의외의 정체를 한 줄에서 밝힌다. 다음 문장은 누가 만들었는지, 이어서 눈앞에서 어떻게 되는지와 원리를 쉬운 말로 푼다.",
  "② 다들 한 번쯤 해 본 생각이나 농담을 건넨다. 바로 다음 줄에 뜻밖의 결과를 주고 실제 수치, 계산이나 가정, 성립 조건을 차례로 짚는다.",
  "③ 큰 소식 가운데 사람이 직접 해보고 싶은 작은 동작을 먼저 집어낸다. 무엇을 보고 그렇게 말했는지 소개하고 구체적인 반응과 이유를 덧붙인다.",
  "첫 문단은 짧은 한 호흡이다. ‘와..’와 ‘ㅋㅋ’는 웃음이나 놀라움이 자연스러울 때만 쓴다. 빼고 읽어도 무엇이 신기한지 남아야 한다.",
  "본문은 사실을 합니다체로 또렷하게 짚고 전환할 때 ‘~는데요’, 납득되는 지점에 ‘~죠’, 이유에는 ‘~거든요’처럼 자연스럽게 이어간다. 예시 어미를 순서대로 붙이거나 매 문장을 같은 어미로 끊지 않는다.",
  "예시는 문장 호흡과 전개에만 쓴다. 소재·수치·문장·고유명사를 빌리지 않는다. 새 원고의 사실은 취재 자료로만 입증한다.",
  ...samples.map((paragraphs, i) => "문체 예시 " + (i + 1) + "\n" + paragraphs.join("\n\n")),
].join("\n");
