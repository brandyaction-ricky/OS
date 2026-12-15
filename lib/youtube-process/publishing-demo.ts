import { addDays } from "../youtube-channel-analytics.ts";
import { instagramHandle } from "./publishing-map.ts";
import { day, type Feed } from "./publishing.ts";

const examples = ["브랜디액션", "베이직한 생각", "베이직한 마케팅 이야기", "새 채널",
  "생활언어교실", "생활경제교실", "기초언어교실", "기초경제교실"];

// Only used by the credential-free local OS. These samples have no external links or asset requests.
export function demoFeed(now: number): Feed {
  // Optional display labels for a loopback-only local preview. Builds always use
  // the fixtures below. No API keys, external lookup or real publication records.
  const labels = process.env.NODE_ENV === "development" ? process.env.NEXT_PUBLIC_DEMO_CHANNEL_LABELS?.split(",") : undefined;
  const CHANNELS = labels?.length === examples.length && labels.every(Boolean) ? labels : examples;
  const local = process.env.NODE_ENV === "development" ? process.env.NEXT_PUBLIC_DEMO_INSTAGRAM_LABELS?.split(",").map(instagramHandle).filter(Boolean) : undefined;
  const instagram = local?.length ? local : ["@sample.life", "@sample.team"];
  const today = day(now);
  const iso = (ago: number, min: number) => new Date(Date.parse(addDays(today, -ago) + "T00:00:00+09:00") + min * 60000).toISOString();
  const stamp = (ago: number, min: number) => new Date(Math.min(now, Date.parse(iso(ago, min)))).toISOString();
  const connected = [0, 1, 2, 4, 5, 6, 7];
  const checks = connected.map(i => ({ name: CHANNELS[i], channelId: "demo-" + i, at: i === 7 ? null : new Date(now).toISOString() }));
  const videos: Feed["youtube"]["videos"] = [];
  const titles = [
    ["내가 잘하는 일을 찾는 세 가지 질문", "커리어의 다음 선택, 무엇을 기준으로 할까?"],
    ["거절하지 못하는 사람의 마음", "모두에게 좋은 사람으로 산다는 것"],
    ["첫 고객을 부르는 한 문장", "광고 전에 확인할 세 가지"],
    [],
    ["‘6시까지’는 by일까, until일까?", "‘미만’과 ‘이하’의 차이", "hear와 listen, 어떻게 다를까요?"],
    ["금리가 바뀌면 우리 집 이자는?", "마트 가격표 속 단위의 비밀"],
    ["기차표의 ‘환승 8분’은 무슨 뜻일까요?", "병원에서 들은 비급여의 뜻"],
  ];
  for (const i of connected.filter(i => i !== 7)) for (let d = 0; d < 14; d++) {
    const count = i < 3 ? Number((i + d) % 3 === 0) : i === 4 ? 4 : i === 5 && d === 0 ? 1 : i === 6 && d === 1 ? 0 : 2;
    for (let n = 0; n < count; n++) {
      const short = n % 2 === 1;
      const title = titles[i][(d + Math.floor(n / 2)) % titles[i].length];
      videos.push({ id: "example" + String(videos.length).padStart(4, "0"), channelId: "demo-" + i, channelName: CHANNELS[i],
        title: short ? title.split(/[?,]/)[0] + " · 30초 복습" : title, short, publishedAt: stamp(d, 535 - n * 7 - i * 4) });
    }
  }
  const social: Feed["social"] = [];
  for (let i = 0; i < 14; i++) {
    const thread = i % 2 === 1;
    if (!thread && local?.length) continue;
    social.push({ id: "sample" + i, account: thread ? "@sample.studio" : "@sample.life", title: thread ? "브랜드를 기억하게 만드는 작은 차이" : "선택이 어려울 때 돌아보는 질문 세 가지",
      platform: thread ? "threads" : "instagram", state: "published", at: stamp(Math.floor(i / 2), 491 - i * 9),
      format: thread ? "글" : "카드뉴스", stage: "게시 완료", href: "" });
  }
  social.push({ id: "sample-task", platform: "threads", account: "@sample.studio", title: "좋아하는 일을 오래 하는 방법", format: "글", state: "ai", stage: "초안 작성 중", author: "Claude", at: stamp(0, 490), href: "/automation/threads" });
  if (!local?.length) social.push({ id: "sample-reservation", platform: "instagram", account: "sample.team", title: "오늘의 일에서 찾는 나의 강점", format: "릴스", state: "scheduled", due: iso(-1, 690), at: stamp(0, 470), stage: "게시 예약", href: "/automation/calendar" });
  social.push(
    { id: "sample-clip", platform: "youtube", account: CHANNELS[5], title: "금리와 대출 이자 · 30초 복습", format: "쇼츠", state: "ai",
      at: stamp(0, 530), stage: "3/5 · 자막과 음성 제작 중", author: "GPT", href: "" },
    { id: "sample-story", platform: "youtube", account: CHANNELS[5], title: "월급날마다 빠져나가는 돈의 정체", format: "본편", state: "review",
      at: stamp(0, 507), stage: "2/7 · 대본 검토 대기", author: "Claude", href: "" },
    { id: "sample-booked", platform: "youtube", account: CHANNELS[5], title: "저축할 때 단리와 복리의 차이", format: "본편", state: "scheduled",
      at: stamp(0, 510), due: iso(-1, 510), stage: "공개 예약", href: "" },
  );
  const directory = CHANNELS.map((name, i) => i < 4 ? { name } : { name, classroom: true, from: addDays(today, -1), daily: i === 4 ? 2 : 1 });
  return { directory, instagram, youtube: { channels: [], checks, videos, uploads: [] }, social, plans: [], entries: [], warnings: [] };
}
