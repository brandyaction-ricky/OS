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
  story.introAt: when the second sentence starts (seconds of voice.wav); absent = the opening clip comes first, as in every video made before 2026-12-30.

The 1.3 s opening clip (39 frames) comes once, after the first sentence (채널 정본 2026-12-30): the voice stops in the silence there and goes on
after the clip, so N(t) = round(t × 30) before it and 39 + round(t × 30) after it; a scene shows one frame before its first word. Only frames
where something changes are drawn; ffmpeg holds each. Sound: the voice +2 dB, the opening sound 0.4 s into the clip, the background loop (or
--music, the songs the OS picked, as loud as the loop) from the clip's end, fade out over the last second, brought to −14 LUFS. Cuts are instant.
Writes the video's subtitles for YouTube next to it (out.srt), at the video's own times, and out.qa.json { errors, lines }. Exit 1 when an asset is missing or ffmpeg fails, 2 when a scene could not be drawn (still renders)."""
import argparse, array, hashlib, json, math, os, re, subprocess, sys, tempfile, wave
from pathlib import Path

FPS, OPENING = 30, 39
TAIL = 0.6   # seconds after the last word


def quiet_near(voice, t, reach=0.5, floor=-45.0):
    """Seconds: the middle of the silence nearest t (the words' own times are up to 0.3 s off, and a cut there would clip a word); the quietest
    moment within 0.3 s when there is no silence. t itself when the voice cannot be read."""
    try:
        with wave.open(str(voice)) as w:
            rate, channels, width = w.getframerate(), w.getnchannels(), w.getsampwidth()
            begin = max(0.0, t - reach)
            w.setpos(min(w.getnframes(), int(begin * rate)))
            data = w.readframes(int(2 * reach * rate))
    except (OSError, EOFError, wave.Error):
        return t
    if width != 2:
        return t
    pcm, step = array.array("h", data)[::channels], rate // 50
    level = [20 * math.log10(max(1.0, math.sqrt(sum(v * v for v in pcm[i:i + step]) / step)) / 32768) for i in range(0, len(pcm) - step + 1, step)]
    runs, at = [], lambda i: begin + i * step / rate
    for i, db in enumerate(level + [0.0]):
        if db < floor:
            runs = runs[:-1] + [(runs[-1][0], i + 1)] if runs and runs[-1][1] == i else runs + [(i, i + 1)]
    away = lambda a, b: max(0.0, at(a) - t, t - at(b))
    runs = [(a, b) for a, b in runs if b - a >= 3]
    if runs:
        a, b = max(runs, key=lambda r: at(r[1]) - at(r[0]) - away(*r) / 2)
        return (at(a) + at(b)) / 2
    near = [i for i in range(len(level)) if abs(at(i) - t) <= 0.3]
    return at(min(near, key=lambda i: level[i])) if near else t


class Clock:
    """Seconds of the voice → frames of the video. `at`: the frame the opening clip starts at (0 = it comes first)."""
    NEAR = 0.15   # the words' times and the subtitles' of the same moment differ by up to this

    def __init__(self, story, voice=None):
        self.said = story.get("introAt")
        self.at = 0 if self.said is None else round((quiet_near(voice, self.said) if voice else self.said) * FPS)
        self.on = self.at + OPENING   # the first frame after the clip

    def after(self, t, end=False):
        return self.at == 0 or t > self.said + (self.NEAR if end else -self.NEAR)

    def start(self, t):
        """One frame before the word, never inside the clip; what comes with the second sentence comes right after the clip."""
        n = round(round(t * FPS, 6)) - 1
        if self.at and abs(t - self.said) <= self.NEAR:
            return self.on
        return max(self.on, OPENING + n) if self.after(t) else max(0, min(n, self.at - 1))

    def end(self, t, hold=0.0):
        n = round(round((t + hold) * FPS, 6)) - 1
        return max(self.on, OPENING + n) if self.after(t, True) else min(n, self.at)

    def seconds(self, t, end=False):
        """Where the video says what the voice says at t."""
        return max(self.on / FPS, t + OPENING / FPS) if self.after(t, end) else min(t, self.at / FPS)


def same_words(a, b):
    return re.sub(r"[^가-힣A-Za-z0-9]", "", a) == re.sub(r"[^가-힣A-Za-z0-9]", "", b)


def rows(story, clock):
    """Scenes in frames, as GPT's timeline() leaves them: start (one frame early), end = next start, reveal/highlight frames."""
    out = []
    for i, sc in enumerate(story["scenes"]):
        row = dict(sc, number=i + 1, start=clock.start(sc["from"]) if i else 0 if clock.at else OPENING)
        for key in ("reveal", "highlight"):
            if sc.get(key) is not None:
                row[key + "_frame"] = max(row["start"], clock.start(sc[key]))
        if sc.get("appear") is not None:   # r11 도식: one second per item, the first with the scene
            row["appear_frames"] = [row["start"] if k == 0 or t <= sc["from"] else max(row["start"], clock.start(t)) for k, t in enumerate(sc["appear"])]
        out.append(row)
    total = OPENING + round(round((story["duration"] + TAIL) * FPS, 6))
    for i, row in enumerate(out):
        row["end"] = out[i + 1]["start"] if i + 1 < len(out) else total
        if clock.at and row["end"] == clock.on:   # the next scene starts right after the opening clip: this one ends where the clip starts
            row["end"] = clock.at
    return out, total


def subs(story, scenes, total, clock):
    """The OS subtitles on the band. The first scene's line sits in the middle (no band); a line that is the scene's own text stays off
    the band; a short gap (≤ 0.58 s) keeps the band up."""
    lines = sorted(story.get("subtitles") or [], key=lambda s: s[0])
    track = []
    for j, (a, b, text) in enumerate(lines):
        text = " ".join(str(text).split())
        first = clock.start(a)
        nxt = clock.start(lines[j + 1][0]) if j + 1 < len(lines) else total
        if first < clock.at < nxt and not clock.after(b, True):
            nxt = clock.at   # the first sentence's last line stays up until the opening clip
        last = min(nxt, clock.end(b, 0.22))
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


def srt(story, clock):
    """The subtitles for YouTube at the video's times (the same form as the worker's webShortSrt)."""
    def stamp(s):
        ms = round(s * 1000)
        return f"{ms // 3600000:02d}:{ms // 60000 % 60:02d}:{ms // 1000 % 60:02d},{ms % 1000:03d}"
    return "\n".join(f"{i + 1}\n{stamp(clock.seconds(a))} --> {stamp(clock.seconds(b, True))}\n{text}\n" for i, (a, b, text) in enumerate(story.get("subtitles") or []))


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
    def __init__(self, story, voice=None):
        self.look = story.get("look")
        self.clock = Clock(story, voice)
        self.at, self.on = self.clock.at, self.clock.on   # the opening clip's first frame, and the first one after it
        self.rows, self.n = rows(story, self.clock)
        self.subs = subs(story, self.rows, self.n, self.clock)
        self.errors = {}
        self.tmp = tempfile.TemporaryDirectory()   # the pictures of the clips put in scenes
        for r in self.rows:
            if r.get("insert"):
                r["frames"] = insert_frames(r["insert"], r["end"] - r["start"], Path(self.tmp.name) / str(r["number"]))
                before = self.at - r["start"]
                if self.at and r["start"] < self.at < self.on < r["end"] and len(r["frames"]) > before:   # a clip waits while the opening clip plays
                    r["frames"][before:before] = [r["frames"][before]] * OPENING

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
        marks = {self.on, self.n} | moving | {v for r in self.rows + self.subs for k, v in r.items() if k in keys}
        return sorted({v for v in marks if v < self.at or self.on <= v <= self.n} | ({0, self.at} if self.at else set()))

    def draw(self, f):
        from drawing import render_frame, subtitle, paste, BAND_CENTER, BAND_TOP
        from PIL import Image
        sc, sub = self.scene(f), self.sub(f)
        try:
            if self.look == "r11":
                import look_r11
                # no dissolve out of the scene before the opening clip
                return look_r11.render_frame(sc, self.rows[sc["number"] - 2] if sc["number"] > 1 and sc["start"] != self.on else None, sub, f)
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
        if a == cut.at and cut.at:
            continue   # the opening clip is there
        im = cut.draw(a)
        path = folder / (hashlib.sha256(im.tobytes()).hexdigest()[:24] + ".png")
        if not path.exists():
            im.save(path, compress_level=1)
        if slots and slots[-1][0] == path:
            slots[-1][1] += b - a
        else:
            slots.append([path, b - a])
    lines = ["ffconcat version 1.0"]
    # a picture's own clock is 1/25 s, so a change could land a frame off: the scene before the opening clip must not come back for a frame after
    # it. ponytail: only where the clip is inside; a video with the clip first is made again just as it was.
    exact = [f"option framerate {FPS}"] if cut.at else []
    for path, held in slots:
        lines += [f"file '{path.name}'", *exact, f"duration {held / FPS:.9f}"]
    lines += [f"file '{slots[-1][0].name}'", *exact]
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


def song_bed(ffmpeg, songs, seconds, starts, loop, first, since=1.3):
    """(inputs, graph) for the 음악 창고's songs in the background loop's place ([bgm], from `since`, the opening clip's end): each as loud as the
    loop itself, 2 s in and out where they change. `first` is the number of the first song's input. A song shorter than its share comes round again."""
    level, inputs, parts = loudness(ffmpeg, loop) or -50.0, [], []
    plan = song_plan(songs, seconds, starts)
    for i, (s, a, b) in enumerate(plan):
        inputs += ["-stream_loop", "-1", "-ss", f"{s['start']:.3f}", "-i", s["file"]]
        db = level - (loudness(ffmpeg, s["file"], s["start"], b - a) or -14.0)
        parts.append(f"[{first + i}:a]aresample=48000,aformat=channel_layouts=mono,atrim=0:{b - a:.3f},asetpts=PTS-STARTPTS,volume={db:.2f}dB,afade=t=in:d={2 if i else 0.5},"
                     f"afade=t=out:st={max(0.0, b - a - (2 if i < len(plan) - 1 else 1)):.3f}:d={2 if i < len(plan) - 1 else 1},adelay={round((a + since) * 1000)}[s{i}];")
    return inputs, "".join(parts) + "".join(f"[s{i}]" for i in range(len(plan))) + (f"amix=inputs={len(plan)}:normalize=0:duration=longest" if len(plan) > 1 else "anull") + "[bgm];"


def encode(cut, track, voice, assets, out, preview, songs=()):
    seconds, since, hop = cut.n / FPS, cut.on / FPS, 48000 // FPS   # hop: sound samples a frame
    ffmpeg = os.environ.get("FFMPEG", "ffmpeg")
    loop = assets / "audio/bgm-loop.wav"
    music, bed = song_bed(ffmpeg, songs, seconds - since, [max(0.0, r["start"] / FPS - since) for r in cut.rows], loop, 4, since) if songs else (
        ["-stream_loop", "-1", "-i", str(loop)], f"[4:a]aresample=48000,atrim=0:{max(0.1, seconds - since):.3f},adelay={round(since * 1000)},afade=t=out:st={max(0, seconds - 1):.3f}:d=1[bgm];")
    size = "scale=960:540," if preview else ""
    body = f"[1:v]fps={FPS},format=yuv420p,setsar=1"
    # the opening clip after the first sentence: the picture and the voice go on after it from where they stopped
    parts, spoken = (f"{body},split[a][b];[a]trim=end_frame={cut.at},setpts=N/({FPS}*TB)[head];[b]trim=start_frame={cut.at}:end_frame={cut.n - OPENING},setpts=N/({FPS}*TB)[body];[head][logo][body]concat=n=3",
                     f"asplit[c][d];[c]atrim=end_sample={cut.at * hop}[said];[d]atrim=start_sample={cut.at * hop},asetpts=PTS-STARTPTS,adelay={cut.on * hop}S[rest];[said][rest]amix=inputs=2:duration=longest:normalize=0") if cut.at else (
                     f"{body},trim=end_frame={cut.n - OPENING},setpts=N/({FPS}*TB)[body];[logo][body]concat=n=2", "adelay=1300")
    full = "tpad=stop=2:stop_mode=clone," if cut.at else ""   # ffmpeg 7.1 drops the opening clip's last picture: what follows would be a frame early
    graph = (f"[0:v]scale=1920:1080,setsar=1,fps={FPS},{full}trim=end_frame={OPENING},setpts=N/({FPS}*TB)[logo];"
             f"{parts}:v=1:a=0,{size}format=yuv420p[v];"
             f"[2:a]aresample=48000,pan=mono|c0=c0,{spoken},volume=2dB[voice];"
             f"[3:a]aresample=48000,adelay={cut.at * hop + 19200}S[fx];"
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
    cut = Cut(story, a.voice)
    if a.sheets:
        sheets(cut, Path(a.sheets))
    else:
        with tempfile.TemporaryDirectory() as tmp:
            try:
                encode(cut, bake(cut, Path(tmp)), a.voice, assets, out, a.preview, json.loads(Path(a.music).read_text(encoding="utf-8"))["songs"] if a.music else ())
            except subprocess.CalledProcessError as error:
                qa.write_text(json.dumps({"errors": [f"ffmpeg 실패: {error}"], "lines": []}, ensure_ascii=False)); sys.exit(1)
        out.with_suffix(".srt").write_text(srt(story, cut.clock), encoding="utf-8")
    lines = [cut.errors[k] for k in sorted(cut.errors)]
    qa.write_text(json.dumps({"errors": [], "lines": lines}, ensure_ascii=False))
    if lines:
        print("\n".join(lines))
    sys.exit(2 if lines else 0)


if __name__ == "__main__":
    main()
