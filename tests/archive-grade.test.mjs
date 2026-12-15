import assert from "node:assert/strict";
import test from "node:test";
import { cardGrade, countOf, gradeBounds, gradePasses, reactionLine, versusUsual, DEFAULT_GRADE_BOUNDS } from "../lib/archive-grade.ts";
import { readArchive, withArchiveNumbers } from "../lib/telegram-archive.ts";

// 아카이브 성과 등급 (개발 요청 2026-12-10, 뷰트랩식).
test("counts as people write them", () => {
  assert.equal(countOf("267.4만"), 2_674_000);
  assert.equal(countOf("4,432"), 4432);
  assert.equal(countOf("1.2천"), 1200);
  assert.equal(countOf("3.4K"), 3400);
  assert.equal(countOf(""), null);
  assert.equal(countOf("0"), null);
  assert.deepEqual(reactionLine("메모\n반응: 조회 267.4만 · 좋아요 4,432\n"), { views: 2_674_000, likes: 4432 });
  assert.deepEqual(reactionLine("댓글 반응도도 난리남"), { views: null, likes: null }, "only a 「반응:」 line");
});

test("성과도 by followers, 기여도 by the account's average; a post goes by likes", () => {
  const reel = cardGrade({ platform: "Instagram", format: "숏폼", views: "100000", likes: "900", followers: "10000", avgViews: "20000", avgLikes: "" });
  assert.equal(reel.basis, "조회");
  assert.equal(reel.perf, "Great");          // 10배
  assert.equal(reel.contrib, "Great");       // 5배
  assert.equal(versusUsual(reel.contribRatio), "평소보다 높음 (+400%)");
  const big = cardGrade({ platform: "YouTube", format: "롱폼", views: "100000", followers: "1000000", avgViews: "200000" });
  assert.equal(big.perf, "Worst");           // 0.1배
  assert.equal(big.contrib, "Bad");          // 0.5배
  assert.equal(versusUsual(big.contribRatio), "평소보다 낮음 (−50%)");
  const post = cardGrade({ platform: "Instagram", format: "게시물", views: "", likes: "500", followers: "10000", avgLikes: "250" });
  assert.equal(post.basis, "좋아요");
  assert.equal(post.perf, "Good");           // 5%
  assert.equal(post.contrib, "Good");        // 2배
  const bare = cardGrade({ platform: "YouTube", format: "롱폼", views: "5000" });
  assert.equal(bare.perf, null);
  assert.equal(bare.contrib, null);
  // a boundary itself belongs to the higher grade
  assert.equal(cardGrade({ platform: "YouTube", format: "롱폼", views: "3", followers: "1" }).perf, "Good");
});

test("filters: Great만 · Good 이상 · Normal 이상 · 수치 없음", () => {
  assert.ok(gradePasses("Great", "Great만") && !gradePasses("Good", "Great만"));
  assert.ok(gradePasses("Good", "Good 이상") && !gradePasses("Normal", "Good 이상"));
  assert.ok(gradePasses("Normal", "Normal 이상") && !gradePasses("Bad", "Normal 이상"));
  assert.ok(gradePasses(null, "수치 없음") && !gradePasses("Worst", "수치 없음"));
  assert.ok(!gradePasses(null, "Normal 이상") && gradePasses(null, "전체"));
});

test("a saved 경계값 that is broken falls back to the starting values", () => {
  assert.deepEqual(gradeBounds(null), DEFAULT_GRADE_BOUNDS);
  assert.deepEqual(gradeBounds({ perfViews: [1, 2, 3], contrib: [3, 2, 1, 0.5] }), DEFAULT_GRADE_BOUNDS);
  assert.deepEqual(gradeBounds({ contrib: [0.5, 1, 2, 4] }).contrib, [0.5, 1, 2, 4]);
});

test("the card's numbers: header lines, or a 「반응:」 line; filled numbers keep the day they were read", () => {
  const card = "---\n링크: https://youtu.be/abc\n플랫폼: YouTube\n상태: 새로 들어옴\n---\n\n# 제목\n\n반응: 조회 267.4만 · 좋아요 4,432\n";
  assert.equal(readArchive(card).views, "2674000");
  assert.equal(readArchive(card).likes, "4432");
  const filled = withArchiveNumbers(card, { views: 2_700_000, likes: 4500, followers: 120_000, avgViews: 80_000 }, "2026-12-10");
  const read = readArchive(filled);
  assert.deepEqual([read.views, read.likes, read.followers, read.avgViews, read.checkedAt], ["2700000", "4500", "120000", "80000", "2026-12-10"]);
  assert.equal(withArchiveNumbers(card, { views: null }, "2026-12-10"), card, "nothing read, nothing written");
  assert.equal(withArchiveNumbers(filled, { views: 2_800_000 }, "2026-12-11").match(/수집 시점 조회수/g).length, 1, "a line changes in place");
});

test("a daily-research Instagram card's 「작성자: \"@name\"」 is its account, so Business Discovery needs no oEmbed", () => {
  const card = `---\n링크: https://www.instagram.com/p/DcxoPxTEdmg/\n플랫폼: Instagram\n작성자: "@mareomni"\n검색어: "find your purpose"\n---\n# 제목`;
  assert.equal(readArchive(card).channel, "@mareomni");
  assert.equal(readArchive(`---\n링크: https://www.instagram.com/p/x12345/\n채널: @first\n작성자: "@second"\n---`).channel, "@first", "an explicit 채널 line still wins");
});
