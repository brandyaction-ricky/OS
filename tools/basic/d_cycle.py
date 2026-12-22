"""순환 D13–D16 (가이드 102–106쪽): 처음으로 돌아가는 고리, 결과로 앞 단계를 고치는 선, 하나에서 퍼지고 여럿에서 모이는 모양.
레드 규칙은 흐름(d_flow.now)과 같습니다: 지금 말하는 칸이 메인 레드이고, 강조가 오면 그 레드가 c.focus로 옮겨 갑니다.
고리를 닫는 선(D13·D14)과 퍼지고 모이는 선(D15·D16)은 늘 메인 레드입니다."""
from diagram_r11 import kind, circle, box, text, arrow, mix, FILL, EDGE, LINE, INK, RED, WHITE
from d_flow import now, tag

SPEC = {
    "D13": {"items": ["처음 행동", "다음 행동", "그다음 행동", "처음으로 돌아가게 만드는 행동"], "groups": [[0], [1], [2], [3]],
            "focus": [0, 1, 2, 3], "chars": [8, 8, 8, 8]},
    "D14": {"items": ["처음 한 일", "돌아온 결과", "결과를 보고 고친 것", "고쳐서 다시 하는 일(돌아가는 선 위 글자)"],
            "groups": [[0], [1], [2, 3]], "focus": [0, 1, 2], "chars": [8, 8, 8, 13]},
    "D15": {"items": ["하나의 소재", "첫째 쓰는 곳", "둘째 쓰는 곳", "셋째 쓰는 곳"], "groups": [[0, 1], [2], [3]],
            "focus": [0, 1, 2, 3], "chars": [7, 7, 7, 7]},
    "D16": {"items": ["첫째 단서", "둘째 단서", "두 단서가 모이는 하나"], "groups": [[0], [1], [2]], "focus": [0, 1, 2],
            "chars": [8, 8, 12]},
}

PILL = 194, 53                        # half width, half height of the 기준 영상 pill (388×106)


def pill(c, i, x, y, cur):
    with c.on(i) as d:
        if d:
            tag(d, x - PILL[0], y - PILL[1], x + PILL[0], y + PILL[1], c.items[i], now(c, i, cur), radius=PILL[1])


def disc(c, i, x, y, r, cur):
    with c.on(i) as d:
        if d:
            red = now(c, i, cur)
            circle(d, x, y, r, fill=mix(FILL, RED, red), outline=mix(EDGE, RED, red))
            text(d, c.items[i], x, y, ink=mix(INK, WHITE, red), width=2 * r - 40)


def link(d, a, b, gap_a, gap_b, head=0):
    """A red line from circle a toward circle b, cut gap_a/gap_b short of their centres; a head at b when head."""
    (ax, ay), (bx, by) = a, b
    n = ((bx - ax) ** 2 + (by - ay) ** 2) ** 0.5
    ux, uy = (bx - ax) / n, (by - ay) / n
    pts = [(ax + ux * gap_a, ay + uy * gap_a), (bx - ux * gap_b, by - uy * gap_b)]
    arrow(d, pts, RED, 3, head) if head else d.line(pts, fill=RED, width=3)


@kind("D13")
def cycle(c):
    """순환형 · items 네 칸, 시계 방향 — 기준 영상 16:35–16:42.1 (가이드 103쪽). 회색 알약 넷이 네모 고리로 이어지고,
    지금 말하는 칸이 메인 레드. 마지막 칸이 나올 때 처음으로 돌아가는 레드 화살표가 고리를 닫습니다."""
    (l, r), (t, b) = (623, 1298), (375, 632)
    spots = [(l, t), (r, t), (r, b), (l, b)]
    for i, (x, y) in enumerate(spots):
        pill(c, i, x, y, 1 - c.alpha(i + 1))
    for i, pts in ((1, [(l + 205, t), (r - 208, t)]), (2, [(r, t + 58), (r, b - 65)]), (3, [(r - 208, b), (l + 205, b)])):
        with c.on(i - 1, i) as d:
            if d:
                arrow(d, pts, EDGE, 3, 20)
    with c.on(0, 3) as d:
        if d:
            arrow(d, [(l, b - 60), (l, t + 61)], RED, 3, 20)


@kind("D14")
def feedback(c):
    """피드백형 · items [처음 한 일, 결과, 고친 것, 다시 하는 일] — 디자이너 재편집본 04:00 (2026-12-22, 전에는 네모 고리).
    한 줄 알약 셋을 화살표로 잇고, 고친 칸에서 아래로 내려가 처음 칸으로 돌아오는 레드 선. 선 위에 무엇을 다시 하는지 레드 글자."""
    w, gap, cy, h, low = 388, 118, 440, 112, 690
    xs = [960 + (i - 1) * (w + gap) for i in range(3)]
    for i, x in enumerate(xs):
        if i:
            with c.on(i - 1, i) as d:
                if d:
                    arrow(d, [(x - w / 2 - gap + 10, cy), (x - w / 2 - 10, cy)], LINE, 3, 18)
        with c.on(i) as d:
            if d:
                red = now(c, i, 1 - c.alpha(i + 1))
                box(d, x - w / 2, cy - h / 2, x + w / 2, cy + h / 2, fill=mix(WHITE, RED, red), outline=mix(LINE, RED, red), width=3, radius=h // 2)
                text(d, c.items[i], x, cy, 42, mix(INK, WHITE, red), width=w - 56)
    with c.on(2, 3) as d:
        if d:
            arrow(d, [(xs[2], cy + h / 2 + 14), (xs[2], low), (xs[0], low), (xs[0], cy + h / 2 + 14)], RED, 4, 20)
            text(d, c.items[3], 960, low - 46, 44, RED, width=900)


@kind("D15")
def spread(c):
    """확산형 · items [소재, 쓰는 곳 셋] — 기준 영상 10:59–11:04 (가이드 105쪽). 가운데 메인 레드 원에서 왼쪽·오른쪽·아래
    회색 원으로 레드 선이 뻗음(영상은 화살촉 없이 선)."""
    hub, hr, r = (960, 418), 112, 103
    for i, xy in ((1, (553, 379)), (2, (1366, 379)), (3, (960, 694))):
        with c.on(0, i) as d:
            if d:
                link(d, hub, xy, hr, r)
        disc(c, i, *xy, r, 0)
    disc(c, 0, *hub, hr, 1)


@kind("D16")
def converge(c):
    """수렴형 · items [단서 둘, 모이는 하나] — 기준 영상 07:21–07:25.9 (가이드 106쪽). 위 양쪽 회색 원에서 아래 가운데
    메인 레드 원으로 레드 화살표가 모임."""
    sink, sr, r = (960, 580), 145, 123
    for i, xy in ((0, (588, 382)), (1, (1332, 382))):
        disc(c, i, *xy, r, 0)
        with c.on(i, 2) as d:
            if d:
                link(d, xy, sink, r + 8, sr + 8, 20)
    disc(c, 2, *sink, sr, 1)
