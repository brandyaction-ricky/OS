"""위계 D17–D20 (가이드 107–111쪽): 아래가 위를 받치거나, 단계를 지날수록 줄거나, 한 단씩 오르거나, 위로 쌓입니다.
층의 넓이·높이는 범주의 순서만 뜻합니다(수치·우열 아님). 첫 층은 보조 면, 둘째 층은 #404040, 셋째 층이 강조 때 메인 레드가 됩니다."""
from diagram_r11 import kind, text, box, mix, FILL, LINE, INK, RED, WHITE

SPEC = {
    "D17": {"items": ["맨 아래 바탕이 되는 일", "그 위에 쌓이는 일", "맨 위에 서는 역할 이름"],
            "groups": [[0], [1], [2]], "focus": [2], "chars": [12, 10, 8]},
    "D18": {"items": ["처음 모인 전체", "기준으로 남긴 것", "끝에 고른 하나"],
            "groups": [[0], [1], [2]], "focus": [2], "chars": [12, 10, 8]},
    "D19": {"items": ["첫 단계", "다음 단계", "마지막 단계"], "groups": [[0], [1], [2]], "focus": [2], "chars": [7, 7, 7]},
    "D20": {"items": ["처음 놓는 것", "그 위에 더하는 것", "맨 위에 더해 완성되는 것"],
            "groups": [[0], [1], [2]], "focus": [2], "chars": [14, 14, 14]},
}

LAYER = ((FILL, INK), (LINE, WHITE), (LINE, WHITE))       # (면, 글자) of the 1st, 2nd, 3rd item before the 강조


def colours(c, i):
    face, ink = LAYER[i]
    hot = c.hot(i)
    return mix(face, RED, hot), mix(ink, WHITE, hot)


def funnel(c, rows, half):
    """Three trapezoid layers; rows[i] = (top, bottom) of item i, half(y) = half the width at height y."""
    for i, (y0, y1) in enumerate(rows):
        with c.on(i) as d:
            if d:
                face, ink = colours(c, i)
                d.polygon([(960 - half(y0), y0), (960 + half(y0), y0), (960 + half(y1), y1), (960 - half(y1), y1)], fill=face)
                text(d, c.items[i], 960, (y0 + y1) / 2, ink=ink, width=2 * min(half(y0 + 45), half(y1 - 45)) - 40)


@kind("D17")
def pyramid(c):
    """피라미드형 · items [바탕, 위층, 역할] — 가이드 108쪽(응용 예시). 맨 아래부터 쌓고 맨 위가 강조 때 메인 레드. D18을 뒤집은 크기."""
    funnel(c, ((600, 735), (457, 592), (314, 449)), lambda y: 506 - (735 - y) * 0.877)


@kind("D18")
def funnel_down(c):
    """역피라미드형 · items [전체, 좁힌 것, 고른 하나] — 기준 영상 13:36.4(광고를 봄 → 페이지에 들어옴 → 결제 직전 이탈). 위부터 좁아짐."""
    funnel(c, ((314, 449), (457, 592), (600, 735)), lambda y: 506 - (y - 314) * 0.877)


@kind("D19")
def stairs(c):
    """계단형 · items [첫 단, 다음 단, 마지막 단] — 가이드 110쪽(응용 예시). 바닥을 맞춘 세 단이 오른쪽으로 오르고, 글자는 단 윗부분."""
    for i, x0 in enumerate((425, 788, 1152)):
        top = 573 - 113 * i
        with c.on(i) as d:
            if d:
                face, ink = colours(c, i)
                box(d, x0, top, x0 + 346, 744, fill=face)
                text(d, c.items[i], x0 + 173, top + 58, ink=ink, width=306)


@kind("D20")
def stack(c):
    """누적형 · items [처음, 더한 것, 완성] — 기준 영상 12:51.1(기본 요금 위에 추가 요금). 같은 너비의 띠가 아래에서 위로 쌓임."""
    for i in range(3):
        y0 = 613 - 146 * i
        with c.on(i) as d:
            if d:
                face, ink = colours(c, i)
                box(d, 540, y0, 1380, y0 + 136, fill=face)
                text(d, c.items[i], 960, y0 + 68, ink=ink, width=800)
