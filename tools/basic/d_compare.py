"""비교 D05–D08 (가이드 92–96쪽): 차이와 변화, 두 기준의 균형. 같은 기준으로 견주고, 색은 지금 읽는 쪽만 가리킵니다."""
import math
from diagram_r11 import kind, node, text, box, arrow, circle, mix, LINE, EDGE, INK, SUB, RED, PALE, WHITE

SPEC = {
    "D05": {"items": ["두 쪽에 똑같이 던지는 질문", "왼쪽 이름", "오른쪽 이름", "왼쪽의 답", "오른쪽의 답"],
            "groups": [[0, 1, 2], [3], [4]], "focus": [3, 4], "chars": [14, 8, 8, 10, 10]},
    "D06": {"items": ["이전 기준", "바뀐 계기 (화살표 위)", "새 기준"], "groups": [[0], [1], [2]], "focus": [2], "chars": [8, 8, 8]},
    "D07": {"items": ["왼쪽 일", "오른쪽 일"], "groups": [[0], [1]], "focus": [0, 1], "chars": [6, 6]},
    "D08": {"items": ["가로축 (오른쪽으로 갈수록 높음)", "세로축 (위로 갈수록 높음)", "가로축만 높은 오른쪽 아래 칸의 한 사례"],
            "groups": [[0], [1], [2]], "focus": [], "chars": [7, 7, 8]},
}


@kind("D05")
def contrast(c):
    """대조형 · items [질문, 왼쪽 이름, 오른쪽 이름, 왼쪽 답, 오른쪽 답] — 가이드 93쪽(기준 영상 14:57.5는 점 격자 변형이라 쓰지 않음).
    같은 질문 아래 두 칸; 지금 읽는 쪽(마지막에 나온 답, 강조 때는 focus 쪽)만 옅은 레드 면·레드 테두리·레드 답."""
    a3, a4, f = c.alpha(3), c.alpha(4), c.lit if c.focus in (3, 4) else 0.0
    reading = (a3 * (1 - a4) * (1 - f) + f * (c.focus == 3), a4 * (1 - f) + f * (c.focus == 4))
    for side, (x0, x1) in enumerate(((444, 899), (1021, 1476))):
        red, cx = reading[side], (x0 + x1) / 2
        with c.on(1 + side) as d:
            if d:
                box(d, x0, 340, x1, 590, fill=mix(WHITE, PALE, red), outline=mix(EDGE, RED, red), width=3, radius=10)
                text(d, c.items[1 + side], cx, 400, 40, SUB, "medium", width=999)
        with c.on(3 + side) as d:
            if d:
                text(d, c.items[3 + side], cx, 500, ink=mix(INK, RED, red), width=x1 - x0 - 50)
    with c.on(0) as d:
        if d:
            text(d, c.items[0], 960, 680, ink=RED, width=999)


@kind("D06")
def before_after(c):
    """전후형 · items [이전 기준, 계기, 새 기준] — 가이드 94쪽, 기준 영상 10:56.2(같은 줄의 왼쪽→오른쪽, 화살표). 둥근 칸 둘 사이 화살표,
    계기는 화살표 위 작은 회색 글자, 새 기준은 강조 때 메인 레드로 채움."""
    cy, h = 500, 55
    with c.on(0) as d:
        if d:
            box(d, 400, cy - h, 800, cy + h, fill=WHITE, outline=LINE, width=3, radius=h)
            text(d, c.items[0], 600, cy, width=360)
    with c.on(1) as d:
        if d:
            arrow(d, [(830, cy), (1090, cy)], width=4, head=18)
            text(d, c.items[1], 960, cy - 62, 40, SUB, "medium", width=999)
    with c.on(2) as d:
        if d:
            hot = c.hot(2)
            box(d, 1120, cy - h, 1520, cy + h, fill=mix(WHITE, RED, hot), outline=mix(LINE, RED, hot), width=3, radius=h)
            text(d, c.items[2], 1320, cy, ink=mix(INK, WHITE, hot), width=360)


@kind("D08")
def matrix(c):
    """2×2 매트릭스형 · items [가로축, 세로축, 한 사례] — 가이드 96쪽(응용 예시, 영상에 없음). 가로축 다음 세로축이 그려지고, 사례 하나만
    오른쪽 아래 칸(가로축만 높음)에 메인 레드 점과 레드 글자로 찍힘. 점은 가상 사례라 위치가 수치를 뜻하지 않음."""
    with c.on(0) as d:
        if d:
            arrow(d, [(530, 487), (1390, 487)], width=3, head=16)
            text(d, c.items[0], 1412, 487, anchor="lm", width=999)
    with c.on(1) as d:
        if d:
            arrow(d, [(960, 703), (960, 323)], width=3, head=16)
            text(d, c.items[1], 938, 318, anchor="rm", width=999)
    with c.on(2) as d:
        if d:
            circle(d, 1165, 597, 17, fill=RED, outline=None)
            text(d, c.items[2], 1165, 663, ink=RED, width=999)


@kind("D07")
def balance(c):
    """균형형 · items [왼쪽, 오른쪽], focus = 더 급한 쪽 — 기준 영상 02:05.8–02:12.7. 강조 때 그쪽으로 5° 기울고 메인 레드로 채움."""
    cx, beam_y, half, r = 960, 581, 482, 120
    tilt = c.lit * math.radians(5) * {0: -1, 1: 1}.get(c.focus, 0)
    cos, sin = math.cos(tilt), math.sin(tilt)
    with c.on(1) as d:
        if d:
            d.line([(cx - half * cos, beam_y - half * sin), (cx + half * cos, beam_y + half * sin)], fill=INK, width=8)
            d.polygon([(cx, beam_y + 6), (cx - 63, 710), (cx + 63, 710)], fill=LINE)
    for i, dx in ((0, -330), (1, 330)):
        x, y = cx + dx * cos, beam_y + dx * sin               # where the ball rests on the beam
        node(c, i, x + (r + 4) * sin, y - (r + 4) * cos, r)
