import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("the channel canon's 제목과 표지 line reaches plan, thumbnail and retitle cards ahead of 패키징_절차", async () => {
  const canon = await readFile(new URL("../lib/server/channel-canon.ts", import.meta.url), "utf8");
  const body = /export const coverLine = \(md: string\) => \{\n([\s\S]*?)\n\};/.exec(canon)?.[1];
  assert.ok(body);
  const coverLine = new Function("md", body);
  const md = "## 4\n- **입구**　무엇\n- **제목과 표지(대표 2026-12-16)**　사람은 얼굴이 안 보이는 뒷모습. [패키징_절차](/knowledge?document=1) 대신 이 줄.\n- **한 편의 순서**　…";
  assert.equal(coverLine(md), "제목과 표지(대표 2026-12-16)　사람은 얼굴이 안 보이는 뒷모습. 패키징_절차 대신 이 줄.");
  assert.equal(coverLine("- **입구** 없음"), "");
  const jobs = await readFile(new URL("../lib/server/youtube-ai-jobs.ts", import.meta.url), "utf8");
  assert.match(jobs, /channelContext\(job\.parent_id, longform, \["plan", "thumbs", "retitle"\]\.includes\(meta\(job\)\.task\)\)/);
  assert.match(jobs, /썸네일 속 사람의 표현\(얼굴 · 뒷모습\)은 3번 채널 정본의 「제목과 표지」 줄이 \$\{packaging\}보다 앞섭니다/, "the packaging canon is named by its current title");
  const style = await readFile(new URL("../lib/youtube-process/channel-style.ts", import.meta.url), "utf8");
  assert.match(style, /cover \? `- 썸네일 속 사람의 표현/);
});
