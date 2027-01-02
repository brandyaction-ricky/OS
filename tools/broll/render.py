"""B-roll 에세이형 렌더러 (「B-roll 에세이형 정본」 §2): the owner's own footage under the voice. Every scene is one clip from the clip
warehouse (or a black card), graded to one look and joined with short dissolves; the small subtitles, the big handwritten lines and the
black-card lines are one ASS file; the music runs under the voice and ducks while it speaks, with a scene's place sound very low under it
(scenes' sound) and a pen stroke as each numbered part card comes in (대표 2026-11-30 · 12-01). A clip scene may carry a diagram (스톡 위 도식,
대표 2026-12-07): the clip dimmed, white lines and short words drawn in as each item is said; ASS drawings in the same file. Plain ffmpeg
(with libass): no frame capture.
감성 유지판 (story.look "gamsung", 대표 2026-12-12 「지금의 버전과 뉴 버전을 구분해서 2개 다 쓸 수 있게」 · 「롱폼 퀄리티업 규격 v3」): theme.json
looks.gamsung over the base values: big bottom subtitles on a dark band with one yellow keyword each (subtitles [a, b, text, word]), Myeongjo
number cards with the ordinal above (「두 번째」) and a page-turn sound, quote scenes (검은 바탕 명조 인용 카드) that hide the subtitles.
usage: python render.py story.json voice.wav out.mp4 --clips DIR --fonts DIR [--fonts DIR …] [--theme theme.json] [--music FILE] [--sheets DIR] [--preview]
  --fonts: one or more folders (the engine package's Pretendard, a folder with Nanum Pen Script); libass reads them as one.
  story.json: { look?, duration, scenes: [{ from, to, clip, in, sound?, diagram? } | { from, to, black: "1. 한 줄", sound? } | { from, to, quote: { lines, source } }],
    hand: [{ from, to, text }], subtitles: [[a, b, text, word?]] }
    diagram: { kind: define | list | compare | flow, items: [{ from, text }] } (checked by the OS: lib/broll-storyboard.ts)
  --music-dir: the engine package's assets/bgm; the place sounds and the pen stroke are read from its neighbours assets/amb and assets/sfx.
  --sheets DIR: no video; one still per scene, twelve to a sheet (preview_01.png …) and sheets.json { sheets, cells, scenes } in DIR.
  --preview: half size, fast encode (③ 미리보기).
  --cache DIR: every scene's finished stretch of video (its fade-in from the scene before, its subtitles, the final encode) is kept in DIR by
    what made it (clips, seconds, look, size, subtitle file); a render that finds one there links it instead of making it again, so a video
    made again with one clip changed (장면 클립 바꾸기, 대표 2026-12-14 「딱 해당부분만 작업하게」) makes two stretches (the scene and the
    fade into the next) and one with only its sound changed makes none. What the video no longer uses is removed.
  Writes out.qa.json { errors, issues, lines }. Exit 1 when a clip is missing or ffmpeg fails, 2 when the check finds problems (it still renders)."""
import argparse, hashlib, json, math, os, re, shutil, subprocess, sys, tempfile, time
from pathlib import Path

HERE = Path(__file__).resolve().parent
FF = os.environ.get("FFMPEG", "ffmpeg")
# The render PCs' FFMPEG is imageio-ffmpeg's build (it has libass) and ships no ffprobe beside it: then the one on PATH or Homebrew's.
_beside = Path(FF).with_name("ffprobe") if os.sep in FF else None
FP = os.environ.get("FFPROBE") or (str(_beside) if _beside and _beside.exists() else shutil.which("ffprobe") or "/opt/homebrew/bin/ffprobe")


def ff(*args):
    r = subprocess.run([FF, "-v", "error", "-y", *map(str, args)], capture_output=True, text=True)
    if r.returncode: raise RuntimeError(r.stderr.strip()[-2000:])


def probe(file):
    r = subprocess.run([FP, "-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height:stream_side_data=rotation:format=duration",
                        "-of", "json", str(file)], capture_output=True, text=True)
    d = json.loads(r.stdout or "{}"); s = (d.get("streams") or [{}])[0]
    w, h = s.get("width", 0), s.get("height", 0)
    if abs(int(next((x.get("rotation", 0) for x in s.get("side_data_list", []) if "rotation" in x), 0))) == 90: w, h = h, w
    return float(d.get("format", {}).get("duration", 0) or 0), w, h


def ass_text(s):
    return str(s).replace("\\", "＼").replace("{", "(").replace("}", ")").replace("\n", "\\N")


def ass_time(t):
    t = max(0.0, t); cs = int(round(t * 100)); return f"{cs // 360000}:{cs // 6000 % 60:02d}:{cs // 100 % 60:02d}.{cs % 100:02d}"


def text_width(text, size):
    """About how wide a line of Nanum Pen Script is at an ASS font size: Hangul ~0.5 of the size, Latin, digits and spaces ~0.3 (measured)."""
    return size * sum(0.5 if ord(ch) > 0x2000 else 0.3 for ch in text)


def stroke(x1, y1, x2, y2, w):
    """An ASS drawing of a straight line w wide (a thin four-point polygon)."""
    L = math.hypot(x2 - x1, y2 - y1) or 1; nx, ny = -(y2 - y1) / L * w / 2, (x2 - x1) / L * w / 2
    return "m {} {} l {} {} {} {} {} {} ".format(*(round(v) for v in (x1 + nx, y1 + ny, x2 + nx, y2 + ny, x2 - nx, y2 - ny, x1 - nx, y1 - ny)))


def diagram_parts(sc, theme, W, H):
    """[(from, x0, x1, [(x, y, size, align, text)], drawing)]: one part per item, its words and lines, swept in from x0 to x1 from its phrase.
    define 「A = B」 · list 「1. …」 rows · compare left | right · flow A → B → C. Everything stays above the subtitles."""
    d, k = theme["diagram"], H / 1080
    kind, items = sc["diagram"]["kind"], sc["diagram"]["items"]
    base, lw, cy, gap = d["size"] * k, d["line"] * k, d["y"] * H, 22 * k
    fit = lambda text, width: min(base, width / max(1e-6, text_width(text, 1)))
    under = lambda x, y, size, w: stroke(x, y + size * 0.5, x + w, y + size * 0.5, lw)
    parts = []
    if kind == "define":   # A = B, the three centred as one line; 「=」 drawn just before B
        sizes = [fit(it["text"], W * 0.4) for it in items[:2]]; ws = [text_width(it["text"], z) for it, z in zip(items, sizes)]
        eq, sp = 56 * k, 44 * k; x = (W - ws[0] - ws[1] - eq - 2 * sp) / 2
        a, e, b = x, x + ws[0] + sp, x + ws[0] + 2 * sp + eq
        bars = stroke(e, cy - 12 * k, e + eq, cy - 12 * k, lw) + stroke(e, cy + 12 * k, e + eq, cy + 12 * k, lw)
        parts.append((items[0]["from"], a - gap, a + ws[0] + gap, [(a + ws[0] / 2, cy, sizes[0], 5, items[0]["text"])], under(a, cy, sizes[0], ws[0])))
        parts.append((items[1]["from"], e - gap, b + ws[1] + gap, [(b + ws[1] / 2, cy, sizes[1], 5, items[1]["text"])], bars + under(b, cy, sizes[1], ws[1])))
    elif kind == "compare":   # left | right; the dividing line drawn after the left one
        for i, it in enumerate(items[:2]):
            cx = W * (0.27 if i == 0 else 0.73); size = fit(it["text"], W * 0.36); w = text_width(it["text"], size)
            draw = under(cx - w / 2, cy, size, w) + (stroke(W / 2, cy - 170 * k, W / 2, cy + 170 * k, lw) if i == 0 else "")
            parts.append((it["from"], cx - w / 2 - gap, (W / 2 + lw if i == 0 else cx + w / 2) + gap, [(cx, cy, size, 5, it["text"])], draw))
    elif kind == "list":
        texts = [f"{i + 1}. {it['text']}" for i, it in enumerate(items)]
        size = min(fit(t, W * 0.6) for t in texts); step = size * 1.45; x = W * 0.22
        for i, (it, t) in enumerate(zip(items, texts)):
            y = cy + (i - (len(items) - 1) / 2) * step; w = text_width(t, size)
            parts.append((it["from"], x - gap, x + w + gap, [(x, y, size, 4, t)], under(x, y, size, w)))
    else:   # flow
        n = len(items); slot = W * 0.84 / n; arrow = 90 * k
        size = min(fit(it["text"], slot - arrow) for it in items)
        xs = [W * 0.08 + slot * (i + 0.5) for i in range(n)]; ws = [text_width(it["text"], size) for it in items]
        for i, it in enumerate(items):
            draw, x0 = "", xs[i] - ws[i] / 2 - gap
            if i:
                a, b = xs[i - 1] + ws[i - 1] / 2 + gap, xs[i] - ws[i] / 2 - gap; head = 18 * k
                draw = stroke(a, cy, b, cy, lw) + stroke(b - head, cy - head, b, cy, lw) + stroke(b - head, cy + head, b, cy, lw); x0 = a
            parts.append((it["from"], x0, xs[i] + ws[i] / 2 + gap, [(xs[i], cy, size, 5, it["text"])], draw))
    return parts


ORDINAL = ["첫", "두", "세", "네", "다섯", "여섯", "일곱", "여덟", "아홉", "열"]


def with_inserts(story):
    """장면에 넣은 그림 · 영상 (scene.insert, a 1920×1080 file): shown in place of the scene's clip, card, quote or diagram and of the words
    handwritten over it. The place's sound and the subtitles stay."""
    scenes = [{**{k: v for k, v in sc.items() if k not in ("black", "quote", "diagram")}, "clip": sc["insert"]} if sc.get("insert") else sc for sc in story["scenes"]]
    spans = [(sc["from"], sc["to"]) for sc in scenes if sc.get("insert")]
    hand = [{**x, "from": a, "to": b} for x in story.get("hand", []) for a, b in outside(x["from"], x["to"], spans)] if spans else story.get("hand", [])
    return {**story, "scenes": scenes, "hand": hand}


def with_look(theme, look):
    """The base theme with looks[look]'s values over it (one level deep: a key's own values are merged)."""
    over = (theme.get("looks") or {}).get(look or "") or {}
    return {**theme, **{k: ({**theme.get(k, {}), **v} if isinstance(v, dict) and isinstance(theme.get(k), dict) else v) for k, v in over.items()}}


def outside(a, b, spans):
    """[a, b] with the spans cut out: the parts of a subtitle not under a quote card (each kept if 0.2 s or more)."""
    parts = [(a, b)]
    for x, y in spans:
        parts = [q for p, r in parts for q in ((p, min(r, x)), (max(p, y), r)) if q[1] - q[0] >= 0.2] if x < b and y > a else parts
    return parts


def build_ass(story, theme, W, H):
    s, h, c = theme["sub"], theme["hand"], theme["card"]
    k = H / 1080
    style = lambda name, font, size, outline, shadow, align, mv, oc="&H90000000", back="&H80000000": (
        f"Style: {name},{font},{round(size * k)},&H00FFFFFF,&H00FFFFFF,{oc},{back},0,0,0,0,100,100,0,0,1,{outline * k:.1f},{shadow * k:.1f},{align},60,60,{round(mv * k)},1")
    lines = ["[Script Info]", "ScriptType: v4.00+", f"PlayResX: {W}", f"PlayResY: {H}", "WrapStyle: 0", "",
             "[V4+ Styles]", "Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding",
             style("Sub", s["font"], s["size"], s["outline"], s["shadow"], 2, s["marginV"], s.get("outlineColour", "&H90000000"), s.get("back", "&H80000000")),
             style("Hand", h["font"], h["size"], 0, h["shadow"], 5, 0),
             style("Card", c["font"], c["size"], 0, 0, 5, 0),
             style("Diagram", theme["diagram"]["font"], theme["diagram"]["size"], 0, theme["diagram"]["shadow"], 5, 0), "",
             "[Events]", "Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text"]
    def ev(st, a, b, text, fade=0):
        tag = "{\\fad(%d,%d)}" % (fade, fade) if fade else ""
        lines.append(f"Dialogue: 0,{ass_time(a)},{ass_time(b)},{st},,0,0,0,,{tag}{ass_text(text)}")
    # 감성 유지판: a dark band under the subtitles, fading in from `top` to full at `full` (1080 px). The other looks have it only under a file
    # put in a scene (장면에 그림 · 영상 넣기): white subtitles over a white screenshot could not be read.
    spans = [(0, float(story["duration"]), "")] if theme.get("band") else [(sc["from"], sc["to"], "\\fad(300,300)") for sc in story["scenes"] if sc.get("insert")]
    band = theme.get("band") or {"top": 830, "full": 960, "alpha": 165}
    for since, until, fad in spans:
        top, full, alpha, step = band["top"] * k, band["full"] * k, band["alpha"], 10 * k
        y = top
        while y < H:
            o = alpha * min(1.0, (y + step / 2 - top) / max(1.0, full - top))
            lines.append(f"Dialogue: 0,{ass_time(since)},{ass_time(until)},Card,,0,0,0,,{{\\an7\\pos(0,0)\\bord0\\shad0{fad}\\1c&H000000&"
                         f"\\1a&H{255 - round(o):02X}&\\p1}}m 0 {round(y)} l {W} {round(y)} {W} {round(min(H, y + step))} 0 {round(min(H, y + step))}{{\\p0}}")
            y += step
    ct = theme.get("cardTop")   # 감성 유지판: 「두 번째」 small above the title, both in Myeongjo
    for sc in story["scenes"]:
        if isinstance(sc.get("black"), str) and sc["black"].strip():   # 「2. 미래의 …」: the number on its own line, like the reference videos
            if not ct: ev("Card", sc["from"], sc["to"], re.sub(r"^\s*(\d+\.)\s*", "\\1\n", sc["black"].strip()), c["fade"]); continue
            m = re.match(r"^\s*(\d+)\.\s*(.*)$", sc["black"].strip())
            n, title = (int(m.group(1)), m.group(2)) if m else (0, sc["black"].strip())
            fad = "\\fad(%d,%d)" % (c["fade"], c["fade"])
            if 0 < n <= len(ORDINAL):
                lines.append(f"Dialogue: 0,{ass_time(sc['from'])},{ass_time(sc['to'])},Card,,0,0,0,,{{\\an8\\pos({W // 2},{round(ct['y'] * k)})\\fs{round(ct['size'] * k)}"
                             f"\\1c{ct['colour']}{fad}}}{ORDINAL[n - 1]} 번째")
            lines.append(f"Dialogue: 0,{ass_time(sc['from'])},{ass_time(sc['to'])},Card,,0,0,0,,{{\\an8\\pos({W // 2},{round(c['y'] * k)})\\1c{c.get('colour', '&HFFFFFF&')}{fad}}}{ass_text(title)}")
    q = theme.get("quote")
    for sc in story["scenes"]:   # 인용 카드: the lines in Myeongjo, the source small and grey under them
        if not sc.get("quote") or not q: continue
        qs, n = sc["quote"], len(sc["quote"]["lines"])
        top, fad = q["y"] + (2 - n) * q["step"] / 2, "\\fad(%d,%d)" % (q["fade"], q["fade"])
        rows = [(top + i * q["step"], q["size"], q["colour"], t) for i, t in enumerate(qs["lines"])] + [(top + n * q["step"] + q["gap"], q["sourceSize"], q["sourceColour"], qs["source"])]
        for y, size, colour, text in rows:
            lines.append(f"Dialogue: 0,{ass_time(sc['from'])},{ass_time(sc['to'])},Card,,0,0,0,,{{\\an8\\pos({W // 2},{round(y * k)})\\fs{round(size * k)}"
                         f"\\1c{colour}{fad}}}{ass_text(text)}")
    dg = theme["diagram"]
    for sc in story["scenes"]:   # before the subtitles: same layer, drawn in file order, so the veil never dims them
        if not sc.get("diagram"): continue
        a, b, fade, sweep = sc["from"], sc["to"], dg["fade"], int(dg["draw"] * 1000)
        lines.append(f"Dialogue: 0,{ass_time(a)},{ass_time(b)},Diagram,,0,0,0,,{{\\an7\\pos(0,0)\\bord0\\shad0\\1c&H000000&\\1a&H{round(255 * (1 - dg['veil'])):02X}&"
                     f"\\fad({fade},{fade})\\p1}}m 0 0 l {W} 0 {W} {H} 0 {H}{{\\p0}}")
        for at, x0, x1, texts, draw in diagram_parts(sc, theme, W, H):
            reveal = f"\\clip({round(x0)},0,{round(x0) + 1},{H})\\t(0,{sweep},\\clip({round(x0)},0,{round(x1)},{H}))\\fad(0,{fade})"
            for x, y, size, align, text in texts:
                lines.append(f"Dialogue: 0,{ass_time(at)},{ass_time(b)},Diagram,,0,0,0,,{{\\an{align}\\pos({round(x)},{round(y)})\\fs{round(size)}{reveal}}}{ass_text(text)}")
            if draw: lines.append(f"Dialogue: 0,{ass_time(at)},{ass_time(b)},Diagram,,0,0,0,,{{\\an7\\pos(0,0)\\bord0{reveal}\\p1}}{draw.strip()}{{\\p0}}")
    for x in story.get("hand", []): ev("Hand", x["from"], x["to"], x["text"], h["fade"])
    quotes = [(sc["from"], sc["to"]) for sc in story["scenes"] if sc.get("quote")]
    hl = theme.get("hl")
    for a, b, text, *word in story.get("subtitles", []):   # 감성 유지판: one word yellow; none under a quote card
        line = ass_text(text)
        if word and hl and ass_text(word[0]) in line: line = line.replace(ass_text(word[0]), f"{{\\1c{hl}}}{ass_text(word[0])}{{\\1c&HFFFFFF&}}", 1)
        for x, y in outside(a, b, quotes): lines.append(f"Dialogue: 0,{ass_time(x)},{ass_time(y)},Sub,,0,0,0,,{line}")
    return "\n".join(lines) + "\n"


def check(story, clips):
    """Problems the renderer still works around (lines) and ones that stop it (errors). Scenes must tile 0 … duration."""
    errors, lines, info = [], [], {}
    scenes, dur = story["scenes"], float(story["duration"])
    if not scenes: errors.append("장면이 없어요")
    for i, sc in enumerate(scenes):
        n = i + 1
        if sc["to"] <= sc["from"]: errors.append(f"{n}번 장면 길이가 0초예요")
        if i and abs(sc["from"] - scenes[i - 1]["to"]) > 0.05: errors.append(f"{n}번 장면이 앞 장면 끝({scenes[i - 1]['to']:.2f}초)에 이어지지 않아요")
        if "black" in sc or "quote" in sc: continue
        if sc.get("insert"): info[n] = (60.0, 1920, 1080); continue   # 장면에 넣은 그림 · 영상: made that size by the worker; a short clip stays on its last picture
        f = clips / sc["clip"]
        if not f.is_file(): errors.append(f"{n}번 장면 클립이 창고에 없어요: {sc['clip']}"); continue
        info[n] = probe(f)
        if info[n][0] < float(sc.get("in", 0)) + (sc["to"] - sc["from"]):
            lines.append(f"{n}번 장면: 클립이 장면보다 짧아 마지막 화면을 멈춰 채워요")
    if scenes and (abs(scenes[0]["from"]) > 0.05 or abs(scenes[-1]["to"] - dur) > 0.05): errors.append(f"장면이 0초~{dur:.2f}초를 다 덮지 않아요")
    return errors, lines, info


class Cache:
    """--cache DIR: a scene's finished stretch of video is a file named by the hash of everything that made it. take() links one made
    before into place (True) or says the caller must make it; keep() files a new one. prune() drops what this render did not use.
    Without a DIR it does nothing."""
    def __init__(self, folder):
        self.dir, self.used = (Path(folder).resolve() if folder else None), set()   # absolute: files are linked from another folder
        if self.dir: self.dir.mkdir(parents=True, exist_ok=True)

    @staticmethod
    def key(*parts):
        return hashlib.sha1(json.dumps(parts, ensure_ascii=False, default=str).encode()).hexdigest()[:24]

    def has(self, key):
        if not self.dir: return False
        self.used.add(key); f = self.dir / f"{key}.mp4"
        return f.is_file() and f.stat().st_size > 0

    def take(self, key, out):
        if not self.has(key): return False
        if out.exists(): out.unlink()
        out.symlink_to(self.dir / f"{key}.mp4")
        return True

    def keep(self, key, out):
        if not self.dir: return
        tmp = self.dir / f"{key}.part"; shutil.copyfile(out, tmp); os.replace(tmp, self.dir / f"{key}.mp4")

    def prune(self):
        if not self.dir: return
        for f in self.dir.iterdir():
            if f.stem not in self.used: f.unlink(missing_ok=True)


def piece(sc, n, info, clips, length, theme, W, H, fast):
    """One scene's ffmpeg arguments (all but the output), and its key: those arguments with the clip file's size and date."""
    fps, look = theme["frame"]["fps"], theme["look"]
    enc = ["-c:v", "libx264", "-preset", "ultrafast" if fast else "veryfast", "-crf", "23" if fast else "17", "-pix_fmt", "yuv420p", "-an"]
    tail = f"fps={fps},format=yuv420p,setsar=1,settb=AVTB,setpts=PTS-STARTPTS"
    if "black" in sc or "quote" in sc:
        args = ["-f", "lavfi", "-i", f"color=black:s={W}x{H}:r={fps}", "-t", f"{length:.3f}", "-vf", tail, *enc]
        return args, Cache.key(args)
    if sc.get("insert"): sc, look = {**sc, "in": 0}, "null"   # as it was uploaded, without the clips' colour
    dur, w, h = info[n]
    start = max(0.0, min(float(sc.get("in", 0)), dur - 0.1))
    fill = f"scale={W}:{H}:force_original_aspect_ratio=increase,crop={W}:{H}"
    vf = (f"split[a][b];[a]{fill},boxblur={theme['portraitBlur']}[bg];[b]scale=-2:{H}[fg];[bg][fg]overlay=(W-w)/2:0" if h > w else fill)
    vf += f",{look},tpad=stop_mode=clone:stop_duration={length:.3f},trim=duration={length:.3f},{tail}"
    src = clips / sc["clip"]; st = src.stat()
    args = ["-ss", f"{start:.3f}", "-i", src, "-t", f"{length:.3f}", "-filter_complex", vf, *enc]
    return args, Cache.key(args, st.st_size, int(st.st_mtime))


def sheets(video, story, out, theme):
    from PIL import Image, ImageDraw
    sh, scenes = theme["sheet"], story["scenes"]
    per = sh["cols"] * sh["rows"]; names = []
    hands = story.get("hand", [])
    with tempfile.TemporaryDirectory() as tmp:
        cells = []
        for i, sc in enumerate(scenes):
            hit = next((x for x in hands if x["from"] < sc["to"] and x["to"] > sc["from"]), None)   # show the handwritten line when it is on
            t = (max(hit["from"], sc["from"]) + min(hit["to"], sc["to"])) / 2 if hit else (sc["from"] + sc["to"]) / 2
            if sc.get("diagram"): t = max(sc["from"], sc["to"] - 0.5)   # every item drawn
            p = Path(tmp) / f"{i + 1:04d}.png"
            ff("-ss", f"{t:.3f}", "-i", video, "-frames:v", "1", "-vf", f"scale={sh['w']}:{sh['h']}", p)
            cells.append(p)
        for k in range(math.ceil(len(cells) / per)):
            img = Image.new("RGB", (sh["w"] * sh["cols"], sh["h"] * sh["rows"]), "black"); d = ImageDraw.Draw(img)
            for j, p in enumerate(cells[k * per:(k + 1) * per]):
                x, y = j % sh["cols"] * sh["w"], j // sh["cols"] * sh["h"]
                img.paste(Image.open(p).convert("RGB"), (x, y))
                d.rectangle([x, y, x + 46, y + 26], fill="black"); d.text((x + 6, y + 6), str(k * per + j + 1), fill="white")
            names.append(f"preview_{k + 1:02d}.png"); img.save(out / names[-1])
    (out / "sheets.json").write_text(json.dumps({"sheets": names, "cells": list(range(1, len(scenes) + 1)), "scenes": len(scenes)}))


def music_tracks(story, a):
    """[(from, file, start)]: the storyboard's tracks (이야기 전개에 따라 다른 곡) from --music-dir, else the one --music for the whole video."""
    plan = [m for m in story.get("music") or [] if m.get("track")]
    if plan and a.music_dir:
        return [(float(m["from"]), Path(a.music_dir) / m["track"], float(m.get("start") or 0)) for m in plan]
    return [(0.0, Path(a.music), 0.0)] if a.music else []


def loudness(f, length, start=0.0):
    """Integrated loudness (LUFS) of `length` seconds of a sound file from `start` (or to its end); None when it is silent.
    Not looped: a looped sound is as loud as the sound itself, and -stream_loop never ended on a song whose timestamps jump (broll_hey.mp3)."""
    r = subprocess.run([FF, "-hide_banner", "-nostats", "-nostdin", "-ss", f"{start:.3f}", "-t", f"{length:.3f}", "-i", str(f), "-af", "ebur128", "-f", "null", "-"],
                       capture_output=True, text=True)
    m = re.findall(r"I:\s+(-?[\d.]+) LUFS", r.stderr)
    return float(m[-1]) if m and float(m[-1]) > -70 else None


def sound_beds(story, a, theme):
    """[(at, length, file, gain dB, fade, under)]: each run of scenes with the same place sound as one quiet bed (under = ducks with the music),
    and a pen stroke while each numbered part card comes in; plus a line for every file the package does not have. The package's sounds were
    recorded from −17 to −62 LUFS, so each one is brought to the theme's loudness (at most +30 dB) instead of one fixed volume."""
    if not a.music_dir: return [], []
    base, amb, pen = Path(a.music_dir).parent, theme["ambience"], theme["pen"]
    runs = []
    for sc in story["scenes"]:
        f = sc.get("sound") or ""
        if runs and runs[-1][2] == f: runs[-1][1] = sc["to"]
        else: runs.append([sc["from"], sc["to"], f])
    beds, missing = [], []
    for at, to, f in runs:
        if not f: continue
        if not (base / "amb" / f).is_file(): missing.append(f"주변 소리 파일이 없어 뺐어요: {f}"); continue
        level = loudness(base / "amb" / f, to - at)
        if level is None: missing.append(f"주변 소리가 비어 있어 뺐어요: {f}"); continue
        beds.append((at, to - at, base / "amb" / f, min(30.0, amb["lufs"] - level), amb["fade"], True))
    # B-roll's own sounds sit in the warehouse folder (--clips/_sounds: only the B-roll PC renders these videos), else the package's sfx.
    stroke = next((p for p in (Path(a.clips) / "_sounds" / pen["file"], base / "sfx" / pen["file"]) if p.is_file()), base / "sfx" / pen["file"])
    # The stroke marks only the numbered part cards (「1. …」 · 「2. …」), not every handwritten line (대표 2026-12-01).
    cards = [(sc["from"], sc["black"]) for sc in story["scenes"] if isinstance(sc.get("black"), str) and re.match(r"^\s*\d+\.", sc["black"])]
    if cards and not stroke.is_file(): missing.append(f"펜 소리 파일이 없어 뺐어요: {pen['file']}")
    elif cards:
        gain = min(30.0, pen["lufs"] - (loudness(stroke, pen["max"]) or pen["lufs"]))
        for at, text in cards:
            beds.append((at, min(pen["max"], max(pen["min"], pen["perChar"] * len(text.replace(" ", "")))), stroke, gain, 0.15, False))
    return beds, missing


def music_bed(tracks, duration, lufs, gap=0.4):
    """Each track from its place to the next: it fades out, ~0.8 s of quiet, the next fades in (the reference videos' change at a card).
    Each track is brought to the theme's loudness over the part it plays, so no song sits louder than the others (대표 2026-12-08)."""
    parts, n = [], len(tracks)
    for i, (start_at, f, start) in enumerate(tracks):
        a = start_at + (gap if i else 0)
        b = (tracks[i + 1][0] - gap) if i < n - 1 else duration
        length, fin, fout = max(0.5, b - a), (2.0 if i else 1.0), (2.0 if i < n - 1 else 3.0)
        db = min(30.0, lufs - (loudness(f, length, start) or -12.5))  # unmeasurable: as loud as a usual song (−11.6…−13.1), never full volume
        parts.append(f"[{i + 2}:a]aformat=sample_rates=48000:channel_layouts=stereo,atrim=0:{length:.3f},asetpts=PTS-STARTPTS,volume={db:.2f}dB,"
                     f"afade=t=in:st=0:d={fin},afade=t=out:st={max(0.0, length - fout):.3f}:d={fout},adelay={int(a * 1000)}:all=1[t{i}];")
    mix = "".join(f"[t{i}]" for i in range(n)) + (f"amix=inputs={n}:normalize=0:duration=longest" if n > 1 else "anull")
    return "".join(parts) + mix


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("story"); ap.add_argument("voice"); ap.add_argument("out")
    ap.add_argument("--clips", required=True); ap.add_argument("--fonts", required=True, action="append"); ap.add_argument("--theme", default=str(HERE / "theme.json"))
    ap.add_argument("--music"); ap.add_argument("--music-dir"); ap.add_argument("--sheets"); ap.add_argument("--preview", action="store_true"); ap.add_argument("--cache")
    a = ap.parse_args()
    story = with_inserts(json.loads(Path(a.story).read_text())); theme = with_look(json.loads(Path(a.theme).read_text()), story.get("look"))
    out, clips = Path(a.out), Path(a.clips)
    out.parent.mkdir(parents=True, exist_ok=True)
    fast = a.preview or bool(a.sheets)
    W, H = (theme["frame"]["w"] // 2, theme["frame"]["h"] // 2) if fast else (theme["frame"]["w"], theme["frame"]["h"])
    errors, lines, info = check(story, clips)
    qa = out.with_suffix(".qa.json")
    if errors:
        qa.write_text(json.dumps({"errors": errors, "issues": [], "lines": lines}, ensure_ascii=False)); print("\n".join(errors)); sys.exit(1)
    xf, scenes, fps = float(theme["xfade"]), story["scenes"], theme["frame"]["fps"]
    cache, t0, times, drawn = Cache(a.cache), time.time(), {}, 0
    def lap(name):
        nonlocal t0
        times[name] = round(time.time() - t0, 1); t0 = time.time()
    with tempfile.TemporaryDirectory() as tmp:
        tmp = Path(tmp); pieces = []
        for i, sc in enumerate(scenes):
            pieces.append(piece(sc, i + 1, info, clips, sc["to"] - sc["from"] + (xf if i < len(scenes) - 1 else 0), theme, W, H, fast))
        ass = tmp / "story.ass"; ass.write_text(build_ass(story, theme, W, H), encoding="utf-8")
        fonts = tmp / "fonts"; fonts.mkdir()   # libass takes one fontsdir: every given folder's fonts, linked into one
        for d in a.fonts:
            for f in Path(d).glob("*"):
                if f.suffix.lower() in (".ttf", ".otf", ".ttc") and not (fonts / f.name).exists(): (fonts / f.name).symlink_to(f.resolve())
        vf = f"ass={ass}:fontsdir={fonts}"
        # The video is made a scene at a time and glued without encoding again (대표 2026-12-14 「딱 해당부분만 작업하게」): a scene's stretch
        # runs from its first frame to the next scene's, opens on the fade from the scene before, carries its subtitles and is already the
        # final encode. So one changed clip makes two stretches, not the whole video.
        # ponytail: the whole subtitle file is in every stretch's key, so a changed subtitle makes them all again; key each by its own lines if subtitles are ever edited alone.
        subs = Cache.key(ass.read_text(encoding="utf-8"), sorted((f.name, f.stat().st_size) for f in fonts.iterdir()))
        enc = ["-c:v", "libx264", "-preset", "ultrafast" if fast else "medium", "-crf", "23" if fast else "19", "-pix_fmt", "yuv420p", "-an"]
        cut = [round(sc["from"] * fps) for sc in scenes] + [round(scenes[-1]["to"] * fps)]   # whole frames, so the stretches add up to the voice's length
        def draw(n):
            f = tmp / f"s{n:04d}.mp4"
            if not f.exists(): ff(*pieces[n][0], f)
            return f
        parts = []
        for i, sc in enumerate(scenes):
            p = tmp / f"p{i:04d}.mp4"; parts.append(p)
            lead = scenes[i - 1]["to"] - scenes[i - 1]["from"] if i else 0.0   # where, in the scene before, this one starts fading in
            frames = cut[i + 1] - cut[i]
            key = Cache.key("part", pieces[i - 1][1] if i else None, pieces[i][1], xf, lead, sc["from"], frames, subs, enc)
            print(f"broll {i}장면 / {len(scenes)}장면", flush=True)   # the worker counts these for the 제작 screen's bar
            if cache.take(key, p): continue
            sub = f"setpts=PTS-STARTPTS+{sc['from']:.3f}/TB,{vf},setpts=PTS-STARTPTS"   # libass reads the frame's time: the scene's place in the video
            if i: ff("-i", draw(i - 1), "-i", draw(i), "-filter_complex", f"[0:v][1:v]xfade=transition=fade:duration={xf}:offset={lead:.3f},trim=start={lead:.3f},{sub}",
                     "-frames:v", frames, *enc, p)
            else: ff("-i", draw(i), "-vf", sub, "-frames:v", frames, *enc, p)
            cache.keep(key, p); drawn += 1
        # each stretch's length is said in frames: read from the file it comes out a frame short, and the next stretch would start on the last one's final frame
        glue = tmp / "parts.txt"; glue.write_text("".join(f"file '{p}'\nduration {(cut[i + 1] - cut[i]) / fps:.6f}\n" for i, p in enumerate(parts)), encoding="utf-8")
        video = ["-f", "concat", "-safe", "0", "-i", glue]
        lap("video")
        if a.sheets:
            sheet = tmp / "sheet.mp4"; ff(*video, "-c", "copy", sheet)
            Path(a.sheets).mkdir(parents=True, exist_ok=True); sheets(sheet, story, Path(a.sheets), theme)
        else:
            m, d = theme["music"], theme["music"]["duck"]
            loud = "" if fast else ",loudnorm=I=-14:TP=-1.5:LRA=11"   # the longform's −14 LUFS, like the web short
            tracks = music_tracks(story, a)
            beds, missing = sound_beds(story, a, theme)
            lines += missing
            if tracks or beds:
                audio, graph, n = ["-i", a.voice], ["[1:a]aformat=sample_rates=48000:channel_layouts=stereo,asplit=2[v1][v2]"], 2
                for _, f, start in tracks: audio += ["-ss", f"{start:.3f}", "-stream_loop", "-1", "-i", str(f)]
                under, over = ([f"[mu]"] if tracks else []), []
                c = m.get("comp")   # a song that keeps building is held down before ducking (대표 2026-12-08)
                comp = f",acompressor=threshold={c['threshold']}dB:ratio={c['ratio']}:attack={c['attack']}:release={c['release']}" if c else ""
                if tracks: graph.append(f"{music_bed(tracks, float(story['duration']), m['lufs'])}{comp}[mu]")
                n += len(tracks)
                for j, (at, length, f, db, fade, ducked) in enumerate(beds):
                    audio += ["-stream_loop", "-1", "-i", str(f)]
                    graph.append(f"[{n + j}:a]aformat=sample_rates=48000:channel_layouts=stereo,atrim=0:{length:.3f},asetpts=PTS-STARTPTS,"
                                 f"afade=t=in:st=0:d={fade},afade=t=out:st={max(0.0, length - fade):.3f}:d={fade},volume={db}dB,adelay={int(at * 1000)}:all=1[b{j}]")
                    (under if ducked else over).append(f"[b{j}]")
                if under:
                    graph.append("".join(under) + (f"amix=inputs={len(under)}:normalize=0:duration=longest" if len(under) > 1 else "anull") + "[m]")
                    graph.append(f"[m][v1]sidechaincompress=threshold={d['threshold']}:ratio={d['ratio']}:attack={d['attack']}:release={d['release']}[dk]")
                else: graph.append("[v1]anullsink")
                mix = ["[v2]"] + (["[dk]"] if under else []) + over
                graph.append("".join(mix) + f"amix=inputs={len(mix)}:duration=first:normalize=0{loud}[a]")
                audio += ["-filter_complex", ";".join(graph), "-map", "0:v", "-map", "[a]"]
            else:
                audio = ["-i", a.voice, "-filter_complex", f"[1:a]aformat=sample_rates=48000:channel_layouts=stereo{loud}[a]", "-map", "0:v", "-map", "[a]"]
            ff(*video, *audio, "-t", f"{float(story['duration']):.3f}", "-c:v", "copy", "-c:a", "aac", "-b:a", "192k", "-movflags", "+faststart", out)
        lap("finish")
    cache.prune()
    if cache.dir: print(f"broll render: {drawn}/{len(scenes)} scenes made, the rest kept from the last render · seconds {times}", file=sys.stderr)
    qa.write_text(json.dumps({"errors": [], "issues": [], "lines": lines, "times": times, "drawn": drawn}, ensure_ascii=False))
    print("\n".join(lines))
    sys.exit(2 if lines else 0)


if __name__ == "__main__":
    main()
