// Read first-party material as data only. Never execute code from a release.
const namePattern = /^[a-z0-9][\w.-]*\/[a-z0-9][\w.-]*$/i;
const ai =
  /\b(ai|agents?|llm|gpt|chatgpt|codex|openai|gemini|claude|computer.use|generative|multimodal|text.to.video)\b/i;
const excluded =
  /\b(jailbreak|bypass|exploit|malware|uncensored|nsfw|scraper|hacking|crypto|phishing|piracy|torrent|porn|adult|lofi|music|songs?|lyrics|anime|gameplay|crack|unlocker|bugbounty|flashloan|surveillance|deepfake|voice.clon\w*)\b/i;
export async function readPublic(url, limit, get = fetch, channel = false) {
  const u = new URL(url);
  if (
    u.protocol !== "https:" ||
    u.username ||
    u.password ||
    u.port ||
    !(
      channel
        ? [
            "openai.com",
            "blog.google",
            "huggingface.co",
            "www.youtube.com",
            "publish.x.com",
            "www.linkedin.com",
            "www.advanceintelligence.ai",
            "hn.algolia.com",
          ]
        : ["api.github.com", "raw.githubusercontent.com"]
    ).includes(u.hostname)
  )
    throw Error("host");
  const r = await get(url, {
    redirect: "error",
    signal: AbortSignal.timeout(channel ? 11000 : limit > 4194304 ? 180000 : 35000),
    headers: { "User-Agent": "Kkachi-Editorial-Collector/1.0" },
  });
  if (!r.ok || !r.body || Number(r.headers.get("content-length")) > limit) {
    await r.body?.cancel();
    if (r.ok) throw Error("size");
    throw Error(r.status === 403 || r.status === 429 ? "rate" : "source");
  }
  let size = 0;
  const parts = [];
  for await (const b of r.body) {
    size += b.byteLength;
    if (size > limit) throw Error("size");
    parts.push(b);
  }
  if (!size) throw Error("empty");
  return Buffer.concat(parts);
}
const api = async (path, get) =>
  JSON.parse(String(await readPublic("https://api.github.com" + path, 4194304, get)));
export const isRecent = (s, now) =>
  Number.isFinite(Date.parse(s)) && Date.parse(s) <= now && now - Date.parse(s) <= 72 * 3600000;
function kind(text) {
  if (/agent|automation|computer.use|\bmcp\b|agentic/i.test(text)) return "agent";
  if (/generative|video|image|design|speech|3d/i.test(text)) return "creative";
  return "product";
}
export function candidates(items, now, prior = []) {
  const seen = new Set(prior.map((v) => v.source?.split("/").slice(0, 5).join("/").toLowerCase()));
  const sorted = [];
  for (const row of items) {
    const name = row.full_name,
      source = "https://github.com/" + name;
    const text = [name, row.description, ...(row.topics || [])].join(" ");
    if (
      !namePattern.test(name) ||
      seen.has(source.toLowerCase()) ||
      row.fork ||
      row.private ||
      row.archived ||
      row.disabled ||
      !isRecent(row.created_at, now) ||
      !row.description ||
      !ai.test(text) ||
      excluded.test(text)
    )
      continue;
    seen.add(source.toLowerCase());
    sorted.push({
      name,
      description: row.description.slice(0, 370),
      publishedAt: row.created_at,
      category: kind(text),
      stars: row.stargazers_count,
      license: row.license?.spdx_id,
    });
  }
  return sorted.sort((a, b) => b.stars - a.stars);
}
const releases = [
  "OpenBMB/CPM-o-Desktop",
  "openai/codex",
  "huggingface/transformers",
  "microsoft/agent-framework",
  "browser-use/browser-use",
  "huggingface/lerobot",
  "google-gemini/gemini-cli",
  "langgenius/dify",
  "OpenBMB/MiniCPM-o",
  "inclusionAI/Agent-Venus",
  "QwenLM/Qwen-Agent",
];
export async function findNews(now, prior, get = fetch) {
  const after = new Date(now - 72 * 3600000).toISOString().slice(0, 10);
  const q = new URLSearchParams({
    q: "created:>=" + after + " stars:>=20 AI in:name,description,topics",
    sort: "stars",
    order: "desc",
    per_page: "60",
  });
  const rows = await api("/search/repositories?" + q, get);
  if (!Array.isArray(rows.items)) throw Error("discovery");
  // Find public, low-star launches with creator video, not only popular source code.
  const extra = await api(
    "/search/repositories?" +
      new URLSearchParams({
        q: "created:>=" + after + ' "demo.mp4" AI in:readme',
        sort: "stars",
        per_page: "65",
      }),
    get,
  ).catch(() => null);
  const recent = candidates([...(extra?.items || []), ...rows.items], now, prior);
  const updates = [];
  for (const name of releases) {
    try {
      const r = await api("/repos/" + name + "/releases/latest", get);
      if (
        !r.draft &&
        !r.prerelease &&
        isRecent(r.published_at, now) &&
        /^[a-zA-Z0-9._-]+$/.test(r.tag_name) &&
        r.body &&
        !excluded.test(r.body)
      ) {
        updates.push({
          name,
          publishedAt: r.published_at,
          description: r.body.slice(0, 1800),
          category: kind(name + " " + r.body.slice(0, 140)),
          tag: r.tag_name,
          stars: 0,
        });
      }
    } catch (e) {
      if (e.message === "rate") break;
    }
  }
  return [...updates, ...recent];
}
// Select a reader-facing change before looking for media. Repository popularity
// never qualifies an internal experiment or a generic "AI powered" tool.
const specialist =
  /\b(?:interpretability|attention heads?|model internals?|model debugger|inside (?:of )?(?:a |another )?(?:running )?(?:model|ai)|ablation|logits?|benchmarks?|inference server|telemetry|fleet dashboard|ai servers?|unrestricted access|without (?:standard )?rate limits|cuda kernel|training framework|llm evals?)\b|모델 내부|어텐션 헤드|벤치마크|토큰 확률/i;
const everyday =
  /\b(?:photos?|images?|videos?|clips?|movies?|cameras?|captions?|subtitles?|slides?|presentations?|spreadsheets?|excel|documents?|pdfs?|emails?|inbox|websites?|browser|screen|screenplay|desktop|meetings?|voice|speech|calls?|translation|languages?|booking|calendar|receipts?|travel|designs?|shopping|robot|phone|audio|chat|conversation|files?|3d|messages?|web pages?)\b|사진|화면|영상|목소리|대화|통역|번역|문서|엑셀|회의|일정|메일|로봇|이미지|동영상|디자인|자막/i;
const visibleAction =
  /\b(?:edit|generate|make|create|build|replace|remove|speak|translate|transcribe|listen|summari[sz]e|interrupt|draw|convert|control|click|open|navigate|search|plan|book|write|change|record|animate|dub|sync|reply|find|select|fill|send|turn|design|automate|operat|understand|talk|sort|recognize|answer|caption|render|correct|organize|compare|read|extract|schedule|transform|move|shop)\w*|수정|만들|생성|바꿔|바꾸|대신|말하|지우|예약|처리|통역|번역|대화|분류|적어|추출|요약|편집/i;
const consumer =
  /\b(?:chatgpt|gemini|claude|grok|sora|copilot|midjourney|perplexity)\b|챗GPT|클로드|제미나이/i;
const accessChange =
  /\b(?:free tier|now free|pricing|available to all|rolling out|subscription|per month|usage limits?)\b|무료화|요금|출시 국가|사용 한도/i;
export function readerInterest(row) {
  const description = row.description || "";
  if (
    !description ||
    specialist.test(description) ||
    (!ai.test(description) && !consumer.test(description) && !(row.tag && ai.test(row.name)))
  )
    return 0;
  const concrete = everyday.test(description) && visibleAction.test(description);
  const access = consumer.test(row.name + " " + description) && accessChange.test(description);
  if (!concrete && !access) return 0;
  return (
    1 +
    Number(consumer.test(description)) +
    Number(
      /\b(?:instead of|without|in real time|real.time|one click|just ask|in seconds|before and after)\b|실시간|한 번에|없이/i.test(
        description,
      ),
    )
  );
}
// Rights to a project's code do not automatically cover an external soundtrack.
// Only accept declared music when the soundtrack itself is explicitly free of copyright.
function audioDetails(notes) {
  const listed =
    /(?:\bbgm\b|soundtrack|background music|music by|with music|music only|music:|instrumental track|배경음악|배경 음악)/i;
  const lines = notes
    .split(/[\n\r]/)
    .filter(
      (x) => listed.test(x) && !/\b(?:no|without) (?:any )?(?:background music|bgm|soundtrack)\b/i.test(x),
    );
  if (
    lines.some(
      (l) =>
        !/(?:\bbgm\b|soundtrack|background music|instrumental track|배경 ?음악)[ :\t=*(–-]{0,12}(?:is )?(?:cc0\b|public domain\b)|(?:cc0|public domain) (?:bgm|soundtrack|background music|instrumental track)/i.test(
          l,
        ) || /all rights reserved|copyrighted|except|excluding|not cc0|not public domain/i.test(l),
    )
  )
    throw Error("audio rights");
  if (
    /(?:\b(?:no speech|no talking|no dialogue|instrumental only|music only|sound effects only)\b|대사 없음|배경음악만)/i.test(
      notes,
    )
  )
    return { mode: "ambient", declaredScore: !!lines.length };
  if (
    /\b(?:spoken commentary|voice.?over|narrated|narration|interview|spoken demo|voice commands?)\b|내레이션|인터뷰|음성 명령/i.test(
      notes.replace(/\b(?:no|without) (?:voice.?over|narration)\b/gi, ""),
    )
  )
    return { mode: "speech", declaredScore: !!lines.length };
  return { mode: "detect", declaredScore: !!lines.length };
}
export const audioPolicy = (notes) => audioDetails(notes).mode;
const mediaPath =
  /^(?:[\w-]+\/)*[\w.-]*(?:demo|walkthrough|agent[-_]\w+|showcase|tutorial|preview|example|intro)[\w.-]*\.(?:mp4|webm|mov)$/i;
export function selectMedia(readme) {
  const files = [
    ...readme.matchAll(/(?:\]\(|(?:src|href)=["'])(?:\.\/)?([\w./-]+\.(?:mp4|webm|mov))(?=[)"'\s])/gi),
  ].map((x) => x[1]);
  return files.find(
    (f) =>
      f.length < 180 &&
      mediaPath.test(f) &&
      !excluded.test(f) &&
      !/(?:\.cn|\.zh|\.vi|logo|banner|third.party|vendor|sponsor)/i.test(f),
  );
}
export function licenseCheck(file, license, notes) {
  if (
    !file ||
    !license ||
    /(?:non.commercial|no derivatives|except (?:images|media|screenshots)|code only|all media rights reserved|not covered by|not licensed for|separate licen[sc]e|excluding (?:media|assets)|permission required|no redistribution)/i.test(
      notes,
    )
  )
    throw Error("rights");
  const mit =
    /MIT License/i.test(license) &&
    /associated documentation files/i.test(license) &&
    /use, copy, modify, merge, publish, distribute/i.test(license) &&
    /THE SOFTWARE IS PROVIDED/i.test(license);
  const apache = /Apache License\s+Version 2\.0/i.test(license) && /redistribution/i.test(license);
  if (!mit && !apache) throw Error("rights");
  const credit = license.match(/^Copyright[^\r\n]{3,120}$/im)?.[0];
  if (mit && !credit) throw Error("rights");
  return { type: mit ? "MIT" : "Apache-2.0", credit: credit?.includes("[") ? "" : credit || "" };
}
const clean = (s) =>
  s
    .replace(/\x60{3}[\s\S]*?\x60{3}/g, " ")
    .replace(/https?:\/\/[^\s)"']+/g, "")
    .replace(/<[^>]{0,500}>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
export async function originalFor(row, now, get = fetch) {
  const { name, tag } = row;
  if (!namePattern.test(name) || !isRecent(row.publishedAt, now)) throw Error("date");
  if (!readerInterest(row)) throw Error("audience");
  if (!tag && !["MIT", "Apache-2.0"].includes(row.license)) throw Error("rights");
  const base = "/repos/" + name;
  const commit = await api(base + "/commits/" + (tag || "HEAD") + "?per_page=1", get);
  const sha = commit.sha;
  if (!/^[0-9a-f]{40}(?:[0-9a-f]{24})?$/.test(sha) || !isRecent(commit.commit.committer.date, now))
    throw Error("old mirror");
  const raw = "https://raw.githubusercontent.com/" + name + "/" + sha + "/";
  const root = "https://github.com/" + name + "/blob/" + sha + "/";
  const read = async (path) => String(await readPublic(raw + path, 320000, get));
  const readme = await read("README.md");
  const path = selectMedia(readme);
  if (!path) throw Error("no official demo");
  const dir = path.slice(0, path.lastIndexOf("/") + 1);
  const parent = dir
    ? await read(dir + "README.md").catch((e) => {
        if (e.message === "source") return "";
        throw e;
      })
    : "";
  const [licensePath, license] = await read("LICENSE")
    .then((v) => ["LICENSE", v])
    .catch(async () => ["LICENSE.md", await read("LICENSE.md")]);
  const rights = licenseCheck(path, license, readme + "\n" + parent);
  const audioNotes = [row.description, readme, parent].join("\n");
  const { mode: audioMode, declaredScore } = audioDetails(audioNotes);
  const commits = await api(
    base + "/commits?path=" + encodeURIComponent(path) + "&sha=" + sha + "&per_page=2",
    get,
  );
  if (
    !isRecent(commits?.[0]?.commit?.committer?.date, now) ||
    (commits.length > 1 && !isRecent(commits[1].commit.committer.date, now))
  )
    throw Error("old video");
  const note =
    readme
      .split(/\r?\n/)
      .find((l) => l.includes(path))
      ?.match(/alt=["']([^"']+)/i)?.[1] || "";
  const context = [
    clean(row.description),
    clean(note),
    clean(readme).slice(0, 2700),
    clean(parent).slice(0, 1000),
  ].join("\n");
  if (/may restrict accounts that use automation|unsigned for now|download cracked/i.test(context))
    throw Error("editorial hold");
  if (!ai.test(context) || excluded.test(note.replace(/background music/gi, "")) || excluded.test(path))
    throw Error("not AI");
  return {
    ...row,
    root,
    sha,
    context,
    rights,
    audioMode,
    declaredScore,
    license,
    licensePath,
    path,
    source: root + path,
    raw: raw + path,
    sample: /sample data|mock data|simulated demo/i.test(context),
  };
}
