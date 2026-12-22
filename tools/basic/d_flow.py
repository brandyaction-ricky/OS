"""흐름 D09–D12 (가이드 97–101쪽): 순서대로 이어지는 행동, 갈라지고 모이는 길, 나란히 가는 두 과정.
기준 영상에서 메인 레드는 '지금 말하는 단계'에 있습니다: 새 단계가 나오면 앞 단계는 회색으로 돌아가고(D09·D10), 결과 칸은 나오면서 레드(D11).
강조(c.lit)가 오면 그 레드가 c.focus 항목으로 옮겨 갑니다."""
from diagram_r11 import kind, circle, box, text, arrow, mix, font, wrap, FILL, EDGE, LINE, INK, SUB, RED, WHITE

SPEC = {
    "D09": {"items": ["첫 행동", "다음 행동", "마지막 행동"], "groups": [[0], [1], [2]], "focus": [0, 1, 2],
            "chars": [12, 12, 12]},
    "D10": {"items": ["나누기 전 상황", "첫째 갈래", "둘째 갈래"], "groups": [[0], [1], [2]], "focus": [1, 2],
            "chars": [8, 9, 9]},
    "D11": {"items": ["첫째 자료", "둘째 자료", "셋째 자료", "자료를 모아 만든 하나의 결과"], "groups": [[0, 1, 2], [3]],
            "focus": [3], "chars": [13, 13, 13, 10]},
    "D12": {"items": ["첫째 과정 이름", "첫째 과정에서 하는 일", "둘째 과정 이름(레드로 보는 쪽)", "둘째 과정에서 하는 일",
                      "두 과정이 같은 조건 (· 로 나눠 세 개까지)", "두 과정이 함께 맞는 마지막 단계"],
            "groups": [[0, 1], [2, 3], [4], [5]], "focus": [], "chars": [8, 9, 8, 9, 24, 7]},
}


def now(c, i, cur):
    """How red item i is: cur (1 while it is the step being said), and at the 강조 the red moves to c.focus."""
    return cur if c.focus is None else cur * (1 - c.lit) + c.hot(i)


def tag(d, x0, y0, x1, y1, words, red, size=44, base=FILL, radius=0):
    """A labelled box (pill when radius) in 보조 면, main red with white words as red goes 0→1."""
    box(d, x0, y0, x1, y1, fill=mix(base, RED, red), radius=radius)
    text(d, words, (x0 + x1) / 2, (y0 + y1) / 2, size, mix(INK if base == FILL else WHITE, WHITE, red), width=x1 - x0 - 50)


@kind("D09")
def steps(c):
    """직선 단계형 · items 셋~다섯 (첫 행동 … 마지막 행동) — 디자이너 재편집본 (2026-12-22). 셋이면 번호 원 + 아래 라벨(02:26 · 03:15: 하나라도
    길면 셋 다 두 줄로 나눠 첫 줄 높이를 맞춤), 넷 · 다섯이면 글자가 든 알약을 화살표로 이음(00:42). 지금 말하는 단계만 메인 레드."""
    n = len(c.items)
    if n == 3:
        xs, cy, r, f = (536, 960, 1384), 463, 101, font("bold", 44)
        split = any(f.getlength(t) > 350 for t in c.items)
        for i, x in enumerate(xs):
            if i:
                with c.on(i - 1, i) as d:
                    if d:
                        arrow(d, [(xs[i - 1] + r + 11, cy), (x - r - 10, cy)], EDGE, 3, 20)
            with c.on(i) as d:
                if d:
                    red = now(c, i, 1 - c.alpha(i + 1))
                    circle(d, x, cy, r, fill=mix(FILL, RED, red), outline=mix(EDGE, RED, red))
                    text(d, "%02d" % (i + 1), x, cy, 54, mix(INK, WHITE, red))
                    for k, line in enumerate(wrap(c.items[i], f, 0) if split else [c.items[i]]):
                        d.text((x, 630 + k * 56), line, font=f, fill=mix(INK, RED, red), anchor="mm")
        return
    gap = 84 if n == 4 else 64
    w, cy = (1600 - gap * (n - 1)) / n, 480
    h = max(112, max(round(42 * 1.25) * len(wrap(t, font("bold", 42), w - 56)) for t in c.items) + 50)
    for i, words in enumerate(c.items):
        x = 160 + i * (w + gap)
        if i:
            with c.on(i - 1, i) as d:
                if d:
                    arrow(d, [(x - gap + 8, cy), (x - 8, cy)], LINE, 3, 18)
        with c.on(i) as d:
            if d:
                red = now(c, i, 1 - c.alpha(i + 1))
                box(d, x, cy - h / 2, x + w, cy + h / 2, fill=mix(WHITE, RED, red), outline=mix(LINE, RED, red), width=3, radius=min(56, h // 2))
                text(d, words, x + w / 2, cy, 42, mix(INK, WHITE, red), width=w - 56)


@kind("D10")
def branch(c):
    """분기형 · items [상황, 첫째 갈래, 둘째 갈래] — 기준 영상 00:52–00:59.7 (가이드 99쪽).
    왼쪽 원에서 꺾인 선이 오른쪽 두 칸으로 갈라짐. 새로 연 갈래가 메인 레드, 앞 갈래는 회색으로 돌아감."""
    cx, cy, r, fork, x0, x1 = 574, 492, 150, 842, 1010, 1468
    with c.on(0) as d:
        if d:
            circle(d, cx, cy, r)
            text(d, c.items[0], cx, cy, 46, width=2 * r - 50)
    for i, y in ((1, 371), (2, 613)):
        with c.on(0, i) as d:
            if d:
                d.line([(cx + r + 2, cy), (fork, cy)], fill=EDGE, width=3)
                arrow(d, [(fork, cy), (fork, y), (x0 - 12, y)], EDGE, 3, 20)
        with c.on(i) as d:
            if d:
                tag(d, x0, y - 55, x1, y + 55, c.items[i], now(c, i, 1 - c.alpha(i + 1)), 46)


@kind("D11")
def merge(c):
    """병합형 · items [자료 셋, 결과] — 기준 영상 16:19–16:21.4 (가이드 100쪽). 자료 세 칸은 장면과 함께, 묶음 선과
    결과 칸(메인 레드)은 다음 말에. 자료 칸은 회색 면 그대로."""
    ys, bar, rx0, rx1 = (380, 505, 629), 1076, 1186, 1517
    for i, y in enumerate(ys):
        with c.on(i) as d:
            if d:
                tag(d, 407, y - 47, 960, y + 47, c.items[i], now(c, i, 0), 40)
    with c.on(0, 1, 2, 3) as d:
        if d:
            for y in ys:
                d.line([(962, y), (bar, y)], fill=EDGE, width=3)
            d.line([(bar, ys[0]), (bar, ys[2])], fill=EDGE, width=3)
            arrow(d, [(bar, ys[1]), (rx0 - 10, ys[1])], EDGE, 3, 20)
    with c.on(3) as d:
        if d:
            tag(d, rx0, ys[1] - 62, rx1, ys[1] + 62, c.items[3], now(c, 3, 1))


@kind("D12")
def parallel(c):
    """병렬 진행형 · items [첫 과정, 그 일, 둘째 과정, 그 일, 같은 조건, 마지막 단계] — 기준 영상 14:26–14:32.6 (가이드 101쪽).
    두 줄이 같은 칸에 나란히: 첫 줄 #404040, 둘째 줄 메인 레드(색은 줄의 역할이라 강조 없음). 같은 조건은 아래 회색 글자."""
    for row, (y, ink) in enumerate(((389, LINE), (604, RED))):
        head, job = 2 * row, 2 * row + 1
        with c.on(head) as d:
            if d:
                tag(d, 387, y - 57, 774, y + 57, c.items[head], 0, base=ink)
        with c.on(job) as d:
            if d:
                arrow(d, [(793, y), (896, y)], ink, 4, 22)
                text(d, c.items[job], 1110, y, 44, ink, width=390)
        with c.on(job, 5) as d:
            if d:
                arrow(d, [(1308, y), (1400, y)], ink, 4, 22)
                text(d, c.items[5], 1435, y, 44, ink, width=320, anchor="lm")
    with c.on(4) as d:
        if d:
            text(d, "     ·     ".join(p.strip() for p in c.items[4].split("·")), 960, 717, 40, SUB, "medium", 1500)
