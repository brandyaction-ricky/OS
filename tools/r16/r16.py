# -*- coding: utf-8 -*-
"""풀링 r16 HTML 엔진 (2026-12-21) on a render PC: the OS's voice in, the engine's plan input out, then its
sheets and its video. The engine itself is not in git (fonts · sounds · media): R16_ENGINE is its folder, with its own python
(R16_PYTHON, else <engine>/.venv/bin/python3), node with playwright, ffmpeg and Chrome (PW_EXE).
Changes to it are kept as patches in tools/r16/engine/, put on a copy of the folder.

  python3 r16.py prepare <work> <view|info> <out.json> [news.json]   원고 + OS voice → episode <work>/r16, plan input + the engine's rules
  python3 r16.py sheets  <work> <plan.json> <dir>        the plan drawn and checked: one still per scene, twelve to a sheet
  python3 r16.py video   <work> <plan.json> <out.mp4>    the mp4 (the engine draws it only when every check passes)

<work> is the run's clone: voice/os_voice/{script.md,voice.wav} and voice/os_myin/words.json from the OS voice stage.
sheets and video leave <out>.qa.json {lines} with what the engine's checks caught. Exit 3: the voice does not match the 원고.
The plan's background videos are the B-roll warehouse's (scene `broll` = a clip id, `broll_clips` = where each sits in BROLL_ROOT, added by
the OS): each piece is cut into the episode at 30 pictures a second and its scene's length, and becomes the scene's `video`. Exit 4: a picture the plan asks for (`need`) is not there.
A vtext whose letters cover a face in its clip is drawn without the clip (said in the lines). Exit 5: the engine's checks caught something
else, so it made no video.
news.json (최신정보형): {script: the whole 원고, clips: [{n, url, start, end, label}]} — each clip's part is taken from its address
(tools/news/splice.py, as the 기본 화면 does) into the episode before it is timed. Exit 40+n: clip n could not be taken.
Each [글 n]'s 원문 is taken as a picture from the page its 「> 출처:」 line names (source_shot.js; a PDF: source_pdf.js, macOS's own PDFKit).
"""
import array, hashlib, html, ipaddress, json, os, re, shutil, socket, subprocess, sys, wave
from concurrent.futures import ThreadPoolExecutor
from difflib import SequenceMatcher
from urllib.parse import urlsplit

HERE = os.path.dirname(os.path.abspath(__file__))
ENGINE = os.environ.get("R16_ENGINE", "")
RULES = ["plan_prompt.md", "장면_설계_규칙.md", "plan_examples.json", "free_prompt.md"]
norm = lambda s: re.sub(r"[^0-9A-Za-z가-힣]", "", s).lower()
TAIL = 0.35       # a sentence sounds on past its last word's aligned end: looked for this far, until it is quieter than QUIET
QUIET = 32768 * 10 ** (-50 / 20)
EDGE = 0.4        # the engine's own margin (timeline.py EDGE): the sound around a paragraph that its pauses are counted from
# 최신정보형 (직원 QA 2026-12-30): shorter pauses between sentences, paragraphs and after a 쪽지 (after a 원문 the engine's own 3.4 s stays), no thuds
# and no logo sound; ink_min: the 쪽지 words no longer stand at the upper left (put_plan), so less of the video has handwriting.
INFO = {"pgap": 0.15, "sgap_max": 0.45, "edge": 0.2, "note_lead": 0.3, "sfx_ban": ["impact_soft", "land_soft", "thud_soft", "sting_logo"], "ink_min": 0.05}
MUSIC_UNDER = 23   # how far the music lies under the voice (LU) when the video says nothing (대표 2026-12-31; it was 20): the plan's music_under
PAPER = 28        # the empty edge around a 원문 capture
MIN_MATCH = 0.6   # share of a sentence's letters found in the voice; below it the 원고 and the voice differ


def voice_items(structure, words):
    """Each engine sentence (pNsM) with the OS words its letters line up with (difflib: the words may be the 원고's spelling or as
    heard — 「초환이」 for 초안이). Returns [(sentence, words)] in order; ValueError names the first sentence that does not line up."""
    sents = [s for b in structure["blocks"] if b["type"] == "par" for s in b["sents"]]
    owner = [i for i, w in enumerate(words) for _ in norm(w[2])]          # word index of each voice letter
    script = "".join(norm(s["text"]) for s in sents)
    at = {}                                                             # script letter → voice letter
    for a, b, n in SequenceMatcher(None, script, "".join(norm(w[2]) for w in words), autojunk=False).get_matching_blocks():
        at.update((a + k, b + k) for k in range(n))
    out, pos, last = [], 0, 0
    for s in sents:
        span = range(pos, pos + len(norm(s["text"]))); pos = span.stop
        hit = [owner[at[k]] for k in span if k in at]
        if not span or len(hit) < MIN_MATCH * len(span) or hit[0] < last:
            raise ValueError(f"{s['id']}: 목소리가 원고 문장과 맞지 않습니다 — 「{s['text'][:40]}」")
        out.append((s, words[hit[0]:hit[-1] + 1])); last = hit[-1]
    return out


def sound_end(voice, end, until):
    """Where the sound of a sentence whose last word ends at `end` has died away, never into the next one (`until`)."""
    rate, last = voice.getframerate(), min(end + TAIL, until - 0.04)
    while end + 0.01 <= last:
        voice.setpos(int(end * rate))
        x = array.array("h", voice.readframes(int(rate * 0.01)))
        if not x or (sum(v * v for v in x) / len(x)) ** 0.5 < QUIET: break
        end += 0.01
    return end


def chapter_voice(structure, words, wav, voice_dir):
    """voice.json with one sound file per paragraph, cut from the OS voice inside its chapter: a paragraph keeps the voice's own gaps, between
    chapters the engine puts its paragraph gap (the OS voice's 1.25 s section pause is its 「말 끊김」, 2026-12-21 시험). A sentence's `end` is
    where its sound ends, `said` where its last word does: the engine cuts and pauses by the first, spreads the subtitles over the second."""
    of = {s["id"]: (b.get("chapter", ""), n) for n, b in enumerate(structure["blocks"]) if b["type"] == "par" for s in b["sents"]}
    rows, items = voice_items(structure, words), []
    with wave.open(wav) as voice:
        ends = {s["id"]: sound_end(voice, ws[-1][1], after) for (s, ws), after in zip(rows, [ws[0][0] for _, ws in rows[1:]] + [voice.getnframes() / voice.getframerate()])}
    for n in dict.fromkeys(of[s["id"]][1] for s, _ in rows):
        group = [(s, ws) for s, ws in rows if of[s["id"]][1] == n]
        chapter = [(s, ws) for s, ws in rows if of[s["id"]][0] == of[group[0][0]["id"]][0]]
        a = max(0.0, chapter[0][1][0][0] - 0.05, group[0][1][0][0] - EDGE)
        b = min(max(chapter[-1][1][-1][1] + 0.15, ends[chapter[-1][0]["id"]]), group[-1][1][-1][1] + EDGE)
        name = f"par{n:03d}.wav"
        subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-ss", f"{a:.3f}", "-to", f"{b:.3f}", "-i", wav, "-c:a", "pcm_s16le", os.path.join(voice_dir, name)], check=True)
        items += [{"id": s["id"], "text": s["text"], "file": name, "start": round(ws[0][0] - a, 3), "end": round(ends[s["id"]] - a, 3),
                   "said": round(ws[-1][1] - a, 3), "words": [[w[2], round(w[0] - a, 3)] for w in ws]} for s, ws in group]
    return {"version": 1, "source": "brandy-os", "tempo": 1.0, "items": items}


def cut_voice(work, ep):
    structure = json.load(open(os.path.join(ep, "structure.json"), encoding="utf-8"))
    words = json.load(open(os.path.join(work, "voice", "os_myin", "words.json"), encoding="utf-8"))
    try: voice = chapter_voice(structure, words, os.path.join(work, "voice", "os_voice", "voice.wav"), os.path.join(ep, "voice"))
    except ValueError as e: print(e, file=sys.stderr); sys.exit(3)
    json.dump(voice, open(os.path.join(ep, "voice", "voice.json"), "w", encoding="utf-8"), ensure_ascii=False)


def cut_before(ep):
    """An episode whose voice was cut before 2026-12-30: its sentences say only where their last word ends."""
    return any("said" not in it for it in json.load(open(os.path.join(ep, "voice", "voice.json"), encoding="utf-8"))["items"])


def browser_env():
    """The render PCs' Chrome (CHROME_PATH) as the engine's browser, unless PW_EXE names one; its playwright for the scripts it copies
    into an episode outside its folder (build/render.js)."""
    return {**os.environ, "NODE_PATH": os.path.join(ENGINE, "node_modules"),
            **({"PW_EXE": os.environ["CHROME_PATH"]} if os.environ.get("CHROME_PATH") and not os.environ.get("PW_EXE") else {})}


def tool(name, *args):
    py = os.environ.get("R16_PYTHON") or os.path.join(ENGINE, ".venv", "bin", "python3")
    return subprocess.run([py, "-X", "utf8", os.path.join(ENGINE, "tools", name), *args], cwd=ENGINE, env=browser_env()).returncode


def engine(ep, *steps): return tool("run.py", ep, *steps)


def caught(ep):
    """What the engine's checks caught: check.json bad rows and the screen check's (look.json)."""
    return [" ".join(str(x) for x in row) if isinstance(row, list) else str(row) for row in bad_rows(ep, "check.json")] + \
        [f"{int(r['t'] // 60)}:{r['t'] % 60:04.1f} 「{p['text']}」 {LOOK_WORDS.get(p['kind'], p['kind'])}" for r in bad_rows(ep, "look", "look.json") for p in r["probs"]]


def store_songs(work):
    """음악 창고 (대표 2026-12-24): the songs the OS picked for this video (<work>/music/songs.json) as the engine's own 음악목록.json, in the only
    folder it looks in. No song of the engine's or this PC's own plays (직원 QA 2026-12-30: four old songs came in unasked where the store had
    none): a part with no song keeps the one before it, a video with none has no music, and music() says so. Returns the list's text."""
    try: got = json.load(open(os.path.join(work, "music", "songs.json"), encoding="utf-8"))["songs"]
    except (OSError, ValueError): got = []
    text = json.dumps([{"file": s["file"], "role": s["role"], "start": s["start"], "len": s["seconds"], "src": "list",
                        "note": " · ".join(filter(None, [s["title"], s["artist"], s["source"]]))} for s in got], ensure_ascii=False)
    folder = os.path.join(work, "music", "r16")
    os.makedirs(folder, exist_ok=True)
    open(os.path.join(folder, "음악목록.json"), "w", encoding="utf-8").write(text)
    os.environ["MUSIC_DIRS"] = folder
    return text


def new_songs(ep, text):
    """Whether the episode was timed with other songs than these (the engine lays the music in its timeline). put_plan keeps the list once
    the timeline is made; without one the songs under it are not known to be the store's."""
    try: return open(os.path.join(ep, "build", "store_songs.json"), encoding="utf-8").read() != text
    except OSError: return True


def music(ep):
    """What plays under this video, told to the PD (lib/r16-plan.ts r16Notes): each song, where it plays and its terms as the song folder's
    음악목록.json has them. The engine makes the video without a word when it finds no song (2026-12-23)."""
    try: table = open(os.path.join(ep, "build", "음악_배치표.md"), encoding="utf-8").read()
    except OSError: table = ""
    known = {}
    for d in filter(None, os.environ.get("MUSIC_DIRS", "").split(os.pathsep)):
        try: known.update({os.path.basename(r["file"]): r.get("note", "") for r in json.load(open(os.path.join(d, "음악목록.json"), encoding="utf-8"))})
        except (OSError, ValueError): pass
    rows = re.findall(r"^\|[^|]*\| (\d+:\d\d)[.\d]*~(\d+:\d\d)[.\d]* \|[^|]*\| \w+ · ([^|]+\.(?:mp3|wav)) \|", table, re.M)
    return [f"배경음악 {a}~{b} {known.get(f) or f + ' · 출처 기록 없음'}" for a, b, f in rows] or \
        ["배경음악이 없어요. 음악 창고에서 이 채널 · 형식 칸에 고른 곡이 없어 목소리와 효과음만 들어가요. 곡을 고르고 다시 만들면 들어가요"]


LOOK_WORDS = {"얼굴 가림": "글자가 얼굴을 가려요", "대비": "글자가 배경에 묻혀 잘 안 보여요", "칸 넘침": "글자가 칸을 넘쳐요", "화면 밖": "글자가 화면 밖으로 나가요"}


def bad_rows(ep, *name):
    try: return json.load(open(os.path.join(ep, "build", *name), encoding="utf-8")).get("bad", [])
    except (OSError, ValueError): return []


def engine_markup(md):
    """The OS 원고 as the engine reads it: the editor saves 「\\[클립 1]」 · 「\\>」 (unescaped as news-format.ts plain() does), the
    engine wants 「**[클립 1]**」 for [낭독] · [클립 n] · [글 n] · [쪽지]."""
    out = []
    for line in md.replace("\r", "").split("\n"):
        s = re.sub(r"\\([\\`*_{}\[\]()#+\-.!>|])", r"\1", line.strip())
        if re.match(r"^(원문|자막|화면 번역|출처)\s*[:：]", s): s = "> " + s   # its 「>」 lost in pasting (news-format.ts plain())
        m = re.match(r"^\[(낭독|클립\s*\d+|글\s*\d+|쪽지)\]\s*(.*)$", s)
        out.append(f"**[{m.group(1)}]** {m.group(2)}".rstrip() if m else s)
    return "\n".join(out) + "\n"


def take_clips(ep, structure, clips):
    """assets.json clips (as the engine's clips.py attach leaves them) from 클립 준비: the part only, the speaker's name from the 원고's
    [클립 n] head, and the screen's source mark from its 자료 표 — or 클립 준비's label where the table has none."""
    sys.path.insert(0, os.path.join(HERE, "..", "news"))
    from splice import probe, take_clip
    src = os.path.join(ep, "media", "src")
    os.makedirs(src, exist_ok=True)
    assets, sources = json.load(open(os.path.join(ep, "assets.json"), encoding="utf-8")), structure.setdefault("sources", {})
    for b in (b for b in structure["blocks"] if b["type"] == "clip"):
        item = next((c for c in clips if f"c{c['n']}" == b["id"]), None)
        # half a second more than the part: the engine grabs the clip's last picture at exactly its length (12-21 시험)
        got = take_clip(dict(item, end=item["end"] + 0.5), src) if item else None
        if not got: print(f"r16: 클립 {b['id'][1:]}번을 받지 못했습니다", file=sys.stderr); sys.exit(40 + int(b["id"][1:]))
        assets.setdefault("clips", {})[b["id"]] = {"src": got, "ss": 0, "d": round(min(probe(got)["dur"] - 0.3, item["end"] - item["start"]), 2),
                                                   "name": b.get("name") or "", "role": ""}   # 최신정보형 heads are 매체 · 날짜 · 길이 (no speaker): the designer names them from the 원고
        if not (sources.get(b["id"]) or {}).get("tag"): sources.setdefault(b["id"], {})["tag"] = item["label"]
    json.dump(assets, open(os.path.join(ep, "assets.json"), "w", encoding="utf-8"), ensure_ascii=False)
    json.dump(structure, open(os.path.join(ep, "structure.json"), "w", encoding="utf-8"), ensure_ascii=False)


def source_urls(script):
    """{g<n>: address} from the 「> 출처:」 line under each [글 n] of the 원고 (engine_markup's lines; the editor writes an address as a link)."""
    at, out = None, {}
    for line in script.split("\n"):
        head = re.match(r"\*\*\[(글)?\s*(\d*)", line)
        if head or re.match(r"#|//", line): at = f"g{head.group(2)}" if head and head.group(1) else None
        url = re.search(r"\]\((https?://\S+)\)|(https?://[^\s\])]+)", line) if at and re.match(r">\s*출처", line) else None
        if url: out.setdefault(at, html.unescape(url.group(1) or url.group(2)))
    return out


def public(url):
    """An address on the open internet: the picture goes into a video, so nothing of this PC's own network is opened."""
    try: return all(ipaddress.ip_address(row[4][0]).is_global for row in socket.getaddrinfo(urlsplit(url).hostname, None))
    except (OSError, ValueError): return False


def quote_parts(orig):
    """A 원문 line as the pieces that stand together on the page: 「An assistant ... explained」 leaves words out in between."""
    parts = [p.strip() for p in re.split(r"\.{3}|…", orig)]
    return [p for p in parts if len(norm(p)) >= 12] or [orig]


def crop_box(rows, marks):
    """The part of a page to show, in its own pixels: the marked lines with up to two lines of their paragraph before and after, no line cut in
    half. rows · marks: [x, y, w, h] of the text around and of the 원문 in it."""
    lines = []
    for x, y, w, h in sorted([*rows, *marks], key=lambda r: r[1] + r[3] / 2):
        if lines and y + h / 2 < lines[-1][3]: lines[-1] = [min(lines[-1][0], x), min(lines[-1][1], y), max(lines[-1][2], x + w), max(lines[-1][3], y + h)]
        else: lines.append([x, y, x + w, y + h])
    top, bottom, near = min(m[1] for m in marks), max(m[1] + m[3] for m in marks), max(m[3] for m in marks) * 0.9
    on = [i for i, line in enumerate(lines) if line[3] > top + 1 and line[1] < bottom - 1]
    first, last = on[0], on[-1]
    while first > max(0, on[0] - 2) and lines[first][1] - lines[first - 1][3] < near: first -= 1
    while last < min(len(lines) - 1, on[-1] + 2) and lines[last + 1][1] - lines[last][3] < near: last += 1
    kept = lines[first:last + 1]
    y0 = max(kept[0][1] - 4, lines[first - 1][3] if first else 0)
    y1 = min(kept[-1][3] + 4, lines[last + 1][1] if last + 1 < len(lines) else float("inf"))
    return [min(q[0] for q in kept), y0, max(q[2] for q in kept), y1]


def take_sources(ep, structure, script):
    """The 원문 of each [글 n] as the engine's captures (cap/caps.json, assets.docs): the lines on the page itself, underlined — g1a, and g1b when
    the 원고 quotes two places far apart. What could not be taken is kept for the PD (cap/miss.json) and stays a scene of words."""
    from PIL import Image
    folder, urls, jobs, miss, caps = os.path.join(ep, "cap"), source_urls(script), [], [], {}
    shutil.rmtree(folder, ignore_errors=True); os.makedirs(folder)
    for b in (b for b in structure["blocks"] if b["type"] == "doc"):
        url, quotes = urls.get(b["id"]), [quote_parts(q) for q in b.get("orig") or []]
        if not url or not quotes: miss.append(f"글 {b['id'][1:]}: 원고에 {'원문' if url else '출처 주소'}가 없어요")
        elif not public(url): miss.append(f"글 {b['id'][1:]}: 출처 주소를 열 수 없어요")
        else: jobs.append({"key": b["id"], "url": url, "quotes": quotes})
    if jobs:
        json.dump(jobs, open(os.path.join(folder, "jobs.json"), "w", encoding="utf-8"), ensure_ascii=False)
        try: subprocess.run(["node", os.path.join(HERE, "source_shot.js"), folder], env=browser_env(), timeout=90 * len(jobs) + 60)
        except subprocess.TimeoutExpired: pass
    for job in jobs:
        n = job["key"][1:]
        try: got = json.load(open(os.path.join(folder, job["key"] + ".json"), encoding="utf-8"))
        except (OSError, ValueError): got = {"error": "페이지를 열지 못했어요"}
        if got.get("pdf"):
            said = subprocess.run(["osascript", "-l", "JavaScript", os.path.join(HERE, "source_pdf.js"), folder, job["key"]], capture_output=True, text=True)
            try: got = json.loads(said.stdout)
            except ValueError: got = {"error": "PDF를 읽지 못했어요"}
        for word, shot in zip("ab", got.get("shots", [])):
            page = Image.open(os.path.join(folder, shot["img"])).convert("RGB")
            k, name = shot["scale"], f"{job['key']}{word}"
            x0, y0, x1, y1 = crop_box(shot["rows"], shot["marks"])
            cut = page.crop((round(x0 * k), round(y0 * k), min(page.width, round(x1 * k)), min(page.height, round(y1 * k))))
            paper = Image.new("RGB", (cut.width + 2 * PAPER * k, cut.height + 2 * PAPER * k), cut.getpixel((0, 0)))
            paper.paste(cut, (PAPER * k, PAPER * k)); paper.save(os.path.join(folder, name + ".png"))
            # the engine lays a picture by the size said here: every 원문 as wide as its own examples, a tall one as high as the screen takes
            z = min(816 * k / paper.width, 540 * k / paper.height)
            caps[name] = {"img": name + ".png", "w": round(paper.width / k * z, 1), "h": round(paper.height / k * z, 1), "url": job["url"], "q": shot["q"], "auto": True,
                          "lines": [{"x": round((m[0] - x0 + PAPER) * z, 1), "y": round((m[1] - y0 + PAPER) * z, 1), "w": round(m[2] * z, 1), "h": round(m[3] * z, 1)} for m in shot["marks"]]}
        if got.get("error") or not got.get("shots"): miss.append(f"글 {n}: {got.get('error') or '원문을 찾지 못했어요'}")
        elif got.get("missing"): miss.append(f"글 {n}: 원문 {len(job['quotes'])}줄 가운데 {got['missing']}줄은 그 페이지에 없어요")
        elif len(got["shots"]) > 2: miss.append(f"글 {n}: 원문이 {len(got['shots'])}곳에 떨어져 있어 앞의 두 곳만 넣었어요")
    json.dump(miss, open(os.path.join(folder, "miss.json"), "w", encoding="utf-8"), ensure_ascii=False)
    if not caps: return
    json.dump(caps, open(os.path.join(folder, "caps.json"), "w", encoding="utf-8"), ensure_ascii=False)
    path = os.path.join(ep, "assets.json")
    assets = json.load(open(path, encoding="utf-8"))
    json.dump({**assets, "docs": os.path.join(folder, "caps.json")}, open(path, "w", encoding="utf-8"), ensure_ascii=False)


def source_notes(ep):
    """The [글] with no picture of its 원문, told to the PD (lib/r16-plan.ts r16Notes: said, not counted as something to fix)."""
    try: return [f"원문 캡처 {line}. 그 대목은 글 화면으로 나와요" for line in json.load(open(os.path.join(ep, "cap", "miss.json"), encoding="utf-8"))]
    except (OSError, ValueError): return []


def take_dropped(work, ep):
    """A 최신정보형 video drawn again after it was finished: its parts were deleted then (대표 2026-12-24), so they are taken once more."""
    clips = json.load(open(os.path.join(ep, "assets.json"), encoding="utf-8")).get("clips") or {}
    if all(os.path.exists(c["src"]) for c in clips.values()): return False
    take_clips(ep, json.load(open(os.path.join(ep, "structure.json"), encoding="utf-8")), json.load(open(os.path.join(work, "r16-news.json"), encoding="utf-8"))["clips"])
    return True


def prepare(work, fmt, out, news_file=""):
    ep = os.path.join(work, "r16")
    os.makedirs(os.path.join(ep, "voice"), exist_ok=True)
    news = json.load(open(news_file, encoding="utf-8")) if news_file else None
    if news: open(os.path.join(ep, "원고.md"), "w", encoding="utf-8").write(engine_markup(news["script"]))
    else: shutil.copyfile(os.path.join(work, "voice", "os_voice", "script.md"), os.path.join(ep, "원고.md"))
    json.dump({"vtone": "bw", "format": fmt, **(INFO if news else {})}, open(os.path.join(ep, "assets.json"), "w", encoding="utf-8"))
    if engine(ep, "parse"): sys.exit("r16: 원고 읽기에서 멈춤")
    structure = json.load(open(os.path.join(ep, "structure.json"), encoding="utf-8"))
    if news:
        take_clips(ep, structure, news["clips"])
        take_sources(ep, structure, engine_markup(news["script"]))
    cut_voice(work, ep)
    store_songs(work)
    plan = os.path.join(ep, "build", "plan.json")
    if os.path.exists(plan): os.remove(plan)            # the plan step writes plan_input only when there is no plan yet
    if engine(ep, "voice", "time") or engine(ep, "plan"): sys.exit("r16: 시각표에서 멈춤")
    rules = {name: open(os.path.join(ENGINE, "rules", name), encoding="utf-8").read() for name in RULES}
    json.dump({"input": json.load(open(os.path.join(ep, "build", "plan_input.json"), encoding="utf-8")), "rules": rules},
              open(out, "w", encoding="utf-8"), ensure_ascii=False, separators=(",", ":"))


def place_broll(plan, cut, without=()):
    """The plan with every scene's warehouse clip as its video, and the engine's stock rows for them. cut(id, clip) returns the file, or
    None when it could not be taken (the scene keeps its need and the caller says so). without: scenes drawn without their clip."""
    clips, stock = plan.pop("broll_clips", None) or {}, {}
    for s in plan["scenes"]:
        if s["id"] in without:
            for k in ("broll", "need", "need_q"): s.pop(k, None)
        cid = s.get("broll")
        file = cut(cid, clips[cid]) if cid in clips else None
        if not file: continue
        key = "br_" + cid.replace("-", "_")
        stock[key] = {"key": key, "file": file, "broll": cid}
        s["video"] = key
        for k in ("need", "need_q", "img"): s.pop(k, None)
    for s in plan["scenes"]: small_line(s)
    return plan, list(stock.values())


def small_line(s):
    """vtext's small line above (eb) is [when, words] over a video, words alone on the plain page (tpl.js T.vtext → T.say): the other shape
    puts the anchor on screen (「p1s9,제가…」). A clip left out changes the page after the plan was written, so it is set here."""
    eb = s.get("eb")
    if s.get("type") != "vtext" or not eb: return
    if s.get("video") and isinstance(eb, str): s["eb"] = [s["from"], eb]
    elif not s.get("video") and isinstance(eb, list): s["eb"] = str(eb[-1])


def empty_pictures(plan):
    """Scenes still waiting for a picture: the engine draws no video while one is left (its check 「필요한 그림 남음」)."""
    return [s["id"] for s in plan["scenes"] if s.get("broll") and not s.get("video") or s.get("need") and not (s.get("img") or s.get("video") or s.get("still"))]


# templates whose words the engine draws as they are (tpl.js: esc only): there 「[[업]]」 would show its brackets
PLAIN = {"clip", "split", "twocol", "move", "today", "group", "photo"}


def unmark(x):
    if isinstance(x, str): return re.sub(r"\[\[([^\]@]+)(?:@[^\]]+)?\]\]", r"\1", x)
    return [unmark(v) for v in x] if isinstance(x, list) else {k: unmark(v) for k, v in x.items()} if isinstance(x, dict) else x


def timeline(ep):
    tl = open(os.path.join(ep, "build", "timeline.js"), encoding="utf-8").read()
    return json.loads(tl[tl.index("{"):tl.rindex("}") + 1])


def moment(tl, at):
    """Seconds of an anchor (p3s1 · p3s1$ · p3s1@1 · p3s1:낱말#2 · p3s1*0.5 · +0.3 · END), as the engine's R(); None when it is not in the timeline."""
    marks = tl["iv"]["marks"]
    if at == "END": return tl["iv"]["dur"]
    m = re.match(r"^([a-z0-9@$]+)(?::([^+\-#*]+)(?:#(\d))?)?(?:\*([\d.]+))?((?:[+-][\d.]+)*)$", str(at), re.I)
    if not m or m.group(1) not in marks: return None
    t = marks[m.group(1)]
    if m.group(2):
        said = [w[1] for w in tl["words"].get(m.group(1), []) if m.group(2) in w[0]]
        if len(said) < int(m.group(3) or 1): return None
        t = said[int(m.group(3) or 1) - 1]
    if m.group(4): t += (marks.get(m.group(1) + "$", t) - t) * float(m.group(4))
    return t + sum(float(x) for x in re.findall(r"[+-][\d.]+", m.group(5)))


def motion(rate, frames, kept, seconds, need):
    """The filter that makes a clip `need` seconds of 30 pictures a second (the mp4's rate). A 24·25 fps clip shown at 30 repeats a picture
    five or six times a second, one already padded to 30 the same (kept < frames: pictures left without the repeats), and one shorter than its
    scene stood still at the end: those are drawn in between, slowed to the scene's length. The rest only drop to 30."""
    if rate >= 29 and need <= seconds + 0.03 and kept >= frames * 0.95: return "fps=30"
    slow = max(1.0, (need + 0.2) / seconds)   # the in-between pictures stop a little before the clip's end
    return f"mpdecimate=max=1,setpts={slow:.4f}*PTS,minterpolate=fps=30:mi_mode=mci:mc_mode=obmc:me_mode=bilat:me=epzs:scd=none"


def cut_clip(folder, cid, clip, need):
    """The warehouse clip cut for a scene of `need` seconds, with its length in the name: an episode drawn before keeps no old cut."""
    out = os.path.join(folder, f"br_{cid.replace('-', '_')}_{round(need * 30)}.mp4")
    if os.path.exists(out): return out
    os.makedirs(folder, exist_ok=True)
    src = ["-ss", str(clip["start"]), "-t", f"{clip['end'] - clip['start']:.3f}", "-i", os.path.join(os.environ.get("BROLL_ROOT", ""), clip["file"])]
    counts = [subprocess.run(["ffmpeg", "-nostats", "-progress", "-", "-v", "error", *src, "-an", "-vf", "scale=640:-2" + extra, "-fps_mode", "passthrough", "-f", "null", os.devnull],
                             capture_output=True, text=True).stdout for extra in ("", ",mpdecimate=max=1")]
    try:
        frames, kept = (int(re.findall(r"^frame=\s*(\d+)", c, re.M)[-1]) for c in counts)
        seconds = clip["end"] - clip["start"]
        ok = not subprocess.run(["ffmpeg", "-y", "-v", "error", *src, "-an", "-vf", "scale=1920:1080:force_original_aspect_ratio=increase:flags=lanczos,crop=1920:1080,setsar=1," +
                                 motion(frames / seconds, frames, kept, seconds, need), "-c:v", "libx264", "-preset", "veryfast", "-crf", "18", "-pix_fmt", "yuv420p",
                                 "-g", "15", "-movflags", "+faststart", out + ".part.mp4"]).returncode
    except IndexError: ok = False   # nothing decoded: the file is not there or not a video
    if not ok: print(f"r16: 창고 클립 {cid}을 자르지 못했습니다", file=sys.stderr); return None
    os.replace(out + ".part.mp4", out)
    return out


REPORT_SRC, REPORT_NOTE = "마이인 보고서 견본", "가상 인물 마이니의 견본"
END_SECONDS = 9.0   # YouTube's end screen is 5–20 s; one scene of 9.5 s or more stops the engine
END_WORDS = ["이어서 보면 좋은 이야기", "다음 영상", "내 강점이 궁금하다면", "마이인 진단"]


def report_sheet(ep):
    """키콘텐츠: the five cards of the public report sample on one sheet of 1920×1080 (the engine cuts its papers out of that size; the file is
    twice as fine), taken once per episode. Returns [{card, head}] as [x, y, w, h] each, None when the page could not be taken."""
    folder = os.path.join(ep, "report")
    kept = os.path.join(folder, "boxes.json")
    if not os.path.exists(kept):
        from PIL import Image
        os.makedirs(folder, exist_ok=True)
        if subprocess.run(["node", os.path.join(HERE, "report_shot.js"), folder], env=browser_env()).returncode: return None
        sheet, boxes = Image.new("RGB", (3840, 2160), "white"), []
        for i, (hx, hy, hw, hh) in enumerate(json.load(open(os.path.join(folder, "heads.json")))):
            card = Image.open(os.path.join(folder, f"step{i + 1}.png")).convert("RGB")
            card = card.crop((0, 0, min(card.width, 1260), min(card.height, 1060)))
            card.paste("white", (0, 0, card.width, 6))   # the grey edge of the page behind it
            x, y = 640 * (i % 3), 540 * (i // 3)
            sheet.paste(card, (2 * x, 2 * y))
            boxes.append({"card": [x, y, card.width // 2, card.height // 2], "head": [x + hx, y + hy, hw, hh]})
        sheet.save(os.path.join(folder, "myin_report.png"))
        json.dump(boxes, open(kept, "w"))
    return json.load(open(kept))


def report_papers(rows, boxes):
    """[[when, card 1–5, underline its name]] → the article template's papers, side by side in the order they are said and as large as fits."""
    cards = [boxes[n - 1] for _, n, *_ in rows]
    s = min(1.5, (1852 - 124 * len(cards)) / sum(b["card"][2] for b in cards), 600 / max(b["card"][3] for b in cards))
    left = (1920 - sum(b["card"][2] * s + 52 for b in cards) - 72 * (len(cards) - 1)) / 2
    top = 470 - (max(b["card"][3] for b in cards) * s + 44) / 2
    docs = []
    for (at, _, *mark), b in zip(rows, cards):
        docs.append({"img": "media/myin_report.png", "c": b["card"], "s": round(s, 3), "at": at, "x": round(left), "y": round(top),
                     **({"mk": [[*b["head"], at + "+0.6"]]} if mark and mark[0] else {})})
        left += b["card"][2] * s + 124   # its paper edge 52, a gap of 72: the slow zoom brings them closer
    return docs


def end_slots(scene):
    """The last scene of a 키콘텐츠: where the next video (large) and the 진단 카드 (small) go in Studio, in the engine's own parts."""
    title, video, ask, link = END_WORDS
    html = (f'<div class="fp-t2 a" data-at="end" style="left:160px;top:130px;width:1600px">{title}</div>'
            f'<div class="fp-box a" data-at="end" style="left:160px;top:260px;width:1080px;height:608px"><div>{video}</div></div>'
            f'<div class="fp-t3 a" data-at="end+0.4" style="left:1340px;top:330px;width:460px">{ask}</div>'
            f'<div class="fp-box sel a" data-at="end+0.4" style="left:1340px;top:410px;width:400px;height:400px"><div>{link}</div></div>')
    return {"id": scene["id"], "type": "free", "from": "end", "to": "END", "bg": "light", "srole": "마무리", "html": html, "fallback": {"type": "end"}}


def key_screens(ep, plan, seconds):
    """키콘텐츠 (대표 2026-12-29): the scenes the OS marks for it — `report` becomes the report sample's cards, the end scene the two places
    of the end screen (outside the 10% of 자유 장면 the engine allows a video of `seconds`). Returns what assets.json needs for them; {} for
    any other video."""
    if not plan.get("key"): return {}
    asks = [s for s in plan["scenes"] if s.get("report")]
    boxes = report_sheet(ep) if asks else None
    for s in asks:
        if boxes: s.update(docs=report_papers(s.pop("report"), boxes), src=REPORT_SRC, chapnote=[s["from"], REPORT_NOTE, 100, 56, 64])
        else: s["need"] = "마이인 보고서 견본"   # empty_pictures: no video is drawn without it
    if not plan["scenes"][-1].get("insert"): plan["scenes"][-1] = end_slots(plan["scenes"][-1])
    return {"endpad": END_SECONDS, "free_max": round(0.1 + END_SECONDS / seconds, 3), "screen_ok": [REPORT_SRC, REPORT_NOTE, *END_WORDS], **({"pics": [{"file": os.path.join(ep, "report", "myin_report.png")}]} if boxes else {})}


def lower_source(s, caps):
    """A scene's one 원문 capture in the middle of the space above the subtitles: the engine starts it at the top (110), and a two-line quote
    left the rest of the screen empty. A place the plan gives stays."""
    docs = s.get("docs") if s.get("type") == "article" else None
    if docs and len(docs) == 1 and docs[0].get("key") in caps and not docs[0].get("y"):
        docs[0]["y"] = max(110, round((900 - caps[docs[0]["key"]]["h"] * docs[0].get("s", 1.3) - 44) / 2))


def with_inserts(plan):
    """장면에 넣은 그림 · 영상 (scene.insert, a 1920×1080 file the worker made): the scene shows only that, with its own time and subtitles.
    Returns the engine's picture and video rows for them. `insert: true` tells its check the person chose this scene's picture
    (tools/r16/engine/2026-12-30-insert.patch); the handwriting share is the plan's, not the person's, so its floor goes."""
    pics, stock = [], []
    for i, s in enumerate(plan["scenes"]):
        file = s.get("insert")
        if not file: continue
        shown = {**{k: s[k] for k in ("id", "from", "to", "srole", "subs") if k in s}, "insert": True, "long_ok": True, "same_ok": "PD가 넣은 파일"}
        if file.endswith(".mp4"):
            key = "in_" + re.sub(r"[^a-z0-9]", "_", os.path.basename(file)[:-4].lower())
            stock.append({"key": key, "file": file}); shown.update(type="vtext", video=key)
        else: pics.append({"file": file}); shown.update(type="photo", img="media/" + os.path.basename(file))
        plan["scenes"][i] = shown
    return pics, stock


def put_plan(work, plan_file):
    ep, songs = os.path.join(work, "r16"), store_songs(work)
    plan = json.load(open(plan_file, encoding="utf-8"))
    put_pics, put_videos = with_inserts(plan)
    path, again = os.path.join(ep, "assets.json"), take_dropped(work, ep)
    assets = json.load(open(path, encoding="utf-8"))
    news = assets.get("format") == "info"
    own = plan.pop("own_music", None) or []   # 최신정보형: the clips that bring music of their own (「자체 음악 있음」), ours is silent under them
    for s in plan["scenes"] if news else (): s.pop("chapnote", None)   # the 쪽지 word at the upper left looked like a chapter title and slowed the video (직원 QA 2026-12-30)
    under = plan.pop("music_under", None) or MUSIC_UNDER
    out, clips, tl = left_out(plan, faces(ep)), plan.get("broll_clips") or {}, timeline(ep)
    for s in plan["scenes"] if news else (): lower_source(s, tl.get("docs") or {})
    need = {}
    for s in plan["scenes"]:
        a, b = moment(tl, s.get("from")), moment(tl, s.get("to"))
        if s.get("broll") in clips and s["id"] not in out: need[s["broll"]] = max(need.get(s["broll"], 0), b - a if a is not None and b is not None else 0)
    with ThreadPoolExecutor(4) as pool: files = dict(zip(need, pool.map(lambda cid: cut_clip(os.path.join(ep, "broll"), cid, clips[cid], need[cid]), need)))
    plan, stock = place_broll(plan, lambda cid, clip: files.get(cid), out)
    plan["scenes"] = [unmark(s) if s.get("type") in PLAIN else s for s in plan["scenes"]]
    key = key_screens(ep, plan, max(tl["iv"]["dur"], 60))
    json.dump(plan, open(os.path.join(ep, "build", "plan.json"), "w", encoding="utf-8"), ensure_ascii=False)
    now = {**assets, "stock": [s for s in assets.get("stock", []) if not s.get("broll") and not s["key"].startswith("in_")] + stock + put_videos, **(INFO if news else {}), **key, "music_under": under}
    own_pics = [p for p in assets.get("pics", []) if os.path.basename(os.path.dirname(p["file"])) not in ("inserts", "report")]
    if put_pics or "pics" in assets: now["pics"] = own_pics + key.get("pics", []) + put_pics
    if put_pics or put_videos: now["ink_min"] = 0
    elif not news and assets.get("ink_min") == 0: del now["ink_min"]   # taken out again
    if news: now["clips"] = {k: {**c, "own_music": int(k[1:]) in own} for k, c in assets.get("clips", {}).items()}
    changed, old = now != {"stock": [], **assets}, cut_before(ep)
    if changed: json.dump(now, open(path, "w", encoding="utf-8"), ensure_ascii=False)
    if old: cut_voice(work, ep)
    if changed or old or again or new_songs(ep, songs):
        if engine(ep, "voice", "time"): sys.exit("r16: 창고 클립이나 곡을 시각표에 넣다가 멈춤")   # the engine knows a clip by its timeline
        open(os.path.join(ep, "build", "store_songs.json"), "w", encoding="utf-8").write(songs)
    return ep, empty_pictures(plan)


def faces(ep):
    """{scene: clip} whose letters covered a face in the clip, kept with the episode so the sheets and both videos drop the same ones."""
    try: return json.load(open(os.path.join(ep, "broll", "faces.json"), encoding="utf-8"))
    except (OSError, ValueError): return {}


def left_out(plan, was):
    """The scenes still asking for the clip that covered a face; one that has another clip or template since has nothing left out."""
    return [s["id"] for s in plan["scenes"] if s.get("broll") and was.get(s["id"]) == s["broll"]]


def covered(plan, rows):
    """{scene: clip} for the screen check's rows (i = the scene's number) where a vtext's letters cover a face; without its clip a vtext is
    the same words on the plain page, while the framed templates need their picture."""
    hit = [plan["scenes"][r["i"]] for r in rows if any(p["kind"] == "얼굴 가림" for p in r["probs"])]
    return {s["id"]: s["broll"] for s in hit if s["type"] == "vtext" and s.get("broll")}


def draw(work, plan_file, ep, *steps):
    """The engine's steps, once more without the clips whose faces its letters covered; then its exit code and what to tell the PD."""
    look = os.path.join(ep, "build", "look", "look.json")
    if os.path.exists(look): os.remove(look)   # an older plan's
    code = engine(ep, *steps)
    found = covered(json.load(open(os.path.join(ep, "build", "plan.json"), encoding="utf-8")), bad_rows(ep, "look", "look.json"))
    if found:
        json.dump({**faces(ep), **found}, open(os.path.join(ep, "broll", "faces.json"), "w", encoding="utf-8"))
        put_plan(work, plan_file)
        code = engine(ep, *steps)
    return code, [f"{i}: 글자가 클립 속 얼굴을 가려서 배경 영상을 빼고 글만 보여요. 영상을 넣고 싶으면 수정 요청에 다른 클립을 부탁해 주세요" for i in left_out(json.load(open(plan_file, encoding="utf-8")), faces(ep))]


def qa(out, lines):
    json.dump({"lines": lines}, open(re.sub(r"\.[^.]+$", ".qa.json", out), "w", encoding="utf-8"), ensure_ascii=False)


def sheets(work, plan_file, out_dir):
    from PIL import Image, ImageDraw, ImageFont
    ep, empty = put_plan(work, plan_file)
    code, notes = draw(work, plan_file, ep, "scenes", "sound", "check", "page", "look")
    # the look step's stills have their letters taken out (it judges the background); the sheets are the engine's own shots
    # (tools/shots.js: each scene just before it ends, everything on screen)
    shot_dir = os.path.join(out_dir, "shots")
    os.makedirs(shot_dir, exist_ok=True)
    scenes = json.load(open(os.path.join(ep, "build", "plan.json"), encoding="utf-8"))["scenes"]
    subprocess.run(["node", os.path.join(ENGINE, "tools", "shots.js"), os.path.join(ep, "build"), shot_dir, *[s["id"] for s in scenes]],
                   cwd=ENGINE, env=browser_env())
    shots = [f"{s['id']}_{s['type']}.jpg" for s in scenes]
    shots = [f for f in shots if os.path.exists(os.path.join(shot_dir, f))]
    names = []
    for k in range(0, len(shots), 12):
        sheet = Image.new("RGB", (4 * 480, 3 * 270), "#444444")
        for i, f in enumerate(shots[k:k + 12]):
            tile = Image.open(os.path.join(shot_dir, f)).convert("RGB").resize((476, 268))
            ImageDraw.Draw(tile).text((8, 4), str(k + i + 1), fill="yellow", font=ImageFont.load_default(28), stroke_width=2, stroke_fill="black")
            sheet.paste(tile, ((i % 4) * 480, (i // 4) * 270))
        names.append(f"preview_{k // 12 + 1:02d}.png"); sheet.save(os.path.join(out_dir, names[-1]))
    json.dump({"sheets": names, "cells": list(range(1, len(shots) + 1)), "scenes": len(shots)}, open(os.path.join(out_dir, "sheets.json"), "w"))
    qa(os.path.join(out_dir, "check.mp4"), [f"{i}: 그림 자리가 비어 있어요. 이대로는 영상을 만들지 않아요" for i in empty] + notes + source_notes(ep) + music(ep) + caught(ep) + ([] if code == 0 else ["엔진이 점검 시트를 끝까지 만들지 못했습니다"]))


def srt(ep, out):
    """The engine's own subtitle chunks (timeline.js TL.subs) as SRT for YouTube: its timeline, not the OS voice's, since the chapters
    were joined with the engine's gap."""
    subs = timeline(ep)["subs"]
    stamp = lambda t: "%02d:%02d:%02d,%03d" % (t // 3600, t // 60 % 60, t % 60, round(t * 1000) % 1000)
    open(out, "w", encoding="utf-8").write("\n".join(f"{i}\n{stamp(x['s'])} --> {stamp(x['e'])}\n{x['t']}\n" for i, x in enumerate(subs, 1)))


def drawn_from(ep):
    """Two fingerprints of build/r16.mp4: everything its picture is drawn from (the page, its scripts, and the pictures and fonts it opens), and its sound."""
    build, h, mix = os.path.join(ep, "build"), hashlib.sha256(), os.path.join("media", "mix.mp3")
    opened = [os.path.relpath(os.path.join(at, f), build) for d in ("media", "fonts") for at, _, names in os.walk(os.path.join(build, d)) for f in names]
    of, news = lambda body: hashlib.sha256(body).hexdigest(), os.path.join(ep, "..", "r16-news.json")
    parts = {f"c{c['n']}": [c["url"], c["start"], c["end"]] for c in json.load(open(news, encoding="utf-8"))["clips"]} if os.path.exists(news) else {}
    def read(f):   # a 최신정보형 clip goes once the video is in the OS and is taken again (take_dropped): it is the part it shows, not the bytes it came in this time
        clip = re.fullmatch(r"media/(c\d+)(\.webm|\.webm\.json|_start\.jpg|_end\.jpg)", f)
        if clip and clip[1] in parts: return json.dumps(parts[clip[1]]).encode()
        with open(os.path.join(build, f), "rb") as body: return body.read()
    h.update(json.dumps({k: v for k, v in timeline(ep).items() if k != "sound"}, sort_keys=True).encode())   # its `sound` only says how loud the mix came out
    for f in ["index.html", "scenes.js", "tpl.js", "render.js", *sorted(f for f in opened if f not in (mix, os.path.join("media", "mix_nosfx.mp3")))]: h.update(f"{f} {of(read(f))}\n".encode())
    return f"{h.hexdigest()} {of(read(mix))}"


def new_sound(ep, made):
    """The drawn picture as it is under today's sound (배경음악 크기, another song): seconds instead of drawing it all again."""
    fresh = made + ".sound.mp4"
    subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", made, "-i", os.path.join(ep, "build", "media", "mix.mp3"), "-map", "0:v:0", "-map", "1:a:0", "-c:v", "copy",
                    "-c:a", "aac", "-b:a", "192k", "-movflags", "+faststart", fresh], check=True)
    os.replace(fresh, made)


def video(work, plan_file, out, small=""):
    """small = "--small": the ③ preview clip at 960×540. The engine has one quality, so ③ already draws the full video (about 4 minutes a
    video minute); ④ runs every check again and takes that file when nothing it is drawn from has changed since, with new sound when only that has."""
    ep, empty = put_plan(work, plan_file)
    if empty: print(f"r16: 그림 자리 {len(empty)}곳이 비어 있습니다 — {', '.join(empty)}", file=sys.stderr); sys.exit(4)
    code, notes = draw(work, plan_file, ep, "scenes", "sound", "check", "page", "look")
    made, key, bad = os.path.join(ep, "build", "r16.mp4"), os.path.join(ep, "build", "r16.mp4.key"), caught(ep)
    if not code and not bad:
        now, was = drawn_from(ep), open(key).read() if os.path.exists(made) and os.path.exists(key) else ""
        if was == now: print("r16: 바뀐 것이 없어 미리보기 때 그린 영상을 그대로 씁니다")
        elif was.split(" ")[0] == now.split(" ")[0]:
            os.remove(key); new_sound(ep, made); open(key, "w").write(now)
            print("r16: 소리만 바뀌어 그려 둔 영상에 새 소리를 입힙니다")
        else:
            for old in (made, key):
                if os.path.exists(old): os.remove(old)
            code, bad = engine(ep, "mp4"), caught(ep)   # its own gate runs once more before it draws
            if not code and os.path.exists(made): open(key, "w").write(drawn_from(ep))
    qa(out, notes + bad)
    if code or bad or not os.path.exists(made):
        print("r16: 영상을 만들지 못했습니다(점검에 걸렸거나 렌더가 멈춤 — 위 엔진 로그)", file=sys.stderr); sys.exit(5 if bad else 1)
    if small: subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", made, "-vf", "scale=960:540", "-c:v", "libx264", "-preset", "veryfast", "-crf", "26",
                              "-c:a", "copy", "-movflags", "+faststart", out], check=True)
    else:
        if os.path.exists(out): os.remove(out)
        os.link(made, out)   # the same file under both names: made again with only other sound, it is not drawn anew
    srt(ep, re.sub(r"\.[^.]+$", ".srt", out))

if __name__ == "__main__":
    cmd, *rest = sys.argv[1:]
    {"prepare": prepare, "sheets": sheets, "video": video}[cmd](*rest)
