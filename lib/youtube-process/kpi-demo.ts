import { addDays } from "../youtube-channel-analytics.ts";
import { DEFAULT_SETTINGS, handKey, mondayOf, type KpiBoard, type KpiChannelId, type KpiVideo } from "./kpi.ts";

/** Example numbers for the demo and the screen tests, dated from `today` so every state of the screen shows. */
export function kpiDemo(today: string): KpiBoard {
  const week = mondayOf(today), swing = [-.14, .08, -.05, .11, -.02, .02, -.09, .05, -.11, .14];
  const video = (id: string, title: string, published: string, ctr: number, avg: number, reach: number, hook: number, views: number): KpiVideo =>
    ({ id, title, url: `https://www.youtube.com/watch?v=${id}`, published, ctr, avg, reach, hook, views });
  const past = (channel: string, n: number, ctr: number, avg: number, reach: number, hook: number, views: number) => Array.from({ length: n }, (_, i) => {
    const k = 1 + swing[i % 10];
    return video(`${channel}-p${i}`, `[예시] 지난 영상 ${n - i}`, addDays(week, -13 - i * 4), ctr * k, avg * k, Math.min(95, reach * k), hook * k, views * k);
  });
  const videos: Record<KpiChannelId, KpiVideo[]> = {
    brandy: [video("b3", "[예시] 하루 일이 두 개뿐인데 저녁마다 지치는 이유", addDays(week, -5), 3.2, 165, 29, 54, 1420), video("b2", "[예시] 열심히 하는데 제자리인 사람", addDays(week, -8), 2.9, 151, 25, 50, 1480), video("b1", "[예시] 회의가 끝나면 진이 빠지는 이유", addDays(week, -11), 2.7, 144, 22, 47, 1310), ...past("b", 12, 2.6, 153, 31, 51, 1400)],
    think: [video("t2", "[예시] 혼자 있어도 지치는 날", addDays(week, -7), 4.4, 192, 59, 57, 5500), video("t1", "[예시] 재능이 빨리 보이지 않는 사람", addDays(week, -10), 4, 178, 57, 55, 4900), ...past("t", 12, 3.8, 170, 57, 54, 6100)],
    marketing: [video("m1", "[예시] 가게 이름보다 먼저 정할 것", addDays(week, -9), 3, 132, 49, 47, 870), ...past("m", 12, 3.1, 160, 48, 49, 880)],
    ssam: [video("s1", "[예시] 퇴사 말고 자리를 바꾼 사람", addDays(week, -6), 3.4, 127, 62, 48, 660), ...past("s", 4, 3.2, 118, 60, 46, 640)],
  };
  const hand: KpiBoard["state"]["hand"] = {}, at = `${week}T01:00:00.000Z`;
  const typed: [KpiChannelId, "inflow" | "landing", (number | null)[]][] = [["brandy", "inflow", [41, 37, 40, 36, 38, 31, 33, 28, 36, 34]], ["marketing", "landing", [null, 30, 34, 31, 29, 33, 30, 26, 31, 28]], ["ssam", "inflow", [12, 11, 8, 9, 7]]];
  for (const [channel, metric, list] of typed) list.forEach((value, i) => { if (value !== null) hand[handKey(channel, metric, addDays(week, -7 * i))] = { value, by: "예시 PD", at }; });
  const base = { by: "예시 PD", byId: "demo-pd", at: `${addDays(week, -21)}T01:00:00.000Z` };
  return {
    videos, through: addDays(week, -3), me: { id: "demo-ricky", admin: true }, members: [{ id: "demo-ricky", name: "리키" }, { id: "demo-logan", name: "로건" }, { id: "demo-pd", name: "예시 PD" }],
    state: { settings: { ...DEFAULT_SETTINGS, owners: { brandy: "demo-logan" } }, hand, hypotheses: [
      { ...base, id: "demo-h1", channel: "brandy", metric: "ctr", change: "제목을 질문형으로 바꾸면 클릭률이 오른다", base: 2.6, hope: 2.8, need: 3, keep: "제목 후보 3개 중 2개는 질문형으로", from: addDays(week, -11), due: week },
      { ...base, id: "demo-h2", channel: "ssam", metric: "avg", change: "첫 장면을 상황으로 열면 평균 시청이 는다", base: 118, hope: 135, need: 3, keep: "첫 장면은 늘 상황으로", from: addDays(week, -6), due: addDays(week, 14) },
      { ...base, id: "demo-h3", channel: "brandy", metric: "avg", change: "첫 10초에 결론을 먼저 말하면 평균 시청이 는다", base: 142, hope: 150, need: 3, keep: "원고 첫 문단에 결론 한 줄", from: addDays(week, -40), due: addDays(week, -14),
        verdict: "맞음", why: "3편 중 2편이 기대를 넘음", values: [{ title: "[예시] 지난 영상 9", value: 146 }, { title: "[예시] 지난 영상 10", value: 153 }, { title: "[예시] 지난 영상 11", value: 158 }], judgedBy: "리키", judgedAt: `${addDays(week, -14)}T01:00:00.000Z`, taskId: "demo-task" },
      { ...base, id: "demo-h4", channel: "think", metric: "ctr", change: "썸네일에 얼굴을 크게 넣으면 클릭률이 오른다", base: 3.8, hope: 4.2, need: 3, keep: "얼굴 크게", from: addDays(week, -40), due: addDays(week, -7),
        verdict: "틀림", why: "기준선과 비슷함", values: [{ title: "[예시] 지난 영상 7", value: 3.6 }, { title: "[예시] 지난 영상 8", value: 3.9 }, { title: "[예시] 지난 영상 9", value: 4 }], judgedBy: "리키", judgedAt: `${addDays(week, -7)}T01:00:00.000Z` },
    ] },
  };
}
