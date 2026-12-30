"""최신정보형 (요청 2026-12-14, 대표 A안): Logan's finished picture with the 원고's [클립] · [글] · [쪽지] spliced in after their 낭독 lines.

  python3 splice.py plan.json

plan.json: {video, out, srt, timings, timemap, fonts, serif, inserts: [{kind, n, after, head, original[], text[], url?, start?, end?, label?}]}
- a clip is taken from its address, only that part (yt-dlp --download-sections), shown full frame with its own sound, the source
  at the top right and the Korean line from the 원고 at the bottom; the narration waits while it plays.
- [글]: the original words on a cream page with the Korean line under them. [쪽지]: the word on a yellow note.
The taken parts are deleted when the video is made. Exit 3 (news_result.json {"failedClip": n}) when a clip cannot be taken.
Screens are the first cut (로건님이 화면을 더 세부적으로 잡을 예정, 대표 2026-12-15).
"""
import ipaddress, json, math, os, re, shutil, subprocess, sys, tempfile, time
from urllib.parse import urlparse
from PIL import Image, ImageDraw, ImageFont

FFMPEG = os.environ.get("FFMPEG", "ffmpeg")
W, H = 1920, 1080
CLIP_TOP, CLIP_H = 40, 860


def run(args, **kw):
    subprocess.run(args, check=True, stdout=subprocess.DEVNULL, stderr=subprocess.PIPE, **kw)


def probe(path):
    out = subprocess.run(["ffprobe", "-v", "error", "-show_entries", "stream=codec_type,r_frame_rate:format=duration", "-of", "json", path],
                         check=True, capture_output=True, text=True).stdout
    info = json.loads(out)
    video = next((s for s in info["streams"] if s["codec_type"] == "video"), {})
    num, den = (video.get("r_frame_rate") or "30/1").split("/")
    return {"fps": round(float(num) / float(den or 1), 3), "audio": any(s["codec_type"] == "audio" for s in info["streams"]), "dur": float(info["format"]["duration"])}


def out_time(timemap, s):
    """Video seconds for voice second s (Logan's 시간대응.json: [voice, video] every 0.5 s; holds push the video later)."""
    if not timemap: return s
    k = max(0, min(len(timemap) - 1, int(s * 2)))
    return timemap[k][1] + (s - timemap[k][0])


def cut_at(paragraphs, after):
    """The voice second right after 낭독 paragraph `after` (its wav ends with its pause); -1 = before everything."""
    if after < 0: return 0.0
    p = paragraphs[min(after, len(paragraphs) - 1)]
    end = p["start"] + p["dur"]
    return min(end, paragraphs[after + 1]["start"]) if after + 1 < len(paragraphs) else end


def safe_url(url):
    host = urlparse(url).hostname or ""
    if urlparse(url).scheme not in ("http", "https") or not host or host == "localhost" or host.endswith((".local", ".internal")): return False
    try: return not (ipaddress.ip_address(host).is_private or ipaddress.ip_address(host).is_loopback)
    except ValueError: return True


def take_clip(item, tmp):
    """Only the part [start, end] of the clip's video, at most 1080p."""
    if not safe_url(item.get("url", "")): return None
    base = os.path.join(tmp, f"clip{item['n']}")
    args = ["yt-dlp", "--no-playlist", "--no-progress", "-f", "bv*[height<=1080]+ba/b[height<=1080]/b", "--download-sections", f"*{item['start']}-{item['end']}",
            "--force-keyframes-at-cuts", "--merge-output-format", "mp4", "--max-filesize", "400M", "-o", base + ".%(ext)s", item["url"]]
    for wait in (4, 10, None):   # YouTube refuses one part now and then (403) and gives it when asked again (버핏 편 클립 3, 2026-12-30)
        try: subprocess.run(args, check=True, capture_output=True, timeout=600); break
        except subprocess.TimeoutExpired: return None
        except subprocess.CalledProcessError:
            if wait is None: return None
            time.sleep(wait)
    got = [os.path.join(tmp, f) for f in os.listdir(tmp) if f.startswith(f"clip{item['n']}.") and not f.endswith((".part", ".ytdl"))]
    return got[0] if got else None


def wrap(draw, text, font, width):
    lines, line = [], ""
    for word in text.split():
        trial = f"{line} {word}".strip()
        if draw.textlength(trial, font=font) <= width or not line: line = trial
        else: lines.append(line); line = word
    if line: lines.append(line)
    return lines


def centered(draw, lines, font, y, fill, gap=1.35):
    size = font.size
    for i, line in enumerate(lines):
        draw.text(((W - draw.textlength(line, font=font)) / 2, y + i * size * gap), line, font=font, fill=fill)


def clip_overlay(item, fonts, path):
    img = Image.new("RGBA", (W, H), (0, 0, 0, 0)); d = ImageDraw.Draw(img)
    small = ImageFont.truetype(fonts["bold"], 28)
    label = item.get("label") or ""
    if label: d.text((W - 60 - d.textlength(label, font=small), 4), label, font=small, fill=(255, 255, 255, 200))
    sub = ImageFont.truetype(fonts["bold"], 48)
    lines = wrap(d, " ".join(item.get("text") or []), sub, W - 320)[:2]
    if lines:
        band = CLIP_TOP + CLIP_H
        centered(d, lines, sub, band + (H - band - len(lines) * 48 * 1.35) / 2, (255, 255, 255, 255))
    img.save(path)


def text_card(item, fonts, path):
    img = Image.new("RGB", (W, H), (243, 239, 230)); d = ImageDraw.Draw(img)
    d.text((150, 110), item.get("head") or "", font=ImageFont.truetype(fonts["bold"], 30), fill=(120, 116, 108))
    serif = ImageFont.truetype(fonts["serif"], 52)
    y = 230
    for para in item.get("original") or []:
        for line in wrap(d, para, serif, W - 300):
            if y > H - 260: break
            d.text((150, y), line, font=serif, fill=(70, 68, 64)); y += 52 * 1.55
        y += 30
    ko = ImageFont.truetype(fonts["bold"], 40)
    centered(d, wrap(d, " ".join(item.get("text") or []), ko, W - 360)[:2], ko, H - 190, (40, 40, 40))
    img.save(path)


def note_card(item, fonts, path):
    img = Image.new("RGB", (W, H), (255, 255, 255)); d = ImageDraw.Draw(img)
    x0, y0, side = (W - 560) // 2, (H - 560) // 2 - 30, 560
    d.rectangle([x0 + 14, y0 + 18, x0 + side + 14, y0 + side + 18], fill=(225, 225, 222))
    d.rectangle([x0, y0, x0 + side, y0 + side], fill=(246, 232, 160))
    pen = ImageFont.truetype(fonts["pen"], 150)
    word = item.get("head") or ""
    while pen.size > 60 and d.textlength(word, font=pen) > side - 80: pen = ImageFont.truetype(fonts["pen"], pen.size - 10)
    d.text((x0 + (side - d.textlength(word, font=pen)) / 2, y0 + side / 2 - pen.size * 0.62), word, font=pen, fill=(40, 40, 60))
    img.save(path)


def still(png, dur, fps, out):
    run([FFMPEG, "-y", "-loop", "1", "-framerate", str(fps), "-t", f"{dur:.3f}", "-i", png, "-f", "lavfi", "-t", f"{dur:.3f}", "-i", "anullsrc=r=48000:cl=stereo",
         "-c:v", "libx264", "-preset", "veryfast", "-crf", "18", "-pix_fmt", "yuv420p", "-r", str(fps), "-c:a", "aac", "-b:a", "192k", "-shortest", out])


def clip_segment(src, overlay, dur, fps, out):
    has_audio = probe(src)["audio"]
    # the clip above, the Korean line in the black band under it (the clip's own captions and lower thirds stay readable)
    v = f"[0:v]scale={W}:{CLIP_H}:force_original_aspect_ratio=decrease,pad={W}:{H}:(ow-iw)/2:{CLIP_TOP}:black,setsar=1,fps={fps}[b];[b][1:v]overlay=0:0[v]"
    a = f";[0:a]aresample=48000,aformat=channel_layouts=stereo,loudnorm=I=-14:TP=-1.5:LRA=11,afade=t=in:d=0.05,afade=t=out:st={max(0, dur - 0.08):.3f}:d=0.08[a]" if has_audio else ""
    extra = [] if has_audio else ["-f", "lavfi", "-t", f"{dur:.3f}", "-i", "anullsrc=r=48000:cl=stereo"]
    run([FFMPEG, "-y", "-i", src, "-i", overlay, *extra, "-filter_complex", v + a, "-map", "[v]", "-map", "[a]" if has_audio else "2:a", "-t", f"{dur:.3f}",
         "-c:v", "libx264", "-preset", "veryfast", "-crf", "18", "-pix_fmt", "yuv420p", "-c:a", "aac", "-ar", "48000", "-b:a", "192k", out])


def text_seconds(item):
    chars = sum(len(t) for t in item.get("original") or []) + sum(len(t) for t in item.get("text") or [])
    return min(9.0, max(4.0, 2.5 + chars * 0.03))


SRT = re.compile(r"(\d+):(\d+):(\d+),(\d+) --> (\d+):(\d+):(\d+),(\d+)")
def srt_time(s):
    ms = round(s * 1000)
    return f"{ms // 3600000:02d}:{ms // 60000 % 60:02d}:{ms // 1000 % 60:02d},{ms % 1000:03d}"


def shift_srt(path, placed):
    """Every caption after an insert moves by what was put in before it; a clip's Korean line is a caption of its own."""
    if not os.path.exists(path): return
    cues = []
    for block in re.split(r"\n\s*\n", open(path, encoding="utf-8").read().strip()):
        lines = block.strip().split("\n")
        m = next((SRT.search(line) for line in lines if SRT.search(line)), None)
        if not m: continue
        g = [int(x) for x in m.groups()]
        a, b = g[0] * 3600 + g[1] * 60 + g[2] + g[3] / 1000, g[4] * 3600 + g[5] * 60 + g[6] + g[7] / 1000
        text = "\n".join(lines[lines.index(next(l for l in lines if SRT.search(l))) + 1:])
        moved = sum(dur for at, dur, _, _ in placed if at <= a + 1e-3)
        cues.append((a + moved, b + moved, text))
    for at, dur, before, item in placed:
        if item["kind"] == "clip" and item.get("text"): cues.append((at + before, at + before + dur, " ".join(item["text"])))
    cues.sort()
    open(path, "w", encoding="utf-8").write("\n".join(f"{i + 1}\n{srt_time(a)} --> {srt_time(b)}\n{t}\n" for i, (a, b, t) in enumerate(cues)))


def main(plan_path):
    plan = json.load(open(plan_path, encoding="utf-8"))
    paragraphs = json.load(open(plan["timings"], encoding="utf-8"))["paragraphs"]
    timemap = json.load(open(plan["timemap"], encoding="utf-8")) if os.path.exists(plan["timemap"]) else []
    main_info = probe(plan["video"]); fps = main_info["fps"]
    fonts = {"bold": os.path.join(plan["fonts"], "Pretendard-Bold.otf"), "pen": os.path.join(plan["fonts"], "NanumPenScript-Regular.ttf")}
    fonts["serif"] = plan.get("serif") if plan.get("serif") and os.path.exists(plan["serif"]) else fonts["bold"]
    tmp = tempfile.mkdtemp(prefix="news-", dir=os.path.dirname(plan["out"]))
    try:
        segments = []   # (video second, seconds, file, item)
        for i, item in enumerate(plan["inserts"]):
            at = min(out_time(timemap, cut_at(paragraphs, item["after"])), main_info["dur"])
            seg = os.path.join(tmp, f"seg{i:02d}.mp4")
            if item["kind"] == "clip":
                src = take_clip(item, tmp)
                if not src:
                    json.dump({"failedClip": item["n"]}, open(os.path.join(os.path.dirname(plan["out"]), "news_result.json"), "w"))
                    print(f"NEWS_CLIP_FAILED {item['n']}: {item.get('url')}", file=sys.stderr); sys.exit(3)
                dur = min(probe(src)["dur"], float(item["end"]) - float(item["start"]) + 0.5)
                clip_overlay(item, fonts, os.path.join(tmp, f"over{i}.png")); clip_segment(src, os.path.join(tmp, f"over{i}.png"), dur, fps, seg)
                os.remove(src)
            else:
                dur = text_seconds(item) if item["kind"] == "text" else 2.5
                png = os.path.join(tmp, f"card{i}.png")
                (text_card if item["kind"] == "text" else note_card)(item, fonts, png); still(png, dur, fps, seg)
            segments.append((at, probe(seg)["dur"], seg, item))
        segments.sort(key=lambda s: s[0])   # stable: inserts at one spot keep the 원고's order
        inputs, parts, last, k = ["-i", plan["video"]], [], 0.0, 0
        for at, dur, seg, _ in segments:
            if at > last + 0.02:
                parts.append(f"[0:v]trim=start={last:.3f}:end={at:.3f},setpts=PTS-STARTPTS[v{k}];[0:a]atrim=start={last:.3f}:end={at:.3f},asetpts=PTS-STARTPTS[a{k}]"); k += 1
            inputs += ["-i", seg]; j = len(inputs) // 2 - 1
            parts.append(f"[{j}:v]setpts=PTS-STARTPTS,fps={fps},format=yuv420p[v{k}];[{j}:a]asetpts=PTS-STARTPTS[a{k}]"); k += 1
            last = at
        parts.append(f"[0:v]trim=start={last:.3f},setpts=PTS-STARTPTS[v{k}];[0:a]atrim=start={last:.3f},asetpts=PTS-STARTPTS[a{k}]"); k += 1
        graph = ";".join(parts) + ";" + "".join(f"[v{i}][a{i}]" for i in range(k)) + f"concat=n={k}:v=1:a=1[v][a]"
        run([FFMPEG, "-y", *inputs, "-filter_complex", graph, "-map", "[v]", "-map", "[a]", "-c:v", "libx264", "-preset", "medium", "-crf", "18", "-pix_fmt", "yuv420p",
             "-c:a", "aac", "-ar", "48000", "-b:a", "192k", "-movflags", "+faststart", plan["out"]])
        placed, before = [], 0.0
        for at, dur, _, item in segments: placed.append((at, dur, before, item)); before += dur
        shift_srt(plan["srt"], [(at, dur, b, item) for at, dur, b, item in placed])
    finally:
        shutil.rmtree(tmp, ignore_errors=True)


if __name__ == "__main__":
    main(sys.argv[1])
