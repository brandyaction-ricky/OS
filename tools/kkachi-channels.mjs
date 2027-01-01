// Channel posts are discovery leads, never evidence of video redistribution rights.
import { isRecent, readPublic, candidates, recentDemoOf } from "./kkachi-sources.mjs";
const channels = [
  "UCXZCJLdBC09xxGZ6gcdrc6A",
  "UCP7jMXSY2xbc3KCAE0MHQ-A",
  "UCWeqUXS57KQhmup0wlymlIQ",
  "UCyDtv4OTmeZ1OYrCHymYGow",
];
const accounts =
  /^(?:OpenAI|GoogleDeepMind|GoogleAI|AnthropicAI|Qwen|Alibaba_Qwen|OpenBMB|UnitreeRobotics|1x_tech|MistralAI|huggingface|MetaAI|antigravity|deepseek_ai|xai|sama|demishassabis|VastAIResearch|seed_bytedance)$/i;
const decode = (s) =>
  s
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replaceAll("&amp;", "&")
    .replaceAll("&quot;", '"')
    .replaceAll("&#39;", "'")
    .replaceAll("&lt;", "<")
    .replaceAll("&gt;", ">");
const clean = (s) =>
  decode(s)
    .replace(/<[^>]{1,800}>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
const field = (s, k) =>
  decode(s.match(new RegExp("<" + k + "(?:\\s[^>]*)?>([\\s\\S]*?)</" + k + ">", "i"))?.[1] || "");
const repoLinks = (s) =>
  Array.from(
    new Set(
      Array.from(
        s.matchAll(/(?:^|[\s"'(<=>])(?:https?:\/\/)?github\.com\/([\w-]+\/[\w.-]+)(?=[/?#\s"'<)]|$)/gi),
        (m) => m[1].replace(/\.(git)?$/, ""),
      ).filter((n) => /^[a-z0-9][\w-]*\/[a-z0-9][\w.-]*$/i.test(n)),
    ),
  ).slice(0, 4);
const dates = (v) => (Number.isFinite(Date.parse(v)) ? new Date(v).toISOString() : null);
function lead(channel, url, date, title, body = "") {
  if (!dates(date) || !title || !/^https:\/\/[^\s]{1,420}$/.test(url)) return;
  return {
    channel,
    url,
    publishedAt: dates(date),
    title: clean(title).slice(0, 210),
    repos: repoLinks(decode(body)),
    models: [
      ...new Set(
        Array.from(
          decode(body).matchAll(
            /(?:^|[\s"'(<=>])https:\/\/huggingface\.co\/([\w-]+\/[\w.-]+)(?=[/?#\s"'<)]|$)/gi,
          ),
          (m) => m[1],
        ).filter(
          (id) =>
            /^[\w-]+\/[\w-][\w.-]*$/.test(id) &&
            !id.includes("..") &&
            !/^(?:spaces|datasets|docs|collections|papers)\//i.test(id),
        ),
      ),
    ].slice(0, 2),
    body: clean(body).slice(0, 740),
  };
}
export function feedPosts(xml, host) {
  const youtube = host === "www.youtube.com";
  return Array.from(xml.matchAll(/<(item|entry)(?:\s[^>]*)?>([\s\S]*?)<\/\1>/gi), ([, , s]) => {
    const id = field(s, "yt:videoId"),
      title = field(s, "title");
    if (youtube && /^[\w-]{11}$/.test(id))
      return lead(
        "youtube",
        "https://www.youtube.com/watch?v=" + id,
        field(s, "published"),
        title,
        field(s, "media:description"),
      );
    const link = field(s, "link").trim();
    if (!youtube && link.startsWith("https://" + host + "/"))
      return lead(
        "official",
        link,
        field(s, "pubDate"),
        title,
        field(s, "description") + " " + field(s, "content:encoded"),
      );
  }).filter(Boolean);
}
export function socialPost(url, raw) {
  if (/^https:\/\/x\.com\/\w{1,15}\/status\/\d{18,20}$/.test(url)) {
    const data = JSON.parse(raw);
    if (data.url !== url || !data.html) return;
    const ms = Number(BigInt(url.split("/").at(-1)) >> 22n) + 1288834974657;
    const body = data.html.match(/<p\b[^>]*>([\s\S]*?)<\/p>/i)?.[1] || "";
    if (body) return lead("x", url, new Date(ms).toISOString(), body, body);
  }
  if (/^https:\/\/www\.linkedin\.com\/posts\/[\w%-]{1,300}$/.test(url)) {
    for (const part of raw.matchAll(
      /<script\b[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi,
    )) {
      try {
        const obj = JSON.parse(part[1]);
        for (const row of [].concat(obj?.["@graph"] || obj)) {
          const canonical = row?.url || row?.mainEntityOfPage?.["@id"];
          if (
            canonical &&
            typeof canonical === "string" &&
            canonical.split(/[?#]/)[0].replace(/\/$/, "") !== url
          )
            continue;
          if (row.datePublished && (row.articleBody || row.headline))
            return lead(
              "linkedin",
              url,
              row.datePublished,
              row.headline || row.articleBody,
              row.articleBody || "",
            );
        }
      } catch {
        continue;
      }
    }
  }
}
const socialPattern =
  /https:\/\/(?:x\.com\/\w{1,15}\/status\/\d{18,20}|www\.linkedin\.com\/posts\/[\w%-]{1,300})/g;
export async function channelLeads(now, get = fetch, seed = []) {
  const latest = new Map(),
    failures = {},
    counts = { official: 0, x: 0, linkedin: 0, youtube: 0 },
    social = new Set();
  const request = async (url) => String(await readPublic(url, 3200000, get, true));
  const trouble = (key) => {
    failures[key] = (failures[key] || 0) + 1;
  };
  function take(row) {
    if (!row || !isRecent(row.publishedAt, now) || latest.has(row.url)) return;
    counts[row.channel]++;
    latest.set(row.url, row);
  }
  function referrals(raw, index = false) {
    for (const [url] of raw.matchAll(socialPattern)) {
      if (index && url.startsWith("https://x.com/") && !accounts.test(url.split("/")[3])) continue;
      social.add(url);
    }
  }
  for (const url of seed.slice(0, 30)) if (typeof url === "string") referrals(url);
  const jobs = [
    ...["https://openai.com/news/rss.xml", "https://blog.google/innovation-and-ai/technology/ai/rss/"].map(
      (url) => ["official", url],
    ),
    ["models", "https://huggingface.co/api/models?sort=trendingScore&limit=60"],
    ...channels.map((id) => ["youtube", "https://www.youtube.com/feeds/videos.xml?channel_id=" + id]),
    ...[0, 1, 2, 3].map((i) => [
      "xIndex",
      "https://www.advanceintelligence.ai/" +
        new Date(now - i * 86400000).toISOString().slice(0, 10) +
        "/all",
    ]),
    [
      "linkedinIndex",
      "https://hn.algolia.com/api/v1/search_by_date?tags=story&restrictSearchableAttributes=url&query=linkedin.com%2Fposts&numericFilters=created_at_i%3E" +
        Math.floor(now / 1000 - 72 * 3600),
    ],
  ];
  for (let i = 0; i < jobs.length; i += 4)
    await Promise.all(
      jobs.slice(i, i + 4).map(async ([ch, url]) => {
        try {
          const r = await request(url);
          if (ch === "models") {
            for (const row of JSON.parse(r)) {
              if (
                !/^(?:openbmb|openai|qwen|google|nvidia|microsoft|deepseek-ai|mistralai|bytedance|meta-llama|huggingface|vast-ai|speridlabs|zai-org|alibaba|black-forest-labs)\/[\w.-]+$/i.test(
                  row.id,
                ) ||
                !isRecent(row.createdAt, now)
              )
                continue;
              const doc = "https://huggingface.co/" + row.id;
              take(lead("official", doc, row.createdAt, row.id, row.pipeline_tag || ""));
            }
            return;
          }
          if (ch === "linkedinIndex") {
            for (const h of JSON.parse(r).hits) referrals(String(h.url));
            return;
          }
          referrals(r, true);
          if (ch === "xIndex") return;
          const arr = feedPosts(r, new URL(url).hostname);
          if (!arr.length) trouble(ch);
          arr.forEach(take);
        } catch {
          trouble(ch);
        }
      }),
    );
  for (const item of [...latest.values()]
    .filter((i) => i.url.startsWith("https://huggingface.co/"))
    .slice(0, 4)) {
    try {
      const readme = await request(item.url + "/raw/main/README.md");
      referrals(readme);
      // Ignore dependency links and unrelated example projects.
      item.repos = repoLinks(readme).filter(
        (repo) => repo.split("/")[0].toLowerCase() === item.title.split("/")[0].toLowerCase(),
      );
    } catch {
      trouble("modelCard");
    }
  }
  const links = ["www.linkedin.com", "x.com"].flatMap((host) =>
    [...social].filter((url) => url.startsWith("https://" + host + "/")).slice(0, 12),
  );
  for (let i = 0; i < links.length; i += 3)
    await Promise.all(
      links.slice(i, i + 3).map(async (url) => {
        const isX = url.startsWith("https://x.com/");
        try {
          const raw = await request(
            isX ? "https://publish.x.com/oembed?url=" + encodeURIComponent(url) + "&omit_script=true" : url,
          );
          const row = socialPost(url, raw);
          if (!row) throw Error("metadata");
          take(row);
        } catch {
          trouble(isX ? "x" : "linkedin");
        }
      }),
    );
  // Expand explicit model-card links in the original announcement only. Don't
  // follow redirects, shorteners or arbitrary project URLs supplied by a post.
  const models = new Map();
  for (const item of latest.values()) {
    for (const id of item.models) {
      if (!models.has(id) && models.size < 5) {
        models.set(id, []);
        try {
          const body = await request("https://huggingface.co/" + id + "/raw/main/README.md");
          if (
            /(?:license:\s*[^\n]*(?:noncommercial|non-commercial|no-derivatives|by-nc|by-nd)|all rights reserved)/i.test(
              body,
            )
          )
            continue;
          const org = id.split("/")[0].toLowerCase();
          models.set(
            id,
            repoLinks(body).filter((repo) => repo.split("/")[0].toLowerCase() === org),
          );
        } catch {
          trouble("modelCard");
        }
      }
      item.repos = [...new Set([...item.repos, ...(models.get(id) ?? [])])].slice(0, 4);
    }
    delete item.models;
  }
  return {
    counts,
    failures,
    checked: links.length,
    items: [...latest.values()].sort((a, b) => b.publishedAt.localeCompare(a.publishedAt)),
  };
}
// A lead can advance only via a separately verified release or original project.
// Do not fetch files from a post, a short URL, or an arbitrary linked domain.
export async function discoverChannels(now, history, get = fetch, seeds = []) {
  const report = await channelLeads(now, get, seeds),
    rows = [];
  const seen = new Set();
  for (const lead of report.items) {
    lead.status = "no verified video source";
    for (const repo of lead.repos) {
      if (seen.size >= 6 || seen.has(repo.toLowerCase())) continue;
      seen.add(repo.toLowerCase());
      try {
        const meta = JSON.parse(
          String(await readPublic("https://api.github.com/repos/" + repo, 500000, get)),
        );
        if (meta.full_name?.toLowerCase() !== repo.toLowerCase()) continue;
        const [row] = candidates([meta], now, history);
        if (row) {
          rows.push({ ...row, referral: lead.url });
          lead.status = "verify original";
          continue;
        }
        // A fresh demo can precede a tagged release. The announcement date
        // never substitutes for the movie's own verified history.
        if (meta.fork || meta.archived || meta.disabled || meta.private || !meta.description) continue;
        const demo = await recentDemoOf(meta, now, history, get).catch(() => null);
        if (demo) {
          rows.push({ ...demo, referral: lead.url });
          lead.status = "verify original";
          continue;
        }
        const release = JSON.parse(
          String(await readPublic("https://api.github.com/repos/" + repo + "/releases/latest", 800000, get)),
        );
        if (
          !release.draft &&
          !release.prerelease &&
          isRecent(release.published_at, now) &&
          /^[\w.-]+$/.test(release.tag_name)
        ) {
          const [updated] = candidates(
            [
              {
                ...meta,
                created_at: release.published_at,
                description: meta.description + " " + (release.body || "").slice(0, 200),
              },
            ],
            now,
            [],
          );
          if (updated) {
            rows.push({ ...updated, tag: release.tag_name, referral: lead.url });
            lead.status = "verify release";
          }
        }
      } catch {
        lead.status = "verify source manually";
      }
    }
  }
  return { report, rows };
}
