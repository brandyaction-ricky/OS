"""관계 D01–D04 (가이드 87–91쪽): 겹치는 부분과 포함되는 범위. 겹침이 뜻을 가질 때만 원을 포갭니다; 겹친 넓이를 비율로 읽히게 하지 않습니다."""
import math
from diagram_r11 import kind, circle, text, node, mix, FILL, EDGE, LINE, INK, RED, WHITE

# OS side (lib/basic-diagrams.ts): what each item means, the reveal groups (step 0 shows with the scene, each later step on one
# reveal phrase), which items may take the 강조, and each item's letter limit.
SPEC = {
    "D01": {"items": ["첫 집단", "둘째 집단", "두 조건을 모두 만족하는 것"], "groups": [[0], [1], [2]], "focus": [2], "chars": [7, 7, 5]},
    "D02": {"items": ["처음 집단", "그중에서 빼는 집단", "빼고 남는 것 (처음 집단 이름 자리에 대신 섬)"],
            "groups": [[0], [1], [2]], "focus": [2], "chars": [8, 8, 8]},
    "D03": {"items": ["가장 큰 범주", "그 안의 작은 범주", "작은 범주 안의 한 사례"], "groups": [[0], [1], [2]], "focus": [2],
            "chars": [6, 5, 6]},
    "D04": {"items": ["사람 (누가)", "대상 (무엇을)", "행동 (어떻게·언제까지)", "셋이 합쳐진 결과 (가운데 작은 원)"],
            "groups": [[0], [1], [2, 3]], "focus": [0, 1, 2], "chars": [6, 6, 6, 3]},
}


def lens(ax, bx, cy, r, steps=60):
    """The outline of where two equal circles side by side overlap."""
    h = math.acos((bx - ax) / 2 / r)
    right_of_a = [(ax + r * math.cos(t), cy + r * math.sin(t)) for t in (-h + 2 * h * k / steps for k in range(steps + 1))]
    left_of_b = [(bx + r * math.cos(t), cy + r * math.sin(t)) for t in (math.pi - h + 2 * h * k / steps for k in range(steps + 1))]
    return right_of_a + left_of_b


@kind("D01")
def intersection(c):
    """교집합형 · items [첫 집단, 둘째 집단, 공통] — 기준 영상 03:20.3. 둘째 원은 흰 면, 공통은 강조 때 메인 레드로 채움."""
    (ax, bx), cy, r = (801, 1119), 515, 225
    with c.on(0) as d:
        if d:
            circle(d, ax, cy, r)
            text(d, c.items[0], ax - 95, cy, width=260)
    with c.on(1) as d:
        if d:
            circle(d, bx, cy, r, fill=WHITE)
            circle(d, ax, cy, r, fill=None)
            text(d, c.items[1], bx + 95, cy, width=260)
    with c.on(2) as d:
        if d:
            hot = c.hot(2)
            d.polygon(lens(ax, bx, cy, r), fill=mix(FILL, RED, hot), outline=EDGE, width=3)
            text(d, c.items[2], (ax + bx) / 2, cy, ink=mix(INK, WHITE, hot), width=bx - ax - 50)


def crescent(ax, bx, cy, r, steps=60):
    """The outline of what is left of circle a when the same-size circle b to its right is taken out."""
    h = math.acos((bx - ax) / 2 / r)
    outer = [(ax + r * math.cos(t), cy + r * math.sin(t)) for t in (h + (2 * math.pi - 2 * h) * k / steps for k in range(steps + 1))]
    inner = [(bx + r * math.cos(t), cy + r * math.sin(t)) for t in (math.pi + h - 2 * h * k / steps for k in range(steps + 1))]
    return outer + inner


@kind("D02")
def difference(c):
    """차집합형 · items [처음 집단, 빼는 집단, 남는 것] — 가이드 89쪽, 기준 영상 08:11.2. 빼는 원은 흰 면(처음 원의 테두리는 그 안에 남김),
    남는 것은 초승달 모양을 덮으며 처음 집단의 이름 자리에 대신 서고, 강조 때 메인 레드로 채움."""
    (ax, bx), cy, r = (811, 1109), 508, 219
    mid = (ax + bx) / 2 - r                                  # middle of what is left of the first circle
    with c.on(0) as d:
        if d:
            circle(d, ax, cy, r)
            text(d, c.items[0], mid, cy, width=230)
    with c.on(1) as d:
        if d:
            circle(d, bx, cy, r, fill=WHITE)
            circle(d, ax, cy, r, fill=None)
            text(d, c.items[1], bx + 70, cy, width=250)
    with c.on(2) as d:
        if d:
            hot = c.hot(2)
            d.polygon(crescent(ax, bx, cy, r), fill=mix(FILL, RED, hot), outline=mix(EDGE, RED, hot), width=3)
            circle(d, bx, cy, r, fill=None)
            text(d, c.items[2], mid, cy, ink=mix(INK, WHITE, hot), width=230)


@kind("D03")
def inclusion(c):
    """포함형 · items [큰 범주, 작은 범주, 사례] — 가이드 90쪽, 기준 영상 04:22.5(실제 완성 04:23.3). 바깥 원은 보조 면, 가운데 원은 흰 면,
    맨 안의 사례는 강조 때 메인 레드. 세 원은 아래쪽으로 모이고 이름은 각 원의 윗부분에 둠."""
    with c.on(0) as d:
        if d:
            circle(d, 960, 509, 237)
            text(d, c.items[0], 960, 328, width=999)
    with c.on(1) as d:
        if d:
            circle(d, 960, 546, 165, fill=WHITE)
            text(d, c.items[1], 960, 438, width=999)
    with c.on(2) as d:
        if d:
            hot = c.hot(2)
            circle(d, 960, 593, 100, fill=mix(FILL, RED, hot), outline=mix(EDGE, RED, hot))
            text(d, c.items[2], 960, 593, ink=mix(INK, WHITE, hot), width=180)


@kind("D04")
def combine(c):
    """세 요소 결합형 · items [사람, 대상, 행동, 결과] — 가이드 91쪽, 기준 영상 08:32.9. 세 원이 가운데 작은 결과 원(흰 면·레드 테두리·
    레드 글자)으로 선을 모음; 선은 원보다 먼저 나와 가운데 점에서 끝나고, 결과 원은 행동과 함께 덮음. 강조 원은 메인 레드."""
    (cx, cy), spots = (960, 445), [(667, 414), (1253, 414), (960, 678)]
    for i, (x, y) in enumerate(spots):
        with c.on(i) as d:
            if d:
                d.line([(x, y), (cx, cy)], fill=LINE, width=4)
        node(c, i, x, y, 108)
    with c.on(3) as d:
        if d:
            circle(d, cx, cy, 70, fill=WHITE, outline=RED)
            text(d, c.items[3], cx, cy, ink=RED, width=999)
