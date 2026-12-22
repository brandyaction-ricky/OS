import assert from "node:assert/strict";
import crypto from "node:crypto";
import { readFile } from "node:fs/promises";
import { runInNewContext } from "node:vm";
import test from "node:test";
import ts from "typescript";
import * as zod from "zod";
import * as scriptCheck from "../lib/youtube-script-check.ts";
import * as narration from "../lib/youtube-narration-document.ts";
import * as project from "../lib/youtube-process/project.ts";
import * as confirm from "../lib/youtube-process/confirm.ts";
import * as sources from "../lib/youtube-process/sources.ts";
import * as direction from "../lib/youtube-process/direction.ts";
import * as stages from "../lib/youtube-process/stages.ts";
import * as seoColumn from "../lib/seo-column.ts";
import * as short from "../lib/youtube-process/short.ts";
import * as refGate from "../lib/youtube-process/ref-gate.ts";

// SEO 칼럼 by the staff AI (owner request 2026-10-25): opens after the 최종 검토 OK, stores only checked HTML, and never overwrites a column a person edited.
class ApiError extends Error { constructor(status, code, message) { super(message); this.status = status; this.code = code; } }
const source = await readFile(new URL("../lib/server/youtube-process-ai.ts", import.meta.url), "utf8");
const compiled = { exports: {} };
let written = null;
const assertColumnOpen = (row) => {
  if (row.yp.topic.type === "short") throw new ApiError(409, "STAGE_LOCKED", "숏폼에는 SEO 칼럼이 없어요.");
  if (!["upload", "shorts", "done"].includes(row.yp.stage)) throw new ApiError(409, "STAGE_LOCKED", "최종 검토 컨펌 OK 뒤에 SEO 칼럼을 만들 수 있어요.");
};
const modules = { "node:crypto": crypto, zod, "@/lib/http": { ApiError }, "@/lib/youtube-script-check": scriptCheck, "@/lib/youtube-narration-document": narration,
  "@/lib/youtube-process/project": project, "@/lib/youtube-process/stages": stages, "@/lib/youtube-process/sources": sources, "@/lib/youtube-process/direction": direction, "@/lib/youtube-process/confirm": confirm, "@/lib/seo-column": seoColumn, "@/lib/youtube-process/ref-gate": refGate, "@/lib/youtube-process/short": short,
  "./content-generation": { procedureRefs: async () => [{ id: "93da68b1", title: "SEO 칼럼 만드는 절차 (정본)" }] },
  "./youtube-process-stages": { assertColumnOpen, writeStage: async (_supabase, _actor, _team, _project, kind, current, data) => { written = { kind, current, data }; return { id: "col", version: current.version + 1 }; } } };
runInNewContext(ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText,
  { module: compiled, exports: compiled.exports, require: (name) => modules[name], URL });
const ai = compiled.exports;
const plain = (value) => JSON.parse(JSON.stringify(value));

const prompt = `Editorial flat vector illustration of a notebook on a wide desk with soft daylight and a young Korean professional thinking. Centered composition, wide shot, generous negative space at top. Minimalist palette of deep navy (#0D1531) and vivid blue (#2735C8) on a light off-white background (#F7F8FF). Calm, professional mood, soft even lighting. 16:9 aspect ratio. No text, no words, no logos.`;
const column = (title = "사업계획서의 순서", slug = "business-plan-order") => `<!DOCTYPE html><html lang="ko"><head><title>${title}</title><meta name="description" content="${"처음 사업계획서를 쓸 때는 양식보다 순서가 먼저입니다. ".repeat(3)}">
<meta name="keywords" content="사업계획서, 순서, 창업, 문제 정의, 고객"><meta name="slug" content="${slug}"></head><body><article class="ba-article"><h1>${title}</h1>
<figure class="ph hero" data-slot="hero" data-prompt="${prompt}"><figcaption>[대표 이미지] 노트</figcaption></figure>
<div class="tldr"><b>3줄 요약</b><ul><li>a</li><li>b</li><li>c</li></ul></div><p class="lead">도입</p>
<h2>하나</h2><p>.</p><h2>둘</h2><p>.</p><h2>셋</h2><p>.</p><h2>넷</h2><p>.</p>
<figure class="ph" data-slot="1" data-prompt="${prompt}"><figcaption>[이미지] 하나</figcaption></figure><figure class="ph" data-slot="2" data-prompt="${prompt}"><figcaption>[이미지] 둘</figcaption></figure>
<figure class="ph video" data-slot="video"><figcaption>[영상] 이 롱폼</figcaption></figure>
<div class="takeaways"><div class="t">핵심 정리</div><ul><li>a</li><li>b</li><li>c</li></ul></div>
<section class="faq"><h2>자주 묻는 질문</h2><dl><dt>q1</dt><dd>a1</dd><dt>q2</dt><dd>a2</dd><dt>q3</dt><dd>a3</dd></dl></section></article></body></html>`;
const now = "2026-10-25T00:00:00Z";
const record = (id, extra) => ({ id, version: 1, archived_at: null, created_at: now, owner_id: "owner", metadata: {}, ...extra });
const state = (stage, columnData, kind = "anim") => ({
  source: record("project", { title: "사업계획서", team: "콘텐츠", metadata: { workflow: "youtube_v1", yp: { ...project.newProjectMeta({ type: kind, target: "1인 창업 준비자", note: "", refs: [] }, now).yp, stage } } }),
  records: [
    record("outline", { record_type: "content_script", metadata: { scriptKind: "yp_outline", yp: { ...stages.emptyStage("outline", kind), script: "## 오프닝\n\n처음 사업계획서를 쓸 때 막히는 이유는 순서입니다.\n" } } }),
    record("upload", { record_type: "content_package", metadata: { packageKind: "yp_upload", yp: { ...stages.emptyStage("upload", kind), run: { at: now, by: "리키", status: "done", videoUrl: "https://www.youtube.com/watch?v=dQw4w9WgXcQ" } } } }),
    ...(columnData ? [record("column", { record_type: "content_package", metadata: { packageKind: "yp_column", yp: columnData } })] : []),
  ],
});
const supabase = { from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: { display_name: "리키" } }) }) }) }) };
const author = { model: "claude-opus-5-5", jobId: "job", name: "키 이름" };

test("the column opens after the 최종 검토 OK, for longform only, and needs the 원고", () => {
  assert.throws(() => ai.assertV1ColumnInputs(state("review")), (error) => error.status === 409);
  assert.throws(() => ai.assertV1ColumnInputs(state("upload", null, "short")), (error) => error.status === 409);
  assert.doesNotThrow(() => ai.assertV1ColumnInputs(state("shorts")));
  // The key moves with the uploaded video, so a job written before the upload is closed.
  const after = state("shorts"); after.records[1].metadata.yp.run.videoUrl = "https://www.youtube.com/watch?v=aaaaaaaaaaa";
  assert.notEqual(ai.v1ColumnInputKey(state("shorts")), ai.v1ColumnInputKey(after));
});

test("the job card points at the 정본 by doc_id, carries the class contract, the count and the 원고 as data", async () => {
  const card = await ai.v1ColumnCard({}, state("shorts"), 90, 3);
  assert.match(card, /SEO 칼럼 만드는 절차 \(정본\) \(doc_id: 93da68b1\)/);
  assert.match(card, /SEO 칼럼 3편/);
  assert.match(card, /서로 다른 검색 질문/);
  assert.match(card, /class="ba-article"/);
  assert.match(card, /처음 사업계획서를 쓸 때 막히는 이유는 순서입니다/);
  assert.match(card, /"videoUrl": "https:\/\/www\.youtube\.com\/watch\?v=dQw4w9WgXcQ"/);
});

test("columns come as many as asked, each checked; untouched AI columns are replaced, edited or pasted ones stay", async () => {
  await assert.rejects(ai.saveV1Column(supabase, "owner", state("shorts"), { columns: [{ html: "<p>짧음</p>" }] }, author), (error) => error.status === 422 && /칼럼 1:/.test(error.message));
  await assert.rejects(ai.saveV1Column(supabase, "owner", state("shorts"), { columns: [{ html: column().replace("</article>", "<script>x()</script></article>") }] }, author), (error) => error.status === 422);
  await assert.rejects(ai.saveV1Column(supabase, "owner", state("shorts"), { columns: [{ html: column() }] }, author, 2), (error) => /2편이에요/.test(error.message));
  await assert.rejects(ai.saveV1Column(supabase, "owner", state("shorts"), { columns: [{ html: column() }, { html: column("다른 제목") }] }, author, 2), (error) => /slug/.test(error.message));

  const first = await ai.saveV1Column(supabase, "owner", state("shorts"), { columns: [{ html: "```html\n" + column() + "\n```" }, { html: column("다른 질문", "plan-first-line") }] }, author, 2);
  assert.deepEqual(plain(first), { columns: 2, kept: 0, photos: 0 });
  assert.equal(written.kind, "column");
  assert.equal(written.data.items.length, 2);
  assert.ok(written.data.items[0].html.startsWith("<!DOCTYPE html>"));
  assert.equal(written.data.items[0].ai.by, "리키");
  assert.equal(written.data.items[0].ai.html, written.data.items[0].html);

  // One edited by a person and one pasted stay; the untouched AI column gives way to the new one.
  const [a, b] = written.data.items;
  const edited = { ...a, html: a.html.replace("<p class=\"lead\">도입</p>", "<p class=\"lead\">사람이 고친 도입</p>") };
  const pasted = { id: "pasted", html: column("붙여 넣은 칼럼", "pasted"), fills: {}, ai: null };
  const again = await ai.saveV1Column(supabase, "owner", state("shorts", { items: [edited, b, pasted] }), { columns: [{ html: column("새 칼럼", "new-angle") }] }, author, 1);
  assert.deepEqual(plain(again), { columns: 1, kept: 2, photos: 0 });
  assert.deepEqual(plain(written.data.items.map(item => seoColumn.columnMeta(item.html).title)), ["사업계획서의 순서", "붙여 넣은 칼럼", "새 칼럼"]);
  assert.match(written.data.items[0].html, /사람이 고친 도입/);
});

// 칼럼 롱폼 재료 (직원 요청 11-19): the card lists the longform's photos and diagrams; a place marked data-from gets that photo.
test("longform photos and diagrams go on the card; a data-from place is filled with that photo, an unknown one is refused", async () => {
  const materials = { photos: { "team_meeting.jpg": { at: "회의 시간에", credit: "", url: "https://images.unsplash.com/photo-1?ixid=x" },
    "old_desk.jpg": { at: "책상 앞에서", credit: "사진 Wikimedia · CC BY-SA 4.0", url: "https://upload.wikimedia.org/a/b.jpg" } },
    diagrams: [{ scene: 4, type: "lib_numbered", at: "세 가지로", words: "나눠 적기 · 묻기 · 먼저 담기" }] };
  const card = await ai.v1ColumnCard({}, state("shorts"), 90, 1, materials);
  assert.match(card, /"file": "team_meeting\.jpg"/);
  assert.match(card, /"credit": "사진 Wikimedia · CC BY-SA 4\.0"/);
  assert.match(card, /나눠 적기 · 묻기 · 먼저 담기/);
  assert.match(card, /사진 2장 · 도식 1개/);

  const fromPhoto = column().replace(`data-slot="1" data-prompt="${prompt}"`, 'data-slot="1" data-from="team_meeting.jpg"');
  const saved = await ai.saveV1Column(supabase, "owner", state("shorts"), { columns: [{ html: fromPhoto }] }, author, 1, materials);
  assert.equal(saved.photos, 1);
  const fill = written.data.items.at(-1).fills["1"];
  assert.equal(fill.name, "team_meeting.jpg");
  assert.match(fill.url, /^https:\/\/images\.unsplash\.com\/photo-1\?ixid=x&w=1600&q=80&fit=max&auto=format$/);
  await assert.rejects(ai.saveV1Column(supabase, "owner", state("shorts"), { columns: [{ html: fromPhoto.replace("team_meeting.jpg", "nope.jpg") }] }, author, 1, materials),
    (error) => /롱폼 재료 사진/.test(error.message));
  // A photo whose license asks for credit carries it in its caption.
  const credited = column().replace(`data-slot="1" data-prompt="${prompt}"`, 'data-slot="1" data-from="old_desk.jpg"');
  await assert.rejects(ai.saveV1Column(supabase, "owner", state("shorts"), { columns: [{ html: credited }] }, author, 1, materials), (error) => /사진 출처/.test(error.message));
  await ai.saveV1Column(supabase, "owner", state("shorts"), { columns: [{ html: credited.replace("[이미지] 하나", "[이미지] 하나 · 사진 Wikimedia · CC BY-SA 4.0") }] }, author, 1, materials);
});

// 쇼츠 대본 by the staff AI (숏폼 정본 모드 A): up to four parts in play order, at most 60 seconds, exactly the count asked for.
test("shorts scripts keep their parts, stop at 60 seconds and come as many as asked", async () => {
  let rows = null;
  const insert = { from: () => ({ insert: async (value) => { rows = value; return { error: null }; } }) };
  const clip = { title: "열심히의 함정", hook: "차이는 딱 하나예요", segments: [{ start: 330, end: 336 }, { start: 130, end: 190 }], kind: "BUT 모먼트", reason: "이유", description: "설명\n#창업 #사업계획서" };
  await assert.rejects(ai.saveV1Shorts(insert, "owner", state("shorts"), { clips: [clip] }, author), (error) => error.status === 422 && /60초/.test(error.message));
  const ok = { ...clip, segments: [{ start: 330, end: 336 }, { start: 130, end: 170 }] };
  await assert.rejects(ai.saveV1Shorts(insert, "owner", state("shorts"), { clips: [ok] }, author, 3), (error) => /3편이에요/.test(error.message));
  await ai.saveV1Shorts(insert, "owner", state("shorts"), { clips: [ok] }, author, 1);
  assert.deepEqual(plain(rows[0].metadata.segments), [{ start: 330, end: 336 }, { start: 130, end: 170 }]);
  assert.equal(rows[0].metadata.start, 330);
  assert.equal(rows[0].metadata.kind, "BUT 모먼트");
  assert.equal(rows[0].metadata.desc, "설명\n#창업 #사업계획서");
  // An answer made before 2026-10-25 (one start · end, no description) still passes as one part.
  await ai.saveV1Shorts(insert, "owner", state("shorts"), { clips: [{ title: "쇼츠", hook: "첫 문장", start: 10, end: 40, reason: "" }] }, author);
  assert.deepEqual(plain(rows[0].metadata.segments), [{ start: 10, end: 40 }]);
  assert.equal(rows[0].metadata.desc, "");
});

test("an empty hero place takes final thumbnail A, on the screen and on MYIN (where it is also the cover)", async () => {
  const server = await readFile("lib/server/youtube-process-stages.ts", "utf8");
  const send = server.slice(server.indexOf("export async function columnToMyin"), server.indexOf("export function assertColumnOpen"));
  assert.match(send, /const thumb = stages\.make\.data\.thumbs\?\.A;\n\s+if \(!fills\.hero && thumb\?\.path\)/);
  assert.match(send, /images\.push\(\{ key: "img-hero", mime: "image\/jpeg"/);
  assert.ok(send.indexOf('key: "img-hero"') < send.indexOf('coverKey: "img-hero"'), "the thumbnail is in images before the cover is chosen");
  const screen = await readFile("components/youtube-process-column.tsx", "utf8");
  assert.match(screen, /if \(!out\.hero && heroPath && images\[heroPath\]\) out\.hero = \{ src: images\[heroPath\], caption: "" \};/);
  assert.match(screen, /const heroPath = fills\.hero \? "" : thumbPath;/);
});
