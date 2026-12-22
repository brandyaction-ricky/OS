import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { checkManuscript, checkScriptBody, sourcedParagraphs } from "../lib/youtube-script-check.ts";

// 원고 검수 정본 관문 1: the OS re-counts the format of a submitted script and its result wins.
const paragraph = (seed) => `${seed} 예를 들어 마케터 3년차 지은이 있습니다. 지은은 하고 싶은 일이 많아서 매일 저녁 새 강의를 결제하고, 주말에는 또 다른 모임에 나갑니다. 그런데 정작 무엇부터 해야 할지는 정하지 못한 채 한 달이 지나갑니다.`;
const manuscript = (title, sections) => [`# ${title}`, "<!-- 축: 남의 1순위 | 중심 근거: 없음 | 역할: 유입형 | 길이: 1분/490자 | 가상 인물: 지은 -->", "",
  ...sections.flatMap(([name, count], s) => [`## ${name}`, "", ...Array.from({ length: count }, (_, i) => [paragraph(`${s}-${i}`), ""]).flat()])].join("\n");

test("a manuscript in the canon format passes and yields narration-only paragraphs", () => {
  // 공백 포함 490자 = 1분 (정본 묶음 v2.0): four paragraphs of 122자 are one minute.
  const result = checkManuscript(manuscript("하고 싶은 게 많은 사람", [["도입", 2], ["우선순위", 2]]), { title: "하고 싶은 게 많은 사람", targetMinutes: 1 });
  assert.deepEqual(result.issues, []);
  assert.deepEqual(result.sections, ["도입", "우선순위"]);
  assert.equal(result.paragraphs.length, 4);
  assert.ok(!result.narration.includes("#") && !result.narration.includes("<!--"));
});

test("title, head line, sections and length problems are all listed at once", () => {
  const text = manuscript("다른 제목", [["아주 긴 섹션 제목입니다", 1]]).replace("<!-- 축:", "<!-- 메모:");
  const checked = checkManuscript(text, { title: "채택 제목", targetMinutes: 10 });
  const issues = checked.issues.join("\n");
  assert.match(issues, /채택 제목과 다릅니다/);
  assert.match(issues, /머리 블록/);
  assert.match(issues, /섹션\(##\)이 1개/);
  assert.match(issues, /8자 이내/);
  // Length is a note now (owner decision 2026-10-26), not a reason to refuse.
  assert.doesNotMatch(issues, /15%/);
  assert.match(checked.notes.join(), /목표 10분\(5450자\)과 15% 넘게 다릅니다/);
});

test("body rules: paragraph length, banned words, stage cues and unsourced research", () => {
  const issues = checkScriptBody(["짧은 문단입니다.", `${paragraph("a")} 여러분 (웃음)`, `${paragraph("b")} 하버드 연구에 따르면 그렇습니다.`], null, new Set()).issues.join("\n");
  assert.match(issues, /1번 문단 \d+자/);
  assert.match(issues, /2번 문단 2인칭 "여러분"/);
  assert.match(issues, /괄호 지시 "\(웃음\)"/);
  assert.match(issues, /3번 문단에 수치·연구·후기가 있는데/);
  assert.deepEqual(checkScriptBody([`${paragraph("c")} 연구 결과입니다.`], null, new Set([1])).issues, []);
  assert.deepEqual(checkScriptBody([`${paragraph("d")} 회의에서 첫마디를 꺼내고 한마디 더 합니다.`], null).issues, []);
  assert.match(checkScriptBody([`${paragraph("e")} 마디마다 다시 봅니다.`], null).issues.join(), /작업어 "마디"/);
});

// 원고 정본 묶음 v1.6 (원고 검수 정본 v1.3, 2026-10-25): new 작업어, '축'·'결' as concept names, 틀 반복, 정본 겹침, 사슬 낭독.
const body = (...extras) => checkScriptBody(extras.map((extra, i) => `${paragraph(`v${i}`)} ${extra}`), null).issues.join("\n");

test("v1.6 작업어: canon work words and '축'·'결' used as concept names", () => {
  for (const word of ["판정", "관문", "연타", "설득 재료", "재정의", "관통"]) assert.match(body(`오늘 ${word} 얘기를 합니다.`), new RegExp(`작업어 "${word}"`));
  assert.match(body("이 영상의 축은 하나예요."), /작업어 "영상의 축은"/);
  assert.match(body("이걸 저희는 결이라고 불러요."), /작업어 "결이라고 불러요"/);
  assert.match(body("사람마다 서른 개의 결이 있어요."), /작업어 "개의 결이"/);
  assert.equal(body("결국 결과가 달라졌고 축하도 받았어요. 한 가지 결론만 남았고 두 가지 결정이 남았어요."), "");
});

test("v1.6 틀 반복: '~라고 해보죠' four times, '맞아요. 근데' three times", () => {
  const suppose = "옆자리 동료가 있다고 해보죠.";
  assert.match(body(suppose, suppose, suppose, suppose), /틀 반복 "~라고 해보죠" 4회/);
  assert.equal(body(suppose, suppose, suppose), "");
  const concede = "그거 결국 성격 문제 아니냐고요? 맞아요. 근데 조건이 하나 있어요.";
  assert.match(body(concede, concede, concede), /틀 반복 "맞아요. 근데…"로 받는 반론 3회/);
  assert.equal(body(concede, concede), "");
  assert.equal(body("맞아요, 저도 그랬어요.", "맞아요, 저도 그랬어요.", "맞아요, 저도 그랬어요."), "");
});

test("v1.6 정본 겹침: ten characters (spaces removed) shared with the canon, except the allowed phrase", () => {
  const canon = "| ⑫ | \"그래도 저는 이 연구가 좋습니다\" | 저희 진단 받으신 분 중에 이런 분이 있었어요.";
  const issues = (extra) => checkScriptBody([`${paragraph("c")} ${extra}`], null, null, canon).issues.join("\n");
  assert.match(issues("그래도 저는 이 연구가 좋습니다. 이유가 있어요."), /정본 겹침 "그래도 저는 이 연구가 좋습니다"/);
  assert.match(issues("그래도저는 이연구가 좋아요."), /정본 겹침 "그래도저는 이연구가 좋"/);
  assert.equal(issues("이 연구가 좋습니다."), "");
  assert.equal(issues("저희 진단 받으신 분 중에 이런 분이 계셨어요."), "");
  assert.equal(checkScriptBody([`${paragraph("d")} 그래도 저는 이 연구가 좋습니다.`], null).issues.join(), "");
});

test("v1.6 사슬 낭독: four or more links of the IP chain in one paragraph", () => {
  assert.match(body("결핍이 욕구가 되고 행동이 강점이 되고 그게 정체성과 업으로 이어져요."), /사슬 낭독 — .* 6개/);
  assert.match(body("결핍이 욕구가 되고 행동이 강점이 됩니다."), /사슬 낭독 — .* 4개/);
  assert.equal(body("사업과 작업, 업무 얘기에서 결핍과 욕구, 강점을 봅니다."), "");
});

// 로건 피드백 A-4: the 출처 line takes ranges and groups, and a missing one says how to write it.
test("the 출처 line reads one number, ranges and groups before each arrow", () => {
  assert.deepEqual([...sourcedParagraphs(" 3 → 칙센트미하이(1989) | 9~15 → 같은 연구 | 8, 9 → 통계청 ")].sort((a, b) => a - b), [3, 8, 9, 10, 11, 12, 13, 14, 15]);
  assert.deepEqual([...sourcedParagraphs(" 20-22 → 보고서 ")], [20, 21, 22]);
  const study = "1989년 연구에서 직장인 78명이 일주일 동안 기록했습니다. ".repeat(3);
  const sourced = sourcedParagraphs(" 1~2 → 칙센트미하이 ");
  assert.equal(checkScriptBody([study, study, study], null, sourced).issues.filter(issue => /출처 줄/.test(issue)).length, 1);
  assert.match(checkScriptBody([study, study, study], null, sourced).issues.find(issue => /출처 줄/.test(issue)), /3번 문단.*예: <!-- 출처: 3 → .*9~15 → .*8, 9 →/);
});

// 원고 정본 묶음 v1.9 (원고 검수 정본 v1.6, 2026-10-26): how sentences and paragraphs close, against the script's length.
const closing = (endings) => checkScriptBody(endings.map((ending, i) => `${paragraph(`w${i}`)} ${ending}`), null).issues.join("\n");

test("v1.9 흐림 종결: '수 있-' sentence endings at 20 or more per 6,000 characters", () => {
  // Each test paragraph is about 160 characters, so one hedge per paragraph is far above 20 per 6,000.
  assert.match(closing(["다르게 볼 수 있어요.", "그럴 수도 있죠.", "물어볼 수 있겠죠?"]), /흐림 종결 .* 3개 — 6,000자당 [\d.]+회.*걸린 문단 1·2·3번/);
  assert.doesNotMatch(closing(["이 수를 보면 알아요.", "점수 있어요.", "할 수 있어야 해요."]), /흐림/);
  const long = Array.from({ length: 40 }, (_, i) => (i < 3 ? "다르게 볼 수 있어요." : "그날 바로 적었어요."));
  assert.doesNotMatch(closing(long), /흐림/);
});

test("v1.10 요약 종결: a third or more of the paragraphs restate on '~하는 거예요·~하는 겁니다·~하는 거죠'", () => {
  assert.match(closing(["그래서 다시 보는 거예요.", "그 조건을 적어보는 겁니다.", "다음 장면으로 가요."]), /요약 종결 .* 2개 — 전체 3개의 1\/3 이상.*걸린 문단 1·2번/);
  assert.match(closing(["그날 다시 확인하는거죠.", "다음 장면으로 가요."]), /요약 종결 .* 1개/);
  // The owner's live endings (검수 정본 v1.10): a past event, a 매듭 "~다는 거죠", a copula — none restates.
  assert.doesNotMatch(closing(["그래서 원인을 밖에서 찾은 거예요.", "반대 성격이 하나 더 있다는 거죠.", "그게 기준인 겁니다.", "이렇게 말한거죠."]), /요약/);
  assert.doesNotMatch(closing(["그래서 다시 보는 거예요.", "다음 장면으로 가요.", "그날 바로 적었어요.", "왜 그랬을까요?"]), /요약/);
  assert.doesNotMatch(closing(["다들 그렇게 하는 거죠?", "다음 장면으로 가요."]), /요약/);
});

test("v1.9 해명 종결: '아니에요·아닙니다' endings outside quotes at 8 or more per 6,000 characters", () => {
  assert.match(closing(["점수를 매기는 방식은 아니에요.", "효과를 검증한 건 아닙니다.", "다음 장면으로 가요."]), /해명 종결 .* 2개 — .*걸린 문단 1·2번/);
  assert.doesNotMatch(closing(["친구가 \"그건 아니에요.\" 하고 웃어요.", "다음 장면으로 가요."]), /해명/);
  assert.doesNotMatch(closing(["다음 장면으로 가요.", "그건 아니라고 봐요."]), /해명/);
});

test("length: 공백 포함 545자 = 1분(낭독 D); more than 15% off is a note to fix the 러닝타임, never a refusal", () => {
  const text = (n) => Array.from({ length: n }, (_, i) => paragraph(`L${i}`));
  assert.deepEqual(checkScriptBody(text(5), 1).notes, []);
  const long = checkScriptBody(text(6), 1);
  assert.deepEqual(long.issues, []);
  assert.match(long.notes.join(), /총 \d+자\(약 1분\) — 목표 1분\(545자\)과 15% 넘게 다릅니다\. 내용에 필요한 길이면 늘리거나 줄이지 말고 그대로 두고, review에 적습니다 — 러닝타임은 담당 PD가 구성안 「러닝타임」 칸에서 원고에 맞춰 고칩니다/);
});

test("정본 겹침 skips the owner's own two lines in 말투 정본 §11, which the script they were written for uses verbatim", () => {
  const canon = "| 얻을 것 약속 | (…) | 답은 이렇게 괜찮다고 넘긴 상황에 다 들어있거든요. 이 영상을 다 보시면, 내가 원하는 게 뭔지 알고, 선택하는데 도움을 받을 거예요 | 방향 |";
  const issues = (extra) => checkScriptBody([`${paragraph("o")} ${extra}`], null, null, canon).issues.join("\n");
  assert.doesNotMatch(issues("답은 이렇게 괜찮다고 넘긴 상황에 다 들어 있거든요. 이 영상을 다 보시면, 내가 원하는 게 뭔지 알고, 선택하는 데 도움을 받을 거예요."), /정본 겹침/);
  assert.match(checkScriptBody([`${paragraph("p")} 그래도 저는 이 연구가 좋습니다.`], null, null, `${canon} "그래도 저는 이 연구가 좋습니다"`).issues.join(), /정본 겹침/);
});

test("풀링형 scripts may have up to 10 sections (풀링형 정본 §2); 키풀링형 keeps 2~5", () => {
  const text = manuscript("원리 하나", Array.from({ length: 8 }, (_, i) => [`장${i}`, 1]));
  assert.match(checkManuscript(text, { title: "원리 하나", targetMinutes: 2 }).issues.join(" "), /섹션\(##\)이 8개입니다\. 2~5개여야/);
  assert.doesNotMatch(checkManuscript(text, { title: "원리 하나", targetMinutes: 2, pulling: true }).issues.join(" "), /섹션\(##\)/);
});

test("기획안 영상 형식: the 담당자 picks the look and the 원고 job reads its 형식 정본 with it", async () => {
  const read = (file) => readFileSync(new URL(`../${file}`, import.meta.url), "utf8");
  assert.match(read("lib/server/youtube-process-stages.ts"), /format: z\.enum\(\["keypulling", "pulling", "broll", "key"\]\)/);
  assert.match(read("lib/youtube-process/stages.ts"), /titles: "draft\.tt", format: "draft\.format"/);
  assert.match(read("components/youtube-process-draft.tsx"), /project\.yp\.topic\.type === "anim" \? <div className=\{`yp-field[\s\S]*?aria-label="영상 형식"/);
  const ai = read("lib/server/youtube-process-ai.ts");
  assert.match(ai, /format: ypLook\(plan\.data\) \? LOOK_NAME\[ypLook\(plan\.data\)!\] : "원고형"/, "형식 names the look only; the purpose is its own line");
  assert.match(ai, /checkManuscript\(bundle\.manuscript, \{ title, targetMinutes: author\.targetMinutes, canon: view \? "" : canon, pulling: ypPace\(stages\.plan\.data\), view \}\)/);
  const job = read("lib/server/youtube-script-job.ts");
  assert.match(job, /broll \? \[FORMAT_ROLE\.broll, "관점 전달형"\] : \[FORMAT_ROLE\.pulling, "풀링형"\]/, "found by its role, so its doc id is not in the code");
  assert.match(read("lib/server/youtube-script-canon.ts"), /FORMAT_ROLE = \{ pulling: "youtube\.format\.pulling", broll: "youtube\.format\.broll", key: "youtube\.format\.key", news: "youtube\.format\.pulling-news" \}/);
  assert.match(job, /const doc = await roleDoc\(supabase, role\);/, "a missing format canon stops the card");
  assert.match(job, /card\.trace \?\? await scriptCanonTrace\(supabase\)/, "keeps the versioned canon trace");
  assert.match(job, /pulling \? `\\n\$\{await formatCanonRef\(supabase, broll\)\}/, "adds the format canon only for 풀링형 · B-roll videos");
});

test("원고 작업 지시문 follows 원고 공정 정본 v2.9: one axis + one alternative, one independent review, no comment quota (대표 2026-11-24)", () => {
  const job = readFileSync(new URL("../lib/server/youtube-script-job.ts", import.meta.url), "utf8");
  for (const gone of [/10번 안팎/, /6개 이상/, /축 후보 채점/, /관문마다 통과/]) assert.doesNotMatch(job, gone);
  assert.match(job, /축 1개 \+ 대안 1개를 세워 작성 AI가 채점표\(§3\)로 직접 고릅니다/);
  assert.match(job, /관문 2~6은 독립 검수 한 번으로 한꺼번에 판정합니다/);
  assert.match(job, /3번이면 그 상태로 제출하고/);
  assert.match(job, /댓글 원문이 없거나 적어도 원고를 씁니다/);
  assert.match(job, /「제가 만난 분」처럼 다른 관계로 바꿔 말하지 않습니다/);
  // 풀링형: the canon part the PD's 갈래 points at (no rule copied here), 관문 1 · 6 only, length in letters without spaces.
  assert.match(job, /\$\{canon\} \$\{part\}대로 원고를 써서/);
  assert.match(job, /canon = broll \? "「\[형식\] B-roll」" : "「\[형식\] 풀링형」"/, "the canons are named by their new titles (대표 2026-12-17)");
  assert.match(job, /관문 6\(말투\)만 독립 검수 한 번으로 봅니다/);
  assert.match(job, /「\[기록\] 원고 구조 정본」과 현재기준은 열지 않습니다/);
  assert.match(job, /\$\{pulling \? "" : `\n## 재료 — 쓸 것만 찾습니다/);
  assert.match(job, /공백 제외 약 \$\{targetMinutes \* \(broll \? BROLL_CHARS_PER_MINUTE : PULLING_CHARS_PER_MINUTE\)\}자/);
});

test("낭독 규칙: a number ending in 2 with a particle, and 「네」 with a particle, are found in the 원고; units, decimals and 「네,」 are not", () => {
  const body = (s) => checkScriptBody([`${s} ${"가".repeat(90)}`], null).issues.join("\n");
  assert.match(body("이 둘 중 2에서 고르면"), /「2에서」 — 숫자 2 뒤에 조사/);
  assert.match(body("12를 먼저 봐요"), /「12를」/);
  assert.doesNotMatch(body("2단 2가지 2분의 1 1.2를 2, 그리고"), /숫자 2 뒤에 조사/);
  assert.match(body("네나 아니요로 답해요"), /「네나」 — 「네」에 조사/);
  assert.match(body("「네와 아니요」만 있어요"), /「네와」/);
  assert.doesNotMatch(body("네, 아니면 아니요로 네모 네번째"), /「네」에 조사/);
});

test("풀링형 두 갈래 (풀링형 정본 v0.9, 대표 2026-11-29): 관점형 by default, 강의형 when picked; the cards point at the canon part, no rule copied", async () => {
  const { ypPullStyle } = await import("../lib/youtube-process/stages.ts");
  assert.equal(ypPullStyle({ format: "pulling" }), "view", "not picked = 관점형");
  assert.equal(ypPullStyle({ format: "pulling", pullStyle: "lecture" }), "lecture");
  assert.equal(ypPullStyle({ format: "keypulling", pullStyle: "lecture" }), null, "키풀링형 has no 갈래");
  assert.equal(ypPullStyle(null), null);
  const read = (file) => readFileSync(new URL(`../${file}`, import.meta.url), "utf8");
  assert.match(read("lib/server/youtube-process-stages.ts"), /pullStyle: z\.enum\(\["view", "lecture", "basic", "news"\]\)/);
  assert.match(read("lib/youtube-process/stages.ts"), /format: "draft\.format", pullStyle: "draft\.format"/, "the 영상 형식 review tick covers the 갈래");
  assert.match(read("components/youtube-process-draft.tsx"), /aria-label="영상 형식">\{looks\.map\([\s\S]*?LOOK_NAME\[value\][\s\S]*?LOOK_LINE\[value\]/, "one card a look, each with its line (tests/purpose-once)");
  const job = read("lib/server/youtube-script-job.ts");
  // the 강의형 material ban leaked into 관점형 (관점형 allows short real 1인칭 and real channel comments, 정본 §2-2)
  for (const gone of [/대표 라이브 발언 · 대표 실제 경험 · 고객 후기 금지/, /가상 인물 장면과 원리로 완결/]) assert.doesNotMatch(job, gone);
  assert.match(job, /const part = broll \? "§1\(대본\)" : lecture \? "§8\(강의형 — §8이 같다고 한 절 포함\)" : "§0~§7\(관점형\)";/);
  assert.match(job, /const checklist = broll \? "§4" : lecture \? "§8-3" : basic \? "§7과 「\[채널 붙임\] 베이직한 마케팅 이야기 — 집필 보충」 §6 「낭독 전 대조」" : "§7";/);
  const ai = read("lib/server/youtube-process-ai.ts");
  assert.doesNotMatch(ai, /대본 뼈대 · 잠깐 멈춤 · 원리 한 줄/, "잠깐 멈춤 is 강의형's, not every 풀링형");
  assert.match(ai, /「\[형식\] 풀링형」 §8\(강의형\)[\s\S]*?「\[형식\] 풀링형」 §0~§7\(관점형\)/);
});

test("키풀링형 · 키형 원고는 관점형 정본으로 (대표 2026-12-17 「관점형으로 바꾸기」): same path as 관점형, only 정본 3절 changes with the 영상 목적", async () => {
  const { ypFormat, ypNarrated, ypPace, ypPullStyle, ypPurpose, ypViewFamily } = await import("../lib/youtube-process/stages.ts");
  assert.equal(ypFormat({ format: "key" }), "key");
  assert.equal(ypPullStyle({ format: "key" }), null);
  for (const plan of [{}, { format: "keypulling" }, { format: "key" }, { format: "broll" }, { format: "pulling" }, { format: "pulling", pullStyle: "news" }, { format: "pulling", pullStyle: "basic" }])
    assert.equal(ypViewFamily(plan), true, JSON.stringify(plan));
  assert.equal(ypViewFamily({ format: "pulling", pullStyle: "lecture" }), false, "only the old 강의형 keeps its own way");
  assert.equal(ypPurpose(null, { format: "key" }), "판매형", "a video from before 2026-12-22 reads its purpose from its old 형식");
  assert.equal(ypPurpose(null, {}), "전환형");
  assert.equal(ypPurpose(null, { format: "pulling" }), "유입형");
  assert.equal(ypPurpose(null, { format: "broll" }), "유입형");
  assert.equal(ypNarrated({ format: "key" }), false, "the 키풀링형 pace stays: it is the 형식's, not a 원고 rule");
  assert.equal(ypPace({ format: "key" }), false);
  assert.equal(ypNarrated({ format: "pulling" }), true);
  assert.equal(ypPace({ format: "broll" }), "broll");
  const read = (file) => readFileSync(new URL(`../${file}`, import.meta.url), "utf8");
  assert.doesNotMatch(read("components/youtube-process-draft.tsx"), /키형 갈래|keyStyle/, "the old 키형 갈래 stays gone; the 키 세 포맷 is picked on the 관점 한 장 (tests/purpose-once)");
  const job = read("lib/server/youtube-script-job.ts");
  assert.doesNotMatch(job, /키형 롱폼 정본|keyStyle|FORMAT_ROLE\.key/, "the 원고 card no longer reads the old 키형 정본");
  assert.match(job, /목적에 따라 달라지는 것은 「\[공통\] 집필 — 관점형」 본문 3절 「목적별 차이」뿐이고/);
  const view = read("lib/server/youtube-viewpoint.ts");
  assert.match(view, /shape === "pulling" \? FORMAT_ROLE\.pulling : null;/, "키풀링형 · 키형 open no 형식 정본");
  assert.match(view, /6\. 맺음 — 본문 3절 「목적별 차이」에서 이 영상 목적의 줄대로/);
  const jobs = read("lib/server/youtube-ai-jobs.ts");
  assert.match(jobs, /task: z\.literal\("viewpoint"\), sourceId: z\.string\(\)\.uuid\(\), role: z\.enum\(SCRIPT_ROLES\)\.optional\(\)/, "an older screen may still send it; the server reads the purpose itself");
  assert.match(jobs, /scriptPurpose\(state\)[\s\S]*?\n        role, attachments/, "the 원고 keeps the 목적 the confirmed 관점 한 장 was made for");
  assert.match(jobs, /name: agent\.name, trace: m\.canonTrace, role: viewpointPurpose\(state\) \}\)/, "the page keeps the 목적 it was made for");
  assert.match(read("lib/server/youtube-process-stages.ts"), /\{ md, by: actor\.name, at: now, role: purpose, \.\.\.\(purpose === "판매형" && outline\.keyForm \? \{ keyForm: outline\.keyForm \} : \{\}\) \}/, "a page typed again is for the purpose picked now");
  assert.match(read("components/youtube-process-outline.tsx"), /defaults=\{\{ minutes: form\.spec\.runtimeMin \?\? 10, role: purpose, keyForm: keyFormName \}\}/);
});
