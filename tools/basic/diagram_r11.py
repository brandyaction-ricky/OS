"""베마이 도식 D01–D36 · 구성 화면 S13–S47 · 사물 O01–O03 · 실제 화면 S10 · S12 (디자이너 가이드 r11 85–131쪽, 기준 영상 basic-01-v26 실측; OS 문서 「화면 스타일 정본」 8절).

A diagram scene is a title and its items. The OS times each item (scene["appear_frames"][i], the first item with the scene) and the
focus item's 강조 (scene["highlight_frame"]); a type draws its items where the guide puts them and never moves one already shown.
Every type is one function draw(c) registered with @kind("D07"); c gives the items, each item's opacity, the 강조 amount and the drawing
helpers below. Sizes are the reference video's (1920×1080): title 페이퍼로지 80px at y170, labels Pretendard Bold 44px (never under 40),
shapes inside x160–1760 and above y865. Families live in d_*.py next to this file."""
from contextlib import contextmanager
from functools import lru_cache
from PIL import Image, ImageDraw, ImageFont
from drawing import ASSETS

INK, SUB, FILL, EDGE, LINE, BORDER = "#000000", "#585858", "#ECECEC", "#585858", "#404040", "#D5D5D5"
RED, PALE, WHITE = "#A10D12", "#F9EBEB", "#FFFFFF"
LEFT, RIGHT, BOTTOM, TITLE_Y = 160, 1760, 865, 170
FACES = {"title": "Paperlogy-7Bold.ttf", "bold": "Pretendard-Bold.otf", "medium": "Pretendard-Medium.otf"}
KINDS = {}


def kind(code):
    def add(fn):
        KINDS[code] = fn
        return fn
    return add


@lru_cache(64)
def font(face, size):
    return ImageFont.truetype(str(ASSETS / "fonts" / FACES[face]), size)


def mix(a, b, t):
    a, b = (tuple(int(c[i:i + 2], 16) for i in (1, 3, 5)) for c in (a, b))
    t = min(1.0, max(0.0, t))
    return "#%02x%02x%02x" % tuple(round(x + (y - x) * t) for x, y in zip(a, b))


def wrap(line, f, width):
    """One line, or two split at the space nearest the middle when it is wider than width (가이드 86쪽: 길면 두 줄)."""
    if f.getlength(line) <= width or " " not in line:
        return [line]
    spaces = [i for i, ch in enumerate(line) if ch == " "]
    cut = min(spaces, key=lambda i: abs(i - len(line) / 2))
    return [line[:cut], line[cut + 1:]]


class Canvas:
    """One frame of one diagram. c.items[i] is the label, c.on(i) draws inside item i's fade, c.lit is 0→1 at the 강조."""

    def __init__(self, layer, scene, shown, lit):
        self.layer, self.items, self.shown, self.lit = layer, scene["items"], shown, lit
        self.focus = scene.get("focus")
        self.title, self.bg, self.objects = scene.get("title"), scene.get("bg", "gray"), scene.get("objects", [])
        self.photo = scene.get("photo")
        self.d = ImageDraw.Draw(layer)

    def alpha(self, i):
        return self.shown[i] if 0 <= i < len(self.shown) else 0.0

    def hot(self, i):
        """How far item i has turned to 강조 (0 when it is not the focus)."""
        return self.lit if i == self.focus else 0.0

    @contextmanager
    def on(self, *items):
        """Draw something that belongs to these items: it fades in with the last of them to appear."""
        a = min(self.alpha(i) for i in items)
        if a <= 0:
            yield None
            return
        if a >= 1:
            yield self.d
            return
        tmp = Image.new("RGBA", self.layer.size)
        yield ImageDraw.Draw(tmp)
        tmp.putalpha(tmp.getchannel("A").point(lambda v: round(v * a)))
        self.layer.alpha_composite(tmp)


def text(d, words, cx, cy, size=44, ink=INK, face="bold", width=420, anchor="mm"):
    """A label centred on (cx, cy); two lines when wider than width. Returns its (w, h)."""
    f = font(face, max(size, 40) if face != "title" else size)
    lines = wrap(words, f, width)
    gap = round(f.size * 1.25)
    top = cy - gap * (len(lines) - 1) / 2
    for k, line in enumerate(lines):
        d.text((cx, top + k * gap), line, font=f, fill=ink, anchor=anchor)
    return max(f.getlength(l) for l in lines), gap * len(lines)


def rich(d, words, cx, cy, size, ink, accent, face="bold"):
    """One centred line, its *강조* words in the accent colour."""
    f, parts = font(face, size), words.split("*")
    x = cx - sum(f.getlength(p) for p in parts) / 2
    for i, part in enumerate(parts):
        d.text((x, cy), part, font=f, fill=accent if i % 2 else ink, anchor="lm")
        x += f.getlength(part)


def circle(d, cx, cy, r, fill=FILL, outline=EDGE, width=3):
    d.ellipse((cx - r, cy - r, cx + r, cy + r), fill=fill, outline=outline, width=width)


def box(d, x0, y0, x1, y1, fill=FILL, outline=None, width=2, radius=0):
    if radius:
        d.rounded_rectangle((x0, y0, x1, y1), radius=radius, fill=fill, outline=outline, width=width)
    else:
        d.rectangle((x0, y0, x1, y1), fill=fill, outline=outline, width=width)


def arrow(d, points, fill=LINE, width=4, head=16):
    """A line through points with a filled head at the last point."""
    d.line(points, fill=fill, width=width, joint="curve")
    (x0, y0), (x1, y1) = points[-2], points[-1]
    length = max(1.0, ((x1 - x0) ** 2 + (y1 - y0) ** 2) ** 0.5)
    ux, uy = (x1 - x0) / length, (y1 - y0) / length
    bx, by = x1 - ux * head, y1 - uy * head
    d.polygon([(x1, y1), (bx - uy * head * 0.6, by + ux * head * 0.6), (bx + uy * head * 0.6, by - ux * head * 0.6)], fill=fill)


def node(c, i, cx, cy, r):
    """The guide's labelled circle: 보조 면 with a grey edge, filled main red with white words at the 강조."""
    with c.on(i) as d:
        if d:
            hot = c.hot(i)
            circle(d, cx, cy, r, fill=mix(FILL, RED, hot), outline=mix(EDGE, RED, hot))
            text(d, c.items[i], cx, cy, ink=mix(INK, WHITE, hot), width=r * 2 - 40)


def chip(c, i, x0, y0, x1, y1, size=44):
    """The guide's labelled box (D36 · D10): 보조 면, main red with white words at the 강조."""
    with c.on(i) as d:
        if d:
            hot = c.hot(i)
            box(d, x0, y0, x1, y1, fill=mix(FILL, RED, hot))
            text(d, c.items[i], (x0 + x1) / 2, (y0 + y1) / 2, size, mix(INK, WHITE, hot), width=x1 - x0 - 40)


def draw(layer, scene, shown, lit):
    """Title (always there) and the scene's type on layer."""
    d = ImageDraw.Draw(layer)
    if scene.get("title"):
        text(d, scene["title"], 960, TITLE_Y, 80, INK, "title", RIGHT - LEFT)
    KINDS[scene["part"]](Canvas(layer, scene, shown, lit))


# the families register themselves
import d_relation, d_compare, d_flow, d_cycle, d_rank, d_struct, d_map, d_choice, d_cause, s_forms, s_screens  # noqa: E402,F401
