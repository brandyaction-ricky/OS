import type { PageGuideDefinition } from "../page-guides";

// Text from 00_개발지시서 부록 C. Kept apart from PAGE_GUIDES, whose count and snapshot are fixed by tests.
export const YOUTUBE_V1_GUIDES: Record<string, PageGuideDefinition> = {
  "/content/projects": { steps: ["새 프로젝트를 누르고 주제를 써요", "최근 6개만 보여요. 나머지는 검색해요", "줄을 누르면 그 프로젝트의 지금 단계가 열려요"], next: "/content/plan" },
  "/content/plan": { steps: ["주제 → 기획안 → 구성안 순서로 채워요", "주제와 기획안은 담당 PD가 컨펌하고, 대표는 알림을 받아요", "구성안은 컨펌 없이 제작으로 넘어가요"], next: "/content/make" },
  "/content/make": { steps: ["편집 완료 일정을 먼저 정해요", "진행 상태를 눌러 바꿔요", "최종본과 최종 썸네일 A · B를 올리면 완료돼요"], next: "/content/final-check" },
  "/content/final-check": { steps: ["영상을 멈추고 그 시간에 피드백을 남겨요", "썸네일 탭에서 A · B · C를 같이 봐요", "다 보면 최종 검토를 컨펌해요"], next: "/content/upload" },
  "/content/upload": { steps: ["1 ~ 5번 칸을 순서대로 채워요", "설명란은 내 AI로 만들고 다듬어요", "[업로드]를 한 번 누르면 유튜브와 백업이 같이 돼요"], next: "/content/schedule" },
  "/content/schedule": { steps: ["편집 완료와 업로드(예상)를 한눈에 봐요", "끌어서 날짜를 옮겨요", "업로드는 편집 완료보다 앞으로 못 옮겨요"], next: "/content/projects" },
  "/content/confirm": { steps: ["PD가 컨펌한 것이 새것부터 보여요", "보고 노트를 남기면 PD에게 알림이 가요", "꼭 필요할 때만 [결정 되돌리기]로 그 단계에 돌려보내요"], next: "/content/projects" },
  "/content/style-board": { steps: ["채널과 형식을 골라요", "왼쪽 창고에서 부품을 눌러 채널 묶음에 넣고, 부품마다 메모 한 줄을 써요", "기본값을 정하고 「이 묶음으로 확정」을 누르면 그 채널의 새 영상 기획표가 이 묶음에서 먼저 골라요"], next: "/content/projects" },
  "/content/finder": { steps: ["키워드와 나라를 넣고 [찾기]를 눌러요 (한 번에 50편, 검색 내역을 다시 열면 유튜브 한도를 쓰지 않아요)", "추천 찾기 버튼이나 필터로 좁히고, 기여도 · 성과도 · 노출 확률 칸 머리를 눌러 정렬해요", "쓸 영상을 체크해 [영상 수집]이나 [기획안 참고 영상으로]를 누르고, 안 볼 영상 · 채널은 제거해요"], next: "/content/projects" },
  "/content/music": { steps: ["「곡 올리기」로 mp3 · wav를 올리면 판정 대기에 들어와요", "듣고 나서 채널 · 형식을 고르고 오프닝 · 본론 · 엔딩 자리를 눌러요", "새 영상을 만들면 OS가 여기서 정한 곡을 골라 넣어요"], next: "/content/projects" },
  "/content/broll": { steps: ["창고 컴퓨터가 대표의 영상을 3~10초 클립으로 나눠 올리면 AI가 장면 태그를 붙여요", "장면으로 찾아 클립을 훑고, 기획표에 쓰면 안 되는 클립은 [빼 두기]를 눌러요", "관점 전달형 영상의 기획표는 내 AI가 여기 클립에서 골라요"], next: "/content/projects" },
  "/content/voice-dictionary": { steps: ["읽기 사전에 원래 말과 읽는 소리를 넣어요 (원고 · 자막은 그대로)", "「자동 수집 · 확인 필요」 줄은 맞음 · 고치기 · 지우기로 정리해요", "끊김 시험 문제는 음성 만드는 방식을 바꿀 때 모두 통과해야 하는 문장이에요"], next: "/content/projects" },
  "/content/links": { steps: ["브랜드·원본 주소·사용처를 넣고 유입 출처·마케팅 방식·캠페인명을 골라요 (없으면 바로 추가)", "[UTM 링크 만들기]를 누르면 링크 대장과 회사 문서에 남아요", "필요하면 [단축링크 만들기]로 마이인 단축 링크도 붙여요"], next: "/content/projects" },
  "/content/archive": { steps: ["텔레그램 아카이브 방에 링크나 사진을 올리면 1분 안에 카드로 들어와요 (같은 링크는 한 장에 「추가 언급」)", "위 주제 폴더와 방 · 사람 · 형식 · 기간으로 좁혀 갤러리로 훑어요", "카드에서 주제 폴더를 옮기거나 상태(검토함 · 주제 후보 · 사용함)를 바꿔요"], next: "/content/projects?view=discover" },
  "/content/overview": { steps: ["「작업·컨펌」에서 지금 할 일을 위에서부터 하나씩 끝내요", "「KPI」에서 기준선 아래로 내려간 숫자와 판정할 가설을 봐요", "「채널 현황」에서 채널마다 언제 무엇이 올라가는지 봐요"], next: "/content/projects" },
  "/content/card-canon": { steps: ["시험 묶음에 원본 3~5개를 넣어요", "[이 정본으로 다시 뽑기]로 지금 정본의 초안을 받아요", "칸을 눌러 평가표로 채점하고, 고칠 점을 보고 정본을 고쳐요"], next: "/content/projects?platform=card" },
  "/content/threads-canon": { steps: ["내가 확정한 스레드 주제를 시험 묶음에 3~5개 넣어요 (넣은 주제의 재료는 팀에 보여요)", "[이 정본으로 다시 뽑기]로 지금 정본의 글타래를 받아요", "칸을 눌러 정본의 검수 관문 여섯 가지로 채점하고, 고칠 점을 보고 정본을 고쳐요"], next: "/automation/topics" },
  "/content/column-canon": { steps: ["원고를 확정한 롱폼을 시험 묶음에 3~5개 넣어요", "[이 정본으로 다시 뽑기]로 지금 정본의 SEO 칼럼을 받아요", "칼럼을 올리는 작업자가 칸을 눌러 평가표 여섯 가지로 채점하고, 고칠 점을 보고 정본에 변경 제안을 보내요"], next: "/content/projects?platform=longform" },
  "/content/canon": { steps: ["만들 콘텐츠의 정본과 담당자를 확인해요", "현재 버전과 마지막 시험 버전을 비교해요", "달라진 정본은 해당 포맷에서 다시 시험해요"], next: "/content/card-canon" },
  "/content/script-canon": { steps: ["롱폼 구성안 단계에서 원고마다 두 번째 검수를 받아요", "정본 묶음마다 관문 2~6 통과율과 반려된 원고를 봐요", "원고 2편 이상에서 반려된 관문(정본 문제)을 보고 원고 정본을 고쳐요"], next: "/content/projects?platform=longform" },
  "/content/short-canon": { steps: ["대본을 확정한 숏폼을 시험 묶음에 3~5개 넣어요", "[이 정본으로 다시 뽑기]로 지금 정본의 대본을 받아요", "칸을 눌러 정본 판정 검사 여섯 가지로 채점하고, 고칠 점을 보고 정본을 고쳐요"], next: "/content/projects?platform=short" },
};
