"""원인과 구조 D33–D36 (가이드 127–131쪽): 보이는 것과 숨은 것, 받치는 근거, 원인 후보, 담당자 사이로 넘어가는 일.
원인 후보는 물음표를 단 채로 두고(가설을 사실처럼 쓰지 않음), 담당자의 줄은 고정한 채 일이 넘어가는 곳에만 화살표를 붙입니다."""
from diagram_r11 import kind, chip, text, box, arrow, font, mix, INK, SUB, FILL, EDGE, LINE, BORDER, RED, WHITE

SPEC = {
    "D33": {"items": ["물 위에 보이는 것(확인한 사실)", "물 위 설명(예: 확인한 행동)", "물 아래 숨은 것(아직 모르는 원인, 추측이면 물음표)",
                      "물 아래 설명(예: 이유는 미확인)"],
            "groups": [[0, 1], [2, 3]], "focus": [0, 2], "chars": [6, 10, 14, 10]},
    "D34": {"items": ["받쳐지는 약속이나 판단(지붕)", "첫째 근거(기둥)", "둘째 근거(기둥)", "셋째 근거(기둥)"],
            "groups": [[0], [1], [2], [3]], "focus": [0, 1, 2, 3], "chars": [20, 10, 10, 10]},
    "D35": {"items": ["결과(일어난 일)", "첫 원인 후보", "둘째 원인 후보"],
            "groups": [[0], [1], [2]], "focus": [0], "chars": [10, 10, 10]},
    "D36": {"items": ["윗줄 담당자", "윗줄 첫 일", "윗줄 다음 일", "아랫줄 담당자", "아랫줄로 넘어가는 것(연결선 말)", "아랫줄이 받은 일",
                      "아랫줄의 결과"],
            "groups": [[0, 1], [2], [3, 4, 5], [6]], "focus": [1, 2, 5, 6], "chars": [4, 10, 10, 4, 10, 10, 10]},
}


@kind("D33")
def iceberg(c):
    """빙산형 · items [물 위, 물 위 설명, 물 아래, 물 아래 설명] — 기준 영상 13:54.6 (가이드 128·141쪽).
    물 위·아래 덩어리는 짙은 회색에 흰 글자, 강조된 쪽만 메인 레드. 넓이는 비율을 뜻하지 않습니다."""
    with c.on(0) as d:
        if d:
            d.polygon([(960, 255), (1177, 446), (743, 446)], fill=mix(LINE, RED, c.hot(0)))
            d.line([(450, 456), (1470, 456)], fill=EDGE, width=4)
            text(d, c.items[0], 960, 392, 44, WHITE, width=260)
    with c.on(1) as d:
        if d:
            text(d, c.items[1], 1240, 385, 40, SUB, "medium", 500, "lm")
    with c.on(2) as d:
        if d:
            d.polygon([(735, 466), (1185, 466), (1304, 585), (960, 750), (616, 585)], fill=mix(LINE, RED, c.hot(2)))
            text(d, c.items[2], 960, 580, 48, WHITE, width=540)
    with c.on(3) as d:
        if d:
            text(d, c.items[3], 1297, 538, 40, SUB, "medium", 440, "lm")


@kind("D34")
def pillars(c):
    """기둥형 · items [지붕, 기둥 셋] — 기준 영상 06:39.9 (가이드 129쪽 순서: 지붕 먼저, 기둥은 왼쪽부터).
    지붕은 검은 띠에 흰 글자, 기둥은 보조 면; 강조된 것만 메인 레드."""
    with c.on(0) as d:
        if d:
            box(d, 423, 292, 1497, 391, fill=mix(INK, RED, c.hot(0)))
            text(d, c.items[0], 960, 341, 48, WHITE, width=1000)
            box(d, 425, 677, 1496, 682, fill=INK)
    for i in (1, 2, 3):
        x = 457 + 355 * (i - 1)
        chip(c, i, x, 409, x + 296, 673)


def pill(d, x0, y0, x1, y1, words, hot):
    d.rounded_rectangle((x0, y0, x1, y1), radius=(y1 - y0) // 2, fill=mix(WHITE, RED, hot), outline=mix(LINE, RED, hot), width=3)
    text(d, words, (x0 + x1) / 2, (y0 + y1) / 2, 40, mix(INK, WHITE, hot), width=x1 - x0 - 40)


@kind("D35")
def cause_effect(c):
    """원인·결과형 · items [결과, 원인 후보 둘] — 응용 예시라 가이드 130쪽이 유일한 기준. 결과는 처음부터 오른쪽 자리에 두고
    (가이드처럼 옮기지 않음), 후보는 꺾인 선으로 모여 결과로 들어갑니다; 강조 때 결과와 선이 메인 레드."""
    hot = c.hot(0)
    ink = mix(LINE, RED, hot)
    with c.on(0) as d:
        if d:
            pill(d, 1120, 448, 1543, 554, c.items[0], hot)
    for i, y in ((1, 366), (2, 634)):
        with c.on(0, i) as d:
            if d:
                d.line([(795, y), (982, y), (982, 501)], fill=ink, width=3, joint="curve")
                if i == 1:
                    arrow(d, [(982, 501), (1118, 501)], ink, 3, 14)
                pill(d, 386, y - 53, 795, y + 53, c.items[i], 0)


def gapped_line(d, y, x0, x1, gap):
    for a, b in ((x0, gap[0]), (gap[1], x1)):
        d.line([(a, y), (b, y)], fill=BORDER, width=2)


@kind("D36")
def swimlane(c):
    """스윔레인형 · items [윗줄 담당, 첫 일, 다음 일, 아랫줄 담당, 넘어가는 것, 받은 일, 결과] — 기준 영상 05:55.9 (가이드 131·139쪽).
    줄 머리는 검은 칸, 일은 보조 면 상자, 줄을 넘는 선에 말을 붙입니다; 강조된 상자와 그리로 들어가는 화살표만 메인 레드."""
    lw = font("bold", 40).getlength(c.items[4]) if c.alpha(4) > 0 else -28   # the lane borders open for the label once it shows
    gap = (1045 - lw / 2 - 14, 1045 + lw / 2 + 14)
    for i, y0, y1, edge in ((0, 300, 497, 497), (3, 507, 704, 507)):
        with c.on(i) as d:
            if d:
                box(d, 416, y0, 1507, y1, fill=WHITE)
                for y in (y0, y1):
                    gapped_line(d, y, 416, 1507, gap if y == edge else (1507, 1507))
                d.line([(1507, y0), (1507, y1)], fill=BORDER, width=2)
                box(d, 416, y0, 595, y1, fill=INK)
                text(d, c.items[i], 505, (y0 + y1) / 2, 40, WHITE, width=150)
    for i, x0, y0, x1, y1 in ((1, 612, 353, 967, 443), (2, 1117, 353, 1477, 443), (5, 612, 561, 967, 651), (6, 1117, 561, 1477, 651)):
        chip(c, i, x0, y0, x1, y1, 40)
    with c.on(1, 2) as d:
        if d:
            arrow(d, [(979, 398), (1105, 398)], mix(LINE, RED, c.hot(2)), 3, 14)
    with c.on(4, 5) as d:
        if d:
            ink = mix(LINE, RED, c.hot(5))
            d.line([(1297, 443), (1297, 520), (gap[1], 520)], fill=ink, width=3, joint="curve")
            d.line([(gap[0], 520), (790, 520), (790, 530)], fill=ink, width=3, joint="curve")
            arrow(d, [(790, 528), (790, 559)], ink, 3, 14)
            text(d, c.items[4], 1045, 517, 40, SUB, width=440)
    with c.on(5, 6) as d:
        if d:
            arrow(d, [(979, 606), (1105, 606)], mix(LINE, RED, c.hot(6)), 3, 14)
