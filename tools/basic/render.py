"""베이직한 마케팅 이야기 롱폼 렌더러 (「베마이 관점형」, GPT 인계본 2026-12-14 §2~§4).

usage: python render.py story.json voice.wav out.mp4 --assets DIR [--sheets DIR] [--preview]

  story.json: { renderer: "basic", duration, scenes: [{ from, to, part, lines, pose?, bubble?, reveal?, highlight?, labels? }],
              subtitles: [[start, end, text], …] }  — seconds from the start of voice.wav (the OS times every phrase).
  --assets DIR: fonts/, host/ (poses.json + pose images), video/brandy-opening.mp4, audio/brandy-opening.wav, audio/bgm-loop.wav.
  --sheets DIR: no video; one still per scene, twelve to a sheet (preview_01.png …) and sheets.json { sheets, cells, scenes }.
  --preview: 960×540, fast encode (③ 미리보기).
  scene.insert: a file put in the scene in place of its drawing (장면에 그림 · 영상 넣기): a 1920×1080 PNG or a 30 fps mp4; the subtitle stays.
  story.look "r11": the designer's guide r11 (look_r11.py: backgrounds by role, the subtitle bar never hides, fades and dissolves;
  diagram_r11.py + d_*.py: D01–D36, scenes { title, items, appear: [seconds per item], focus?, highlight? });
  absent = v6 (drawing.py), kept for the videos made before it.

The 1.3 s opening clip comes first (39 frames), then the voice: N(t) = 39 + round(t × 30), a scene shows one frame before its first
word. Only frames where something changes are drawn; ffmpeg holds each. Sound: the voice +2 dB, the opening sound at 0.4 s, the
background loop (or --music, the songs the OS picked, as loud as the loop) from 1.3 s, fade out over the last second, brought to −14 LUFS. Cuts are instant.
Writes out.qa.json { errors, lines }. Exit 1 when an asset is missing or ffmpeg fails, 2 when a scene could not be drawn (still renders)."""
import argparse, hashlib, json, os, re, subprocess, sys, tempfile, wave
from pathlib import Path

FPS, OPENING = 30, 39
TAIL = 0.6   # seconds after the last word


def frame(t):
    return OPENING + round(round(t * FPS, 6))


def same_words(a, b):
    return re.sub(r"[^가-힣A-Za-z0-9]", "", a) == re.sub(r"[^가-힣A-Za-z0-9]", "", b)


def rows(story):
    """Scenes in frames, as GPT's timeline() leaves them: start (one frame early), end = next start, reveal/highlight frames."""
    out = []
    for i, sc in enumerate(story["scenes"]):
        row = dict(sc, number=i + 1, start=OPENING if i == 0 else max(OPENING, frame(sc["from"]) - 1))
        for key in ("reveal", "highlight"):
            if sc.get(key) is not None:
                row[key + "_frame"] = max(row["start"], frame(sc[key]) - 1)
        if sc.get("appear") is not None:   # r11 도식: one second per item, the first with the scene
            row["appear_frames"] = [row["start"] if k == 0 or t <= sc["from"] else max(row["start"], frame(t) - 1) for k, t in enumerate(sc["appear"])]
        out.append(row)
    total = frame(story["duration"] + TAIL)
    for i, row in enumerate(out):
        row["end"] = out[i + 1]["start"] if i + 1 < len(out) else total
    return out, total


def subs(story, scenes, total):
    """The OS subtitles on the band. The first scene's line sits in the middle (no band); a line that is the scene's own text stays off
    the band; a short gap (≤ 0.58 s) keeps the band up."""
    lines = sorted(story.get("subtitles") or [], key=lambda s: s[0])
    track = []
    for j, (a, b, text) in enumerate(lines):
        text = " ".join(str(text).split())
        first = max(OPENING, frame(a) - 1)
        nxt = max(OPENING, frame(lines[j + 1][0]) - 1) if j + 1 < len(lines) else total
        last = min(nxt, frame(b + 0.22) - 1)
        if j + 1 < len(lines) and nxt - last <= round(0.58 * FPS):
            last = nxt
        if last <= first or not text:
            continue
        sc = next((r for r in scenes if r["start"] <= first < r["end"]), scenes[-1])
        if story.get("look") == "r11":
            mode = "band"   # 화면 문장은 핵심, 자막은 내레이션: 같아도 숨기지 않는다 (가이드 r11 §4)
        elif sc.get("insert"):
            mode = "band"
        elif sc["number"] == 1 and sc["part"] == "S01":
            mode = "opening"
        elif sc["part"] != "D05" and same_words(text, " ".join(sc["lines"])) and sc.get("reveal_frame", first) <= first:
            mode = "center"
        else:
            mode = "band"
        shown = text[:-1] if text.endswith(".") and not text.endswith("..") else text
        track.append(dict(start=first, end=last, text=text, display_text=shown, mode=mode))
    return track


def insert_frames(file, count, folder):
    """장면에 넣은 그림 · 영상 (the worker made it 1920×1080, 30 fps): the picture itself, or the clip's pictures for as long as the scene is."""
    if not file.endswith(".mp4"):
        return [file]
    # ponytail: a clip's scene is one drawn picture per frame (about 0.1 s and 3 MB each); overlay the clip in ffmpeg if long clips become usual.
    folder.mkdir()
    subprocess.run([os.environ.get("FFMPEG", "ffmpeg"), "-v", "error", "-nostdin", "-i", file, "-frames:v", str(count), "-q:v", "2", str(folder / "%05d.jpg")], check=True)
    return sorted(str(f) for f in folder.iterdir())


def insert_at(scene, f):
    """The picture of an inserted file at frame f; a clip shorter than its scene stays on its last picture."""
    return scene["frames"][max(0, min(f - scene["start"], len(scene["frames"]) - 1))]


class Cut:
    def __init__(self, story):
        self.look = story.get("look")
        self.rows, self.n = rows(story)
        self.subs = subs(story, self.rows, self.n)
        self.errors = {}
        self.tmp = tempfile.TemporaryDirectory()   # the pictures of the clips put in scenes
        for r in self.rows:
            if r.get("insert"):
                r["frames"] = insert_frames(r["insert"], r["end"] - r["start"], Path(self.tmp.name) / str(r["number"]))

    def scene(self, f):
        return next((r for r in self.rows if r["start"] <= f < r["end"]), self.rows[-1])

    def sub(self, f):
        return next((s for s in self.subs if s["start"] <= f < s["end"]), None)

    def ticks(self):
        keys = ("start", "end", "reveal_frame", "highlight_frame")
        moving = {f for r in self.rows for f in range(r["start"], min(r["end"], r["start"] + len(r.get("frames") or ())))}
        if self.look == "r11":
            from look_r11 import moving as frames
            moving |= {f for r in self.rows for f in frames(r)}
        return sorted({OPENING, self.n} | moving | {v for r in self.rows + self.subs for k, v in r.items() if k in keys and OPENING <= v <= self.n})

    def draw(self, f):
        from drawing import render_frame, subtitle, paste, BAND_CENTER, BAND_TOP
        from PIL import Image
        sc, sub = self.scene(f), self.sub(f)
        try:
            if self.look == "r11":
                import look_r11
                return look_r11.render_frame(sc, self.rows[sc["number"] - 2] if sc["number"] > 1 else None, sub, f)
            if sc.get("insert"):
                im = Image.open(insert_at(sc, f)).convert("RGB")
                if sub:
                    band = subtitle(sub["display_text"])
                    paste(im, band, BAND_CENTER, BAND_TOP + band.height / 2)
                return im
            return render_frame(sc, sub, f)
        except ValueError as error:
            self.errors.setdefault(sc["number"], f"{sc['number']}번 장면을 그리지 못함: {error}")
        # the scene left black, its subtitle still on the band (shrunk to the band's width if it was the subtitle that failed)
        im = Image.new("RGB", (1920, 1080))
        if self.look == "r11":
            import look_r11
            try:
                return look_r11.render_frame(dict(sc, part="S02", lines=["…"]), None, sub, f) if sub else im
            except ValueError:
                return im
        if sub and sub["mode"] != "opening":
            try:
                band = subtitle(sub["display_text"])
            except ValueError:
                band = None
            if band:
                paste(im, band, BAND_CENTER, BAND_TOP + band.height / 2)
        return im


def bake(cut, folder):
    """Each tick's picture once (deduplicated by its pixels) and an ffconcat list that holds it until the next tick."""
    slots = []
    ticks = cut.ticks()
    for a, b in zip(ticks, ticks[1:]):
        im = cut.draw(a)
        path = folder / (hashlib.sha256(im.tobytes()).hexdigest()[:24] + ".png")
        if not path.exists():
            im.save(path, compress_level=1)
        if slots and slots[-1][2] == path:
            slots[-1][1] = b
        else:
            slots.append([a, b, path])
    lines = ["ffconcat version 1.0"]
    for a, b, path in slots:
        lines += [f"file '{path.name}'", f"duration {(b - a) / FPS:.9f}"]
    lines.append(f"file '{slots[-1][2].name}'")
    (folder / "frames.ffconcat").write_text("\n".join(lines) + "\n")
    return folder / "frames.ffconcat"


def sheets(cut, out):
    from PIL import Image, ImageDraw
    from drawing import font
    out.mkdir(parents=True, exist_ok=True)
    names = []
    for k in range(0, len(cut.rows), 12):
        sheet = Image.new("RGB", (4 * 480, 3 * 270), "#444444")
        for i, r in enumerate(cut.rows[k:k + 12]):
            at = max([v for key, v in r.items() if key in ("start", "reveal_frame", "highlight_frame")] + r.get("appear_frames", []))
            tile = cut.draw(min(r["end"] - 1, at + 10)).resize((476, 268))
            ImageDraw.Draw(tile).text((6, 4), str(r["number"]), fill="yellow", font=font(22, "bold"))
            sheet.paste(tile, ((i % 4) * 480, (i // 4) * 270))
        names.append(f"preview_{k // 12 + 1:02d}.png")
        sheet.save(out / names[-1])
    (out / "sheets.json").write_text(json.dumps({"sheets": names, "cells": list(range(1, len(cut.rows) + 1)), "scenes": len(cut.rows)}))


EDGE_SONG = 45.0   # seconds the 오프닝 song plays at the start and the 엔딩 song at the end (at most a fifth of the video each)


def song_plan(songs, seconds, starts):
    """[(song, from, to)] for the 음악 창고's songs over a video of `seconds`: the 오프닝 song first, the 엔딩 song last, the 본론 songs in equal
    shares between; a song changes where a scene starts (`starts`, seconds). A slot with no song goes to its neighbours."""
    of = lambda role: [s for s in songs if s["role"] == role]
    edge = min(EDGE_SONG, seconds / 5)
    body = of("body")
    a, b = (edge if of("opening") and (body or of("ending")) else 0.0), (seconds - edge if of("ending") and (body or of("opening")) else seconds)
    if not body and of("opening") and of("ending"): a = b
    cuts = [(s, 0.0) for s in of("opening")[:1]] + [(s, a + (b - a) * i / len(body)) for i, s in enumerate(body)] + [(s, b if len(songs) > 1 else 0.0) for s in of("ending")[:1]]
    snap = lambda t: min(starts, key=lambda x: abs(x - t)) if t and starts else t
    at = [0.0] + [snap(t) for _, t in cuts[1:]]
    return [(s, x, y) for (s, _), x, y in zip(cuts, at, at[1:] + [seconds]) if y - x >= 5]


def loudness(ffmpeg, file, start=0.0, length=600.0):
    """Integrated loudness (LUFS) of the part that plays, as one channel (the mix is mono); None when it is silent."""
    r = subprocess.run([ffmpeg, "-hide_banner", "-nostats", "-nostdin", "-ss", f"{start:.3f}", "-t", f"{length:.3f}", "-i", str(file), "-af", "aformat=channel_layouts=mono,ebur128", "-f", "null", "-"],
                       capture_output=True, text=True)
    m = re.findall(r"I:\s+(-?[\d.]+) LUFS", r.stderr)
    return float(m[-1]) if m and float(m[-1]) > -70 else None


def song_bed(ffmpeg, songs, seconds, starts, loop, first):
    """(inputs, graph) for the 음악 창고's songs in the background loop's place ([bgm], from 1.3 s): each as loud as the loop itself, 2 s in and out
    where they change. `first` is the number of the first song's input. A song shorter than its share comes round again."""
    level, inputs, parts = loudness(ffmpeg, loop) or -50.0, [], []
    plan = song_plan(songs, seconds, starts)
    for i, (s, a, b) in enumerate(plan):
        inputs += ["-stream_loop", "-1", "-ss", f"{s['start']:.3f}", "-i", s["file"]]
        db = level - (loudness(ffmpeg, s["file"], s["start"], b - a) or -14.0)
        parts.append(f"[{first + i}:a]aresample=48000,aformat=channel_layouts=mono,atrim=0:{b - a:.3f},asetpts=PTS-STARTPTS,volume={db:.2f}dB,afade=t=in:d={2 if i else 0.5},"
                     f"afade=t=out:st={max(0.0, b - a - (2 if i < len(plan) - 1 else 1)):.3f}:d={2 if i < len(plan) - 1 else 1},adelay={round((a + 1.3) * 1000)}[s{i}];")
    return inputs, "".join(parts) + "".join(f"[s{i}]" for i in range(len(plan))) + (f"amix=inputs={len(plan)}:normalize=0:duration=longest" if len(plan) > 1 else "anull") + "[bgm];"


def encode(cut, track, voice, assets, out, preview, songs=()):
    seconds = cut.n / FPS
    ffmpeg = os.environ.get("FFMPEG", "ffmpeg")
    loop = assets / "audio/bgm-loop.wav"
    music, bed = song_bed(ffmpeg, songs, seconds - 1.3, [max(0.0, r["start"] / FPS - 1.3) for r in cut.rows], loop, 4) if songs else (
        ["-stream_loop", "-1", "-i", str(loop)], f"[4:a]aresample=48000,atrim=0:{max(0.1, seconds - 1.3):.3f},adelay=1300,afade=t=out:st={max(0, seconds - 1):.3f}:d=1[bgm];")
    size = "scale=960:540," if preview else ""
    graph = (f"[0:v]scale=1920:1080,setsar=1,fps={FPS},trim=end_frame={OPENING},setpts=N/({FPS}*TB)[logo];"
             f"[1:v]fps={FPS},format=yuv420p,setsar=1,trim=end_frame={cut.n - OPENING},setpts=N/({FPS}*TB)[body];"
             f"[logo][body]concat=n=2:v=1:a=0,{size}format=yuv420p[v];"
             "[2:a]aresample=48000,pan=mono|c0=c0,adelay=1300,volume=2dB[voice];"
             "[3:a]aresample=48000,adelay=400[fx];"
             f"{bed}"
             "[voice][fx][bgm]amix=inputs=3:duration=longest:normalize=0,loudnorm=I=-14:TP=-1.5:LRA=11,aresample=48000[a]")
    cmd = [ffmpeg, "-v", "error", "-nostdin", "-y", "-i", str(assets / "video/brandy-opening.mp4"), "-f", "concat", "-safe", "0", "-i", str(track),
           "-i", str(voice), "-i", str(assets / "audio/brandy-opening.wav"), *music,
           "-filter_complex", graph, "-map", "[v]", "-map", "[a]", "-t", f"{seconds:.3f}", "-r", str(FPS), "-c:v", "libx264",
           "-preset", "veryfast", "-crf", "28" if preview else "18", "-pix_fmt", "yuv420p", "-colorspace", "bt709", "-color_primaries", "bt709",
           "-color_trc", "bt709", "-g", "120", "-c:a", "aac", "-b:a", "192k", "-ac", "2", "-movflags", "+faststart", str(out)]
    subprocess.run(cmd, check=True)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("story"); ap.add_argument("voice"); ap.add_argument("out")
    ap.add_argument("--assets", required=True); ap.add_argument("--sheets"); ap.add_argument("--preview", action="store_true")
    ap.add_argument("--music", help="음악 창고: {songs: [{file, role, start, seconds}]} in place of the background loop")
    a = ap.parse_args()
    assets, out = Path(a.assets), Path(a.out)
    os.environ["BASIC_ASSETS"] = str(assets)
    sys.path.insert(0, str(Path(__file__).resolve().parent))
    qa = out.with_suffix(".qa.json")
    out.parent.mkdir(parents=True, exist_ok=True)
    need = ["host/poses.json", "fonts/Pretendard-Bold.otf", "fonts/Pretendard-ExtraBold.otf", "fonts/Pretendard-Black.otf",
            "fonts/NanumPenScript-Regular.ttf", "video/brandy-opening.mp4", "audio/brandy-opening.wav", "audio/bgm-loop.wav"]
    story_look = json.loads(Path(a.story).read_text(encoding="utf-8")).get("look")
    if story_look == "r11":
        sys.path.insert(0, str(Path(__file__).resolve().parent))
        from look_r11 import NEED
        need += NEED
    errors = [f"자산 없음: {n}" for n in need if not (assets / n).is_file()]
    if not a.sheets and not Path(a.voice).is_file():
        errors.append(f"목소리 파일 없음: {a.voice}")
    story = json.loads(Path(a.story).read_text(encoding="utf-8"))
    if not story.get("scenes"):
        errors.append("장면이 없음")
    if errors:
        qa.write_text(json.dumps({"errors": errors, "lines": errors}, ensure_ascii=False)); print("\n".join(errors)); sys.exit(1)
    cut = Cut(story)
    if a.sheets:
        sheets(cut, Path(a.sheets))
    else:
        with tempfile.TemporaryDirectory() as tmp:
            try:
                encode(cut, bake(cut, Path(tmp)), a.voice, assets, out, a.preview, json.loads(Path(a.music).read_text(encoding="utf-8"))["songs"] if a.music else ())
            except subprocess.CalledProcessError as error:
                qa.write_text(json.dumps({"errors": [f"ffmpeg 실패: {error}"], "lines": []}, ensure_ascii=False)); sys.exit(1)
    lines = [cut.errors[k] for k in sorted(cut.errors)]
    qa.write_text(json.dumps({"errors": [], "lines": lines}, ensure_ascii=False))
    if lines:
        print("\n".join(lines))
    sys.exit(2 if lines else 0)


if __name__ == "__main__":
    main()
