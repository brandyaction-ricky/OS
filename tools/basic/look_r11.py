"""베마이 화면 스타일 r11 (디자이너 가이드 r11, 2026-12-15; OS 문서 「베이직한 마케팅 이야기 — 화면 스타일 정본」).

The same nine screens as v6 (drawing.py, left as is for videos already made), drawn to the guide: a background by role
(black · main red · white · light gray), 페이퍼로지 7Bold core line, Pretendard Medium situation line, a KoPubWorld 돋움 subtitle bar
that never hides, fades and dissolves instead of cuts. Values not in the guide are marked 「가이드 밖」 for the owner to confirm."""
from functools import lru_cache
from PIL import Image, ImageDraw, ImageFont
from drawing import ASSETS, still

FPS = 30
BG = {"black": "#000000", "red": "#A10D12", "white": "#FFFFFF", "gray": "#FAFAFA"}
INK = {"black": "#FFFFFF", "red": "#FFFFFF", "white": "#000000", "gray": "#000000"}
# 한 장면에 레드 한 가지: 밝은 화면은 메인 레드, 검정 위 큰 글자는 포인트 레드. Red backgrounds take no accent (the storyboard check refuses it).
ACCENT = {"black": "#E11D2E", "white": "#A10D12", "gray": "#A10D12", "red": "#FFFFFF"}
# 상황(보조 문장)은 설명 글자 #585858. 가이드 밖: on black and red the guide shows no situation colour; #D5D5D5 · #F9EBEB are palette values.
SITUATION = {"white": "#585858", "gray": "#585858", "black": "#D5D5D5", "red": "#F9EBEB"}
FONTS = {"core": "Paperlogy-7Bold.ttf", "situation": "Pretendard-Medium.otf", "caption": "KoPubWorld Dotum Medium.ttf"}
NEED = [f"fonts/{name}" for name in FONTS.values()]
WIDTH = 1600                      # 핵심 도식 · 문장 x160–1760
TWO, ONE = (397, 519), 476        # 상황 · 핵심 세로 중심(가이드 4쪽); 한 줄은 기준 영상 00:14.6 실측
LOWER = 163                       # 가이드 밖: lines sit this much lower when the character stands above them
CORE = {"two": 103, "black": 112, "red": 105, "white": 105, "gray": 105}
BAR_TOP, BAR_H, BAR_PAD = 925, 70, 30   # 자막 막대 70px, 아래 85px, 좌우 30px, 모서리 없음
FADE, DISSOLVE, MARK = 11, 9, 9          # 등장 0.35초, 같은 배경 디졸브 0.3초, 강조 0.3초 (frames)


@lru_cache(32)
def font(face, size):
    return ImageFont.truetype(str(ASSETS / "fonts" / FONTS[face]), size)


def mix(a, b, t):
    a, b = (tuple(int(c[i:i + 2], 16) for i in (1, 3, 5)) for c in (a, b))
    return "#%02x%02x%02x" % tuple(round(x + (y - x) * t) for x, y in zip(a, b))


@lru_cache(256)
def text(line, face, size, ink, accent, limit=WIDTH):
    """One line as an RGBA strip, its glyph middle at strip.height / 2 (centred on the 「가」 box, as the guide measures y397 · y519)."""
    if line.count("*") % 2 or not line.replace("*", "").strip():
        raise ValueError("강조 표시 또는 빈 문장 확인 — " + line)
    f = font(face, size)
    parts = line.split("*")
    width = sum(f.getlength(p) for p in parts)
    if width > limit:
        raise ValueError(f"한 줄이 화면 폭을 넘어요({round(width)}px > {limit}px) — 문장을 줄여 주세요: {line.replace('*', '')}")
    top, bottom = f.getbbox("가", anchor="ls")[1], f.getbbox("가", anchor="ls")[3]
    pad = size // 2
    strip = Image.new("RGBA", (round(width) + 8, -top + bottom + pad * 2))
    pen, x, base = ImageDraw.Draw(strip), 4, pad - top
    for i, part in enumerate(parts):
        pen.text((x, base), part, font=f, fill=accent if i % 2 else ink, anchor="ls")
        x += f.getlength(part)
    # glyph middle: halfway up the 「가」 box
    shift = round(strip.height / 2 - (base + (top + bottom) / 2))
    if shift:
        moved = Image.new("RGBA", strip.size)
        moved.paste(strip, (0, shift))
        strip = moved
    return strip


def put(layer, strip, cx, cy, opacity=1.0):
    if opacity <= 0:
        return
    x, y = round(cx - strip.width / 2), round(cy - strip.height / 2)
    if x < 0 or y < 0 or x + strip.width > 1920 or y + strip.height > 1080:
        raise ValueError(f"화면을 벗어난 부품 {x},{y} {strip.size}")
    if opacity < 1:
        strip = strip.copy()
        strip.putalpha(strip.getchannel("A").point(lambda v: round(v * opacity)))
    layer.alpha_composite(strip, (x, y))


@lru_cache(128)
def bar(line, bg):
    """하단 자막: 밝은 바탕 · 메인 레드에는 검정 막대 + 흰 글자, 어두운 바탕에는 흰 막대 + 검정 글자."""
    f = font("caption", 50)
    width = round(f.getlength(line)) + BAR_PAD * 2
    if width > 1840:
        raise ValueError("한 줄 자막이 너무 깁니다. " + line)
    dark = bg == "black"
    strip = Image.new("RGBA", (width, BAR_H), "#FFFFFF" if dark else "#000000")
    top, bottom = f.getbbox("가", anchor="ls")[1], f.getbbox("가", anchor="ls")[3]
    ImageDraw.Draw(strip).text((BAR_PAD, BAR_H / 2 - (top + bottom) / 2), line, font=f, fill="#000000" if dark else "#FFFFFF", anchor="ls")
    return strip


def ease(t):
    t = min(1.0, max(0.0, t))
    return 1 - (1 - t) ** 3


def person(scene):
    part = scene["part"]
    return part in ("S03", "S04", "S10", "S11", "S46")


def bubble(layer, scene, bg, cx, cy):
    """말풍선: v6 자리 그대로, 가이드 색(밝은 화면 보조 면 #ECECEC + 검정, 어두운 화면 진회색 #404040 + 흰색) · Pretendard Medium 46."""
    light = bg in ("white", "gray")
    strip = text(scene["bubble"], "situation", 46, "#000000" if light else "#FFFFFF", "#000000" if light else "#FFFFFF", 900)
    right, d = cx - 172, ImageDraw.Draw(layer)
    fill = "#ECECEC" if light else "#404040"
    d.rectangle((right - strip.width - 80, cy - 140, right, cy - 30), fill=fill)
    d.polygon([(right - 55, cy - 31), (right + 14, cy - 9), (right - 4, cy - 72)], fill=fill)
    put(layer, strip, right - strip.width / 2 - 40, cy - 85)


def body(scene, fr):
    """Everything but the background and the subtitle, as one RGBA layer, at frame fr."""
    bg, part, lines = scene.get("bg", "black"), scene["part"], scene["lines"]
    layer = Image.new("RGBA", (1920, 1080))
    ink, accent, situation = INK[bg], ACCENT[bg], SITUATION[bg]
    reveal = scene.get("reveal_frame")
    shown = 1.0 if reveal is None else ease((fr - reveal) / FADE)
    low = LOWER if person(scene) else 0
    if person(scene):
        h = 244
        cx = 960
        if part in ("S10", "S11"):
            w = text(scene["bubble"], "situation", 46, "#000000", "#000000", 900).width
            cx = round(960 + (w + 120) / 2)
        cy = TWO[0] - 23 - 40 - h // 2 + low
        img = still(scene.get("pose", "talk"), h)
        layer.alpha_composite(img, (cx - img.width // 2, cy - img.height // 2))
        if part in ("S10", "S11"):
            bubble(layer, scene, bg, cx, cy)
    plain = lambda s: s.replace("*", "")
    if part == "D05":
        mark = scene.get("highlight_frame", reveal)
        lit = 0.0 if mark is None else ease((fr - mark) / MARK)
        for j, line in enumerate(lines):
            label = text(scene.get("labels", ["A", "B"])[j], "situation", 46, situation, situation)
            words = line if (j == 0 or "*" in line) else "*" + line + "*"
            body_line = text(words if j else plain(line), "core", CORE["two"], ink, mix(ink, accent, lit) if j else ink, WIDTH - label.width - 30)
            total = label.width + 30 + body_line.width
            x0 = 960 - total / 2
            alpha = 1.0 if j == 0 else shown
            put(layer, label, x0 + label.width / 2, TWO[j] + low, alpha)
            put(layer, body_line, x0 + label.width + 30 + body_line.width / 2, TWO[j] + low, alpha)
        return layer
    if part == "S11":
        if reveal is not None and fr >= reveal:
            card = Image.new("RGBA", (1090, 156))
            ImageDraw.Draw(card).rounded_rectangle((0, 0, 1089, 155), radius=20, fill="#FFFFFF", outline="#D5D5D5", width=2)
            card.alpha_composite(*(lambda s: (s, ((1090 - s.width) // 2, (156 - s.height) // 2)))(text(lines[0], "core", 66, "#000000", "#A10D12", 1020)))
            put(layer, card, 960, ONE + low, shown)
        return layer
    if part == "S04" and len(lines) == 2 and reveal is not None:
        # 핵심 반전 · 문장 교체: the question stands alone, the answer takes its place when it is heard (가이드 35쪽 · 161쪽).
        size = CORE[bg]
        put(layer, text(lines[0], "core", size, ink, accent), 960, ONE + low, 1 - shown)
        put(layer, text(lines[1], "core", size, ink, accent), 960, ONE + low, shown)
        return layer
    if len(lines) == 1:
        put(layer, text(lines[0], "core", CORE[bg], ink, accent), 960, ONE + low)
    else:
        put(layer, text(plain(lines[0]), "situation", 46, situation, situation), 960, TWO[0] + low)
        put(layer, text(lines[1], "core", CORE["two"], ink, accent), 960, TWO[1] + low, shown)
    return layer


def still_frame(scene, fr):
    im = Image.new("RGBA", (1920, 1080), BG[scene.get("bg", "black")])
    im.alpha_composite(body(scene, fr))
    return im


def render_frame(scene, prev, sub, fr):
    im = still_frame(scene, fr)
    # 같은 배경끼리는 짧은 디졸브, 역할이 바뀌는 배경은 컷.
    if prev is not None and prev.get("bg", "black") == scene.get("bg", "black") and fr - scene["start"] < DISSOLVE:
        im = Image.blend(still_frame(prev, prev["end"] - 1), im, ease((fr - scene["start"] + 1) / DISSOLVE))
    if sub:
        strip = bar(sub["display_text"], scene.get("bg", "black"))
        im.alpha_composite(strip, (960 - strip.width // 2, BAR_TOP))
    return im.convert("RGB")


def moving(scene):
    """Frames where something is still moving (the renderer draws each of them; ticks elsewhere)."""
    out = set(range(scene["start"], scene["start"] + DISSOLVE))
    for key, n in (("reveal_frame", FADE), ("highlight_frame", MARK)):
        if scene.get(key) is not None:
            out |= set(range(scene[key], scene[key] + n))
    return {f for f in out if f < scene["end"]}
