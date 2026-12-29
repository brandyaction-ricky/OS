"""관점 전달형 「익숙한 화면」 (2026-12-23 · 부품 조립): the OS's scene list → 베이직한 생각 화면 엔진, which stays outside the repository
(SCREEN_ENGINE on the render PC: engine/ and stock/ — a/ pictures, m/ clips as frames). blocks.js beside this file turns the parts of a scene into
the engine's own pieces; this lays out the page, brings the pictures, clips and web captures to it, checks every scene, and runs the engine.
usage: python render.py story.json voice.wav out.mp4 --engine DIR [--photos DIR] [--captures DIR] [--sheets DIR] [--preview]
  story.json: { duration, scenes: [{ from, to, cols | chapter, … }] } (checked by the OS: lib/screen-storyboard.ts); every time in seconds.
  --photos: the photos the storyboard names (a missing one is a gray 사진 자리). --captures: where web captures are kept between ③ and ④.
  --sheets DIR: no video; one still per scene just before it ends, twelve to a sheet (preview_01.png …) and sheets.json { sheets, cells, scenes }.
  --preview: 960×540. The full video's voice is brought to the longforms' −14 LUFS; no music, no bottom subtitles (정본 1절 · 8절).
  Writes out.qa.json { lines }. Exit 1 when nothing was made, 2 when it was made and lists something to look at. A scene that could not be drawn stops
  the video only: the sheets are made with it blank, so ③ sends its line back to the AI that wrote it (2026-12-29)."""
import argparse, io, json, os, re, shutil, subprocess, sys, tempfile
from pathlib import Path

HERE = Path(__file__).resolve().parent
WEB = [(1500, 660), (1120, 600), (900, 480)]   # a web part's size by how many things stand side by side (blocks.js draws the same)


def tools():
    """An ffmpeg with its ffprobe beside it (the engine looks there); the render PCs' FFMPEG is a build that ships none."""
    for ff in (os.environ.get("FFMPEG", ""), shutil.which("ffmpeg") or "", "/opt/homebrew/bin/ffmpeg"):
        if os.sep in ff and Path(ff).with_name("ffprobe").exists(): return ff
    raise SystemExit("ffprobe가 옆에 있는 ffmpeg를 찾지 못했습니다")


def walk(x):
    """Every part, row and message of a scene."""
    if isinstance(x, dict):
        yield x
        for v in x.values(): yield from walk(v)
    elif isinstance(x, list):
        for v in x: yield from walk(v)


def columns(scene):
    """How many things stand side by side (an arrow between two cards is not one) — blocks.js counts the same way."""
    joins = lambda c: len(c) == 1 and c[0]["kind"] in ("say", "tag") and len(c[0].get("text", "")) <= 2
    return min(3, max(1, sum(not joins(c) for c in scene["cols"])))


def gray(file):
    from PIL import Image, ImageDraw
    im = Image.new("RGB", (960, 720), "#5a5f68"); d = ImageDraw.Draw(im); d.line((0, 0, 960, 720), fill="#747a84", width=4); d.line((0, 720, 960, 0), fill="#747a84", width=4); im.save(file)


def materials(story, page, stock, photos, captures):
    """Puts every picture, clip and web capture the scenes name beside the page under plain names (the engine loads only those), and says what is missing."""
    from PIL import Image, ImageOps
    lines, names = [], {}
    (page / "a").mkdir(); (page / "m").symlink_to(stock / "m")
    clips = {}
    for f in (stock / "m").iterdir():
        m = re.fullmatch(r"(\w+)_(\d+)\.jpg", f.name)
        if m: clips[m[1]] = max(clips.get(m[1], 0), int(m[2]) + 1)

    def put(source, n, label):
        if source not in names:
            names[source] = f"p{len(names) + 1}.jpg"
            try: ImageOps.fit(im, (min(1600, im.width), min(1600, im.height))).save(page / "a" / names[source], quality=93) if (im := ImageOps.exif_transpose(Image.open(source)).convert("RGB")) else None
            except (OSError, ValueError): gray(page / "a" / names[source]); lines.append(f"[장면 {n}] 사진 자리: {label}")
        return names[source]

    webs = []
    for n, sc in enumerate(story["scenes"], 1):
        if "cols" not in sc: continue
        for x in walk(sc):
            pick = lambda r: put(stock / "a" / r["stock"], n, r["stock"]) if r.get("stock") else put(photos / r["image"], n, r["image"])
            if isinstance(x.get("stock"), str) or isinstance(x.get("image"), str): x["image"] = pick(x)
            if x.get("pictures"): x["images"] = [pick(r) for r in x["pictures"]]
            if isinstance(x.get("clip"), str):
                x["count"] = min(clips.get(x["clip"], 0) - x.get("start", 0), x.get("count", 9999)); x["t0"] = x.get("at") if x.get("at") is not None and x.get("kind") else sc["from"]
                if x["count"] <= 0: lines.append(f"[장면 {n}] 움짤을 못 찾음: {x['clip']}"); x["clip"], x["count"], x["start"] = next(iter(clips)), clips[next(iter(clips))], 0
            if x.get("kind") == "web": webs.append((n, x, WEB[columns(sc) - 1]))
    if webs:
        from playwright.sync_api import sync_playwright
        sys.path.append(str(HERE)); from capture import capture
        with sync_playwright() as pw:
            for n, x, shape in webs:
                got = capture(pw, x["url"], x["find"], captures, (x.get("w", shape[0]), x.get("h", shape[1])))
                if isinstance(got, str):
                    lines.append(f"[장면 {n}] {got}"); gray(page / "a" / "none.jpg")
                    x.update(image="none.jpg", crop={"x": 0, "y": 0, "w": 960, "iw": 960}, anchors=[{"id": f["id"], "x": 60, "y": 60 + 90 * i, "w": 400, "h": 60} for i, f in enumerate(x["find"])])
                else:
                    name = f"w{n}_{Path(got['image']).name}"; shutil.copyfile(got["image"], page / "a" / name); x.update({**got, "image": name})
    return lines


def lay(story, engine, page):
    """The page the engine draws: its own scripts, then ours."""
    (page / "story.js").write_text("window.SCREEN=" + json.dumps(story, ensure_ascii=False), encoding="utf-8")
    (page / "index.html").write_text(f'<!doctype html><meta charset="utf-8"><link rel="stylesheet" href="file://{engine}/style.css"><div id="stage"></div>'
        + "".join(f'<script src="{s}"></script>' for s in ["story.js"] + [f"file://{engine}/{x}" for x in ("engine.js", "lib.js", "parts.js", "templates.js")] + [f"file://{HERE}/blocks.js"]), encoding="utf-8")


def look(R, page, scenes):
    """What the engine and blocks.js find wrong, scene by scene; whether a scene could not be drawn at all, and whether a file it needs is not here."""
    from playwright.sync_api import sync_playwright
    named = lambda t: next((i for i, sc in enumerate(scenes, 1) if sc["from"] - 0.01 <= t < sc["to"]), len(scenes))
    with sync_playwright() as pw:
        browser, tab, info = R.open_page(pw, str(page))
        broken = tab.evaluate("[...(window.storyErrors||[]),...check()]")
        lines = [f"[장면 {named(t)}] {told(e)}" for t, e in broken] + [f"[장면 {named(a)}] 화면이 비거나 겹쳐요 ({a}~{b}초)" for a, b in info["gaps"]] + [f"없는 파일: {x}" for x in info["bad"]]
        if not broken:
            for n in range(len(scenes)): lines += [f"[장면 {n + 1}] {x}" for x in tab.evaluate("n=>look(n)", n) if "cols" in scenes[n]]
        browser.close()
    return lines, bool(broken), bool(info["bad"])


def told(error):
    """The engine's 「Error: no #id @seconds」 in words: something a label, box, cursor or zoom points at is not in the scene at that moment."""
    m = re.search(r"no #([^\s@]+) @", error)
    if not m: return f"장면 오류: {error}"
    word = re.fullmatch(r"(.+)_w\d+", m[1])   # blocks.js target(): a word inside a thing
    return f"장면 오류: 이름표 · 빨간 테두리 · 커서 · 확대가 가리키는 「{word[1] if word else m[1]}」{' 속 낱말이' if word else ' 자리가'} 그 순간 화면에 없어요"


def sheets(R, page, scenes, out_dir):
    """Our sheets: 4 × 3, each scene's number at its top left like the other renderers'. The still is the moment before the scene ends, when
    everything on it is up."""
    from PIL import Image, ImageDraw, ImageFont
    from playwright.sync_api import Error, sync_playwright
    tiles = []
    with sync_playwright() as pw:
        browser, tab, _ = R.open_page(pw, str(page))
        for n, sc in enumerate(scenes, 1):
            try: tab.evaluate("t=>seek(t)", max(sc["from"], sc["to"] - 0.1))
            except Error: tab.evaluate("()=>{ if (cur && cur.r) cur.r.remove(); cur = null; }")   # could not be drawn: its line says why
            tile = Image.open(io.BytesIO(tab.screenshot(type="jpeg", quality=90))).convert("RGB").resize((476, 268), Image.LANCZOS)
            ImageDraw.Draw(tile).text((8, 4), str(n), fill="yellow", font=ImageFont.load_default(28), stroke_width=2, stroke_fill="black")
            tiles.append(tile)
        browser.close()
    names = []
    for k in range(0, len(tiles), 12):
        sheet = Image.new("RGB", (4 * 480, 3 * 270), "#444444")
        for i, tile in enumerate(tiles[k:k + 12]): sheet.paste(tile, ((i % 4) * 480, (i // 4) * 270))
        names.append(f"preview_{k // 12 + 1:02d}.png"); sheet.save(out_dir / names[-1])
    (out_dir / "sheets.json").write_text(json.dumps({"sheets": names, "cells": list(range(1, len(tiles) + 1)), "scenes": len(tiles)}))


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("story"); ap.add_argument("voice"); ap.add_argument("out")
    ap.add_argument("--engine", required=True); ap.add_argument("--photos", default=""); ap.add_argument("--captures", default="")
    ap.add_argument("--sheets"); ap.add_argument("--preview", action="store_true")
    a = ap.parse_args()
    root, out, story = Path(a.engine).resolve(), Path(a.out).resolve(), json.loads(Path(a.story).read_text(encoding="utf-8"))
    out.parent.mkdir(parents=True, exist_ok=True); os.environ["FFMPEG"] = tools()
    sys.path.insert(0, str(root / "engine")); import render as R   # the engine's (this file runs as __main__); it reads FFMPEG when imported
    qa, scenes = out.with_suffix(".qa.json"), story["scenes"]
    with tempfile.TemporaryDirectory(prefix="screen_") as tmp:
        tmp = Path(tmp); page = tmp / "page"; page.mkdir(); voice = Path(a.voice).resolve()
        lines = materials(story, page, root / "stock", Path(a.photos or tmp).resolve(), Path(a.captures or tmp / "captures").resolve())
        lay(story, root / "engine", page)
        found, broken, lost = look(R, page, scenes); lines += found
        seconds = R.dur(str(voice))
        if scenes[-1]["to"] < seconds - 0.1: lines.append(f"[장면 {len(scenes)}] 마지막 장면이 음성 끝({seconds:.1f}초)보다 먼저 끝나요")
        qa.write_text(json.dumps({"lines": lines}, ensure_ascii=False), encoding="utf-8")
        print("\n".join(lines) or "문제 없음", flush=True)
        if lost or (broken and not a.sheets): sys.exit(1)
        if a.sheets:
            out_dir = Path(a.sheets).resolve(); out_dir.mkdir(parents=True, exist_ok=True); sheets(R, page, scenes, out_dir)
        else:
            if not a.preview:   # the longform's loudness, as every other renderer ends
                subprocess.run([R.FF, "-nostdin", "-v", "error", "-y", "-i", voice, "-af", "pan=stereo|c0=c0|c1=c0,loudnorm=I=-14:TP=-1.5:LRA=11", "-ar", "48000", tmp / "voice.wav"], check=True); voice = tmp / "voice.wav"
            try: R.make(str(page), str(voice), str(out), vf="scale=960:540," if a.preview else "", crf=26 if a.preview else R.CRF, frames=int(seconds * R.FPS + 0.5))
            finally: shutil.rmtree(f"{out}.parts", ignore_errors=True)   # its ten-second pieces: as large as the video again
    sys.exit(2 if lines else 0)


if __name__ == "__main__":
    main()
