// Read first-party material as data only. Never execute code from a release.
import { execFile } from "node:child_process";
import { promisify } from "node:util";
const cli = promisify(execFile);
// Only GitHub metadata for public searches and commit dates. Never send credentials to media URLs.
async function metadata(path, get) {
  if (
    get === fetch &&
    process.env.KKACHI_PUBLIC_METADATA === "gh" &&
    ((/^\/search\/(?:repositories|commits)\?/.test(path) &&
      new URLSearchParams(path.split("?")[1]).get("q")?.startsWith("is:public ")) ||
      (/^\/repos\/[\w.-]+\/[\w.-]+\/commits(?:\/HEAD\?per_page=1|\?path=[\w.%-]+&sha=(?:HEAD|[a-f0-9]{40,64})&per_page=2)$/.test(
        path,
      ) &&
        !path.includes("..")))
  ) {
    try {
      const { stdout } = await cli(
        "/opt/homebrew/bin/gh",
        ["api", "--hostname", "github.com", "--method", "GET", path],
        { timeout: 25000, maxBuffer: 4194304, env: { ...process.env, GH_PROMPT_DISABLED: "1" } },
      );
      return JSON.parse(stdout);
    } catch {
      /* The public endpoint also works without a CLI session. */
    }
  }
  return api(path, get);
}
const namePattern = /^[a-z0-9][\w.-]*\/[a-z0-9][\w.-]*$/i;
const ai =
  /\b(ai|agents?|llm|gpt|chatgpt|codex|openai|gemini|claude|computer.use|generative|multimodal|text.to.video|speech.to.text|speech recognition|ollama|tinyasr|whisper|object detection|deepseek|neural network|computer vision)\b|인공지능|大模型|人工智能|機械学習/i;
const excluded =
  /\b(jailbreak|bypass|exploit|malware|uncensored|nsfw|scraper|hacking|crypto|phishing|piracy|torrent|porn|adult|lofi|music|songs?|lyrics|anime|gameplay|crack|unlocker|bugbounty|flashloan|surveillance|deepfake|voice.clon\w*|penetration.testing|autopwn|pentest\w*|security assessment|vulnerability|cybersecurity|spyware|injection|weapon)\b/i;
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
  const rows = await api("/search/repositories?" + q, get).catch(() => ({ items: [] }));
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
  const enriched = (
    await Promise.all([findCreatorDemos(now, prior, get), newDemonstrations(now, prior, get)])
  ).flat();
  const names = new Set(enriched.map((r) => r.name));
  return [...updates, ...enriched, ...recent.filter((r) => !names.has(r.name))];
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
  const premise = description.slice(0, 290);
  if (
    /\b(?:github actions?|mcp (?:tool|server|filter)|agent reliability|ci\/cd|cli wrapper|coding assistant|source code analysis|feature files?|repository onboarding|marketplace validations|codebase (?:tour|walkthrough)|colab notebook|pull requests?)\b/i.test(
      premise,
    )
  )
    return 0;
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
  /^(?:[\w-]+\/)*[\w.-]*(?:demo|walkthrough|agent[-_]\w+|showcase|tutorial|preview|example|intro|overview|screencast|quickstart|how[-_]to|recording|presentation|product[-_]video)[\w.-]*\.(?:mp4|webm|mov)$/i;
// Accept only direct, project-relative demo files. Never follow page links or
// interpret command lines, example filenames, external embeds or directory traversal.
export function mediaChoices(readme, repo = "") {
  const found = new Map();
  const lines = readme.replace(/`{3}[\s\S]*?`{3}/g, "").split(/\r?\n/);
  for (const line of lines) {
    const links = line.matchAll(
      /(?:\]\(\s*<?|(?:src|href)\s*=\s*["']|^\s*<?)([^\s<>"'()]+\.(?:mp4|webm|mov))(?:\?raw=(?:true|1))?(?=[>"')\s]|$)/gi,
    );
    for (const match of links) {
      let path = match[1].replace(/^\.\//, "");
      if (namePattern.test(repo)) {
        for (const base of [
          "https://raw.githubusercontent.com/" + repo + "/",
          "https://github.com/" + repo + "/blob/",
          "https://github.com/" + repo + "/raw/",
        ]) {
          if (path.startsWith(base) && /^(?:main|master)\//.test(path.slice(base.length)))
            path = path.slice(base.length).replace(/^(?:main|master)\//, "");
        }
      }
      if (
        path.length >= 180 ||
        !/^(?:[\w-]+\/)*[\w-][\w.-]*\.(mp4|webm|mov)$/i.test(path) ||
        path.includes("..") ||
        excluded.test(path) ||
        /(?:\.cn|\.zh|\.vi|logo|banner|third.party|vendor|sponsor|reference-videos|stock-footage|(?:^|[\/_.-])(?:silent|muted?|no[-_]?audio|no[-_]?sound|fixture|dataset|input|output|stock|trailer|sample[-_]?data)(?:[\/_.-]|$))/i.test(
          path,
        )
      )
        continue;
      if (
        !mediaPath.test(path) &&
        !/^(?:docs?\/|assets\/|public\/)?(?:demos?|videos?|showcase|walkthroughs?|recordings?|presentations?)\//i.test(
          path,
        )
      )
        continue;
      const score =
        Number(!!captionTrack(readme, path)) * 8 +
        Number(/voice[-_]?over|narrat|spoken|with[-_]?(?:audio|sound)|interview|subtitled/i.test(path)) * 4 +
        Number(/voice.?over|narrat|spoken|with (?:sound|audio)|interview|subtitled|配音|음성/i.test(line)) *
          2 +
        Number(/walkthrough|presentation|screencast/i.test(path));
      if (!found.has(path) || score > found.get(path)) found.set(path, score);
      if (found.size >= 24) break;
    }
    if (found.size >= 24) break;
  }
  return [...found.keys()].sort((a, b) => found.get(b) - found.get(a)).slice(0, 3);
}
export function selectMedia(readme, repo = "") {
  return mediaChoices(readme, repo)[0];
}
export function licenseCheck(file, license, notes) {
  if (
    !file ||
    !license ||
    /(?:non.commercial|no derivatives|except (?:images|media|screenshots)|code only|all media rights reserved|not covered by|does not cover|not licensed for|separate licen[sc]e|excluding (?:media|assets)|permission required|no redistribution)/i.test(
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
  const commit = await (row.creatorDemo ? metadata : api)(
    base + "/commits/" + (tag || "HEAD") + "?per_page=1",
    get,
  );
  const sha = commit.sha;
  if (!/^[0-9a-f]{40}(?:[0-9a-f]{24})?$/.test(sha) || !isRecent(commit.commit.committer.date, now))
    throw Error("old mirror");
  const raw = "https://raw.githubusercontent.com/" + name + "/" + sha + "/";
  const root = "https://github.com/" + name + "/blob/" + sha + "/";
  const read = async (path) => String(await readPublic(raw + path, 320000, get));
  const readme = await read("README.md");
  // HEAD was only a search hint. Rebuild from the exact revision before using any evidence.
  if (row.creatorDemo) {
    const checked = fromCreator(row.meta, readme, now, []);
    if (!checked || checked.name !== name) throw Error("editorial hold");
    row = { ...checked, demoOnly: row.demoOnly, demoPath: row.demoPath, referral: row.referral };
  }
  const files = mediaChoices(readme, name);
  // For old projects, the date of a newly added movie cannot validate a sibling.
  const paths = row.demoOnly ? files.filter((path) => path === row.demoPath) : files;
  if (!paths.length) throw Error("no official demo");
  const resolveFile = async (index) => {
    const path = paths[index];
    try {
      const verified = await verifyMovie({ row, base, sha, raw, root, readme, read, path, now, get });
      if (index + 1 < paths.length) verified.nextMovie = () => resolveFile(index + 1);
      return verified;
    } catch (error) {
      if (index + 1 < paths.length && ["old video", "source", "size"].includes(error.message))
        return resolveFile(index + 1);
      throw error;
    }
  };
  return resolveFile(0);
}
async function verifyMovie({ row, base, sha, raw, root, readme, read, path, now, get }) {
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
  const notice = rights.type === "Apache-2.0" && /\bNOTICE\b/.test(readme) ? await read("NOTICE") : "";
  if (
    notice.length + license.length > 27000 ||
    contested.test(notice) ||
    /(?:all media rights reserved|no redistribution|non.commercial)/i.test(notice)
  )
    throw Error("rights");
  const audioNotes = [row.description, readme, parent].join("\n");
  if (row.creatorDemo && contested.test(audioNotes)) throw Error("audio rights");
  const { mode: audioMode, declaredScore } = audioDetails(audioNotes);
  const commits = await (row.creatorDemo ? metadata : api)(
    base + "/commits?path=" + encodeURIComponent(path) + "&sha=" + sha + "&per_page=2",
    get,
  );
  if (
    (row.demoOnly &&
      (commits.length !== 1 ||
        row.publishedAt !== commits[0]?.commit?.committer?.date ||
        !isRecent(commits[0]?.commit?.author?.date, now))) ||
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
    ...(row.demoOnly
      ? ["Existing product. Publication date refers only to this new demo. Never claim a new product launch."]
      : []),
    clean(row.description).slice(0, 370),
    clean(note),
    clean(readme).slice(0, 4800),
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
    license: notice ? license + "\n\n" + notice : license,
    licensePath,
    path,
    source: root + path,
    track:
      captionTrack(readme, path) ||
      (dir && captionTrack(parent, path.slice(dir.length))
        ? dir + captionTrack(parent, path.slice(dir.length))
        : undefined),
    raw: raw + path,
    sample: /sample data|mock data|simulated demo/i.test(context),
  };
}

const contested =
  /(?:\b(?:songs?|music|soundtrack|lyrics|karaoke|spotify|singing|cover song|voice clon\w*|bgm|deepfake|gameplay|inject(?:ion)?|scrap(?:ing|er)|surveillance)\b|配乐|音乐|歌曲|音楽|음악|저작권)/i;
const future =
  /^(?:#+\s*)?(?:roadmap|what.s next|future (?:work|plans?)|planned (?:features|work)|coming soon|향후 계획|后续计划)(?=$|[\s:：-])/i;
export function captionTrack(notes, path) {
  const stem = path.replace(/\.[^.]+$/, "").toLowerCase();
  const links = [
    ...notes.matchAll(/(?:\]\(|(?:src|href)=["'])(?:\.\/)?((?:[\w-]+\/)*[\w.-]+\.(?:srt|vtt))(?=[)"'\s])/gi),
  ];
  return links
    .map((m) => m[1])
    .find(
      (f) =>
        f.length <= 180 &&
        f.toLowerCase().replace(/(?:[._-](?:en|english|original))?\.(?:vtt|srt)$/, "") === stem,
    );
}
export function fromCreator(meta, readme, now, prior = []) {
  const video = selectMedia(readme, meta.full_name);
  if (!video || contested.test(readme) || !["MIT", "Apache-2.0"].includes(meta.license?.spdx_id)) return;
  if (
    /\b(?:blockchain|web3|on-chain|native-coin|defi|crypto|smart contracts?|virtual currency|token transfers?|payment rails|pre-audit|style kit|open hardware lab|security workbench)\b/i.test(
      meta.full_name + " " + meta.description + " " + clean(readme).slice(0, 380),
    )
  )
    return;
  if (
    /\b(?:portfolio|dotfiles|model gateway|multi.model gateway|subtitles template|prompt library|skill library|agent observability|boilerplate|library of skills|debugger|webhooks|code review|clinical|agent run failed|agent tracing|annual report|test automation|official fan|financial advice|fan art)\b/i.test(
      meta.full_name + " " + meta.description + " " + readme.slice(0, 380),
    )
  )
    return;
  const lines = readme.split(/\r?\n/);
  const cut = lines.findIndex((v) => future.test(v.trim()));
  const desc = clean([meta.description, ...(cut < 0 ? lines : lines.slice(0, cut))].join("\n")).slice(
    0,
    3000,
  );
  if (!ai.test(desc) || excluded.test(desc) || !readerInterest({ description: desc })) return;
  const [row] = candidates([{ ...meta, description: desc }], now, prior);
  if (!row) return;
  const track = captionTrack(readme, video);
  const readerMoment =
    /(?:desk stands|everyday|hands.free|expense|shopping|recipe|translation|customer|receipt|remember|voice (?:assistant|chat|control)|physical object|robot arm|household|customers|groceries|voice dictation|offline speech|고객|고지서|음성|客户|语音助手)/i.test(
      desc,
    );
  return {
    ...row,
    meta,
    description: desc,
    creatorDemo: true,
    signal:
      Number(!!track) * 4 +
      Number(/narrat|voice.?over|spoken|subtitles|transcript|音声|讲解|配音|字幕/i.test(readme)) * 2 +
      Number(readerMoment) * 3 +
      Number(
        /(?:product catalog|customer service|product pages|voice command|desktop (?:ai )?assistant|hands-free|offline dictation|spoken language|voice assistant|AI transcription|in the browser|购物|日程|客户服务|销售|报价单)/i.test(
          desc,
        ),
      ) *
        3 +
      Number(
        /before and after|real.time|live demo|actual demo|in seconds|video demo|watch the demo/i.test(desc),
      ),
  };
}
// Public reads only. A small launch with a demo can precede any stars or a detailed description.
export async function findCreatorDemos(now, prior = [], get = fetch) {
  const since = new Date(now - 72 * 3600000).toISOString().slice(0, 19) + "Z";
  const terms = [
    '"mp4" "gesture" AI',
    '"mp4" "blind" AI',
    '"mp4" "single photo"',
    '"mp4" "voice assistant"',
    '"mp4" "robot"',
    '"mp4" "multimodal"',
    '"mp4" "speech" AI',
    '"demo video" "narrated" AI',
    '"mp4" narrated',
    '"mp4" voiceover',
    '"mp4" "srt" AI',
    '"mp4" "transcript" AI',
    '"mp4" "spoken" AI',
    '"mp4" "subtitles" AI',
    '"mp4" "walkthrough" AI',
    '"mp4" "语音"',
    '"demo.mp4" AI',
    '"mp4" voice',
    '"webm" AI',
  ];
  const rows = new Map();
  const known = new Set(prior.map((v) => v.source?.split("/").slice(3, 5).join("/").toLowerCase()));
  for (const term of terms) {
    const params = new URLSearchParams({
      q:
        "is:public archived:false fork:false created:>=" +
        since +
        " license:mit license:apache-2.0 " +
        term +
        " in:readme",
      per_page: "100",
      sort: "stars",
    });
    let page;
    try {
      page = await metadata("/search/repositories?" + params, get);
    } catch (e) {
      if (e.message === "rate") break;
      continue;
    }
    for (const r of page?.items || []) {
      const name = r.full_name;
      if (
        !namePattern.test(name) ||
        name.includes("..") ||
        r.size < 180 ||
        known.has(name.toLowerCase()) ||
        r.private ||
        r.disabled ||
        r.archived ||
        r.fork ||
        !isRecent(r.created_at, now) ||
        !["MIT", "Apache-2.0"].includes(r.license?.spdx_id) ||
        excluded.test(name + " " + r.description) ||
        contested.test(name + " " + r.description)
      )
        continue;
      rows.set(name, {
        full_name: name,
        description: r.description,
        license: { spdx_id: r.license.spdx_id },
        created_at: r.created_at,
        stargazers_count: r.stargazers_count,
      });
    }
  }
  const todo = [...rows.values()].slice(0, 710);
  const found = [];
  await Promise.all(
    Array.from({ length: 5 }, async () => {
      while (todo.length) {
        const meta = todo.shift();
        try {
          const readme = String(
            await readPublic(
              "https://raw.githubusercontent.com/" + meta.full_name + "/HEAD/README.md",
              320000,
              get,
            ),
          );
          const r = fromCreator(meta, readme, now, prior);
          if (r) found.push(r);
        } catch (e) {
          if (e.message === "rate") todo.length = 0;
        }
      }
    }),
  );
  return found.sort((a, b) => b.signal - a.signal || b.stars - a.stars || a.name.localeCompare(b.name));
}

// Only a newly added first-party file can make an older project eligible.
export async function recentDemoOf(meta, now, prior, get = fetch) {
  const n = meta.full_name;
  if (!namePattern.test(n) || n.includes("..") || meta.fork || meta.private || meta.disabled || meta.archived)
    return;
  const readme = String(
    await readPublic("https://raw.githubusercontent.com/" + n + "/HEAD/README.md", 320000, get),
  );
  const files = mediaChoices(readme, n);
  if (!files.length || contested.test(readme)) return;
  const doc = async (f) =>
    String(await readPublic("https://raw.githubusercontent.com/" + n + "/HEAD/" + f, 320000, get));
  const terms = await doc("LICENSE").catch(() => doc("LICENSE.md"));
  const license = { spdx_id: licenseCheck(files[0], terms, readme).type };
  for (const path of files) {
    const history = await metadata(
      "/repos/" + n + "/commits?path=" + encodeURIComponent(path) + "&sha=HEAD&per_page=2",
      get,
    );
    const when = history[0]?.commit.committer.date;
    if (history.length !== 1 || !isRecent(when, now) || !isRecent(history[0].commit.author.date, now))
      continue;
    const r = fromCreator({ ...meta, license, created_at: when }, readme, now, prior);
    if (r) {
      return { ...r, demoOnly: true, demoPath: path };
    }
  }
}

// An older repository is not news. Only accept an original demonstration
// added for the first time during the window, and date the demo, not the app.
export async function newDemonstrations(now, prior = [], get = fetch) {
  const since = new Date(now - 72 * 3600000).toISOString().slice(0, 19) + "Z";
  const matches = new Map();
  const known = new Set(prior.map((h) => h.source?.split("/").slice(3, 5).join("/").toLowerCase()));
  // Search for new recordings, not for arbitrary pushes to a product with an old movie.
  for (const term of [
    '"narrated" "demo"',
    '"voiceover" "demo"',
    '"walkthrough" "mp4"',
    '"voice" "demo.mp4"',
    '"narrated" "video" AI',
    '"demo video" "audio"',
    '"gesture" "demo video"',
    '"screen recording" "AI demo"',
    '"demo.mp4" AI',
    '"demo video" AI',
    '"demo video" "voice"',
  ]) {
    const q = "is:public " + term + " committer-date:>=" + since;
    const params = new URLSearchParams({ q, per_page: "64" });
    try {
      const page = await metadata("/search/commits?" + params, get);
      for (const item of page.items) {
        const r = item.repository;
        const n = r.full_name;
        const label = n + " " + r.description + " " + item.commit.message.slice(0, 350);
        if (
          !namePattern.test(n) ||
          n.includes("..") ||
          known.has(n.toLowerCase()) ||
          r.fork ||
          r.private !== false ||
          r.archived ||
          r.disabled ||
          !isRecent(item.commit.committer.date, now) ||
          excluded.test(label) ||
          contested.test(label) ||
          /youtu\.?be|loom\.com|portfolio|remove demo/i.test(label)
        )
          continue;
        matches.set(n, { full_name: n, description: r.description, stargazers_count: 0 });
      }
    } catch (e) {
      if (e.message === "rate") break;
    }
  }
  const results = [],
    queue = [...matches.values()].slice(0, 330);
  await Promise.all(
    Array.from({ length: 4 }, async () => {
      while (queue.length) {
        const meta = queue.shift();
        try {
          const result = await recentDemoOf(meta, now, prior, get);
          if (result) results.push(result);
        } catch (e) {
          if (e.message === "rate") queue.length = 0;
        }
      }
    }),
  );
  return results.sort((a, b) => b.signal - a.signal || a.name.localeCompare(b.name));
}
