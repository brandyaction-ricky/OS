import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { frontBackIssues, NEXT_FALLBACK, nextVideoFile, THUMB_OPENING, withNextVideo } from "../lib/myin-front-back.ts";
import { myinPhotoFetchUrl } from "../lib/myin-storyboard.ts";

// 첫 화면 · 끝 화면 (영상 시스템 피드백 8번, 6편 시험 2026-12-01) on a real 풀링형 storyboard's first, checklist and last scenes.
const read = (file) => readFileSync(new URL(`../${file}`, import.meta.url), "utf8");
const base = () => JSON.parse(read("tests/fixtures/front-back-storyboard.json")).scenes;
const nextIds = NEXT_FALLBACK.map((video) => video.id);

test("렌더 전 검수 1 · 4 · 5: thumbnail picture first, one rewatch scene, the next-video card last", () => {
  const before = frontBackIssues(base(), { thumb: true, nextIds });
  assert.equal(before.length, 3, before.join("\n"));
  assert.match(before[0], /썸네일 그림\(ours_thumb\.png\)/);
  assert.match(before[1], /"rewatch": true를 정확히 1개 표시합니다\(지금 0개\)/);
  assert.match(before[2], /"next": \{"id", "title"\}/);
  const scenes = base();
  scenes[0].photo.file = THUMB_OPENING;
  scenes.find((scene) => scene.type === "lib_checklist").rewatch = true;
  scenes.at(-1).next = { id: "Gt8sl7lfFQs", title: NEXT_FALLBACK[0].title };
  assert.deepEqual(frontBackIssues(scenes, { thumb: true, nextIds }), []);
  // No thumbnail picture: any photo situation opens it; a text card never does. A 0-second opening is skipped.
  assert.equal(frontBackIssues(base(), { thumb: false, nextIds }).length, 2);
  // 키풀링형: the 0-second opening placeholder is skipped; an opening with acts would show text decks before the picture.
  const opened = [{ type: "opening", at: "같은 해", acts: [{ cue: "같은 해", panel: "none" }] }, ...scenes];
  assert.deepEqual(frontBackIssues(opened, { thumb: true, nextIds }), []);
  opened[0].acts.push({ cue: "같은 팀", panel: "full" });
  assert.match(frontBackIssues(opened, { thumb: true, nextIds })[0], /opening은 0초 자리표시 하나로 둡니다/);
  assert.match(frontBackIssues([{ type: "opening", at: "a", acts: [{ cue: "a", panel: "none" }] }, { type: "statement", at: "b" }], { thumb: false, nextIds })[0], /빈 화면 · 글자만 금지/);
  // A video that is not on the list, or two rewatch marks, is sent back.
  scenes.at(-1).next.id = "aaaaaaaaaaa";
  scenes[1].rewatch = true;
  assert.equal(frontBackIssues(scenes, { thumb: true, nextIds }).length, 2);
});

test("the next video's thumbnail goes into the end card and the photo list, fetched from YouTube's own image host only", () => {
  const scenes = base();
  scenes.at(-1).next = { id: "Gt8sl7lfFQs", title: "t" };
  const out = withNextVideo({ storyboard: { scenes }, assets: [{ kind: "situations", file: "x.jpg", url: "https://images.unsplash.com/photo-1", source: "s", license: "l", use: "u" }] });
  assert.deepEqual(out.storyboard.scenes.at(-1).next, { id: "Gt8sl7lfFQs", title: "t", file: nextVideoFile("Gt8sl7lfFQs") });
  assert.deepEqual(out.assets.at(-1), { kind: "situations", file: "next_Gt8sl7lfFQs.jpg", url: "https://i.ytimg.com/vi/Gt8sl7lfFQs/hqdefault.jpg", source: "브랜디액션 유튜브 채널 썸네일", license: "자사 채널", use: "마지막 다음 영상 카드" });
  assert.equal(myinPhotoFetchUrl("https://i.ytimg.com/vi/Gt8sl7lfFQs/hqdefault.jpg"), "https://i.ytimg.com/vi/Gt8sl7lfFQs/hqdefault.jpg");
  assert.equal(myinPhotoFetchUrl("https://i.ytimg.com/an_webp/x/mqdefault_6s.webp"), null);
  assert.equal(withNextVideo({ storyboard: { scenes: base() }, assets: [] }).assets.length, 0, "no next, nothing added");
});

test("the card tells the AI what it has, the check runs on long-form v13 only, and the saved first scene gets thumbnail A's picture", () => {
  const card = read("lib/server/myin-storyboard-job.ts");
  assert.match(card, /\$\{input\.front \? frontBackSection\(input\.front, input\.pulling\) : ""\}## 마이인 기획표 QA 기준/);
  assert.match(card, /시청자 말풍선 = 유튜브 댓글 칸/);
  assert.match(card, /return front \? withNextVideo\(done\) : done;/);
  const jobs = read("lib/server/youtube-ai-jobs.ts");
  assert.match(jobs, /pulling: await pullingProject\(myin\.run\.sourceId\), purpose: await projectPurpose\(myin\.run\.sourceId\), front: await frontBack\(myin\.run\.sourceId\), kit \}\) \};/);
  assert.match(jobs, /: checkMyinStoryboardResult\(input\.result, myin\.words, catalogTypes, myin\.speech, pulling, await frontBack\(myin\.run\.sourceId\)\)\);/);
  const run = read("lib/server/myin-run.ts");
  assert.match(run, /if \(myinPhotoFolders\(value\.storyboard\)\.has\(THUMB_OPENING\) && !run\.ours\?\.\[THUMB_OPENING\]\)/);
  assert.match(read("lib/server/myin-front-back.ts"), /const path = edit\?\.image \?\? \(candidate \? await thumbCandidatePicture\(service, projectId, candidate\) : null\);/);
});
