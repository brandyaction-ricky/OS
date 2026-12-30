"""베마이 화면 스타일 r11 (디자이너 가이드 r11, 2026-12-15; OS 문서 「베이직한 마케팅 이야기 — 화면 스타일 정본」).

The guide's scene numbers (S02 · S03 · S04 · S08 text, D01–D36 diagrams in diagram_r11.py, S13–S47 cards and O01–O03 things in s_forms.py,
S10 · S12 screens in s_screens.py,
C04 a person in one of the guide's five basic poses, alone in the middle, pose/<key>.png on the render PC (full body, black lines, so on
white or light gray only; C01–C03 put words beside it, only in lists made before 2026-12-29); A01 · A02 the designer's situation pictures, art/<key>.png on the render PC; S48 the end screen; v6 itself is
drawing.py, left as is for videos already made), drawn to the guide: a background by role
(black · main red · white · light gray), 페이퍼로지 7Bold core line, Pretendard Medium situation line, a KoPubWorld 돋움 subtitle bar
that never hides, fades and dissolves instead of cuts. Values not in the guide are marked 「가이드 밖」 for the owner to confirm."""
from functools import lru_cache
from PIL import Image, ImageChops, ImageDraw, ImageFont
from drawing import ASSETS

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
# 인물 장면 (가이드 156 · 160쪽, 기준 영상 02:33 · 04:39): 인물 높이 480px가 한쪽, 문장은 옆에 왼쪽 맞춤. 말풍선은 가이드 부품에 없어 그리지 않는다.
FIGURE, FIGURE_X, WORDS_X = 480, {"left": 490, "right": 1430}, {"left": 190, "right": 787}
CORE = {"two": 103, "black": 112, "red": 105, "white": 105, "gray": 105}
BAR_TOP, BAR_H, BAR_PAD = 925, 70, 30   # 자막 막대 70px, 아래 85px, 좌우 30px, 모서리 없음
FADE, DISSOLVE, MARK = 11, 9, 9          # 등장 0.35초, 같은 배경 디졸브 0.3초, 강조 0.3초 (frames)
# 원화 (가이드 10절 · 162쪽): 단독은 1,380 × 624 자리에 삽화(흰 여백까지)를 통째로 — 디자이너 재편집본에서 잰 크기(그림 폭 약 1,000px) — 그림이 보이는
# 영역을 자막 위 가운데에; 한쪽에 문장이 있으면 남은 공간에 통째로. The pictures come on white, so they are multiplied onto the white or light-gray background (never cropped beyond their white margin).
ALONE, ALONE_H, ALONE_Y = 1380, 624, 467
HALF_X, SIDE = 560, (1000, 120, 1760, 865)   # A02 · S48: lines centred in x160–960; A02 picture in the right box
END_BOX = (1119, 357, 1761, 718)             # S48 다음 영상 자리 16:9 (642×361): 옅은 레드 면 + 점선 (가이드 84쪽 · 디자이너 08:57)
CHANNEL = "베이직한 마케팅 이야기"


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


@lru_cache(16)
def art(key, width, height, whole=False):
    """A designer picture, its white margin trimmed, fitted inside width × height (whole: the picture with its margin fits there, then the trim)."""
    path = ASSETS / "art" / f"{key}.png"
    if not path.is_file():
        raise ValueError(f"원화 파일 없음: art/{key}.png — 영상 PC의 basic-assets/art에 넣어 주세요")
    with Image.open(path) as src:
        im = src.convert("RGB")
    full = im.size
    ink = ImageChops.invert(im.convert("L")).point(lambda v: 255 if v > 10 else 0).getbbox()
    if ink:
        im = im.crop(ink)
    w, h = full if whole else im.size
    k = min(width / w, height / h)
    return im.resize((round(im.width * k), round(im.height * k)), Image.Resampling.LANCZOS)


def place_art(canvas, scene):
    """Multiply the scene's picture onto the background (white stays the background)."""
    if scene["part"] == "A01":
        pic = art(scene["art"], ALONE, ALONE_H, True)
        x, y = 960 - pic.width // 2, ALONE_Y - pic.height // 2
    else:
        x0, y0, x1, y1 = SIDE
        pic = art(scene["art"], x1 - x0, y1 - y0)
        x, y = x0 + (x1 - x0 - pic.width) // 2, y0 + (y1 - y0 - pic.height) // 2
    box = (x, y, x + pic.width, y + pic.height)
    canvas.paste(ImageChops.multiply(canvas.crop(box).convert("RGB"), pic), box)


@lru_cache(8)
def pose(key, height):
    """A basic pose (transparent PNG), trimmed to the figure, this tall."""
    path = ASSETS / "pose" / f"{key}.png"
    if not path.is_file():
        raise ValueError(f"자세 그림 없음: pose/{key}.png — 영상 PC의 basic-assets/pose에 넣어 주세요")
    with Image.open(path) as src:
        im = src.convert("RGBA")
    im = im.crop(im.getchannel("A").getbbox())
    return im.resize((round(im.width * height / im.height), height), Image.Resampling.LANCZOS)


def person(scene):
    return scene["part"] in ("C01", "C02", "C03", "C04")


def words(layer, line, size, x, cy, ink, accent, opacity=1.0, face="core"):
    """A left-aligned line whose first letter starts at x."""
    strip = text(line, face, size, ink, accent, 1770 - x)
    put(layer, strip, x - 4 + strip.width / 2, cy, opacity)


def beside(layer, scene, ink, accent, situation, shown):
    """인물 C04 가운데, 또는 인물과 옆 문장(2026-12-29 전 장면표): C01 인물 왼쪽, C02 인물 오른쪽, C03 인물 왼쪽 + 상황 · 설명 · 답(마지막 줄, reveal에 뜸)."""
    side = "right" if scene["part"] == "C02" else "left"
    img = pose(scene.get("pose", "ok"), FIGURE)
    if scene["part"] == "C04":   # 인물만: 가운데, 글자 없음 — the same middle as a picture alone
        layer.alpha_composite(img, (960 - img.width // 2, ALONE_Y - FIGURE // 2))
        return
    layer.alpha_composite(img, (FIGURE_X[side] - img.width // 2, 490 - FIGURE // 2))
    x = WORDS_X["left" if side == "right" else "right"]
    lines = scene.get("lines", [])
    if scene["part"] == "C03" and len(lines) == 1:   # a story made before 2026-12-22: its bubble asked, the sign answered
        lines = [scene.get("bubble") or "", lines[0]] if scene.get("bubble") else lines
    if len(lines) == 1:
        words(layer, lines[0], 88, x, 490, ink, accent)
    elif len(lines) == 2:
        words(layer, lines[0].replace("*", ""), 46, x, 425, situation, situation, face="situation")
        words(layer, lines[1], 88, x, 530, ink, accent, shown)
    else:
        middle = lines[1:-1]
        top = 490 - (len(middle) * 97 + 250) / 2 + 23
        words(layer, lines[0].replace("*", ""), 46, x, top, situation, situation, face="situation")
        for k, line in enumerate(middle):
            words(layer, line, 67, x, top + 105 + k * 97, ink, accent)
        words(layer, lines[-1], 100, x, top + 105 + len(middle) * 97 + 50, accent, accent, shown)


def dashes(d, box, fill, dash=18, gap=12):
    x0, y0, x1, y1 = box
    for a, b, flat in ((x0, x1, True), (y0, y1, False)):
        t = a
        while t < b:
            u = min(t + dash, b)
            for other in ((y0, y1) if flat else (x0, x1)):
                d.line([(t, other), (u, other)] if flat else [(other, t), (other, u)], fill=fill, width=2)
            t += dash + gap


def end_screen(layer, lines):
    """엔드 화면 (P14): 왼쪽 위 채널 이름 60px, 핵심 문장 80px 메인 레드, 댓글 부탁 한 줄, 오른쪽 다음 영상 자리(옅은 레드 면 + 점선)."""
    d = ImageDraw.Draw(layer)
    d.rounded_rectangle(END_BOX, radius=20, fill="#F9EBEB")
    dashes(d, (END_BOX[0] + 20, END_BOX[1] + 20, END_BOX[2] - 20, END_BOX[3] - 20), "#D9A5A7")
    words(layer, CHANNEL, 60, 165, 294, "#000000", "#000000")
    y = 465
    for line in lines:
        words(layer, line, 80, 165, y, "#A10D12", "#A10D12")
        y += 112
    if not any("댓글" in line for line in lines):
        words(layer, "댓글로 남겨 주세요", 46, 165, y + 28, "#585858", "#585858", face="situation")


def body(scene, fr):
    """Everything but the background and the subtitle, as one RGBA layer, at frame fr."""
    bg, part, lines = scene.get("bg", "black"), scene["part"], scene.get("lines", [])
    layer = Image.new("RGBA", (1920, 1080))
    ink, accent, situation = INK[bg], ACCENT[bg], SITUATION[bg]
    if "appear_frames" in scene:
        # 도식 · 구성 화면 · 사물: each item fades in on its own frame (the OS times them), the focus turns red on the highlight
        mark = scene.get("highlight_frame")
        import diagram_r11
        diagram_r11.draw(layer, scene, [ease((fr - f) / FADE) for f in scene["appear_frames"]], 0.0 if mark is None else ease((fr - mark) / MARK))
        return layer
    reveal = scene.get("reveal_frame")
    shown = 1.0 if reveal is None else ease((fr - reveal) / FADE)
    if part == "A01":
        return layer
    if part == "S48":
        end_screen(layer, lines)
        return layer
    if part == "A02":
        # 원화와 문장: 왼쪽 반쪽에 가운데 정렬, 오른쪽은 원화
        if len(lines) == 1:
            put(layer, text(lines[0], "core", CORE["two"], ink, accent, 800), HALF_X, ONE)
        else:
            put(layer, text(lines[0].replace("*", ""), "situation", 46, situation, situation, 800), HALF_X, TWO[0])
            put(layer, text(lines[1], "core", CORE["two"], ink, accent, 800), HALF_X, TWO[1], shown)
        return layer
    if person(scene):
        beside(layer, scene, ink, accent, situation, shown)
        return layer
    plain = lambda s: s.replace("*", "")
    if part == "S04" and len(lines) == 2 and reveal is not None:
        # 핵심 반전 · 문장 교체: the question stands alone, the answer takes its place when it is heard (가이드 35쪽 · 161쪽).
        size = CORE[bg]
        put(layer, text(lines[0], "core", size, ink, accent), 960, ONE, 1 - shown)
        put(layer, text(lines[1], "core", size, ink, accent), 960, ONE, shown)
        return layer
    if len(lines) == 1:
        put(layer, text(lines[0], "core", CORE[bg], ink, accent), 960, ONE)
    else:
        put(layer, text(plain(lines[0]), "situation", 46, situation, situation), 960, TWO[0])
        put(layer, text(lines[1], "core", CORE["two"], ink, accent), 960, TWO[1], shown)
    return layer


def still_frame(scene, fr):
    if scene.get("frames"):   # 장면에 넣은 그림 · 영상: in place of everything the scene draws
        return Image.open(scene["frames"][max(0, min(fr - scene["start"], len(scene["frames"]) - 1))]).convert("RGBA")
    im = Image.new("RGBA", (1920, 1080), BG[scene.get("bg", "black")])
    if scene["part"] in ("A01", "A02"):
        place_art(im, scene)
    im.alpha_composite(body(scene, fr))
    if scene.get("caption"):
        # 작은 캡션 (예시 · 출처 표시, 가이드 10 · 74쪽 Medium 33 회색): 가운데 아래 (디자이너 피드백 2026-12-22)
        strip = text(scene["caption"], "situation", 33, SITUATION[scene.get("bg", "black")], "#000000")
        x, y = 960, 838
        # a tall drawing reaches down there: the caption goes just above the subtitle bar (looked up on the finished picture, so it never jumps)
        # (and always under the S10 · S12 screens, clear of the names beside it)
        if scene["part"][:3] in ("S10", "S12") or body(scene, scene["end"]).crop((round(x - strip.width / 2), y - 22, round(x + strip.width / 2), y + 22)).getbbox():
            y = 889
        put(im, strip, x, y)
    return im


def render_frame(scene, prev, sub, fr):
    im = still_frame(scene, fr)
    # 같은 배경끼리는 짧은 디졸브, 역할이 바뀌는 배경은 컷.
    if prev is not None and prev.get("bg", "black") == scene.get("bg", "black") and fr - scene["start"] < DISSOLVE:
        im = Image.blend(still_frame(prev, prev["end"] - 1), im, ease((fr - scene["start"] + 1) / DISSOLVE))
    if sub and scene["part"] != "S48":   # 엔드 화면에는 자막을 넣지 않는다 (가이드 4절)
        strip = bar(sub["display_text"], scene.get("bg", "black"))
        im.alpha_composite(strip, (960 - strip.width // 2, BAR_TOP))
    return im.convert("RGB")


def moving(scene):
    """Frames where something is still moving (the renderer draws each of them; ticks elsewhere)."""
    out = set(range(scene["start"], scene["start"] + DISSOLVE))
    for key, n in (("reveal_frame", FADE), ("highlight_frame", MARK)):
        if scene.get(key) is not None:
            out |= set(range(scene[key], scene[key] + n))
    for f in scene.get("appear_frames", []):
        out |= set(range(f, f + FADE))
    return {f for f in out if f < scene["end"]}
