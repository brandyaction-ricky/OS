import assert from "node:assert/strict";
import test from "node:test";
import { basisLine, basisOf, fitRefs, gateProblems, gateRefs, isOutlier, judged, lackProblems, offTopic, sameLanguage } from "../lib/youtube-process/ref-gate.ts";

const ref = (id, views, subscribers, seconds = 600) => ({ id, title: `제목 ${id}`, channel: "채널", views, subscribers, ratio: subscribers ? Math.round(views / subscribers * 10) / 10 : null,
  short: seconds < 60, seconds, thumbnail: "", url: "" });

test("관문 1: 3배 이상 · 5만 회 이상 · 구독자 확인 · 같은 형식만 남는다", () => {
  assert.equal(isOutlier(ref("a", 300_000, 100_000)), true);
  assert.equal(isOutlier(ref("b", 290_000, 100_000)), false, "2.9배");
  assert.equal(isOutlier(ref("c", 40_000, 1_000)), false, "5만 회 미만은 배수가 커도 뺀다");
  assert.equal(isOutlier(ref("d", 900_000, null)), false, "구독자를 모르면 세지 않는다");
  const found = [ref("long", 300_000, 50_000), ref("short", 300_000, 50_000, 45), ref("three-minute short", 300_000, 50_000, 170), ref("weak", 60_000, 50_000)];
  assert.deepEqual(gateRefs(found, false, 1, "고민 문장").map(r => [r.id, r.stage, r.query]), [["long", 1, "고민 문장"]]);
  assert.deepEqual(gateRefs(found, true, 2).map(r => r.id), ["short", "three-minute short"], "쇼츠는 3분까지 쇼츠로 따로 센다");
});

test("같은 언어: 한국어 문장은 한글 제목만, 영어 문장은 영어 제목만 남는다", () => {
  assert.equal(sameLanguage("착하고 순한데 진짜 기 센 사람들의 특징 7가지 | 심리학", "기 센 사람 특징"), true);
  assert.equal(sameLanguage("人生 공부: 한자가 섞인 한국어 제목", "인생 공부"), true, "한글이 있으면 한자가 섞여도 남긴다");
  assert.equal(sameLanguage("5 Reasons Why People Ignore You", "무시당하는 이유"), false, "한국어 문장에 영어 제목은 뺀다");
  assert.equal(sameLanguage("多重身份七零女主，嫁給高冷科研大佬", "결혼 고민"), false);
  assert.equal(sameLanguage("5 Reasons Why People Ignore You 🤯", "why people ignore you"), true);
  assert.equal(sameLanguage("무시당하는 이유 5가지", "why people ignore you"), false, "영어 문장에 한글 제목은 뺀다");
  assert.equal(sameLanguage("30 రోజుల్లో Respect సంపాదించు | Telugu Motivation", "earn respect"), false);
  assert.equal(sameLanguage("退職したい人へ", "quit job"), false);
});

test("관문 앞 거르기: 다른 언어 · 게임 · 음악 · 스포츠 · 숏드라마는 관문 1 전에 빠지고 따로 센다", () => {
  assert.equal(offTopic({ title: "What Happened To Every Forgotten Racing Game?", category: "20" }), true, "게임");
  assert.equal(offTopic({ title: "[웹드라마] 회사에서 생긴 일 EP.1", category: "24" }), true);
  assert.equal(offTopic({ title: "착하고 순한데 기 센 사람들의 특징 7가지", category: "22" }), false);
  assert.equal(offTopic({ title: "퇴사 고민" }), false, "분야를 모르면 제목만 본다");
  // 12-17 시험 편: 둘 다 인물·블로그(22)라 낱말로만 걸러진다
  assert.equal(offTopic({ title: "하룻밤 뜻밖의 인연으로 얽힌 배달부, 사실은 천하를 호령하던 은둔 고수?!", channel: "각성 리버스 극장", category: "22" }), true, "극장 채널");
  assert.equal(offTopic({ title: "최신 애니💥시즌1｜모두가 나를 무능한 아홉째 황자라고 비웃었지만", channel: "무한 애니", category: "22" }), true, "애니");
  assert.equal(offTopic({ title: "매출 1등 찍는 직원이 주말에 다치고 오면 생기는 일 #shorts", channel: "1분드라마모음zip" }), true, "드라마 채널");
  assert.equal(offTopic({ title: "Reborn with Power! But He's Hiding It | Supreme Alchemy", channel: "iQIYI Anime Asia" }), true, "anime");
  assert.equal(offTopic({ title: "애니어그램 4번 유형의 특징", channel: "성격 연구소", category: "22" }), false, "애니어그램은 남는다");
  assert.equal(offTopic({ title: "무시당하는 사람 특징 9가지", channel: "슈퍼썰", category: "22" }), false, "썰 채널은 남는다");
  assert.equal(offTopic({ title: "드라마 미생으로 본 직장 생활", channel: "회사생활연구소", category: "22" }), false, "제목의 드라마 한 낱말은 남는다");
  const found = [{ ...ref("ko", 300_000, 50_000), title: "퇴사 고민" }, { ...ref("zh", 300_000, 50_000), title: "全集【短剧】" },
    { ...ref("game", 300_000, 50_000), title: "Every Racing Game", category: "20" }, { ...ref("weak", 60_000, 50_000), title: "직장 고민" }];
  const fit = fitRefs(found, "퇴사 고민");
  assert.deepEqual([fit.kept.map(r => r.id), fit.dropped], [["ko", "weak"], 2], "관문 1에서 떨어질 영상은 여기서 세지 않는다");
  assert.deepEqual(gateRefs(fit.kept, false, 1).map(r => r.id), ["ko"]);
});

test("단계: 1단계는 같은 고민 5편, 내려가도 차례로, 4단계는 우리 채널 영상", () => {
  const refs = [...Array.from({ length: 6 }, (_, i) => ({ ...ref(`s1-${i}`, 300_000, 50_000), stage: 1 })), ...Array.from({ length: 3 }, (_, i) => ({ ...ref(`s2-${i}`, 300_000, 50_000), stage: 2 })),
    { ...ref("ours", 20_000, null), stage: 4, ctr: 9.1 }];
  const verdict = (n, same) => ({ n, same, reason: "이유" });
  const four = [1, 2, 3, 4].map(n => verdict(n, true));
  assert.match(gateProblems(refs, four, 1, [1])[0], /1단계 근거가 4편이에요.*2단계로 넓혀/);
  assert.deepEqual(gateProblems(refs, [...four, verdict(5, true)], 1, [1]), []);
  assert.match(gateProblems(refs, [...four, verdict(7, true)], 2, [1])[0], /2단계\(넓힌 고민\)를 action=search로 찾지 않았어요/);
  assert.deepEqual(gateProblems(refs, [...four, verdict(7, true)], 2, [1, 2]), [], "2단계는 1단계 통과분과 합쳐 5편");
  assert.match(gateProblems(refs, [verdict(11, true)], 1, [1])[0], /11번 영상은 없어요/);
  assert.match(gateProblems(refs, four, 4, [1, 2, 3, 4])[0], /우리 채널 영상이 없어요/);
  assert.deepEqual(gateProblems(refs, [verdict(10, true)], 4, [1, 2, 3, 4]), []);
  assert.deepEqual(basisOf(judged(refs, [verdict(1, true), verdict(2, false), verdict(7, true), verdict(10, true)]), 2).map(r => r.id), ["s1-0", "s2-0"], "4단계 영상은 1~3단계 근거가 아니다");
  assert.equal(judged([{ ...refs[0], same: true, reason: "기획안 판정" }], [])[0].reason, "기획안 판정", "이미 판정한 줄은 그대로");
});

test("「참고 영상 부족」은 2~4단계를 다 찾은 뒤에만, 화면 한 줄은 단계와 편수", () => {
  assert.equal(lackProblems([1, 2]).length, 2);
  assert.deepEqual(lackProblems([1, 2, 3, 4]), []);
  assert.equal(basisLine(1, 7), "1단계 같은 고민 · 근거 7편 (조회수 ÷ 구독자 3배 이상 · 5만 회 이상)");
  assert.match(basisLine(4, 1), /^4단계 우리 채널 · 근거 1편 \(우리 채널/);
});
