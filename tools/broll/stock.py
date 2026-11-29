"""B-roll 분위기 영상 (대표 2026-11-30: 풍경 · 분위기 장면은 무료 실사 영상으로 채운다): Pexels videos found by mood words, saved next to the
owner's footage so import.py cuts, face-checks and pushes them like any other clip. Pexels License: free for commercial use, no attribution
required; credits.jsonl keeps who made each one (for a thank-you line in the description).

usage: python stock.py OUT_DIR [--per 12] [--query "night drive rain" …]
  key: PEXELS_API_KEY, or the file ~/.config/brandyaction/pexels_key (never printed)
  keeps: landscape, at least 1920 wide, 6–40 s; downloads the 1920×1080 (or nearest above) file; skips ids already there.
"""
import argparse, json, os, sys, time, urllib.parse, urllib.request
from pathlib import Path

# The reference videos' shot kinds (measured 2026-11-30): walking from behind, driving POV, sky, roads, hands at work, cafe, night water.
QUERIES = [
    "night drive city lights", "driving rain windshield", "car window view highway dusk", "country road sunset drive",
    "clouds timelapse", "sunset sky clouds", "night sky stars", "foggy morning landscape",
    "city lights bokeh night", "rainy street night reflections", "seoul night", "han river night", "korea street night",
    "river promenade night lights", "empty road", "calm ocean waves", "beach sunset quiet", "forest fog trees",
    "train window view", "subway platform night", "rain window coffee", "cafe window rain", "person walking alone back view",
    "hands writing notebook", "typing laptop night", "desk lamp night", "empty museum hall", "city skyline dusk",
    "apartment window night city", "autumn leaves wind",
]


def key():
    k = os.environ.get("PEXELS_API_KEY", "").strip()
    f = Path.home() / ".config" / "brandyaction" / "pexels_key"
    if not k and f.exists(): k = f.read_text().strip()
    if not k: sys.exit("Pexels 키가 없어요: ~/.config/brandyaction/pexels_key 에 저장해 주세요.")
    return k


def search(k, query, per):
    url = "https://api.pexels.com/videos/search?" + urllib.parse.urlencode({"query": query, "orientation": "landscape", "size": "large", "per_page": min(80, per * 3)})
    req = urllib.request.Request(url, headers={"Authorization": k, "User-Agent": "broll-stock/1"})
    with urllib.request.urlopen(req, timeout=60) as r: return json.loads(r.read()).get("videos", [])


def best_file(video):
    """The 1920-wide file, else the smallest one at least that wide (a 4K original is far bigger than the render needs)."""
    files = [f for f in video.get("video_files", []) if (f.get("width") or 0) >= 1920 and f.get("file_type") == "video/mp4" and f.get("link")]
    return min(files, key=lambda f: (f["width"] != 1920, f["width"])) if files else None


def main():
    ap = argparse.ArgumentParser(); ap.add_argument("out"); ap.add_argument("--per", type=int, default=12); ap.add_argument("--query", action="append")
    a = ap.parse_args(); out = Path(a.out); out.mkdir(parents=True, exist_ok=True); k = key()
    credits = out / "credits.jsonl"
    have = {json.loads(l)["id"] for l in credits.read_text().splitlines() if l.strip()} if credits.exists() else set()
    total = 0
    for q in a.query or QUERIES:
        got = 0
        for v in search(k, q, a.per):
            if got >= a.per: break
            if v["id"] in have or not (6 <= (v.get("duration") or 0) <= 40) or (v.get("width") or 0) < (v.get("height") or 0): continue
            f = best_file(v)
            if not f: continue
            dest = out / f"pexels-{v['id']}.mp4"; part = dest.with_suffix(".part")
            try:
                urllib.request.urlretrieve(f["link"], part); part.rename(dest)
            except Exception as e:
                part.unlink(missing_ok=True); print(f"건너뜀 {v['id']}: {e}"); continue
            with credits.open("a") as c:
                c.write(json.dumps({"id": v["id"], "file": dest.name, "url": v.get("url"), "user": (v.get("user") or {}).get("name"),
                                    "user_url": (v.get("user") or {}).get("url"), "query": q, "duration": v.get("duration"), "w": f["width"], "h": f["height"]}, ensure_ascii=False) + "\n")
            have.add(v["id"]); got += 1; total += 1
        print(f"{q}: {got}개"); time.sleep(0.5)
    print(f"새로 받은 영상 {total}개 → {out}")


if __name__ == "__main__":
    main()
