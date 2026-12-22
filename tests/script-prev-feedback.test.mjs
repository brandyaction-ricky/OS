import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

const read = (file) => readFileSync(new URL(`../${file}`, import.meta.url), "utf8");

test("원고 피드백 → 정본 (대표 2026-12-07): one rule line in its own section; the rest of the 정본 does not move", async () => {
  const { FEEDBACK_HEADING, feedbackLine, withFeedbackRule } = await import("../lib/youtube-process/canon-feedback.ts");
  const line = feedbackLine("  소제목을   질문으로 끝내지 않는다 ", { title: "잘하는 게 없다고요?", day: "2026-12-07", by: "PD" });
  assert.equal(line, "- 소제목을 질문으로 끝내지 않는다 — 2026-12-07 「잘하는 게 없다고요?」 원고 피드백 · PD");
  const canon = "# 원고 말투 정본\n\n## 1. 목소리\n본문\n\n## 2. 금지\n- 하나\n";
  const once = withFeedbackRule(canon, line);
  assert.ok(once.startsWith(canon.trimEnd()), "existing lines stay as they are");
  assert.ok(once.endsWith(`${FEEDBACK_HEADING}\n\n> 원고에 남긴 피드백을 대표가 승인해 넣은 규칙이에요. 원고를 쓸 때 이 문서의 다른 절과 함께 따릅니다.\n\n${line}\n`));
  const twice = withFeedbackRule(once, "- 둘째 규칙");
  assert.equal(twice.split(FEEDBACK_HEADING).length, 2, "one section, not a second heading");
  assert.ok(twice.endsWith(`${line}\n- 둘째 규칙\n`));
  // A section someone added after it keeps its place; the new line goes inside the feedback section.
  const later = withFeedbackRule(`${once}\n## 변경 이력\n- v2\n`, "- 셋째 규칙");
  assert.ok(later.includes(`${line}\n- 셋째 규칙\n\n## 변경 이력\n- v2\n`));
});

test("원고 피드백 → 정본: a 정본 검토 proposal only (never a direct write), to the documents the 원고 card opens", () => {
  const server = read("lib/server/script-canon-feedback.ts");
  assert.match(server, /createCanonicalProposal\(actor,[\s\S]*\{ teamFromUser: true \}\)/, "always a proposal the 대표 approves");
  assert.doesNotMatch(server, /document\.commit|os_apply_document_proposal/, "no direct write to a 정본");
  assert.match(server, /targets\.some\(target => target\.id === input\.documentId\)/, "only the 원고 정본 family");
  assert.match(server, /const TARGETS: \[string, string\]\[\] = \[\[VIEW_CANON_ROLE, "관점형"\], \[BROLL_WRITING_ROLE, "관점 전달형"\], \[FORMAT_ROLE\.pulling, "풀링형"\], \[FORMAT_ROLE\.broll, "B-roll"\], \[SPEAKER_ROLE, "화자"\]\];/, "관점형 정본 + 형식 정본 + 화자 설정집, by role; the [기록] 원고 정본 take no new rule (2026-12-17)");
  assert.match(read("components/canon-feedback.tsx"), /key: "관점형", keypulling: "관점형"/, "a 키풀링형 · 키형 comment starts on the 관점형 정본");
  assert.match(server, /roleDocs\(createServiceSupabase\(\), TARGETS\.map/, "every target must exist; none is dropped quietly");
  assert.match(server, /\.eq\("base_version", doc\.current_version\)[\s\S]*FEEDBACK_NOTE_MARK[\s\S]*status: "withdrawn"/, "a second feedback joins the open one");
  const proposals = read("lib/server/document-proposals.ts");
  assert.match(proposals, /team && actor\.type !== "agent" && !options\.teamFromUser/, "a person may propose on a 형식 정본 still in 정본 요청 only through this flow");
  assert.match(read("app/api/v1/content/youtube/script-canon-feedback/route.ts"), /youtubeActor\(request\)/);
  // The button sits beside every kind of 원고 comment.
  assert.match(read("components/youtube-script-notes.tsx"), /<CanonFeedback projectId=\{projectId\} feedback=\{note\.text\}/);
  assert.match(read("components/youtube-process-pd-check.tsx"), /check\?\.rows\[line\.n\]\?\.mark === "bad" && !draft \? <CanonFeedback/);
  assert.match(read("components/youtube-process-outline.tsx"), /label="원고 피드백을 정본에 반영"/);
  assert.match(read("components/canon-grind.tsx"), /<CanonFeedback projectId=\{note\.projectId\}/);
  assert.match(read("components/canon-feedback.tsx"), /대표가 정본 검토에서 승인하기 전에는 정본이 그대로예요/);
});

test("원고 job card: 직전 편 원고 as context only, and the 화자 설정집 for every 형식 (대표 2026-12-07)", () => {
  const job = read("lib/server/youtube-script-job.ts");
  const previous = job.slice(job.indexOf("export async function previousEpisode"), job.indexOf("const FORMAT_NAME"));
  assert.match(previous, /\.in\("metadata->yp->>stage", MADE\)/, "only 편 whose 원고 went on to 제작");
  assert.match(previous, /\.lt\("created_at", current\.created_at\)/, "an earlier 편, never a later one");
  assert.match(previous, /ypFormat\(\{ format: of!\.format as YpFormat \}\) === format && of!\.basic === basic/, "the same 형식");
  assert.match(previous, /row\.type !== "short" && row\.test !== "true" && !sameTopic/, "no 숏폼, 시험, or a (복사본) of this 편");
  assert.match(job, /이어지는 편이 아닙니다\. 「지난 영상에서」처럼 직전 편을 불러오거나 직전 편에서 이어지는 흐름을 만들지 않고, 직전 편 때문에 다음 편 예고를 새로 넣지도 않습니다/);
  assert.match(job, /\$\{previous && v1 \? \(card\.view \? previousMaterialsPart\(previous, v1\.format\) : previousEpisodePart\(previous, v1\.format\)\) : ""\}/);
  assert.match(job, /previousEpisode\(supabase, [^)]*\)\.catch\(\(\) => null\)/, "a failed read never stops the job");
  // 화자 설정집: in the card for every 형식 (not behind the 풀링형 branch), and only to keep the speaker consistent.
  assert.match(job, /을 따릅니다\." : ""\}` : ""\}\$\{speaker \? `\\n\$\{speaker\}` : ""\}/);
  assert.match(job, /대표 1인칭 일화를 넣을지는 형식 정본이 정합니다/);
  assert.match(read("lib/server/youtube-script-canon.ts"), /SPEAKER_ROLE = "youtube\.speaker"/, "found by its role, so its doc id is not in the code");
  assert.match(job, /const data = await roleDoc\(supabase, SPEAKER_ROLE\);/);
  assert.match(job, /Promise\.all\(\[speakerRef\(supabase\),/, "a missing 화자 설정집 stops the card");
});

test("영상 QA 4/7 (대표 2026-12-21): 기획안 · 관점 한 장 · 원고 read the OS 인사이트 first and never ask the 대표 for 재료", async () => {
  const docs = read("lib/server/youtube-stage-docs.ts");
  assert.match(docs, /나한테 재료를 물을 필요가 없고, 관점을 os에서 찾아서 써야 함/);
  assert.match(docs, /folder가 「02_Wiki\/인사이트\/」로 시작하는/);
  assert.match(docs, /include_my_drafts: false/, "company 인사이트, not the key owner's drafts");
  assert.match(docs, /plan: \[\.\.\.PLANNING, MATERIALS\]/, "the 기획안 opens the 재료 은행 by its role");
  assert.match(read("lib/server/youtube-process-ai.ts"), /\$\{INSIGHT_FIRST\}\n- 그다음 정밀 타겟으로/);
  const view = read("lib/server/youtube-viewpoint.ts");
  assert.match(view, /SPEAKER_ROLE, MATERIALS_ROLE, \.\.\.\(format/, "the 관점형 cards open the 재료 은행 by its role");
  assert.match(view, /MATERIALS_ROLE = "script\.materials"/);
  assert.equal(view.match(/\$\{INSIGHT_FIRST\}/g).length, 2, "관점 한 장 and 관점형 원고");
  assert.doesNotMatch(view, /대표에게 물을 것으로 두고/);
  assert.match(view, /OS에 없는 물음만 〔 〕로 남깁니다/);
  const jobs = read("lib/server/youtube-ai-jobs.ts");
  assert.match(jobs, /targetMinutes: stages\.outline\.data\.spec\.runtimeMin \?\? 10/, "one length: the 러닝타임");
  assert.match(jobs, /viewpointCard\(inputs, refs\.list, minutes, role, refs\.broll, previous \? previousMaterialsPart\(previous, format\) : "", stages\.outline\.data\.keyForm\)/);
  assert.match(jobs, /role === "유입형" \? null : productJobFacts\(\)/, "no 상품 표 for a 풀링 편");
  assert.match(jobs, /\(input\.task === "script" && role !== "유입형"\)/);
  const job = read("lib/server/youtube-script-job.ts");
  assert.match(job, /card\.view \? previousMaterialsPart\(previous, v1\.format\) : previousEpisodePart\(previous, v1\.format\)/);
  const { previousMaterialsPart } = await import("../lib/server/youtube-script-job.ts").catch(() => ({}));
  if (previousMaterialsPart) {
    const part = previousMaterialsPart({ title: "1편", day: "2026-12-20", materials: "- 재료: 로고 (doc_id: x)" }, "pulling");
    assert.match(part, /재료: 로고/);
    assert.doesNotMatch(previousMaterialsPart({ title: "1편", day: "2026-12-20", materials: "" }, "pulling"), /```/);
  }
});

test("베마이 관점형 opens the 베이직 화자 · 페르소나 by its role, beside the 화자 설정집 (대표 2026-12-21 「추천대로해」)", () => {
  assert.match(read("lib/server/youtube-script-canon.ts"), /BASIC_SPEAKER_ROLE = "youtube\.basic-speaker"/);
  const view = read("lib/server/youtube-viewpoint.ts");
  assert.match(view, /style === "basic" \? \[BASIC_CANON_ROLE, BASIC_SPEAKER_ROLE\] : \[\]/, "only a 베마이 관점형 opens it");
  assert.match(view, /\[basic, basicSpeaker\] = style === "basic" \? docs\.slice\(-2\) : \[null, null\]/);
  assert.match(view, /\{ doc: basicSpeaker, read: "이 채널의 화자 베이직입니다\./);
});
