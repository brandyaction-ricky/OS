"""구조 D21–D24 (가이드 112–116쪽): 상위를 하위로 나누고, 한 대상과 주변을 잇고, 한 묶음을 층으로 나누고, 주변끼리도 잇습니다.
같은 수준끼리 화살표로 잇지 않습니다(순서로 읽힘). 선은 확인된 관계만, 굵기로 횟수를 나타내지 않습니다."""
from diagram_r11 import kind, text, circle, box, mix, FILL, EDGE, LINE, INK, RED, WHITE

SPEC = {
    "D21": {"items": ["나누기 전 위 질문", "첫 가지", "둘째 가지", "셋째 가지"],
            "groups": [[0, 1], [2], [3]], "focus": [1, 2, 3], "chars": [9, 7, 7, 7]},
    "D22": {"items": ["가운데 대상", "왼쪽에 이어지는 상대", "오른쪽에 이어지는 상대"],
            "groups": [[0], [1], [2]], "focus": [1, 2], "chars": [5, 5, 5]},
    "D23": {"items": ["맨 위 층(가장 넓은 묶음)", "가운데 층", "맨 아래 층(가장 좁은 핵심)"],
            "groups": [[0], [1], [2]], "focus": [2], "chars": [14, 12, 10]},
    "D24": {"items": ["가운데 대상", "첫 상대", "둘째 상대", "두 상대끼리 직접 하는 일"],
            "groups": [[0, 1], [2], [3]], "focus": [3], "chars": [4, 4, 4, 8]},
}


def pill(d, cx, cy, w, h, words, red=0.0):
    """The guide's rounded label: white face and grey edge, main red with white words when red is 1."""
    box(d, cx - w / 2, cy - h / 2, cx + w / 2, cy + h / 2, fill=mix(WHITE, RED, red), outline=mix(EDGE, RED, red), width=3, radius=h / 2)
    text(d, words, cx, cy, ink=mix(INK, WHITE, red), width=w - 40)


def spoke(d, a, b, r, fill=LINE):
    """A plain line between two circles of radius r, edge to edge."""
    (ax, ay), (bx, by) = a, b
    k = r / max(1.0, ((bx - ax) ** 2 + (by - ay) ** 2) ** 0.5)
    d.line([(ax + (bx - ax) * k, ay + (by - ay) * k), (bx - (bx - ax) * k, by - (by - ay) * k)], fill=fill, width=3)


@kind("D21")
def tree(c):
    """트리형 · items [위 질문, 가지 셋], focus = 강조할 가지 — 기준 영상 00:36.3(어떻게 팔까? → 인스타그램 광고·유튜브 콘텐츠·광고 문구),
    모양은 가이드 113쪽 알약. 막 열린 가지가 메인 레드(지금 읽는 것)이고, 강조 때는 focus 가지와 그 가지까지의 선만 레드."""
    xs, bar, top = (577, 960, 1343), 466, 536
    with c.on(0) as d:
        if d:
            d.line([(960, 386), (960, bar)], fill=LINE, width=3)
            pill(d, 960, 333, 404, 106, c.items[0])
    for k, x in enumerate(xs):
        i = k + 1
        with c.on(0, i) as d:
            if d:
                path = [(960, 386), (960, bar), (x, bar), (x, top)]
                d.line(path[1:], fill=LINE, width=3)
                if c.hot(i):
                    d.line(path, fill=mix(LINE, RED, c.hot(i)), width=3, joint="curve")
                newest = (1 - c.alpha(i + 1)) * (1 - c.lit)       # the branch just opened stays red until the next one opens
                pill(d, x, top + 53, 330, 106, c.items[i], min(1.0, c.hot(i) + newest))


@kind("D22")
def hub(c):
    """허브형 · items [가운데, 왼쪽, 오른쪽], focus = 강조할 관계 — 가이드 114쪽(응용 예시). 가운데는 처음부터 메인 레드,
    주변끼리는 잇지 않음; 강조 때 focus 쪽 선이 레드."""
    cy, r = 527, 128
    with c.on(0) as d:
        if d:
            circle(d, 960, cy, r, fill=RED, outline=RED)
            text(d, c.items[0], 960, cy, ink=WHITE, width=2 * r - 40)
    for i, x in ((1, 571), (2, 1349)):
        with c.on(0, i) as d:
            if d:
                spoke(d, (960, cy), (x, cy), r, mix(LINE, RED, c.hot(i)))
                circle(d, x, cy, r, fill=WHITE)
                text(d, c.items[i], x, cy, width=2 * r - 40)


@kind("D23")
def layers(c):
    """레이어형 · items [위 층, 가운데 층, 아래 층] — 기준 영상 05:40.4(맡긴 옷 → 팔고 남은 옷 → 반송할 옷). 위에서 아래로 좁아지는
    가운데 맞춤 띠, 층을 잇는 화살표 없음; 셋째 층이 강조 때 메인 레드."""
    for i, (w, face, ink) in enumerate(((1008, FILL, INK), (786, LINE, WHITE), (562, LINE, WHITE))):
        y0, hot = 318 + 139 * i, c.hot(i)
        with c.on(i) as d:
            if d:
                box(d, 960 - w / 2, y0, 960 + w / 2, y0 + 124, fill=mix(face, RED, hot))
                text(d, c.items[i], 960, y0 + 62, ink=mix(ink, WHITE, hot), width=w - 60)


@kind("D24")
def network(c):
    """연결망형 · items [가운데, 첫 상대, 둘째 상대, 둘 사이의 일] — 가이드 116쪽(응용 예시). 가운데는 #404040 원, 두 상대를 잇는
    선과 그 위 말이 강조 때 메인 레드(주변끼리 직접 연결)."""
    hub, left, right, r = (960, 399), (633, 639), (1287, 639), 108
    for i, p in ((1, left), (2, right)):
        with c.on(0, i) as d:
            if d:
                spoke(d, hub, p, r)
    with c.on(1, 2, 3) as d:
        if d:
            hot = c.hot(3)
            spoke(d, left, right, r, mix(LINE, RED, hot))
            text(d, c.items[3], 960, 590, ink=mix(INK, RED, hot), width=400)
    with c.on(0) as d:
        if d:
            circle(d, *hub, r, fill=LINE, outline=LINE)
            text(d, c.items[0], *hub, ink=WHITE, width=2 * r - 30)
    for i, p in ((1, left), (2, right)):
        with c.on(i) as d:
            if d:
                circle(d, *p, r, fill=WHITE)
                text(d, c.items[i], *p, width=2 * r - 30)
