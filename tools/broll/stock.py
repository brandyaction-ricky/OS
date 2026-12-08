"""B-roll 분위기 영상 (대표 2026-11-30: 풍경 · 분위기 장면은 무료 실사 영상으로 채운다): free stock videos found by mood words, saved next to
the owner's footage so import.py cuts, face-checks and pushes them like any other clip. credits.jsonl keeps who made each one and its page.
  pixabay  Pixabay Content License (free commercial use, no attribution); key ~/.config/brandyaction/pixabay_key or PIXABAY_API_KEY
  pexels   Pexels License (same); key ~/.config/brandyaction/pexels_key or PEXELS_API_KEY (new keys paused 2026-11-30)
  mixkit   no key; only clips under the Mixkit Stock Video *Free* License (the Restricted one is non-commercial) — read from each clip page

usage: python stock.py OUT_DIR [--source pixabay|pexels|mixkit] [--per 12] [--query "night drive rain" …]
  keeps: landscape, at least 1080 high, 6–40 s; downloads the 1920×1080 (or nearest above) file; skips ids already there. Keys never printed.
"""
import argparse, json, os, re, subprocess, sys, time, urllib.parse, urllib.request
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


UA = {"User-Agent": "Mozilla/5.0 (broll-stock/2)"}
# 대표 2026-12-08: green-screen footage (a chroma-key plate, or a phone/monitor left green to composite later) is not a real scene — skipped before download.
CHROMA = re.compile(r"green[\s_-]*screen|chroma", re.I)


def key(source):
    k = os.environ.get(f"{source.upper()}_API_KEY", "").strip()
    f = Path.home() / ".config" / "brandyaction" / f"{source}_key"
    if not k and f.exists(): k = f.read_text().strip()
    if not k: sys.exit(f"{source} 키가 없어요: ~/.config/brandyaction/{source}_key 에 저장해 주세요.")
    return k


def get(url, headers=None, raw=False):
    with urllib.request.urlopen(urllib.request.Request(url, headers={**UA, **(headers or {})}), timeout=60) as r:
        body = r.read(); return body.decode() if raw else json.loads(body)


def best(files):
    """[(w, h, link)] → the 1920-wide landscape file, else the smallest at least 1080 high (a 4K original is far bigger than the render needs)."""
    ok = [f for f in files if f[1] >= 1080 and f[0] >= f[1] and f[2]]
    return min(ok, key=lambda f: (f[0] != 1920, f[0])) if ok else None


def pexels(k, query, per):
    url = "https://api.pexels.com/videos/search?" + urllib.parse.urlencode({"query": query, "orientation": "landscape", "size": "large", "per_page": min(80, per * 3)})
    for v in get(url, {"Authorization": k}).get("videos", []):
        f = best([(x.get("width") or 0, x.get("height") or 0, x.get("link")) for x in v.get("video_files", []) if x.get("file_type") == "video/mp4"])
        yield {"id": f"pexels-{v['id']}", "duration": v.get("duration") or 0, "file": f, "url": v.get("url"),
               "user": (v.get("user") or {}).get("name"), "user_url": (v.get("user") or {}).get("url"), "words": v.get("url") or ""}


def pixabay(k, query, per):
    url = "https://pixabay.com/api/videos/?" + urllib.parse.urlencode({"key": k, "q": query[:100], "video_type": "film", "safesearch": "true", "per_page": min(200, max(3, per * 3))})
    for v in get(url).get("hits", []):
        f = best([(x.get("width") or 0, x.get("height") or 0, x.get("url")) for x in (v.get("videos") or {}).values()])
        yield {"id": f"pixabay-{v['id']}", "duration": v.get("duration") or 0, "file": f, "url": v.get("pageURL"),
               "user": v.get("user"), "user_url": f"https://pixabay.com/users/{v.get('user')}-{v.get('user_id')}/", "words": v.get("tags") or ""}


def mixkit(_k, query, per):
    """No API: the search page's clips, each clip page's schema.org VideoObject for its license and length, the 1080 file when it exists."""
    page = get(f"https://mixkit.co/free-stock-video/discover/{urllib.parse.quote(query.replace(' ', '-'))}/", raw=True)
    for path in list(dict.fromkeys(re.findall(r'href="(/free-stock-video/[^"]+-(\d+)/)"', page)))[: per * 6]:   # about a third are vertical or under the Restricted license
        try:
            html = get("https://mixkit.co" + path[0], raw=True)
            video = next((it for m in re.finditer(r'<script type="application/ld\+json"[^>]*>(.*?)</script>', html, re.S)
                          for it in (json.loads(m.group(1)).get("@graph") or []) if it.get("@type") == "VideoObject"), None)
        except Exception: continue
        if not video or not str(video.get("license", "")).endswith("#videoFree"): continue
        m = re.fullmatch(r"PT(\d+)M(\d+)S", video.get("duration", "")); vid = path[1]
        link = f"https://assets.mixkit.co/videos/{vid}/{vid}-1080.mp4"
        try:   # the page does not say vertical or not: read the file's header (a few KB) for its size
            w, h = map(int, subprocess.run(["ffprobe", "-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height", "-of", "csv=p=0:s=x",
                                            "-user_agent", UA["User-Agent"], link], capture_output=True, text=True, timeout=60).stdout.strip().split("x"))
        except Exception: continue
        yield {"id": f"mixkit-{vid}", "duration": int(m[1]) * 60 + int(m[2]) if m else 0, "file": best([(w, h, link)]),
               "url": "https://mixkit.co" + path[0], "user": "Mixkit", "user_url": "https://mixkit.co/license/#videoFree",
               "words": " ".join(str(video.get(f) or "") for f in ("name", "description", "keywords")) + " " + path[0]}
        time.sleep(0.3)


SOURCES = {"pixabay": pixabay, "pexels": pexels, "mixkit": mixkit}


def main():
    ap = argparse.ArgumentParser(); ap.add_argument("out"); ap.add_argument("--source", choices=list(SOURCES), default="pixabay")
    ap.add_argument("--per", type=int, default=12); ap.add_argument("--query", action="append")
    a = ap.parse_args(); out = Path(a.out); out.mkdir(parents=True, exist_ok=True); k = "" if a.source == "mixkit" else key(a.source)
    credits = out / "credits.jsonl"
    have = {json.loads(l)["id"] for l in credits.read_text().splitlines() if l.strip()} if credits.exists() else set()
    total = 0
    for q in a.query or QUERIES:
        got = 0
        try: found = SOURCES[a.source](k, q, a.per)
        except Exception as e: print(f"{q}: 찾기 실패 {type(e).__name__}"); continue
        for v in found:
            if got >= a.per: break
            if v["id"] in have or not v["file"] or not (6 <= v["duration"] <= 40): continue
            if CHROMA.search(v.get("words", "")): print(f"건너뜀 {v['id']}: 초록 화면"); continue
            w, h, link = v["file"]; dest = out / f"{v['id']}.mp4"; part = dest.with_suffix(".part")
            try:
                with urllib.request.urlopen(urllib.request.Request(link, headers=UA), timeout=300) as r, part.open("wb") as fh:
                    while chunk := r.read(1 << 20): fh.write(chunk)
                part.rename(dest)
            except Exception as e:
                part.unlink(missing_ok=True); print(f"건너뜀 {v['id']}: {type(e).__name__}"); continue
            with credits.open("a") as c:
                c.write(json.dumps({"id": v["id"], "file": dest.name, "url": v["url"], "user": v["user"], "user_url": v["user_url"], "query": q,
                                    "duration": v["duration"], "w": w, "h": h, "source": a.source}, ensure_ascii=False) + "\n")
            have.add(v["id"]); got += 1; total += 1
        print(f"{q}: {got}개"); time.sleep(0.5)
    print(f"새로 받은 영상 {total}개 → {out}")


if __name__ == "__main__":
    main()
