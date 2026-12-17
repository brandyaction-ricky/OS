import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { archiveChats, archiveDocument, chatterCandidate, commentOf, formatOf, handleOf, linkKey, linkKeys, messageLinks, cardTitle, normalizeLink, platformOf, readArchive, safeComment, tagTopic, usefulFact, withArchiveChange, withMention } from "../lib/telegram-archive.ts";
import { instagramEmbed, threadsLink, threadsPicture } from "../lib/instagram-embed.ts";

// 텔레그램 아카이브 (수정 요청 2026-11-13): links dropped in the archive rooms become OS reference documents.
const read = (file) => readFileSync(new URL(`../${file}`, import.meta.url), "utf8");

test("one YouTube video is found again as a watch, Shorts or youtu.be link or with a start time, and by the key its older document has", () => {
  const forms = ["https://youtu.be/dQw4w9WgXcQ?si=abc", "https://www.youtube.com/shorts/dQw4w9WgXcQ", "https://m.youtube.com/watch?v=dQw4w9WgXcQ&t=30", "https://youtube.com/live/dQw4w9WgXcQ"];
  for (const form of forms) {
    const keys = linkKeys(normalizeLink(form));
    assert.ok(keys.includes("yt:dQw4w9WgXcQ"), form);
    assert.ok(keys.includes(linkKey("https://youtube.com/watch?v=dQw4w9WgXcQ")), form);   // what a watch-link document was tagged with
    assert.ok(keys.includes(linkKey("https://youtube.com/shorts/dQw4w9WgXcQ")), form);   // what a Shorts-link document was tagged with
  }
  assert.deepEqual(linkKeys(normalizeLink("https://instagram.com/reel/ABC123")), [linkKey("https://instagram.com/reel/ABC123")]);
  assert.deepEqual(linkKeys("https://youtube.com/watch?v=short"), [linkKey("https://youtube.com/watch?v=short")]);
});

test("the same link however it was shared is one key: tracking tails, www and youtu.be do not make a second card", () => {
  const a = normalizeLink("https://www.instagram.com/reel/ABC123/?igsh=xyz&img_index=2");
  const b = normalizeLink("https://instagram.com/reel/ABC123");
  assert.equal(a, b);
  assert.equal(linkKey(a), linkKey(b));
  assert.equal(normalizeLink("https://youtu.be/dQw4w9WgXcQ?si=abc"), normalizeLink("https://www.youtube.com/watch?v=dQw4w9WgXcQ&feature=share"));
  assert.notEqual(normalizeLink("https://youtube.com/shorts/aaa111"), normalizeLink("https://youtube.com/watch?v=aaa111"));
  assert.deepEqual(messageLinks("후킹 좋음 https://youtu.be/x1, 그리고 (https://threads.net/@a/post/1)."), ["https://youtu.be/x1", "https://threads.net/@a/post/1"]);
});

test("형식 comes from the kind of link, not the room it was posted in", () => {
  assert.equal(formatOf("https://instagram.com/reel/AB"), "숏폼");
  assert.equal(formatOf("https://youtube.com/shorts/AB"), "숏폼");
  assert.equal(formatOf("https://tiktok.com/@a/video/1"), "숏폼");
  assert.equal(formatOf("https://youtube.com/watch?v=AB"), "롱폼");
  assert.equal(formatOf("https://youtu.be/AB?si=x"), "롱폼");
  assert.equal(formatOf("https://youtube.com/@channel"), "채널");
  assert.equal(formatOf("https://instagram.com/p/AB"), "게시물");
  assert.equal(formatOf("https://threads.net/@a/post/1"), "스레드");
  assert.equal(formatOf("https://example.com/tool"), "툴·기타");
  assert.equal(formatOf(null), "썸네일");
  assert.equal(platformOf("https://m.youtube.com/watch?v=1"), "YouTube");
});

test("a first-word tag names the folder; account details never reach a document", () => {
  assert.equal(tagTopic("#후킹 첫 3초 좋음"), "후킹·대본 구조");
  assert.equal(tagTopic("#AI툴 자동 편집"), "AI 툴·자동화");
  assert.equal(tagTopic("후킹 #썸네일"), null);
  assert.equal(safeComment("이 툴 아이디: team01 비번: 1234"), "(계정 정보 제외)");
  assert.equal(safeComment("id/pw 공유드려요"), "(계정 정보 제외)");
  assert.equal(safeComment("편집 템포 참고"), "편집 템포 참고");
  assert.equal(commentOf("후킹 좋음 https://youtu.be/x1", ["https://youtu.be/x1"]), "후킹 좋음");
  assert.deepEqual([...archiveChats("-1001, -22 ,abc,")], ["-1001", "-22"]);
});

test("a card carries who, where, when and what; the same link again is one 추가 언급 per message", () => {
  const first = { at: "2026-11-16T01:02:03.000Z", room: "인스타 아카이빙", who: "직원A", comment: "후킹 좋음", receipt: "telegram:-1:10" };
  const { title, content } = archiveDocument({ link: "https://instagram.com/reel/AB", platform: "Instagram", format: "숏폼", topic: "후킹·대본 구조", title: "",
    channel: "", thumbnail: "", views: null, likes: null, image: "", first });
  assert.equal(title, "후킹 좋음");
  for (const field of ["source: telegram", "링크: https://instagram.com/reel/AB", "플랫폼: Instagram", "형식: 숏폼", "주제: 후킹·대본 구조", "방: 인스타 아카이빙", "올린 사람: 직원A", "상태: 새로 들어옴"])
    assert.ok(content.includes(field), field);
  const again = withMention(content, { ...first, room: "썸네일 아카이빙", who: "직원B", comment: "썸네일도", receipt: "telegram:-2:11" });
  assert.match(again, /^추가 언급: 1$/m);
  assert.match(again, /썸네일 아카이빙 · 직원B — 썸네일도 \(telegram:-2:11\)/);
  assert.equal(withMention(again, { ...first, receipt: "telegram:-2:11" }), null, "Telegram sending the same message twice adds nothing");
  assert.match(withMention(again, { ...first, receipt: "telegram:-3:12" }), /^추가 언급: 2$/m);
});

test("the webhook keeps archive-room messages before its usual filter, and only for the rooms named in the environment", () => {
  const hook = read("app/api/v1/telegram/webhook/route.ts");
  const at = hook.indexOf("archiveChats(process.env.TELEGRAM_ARCHIVE_CHAT_IDS).has(String(message.chat.id))");
  assert.ok(at > 0 && at < hook.indexOf("if (!message?.from || !shouldRespond(message)) return NextResponse.json({ ok: true, ignored: true });"));
  assert.ok(hook.indexOf("INVALID_WEBHOOK_SECRET") < at, "the secret is checked first");
  const server = read("lib/server/telegram-archive.ts");
  assert.match(server, /setMessageReaction/);
  assert.match(server, /status: "team", source: "telegram"/);
  assert.match(server, /model: CLAUDE_FAST_MODEL/);
});

test("a login wall's 「Instagram」 title and logo are left out; the account name and a clean link stay (first real card, 11-16)", () => {
  assert.equal(usefulFact("Instagram", "title", "Instagram"), "");
  assert.equal(usefulFact("Instagram", "title", "Login • Instagram"), "");
  assert.equal(usefulFact("Instagram", "title", "한결 툰 (@demo)"), "한결 툰 (@demo)");
  assert.equal(usefulFact("Instagram", "thumbnail", "https://static.cdninstagram.com/rsrc.php/v4/yD/r/logo.png"), "");
  assert.equal(handleOf("https://instagram.com/demo.account"), "@demo.account");
  assert.equal(handleOf("https://instagram.com/reel/AB"), "");
  assert.equal(normalizeLink("https://instagram.com/demo.account?xtok=abc"), "https://instagram.com/demo.account");
});

test("the archive screen reads a card back from its header, and a 상태 or 주제 change is written down with who made it", () => {
  const first = { at: "2026-11-16T01:02:03.000Z", room: "인스타 아카이빙", who: "직원A", comment: "첫 줄\n둘째 줄", receipt: "telegram:-1:10" };
  const { content } = archiveDocument({ link: "https://instagram.com/reel/AB", platform: "Instagram", format: "숏폼", topic: "미분류", title: "", channel: "",
    thumbnail: "", views: null, likes: null, image: "", first });
  const card = readArchive(withMention(content, { ...first, receipt: "telegram:-2:11" }));
  assert.equal(card.link, "https://instagram.com/reel/AB");
  assert.equal(card.who, "직원A");
  assert.equal(card.mentions, 1);
  assert.equal(card.note, "첫 줄\n둘째 줄");
  assert.equal(card.state, "새로 들어옴");
  const moved = withArchiveChange(content, { state: "주제 후보", topic: "콘텐츠 주제 소재" }, "직원B", "2026-11-16T09:00:00.000Z");
  assert.equal(readArchive(moved).topic, "콘텐츠 주제 소재");
  assert.equal(readArchive(moved).state, "주제 후보");
  assert.match(moved, /## 바꾼 기록\n- 2026-11-16 09:00 · 직원B · 상태 → 주제 후보 · 주제 → 콘텐츠 주제 소재/);
  // Older documents written another way (keys without spaces) read the same.
  assert.equal(readArchive("---\n올린사람: 직원C\n주제: 썸네일·제목\n---\n").who, "직원C");
});

test("the archive is read with the member's own access, and a change is refused when the card moved on", () => {
  const server = read("lib/server/content-archive.ts");
  assert.match(server, /actor\.supabase\.from\("os_documents"\)\.select\("id,title,folder,content_md,current_version,created_at,updated_at"\)/);
  const change = server.slice(server.indexOf("export async function changeArchive"));
  assert.ok(change.indexOf("actor.supabase") < change.indexOf("createServiceSupabase()"), "the member must be able to read the card before the server writes it");
  assert.match(change, /\.eq\("current_version", input\.version\)/);
  assert.match(read("app/api/v1/content/archive/route.ts"), /authenticateRequest\(request\)/);
});

test("3단계: a card goes on — a YouTube video into 담아 둔 영상 once, a reel or TikTok into a 숏폼 · 광고 start, any link into 스레드 글감", () => {
  const server = read("lib/server/content-archive.ts");
  const keep = server.slice(server.indexOf("export async function keepArchiveVideo"), server.indexOf("/** 상태 or 주제"));
  assert.match(keep, /parseYoutubeRef\(card\.link\)/);
  assert.match(keep, /\.eq\("metadata->>youtubeId", ref\.videoId\)/, "the same video is kept once");
  assert.match(keep, /studioKind: "outlier", discoverySource: "keyword"/, "the record 담아 둔 영상 lists");
  assert.match(keep, /state: "주제 후보"/);
  assert.match(read("components/topic-hub.tsx"), /initialLink=\{params\.get\("link"\) \?\? ""\}/);
  assert.match(read("lib/threads-reference.ts"), /platform: z\.enum\(\["threads", "substack", "instagram", "youtube", "tiktok", "other"\]\)/, "레퍼런스 수집 takes the archive's platforms");
  const screen = read("components/youtube-process-archive.tsx");
  assert.match(screen, /\/api\/v1\/content\/automation\/topics/);
  assert.match(screen, /platform=\$\{way\}&link=\$\{encodeURIComponent\(card\.link\)\}/);
});

test("회의 안건으로: a card is one line at the end of a chosen upcoming meeting's 안건, written through the meeting's own command", () => {
  const server = read("lib/server/content-archive.ts");
  const add = server.slice(server.indexOf("export async function addArchiveToMeeting"), server.indexOf("/** 상태 or 주제"));
  assert.match(add, /rpc\("os_team_command", \{ p: \{ action: "meeting\.save", id: meeting\.id, expectedVersion: meeting\.version, agenda: next \} \}\)/,
    "the database's own rule decides who may change a meeting (attendees · admin, not a finished one)");
  assert.match(add, /agenda\.includes\(card\.link\)/, "a card already on the 안건 is not added twice");
  assert.match(server, /\.in\("status", \["planned", "active"\]\)/, "only meetings not held yet are offered");
});

test("썸네일 참고로: a YouTube video card joins a 기획안's 참고 영상 (what the 썸네일 후보 AI reads) through the 기획안's own save", () => {
  const server = read("lib/server/content-archive.ts");
  const add = server.slice(server.indexOf("export async function addArchiveToPlan"), server.indexOf("/** 상태 or 주제"));
  assert.match(add, /saveYoutubeStage\(actor, project\.id, "plan", \{ expectedVersion: plan\.version,/, "who may edit, 컨펌 대기 and the version are the 기획안's own rules");
  assert.match(add, /\.some\(\(row\) => sameRef\(row, ref\)\)\) return \{ projectId: project\.id, added: false \}/, "a video already there is not added twice");
  assert.match(server, /filter\(\(project\) => project\.yp\.stage === "draft" && \["live", "anim"\]\.includes\(project\.yp\.topic\.type \?\? ""\)\)/,
    "only 롱폼 videos still in 기획안 are offered");
  assert.match(read("lib/server/youtube-thumbs.ts"), /references: refsWithThumbs\(\[\.\.\.project\.yp\.topic\.refs, \.\.\.plan\.data\.extraRefs\]\)/, "the 썸네일 후보 job reads 참고 영상");
  // the temporary collection kept no picture: a YouTube card shows the video's own thumbnail
  assert.match(server, /thumbnail: videoId \? `https:\/\/i\.ytimg\.com\/vi\/\$\{videoId\}\/hqdefault\.jpg` : card\.thumbnail/);
});

test("cards the temporary collection wrote read like the room hook's: link-derived 플랫폼 · 형식, 「-」 is no link, the 「## 코멘트」 note", () => {
  const legacy = (header, comment) => `---\ndate: 2026-11-13\ntype: 텔레그램 아카이브\n방: 방A\n올린사람: 직원A\n${header}\n상태: 새로 들어옴\n---\n\n# 제목\n\n## 코멘트\n${comment}\n\n## 링크\n- x\n\n## 출처\n- 메시지\n`;
  const reel = readArchive(legacy("플랫폼: instagram\n분류: 영상\n링크: https://www.instagram.com/reel/AB1/", "첫 줄\n둘째 줄"));
  assert.deepEqual([reel.platform, reel.format, reel.link, reel.note, reel.at, reel.who], ["Instagram", "숏폼", "https://www.instagram.com/reel/AB1/", "첫 줄\n둘째 줄", "2026-11-13", "직원A"]);
  const image = readArchive(legacy("플랫폼: 이미지\n분류: 이미지\n링크: -", "(코멘트 없음)"));
  assert.deepEqual([image.platform, image.format, image.link, image.note], ["이미지", "이미지", "", ""]);
  const own = archiveDocument({ link: "https://youtube.com/watch?v=AB", platform: "YouTube", format: "롱폼", topic: "미분류", title: "t", channel: "", thumbnail: "",
    views: null, likes: null, image: "", first: { at: "2026-11-16T01:00:00Z", room: "방A", who: "직원A", comment: "메모", receipt: "telegram:-1:1" } });
  assert.deepEqual([readArchive(own.content).note, readArchive(own.content).format], ["메모", "롱폼"]);
  assert.equal(cardTitle("[레퍼런스] instagram.com/reel/AB1"), "instagram.com/reel/AB1");
  assert.match(read("lib/server/content-archive.ts"), /title: cardTitle\(doc\.title\)/);
  // 주제 = the folder the card sits in, not only its header line (most temporary-collection cards have none)
  assert.match(read("lib/server/content-archive.ts"), /topic: topicOf\(folderTopic, card\.topic\)/);
});

test("새로 만들기: a page typed on the screen is kept like a room's card, and the same link stays one card", () => {
  const { content, title } = archiveDocument({ link: "https://youtube.com/watch?v=AB", platform: "YouTube", format: "롱폼", topic: "후킹·대본 구조", title: "도입 30초 구조",
    channel: "", thumbnail: "", views: null, likes: null, image: "", first: { at: "2026-12-08T01:00:00.000Z", room: "직접 작성", who: "직원A", comment: "첫 줄\n\n둘째 문단", receipt: "archive:x" } }, "archive");
  assert.equal(title, "도입 30초 구조");
  assert.match(content, /^source: archive$/m);
  const card = readArchive(content);
  assert.equal(card.note, "첫 줄\n\n둘째 문단");
  assert.equal(card.room, "직접 작성");
  assert.equal(card.topic, "후킹·대본 구조");
  assert.match(content, /^- 2026-12-08 01:00 · 직접 작성 · 직원A \(archive:x\)$/m, "the body is not written twice");
  const server = read("lib/server/content-archive.ts");
  assert.match(server, /source: "archive"/);
  assert.match(server, /ARCHIVE_PAGE_SAME_LINK/);
  assert.match(read("lib/server/telegram-archive.ts"), /\.in\("source", \[\.\.\.ARCHIVE_SOURCES\]\)/, "a room's link finds a typed page too");
});

test("an Instagram link with no picture shows Instagram's own embed: a post or reel's cover, an account's grid", () => {
  assert.deepEqual(instagramEmbed("https://instagram.com/reel/DfuEIP6zSHz/?fqnt=x"), { src: "https://www.instagram.com/reel/DfuEIP6zSHz/embed/", kind: "post" });
  assert.deepEqual(instagramEmbed("https://www.instagram.com/reels/DfuEIP6zSHz"), { src: "https://www.instagram.com/reel/DfuEIP6zSHz/embed/", kind: "post" });
  assert.deepEqual(instagramEmbed("https://instagram.com/p/DgFEyyylN_p/?cnvx=1"), { src: "https://www.instagram.com/p/DgFEyyylN_p/embed/", kind: "post" });
  assert.deepEqual(instagramEmbed("https://instagram.com/tani.toon_?xtok=1"), { src: "https://www.instagram.com/tani.toon_/embed/", kind: "profile" });
  for (const none of ["https://instagram.com/", "https://instagram.com/stories/a/1", "https://instagram.com/explore", "https://youtube.com/watch?v=1", "https://instagram.com/p/", "not a link"]) assert.equal(instagramEmbed(none), null, none);
  const screen = read("components/youtube-process-archive.tsx");
  assert.match(screen, /instagramEmbed\(card\.link\)/);
  assert.match(screen, /pointer-events:none|tabIndex=\{-1\}/);
});

test("Threads links show the post's picture through our redirect; anything else is never fetched", () => {
  for (const ok of ["https://www.threads.com/share/BAei8h6zvF", "https://www.threads.com/share/BAb5EUCuml/", "https://www.threads.com/@eddiemoon0720/post/DXmMlNlEzWG",
    "https://www.threads.net/@jejumango_house", "https://threads.com/@a.b_c"]) assert.equal(threadsLink(ok), true, ok);
  for (const no of ["http://www.threads.com/share/BAei8h6zvF", "https://evil.com/@a", "https://www.threads.com.evil.com/@a", "https://www.threads.com/search?q=x",
    "https://www.threads.com/@a/post/X/../../x", "https://127.0.0.1/@a", "not a url", ""]) assert.equal(threadsLink(no), false, no);
  assert.equal(threadsPicture("https://www.threads.com/share/BAei8h6zvF"), "/api/v1/content/archive/picture?url=https%3A%2F%2Fwww.threads.com%2Fshare%2FBAei8h6zvF");
  assert.equal(threadsPicture("https://www.instagram.com/p/abcde"), null);
  const route = read("app/api/v1/content/archive/picture/route.ts");
  assert.match(route, /if \(!threadsLink\(url\)\) return NONE\(\);/);
  assert.match(route, /\(cdninstagram\\\.com\|fbcdn\\\.net\)/);
  assert.match(route, /threads\\\.\(com\|net\)\\\//, "a redirect away from Threads is not read");
  const screen = read("components/youtube-process-archive.tsx");
  assert.match(screen, /threadsPicture\(card\.link\)/);
  assert.match(screen, /onError=\{\(event\) => \{ event\.currentTarget\.hidden = true; \}\}/);
});

test("잡담 사진 (2026-12-09): only an untagged photo outside the 썸네일 room is asked; a 잡담 one starts 보관 and the screen hides 보관 until chosen", () => {
  assert.equal(chatterCandidate({ link: null, room: "AI방", comment: "근데 여기 따봉 왜주는거에요" }), true);
  assert.equal(chatterCandidate({ link: null, room: "인스타 아카이빙", comment: "" }), true);
  assert.equal(chatterCandidate({ link: null, room: "썸네일 아카이빙", comment: "이거 왜 이래요?" }), false, "the 썸네일 room's photos stay as they are");
  assert.equal(chatterCandidate({ link: "https://instagram.com/reel/AB", room: "AI방", comment: "심심해서 가봄" }), false, "links stay as they are");
  assert.equal(chatterCandidate({ link: null, room: "AI방", comment: "#AI툴 대시보드" }), false, "a tagged photo stays as it is");
  const first = { at: "2026-12-09T01:02:03.000Z", room: "AI방", who: "직원A", comment: "저도 심심해서 가봄", receipt: "telegram:-1:20" };
  const base = { link: null, platform: "텔레그램 이미지", format: "썸네일", topic: "미분류", title: "", channel: "", thumbnail: "", views: null, likes: null, image: "", first };
  assert.equal(readArchive(archiveDocument({ ...base, chatter: true }).content).state, "보관");
  assert.equal(readArchive(archiveDocument(base).content).state, "새로 들어옴");
  const server = read("lib/server/telegram-archive.ts");
  assert.match(server, /chatterCandidate\(\{ link, room: mention\.room, comment: text \}\)/, "asked in the same topic call, no second AI call");
  assert.match(server, /answer\.kind === "잡담"/, "애매 keeps the card in view");
  assert.match(server, /maxTokens: 1_000,/, "100 tokens cut every Haiku answer short (12-07~12-10 all 미분류)");
  const screen = read("components/youtube-process-archive.tsx");
  assert.match(screen, /pick\.state === HIDDEN \? cards : cards\.filter\(\(card\) => card\.state !== HIDDEN\)/);
  const sweep = read("lib/server/content-archive.ts");
  assert.match(sweep, /actor\.role !== "admin"/);
  assert.match(sweep, /!\/\^## 바꾼 기록\$\/m\.test\(content\)/, "a card a person changed is never touched");
});
