"""숏폼 웹 렌더러 (「롱폼 재활용 숏폼 정본」 §9): index.html + engine.js build one GSAP timeline from story.json and theme.json; headless
Chrome seeks it frame by frame and pipes the frames to ffmpeg with the voice. The page's own layout check runs first.
usage: python render.py story.json voice.wav out.mp4 --fonts DIR --photos DIR [--theme theme.json] [--format 9:16|1:1|4:5] [--qa-only] [--sheets DIR] [--preview]
  --preview: the same page captured at half size (540×960 for 9:16) and half the frames (15 a second) for the quick preview: the time
  goes into seeking and capturing each frame, not into its pixels (26 s short on the Mac mini: 29 s either size at 30 fps). The 1080p
  video is drawn without it.
  --format: the frame (theme "formats"); 1:1 · 4:5 are feed sizes that fit the vertical design's text band into the frame.
  --sheets DIR: no video; one still per scene, twelve to a sheet (preview_01.png …) and sheets.json { cells, scenes } in DIR.
  --music-dir: the engine package's assets/bgm; a format (story.look) plays its theme.looks[look].music track under the voice, ducked.
  story.silences [[at, seconds]] (output time): silence put into the voice there — the personality test's timer runs over it; the music
  drops to a whisper over it too (looks[look].music.duck, dB) and the look's sfx tick through it.
  looks[look].music.drop (s into the track, a measured bass drop) + story.drop (s in the video, the payoff line): the track starts so its drop
  lands on the payoff, low-passed until then (the references' 「filtered intro → drop」). music.start: where the track starts otherwise.
  --sfx-dir: the engine package's assets/sfx; looks[look].sfx {event: [file, dB]} plays on the story's events (sfx_events).
  voice "none": a format read without a voice (the references' music-only kinds) — music only, at full level.
  Prints the check; writes out.qa.json { errors, issues, lines }. Exit 1 when the page fails, 2 when the check finds problems."""
import argparse, io, json, os, subprocess, sys, time
from pathlib import Path
from playwright.sync_api import sync_playwright

HERE = Path(__file__).resolve().parent
ap = argparse.ArgumentParser()
ap.add_argument("story"); ap.add_argument("voice"); ap.add_argument("out")
ap.add_argument("--fonts", required=True); ap.add_argument("--photos", required=True); ap.add_argument("--theme", default=str(HERE / "theme.json"))
ap.add_argument("--qa-only", action="store_true"); ap.add_argument("--sheets"); ap.add_argument("--format", default="9:16")
ap.add_argument("--preview", action="store_true"); ap.add_argument("--music-dir"); ap.add_argument("--sfx-dir")
a = ap.parse_args()
Path(a.out).parent.mkdir(parents=True, exist_ok=True)

theme = json.loads(Path(a.theme).read_text()); story = json.loads(Path(a.story).read_text())
story["photoBase"] = Path(a.photos).resolve().as_uri() + "/"
assets = {"gsap": (HERE / "vendor" / "gsap.min.js").as_uri(), "fonts": Path(a.fonts).resolve().as_uri() + "/", "hand": (HERE / "vendor" / "hand.woff2").as_uri()}
if a.format not in theme["formats"]: sys.exit(f"unknown format {a.format}")
FMT = theme["formats"][a.format]
FPS, DUR, W, H = theme["frame"]["fps"], float(story["duration"]), FMT["w"], FMT["h"]
if a.preview: FPS = FPS / 2
FF = os.environ.get("FFMPEG", "ffmpeg")
LUFS = float(((theme.get("looks") or {}).get(story.get("look") or "", {})).get("lufs", -14))   # the master level; kinetic kinds are mastered hotter like their references

# 사진 칸 영상 클립 (13번 브이로그 자막): a daily cut's photo file that is a clip — told by its bytes, since 우리 이미지 keeps the storyboard's
# file name for an uploaded mp4 · mov — is made again with every frame a key frame (Chrome then lands on the exact frame at each seek,
# whatever the phone's codec was), at the frame's width, as long as its cut (+4 s: the last cut stays under the ending)
story["clips"] = {}
for sc in story.get("scenes") or []:
    src = Path(a.photos) / str(sc.get("photo") or "-")
    if sc.get("type") != "daily" or sc["photo"] in story["clips"] or not src.is_file(): continue
    with open(src, "rb") as fh: kind = fh.read(12)[4:8]
    if kind not in (b"ftyp", b"moov", b"mdat", b"wide", b"free"): continue
    made = Path(a.out).resolve().parent / "clips" / f"{len(story['clips'])}.mp4"; made.parent.mkdir(exist_ok=True)
    subprocess.run([FF, "-y", "-loglevel", "error", "-i", str(src), "-t", f"{sc['to'] - sc['from'] + 4:.2f}", "-an", "-vf", "scale='min(1080,iw)':-2,fps=30",
                    "-c:v", "libx264", "-g", "1", "-crf", "18", "-pix_fmt", "yuv420p", str(made)], check=True)
    story["clips"][sc["photo"]] = made.as_uri()


def sfx_events():
    """(time, event) the look's sound effects play on: the timer's seconds, its end, each result, the comment, a lesson box, a counter."""
    ev = []
    for sc in story.get("scenes") or []:
        t = sc.get("type")
        if t == "question" and isinstance(sc.get("timerAt"), (int, float)):
            ev += [(sc["timerAt"] + k, "tick") for k in range(int(sc.get("timer", 5)))] + [(sc["timerAt"] + sc.get("timer", 5), "commit")]
        elif t == "result": ev.append((sc["from"], "reveal"))
        elif t == "comment": ev.append((sc["from"], "cta"))
        elif t == "versus" and sc.get("moral"): ev.append((sc["to"] - 2.0, "moral"))
        elif t == "counter": ev.append((sc.get("at", sc["from"]) + 1.0, "count"))
        elif t == "rule" and not sc.get("title"): ev.append((sc["from"], "payoff" if sc.get("payoff") else "cut"))
        elif t == "panel" and sc.get("enter") in ("black", "blur"): ev.append((sc["from"], "reveal"))
    # toon: a subtitle that is all accent is a conclusion line (the red one)
    ev += [(s[0], "punch") for s in story.get("subtitles") or [] if len(s) > 3 and s[3] and s[3].replace(" ", "") == s[2].replace(" ", "")]
    return sorted((round(max(0.0, x), 3), e) for x, e in ev if x < DUR)


def audio_in(voice, out_dir):
    """the voice as it goes into the video: the story's silences put in, and the format's music under it (ducked while the voice speaks).
    Without either the voice file itself (and the old mono pan)."""
    sil = sorted((float(at), float(d)) for at, d in story.get("silences") or [])
    look = (theme.get("looks") or {}).get(story.get("look") or "", {})
    music = look.get("music") or {}
    track = Path(a.music_dir) / music["file"] if a.music_dir and music.get("file") else None
    if track and not track.exists(): track = None
    # an effect: [file, dB] or [file, dB, start, length] — a cut of the file. The wood tick file is a 20 s clock (ticks ~1.2 s apart); played
    # whole on every second of the timer its ticks piled up (CEO 12-09 「똑딱 소리가 겹쳐」) — the quiz look plays one tick of it per second.
    sfx = [(t, *(look["sfx"][e] + [None, None])[:4]) for t, e in sfx_events() if e in (look.get("sfx") or {})] if a.sfx_dir else []
    sfx = [(t, Path(a.sfx_dir) / f, g, s0, ln) for t, f, g, s0, ln in sfx if (Path(a.sfx_dir) / f).exists()]
    mute = voice == "none" or bool(story.get("mute"))   # music-only formats (listloop · parable · rules): the voice only timed the script
    if not sil and not track and not sfx and not mute: return voice, "pan=stereo|c0=c0|c1=c0,"
    g, parts, t_voice, shift = ["[0:a]aresample=48000,aformat=sample_fmts=fltp:channel_layouts=mono[v]"], [], 0.0, 0.0
    if mute: g[0] = f"aevalsrc=0:d={DUR:.3f}:s=48000:c=mono[v]"
    if sil and not mute:
        g.append(f"[v]asplit={len(sil) + 1}" + "".join(f"[v{i}]" for i in range(len(sil) + 1)))
        for i, (at, d) in enumerate(sil):
            cut = at - shift   # the same moment in the voice's own time
            g.append(f"aevalsrc=0:d={d:.3f}:s=48000:c=mono[z{i}]")
            if cut > t_voice + 0.001: g.append(f"[v{i}]atrim={t_voice:.3f}:{cut:.3f},asetpts=PTS-STARTPTS[s{i}]"); parts.append(f"[s{i}]")
            else: g.append(f"[v{i}]anullsink")   # a silence before the first word (kinetic: the hook stands alone first) — nothing to cut
            parts.append(f"[z{i}]"); t_voice, shift = max(cut, t_voice), shift + d
        g.append(f"[v{len(sil)}]atrim=start={t_voice:.3f},asetpts=PTS-STARTPTS[s{len(sil)}]"); parts.append(f"[s{len(sil)}]")
        g.append("".join(parts) + f"concat=n={len(parts)}:v=0:a=1[vc]")
    else:
        g.append("[v]anull[vc]")
    g.append(f"[vc]{'' if mute else 'loudnorm=I=-16:TP=-1.5:LRA=11,aresample=48000,'}apad=whole_dur={DUR:.3f}[vn]")
    ins, mix = [], ["[vn]"]
    if track:
        gain = 0.0 if mute else float(music.get("gain", -18))
        drop, at = music.get("drop"), story.get("drop")
        start = max(0.0, float(drop) - float(at)) if drop is not None and at is not None else float(music.get("start", 0))
        pre = f"lowpass=f=800:enable='lt(t,{float(at):.3f})',volume=0.6:enable='lt(t,{float(at):.3f})'," if drop is not None and at is not None else ""
        if pre and music.get("dropGain"): pre += f"volume={float(music['dropGain'])}dB:enable='gte(t,{float(at):.3f})',"   # how hard the drop lands (CEO 12-09 on 7번: 「갑자기 커지는 부분 살짝만」)
        duck = "".join(f"volume={10 ** (float(music.get('duck', -24)) / 20):.4f}:enable='between(t,{s0:.3f},{s0 + d:.3f})'," for s0, d in sil)
        ins += ["-ss", f"{start:.3f}", "-i", str(track)]
        g.append(f"[{0 if mute else 1}:a]aresample=48000,aformat=sample_fmts=fltp:channel_layouts=mono,atrim=0:{DUR:.3f},asetpts=PTS-STARTPTS,"
                 f"loudnorm=I={-16 + gain:.1f},{pre}{duck}afade=t=out:st={max(0, DUR - 1.2):.3f}:d=1.2[m]")
        if mute: mix.append("[m]")
        else:
            # sidechaincompress takes its two inputs frame by frame: with the music and the padded voice in different frame sizes it ran out
            # ~3 s before the end and the music cut out under the end card (2번 12-09 「BGM이 뚝 끊김」) — same frame size on both
            g.append("[vn]asplit[vx][s0];[s0]asetnsamples=1024[sc];[m]asetnsamples=1024[m1]"); g.append("[m1][sc]sidechaincompress=threshold=0.02:ratio=4:attack=20:release=350[md]"); mix = ["[vx]", "[md]"]
    for k, (t, f, gain, s0, ln) in enumerate(sfx):
        n = (0 if mute else 1) + (1 if track else 0) + k   # input number: the voice (unless none), the track, then each effect
        ins += ["-i", str(f)]
        cut = f"atrim={float(s0):.3f}:{float(s0) + float(ln):.3f},asetpts=PTS-STARTPTS," if s0 is not None and ln is not None else ""
        g.append(f"[{n}:a]{cut}aresample=48000,aformat=sample_fmts=fltp:channel_layouts=mono,volume={float(gain):.1f}dB,adelay={int(t * 1000)}:all=1[x{k}]"); mix.append(f"[x{k}]")
    g.append(f"{''.join(mix)}amix=inputs={len(mix)}:duration=first:normalize=0[out]" if len(mix) > 1 else f"{mix[0]}anull[out]")
    wav = Path(out_dir) / (Path(a.out).stem + ".audio.wav")
    subprocess.run([FF, "-y", "-loglevel", "error", *([] if mute else ["-i", voice]), *ins, "-filter_complex", ";".join(g), "-map", "[out]", "-t", f"{DUR:.3f}", str(wav)], check=True)
    return str(wav), "pan=stereo|c0=c0|c1=c0,"


def brief(issues):
    """one line per (element, problem): first and last time; hits shorter than 0.25 s happen mid-motion"""
    seen = {}
    for t, label, what in issues:
        k = (label, what.split(" ")[0]); v = seen.setdefault(k, [t, t, what]); v[1] = t   # first word names the problem
    return [(v[0], v[1], label, v[2], v[1] - v[0] < 0.25) for (label, _), v in sorted(seen.items(), key=lambda x: x[1][0])]


def moment(sc):
    """what a scene builds up to: just after its last timed change (…At / at), else three quarters in; never in its exit"""
    ts = []
    def walk(o):
        if isinstance(o, dict):
            for k, v in o.items():
                if (k == "at" or k.endswith("At")) and isinstance(v, (int, float)): ts.append(v)
                else: walk(v)
        elif isinstance(o, list):
            for v in o: walk(v)
    walk(sc)
    end = sc["to"] - 0.3
    last = max([t for t in ts if t <= end - 0.1], default=None)
    return max(sc["from"] + 0.6, min(end, last + 0.7 if last is not None else sc["from"] + 0.75 * (sc["to"] - sc["from"])))


def sheets(pg, out_dir):
    """one still per scene at its moment(), numbered, twelve to a sheet (4 × 3)"""
    from PIL import Image, ImageDraw, ImageFont
    out = Path(out_dir); out.mkdir(parents=True, exist_ok=True)
    cw, cols = 270, 4; ch = round(cw * H / W)
    font = ImageFont.truetype(str(Path(a.fonts) / theme["fonts"]["files"]["900"]), 34)
    scenes = story["scenes"]; names = []
    for k in range(0, len(scenes), 12):
        part = scenes[k:k + 12]; rows = (len(part) + cols - 1) // cols
        sheet = Image.new("RGB", (cw * cols, ch * rows), "white")
        for i, sc in enumerate(part):
            pg.evaluate(f"window.__seek({max(0, moment(sc)):.3f})")
            cell = Image.open(io.BytesIO(pg.screenshot(type="png"))).convert("RGB").resize((cw, ch))
            d = ImageDraw.Draw(cell); n = str(k + i + 1)
            d.rounded_rectangle((10, ch - 56, 66, ch - 10), 12, fill=theme["colors"]["brand"]); d.text((38, ch - 33), n, font=font, fill="white", anchor="mm")
            sheet.paste(cell, ((i % cols) * cw, (i // cols) * ch))
        names.append(f"preview_{len(names) + 1:02d}.png"); sheet.save(out / names[-1])
    (out / "sheets.json").write_text(json.dumps({"sheets": names, "cells": list(range(1, len(scenes) + 1)), "scenes": len(scenes)}))


with sync_playwright() as p:
    b = p.chromium.launch(executable_path=os.environ.get("CHROME_PATH") or None, args=["--force-color-profile=srgb", "--hide-scrollbars", "--allow-file-access-from-files"])
    pg = b.new_page(viewport={"width": W, "height": H}, device_scale_factor=0.5 if a.preview else 1)   # same layout, half the pixels
    errors = []
    pg.on("pageerror", lambda e: errors.append(str(e)))
    pg.add_init_script(f"window.__THEME = {json.dumps(theme, ensure_ascii=False)}; window.__STORY = {json.dumps(story, ensure_ascii=False)}; window.__ASSETS = {json.dumps(assets)}; window.__FORMAT = {json.dumps(FMT)};")
    pg.goto((HERE / "index.html").as_uri())
    try:
        pg.wait_for_function("window.__ready === true || window.__error", timeout=30000)
    except Exception:
        pass
    if errors or not pg.evaluate("window.__ready === true"):
        print("page failed:", pg.evaluate("window.__error || null"), errors); b.close(); sys.exit(1)
    t0 = time.time()
    issues = pg.evaluate("window.__qaAll(0.1)")
    lines = brief(issues)
    real = [l for l in lines if not l[4]]
    Path(a.out).with_suffix(".qa.json").write_text(json.dumps({"errors": errors, "issues": issues,
        "lines": [f"{s:.1f}–{e:.1f}초 「{label}」: {what}" for s, e, label, what, motion in real]}, ensure_ascii=False, indent=1))
    print(f"QA {time.time() - t0:.1f}s · problems {len(real)} (+{len(lines) - len(real)} mid-motion)")
    for s, e, label, what, motion in lines:
        print(f"  {s:5.1f}–{e:5.1f}s  {label}: {what}{'  (0.25초 안 · 움직이는 중)' if motion else ''}")
    if a.sheets:
        sheets(pg, a.sheets)
    elif not a.qa_only:
        voice, pan = audio_in(a.voice, Path(a.out).parent)
        ff = subprocess.Popen([FF, "-y", "-loglevel", "error", "-f", "image2pipe", "-framerate", str(FPS), "-i", "-", "-i", voice,
                               "-map", "0:v", "-map", "1:a", "-c:v", "libx264", "-pix_fmt", "yuv420p", *(["-crf", "26", "-preset", "veryfast"] if a.preview else ["-crf", "17", "-preset", "medium"]),
                               "-af", f"{pan}loudnorm=I={LUFS}:TP=-1.5:LRA=11", "-ar", "48000", "-c:a", "aac", "-b:a", "192k",
                               "-t", str(DUR), a.out], stdin=subprocess.PIPE)
        t0 = time.time(); n = int(DUR * FPS)
        for i in range(n):
            pg.evaluate(f"window.__seek({i / FPS:.4f})")
            ff.stdin.write(pg.screenshot(type="jpeg", quality=93))
        ff.stdin.close()
        if ff.wait() != 0: print("ffmpeg failed"); b.close(); sys.exit(1)
        print(f"rendered {n} frames in {time.time() - t0:.1f}s → {a.out}")
    b.close()
    sys.exit(2 if real else 0)
