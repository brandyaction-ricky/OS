"""실제 화면 S10 · S10R · S12 (가이드 r11 42 · 44쪽, 대표 확정 견본 2026-12-30): the screen alone, large, on the light background.

S12 a phone (a post · an ad · both side by side), S10 a product page with the thing it lacks, S10R a review page. They are made screens, so
they always carry 「화면 예시」 (lib/basic-storyboard-r11.ts), and reviews are stars and grey lines only: nothing there can be read as a real
person's words. The picture place takes the scene's `photo` (a file the PD put in), else the scene's object drawing, filled.
Drawn three times as large and made small, for smooth corners; each finished screen is kept, so a frame only lays it on."""
import math
from functools import lru_cache
from PIL import Image, ImageDraw, ImageFont, ImageOps
from diagram_r11 import ASSETS, FACES, kind, text
from s_forms import picture

S = 3
INK, SUB, SOFT, EDGE, RED = "#111111", "#585858", "#E9E9E9", "#D9D9D9", "#A10D12"
PAPER, DYE = "#F1ECE3", "#C9464A"   # 그림이 든 자리의 바탕과 그림 색


@lru_cache(32)
def font(face, size):
    return ImageFont.truetype(str(ASSETS / "fonts" / FACES[face]), round(size * S))


class Sheet:
    """A drawing board in screen pixels, S times as large underneath."""

    def __init__(self, w, h):
        self.im = Image.new("RGBA", (w * S, h * S))
        self.d = ImageDraw.Draw(self.im)

    def box(self, x0, y0, x1, y1, r=0, fill=None, outline=None, width=0):
        self.d.rounded_rectangle((x0 * S, y0 * S, x1 * S - 1, y1 * S - 1), r * S, fill=fill, outline=outline, width=width * S)

    def dot(self, x0, y0, x1, y1, fill):
        self.d.ellipse((x0 * S, y0 * S, x1 * S, y1 * S), fill=fill)

    def say(self, x, y, words, size, width, fill=INK, face="bold", anchor="lm"):
        """One line, smaller when it is wider than width. Returns its width."""
        while font(face, size).getlength(words) > width * S and size > 12:
            size -= 1
        self.d.text((x * S, y * S), words, font=font(face, size), fill=fill, anchor=anchor)
        return font(face, size).getlength(words) / S

    def bars(self, x, y, widths, h=16, gap=34):
        for i, w in enumerate(widths):
            self.box(x, y + i * gap, x + w, y + i * gap + h, h / 2, SOFT)

    def star(self, cx, cy, r):
        self.d.polygon([((cx + (r if i % 2 == 0 else r * .42) * math.sin(i * math.pi / 5)) * S, (cy - (r if i % 2 == 0 else r * .42) * math.cos(i * math.pi / 5)) * S)
                        for i in range(10)], fill=RED)

    def line_art(self, key, cx, cy, size, fill=None):
        """An object drawing; fill = the colour inside its outline."""
        px = round(size * S)
        at = (round(cx * S - px / 2), round(cy * S - px / 2))
        if fill:
            self.im.paste(Image.new("RGBA", (px, px), fill), at, inside(key).resize((px, px), Image.Resampling.LANCZOS))
        self.im.paste(Image.new("RGBA", (px, px), INK), at, picture(key, px))

    def shot(self, key, photo, x0, y0, x1, y1, r=0):
        """The picture place: the photo cut to fill it, or the drawing."""
        if not photo:
            self.box(x0, y0, x1, y1, r, PAPER)
            self.line_art(key, (x0 + x1) / 2, (y0 + y1) / 2, min(x1 - x0, y1 - y0) * .66, DYE)
            return
        size = (round((x1 - x0) * S), round((y1 - y0) * S))
        with Image.open(photo) as src:
            pic = Image.alpha_composite(Image.new("RGBA", size, PAPER), ImageOps.fit(src.convert("RGBA"), size, Image.Resampling.LANCZOS))   # a cut-out stands on the paper
        mask = Image.new("L", size)
        ImageDraw.Draw(mask).rounded_rectangle((0, 0, size[0] - 1, size[1] - 1), r * S, fill=255)
        self.im.paste(pic, (round(x0 * S), round(y0 * S)), mask)

    def done(self):
        return self.im.resize((self.im.width // S, self.im.height // S), Image.Resampling.LANCZOS)


@lru_cache(16)
def inside(key):
    """Everything inside a drawing's outline: what a fill from the corner cannot reach."""
    flat = ImageOps.expand(picture(key, 240).point(lambda v: 255 if v > 60 else 0), 1)
    ImageDraw.floodfill(flat, (0, 0), 128)
    return flat.point(lambda v: 0 if v == 128 else 255).crop((1, 1, 241, 241))


@lru_cache(8)
def phone(w, name, line, button, key, photo):
    """휴대폰 (가이드 틀 380×720, 모서리 56). button: 광고."""
    k = w / 380
    n = lambda v: round(v * k)
    s = Sheet(w, round(w * 720 / 380))
    h, b, y = round(w * 720 / 380), n(11), n(74)
    s.box(0, 0, w, h, n(56), "#000000")
    s.box(b, b, w - b, h - b, n(46), "#FFFFFF")
    s.dot(n(28), y - n(20), n(68), y + n(20), DYE)
    if button:
        s.say(n(80), y - n(11), name, n(22), n(232))
        s.say(n(80), y + n(13), "광고", n(17), n(232), SUB, "medium")
    else:
        s.say(n(80), y, name, n(23), n(232))
    for i in range(3):
        s.dot(w - n(50) + i * n(8), y - n(2), w - n(46) + i * n(8), y + n(2), INK)
    y = n(548)
    s.shot(key, photo, b, n(108), w - b, y)
    if button:
        s.box(b, y, w - b, y + n(54), 0, INK)
        s.say(n(28), y + n(27), button, n(22), n(290), "#FFFFFF")
        s.say(w - n(30), y + n(27), "›", n(28), n(30), "#FFFFFF", anchor="rm")
        y += n(54)
    for i, icon in enumerate(("heart", "message-circle")):
        s.line_art(icon, n(44) + i * n(42), y + n(34), n(38))
    said = s.say(n(28), y + n(72), name, n(20), n(150))
    s.say(n(28) + said + n(6), y + n(72), line, n(20), w - n(28) * 2 - said - n(6), INK, "medium")
    return s.done()


W, H = 1200, 760   # 상품 화면 · 후기 화면의 창


def window():
    s = Sheet(W, H)
    s.box(0, 0, W, H, 18, "#FFFFFF", "#C9C9C9", 2)
    s.box(2, 2, W - 2, 62, 16, "#EFEFEF")
    s.box(2, 40, W - 2, 62, 0, "#EFEFEF")
    for i in range(3):
        s.dot(24 + i * 28, 23, 40 + i * 28, 39, "#C4C4C4")
    s.box(124, 16, W - 40, 46, 15, "#FFFFFF")
    return s


PAGE_X, LACK = 580, (580, 262, W - 40, H - 148)   # 상품 화면의 오른쪽 단, 빠진 것이 있을 자리


@lru_cache(4)
def page(name, key, photo, whole):
    """whole: nothing is missing, so its description is there."""
    s = window()
    s.shot(key, photo, 40, 102, 520, H - 40, 14)
    s.say(PAGE_X, 132, name, 40, W - 40 - PAGE_X)
    s.bars(PAGE_X, 176, (434, 310))
    if whole:
        s.bars(PAGE_X, 300, (580, 540, 560, 420, 580, 360), gap=50)
    s.box(PAGE_X, H - 112, W - 40, H - 40, 14, INK)
    s.say((PAGE_X + W - 40) / 2, H - 76, "구매하기", 32, 400, "#FFFFFF", anchor="mm")
    return s.done()


@lru_cache(4)
def lack(what):
    """빠진 것: a dashed red place with its name and 「없음」."""
    x0, y0, x1, y1 = LACK
    s = Sheet(W, H)
    for a, b, flat in ((x0, x1, True), (y0, y1, False)):
        for t in range(a, b, 27):
            u = min(t + 16, b)
            for o in ((y0, y1) if flat else (x0, x1)):
                s.d.line([v * S for v in ((t, o, u, o) if flat else (o, t, o, u))], fill=RED, width=4 * S)
    s.say((x0 + x1) / 2, (y0 + y1) / 2 - 24, what, 44, x1 - x0 - 60, RED, anchor="mm")
    s.say((x0 + x1) / 2, (y0 + y1) / 2 + 40, "없음", 34, 300, SUB, "medium", "mm")
    return s.done()


@lru_cache(4)
def reviews(name, key, photo):
    """후기: stars and grey lines, never words."""
    s = window()
    s.shot(key, photo, 40, 102, 448, 551, 14)
    s.say(40, 595, name, 34, 408)
    s.bars(40, 631, (326, 204))
    s.say(508, 124, "후기", 38, 300)
    for r, (first, second) in enumerate(((469, 274), (391, 326), (443, 196))):
        y = 172 + r * 178
        s.box(508, y, W - 40, y + 157, 14, "#FFFFFF", EDGE, 2)
        s.dot(530, y + 24, 578, y + 72, SOFT)
        for i in range(5):
            s.star(612 + i * 34, y + 36, 15)
        s.bars(598, y + 64, (first, second), 14, 28)
    return s.done()


def lay(c, i, im, cx, y):
    """A finished screen, fading in with item i."""
    a = c.alpha(i)
    if a <= 0:
        return
    if a < 1:
        im = im.copy()
        im.putalpha(im.getchannel("A").point(lambda v: round(v * a)))
    c.layer.alpha_composite(im, (round(cx - im.width / 2), y))


@kind("S12")
def phones(c):
    """휴대폰: 게시물(이름 · 한 줄), 광고(+ 버튼), 광고와 게시물 나란히(이름 · 광고 한 줄 · 버튼 · 게시물 한 줄)."""
    key, name, line = c.objects[0], c.items[0], c.items[1]
    if len(c.items) < 4:
        lay(c, 0, phone(414, name, line, c.items[2] if len(c.items) == 3 else "", key, c.photo), 960, 60)
        return
    for i, x, im, label in ((0, 700, phone(360, name, line, c.items[2], key, c.photo), "광고"), (3, 1220, phone(360, name, c.items[3], "", key, c.photo), "인스타")):
        lay(c, i, im, x, 40)
        with c.on(i) as d:
            if d:
                text(d, label, x, 790, 56, "#000000", "title")


@kind("S10")
def product(c):
    """상품 화면, 둘째 항목은 그 화면에 빠진 것."""
    lay(c, 0, page(c.items[0], c.objects[0], c.photo, len(c.items) == 1), 960, 70)
    if len(c.items) == 2:
        lay(c, 1, lack(c.items[1]), 960, 70)


@kind("S10R")
def review_page(c):
    lay(c, 0, reviews(c.items[0], c.objects[0], c.photo), 960, 70)
