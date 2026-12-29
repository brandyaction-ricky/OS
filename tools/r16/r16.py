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
"""
import hashlib, json, os, re, shutil, subprocess, sys
from concurrent.futures import ThreadPoolExecutor
from difflib import SequenceMatcher

ENGINE = os.environ.get("R16_ENGINE", "")
PC_SONGS = os.environ.get("MUSIC_DIRS", "")   # this PC's own song folders; store_songs puts a video's in their place
RULES = ["plan_prompt.md", "장면_설계_규칙.md", "plan_examples.json", "free_prompt.md"]
norm = lambda s: re.sub(r"[^0-9A-Za-z가-힣]", "", s).lower()
TAIL = 0.2        # a sentence sounds up to 0.15 s past its last word's aligned end (63 of 130 sentences, 2026-12-23)
EDGE = 0.4        # the engine's own margin (timeline.py EDGE): the sound around a paragraph that its pauses are counted from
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


def chapter_voice(structure, words, wav, voice_dir):
    """voice.json with one sound file per paragraph, cut from the OS voice inside its chapter: a paragraph keeps the voice's own gaps, between
    chapters the engine puts its paragraph gap (the OS voice's 1.25 s section pause is its 「말 끊김」, 2026-12-21 시험)."""
    of = {s["id"]: (b.get("chapter", ""), n) for n, b in enumerate(structure["blocks"]) if b["type"] == "par" for s in b["sents"]}
    rows, items = voice_items(structure, words), []
    following = {s["id"]: ws[0][0] for (s, _), (_, ws) in zip(rows, rows[1:])}
    for n in dict.fromkeys(of[s["id"]][1] for s, _ in rows):
        group = [(s, ws) for s, ws in rows if of[s["id"]][1] == n]
        chapter = [ws for s, ws in rows if of[s["id"]][0] == of[group[0][0]["id"]][0]]
        a = max(0.0, chapter[0][0][0] - 0.05, group[0][1][0][0] - EDGE)
        b = min(chapter[-1][-1][1] + 0.15, group[-1][1][-1][1] + EDGE)
        name = f"par{n:03d}.wav"
        subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-ss", f"{a:.3f}", "-to", f"{b:.3f}", "-i", wav, "-c:a", "pcm_s16le", os.path.join(voice_dir, name)], check=True)
        items += [{"id": s["id"], "text": s["text"], "file": name, "start": round(ws[0][0] - a, 3), "end": round(ws[-1][1] - a, 3),
                   "until": round(min(following.get(s["id"], b), b) - a, 3), "words": [[w[2], round(w[0] - a, 3)] for w in ws]} for s, ws in group]
    return {"version": 1, "source": "brandy-os", "tempo": 1.0, "items": items}


def with_tails(voice):
    """The voice with each sentence's sound kept until it has died away, never into the next sentence or past its file (`until`).
    A gap of 1.5 s or more inside a paragraph is left: there the engine counts its own pause from the end."""
    return {**voice, "items": [it if it["until"] - it["end"] >= 1.5 else {**it, "end": round(max(it["end"], min(it["end"] + TAIL, it["until"])), 3)} for it in voice["items"]]}


def cut_voice(work, ep):
    """voice/said.json: where each sentence is said. voice.json, which the engine reads, is made from it (timed)."""
    structure = json.load(open(os.path.join(ep, "structure.json"), encoding="utf-8"))
    words = json.load(open(os.path.join(work, "voice", "os_myin", "words.json"), encoding="utf-8"))
    try: voice = chapter_voice(structure, words, os.path.join(work, "voice", "os_voice", "voice.wav"), os.path.join(ep, "voice"))
    except ValueError as e: print(e, file=sys.stderr); sys.exit(3)
    json.dump(voice, open(os.path.join(ep, "voice", "said.json"), "w", encoding="utf-8"), ensure_ascii=False)


def timed(ep):
    """The engine's sound and timeline, in two runs: it cuts a sentence's sound at its `end`, and also spreads the subtitles over start~end.
    So the sound is mixed with the tails, then the timeline is written again (`marks`: no sound) from where the words are said — with the
    tails in it the subtitles came up to 0.47 s late. Every sentence starts at the same time in both."""
    path, said = os.path.join(ep, "voice", "voice.json"), os.path.join(ep, "voice", "said.json")
    json.dump(with_tails(json.load(open(said, encoding="utf-8"))), open(path, "w", encoding="utf-8"), ensure_ascii=False)
    code = engine(ep, "voice", "time")
    shutil.copyfile(said, path)
    return code or tool("timeline.py", ep, "marks")


def cut_short(ep):
    """An episode timed before 2026-12-23, or stopped between the two runs of `timed`: only the run that mixes writes the sound's numbers."""
    return '"sound": {' in open(os.path.join(ep, "build", "timeline.js"), encoding="utf-8").read()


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
    """음악 창고 (대표 2026-12-24): the songs the OS picked for this video (<work>/music/songs.json) as the engine's own 음악목록.json, whose
    folder then replaces MUSIC_DIRS. A part of the video no store song was decided for keeps this PC's songs, and when the store's songs
    do not fill the video this PC's 본론 songs come after them (the engine never plays a song twice). Returns the list's text, "" for none."""
    try: got = json.load(open(os.path.join(work, "music", "songs.json"), encoding="utf-8"))
    except (OSError, ValueError): return ""
    mine = [{"file": s["file"], "role": s["role"], "start": s["start"], "len": s["seconds"], "src": "list",
             "note": " · ".join(filter(None, [s["title"], s["artist"], s["source"]]))} for s in got["songs"]]
    has, here = {s["role"] for s in mine}, []
    for d in filter(None, PC_SONGS.split(os.pathsep)):
        try: here += [{**r, "file": os.path.join(d, r["file"])} for r in json.load(open(os.path.join(d, "음악목록.json"), encoding="utf-8"))]
        except (OSError, ValueError): pass
    for r in here:
        part = r["role"] if r["role"] in ("opening", "ending") else "body"
        if part not in has: mine.append({**r, "src": "list"})
        elif part == "body" and got.get("short"): mine.append({**r, "src": "os"})   # the engine takes "os" songs last
    folder = os.path.join(work, "music", "r16")
    os.makedirs(folder, exist_ok=True)
    text = json.dumps(mine, ensure_ascii=False)
    open(os.path.join(folder, "음악목록.json"), "w", encoding="utf-8").write(text)
    os.environ["MUSIC_DIRS"] = folder
    return text


def new_songs(ep, text):
    """Whether the episode was timed with other songs than these (the engine lays the music in its timeline); a video with no store songs
    before or now is left alone. put_plan keeps the list once the timeline is made."""
    try: return open(os.path.join(ep, "build", "store_songs.json"), encoding="utf-8").read() != text
    except OSError: return bool(text)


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
        ["배경음악이 없어요. 영상 만드는 컴퓨터가 곡을 찾지 못해 목소리와 효과음만 들어가요. 개발 요청으로 알려 주세요"]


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
    sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "news"))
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
    json.dump({"vtone": "bw", "format": fmt}, open(os.path.join(ep, "assets.json"), "w", encoding="utf-8"))
    if engine(ep, "parse"): sys.exit("r16: 원고 읽기에서 멈춤")
    structure = json.load(open(os.path.join(ep, "structure.json"), encoding="utf-8"))
    if news: take_clips(ep, structure, news["clips"])
    cut_voice(work, ep)
    plan = os.path.join(ep, "build", "plan.json")
    if os.path.exists(plan): os.remove(plan)            # the plan step writes plan_input only when there is no plan yet
    if timed(ep) or engine(ep, "plan"): sys.exit("r16: 시각표에서 멈춤")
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
        if subprocess.run(["node", os.path.join(os.path.dirname(os.path.abspath(__file__)), "report_shot.js"), folder], env=browser_env()).returncode: return None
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
    plan["scenes"][-1] = end_slots(plan["scenes"][-1])
    return {"endpad": END_SECONDS, "free_max": round(0.1 + END_SECONDS / seconds, 3), "screen_ok": [REPORT_SRC, REPORT_NOTE, *END_WORDS], **({"pics": [{"file": os.path.join(ep, "report", "myin_report.png")}]} if boxes else {})}


def put_plan(work, plan_file):
    ep, songs = os.path.join(work, "r16"), store_songs(work)
    plan = json.load(open(plan_file, encoding="utf-8"))
    out, clips, tl = left_out(plan, faces(ep)), plan.get("broll_clips") or {}, timeline(ep)
    need = {}
    for s in plan["scenes"]:
        a, b = moment(tl, s.get("from")), moment(tl, s.get("to"))
        if s.get("broll") in clips and s["id"] not in out: need[s["broll"]] = max(need.get(s["broll"], 0), b - a if a is not None and b is not None else 0)
    with ThreadPoolExecutor(4) as pool: files = dict(zip(need, pool.map(lambda cid: cut_clip(os.path.join(ep, "broll"), cid, clips[cid], need[cid]), need)))
    plan, stock = place_broll(plan, lambda cid, clip: files.get(cid), out)
    plan["scenes"] = [unmark(s) if s.get("type") in PLAIN else s for s in plan["scenes"]]
    key = key_screens(ep, plan, max(tl["iv"]["dur"], 60))
    json.dump(plan, open(os.path.join(ep, "build", "plan.json"), "w", encoding="utf-8"), ensure_ascii=False)
    path = os.path.join(ep, "assets.json")
    assets = json.load(open(path, encoding="utf-8"))
    now = {**assets, "stock": [s for s in assets.get("stock", []) if not s.get("broll")] + stock, **key}
    changed, old = now != {"stock": [], **assets}, cut_short(ep)
    if changed: json.dump(now, open(path, "w", encoding="utf-8"), ensure_ascii=False)
    if old: cut_voice(work, ep)
    again = take_dropped(work, ep)
    if changed or old or again or new_songs(ep, songs):
        if timed(ep): sys.exit("r16: 창고 클립이나 곡을 시각표에 넣다가 멈춤")   # the engine knows a clip by its timeline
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
    qa(os.path.join(out_dir, "check.mp4"), [f"{i}: 그림 자리가 비어 있어요. 이대로는 영상을 만들지 않아요" for i in empty] + notes + music(ep) + caught(ep) + ([] if code == 0 else ["엔진이 점검 시트를 끝까지 만들지 못했습니다"]))


def srt(ep, out):
    """The engine's own subtitle chunks (timeline.js TL.subs) as SRT for YouTube: its timeline, not the OS voice's, since the chapters
    were joined with the engine's gap."""
    subs = timeline(ep)["subs"]
    stamp = lambda t: "%02d:%02d:%02d,%03d" % (t // 3600, t // 60 % 60, t % 60, round(t * 1000) % 1000)
    open(out, "w", encoding="utf-8").write("\n".join(f"{i}\n{stamp(x['s'])} --> {stamp(x['e'])}\n{x['t']}\n" for i, x in enumerate(subs, 1)))


def drawn_from(ep):
    """One fingerprint of everything build/r16.mp4 is drawn from: the page, its scripts, and the pictures, sound and fonts it opens."""
    build, h = os.path.join(ep, "build"), hashlib.sha256()
    opened = [os.path.relpath(os.path.join(at, f), build) for d in ("media", "fonts") for at, _, names in os.walk(os.path.join(build, d)) for f in names]
    for f in ["index.html", "scenes.js", "timeline.js", "tpl.js", "render.js", *sorted(opened)]:
        with open(os.path.join(build, f), "rb") as body: h.update(f"{f} {hashlib.sha256(body.read()).hexdigest()}\n".encode())
    return h.hexdigest()


def video(work, plan_file, out, small=""):
    """small = "--small": the ③ preview clip at 960×540. The engine has one quality, so ③ already draws the full video (about 4 minutes a
    video minute); ④ runs every check again and takes that file when nothing it is drawn from has changed since."""
    ep, empty = put_plan(work, plan_file)
    if empty: print(f"r16: 그림 자리 {len(empty)}곳이 비어 있습니다 — {', '.join(empty)}", file=sys.stderr); sys.exit(4)
    code, notes = draw(work, plan_file, ep, "scenes", "sound", "check", "page", "look")
    made, key, bad = os.path.join(ep, "build", "r16.mp4"), os.path.join(ep, "build", "r16.mp4.key"), caught(ep)
    if not code and not bad:
        if os.path.exists(made) and os.path.exists(key) and open(key).read() == drawn_from(ep): print("r16: 바뀐 것이 없어 미리보기 때 그린 영상을 그대로 씁니다")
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
    else: shutil.move(made, out)
    srt(ep, re.sub(r"\.[^.]+$", ".srt", out))

if __name__ == "__main__":
    cmd, *rest = sys.argv[1:]
    {"prepare": prepare, "sheets": sheets, "video": video}[cmd](*rest)
