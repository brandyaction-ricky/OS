"""「익숙한 화면」 실제 웹 캡처 (2026-12-23): opens the page a scene names, finds the words the video says, and keeps the picture around them with
where the words are, so the red box sits on the real text. Only public https pages are opened (every address the page asks for is checked), and
nothing is signed in to, pressed or accepted: bars that float over the page are hidden. The picture is kept, so ④ shows what ③ was approved with."""
import hashlib, ipaddress, json, os, socket
from pathlib import Path
from urllib.parse import urlsplit

WIDE = 1280   # the browser's width; pictures are taken at twice that


def public(url, seen={}):
    """True when the address is https and its host is on the open internet (never this PC, the office network or a bare number)."""
    u = urlsplit(url)
    if u.scheme != "https" or not u.hostname or u.port not in (None, 443): return False
    if u.hostname not in seen:
        try: seen[u.hostname] = all(ipaddress.ip_address(a[4][0]).is_global for a in socket.getaddrinfo(u.hostname, 443))
        except (OSError, ValueError): seen[u.hostname] = False
    return seen[u.hostname]


# Where the words are: in the page's main text if they are there, on one line, in readable letters. Spaces, capitals and accents do not matter.
FIND = r"""(phrase) => {
  const flat = (s) => s.normalize("NFKD").replace(/[̀-ͯ]/g, "").toLowerCase().normalize("NFC"), want = flat(phrase).replace(/\s+/g, " ").trim();
  const main = document.querySelector("main, article, [role=main], #content") || document.body, best = [];
  for (const [root, bonus] of [[main, 2], [document.body, 0]]) {
    for (const block of root.querySelectorAll("h1,h2,h3,p,li,dd,td,th,blockquote,figcaption,span,a,div")) {
      if (!["block", "list-item", "table-cell", "flex", "grid"].includes(getComputedStyle(block).display) && !/^H\d$/.test(block.tagName)) continue;
      if (block.textContent.length > 6000 || !flat(block.textContent).replace(/\s+/g, " ").includes(want)) continue;
      const nodes = [], walk = document.createTreeWalker(block, NodeFilter.SHOW_TEXT); let n, text = "";
      while ((n = walk.nextNode())) { if (/^(STYLE|SCRIPT|NOSCRIPT)$/.test(n.parentElement.tagName)) continue; for (let i = 0; i < n.data.length; i++) { const c = flat(n.data[i]) || ""; if (/\s/.test(n.data[i])) { if (text.endsWith(" ")) continue; text += " "; nodes.push([n, i]); } else for (const x of c) { text += x; nodes.push([n, i]); } } }
      for (let at = text.indexOf(want); at >= 0 && best.length < 60; at = text.indexOf(want, at + 1)) {
        const range = document.createRange(), a = nodes[at], b = nodes[at + want.length - 1]; range.setStart(a[0], a[1]); range.setEnd(b[0], b[1] + 1);
        const r = range.getBoundingClientRect(), size = parseFloat(getComputedStyle(a[0].parentElement).fontSize), q = block.getBoundingClientRect();
        if (r.width < 8 || r.height < 8 || getComputedStyle(a[0].parentElement).visibility === "hidden") continue;
        best.push({ score: bonus + (range.getClientRects().length < 3 && r.height < size * 2 ? 4 : 0) + (size >= 20 ? 2 : size >= 14 ? 1 : -2), x: r.x + scrollX, y: r.y + scrollY, w: r.width, h: r.height, left: q.x + scrollX });
      }
    }
    if (best.length) break;
  }
  best.sort((a, b) => b.score - a.score || a.y - b.y); return best[0] || null; }"""
HIDE = """() => { for (const e of document.querySelectorAll("body *")) { const c = getComputedStyle(e); if ((c.position === "fixed" || c.position === "sticky") && e.getBoundingClientRect().height < innerHeight * 1.2) e.style.setProperty("display", "none", "important"); }
  document.documentElement.style.overflow = document.body.style.overflow = "visible"; }"""


def capture(pw, url, find, keep, shape):
    """The picture (PNG in `keep`) and { image, crop, anchors } in its own pixels, or a sentence saying why there is none. shape: (width, height) it is
    shown at; one-column scenes show 780 px of the page, narrower ones less, so the letters stay readable."""
    keep.mkdir(parents=True, exist_ok=True)
    name = hashlib.sha1(json.dumps([url, find, shape], ensure_ascii=False).encode()).hexdigest()[:16]
    picture, note = keep / f"{name}.png", keep / f"{name}.json"
    if picture.exists() and note.exists(): return {**json.loads(note.read_text(encoding="utf-8")), "image": str(picture)}
    if not public(url): return f"웹 캡처를 못 찾음: 열 수 있는 공개 주소가 아니에요 ({url[:80]})"
    chrome = os.environ.get("CHROME_PATH")
    browser = pw.chromium.launch(headless=True, **({"executable_path": chrome} if chrome else {"channel": "chrome"}))
    try:
        page = browser.new_page(viewport={"width": WIDE, "height": 1000}, device_scale_factor=2, locale="ko-KR")
        page.route("**/*", lambda route: route.continue_() if route.request.url.startswith(("data:", "blob:")) or public(route.request.url) else route.abort())
        try:
            answer = page.goto(url, wait_until="domcontentloaded", timeout=30000)
            try: page.wait_for_load_state("networkidle", timeout=6000)
            except Exception: pass
        except Exception as error: return f"웹 캡처를 못 찾음: 페이지가 열리지 않아요 ({url[:80]}: {str(error).splitlines()[0][:80]})"
        if answer and answer.status >= 400: return f"웹 캡처를 못 찾음: 페이지가 {answer.status}로 막혀 있어요 ({url[:80]})"
        page.evaluate(HIDE); page.evaluate("() => document.fonts.ready.then(() => 1)")
        places = [(f, page.evaluate(FIND, f["text"])) for f in find]
        lost = [f["text"] for f, p in places if not p]
        if lost: return f"웹 캡처를 못 찾음: 「{'」 · 「'.join(lost)}」라는 글이 그 페이지에 없어요 ({url[:80]})"
        first = places[0][1]; x = max(0, first["left"] - 28)   # from the left edge of its paragraph, wide enough to reach the words
        wide = min(880, max(780 if shape[0] >= 1300 else 600 if shape[0] >= 1000 else 520, first["x"] + first["w"] + 30 - x)); tall = wide * shape[1] / shape[0]; x = min(x, WIDE - wide)
        if first["x"] + first["w"] > x + wide - 20: x = min(WIDE - wide, first["x"] + first["w"] + 40 - wide)
        top = max(0, first["y"] + first["h"] / 2 - tall * 0.42)
        page.screenshot(path=str(picture), full_page=True, clip={"x": 0, "y": top, "width": WIDE, "height": tall + 4})
        made = {"crop": {"x": x * 2, "y": 0, "w": wide * 2, "iw": WIDE * 2}, "anchors": [{"id": f["id"], "x": p["x"] * 2, "y": (p["y"] - top) * 2, "w": p["w"] * 2, "h": p["h"] * 2} for f, p in places]}
        note.write_text(json.dumps(made), encoding="utf-8")
        return {**made, "image": str(picture)}
    # one page that cannot be looked through or pictured (too long, gone while it was read) costs its scene, never the video
    except Exception as error: return f"웹 캡처를 못 찾음: 페이지를 찍지 못했어요 ({url[:80]}: {str(error).splitlines()[0][:80]})"
    finally: browser.close()


if __name__ == "__main__":
    assert not public("http://example.com") and not public("https://127.0.0.1/") and not public("https://localhost/") and not public("https://192.168.0.1/") and not public("file:///etc/hosts") and not public("https://example.com:8443/")
    print("ok")
