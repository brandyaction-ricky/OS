// Topic and lead policy is versioned separately from the approved voice examples.
export const selectionEdition = 2;
export const storyAngles = ["identity", "reversal", "gesture", "consequence"];
export const topicBar = [
  "후보 수는 평가에 영향이 없다. 한 편도 통과시키지 않아도 된다. 일반 독자가 이미 AI가 해낼 줄 아는 일부터 가정한다.",
  "다음 중 실제 근거가 있는 것만 남긴다. identity는 그 결과를 만든 뜻밖의 정체, reversal은 예상을 뒤집은 결과나 계산, gesture는 흉내 내 보고 싶은 행동과 예상 밖 반응, consequence는 누가 어떤 선택을 바꾸게 되는지 분명한 변화다.",
  "녹취, 요약, 영수증 분류, 자막, 이미지·영상 생성처럼 평범한 기능에 즉시·자동·혼자·한 번에·장수·로컬을 붙여도 차별점이 생기지 않는다. 비교 대상과 달라진 결과를 구체적으로 못 짚거나 다른 앱으로 바꿔도 흔한 소개가 되면 보류한다.",
  "특이하다는 감상, 유명인이나 제품의 이름값, 기술 용어, 편리함만으로 통과시키지 않는다. 숨은 조건을 빼거나 가정·전망을 사실로 바꾸면 안 된다.",
  "입력한 값이 그대로 나오는 것, 재료를 넣으면 파일이 완성되는 것, 제작 방식이나 도구가 바뀌어도 보는 사람이 느끼는 결과가 그대로인 것은 ordinary다. 이미 아는 기능에서 생략된 수작업을 세는 것으로는 부족하다.",
].join("\n");
export const openingBar = [
  "영상도 제목도 안 본 사람이 친구에게 다시 말할 구체적인 의외성이나 자기 일처럼 느낄 반전을 첫 호흡에 보여 준다. 실제로 어떤 예상이 깨졌는지 적고, 감탄사나 ㅋㅋ는 빼도 성립해야 한다.",
  "먼저 서로 다른 관점 세 가지를 겨룬다. 도입 한 줄과 바로 다음 문장을 붙여 읽어 새 단서가 가장 강한 후보를 맨 앞에 둔다. 다음 문장은 누가 무엇을 입력했더니 어떻게 됐는지 또는 의외의 근거·수치·조건을 바로 보탠다. 핵심 조건은 뒤로 미루지 않는다.",
  "제품을 주어로 기능을 설명하거나 목록을 읊는 문장, 결과를 숨긴 질문, 영상 예고, 억지 감탄, 번역투를 보류한다. 다음 문장은 첫 줄을 바꿔 말하지 않는다. 어려운 명사는 풀어 쓰고 실제 인용이 아니면 따옴표를 지어내지 않는다.",
  "두 번째 문장에 새 정보가 있어도 앞부분을 첫 문장과 같은 설명으로 시작하지 않는다. 첫 문장의 행동과 결과를 그대로 되풀이한 뒤 제품 이름을 붙이면 탈락이다.",
].join("\n");

// Ranking hints only. A press release or an eye-catching keyword cannot pass a draft.
export function discoverySignal({ description = "" }) {
  const change =
    /\b(?:unexpected|outperformed|failed to|mistook|fooled|reversed|counterintuitive|before and after|no longer|instead of|changed (?:its|their) mind|from (?:a )?single (?:photo|image|drawing)|first time|blind test)\b|반전|착각|뒤집|인 줄|사진 한 장/iu;
  const touch =
    /\b(?:blink|gaze|eyebrow|pinch|tilt|gesture|puppet|webcam|handwriting|shadows?|fingertips?|sign language|braille|origami|robot arm|wheelchair|blind people|visually impaired|deaf)\b|표정|손끝|입모양|시각장애|수어|手势/iu;
  const routine =
    /(?:expense track|meeting (?:notes|transcri)|receipt (?:parser|scan)|pdf summar|voice dictation|chat with (?:your )?(?:pdf|docs)|todo list|video generator|ai note.tak)/iu;
  return (
    (change.test(description) ? 4 : 0) +
    (touch.test(description) ? 4 : 0) -
    (routine.test(description) ? 3 : 0)
  );
}
const compact = (value) =>
  value
    .normalize("NFKC")
    .replace(/[^\p{L}\p{N}]/gu, "")
    .toLowerCase();
export function distinctReason(expected, result) {
  if (![expected, result].every((v) => typeof v === "string" && compact(v).length >= 8 && /[가-힣]/u.test(v)))
    return false;
  const a = compact(expected),
    b = compact(result);
  return !a.includes(b) && !b.includes(a);
}
export function routineLead(text) {
  const s = compact(text);
  // Concessions such as "직접 만들지 않아도" are not evidence of a reversal.
  return (
    /(?:만|파일을|데이터를|사진을|자료를|문서를|글을)(?:올리|넣으?|업로드하|입력하|보내|주|붙여넣으?)(?:면|니|더니|니까|자마자|었더니|했더니).{0,16}(?:영상|이미지|광고|애니메이션|문서|보고서|슬라이드|자막|요약본)(?:이|가|으로|을|를|까지|도)?(?:바로|자동으로|직접|혼자서?|뚝딱|한번에)?(?:완성|생성|제작|나오|나옵|나왔|만[들듭]|바뀌|바뀝)/u.test(
      s,
    ) ||
    /(?:수치|값|숫자|데이터).{0,28}(?:똑같은|틀리지않고|그대로|정확히).{0,14}(?:나타|나옵|반영|옮겨|보여|읽어)/u.test(
      s,
    ) ||
    /(?:말하|말을하|말하면|음성|받아쓰).{0,25}(?:입력창|글자|텍스트|받아쓰|녹취)/u.test(s) ||
    /(?:영수증|지출|가계부|비용|상점금액|문의내용|회의록).{0,35}(?:분류|정리|요약|기록)/u.test(s) ||
    /^(?:와|이제|드디어|이젠)?(?:이)?ai(?:가|는|로|만으로|도).{0,33}(?:이미지|애니메이션|광고|슬라이드|동영상|영상|보고서|노래)(?:까지|을|를|도)?(?:바로|혼자서?|자동으로|직접|한번에|뚝딱)?(?:만[들듭]|생성|제작|완성)/u.test(
      s,
    ) ||
    /(?:단한번에|한번에|자동으로|실시간으로).{0,9}(?:처리|정리|요약|분류|대신|만들어)(?:해|해주|주|해보여주|해보여줍|해줍|줍|합|됩|해냅)(?:네요|니다|어요|죠)/u.test(
      s,
    )
  );
}
