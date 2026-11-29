"""B-roll 클립 창고 가져오기 (「B-roll 에세이형 정본」 §2): the owner's videos stay where they are, untouched. Each is cut into clips of
3~10 s at its scene changes (long shots split evenly); a clip is only (file, start, end) plus a three-frame strip for the AI tags and the
warehouse screen. Files already in the manifest (same content hash) are skipped, so a new download folder can be imported again.
usage: python import.py SRC_DIR OUT_DIR   →  OUT_DIR/manifest.jsonl (one clip per line) and OUT_DIR/thumbs/<clip id>.jpg
       python import.py --push OUT_DIR      →  sends the clips not yet sent to the OS (OS_URL, YOUTUBE_MEDIA_WORKER_SECRET) and has them tagged"""
import base64, hashlib, json, math, os, re, subprocess, sys, urllib.request
from pathlib import Path

FF = os.environ.get("FFMPEG", "ffmpeg")
FP = os.environ.get("FFPROBE", str(Path(FF).with_name("ffprobe")) if os.sep in FF else "ffprobe")
VIDEO = {".mov", ".mp4", ".m4v", ".mkv", ".webm"}
MIN, MAX, TARGET = 3.0, 10.0, 6.0   # clip seconds (정본 §2: 3~8 s on screen; up to 10 so a scene can start later in the clip)
SHORT = 2.0                          # a whole video this short is still one clip
STRIP_W, STRIP_H = 320, 180


def run(*args):
    return subprocess.run([*map(str, args)], capture_output=True, text=True)


def content_id(f):
    """sha1 of size + first and last MiB: stable across re-downloads and renames, cheap on GB files."""
    h, size = hashlib.sha1(), f.stat().st_size
    h.update(str(size).encode())
    with open(f, "rb") as fh:
        h.update(fh.read(1 << 20)); fh.seek(max(0, size - (1 << 20))); h.update(fh.read(1 << 20))
    return h.hexdigest()[:12]


def probe(f):
    d = json.loads(run(FP, "-v", "error", "-select_streams", "v:0", "-show_entries",
                       "stream=width,height,r_frame_rate,bit_rate:stream_side_data=rotation:format=duration", "-of", "json", f).stdout or "{}")
    s = (d.get("streams") or [None])[0]
    if not s: return None
    w, h = s.get("width", 0), s.get("height", 0)
    if abs(int(next((x.get("rotation", 0) for x in s.get("side_data_list", []) if "rotation" in x), 0))) == 90: w, h = h, w
    num, den = (s.get("r_frame_rate") or "0/1").split("/")
    return {"duration": float(d.get("format", {}).get("duration", 0) or 0), "w": w, "h": h,
            "fps": round(float(num) / float(den or 1), 2), "bitrate": int(s.get("bit_rate") or 0)}


def scene_cuts(f, threshold=10):
    """scene-change times from ffmpeg scdet on a small copy of the picture"""
    err = run(FF, "-hide_banner", "-nostats", "-i", f, "-an", "-vf", f"scale=160:-2,scdet=threshold={threshold}", "-f", "null", "-").stderr
    return sorted({round(float(t), 2) for t in re.findall(r"lavfi\.scd\.time:\s*([\d.]+)", err)})


def spans(duration, cuts):
    """shots between cuts → clips: shorter than MIN joins the next, longer than MAX splits evenly near TARGET"""
    if duration < MIN: return [(0.0, round(duration, 2))] if duration >= SHORT else []
    edges, shots = [0.0, *[c for c in cuts if 0.5 < c < duration - 0.5], duration], []
    start = 0.0
    for e in edges[1:]:
        if e - start >= MIN or e == duration: shots.append((start, e)); start = e
    if len(shots) > 1 and shots[-1][1] - shots[-1][0] < MIN: shots[-2:] = [(shots[-2][0], shots[-1][1])]
    out = []
    for a, b in shots:
        n = max(1, math.ceil((b - a) / MAX)) if b - a > MAX else 1
        n = max(n, round((b - a) / TARGET)) if b - a > MAX else n
        step = (b - a) / n
        out += [(round(a + i * step, 2), round(a + (i + 1) * step, 2)) for i in range(n)]
    return out


def strip(f, a, b, portrait, out):
    """three frames (15 % · 50 % · 85 %) side by side; a portrait clip is fitted into each 16:9 cell"""
    fit = f"scale=-2:{STRIP_H},pad={STRIP_W}:{STRIP_H}:(ow-iw)/2:0" if portrait else f"scale={STRIP_W}:{STRIP_H}:force_original_aspect_ratio=increase,crop={STRIP_W}:{STRIP_H}"
    args, graph = [], []
    for i, p in enumerate((0.15, 0.5, 0.85)):
        args += ["-ss", f"{a + (b - a) * p:.2f}", "-i", f]; graph.append(f"[{i}:v]{fit},setsar=1[f{i}]")
    graph.append("[f0][f1][f2]hstack=inputs=3,format=yuvj420p")
    r = run(FF, "-v", "error", "-y", *args, "-filter_complex", ";".join(graph), "-frames:v", "1", "-q:v", "5", out)
    if r.returncode: raise RuntimeError(r.stderr[-500:])


def brightness(jpg):
    from PIL import Image, ImageStat
    return round(ImageStat.Stat(Image.open(jpg).convert("L")).mean[0] / 255, 3)


def post(body):
    url = os.environ.get("OS_URL", "https://brandyaction-os.vercel.app").rstrip("/") + "/api/v1/content/youtube-automation/broll"
    req = urllib.request.Request(url, data=json.dumps(body).encode(), method="POST",
                                 headers={"content-type": "application/json", "authorization": "Bearer " + os.environ["YOUTUBE_MEDIA_WORKER_SECRET"]})
    with urllib.request.urlopen(req, timeout=200) as r: return json.loads(r.read())


def push(out):
    """rows in batches of 40 (each strip ~20 KB), remembered in sent.txt; then tag until none is left"""
    sent_file = out / "sent.txt"
    sent = set(sent_file.read_text().split()) if sent_file.exists() else set()
    rows = [json.loads(l) for l in (out / "manifest.jsonl").read_text().splitlines() if l.strip()]
    todo = [r for r in rows if r["id"] not in sent]
    for k in range(0, len(todo), 40):
        batch = todo[k:k + 40]
        clips = [{**{x: r[x] for x in ("id", "source", "file", "start", "end", "w", "h", "fps", "bitrate", "brightness")},
                  "thumb": base64.b64encode((out / "thumbs" / f"{r['id']}.jpg").read_bytes()).decode()} for r in batch]
        print(f"보냄 {k + len(batch)}/{len(todo)} · 새로 넣음 {post({'action': 'add', 'clips': clips})['added']}")
        with sent_file.open("a") as f: f.write("".join(r["id"] + "\n" for r in batch))
    while True:
        r = post({"action": "tag"}); print(f"태그 {r['tagged']}개 · 남음 {r['left']}개")
        if not r["left"] or not r["tagged"]: break


def main():
    if sys.argv[1] == "--push": return push(Path(sys.argv[2]))
    src, out = Path(sys.argv[1]), Path(sys.argv[2])
    (out / "thumbs").mkdir(parents=True, exist_ok=True)
    manifest = out / "manifest.jsonl"
    known = {json.loads(l)["source"] for l in manifest.read_text().splitlines() if l.strip()} if manifest.exists() else set()
    added = skipped = 0
    with manifest.open("a") as m:
        for f in sorted(p for p in src.rglob("*") if p.suffix.lower() in VIDEO and not p.name.startswith(".")):
            sid = content_id(f)
            if sid in known: skipped += 1; continue
            info = probe(f)
            if not info or info["duration"] <= 0: print(f"건너뜀(읽을 수 없음): {f.name}"); continue
            portrait = info["h"] > info["w"]
            for i, (a, b) in enumerate(spans(info["duration"], scene_cuts(f))):
                cid = f"{sid}-{i + 1:03d}"; thumb = out / "thumbs" / f"{cid}.jpg"
                strip(f, a, b, portrait, thumb)
                m.write(json.dumps({"id": cid, "source": sid, "file": str(f.relative_to(src)), "start": a, "end": b, "w": info["w"], "h": info["h"],
                                    "portrait": portrait, "fps": info["fps"], "bitrate": info["bitrate"], "brightness": brightness(thumb)}, ensure_ascii=False) + "\n")
                added += 1
            known.add(sid)
    print(f"클립 {added}개 추가 · 이미 있는 영상 {skipped}개 건너뜀")


if __name__ == "__main__":
    main()
