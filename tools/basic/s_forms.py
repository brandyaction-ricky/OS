"""구성 화면 S13–S47 (가이드 r11 45–83쪽 규격, 2026-12-22 디자이너 전후 비교의 모양)과 사물 화면 O01–O03 (가이드 밖).

Cards, pills, circles and tables with their words, timed item by item like the diagrams (diagram_r11.py calls them the same way).
Sizes are the guide's (1920×1080). A label that does not fit its place gets smaller, never under 40px except the source and caption lines
the guide sets at 33–34px. O01–O03 draw the line pictures of objects/*.png (lib/basic-objects.ts)."""
from functools import lru_cache
from pathlib import Path
from PIL import Image
from diagram_r11 import kind, font, circle, box, arrow, mix, rich, INK, SUB, FILL, LINE, BORDER, RED, PALE, WHITE
import d_map  # newest(): 1 while an item is the newest shown

HEAD, POINT = "#F1F1F1", "#E11D2E"


def split(words, f, width, most):
    """Words on at most `most` lines no wider than width, as even as they can be; None when they do not fit."""
    parts = words.split(" ")
    for n in range(1, min(most, len(parts)) + 1):
        best = None
        for cut in ([()] if n == 1 else [(i,) for i in range(1, len(parts))]):
            lines = [" ".join(p) for p in ([parts] if n == 1 else [parts[:cut[0]], parts[cut[0]:]])]
            wide = max(f.getlength(t) for t in lines)
            if wide <= width and (best is None or wide < best[0]):
                best = (wide, lines)
        if best:
            return best[1]
    return None


def say(d, words, x, cy, size, ink=INK, face="bold", width=600, anchor="mm", most=1, least=40):
    """Words at (x, cy), up to `most` lines; smaller (down to `least`) when they do not fit. Returns (widest line, height)."""
    size0 = size
    while True:
        f = font(face, size)
        lines = split(words, f, width, most)
        if lines or size <= least:
            break
        size -= 2
    if not lines:
        raise ValueError(f"글자가 자리에 안 들어가요 — 줄여 주세요: {words}")
    gap = round(size * 1.35)
    for k, line in enumerate(lines):
        d.text((x, cy + (k - (len(lines) - 1) / 2) * gap), line, font=f, fill=ink, anchor=anchor)
    return max(f.getlength(t) for t in lines), gap * len(lines)


def dotted(d, a, b, fill=RED, step=16, end=True):
    """가이드의 점선 연결: a에서 b로, 끝에 점."""
    (x0, y0), (x1, y1) = a, b
    n = max(1, int(((x1 - x0) ** 2 + (y1 - y0) ** 2) ** 0.5 // step))
    for k in range(n):
        t, u = k / n, (k + 0.55) / n
        d.line([(x0 + (x1 - x0) * t, y0 + (y1 - y0) * t), (x0 + (x1 - x0) * u, y0 + (y1 - y0) * u)], fill=fill, width=3)
    if end:
        circle(d, x1, y1, 6, fill=fill, outline=fill)


def card(d, x0, y0, x1, y1, fill=WHITE, edge=BORDER, width=2):
    box(d, x0, y0, x1, y1, fill=fill, outline=edge, width=width, radius=20)


def pill(d, cx, cy, words, size=48, fill=WHITE, edge=RED, ink=RED, h=100, least=493, most=1240, width=3):
    w = max(least, min(most, font("bold", size).getlength(words) + 110))
    box(d, cx - w / 2, cy - h / 2, cx + w / 2, cy + h / 2, fill=fill, outline=edge, width=width, radius=h // 2)
    say(d, words, cx, cy, size, ink, "bold", w - 80)
    return w


@kind("S13")
def memo(c):
    """메모 · 기록 — 줄마다 레드 이름 + 내용, 사이에 옅은 선 (가이드 45쪽의 줄 노트를 디자이너 08:03 모양으로)."""
    n = len(c.items) // 2
    h = 150 if n < 4 else 138
    top = 565 - (n * h + 30) / 2
    card(c.d, 380, top, 1540, top + n * h + 30)
    for r in range(n):
        y = top + 15 + h * (r + 0.5)
        if r:
            c.d.line([(440, y - h / 2), (1480, y - h / 2)], fill=BORDER, width=2)
        with c.on(2 * r) as d:
            if d:
                say(d, c.items[2 * r], 466, y, 46, RED, "bold", 230, "lm")
        with c.on(2 * r + 1) as d:
            if d:
                say(d, c.items[2 * r + 1], 730, y, 46, INK, "medium", 740, "lm")


@kind("S14")
def two_people(c):
    """두 인물 나란히 — 레드 이름 알약, 점선, 흰 카드 (가이드 46쪽). 두 쪽 모두 같은 꼴."""
    per = len(c.items) // 2
    for k, cx in enumerate((610, 1310)):
        with c.on(k * per) as d:
            if d:
                pill(d, cx, 325, c.items[k * per], 42, RED, RED, WHITE, 74, 388, 600)
                dotted(d, (cx, 370), (cx, 420))
                card(d, cx - 300, 428, cx + 300, 428 + (330 if per == 3 else 240))
        with c.on(k * per + 1) as d:
            if d:
                say(d, c.items[k * per + 1], cx, 428 + (105 if per == 3 else 120), 50, INK, "bold", 540)
        if per == 3:
            with c.on(k * per + 2) as d:
                if d:
                    say(d, c.items[k * per + 2], cx, 428 + 220, 40, SUB, "medium", 540, most=2)


@kind("S15")
def ask_again(c):
    """질문 전환 — 회색 처음 질문, 아래로 레드 화살표, 레드 알약의 새 질문 (가이드 24 · 47쪽)."""
    with c.on(0) as d:
        if d:
            say(d, c.items[0], 960, 385, 56, SUB, "medium", 1500)
    with c.on(0, 1) as d:
        if d:
            arrow(d, [(960, 445), (960, 525)], RED, 4, 20)
    with c.on(1) as d:
        if d:
            pill(d, 960, 615, c.items[1], 58, RED, RED, WHITE, 130, 700, 1560)


@kind("S18")
def reasons(c):
    """원인 나열 — 흰 알약, 위에서 아래로 (가이드 51쪽의 자리에 디자이너 00:53의 검은 선 · 검은 글자: 레드는 한 화면에 한 곳)."""
    n, step = len(c.items), 142
    mid = 545 if c.title else 465
    for i, words in enumerate(c.items):
        with c.on(i) as d:
            if d:
                pill(d, 960, mid + (i - (n - 1) / 2) * step, words, 50, WHITE, LINE, INK)


@kind("S20")
def converge_words(c):
    """수렴 — 둘레 셋은 가운데 레드 핵심어로 점선이 모이고(가이드 53쪽), 둘은 꺾인 선이 아래 한 줄로 모임(디자이너 01:20 · 01:54)."""
    n = len(c.items) - 1
    if n == 2:
        top, xs, low = 395 if c.title else 330, (620, 1300), 610 if c.title else 545
        for i, x in enumerate(xs):
            with c.on(i) as d:
                if d:
                    pill(d, x, top, c.items[i], 46, WHITE, LINE, INK, 100, 420, 580)
        with c.on(0, 1, 2) as d:
            if d:
                mid = (top + low) / 2 + 10
                d.line([(xs[0], top + 60), (xs[0], mid), (xs[1], mid), (xs[1], top + 60)], fill=LINE, width=3)
                arrow(d, [(960, mid), (960, low - 20)], LINE, 3, 18)
        with c.on(2) as d:
            if d:
                rich(d, c.items[2], 960, low + 50, 72, INK, RED, "title")
        return
    low = 40 if c.title else 0
    mid, spots = (960, 500 + low), [(960, 290 + low), (540, 720 + low), (1380, 720 + low)]
    for i, (x, y) in enumerate(spots):
        with c.on(i, n) as d:
            if d:
                dx, dy = mid[0] - x, mid[1] - y
                dotted(d, (x + dx * 0.3, y + (62 if dy > 0 else -62)), (mid[0] - dx * 81 / abs(dy), mid[1] - (82 if dy > 0 else -82)))
        with c.on(i) as d:
            if d:
                pill(d, x, y, c.items[i], 44, WHITE, BORDER, INK, 100, 380, 560, 2)
    with c.on(n) as d:
        if d:
            say(d, c.items[n], *mid, 104, RED, "title", 900, least=60)


@kind("S24")
def circles(c):
    """원 두 개 대비 — 같은 크기의 흰 원, 강조할 쪽만 옅은 레드 면 + 레드 선 (디자이너 01:19, 크기 차이로 우열을 만들지 않음)."""
    for k, cx in enumerate((664, 1256)):
        hot = c.hot(2 * k)
        with c.on(2 * k) as d:
            if d:
                circle(d, cx, 520, 214, fill=mix(WHITE, PALE, hot), outline=mix(LINE, RED, hot))
                say(d, c.items[2 * k], cx, 482, 58, mix(INK, RED, hot), "title", 350)
        with c.on(2 * k + 1) as d:
            if d:
                say(d, c.items[2 * k + 1], cx, 574, 42, SUB, "medium", 380)


@kind("S25")
def table(c):
    """비교표 — 머리 행 회색, 기준 열 레드, 지금 말하는 줄만 옅은 레드 면 (가이드 59쪽)."""
    rows, x0, x1 = (len(c.items) - 2) // 3, 200, 1720
    head, h = 104, 134
    top = 565 - (head + rows * h) / 2
    centres = (380, 830, 1410)
    card(c.d, x0, top, x1, top + head + rows * h)
    with c.on(0) as d:
        if d:
            d.rounded_rectangle((x0, top, x1, top + head), radius=20, fill=HEAD, corners=(True, True, False, False))
            say(d, c.items[0], centres[1], top + head / 2, 46, INK, "bold", 540)
            say(d, c.items[1], centres[2], top + head / 2, 46, INK, "bold", 540)
    for r in range(rows):
        at, y = 2 + 3 * r, top + head + h * (r + 0.5)
        now = d_map.newest(c, at, at + 3 if r + 1 < rows else None)
        now = now if c.focus is None else now * (1 - c.lit) + c.hot(at)
        with c.on(at) as d:
            if d:
                last = r + 1 == rows
                d.rounded_rectangle((x0 + 2, y - h / 2 + 1, x1 - 2, y + h / 2 - (2 if last else 1)), radius=19 if last else 0, fill=mix(WHITE, PALE, now), corners=(False, False, last, last))
                say(d, c.items[at], centres[0], y, 46, RED, "bold", 280)
                say(d, c.items[at + 1], centres[1], y, 44, INK, "bold" if now > 0.5 else "medium", 560)
                say(d, c.items[at + 2], centres[2], y, 44, INK, "bold" if now > 0.5 else "medium", 560)


@kind("S27")
def before_after(c):
    """전후 변화 — 짧으면 두 카드를 좌우로(가이드 61쪽), 길면 위아래로(디자이너 06:54). 이전은 회색, 새 쪽은 옅은 레드 면 + 레드 선."""
    was, old, now, new = c.items
    if max(len(old), len(new)) <= 11:
        for k, cx in enumerate((560, 1360)):
            with c.on(2 * k) as d:
                if d:
                    card(d, cx - 300, 330, cx + 300, 720, PALE if k else WHITE, RED if k else BORDER, 3 if k else 2)
                    pill(d, cx, 412, now if k else was, 40, RED if k else FILL, RED if k else FILL, WHITE if k else SUB, 70, 200, 420)
                    say(d, new if k else old, cx, 565, 58, INK if k else SUB, "bold" if k else "medium", 530, most=2)
        with c.on(0, 2) as d:
            if d:
                arrow(d, [(885, 525), (1035, 525)], RED, 5, 24)
        return
    for k, (y0, y1) in enumerate(((300, 440), (560, 780))):
        with c.on(2 * k) as d:
            if d:
                card(d, 300, y0, 1620, y1, PALE if k else WHITE, RED if k else BORDER, 3 if k else 2)
                say(d, now if k else was, 350, (y0 + y1) / 2, 42, RED if k else SUB, "bold", 260, "lm")
                say(d, new if k else old, 1080, (y0 + y1) / 2, 52, INK if k else SUB, "bold" if k else "medium", 980, most=2)
    with c.on(0, 2) as d:
        if d:
            arrow(d, [(960, 460), (960, 538)], LINE, 4, 20)


@kind("S35")
def term(c):
    """용어 정의 — 왼쪽 레드 용어, 오른쪽 흰 카드에 뜻과 예 (가이드 69쪽). 디자이너 피드백 2026-12-22: 용어는 작게, 밑줄과 「이 영상의 용어」 표지는
    빼고, 용어와 카드(카드 안 글자까지)의 세로 가운데를 맞춘다."""
    mid, more = 515, len(c.items) == 3
    half = 220 if more else 160
    with c.on(0) as d:
        if d:
            say(d, c.items[0], 460, mid, 104, RED, "title", 580, least=70)
    with c.on(1) as d:
        if d:
            card(d, 830, mid - half, 1760, mid + half)
            f = font("bold", 54)
            lines = len(split(c.items[1], f, 820, 2) or [1, 2])
            block = 36 + 40 + lines * 73 + (124 if more else 0)          # 뜻 이름표 · 사이 · 뜻 · (선과 예)
            y = mid - block / 2 + 18
            d.text((890, y), "이 영상에서 쓰는 뜻", font=font("bold", 36), fill=RED, anchor="lm")
            say(d, c.items[1], 890, y + 58 + lines * 73 / 2, 54, INK, "bold", 820, "lm", most=2)
    if more:
        with c.on(2) as d:
            if d:
                y = mid + block / 2 - 20
                d.line([(890, y - 56), (1700, y - 56)], fill=BORDER, width=2)
                d.text((890, y), "예", font=font("bold", 40), fill=RED, anchor="lm")
                say(d, c.items[2], 960, y, 40, SUB, "medium", 740, "lm")


@kind("S38")
def zoom(c):
    """확대 — 왼쪽 묶음 카드에서 한 항목만 레드, 꺾인 점선이 오른쪽 큰 글자로 (가이드 73쪽)."""
    pick, on = c.focus or 1, c.alpha(4)
    card(c.d, 260, 280, 820, 800)
    with c.on(0) as d:
        if d:
            say(d, c.items[0], 540, 345, 44, INK, "bold", 480)
    for i in (1, 2, 3):
        y = 330 + i * 122
        hot = on if i == pick else 0
        with c.on(i) as d:
            if d:
                box(d, 315, y - 46, 765, y + 46, fill=mix(FILL, PALE, hot), outline=mix(FILL, RED, hot), width=3, radius=46)
                say(d, c.items[i], 540, y, 44, mix(INK, RED, hot), "bold", 400)
    with c.on(4) as d:
        if d:
            y = 330 + pick * 122
            dotted(d, (775, y), (910, y), end=False)
            dotted(d, (910, y), (910, 540), end=False) if y != 540 else None
            dotted(d, (910, 540), (985, 540))
            card(d, 1000, 340, 1700, 740, WHITE, RED, 3)
            say(d, c.items[pick], 1350, 490, 110, RED, "title", 620, least=60)
            say(d, c.items[4], 1350, 635, 42, SUB, "medium", 620, most=2)


@kind("S39")
def number(c):
    """숫자 강조 — 위 회색 설명, 가운데 큰 레드 숫자(디자이너 04:18의 크기), 아래 작은 기준 · 출처 (가이드 74쪽)."""
    with c.on(0) as d:
        if d:
            say(d, c.items[0], 960, 345, 46, SUB, "medium", 1500)
    with c.on(1) as d:
        if d:
            say(d, c.items[1], 960, 520, 170, RED, "title", 1300, least=120)
    with c.on(2) as d:
        if d:
            say(d, c.items[2], 960, 690, 36, SUB, "medium", 1500, least=33)


@kind("S42")
def quote(c):
    """말 인용 — 큰 레드 따옴표, 인용문 한두 줄, 아래 말한 사람 (가이드 77쪽; 어두운 바탕 기본, 밝은 바탕도)."""
    dark = c.bg == "black"
    ink, who = ("#FFFFFF", "#D3D3D3") if dark else (INK, SUB)
    lines = c.items[:-1]
    with c.on(0) as d:
        if d:
            d.text((960, 300), "“", font=font("title", 200), fill=POINT if dark else RED, anchor="mt")
            for k, line in enumerate(lines):
                say(d, line, 960, 520 + (k - (len(lines) - 1) / 2) * 100, 68, ink, "title", 1560)
    with c.on(len(lines)) as d:
        if d:
            say(d, "— " + c.items[-1], 960, 700, 40, who, "medium", 1400)


@kind("S47")
def next_step(c):
    """다음 행동 — 가운데 레드 두 줄, 있으면 아래 기록 카드 (가이드 83쪽)."""
    more = len(c.items) == 6
    y = 300 if more else 430
    with c.on(0) as d:
        if d:
            say(d, c.items[0], 960, y, 88, RED, "title", 1500)
            say(d, c.items[1], 960, y + 118, 88, RED, "title", 1500)
    if more:
        with c.on(2) as d:
            if d:
                card(d, 440, 555, 1480, 775)
                say(d, c.items[2], 960, 608, 40, SUB, "medium", 900)
                d.line([(500, 655), (1420, 655)], fill=BORDER, width=2)
                for k in range(3):
                    say(d, c.items[3 + k], 630 + 330 * k, 715, 46, RED, "bold", 300)


@lru_cache(64)
def picture(key, size):
    path = Path(__file__).resolve().parent / "objects" / f"{key}.png"
    if not path.is_file():
        raise ValueError(f"사물 그림 없음: {key}")
    with Image.open(path) as src:
        return src.convert("L").resize((size, size), Image.Resampling.LANCZOS)


def thing(c, key, cx, cy, size, ink, a=1.0):
    """A line picture in this colour, centred, at opacity a."""
    if a <= 0:
        return
    mask = picture(key, size)
    if a < 1:
        mask = mask.point(lambda v: round(v * a))
    c.layer.paste(Image.new("RGBA", mask.size, ink), (round(cx - size / 2), round(cy - size / 2)), mask)


@kind("O01")
def one_of_many(c):
    """여럿 중 하나 — 같은 물건 다섯, 하나만 옅은 레드 칸 + 아래 화살표와 이름 (디자이너 04:22), 늘어선 것들의 이름은 가운데 아래."""
    xs, pick = [440 + 260 * k for k in range(5)], c.focus or 0
    with c.on(1) as d:
        if d:
            x = xs[pick]
            box(d, x - 118, 265, x + 118, 565, fill=PALE, outline=RED, width=3, radius=20)
            arrow(d, [(x, 634), (x, 579)], RED, 4, 20)
            say(d, c.items[1], min(max(x, 420), 1500), 680, 52, RED, "title", 520)
    a = c.alpha(1)
    for k, x in enumerate(xs):
        thing(c, c.objects[0], x, 415, 200, mix(LINE, RED, a if k == pick else 0))
    with c.on(0) as d:
        if d:
            say(d, c.items[0], 960, 780, 40, SUB, "medium", 700)


@kind("O02")
def side_by_side(c):
    """사물 나란히 — 서로 다른 물건 2~4개와 이름, 강조가 오면 그 물건만 레드."""
    n = len(c.items)
    step, size = {2: (620, 300), 3: (470, 270), 4: (370, 230)}[n]
    for i, words in enumerate(c.items):
        x, ink = 960 + (i - (n - 1) / 2) * step, mix(LINE, RED, c.hot(i))
        thing(c, c.objects[i], x, 455, size, ink, c.alpha(i))
        with c.on(i) as d:
            if d:
                say(d, words, x, 690, 50, mix(INK, RED, c.hot(i)), "bold", step - 40)


@kind("O03")
def object_change(c):
    """사물 전후 — 이전 물건에서 바뀐 물건으로 화살표, 바뀐 쪽이 레드 (디자이너 02:09)."""
    for i, (x, ink) in enumerate(((600, LINE), (1320, RED))):
        thing(c, c.objects[i], x, 455, 300, ink, c.alpha(i))
        with c.on(i) as d:
            if d:
                say(d, c.items[i], x, 690, 52, RED if i else INK, "bold", 640)
    with c.on(0, 1) as d:
        if d:
            arrow(d, [(850, 455), (1070, 455)], LINE, 4, 22)
