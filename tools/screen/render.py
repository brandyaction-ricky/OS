"""관점 전달형 「익숙한 화면」 (2026-12-23): the OS's scene list → 베이직한 생각 화면 엔진 v1, which stays outside the repository (SCREEN_ENGINE
on the render PC). This only turns the list into the engine's own, calls it, and hands back what the worker reads.
usage: python render.py story.json voice.wav out.mp4 --engine DIR [--sheets DIR] [--preview]
  story.json: { duration, scenes: [{ from, to, type, … }] } (checked by the OS: lib/screen-storyboard.ts); every time in seconds.
  --sheets DIR: no video; one still per scene just before it ends, twelve to a sheet (preview_01.png …) and sheets.json { sheets, cells, scenes }.
  --preview: the engine's 960×540. The full video's voice is brought to the longforms' −14 LUFS; no music, no bottom subtitles (정본 1절 · 8절).
  Writes out.qa.json { lines }. Exit 1 when the engine made nothing, 2 when it made it and lists something to look at."""
import argparse, json, os, re, shutil, subprocess, sys, tempfile
from pathlib import Path

ENV = {**os.environ}


def tools():
    """An ffmpeg with its ffprobe beside it (the engine looks there); the render PCs' FFMPEG is a build that ships none."""
    for ff in (os.environ.get("FFMPEG", ""), shutil.which("ffmpeg") or "", "/opt/homebrew/bin/ffmpeg"):
        if os.sep in ff and Path(ff).with_name("ffprobe").exists(): return ff
    raise SystemExit("ffprobe가 옆에 있는 ffmpeg를 찾지 못했습니다")


def engine_story(story):
    """The engine's names: a scene is at–end, and a counting number runs from–to (the OS says start and value, as from–to are a scene's seconds)."""
    def form(sc):
        sc = {k: form(v) if k in ("left", "right") and isinstance(v, dict) else v for k, v in sc.items()}
        if sc.get("type") == "stat": sc["to"] = sc.pop("value"); sc["from"] = sc.pop("start", sc["to"])
        return sc
    return {"scenes": [form({**{k: v for k, v in sc.items() if k not in ("from", "to")}, "at": sc["from"], "end": sc["to"]}) for sc in story["scenes"]]}


def named(line, scenes):
    """The engine says seconds; people and the staff AI say scene numbers."""
    m = re.match(r"([\d.]+)(?:~[\d.]+)?초", line)
    if not m: return line
    t = float(m.group(1)); n = next((i for i, sc in enumerate(scenes, 1) if sc["from"] - 0.01 <= t < sc["to"]), len(scenes))
    return f"[장면 {n}] {line}"


def sheets(engine, work, scenes, out_dir):
    """Our sheets: 4 × 3, each scene's number at its top left like the other renderers' (the engine's own sheet writes seconds, 3 across).
    The still is the moment before the scene ends, when everything on it is up."""
    sys.path.insert(0, str(engine))
    import io
    import render as R
    from PIL import Image, ImageDraw, ImageFont
    from playwright.sync_api import sync_playwright
    tiles = []
    with sync_playwright() as pw:
        browser, page, _ = R.open_page(pw, str(work))
        for n, sc in enumerate(scenes, 1):
            page.evaluate("t=>seek(t)", max(sc["from"], sc["to"] - 0.1))
            tile = Image.open(io.BytesIO(page.screenshot(type="jpeg", quality=90))).convert("RGB").resize((476, 268), Image.LANCZOS)
            ImageDraw.Draw(tile).text((8, 4), str(n), fill="yellow", font=ImageFont.load_default(28), stroke_width=2, stroke_fill="black")
            tiles.append(tile)
        browser.close()
    names = []
    for k in range(0, len(tiles), 12):
        sheet = Image.new("RGB", (4 * 480, 3 * 270), "#444444")
        for i, tile in enumerate(tiles[k:k + 12]): sheet.paste(tile, ((i % 4) * 480, (i // 4) * 270))
        names.append(f"preview_{k // 12 + 1:02d}.png"); sheet.save(out_dir / names[-1])
    (out_dir / "sheets.json").write_text(json.dumps({"sheets": names, "cells": list(range(1, len(tiles) + 1)), "scenes": len(tiles)}))


def page_folder(engine, story, work):
    """The page the engine draws from, as its os_main lays it out."""
    (work / "story.js").write_text("window.STORY=" + json.dumps(story, ensure_ascii=False), encoding="utf-8")
    (work / "index.html").write_text(f'<!doctype html><meta charset="utf-8"><link rel="stylesheet" href="file://{engine}/style.css"><div id="stage"></div>'
        + "".join(f'<script src="{s}"></script>' for s in ["story.js"] + [f"file://{engine}/{x}" for x in ("engine.js", "lib.js", "parts.js", "templates.js")]), encoding="utf-8")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("story"); ap.add_argument("voice"); ap.add_argument("out")
    ap.add_argument("--engine", required=True); ap.add_argument("--sheets"); ap.add_argument("--preview", action="store_true")
    a = ap.parse_args()
    engine, out, story = Path(a.engine).resolve() / "engine", Path(a.out).resolve(), json.loads(Path(a.story).read_text(encoding="utf-8"))
    out.parent.mkdir(parents=True, exist_ok=True)
    ENV["FFMPEG"] = os.environ["FFMPEG"] = tools()
    with tempfile.TemporaryDirectory(prefix="screen_") as tmp:
        tmp = Path(tmp); table = tmp / "table.json"; made = engine_story(story)
        table.write_text(json.dumps(made, ensure_ascii=False), encoding="utf-8")
        voice = Path(a.voice).resolve()
        if not a.sheets and not a.preview:   # the longform's loudness, as every other renderer ends
            loud = tmp / "voice.wav"
            subprocess.run([ENV["FFMPEG"], "-nostdin", "-v", "error", "-y", "-i", voice, "-af", "pan=stereo|c0=c0|c1=c0,loudnorm=I=-14:TP=-1.5:LRA=11", "-ar", "48000", loud], check=True)
            voice = loud
        # its check runs with the sheets too, drawing its own small sheets into the temporary folder
        mode = ["--sheets", tmp / "own"] if a.sheets else ["--preview"] if a.preview else []
        try:
            code = subprocess.run([sys.executable, engine / "render.py", table, voice, out, "--assets", tmp, *mode], env=ENV).returncode
        finally:
            shutil.rmtree(f"{out}.parts", ignore_errors=True)   # its ten-second pieces: as large as the video again
        qa = out.with_suffix(".qa.json")
        lines = [named(line, story["scenes"]) for line in json.loads(qa.read_text(encoding="utf-8"))["lines"]] if qa.exists() else []
        if a.sheets and code in (0, 2):
            work, out_dir = tmp / "page", Path(a.sheets).resolve(); work.mkdir(); out_dir.mkdir(parents=True, exist_ok=True)
            page_folder(engine, made, work); sheets(engine, work, story["scenes"], out_dir)
        qa.write_text(json.dumps({"lines": lines}, ensure_ascii=False), encoding="utf-8")
    sys.exit(code)


if __name__ == "__main__":
    main()
