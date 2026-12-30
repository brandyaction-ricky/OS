// Read first-party material as data only. Never execute code from a release.
const namePattern = /^[a-z0-9][\w.-]*\/[a-z0-9][\w.-]*$/i;
const ai =
  /\b(ai|agents?|llm|gpt|chatgpt|codex|openai|gemini|claude|computer.use|generative|multimodal|text.to.video)\b/i;
const excluded =
  /\b(jailbreak|bypass|exploit|malware|uncensored|nsfw|scraper|hacking|crypto|phishing|piracy|torrent|porn|adult|lofi|music|songs?|lyrics|anime|gameplay|crack|unlocker|bugbounty|flashloan|surveillance|deepfake|voice.clon\w*)\b/i;
export async function readPublic(url, limit, get = fetch) {
  const u = new URL(url);
  if (
    u.protocol !== "https:" ||
    u.username ||
    u.password ||
    u.port ||
    !["api.github.com", "raw.githubusercontent.com"].includes(u.hostname)
  )
    throw Error("host");
  const r = await get(url, {
    redirect: "error",
    signal: AbortSignal.timeout(limit > 4194304 ? 180000 : 35000),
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
  const recent = candidates(rows.items, now, prior);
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
const mediaPath =
  /^(?:[\w-]+\/)*[\w.-]*(?:demo|walkthrough|agent[-_]\w+|showcase|tutorial|preview|example|intro)[\w.-]*\.(?:mp4|gif|webm|mov)$/i;
export function selectMedia(readme) {
  const files = [
    ...readme.matchAll(/(?:\]\(|(?:src|href)=["'])(?:\.\/)?([\w./-]+\.(?:mp4|gif|webm|mov))(?=[)"'\s])/gi),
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
  if (!tag && !["MIT", "Apache-2.0"].includes(row.license)) throw Error("rights");
  const base = "/repos/" + name;
  const commit = await api(base + "/commits/" + (tag || "HEAD") + "?per_page=1", get);
  const sha = commit.sha;
  if (!/^[0-9a-f]{40}$/.test(sha) || !isRecent(commit.commit.committer.date, now)) throw Error("old mirror");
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
  if (!ai.test(context) || excluded.test(note) || excluded.test(path)) throw Error("not AI");
  return {
    ...row,
    root,
    sha,
    context,
    rights,
    license,
    licensePath,
    path,
    source: root + path,
    raw: raw + path,
    sample: /sample data|mock data|simulated demo/i.test(context),
  };
}
