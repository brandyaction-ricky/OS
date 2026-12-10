import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { newRequestRoom, newRequestText } from "../lib/development-comment-telegram.ts";

// 새 개발 요청 알림 (2026-12-09 대표): 에듀만 마케팅 업무 소통방, 마이인 · OS · TIPS · 그 밖은 액션팀 업무 소통방. 처음 저장될 때 한 번만.
const read = (file) => readFileSync(new URL(`../${file}`, import.meta.url), "utf8");

test("에듀 requests go to 마케팅's room; every other project, or none, to 액션팀's", () => {
  assert.equal(newRequestRoom({ title: "브랜디에듀", brand: "브랜디에듀" }), "edu");
  assert.equal(newRequestRoom({ title: "마이인", brand: "마이인" }), "myin");
  assert.equal(newRequestRoom({ title: "브랜디액션 OS", brand: "브랜디액션" }), "myin");
  assert.equal(newRequestRoom({ title: "TIPS SaaS", brand: "" }), "myin");
  assert.equal(newRequestRoom({ title: "myin_melatonin", brand: "" }), "myin");
  assert.equal(newRequestRoom({}), "myin");
});

test("the message: kind · priority · requester, the body's first 200 characters on one line, attachments counted, the request's own link", () => {
  const url = "https://os.example/knowledge/development?request=r1";
  const text = newRequestText({ project: "브랜디에듀", title: "[커리큘럼] 학습 페이지 추가", category: "feature", priority: "high", requester: "직원A",
    body: "주차마다 필독글을 넣으려고 합니다.\n\n지금은 일차가 밀립니다.", url });
  assert.equal(text, `📝 개발 요청 · 브랜디에듀\n「[커리큘럼] 학습 페이지 추가」\n\n기능 제안 · 우선순위 높음 · 직원A\n주차마다 필독글을 넣으려고 합니다. 지금은 일차가 밀립니다.\n\nOS에서 보기: ${url}`);
  const urgent = newRequestText({ project: "마이인", title: "결제 오류", category: "bug", priority: "urgent", requester: "", body: "가".repeat(300), attachments: 1, url });
  assert.match(urgent, /^🚨 개발 요청 · 마이인\n/);
  assert.match(urgent, /\n오류 신고 · 우선순위 긴급\n/, "no requester name, no empty slot");
  assert.match(urgent, new RegExp(`\\n${"가".repeat(199)}… \\(첨부 1개\\)\\n`));
  const bare = newRequestText({ project: "", title: "질문", category: "question", priority: "low", body: "  ", url });
  assert.equal(bare, `📝 개발 요청\n「질문」\n\n사용 문의 · 우선순위 낮음\n\nOS에서 보기: ${url}`);
});

test("only a newly saved request is announced, after the answer, and a Telegram failure never fails the save", () => {
  const route = read("app/api/v1/development-requests/route.ts");
  assert.equal(route.match(/shareNewRequest\(/g)?.length, 1, "one call: the create path only — no edit, comment or status change");
  const post = route.slice(route.indexOf("export async function POST"), route.indexOf("export async function PATCH"));
  assert.match(post, /after\(\(\) => shareNewRequest\(data as OsRecord, actor\.name, new URL\(request\.url\)\.origin\)\.catch\(/);
  const server = read("lib/server/development-comment-telegram.ts");
  assert.match(server, /sendToRooms\(token, \[newRequestRoom\(project \?\? \{\}\)\], text, "new request"\)/);
  assert.match(server, /url: `\$\{origin\}\/knowledge\/development\?request=\$\{request\.id\}`/);
});
