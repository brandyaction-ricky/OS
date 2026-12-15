"""대응과 경로 D25–D28 (가이드 117–121쪽): 번호마다 짝, 세 조건의 겹침, 갈라지는 두 경로, 중심에서 멀어지는 범위.
지금 읽는 짝(경로)만 메인 레드이고, 다음 것이 나오면 앞의 것은 보조 색으로 돌아갑니다. 넓이·거리를 수치로 읽히게 하지 않습니다."""
import math
from diagram_r11 import kind, circle, box, text, arrow, mix, INK, SUB, FILL, EDGE, RED, WHITE

SPEC = {
    "D25": {"items": ["첫째 질문", "첫째 답", "둘째 질문", "둘째 답", "셋째 질문", "셋째 답"],
            "groups": [[0, 1], [2, 3], [4, 5]], "focus": [1, 3, 5], "chars": [5, 12, 5, 12, 5, 12]},
    "D26": {"items": ["첫 조건", "둘째 조건", "셋째 조건 (나오면 세 조건이 모두 겹치는 곳을 강조)"],
            "groups": [[0], [1], [2]], "focus": [2], "chars": [5, 5, 5]},
    "D27": {"items": ["공통 출발점", "위 경로의 조건", "위 경로의 결과", "아래 경로의 조건", "아래 경로의 결과"],
            "groups": [[0], [1, 2], [3, 4]], "focus": [], "chars": [5, 5, 4, 5, 4]},
    "D28": {"items": ["가장 안쪽: 내가 정하는 것", "가운데 범위", "가장 바깥 범위"],
            "groups": [[0], [1], [2]], "focus": [], "chars": [4, 5, 7]},
}


def newest(c, i, nxt=None):
    """How red item i is: red while it is the newest shown (fades as item nxt appears); at the 강조 only the focus stays red."""
    amt = 1.0 - (c.alpha(nxt) if nxt is not None else 0.0)
    if c.focus is not None:
        amt *= 1.0 - c.lit
    return max(amt, c.hot(i))


@kind("D25")
def number_pairs(c):
    """번호 대응표형 · items [질문1, 답1, 질문2, 답2, 질문3, 답3] — 기준 영상 00:30.9 (표 기하), 가이드 118쪽 (01 질문 | 답).
    왼쪽 칸은 검정 면에 흰 번호·질문, 오른쪽 답은 최신 줄만 메인 레드, 이전 줄은 보조 면에 회색 글씨."""
    for k in range(3):
        y0 = 277 + 148 * k
        with c.on(2 * k) as d:
            if d:
                box(d, 462, y0, 772, y0 + 123, fill=INK)
                text(d, "%02d  %s" % (k + 1, c.items[2 * k]), 617, y0 + 61, 40, WHITE, width=270)
        with c.on(2 * k + 1) as d:
            if d:
                hot = newest(c, 2 * k + 1, 2 * k + 3 if k < 2 else None)
                box(d, 777, y0, 1451, y0 + 123, fill=mix(FILL, RED, hot))
                text(d, c.items[2 * k + 1], 1114, y0 + 61, 48, mix(SUB, WHITE, hot), width=634)


def triple(centres, r, steps=360):
    """Outline of where three equal circles all overlap (convex, so points sorted by angle make the polygon)."""
    pts = []
    for ax, ay in centres:
        for k in range(steps):
            t = 2 * math.pi * k / steps
            x, y = ax + r * math.cos(t), ay + r * math.sin(t)
            if all((x - bx) ** 2 + (y - by) ** 2 <= r * r + 1 for bx, by in centres):
                pts.append((x, y))
    mx, my = sum(p[0] for p in pts) / len(pts), sum(p[1] for p in pts) / len(pts)
    return sorted(pts, key=lambda p: math.atan2(p[1] - my, p[0] - mx))


@kind("D26")
def triple_intersection(c):
    """삼중 교집합형 · items [조건1, 조건2, 조건3] — 가이드 119쪽(응용 예시). 빈 원 셋, 강조 때 셋이 모두 겹친 곳만 메인 레드.
    둘만 겹친 곳은 칠하지 않습니다."""
    r = 190
    centres = [(960, 469), (960 - 120, 645), (960 + 120, 645)]
    labels = [(960, 469 - 0.5 * r), (960 - 120 - 0.39 * r, 645 + 0.22 * r), (960 + 120 + 0.39 * r, 645 + 0.22 * r)]
    with c.on(0, 1, 2) as d:
        if d and c.focus is not None and c.lit > 0:
            d.polygon(triple(centres, r), fill=mix("#FAFAFA", RED, c.lit))
    for i, ((x, y), (lx, ly)) in enumerate(zip(centres, labels)):
        with c.on(i) as d:
            if d:
                circle(d, x, y, r, fill=None)
                text(d, c.items[i], lx, ly, width=220)


@kind("D27")
def two_paths(c):
    """이중 경로형 · items [출발, 위 조건, 위 결과, 아래 조건, 아래 결과] — 기준 영상 06:10.7 (옷 반송 → 짐 줄이기 → 부담 /
    제값 받기 → 안심). 원과 꺾인 화살표, 결과 원은 나올 때부터 메인 레드."""
    sx, sy, sr, bx = 537, 508, 119, 744
    with c.on(0) as d:
        if d:
            circle(d, sx, sy, sr)
            text(d, c.items[0], sx, sy, width=sr * 2 - 40)
    for cond, end, y in ((1, 2, 373), (3, 4, 640)):
        with c.on(0, cond) as d:
            if d:
                d.line([(sx + sr, sy), (bx, sy)], fill=EDGE, width=3)
                arrow(d, [(bx, sy), (bx, y), (852, y)], fill=EDGE, width=3, head=18)
        with c.on(cond) as d:
            if d:
                circle(d, 960, y, 103)
                text(d, c.items[cond], 960, y, 40, width=176)
        with c.on(cond, end) as d:
            if d:
                arrow(d, [(1071, y), (1223, y)], fill=EDGE, width=3, head=18)
        with c.on(end) as d:
            if d:
                circle(d, 1339, y, 107, fill=RED, outline=RED)
                text(d, c.items[end], 1339, y, ink=WHITE, width=184)


@kind("D28")
def concentric(c):
    """동심원형 · items [안쪽, 가운데, 바깥] — 가이드 121쪽(응용 예시). 안쪽 원은 메인 레드, 가운데 흰 면, 바깥 보조 면;
    바깥 범위가 나중에 나와도 안쪽 원 아래에 깔리고, 이미 나온 원은 크기가 그대로입니다."""
    cx, cy, radii = 960, 545, (97, 178, 270)
    for i, fill in ((2, FILL), (1, WHITE)):
        with c.on(i) as d:
            if d:
                circle(d, cx, cy, radii[i], fill=fill)
                text(d, c.items[i], cx, cy - (radii[i] + radii[i - 1]) / 2, 40, width=220 if i == 1 else 2 * radii[1])
    with c.on(0) as d:
        if d:
            circle(d, cx, cy, radii[0], fill=RED, outline=RED)
            text(d, c.items[0], cx, cy, ink=WHITE, width=radii[0] * 2 - 24)
