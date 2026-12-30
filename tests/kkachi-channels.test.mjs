import { test } from "node:test";
import assert from "node:assert/strict";
import { feedPosts, socialPost, discoverChannels } from "../tools/kkachi-channels.mjs";
import { storyId, intakeSchema } from "../lib/kkachi-intake.ts";
const now = Date.parse("2026-12-30T04:30:00Z");
const date = new Date(now - 5000).toISOString();
const linkedin = "https://www.linkedin.com/posts/team_demo-123";
const li =
  '<script type="application/ld+json">' +
  JSON.stringify({ datePublished: date, headline: "AI", articleBody: "https://github.com/Team/Robot" }) +
  "</script>";
const x = "https://x.com/OpenBMB/status/2137930266375340216";
const xm = JSON.stringify({ url: x, html: "<p>A voice demo</p>" });
const yt =
  "<entry><title>New AI</title><yt:videoId>VZRT1rIzvOo</yt:videoId><published>" +
  date +
  "</published><media:description>https://github.com/Team/Robot</media:description></entry>";
const rss =
  "<item><title><![CDATA[News &amp; facts]]></title><link>https://openai.com/index/feature/</link><pubDate>" +
  date +
  "</pubDate><description>" +
  linkedin +
  "</description></item>";
test("only allowlisted publication links, never a destination specified by a post", () => {
  assert.equal(feedPosts(yt, "www.youtube.com")[0].url, "https://www.youtube.com/watch?v=VZRT1rIzvOo");
  assert.equal(feedPosts(rss, "openai.com")[0].title, "News & facts");
  assert.equal(feedPosts(rss.replace("openai.com/", "openai.com.bad/"), "openai.com").length, 0);
  assert.equal(socialPost(x, xm).publishedAt, "2026-12-29T15:14:30.984Z");
  assert.equal(socialPost(x + "2", xm), undefined);
  assert.deepEqual(socialPost(linkedin, li).repos, ["Team/Robot"]);
  assert.equal(socialPost(linkedin, "sign in"), undefined);
});
test("independent discovery filters, deduplicates, recovers and advances only supported primary projects", async () => {
  const calls = [];
  const fetch = async (url) => {
    calls.push(url);
    const host = new URL(url).hostname;
    if (host === "www.youtube.com") return new Response(yt);
    if (host === "openai.com") return new Response(rss);
    if (host === "www.linkedin.com") return new Response(li);
    if (host === "publish.x.com") return new Response(xm);
    if (host === "api.github.com")
      return Response.json({
        full_name: "Team/Robot",
        description: "AI robot moves by voice",
        created_at: date,
        stargazers_count: 16,
        license: { spdx_id: "MIT" },
      });
    return new Response("unavailable", { status: 503 });
  };
  const { report, rows } = await discoverChannels(now, [], fetch, [
    x,
    linkedin,
    "https://evil.invalid/demo.mp4",
  ]);
  assert.deepEqual(report.counts, { official: 1, x: 1, linkedin: 1, youtube: 1 });
  assert.ok(report.failures.official);
  assert.equal(rows.length, 1);
  assert.equal(calls.filter((u) => u.startsWith("https://api.github.com")).length, 1);
  assert.ok(!calls.some((u) => u.includes("evil.invalid")));
  assert.equal((await discoverChannels(now + 73 * 3600000, [], fetch, [x, linkedin])).report.items.length, 0);
});
test("full commit pins have stable media identity across 40- and 64-digit Git object formats", () => {
  const src = (n) => "https://github.com/OpenBMB/CPM-o-Desktop/blob/" + "a".repeat(n) + "/demo.mp4";
  for (const n of [40, 64, 41, 63, 65])
    assert.equal(intakeSchema.safeParse({ action: "check", source: src(n) }).success, [40, 64].includes(n));
  assert.equal(storyId("owner", src(40)), storyId("owner", src(64)));
});
