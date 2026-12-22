// 베마이 사물 그림 (2026-12-22): plain line drawings for the O01–O03 screens, drawn into tools/basic/objects/<key>.png by
// tools/basic/objects/build.mjs — lucide icons (ISC, already in this app) with a thinner line, plus four of our own (diffuser · weave · phone-battery-out · phone-battery-in).
// The scene names a key; the renderer colours the line. Add a line here and run build.mjs to add a drawing.
export const BASIC_OBJECTS: Record<string, string> = {
  // 가게 · 상품
  diffuser: "디퓨저", "spray-can": "스프레이 병", milk: "우유 · 음료 병", "pill-bottle": "영양제 통", wine: "와인잔", "cup-soda": "음료 컵", coffee: "커피잔", sandwich: "샌드위치", pizza: "피자", cake: "케이크",
  croissant: "빵", shirt: "옷", glasses: "안경", watch: "손목시계", gem: "보석", crown: "왕관", gift: "선물 상자", "shopping-bag": "쇼핑백", "shopping-cart": "장바구니 카트", "shopping-basket": "장바구니",
  store: "가게", package: "택배 상자", "package-open": "열린 상자", truck: "배송 트럭", warehouse: "창고", tag: "가격표", ticket: "쿠폰", "receipt-text": "영수증", "credit-card": "카드", wallet: "지갑",
  banknote: "지폐", coins: "동전", "piggy-bank": "저금통", scale: "저울", weave: "엮은 무늬",
  // 기기 · 화면
  smartphone: "휴대폰", "smartphone-charging": "충전 중인 휴대폰", "phone-battery-out": "배터리를 빼는 휴대폰", "phone-battery-in": "배터리가 안에 든 휴대폰", battery: "빈 배터리", "battery-full": "가득 찬 배터리", plug: "충전 코드", laptop: "노트북", monitor: "모니터", tv: "텔레비전", camera: "카메라", video: "영상 카메라",
  mic: "마이크", headphones: "헤드폰", printer: "프린터", keyboard: "키보드", "mouse-pointer-click": "클릭", "app-window": "웹 화면", "qr-code": "큐아르 코드",
  // 일 · 문서
  "file-text": "문서", files: "문서 뭉치", "clipboard-list": "할 일 목록", "notebook-pen": "공책과 펜", pencil: "연필", "pen-tool": "디자인 펜", palette: "물감 팔레트", brush: "붓", scissors: "가위", ruler: "자",
  calculator: "계산기", calendar: "달력", clock: "시계", hourglass: "모래시계", "alarm-clock": "알람 시계", briefcase: "서류 가방", "id-card": "사원증", handshake: "악수", stamp: "도장", folder: "폴더", trash: "쓰레기통",
  // 마케팅 · 소통
  megaphone: "확성기", search: "돋보기", star: "별점", heart: "하트", "thumbs-up": "좋아요", "message-circle": "말풍선", "message-square-text": "댓글", mail: "편지", bell: "알림 종", phone: "전화기", newspaper: "신문",
  "chart-line": "꺾은선 그래프", "chart-column": "막대 그래프", target: "과녁", magnet: "자석", filter: "깔때기", trophy: "트로피", lightbulb: "전구", key: "열쇠", lock: "자물쇠", link: "연결 고리",
  // 사람 · 장소 · 그 밖
  type: "글자 모양(폰트)", "gamepad-2": "게임기", user: "사람", users: "사람들", baby: "아기", footprints: "발자국", house: "집", building: "건물", factory: "공장", school: "학교", map: "지도", "map-pin": "위치 표시", car: "자동차", bike: "자전거", plane: "비행기", ship: "배",
  umbrella: "우산", sofa: "소파", bed: "침대", bath: "욕조", lamp: "스탠드", "door-open": "열린 문", book: "책", "graduation-cap": "학사모", dumbbell: "아령", leaf: "잎", sprout: "새싹", flower: "꽃", "tree-pine": "나무",
  flame: "불꽃", droplet: "물방울", sun: "해", moon: "달", cloud: "구름", puzzle: "퍼즐 조각", blocks: "블록", layers: "겹친 층", hammer: "망치", wrench: "렌치", compass: "나침반", anchor: "닻", rocket: "로켓", bone: "뼈다귀", cat: "고양이", dog: "강아지",
};
