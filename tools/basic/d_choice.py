"""흐름과 선택 D29–D32 (가이드 122–126쪽): 두 끝 사이의 정도, 시점의 흐름, 조건에 따른 다음 행동, 막히는 한 구간.
눈금·간격·폭을 수치로 읽히게 하지 않고, 지금 가리키는 한 곳만 메인 레드로 둡니다."""
from diagram_r11 import kind, circle, box, text, arrow, mix, rich, INK, SUB, FILL, EDGE, RED, WHITE
import d_map  # newest(): red while an item is the newest shown

SPEC = {
    "D29": {"items": ["한쪽 끝", "반대쪽 끝", "두 끝 사이에 놓을 대상"],
            "groups": [[0], [1], [2]], "focus": [], "chars": [7, 7, 7]},
    "D30": {"items": ["첫 시점", "첫 시점에 한 일", "둘째 시점", "둘째 시점에 한 일", "지금 시점", "지금 하는 일"],
            "groups": [[0, 1], [2, 3], [4, 5]], "focus": [1, 3, 5], "chars": [6, 7, 6, 7, 6, 7]},
    "D31": {"items": ["판단 질문", "첫 번째 답", "첫 답일 때 다음 행동", "두 번째 답", "두 번째 답일 때 다음 행동"],
            "groups": [[0], [1, 2], [3, 4]], "focus": [2, 4], "chars": [9, 5, 9, 5, 9]},
    "D32": {"items": ["막히기 전 단계", "막히는 곳", "막힌 뒤 단계"],
            "groups": [[0], [1], [2]], "focus": [], "chars": [6, 6, 6]},
}


@kind("D29")
def spectrum(c):
    """스펙트럼형 · items [한쪽 끝, 반대쪽 끝, 대상] — 가이드 123쪽(응용 예시). 가는 선 양 끝의 회색 점, 대상은 메인 레드 점과
    위쪽 빨간 이름. 대상 위치는 가이드 그대로 65% 지점 (정확히 잰 값이 아니므로 눈금·수치는 없음)."""
    x0, x1, y = 518, 1403, 530
    with c.on(0) as d:
        if d:
            d.line([(x0, y), (x1, y)], fill=EDGE, width=3)
            circle(d, x0, y, 14, fill=EDGE, outline=EDGE)
            text(d, c.items[0], x0, y + 100, width=300)
    with c.on(1) as d:
        if d:
            circle(d, x1, y, 14, fill=EDGE, outline=EDGE)
            text(d, c.items[1], x1, y + 100, width=300)
    with c.on(2) as d:
        if d:
            mx = x0 + 0.65 * (x1 - x0)                 # ponytail: fixed spot from the guide; add a position item if scripts need it
            circle(d, mx, y, 25, fill=RED, outline=RED)
            text(d, c.items[2], mx, y - 98, ink=RED, width=300)


@kind("D30")
def timeline(c):
    """타임라인형 · items [시점1, 일1, 시점2, 일2, 지금, 일3] — 기준 영상 01:56.3 (작년 ── 오늘, 선 높이·점), 가이드 124쪽 (세 시점).
    시점 이름은 위 회색, 한 일은 아래 굵게; 가장 최근 점과 그 일만 메인 레드, 앞 점은 회색으로 돌아감. 점 간격은 일정(기간 비율 아님)."""
    xs, y = (550, 959, 1368), 502
    for k, x in enumerate(xs):
        if k:
            with c.on(2 * k) as d:
                if d:
                    d.line([(xs[k - 1], y), (x, y)], fill=EDGE, width=4)
    for k, x in enumerate(xs):
        with c.on(2 * k) as d:
            if d:
                hot = d_map.newest(c, 2 * k + 1, 2 * k + 3 if k < 2 else None)
                circle(d, x, y, 15, fill=mix(EDGE, RED, hot), outline=mix(EDGE, RED, hot))
                text(d, c.items[2 * k], x, y - 95, 40, SUB, width=360)
        with c.on(2 * k + 1) as d:
            if d:
                hot = d_map.newest(c, 2 * k + 1, 2 * k + 3 if k < 2 else None)
                text(d, c.items[2 * k + 1], x, y + 93, ink=mix(INK, RED, hot), width=360)


def pill(d, x0, cy, x1, h, words, hot, base=WHITE):
    box(d, x0, cy - h / 2, x1, cy + h / 2, fill=mix(base, RED, hot), outline=mix(EDGE, RED, hot), width=3, radius=h // 2)
    text(d, words, (x0 + x1) / 2, cy, ink=mix(INK, WHITE, hot), width=x1 - x0 - 60)


@kind("D31")
def decision(c):
    """의사결정형 · items [질문, 답1, 행동1, 답2, 행동2] — 가이드 125쪽 · 60초 예시 148쪽(응용 예시). 왼쪽 질문 알약에서 두 갈래,
    갈래 위에 회색 답, 끝에 다음 행동 알약. 막 열린 경로(선·화살표·알약)만 메인 레드, 앞 경로는 회색·흰 면으로 돌아감 — 두 답 모두 실패 표시 없음."""
    qy, bx, h = 530, 896, 104
    heat = {2: d_map.newest(c, 2, 4), 4: d_map.newest(c, 4)}
    for ans, act, y in ((1, 2, 395), (3, 4, 663)):
        with c.on(0, ans) as d:
            if d:
                ink = mix(EDGE, RED, heat[act] * c.alpha(act))
                arrow(d, [(bx, qy), (bx, y), (1128, y)], fill=ink, width=3, head=18)
        with c.on(ans) as d:
            if d:
                text(d, c.items[ans], 1014, y - 50, 40, SUB, "medium", width=220)
        with c.on(act) as d:
            if d:
                pill(d, 1132, y, 1535, h, c.items[act], heat[act])
    with c.on(0, 1) as d:
        if d:
            d.line([(804, qy), (bx, qy)], fill=mix(EDGE, RED, max(heat[k] * c.alpha(k) for k in (2, 4))), width=3)
    with c.on(0) as d:
        if d:
            pill(d, 377, qy, 804, h, c.items[0], 0)
    if len(c.items) > 5:                               # 갈래 아래 결론 한 줄 (디자이너 08:14)
        with c.on(5) as d:
            if d:
                rich(d, c.items[5], 960, 805, 48, INK, RED)


@kind("D32")
def bottleneck(c):
    """병목형 · items [앞 단계, 막히는 곳, 뒤 단계] — 디자이너 피드백 2026-12-22: 면으로 그린 나비넥타이 대신 선과 글자만. 이어진 선이 막힌 곳의
    레드 세로 막대에서 끊기고, 그 뒤는 회색 점선. 글자는 선 아래, 막힌 곳만 레드."""
    y, xs = 480, (480, 960, 1440)
    with c.on(0) as d:
        if d:
            circle(d, xs[0], y, 13, fill=EDGE, outline=EDGE)
            text(d, c.items[0], xs[0], y + 122, 52, width=420)
    with c.on(1) as d:
        if d:
            d.line([(xs[0], y), (xs[1] - 6, y)], fill=EDGE, width=4)
            d.rectangle((xs[1] - 6, y - 62, xs[1] + 6, y + 62), fill=RED)
            text(d, c.items[1], xs[1], y + 122, 52, RED, width=440)
    with c.on(2) as d:
        if d:
            for x in range(xs[1] + 34, xs[2] - 24, 30):
                d.line([(x, y), (x + 16, y)], fill="#B0B0B0", width=4)
            circle(d, xs[2], y, 13, fill=WHITE, outline="#B0B0B0")
            text(d, c.items[2], xs[2], y + 122, 52, SUB, width=420)
