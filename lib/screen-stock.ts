// 「익숙한 화면」 재료 창고 (2026-12-23): the 움짤 and photos the render PCs keep beside the engine (SCREEN_ENGINE/stock: m/ frames, a/ photos),
// each with what it shows and where it is from. The AI names one by its key; the check (screen-storyboard.ts) turns the key into the frames or
// the file and writes the source line itself, so no credit is ever typed by an AI. Only material free to use commercially is listed
// (화면 스타일 정본 10절). To add one: put its frames or file in stock/ on every render PC, then add its line here.

/** A 움짤 = one continuous shot of a clip: twelve frames a second from `start`, `count` of them, repeated. */
export interface ScreenMoment { clip: string; start: number; count: number; about: string }
export interface ScreenSource { name: string; license: string; url: string }

const film = (title: string, year: number, id: string): ScreenSource => ({ name: `${title} (${year})`, license: "퍼블릭 도메인", url: `https://archive.org/details/${id}` });
const wiki = (file: string) => `https://commons.wikimedia.org/wiki/File:${file}`;
/** By the clip's name up to its underscore. */
const FILMS: Record<string, ScreenSource> = {
  h: film("How to Say No", 1951, "HowtoSay1951"), s: film("Speech: Stage Fright and What to Do About It", 1949, "SpeechSt1949"), y: film("Shy Guy", 1947, "ShyGuy1947"),
  smile: film("Shy Guy", 1947, "ShyGuy1947"), d: film("A Date with Your Family", 1950, "DateWith1950"), o: film("Office Etiquette", 1950, "OfficeEt1950"),
  w: film("What Makes a Good Party?", 1950, "WhatMake1950"), class: film("Maintaining Classroom Discipline", 1947, "Maintain1947"), a: film("As Others See Us", 1953, "AsOthers1953"),
};
const FOOD_CLIPS: Record<string, ScreenSource> = {
  c_soup: { name: "Fumikas Sagisavas", license: "CC0", url: wiki("Chicken_potato_soup.webm") }, c_latte: { name: "Anna Frodesiak", license: "CC0", url: wiki("Latte_art_leaf_-_01.ogv") },
  c_esp: { name: "Kjetil Ree", license: "CC0", url: wiki("Nespresso_machine.ogv") },
};
export const clipSource = (clip: string) => FOOD_CLIPS[clip] ?? FILMS[clip.split("_")[0]];

export const SCREEN_MOMENTS: Record<string, ScreenMoment> = {
  "억울한-호소": { clip: "h_plead", start: 16, count: 44, about: "젊은 남자가 간절하고 억울하게 말함" },
  "커지는-물음표": { clip: "s_q", start: 0, count: 108, about: "웅크린 남자 앞에 물음표가 커지고 늘어남 — 왜 그럴까" },
  "겁먹은-얼굴": { clip: "s_face", start: 0, count: 72, about: "불안하고 겁먹은 남자 얼굴" },
  "불안한-손": { clip: "s_hands", start: 20, count: 48, about: "숟가락을 만지작거리며 구부리는 손 — 초조함" },
  "크게-뜬-눈": { clip: "s_eyes", start: 36, count: 24, about: "두 눈이 화면 가득 — 놀람, 혼자 상상함" },
  "두려움-글자": { clip: "s_fear", start: 18, count: 42, about: "검은 화면에 떨리는 FEAR 글자 — 두려움" },
  "도는-시계": { clip: "s_clock", start: 18, count: 24, about: "벽시계 바늘이 빨리 돎 — 시간이 감" },
  "멍한-기다림": { clip: "s_clock", start: 43, count: 29, about: "신문을 보던 남자가 신문을 내리고 멍하니 앉음 — 기다림" },
  "활짝-웃음": { clip: "d_son", start: 36, count: 37, about: "젊은 남자가 편하게 웃음" },
  "흐뭇한-아버지": { clip: "d_smile", start: 31, count: 53, about: "중년 남자가 기분 좋게 웃으며 말함" },
  "가족-저녁": { clip: "d_smile", start: 0, count: 30, about: "식탁에 둘러앉은 가족" },
  "나눠-주기": { clip: "d_serve", start: 20, count: 88, about: "아버지가 음식을 덜어 나눠 줌 — 해 주는 사람" },
  "속상함": { clip: "d_upset", start: 32, count: 76, about: "젊은 여자가 속상해하며 고개를 돌림 — 서운함" },
  "쑥스러운-미소": { clip: "smile", start: 0, count: 36, about: "남학생이 착하게 웃음" },
  "혼자-앉음": { clip: "y_alone", start: 6, count: 90, about: "사물함 앞에 혼자 앉은 남학생 — 외로움, 눈치 봄" },
  "사물함-앞": { clip: "y_locker", start: 0, count: 108, about: "사물함 앞 학생들, 한 명만 따로 떨어짐" },
  "나가는-사람": { clip: "y_walk", start: 0, count: 58, about: "남자가 말을 마치고 방을 나감 — 멀어짐" },
  "남겨진-학생": { clip: "y_walk", start: 58, count: 26, about: "책상에 혼자 남은 남학생 옆모습" },
  "칭찬하는-사람": { clip: "o_lady", start: 0, count: 57, about: "여자가 웃으며 칭찬함" },
  "일-던지기": { clip: "o_throw", start: 24, count: 47, about: "남자가 동료 책상에 일감을 툭 놓음 — 떠넘기기" },
  "올려다봄": { clip: "o_throw", start: 102, count: 42, about: "앉은 여자가 선 남자를 올려다봄 — 당황, 눈치" },
  "서류-건네기": { clip: "o_give", start: 44, count: 64, about: "앉은 남자 앞에 서류를 들고 선 여자 — 일을 맡기거나 보고함" },
  "여럿이-모임": { clip: "w_laugh", start: 0, count: 44, about: "거실에 모여 웃고 떠드는 사람들" },
  "수다": { clip: "w_laugh", start: 46, count: 26, about: "친구 넷이 가까이 붙어 웃고 떠듦" },
  "떠나는-손님": { clip: "w_leave", start: 54, count: 90, about: "사람들이 인사하고 문밖으로 나감 — 떠남" },
  "설명하는-선생님": { clip: "class", start: 0, count: 41, about: "칠판 앞에서 손짓하며 설명함" },
  "줄-선-사람들": { clip: "a_queue", start: 0, count: 108, about: "줄 서서 기다리는 학생들(컬러)" },
  "국물-뜨기": { clip: "c_soup", start: 0, count: 108, about: "고기 국물을 숟가락으로 뜸(컬러)" },
  "라테-만들기": { clip: "c_latte", start: 0, count: 144, about: "라테에 우유로 그림을 그림(컬러)" },
  "커피-내리기": { clip: "c_esp", start: 0, count: 130, about: "커피가 잔에 떨어짐(컬러)" },
};

/** The photos kept in stock/a. The licence decides what the screen and the description must say (정본 10절). */
export const SCREEN_PHOTOS: Record<string, ScreenSource & { file: string }> = {
  "김치찌개": { file: "kjj.jpg", name: "Daderot", license: "CC0", url: wiki("Kimchi_jjigae_-_San_Francisco,_CA.jpg") },
  "김치찌개-정식": { file: "kjj2.jpg", name: "Andy Li", license: "CC0", url: wiki("Kimchi_jjigae_-_Kogi,_Brighton_2023-11-15.jpg") },
  "국밥": { file: "gukbap.jpg", name: "LWY", license: "CC BY 2.0", url: wiki("Korean.cuisine-Dwaeji.gukbap-01.jpg") },
  "돈가스": { file: "katsu.jpg", name: "妖精書士", license: "CC0", url: wiki("Cutlets_(Katsuretsu-an,_Yokohama).jpg") },
  "치즈돈가스": { file: "donk.jpg", name: "Jungyeon Min", license: "CC0", url: wiki("Cheese-dongaseu.jpg") },
  "파스타": { file: "pasta.jpg", name: "FitTasteTic", license: "CC BY-SA 2.0", url: wiki("Healthy_Spaghetti_bolognese.jpg") },
  "떡볶이": { file: "tteok.jpg", name: "Fumikas Sagisavas", license: "CC0", url: wiki("Korean_rice_cake_(tteokbokki).jpg") },
  "짜장면": { file: "jjajang.jpg", name: "Andy Li", license: "CC0", url: wiki("Jajangmyeon_-_Kogi_Korean_cuisine,_Brighton_2024-03-12.jpg") },
  "짬뽕": { file: "jjamppong1.jpg", name: "Jungyeon, 최광모", license: "CC0", url: "https://commons.wikimedia.org/" },
  "모둠회": { file: "fish.jpg", name: "Daderot", license: "CC0", url: wiki("Sashimi_dish_-_Tokyo,_Japan_-_DSC02158.JPG") },
  "치킨": { file: "chick.jpg", name: "Startandstar", license: "CC0", url: wiki("Korean_fried_chicken_240206.jpg") },
  "딸기케이크": { file: "cake.jpg", name: "Dennis Sylvester Hurd", license: "CC0", url: wiki("Strawberry_layer_cake.jpg") },
  "커피": { file: "coffee.jpg", name: "Daderot", license: "CC0", url: wiki("Coffee_-_Massachusetts.jpg") },
  "튀김기": { file: "freid.jpg", name: "Dr Juzam", license: "퍼블릭 도메인", url: wiki("Freidora.jpg") },
  "양팔저울": { file: "scale.jpg", name: "HelgeRieder", license: "CC0", url: wiki("360SilbrigeWaage1.jpg") },
  "연극-가면": { file: "mask.jpg", name: "Theatre mask mosaic, MAN Napoli", license: "퍼블릭 도메인", url: wiki("Theatre_mask_mosaic_MAN_Napoli_Inv9994.jpg") },
  "칼-융": { file: "jung.jpg", name: "Carl Jung (1910)", license: "퍼블릭 도메인", url: wiki("Jung_1910-rotated.jpg") },
  "알-리스": { file: "ries.jpg", name: "Mary Jane Starke", license: "CC BY-SA 4.0", url: wiki("Al_Ries.jpg") },
  "마이클-포터": { file: "porter.jpg", name: "Cmproject", license: "CC BY-SA 4.0", url: wiki("Michael_Porter_portrait.jpg") },
};
/** CC0, public domain, CC BY and CC BY-SA may be used in a video that earns money; NC and ND may not (정본 10절). */
export const screenLicenseOk = (license: string) => /^(cc0|public domain|퍼블릭 도메인|pd\b|cc[ -]by([ -]sa)?([ -]\d|$))/i.test(license.trim());
export const mustCredit = (license: string) => /^cc[ -]by/i.test(license.trim());
