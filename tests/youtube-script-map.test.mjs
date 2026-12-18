import assert from "node:assert/strict";
import test from "node:test";

test("단계 줄 지도는 제목 앞에 [지도] 같은 꼬리표가 붙어도 찾는다", async () => {
  const { readFile } = await import("node:fs/promises");
  const canon = await readFile(new URL("../lib/server/youtube-script-canon.ts", import.meta.url), "utf8");
  assert.match(canon, /like\("title", `%\$\{title\}%`\)/);
  assert.match(canon, /scriptStepsText = \(\) => docText\("원고 쓰는 순서", true\)/);
});
