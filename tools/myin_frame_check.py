"""렌더 전 관문 · 빈 화면 (로건 개발 문서 v3 7.2-3, 2026-11-04) after the ③ preview, before any video is drawn.

The preview sheet shows each scene at one moment; a diagram that fails later in its scene (Logan's QA: six blank screens) is only seen
in the finished video. This draws every scene at a few moments with his engine — the same load and frame() the render uses — and lists
the moments where the picture is one flat colour, and those where the engine fails to draw (그리기 오류). No AI, about 0.1 s a frame.

It also times the cut against the voice with the engine's own scene times (render_myin.load — after its 「빈 화면 방지」 move), the checks of
Logan's 덱 배치 로직 v2 (2026-11-10, his beat_metrics2.py): a screen that changes more than 1.5 s after its first word, a scene whose first
content comes more than 1 s after it starts (0.3 s for the first screen), and a scene shorter than 3 s on the video (2.5 s for a chapter mark).
Scene numbers are the storyboard's: the engine turns an opening's acts into decks, and those count as the opening.

첫 1분 · 글자 겹침 (영상 시스템 피드백 8번, 2026-12-01 — 11월 6편 중 3편이 0초 빈 화면, 「회사가 문제인지」는 5초에 두 문장이 겹침): the
first 60 s are drawn every 0.25 s on the video clock (the top band with the logo left out), and a blank first frame or any blank stretch is
listed; at the middle of every moved cut the old and the new scene are drawn alone and compared with the video's frame, and a cut where both
still show is listed. Both stop the run.

  cd <MYIN_PKG>/tools/myin_pipeline && python myin_frame_check.py <video job> <out.json> [moments per scene = 5] [redraw.json old-lines.json]
  (the preview's environment: STORY, SRC, PYTHONPATH with the diagram folder, MYIN_FONT_DIR)

바뀐 장면만 (요청 3번, 2026-11-17): with the 점검 시트's redraw.json (the scenes it kept from the sheets before) and the lines of that check,
a kept scene is not drawn again — its 빈 화면 · 그리기 오류 lines come along under its number now. The time checks look at every scene.
"""
import json, os, re, sys, time

FLAT = 1.5            # grey-level spread (0–255) under which the picture is one flat colour
TOP = 0.78            # the picture above the subtitle bar (subtitles over an empty scene still leave it empty)
MOST = 0.6            # a scene is blank when most of its moments are (early on, text may not have come in yet)
SKIP = {"endscreen"}  # YouTube puts its own end cards on this plain screen


def flat_moments(scenes, M, points, errors=None, kept=()):
    """The blank moments (most of a scene's); a moment the engine cannot draw goes to `errors` instead (11-09 request: a diagram that breaks
    only while it moves stopped the 10/28 preview, so every moment is drawn, not only the finished look). Scenes in `kept` are not drawn."""
    import numpy as np
    out = []
    for i, sc in enumerate(scenes):
        if sc["type"] in SKIP or i in kept: continue
        a, b = sc["t0"] + 0.5, sc["t1"] - 0.2      # past the cross-fade in, before the next scene's
        if b <= a: continue
        for k in range(points):
            ts = a + (b - a) * k / max(1, points - 1)
            T = M.out_time(ts)
            try: im = M.frame(scenes, T).convert("L")
            except Exception as e:
                if errors is not None: errors.append({"scene": i + 1, "type": sc["type"], "t": round(T, 2), "error": f"{type(e).__name__}: {e}"[:160]})
                continue
            im = im.crop((0, 0, im.width, int(im.height * TOP))).resize((160, 70))
            spread = float(np.asarray(im, np.float32).std())
            if spread < FLAT: out.append({"scene": i + 1, "type": sc["type"], "t": round(T, 2), "spread": round(spread, 2)})
    count = {}
    for f in out: count[f["scene"]] = count.get(f["scene"], 0) + 1
    return [f for f in out if count[f["scene"]] >= max(1, round(points * MOST))]


EARLY, EARLY_STEP = 60.0, 0.25  # 첫 1분 (영상 시스템 피드백 8번, 2026-12-01): 0~60초에는 빈 화면 · 암전이 한 번도 없다
INK, SEEN, AREA = 60, 20, 200   # 글자 겹침: 바탕과 이만큼 다르면 그림, 영상에서 이만큼 남아 있으면 보임, 480×270에서 이만큼 넓어야 셈


HEAD = 0.1      # the band at the very top (logo, section bar) is on every frame: a screen with only that on it is blank


def is_flat(M, scenes, T):
    import numpy as np
    im = M.frame(scenes, T).convert("L")
    im = im.crop((0, int(im.height * HEAD), im.width, int(im.height * TOP))).resize((160, 56))
    return float(np.asarray(im, np.float32).std()) < FLAT


def scene_at(M, scenes, T):
    t = M.src_time(T)
    return max([i for i, sc in enumerate(scenes) if t >= sc["t0"] - 0.15] or [0])


def early_blanks(scenes, M, end):
    """The first minute on the video clock (holds and chapter cards in), every 0.25 s: the very first frame, and any stretch of two or more
    flat moments in a row — a cut that dips through the ground is flat for an instant only. [(engine scene index, from, to)]"""
    until = min(EARLY, M.out_time(end))
    out, run = [], None
    for k in range(int(until / EARLY_STEP) + 1):
        T = round(k * EARLY_STEP, 2)
        try: flat = is_flat(M, scenes, T)
        except Exception: flat = False          # 그리기 오류 is reported by flat_moments
        if flat: run = [T, T] if run is None else [run[0], T]
        if run and (not flat or T + EARLY_STEP > until):
            if run[0] == 0 or run[1] > run[0]: out.append((scene_at(M, scenes, run[0]), run[0], run[1]))
            if not flat: run = None
    return out


def overlaps(scenes, M):
    """같은 시간 글자 겹침 (8번 — 「회사가 문제인지」 5초): at the middle of a cut the old and the new scene must not both show. Each side
    is drawn alone; where only the old one has marks the video's frame must look like the new scene alone, and where only the new one has
    marks it must look like the old scene alone — both failing is an overlap. A cut that dips through the ground passes. Only the cuts the
    engine marks as moved (_tr, the editor's shift_f) are measured: every other cut dips by construction, and drawing all of them took a
    minute per preview. Moments under a chapter card, a subscribe card or the reel are skipped. [(engine scene index, video seconds)]"""
    import numpy as np
    from PIL import Image
    gray = lambda im: np.asarray(im.convert("L").resize((480, 270)), np.int16)[: int(270 * TOP)]
    shade = lambda sc: np.int16(Image.new("RGB", (1, 1), M.BGS[M.scene_bg(sc)]).convert("L").getpixel((0, 0)))
    out = []
    for i in range(1, len(scenes)):
        prev, cur = scenes[i - 1], scenes[i]
        if cur.get("_tr") is None or prev.get("_ghost") or cur["type"] in SKIP: continue
        ts = cur["t0"] - 0.15 + (cur["_tr"] if cur.get("_tr") is not None else M.TR) / 2
        T = M.out_time(ts)
        reel = getattr(M, "REEL", None)
        card = getattr(M, "chapter_at", lambda T: (None, 0))(T)[0] or getattr(M, "chapter_tail", lambda T: None)(T) is not None or getattr(M, "cta_at", lambda T: None)(T)
        if card or (reel and 0 <= T - reel["t0"] < reel["dur"]): continue
        try:
            sides = []
            for sc in (prev, cur):
                L = Image.new("RGB", (M.W, M.H), (0, 0, 0)); M.draw_scene(sc, ts, L); sides.append(gray(L))
            F = gray(M.frame(scenes, T))
        except Exception: continue
        ink = [np.abs(s - shade(sc)) > INK for s, sc in zip(sides, (prev, cur))]
        only = [ink[0] & ~ink[1], ink[1] & ~ink[0]]
        # old marks still differ from the new scene alone, and new marks still differ from the old scene alone
        shows = [np.abs(F - sides[1]) > SEEN, np.abs(F - sides[0]) > SEEN]
        if all(o.sum() >= AREA and s[o].mean() > 0.3 for o, s in zip(only, shows)): out.append((i, round(T, 2)))
    return out


LATE, EMPTY, EMPTY_FIRST, SHORT, SHORT_MARK = 1.5, 1.0, 0.3, 3.0, 2.5
FRAME = {"opening", "outro", "summary", "endscreen"}
MARKS = {"lib_question_card", "lib_clock"}       # 장 표시: a question card or a clock between items may be short


def norm(s): return re.sub(r"[^0-9A-Za-z가-힣]", "", str(s))


def first_shown(sc):
    """The earliest time anything of the scene is timed to appear (t · t_* keys and [text, time] pairs), or None."""
    ts = []

    def walk(v):
        if isinstance(v, dict):
            for k, x in v.items():
                if (k == "t" or k.startswith("t_")) and isinstance(x, (int, float)): ts.append(x)
                else: walk(x)
        elif isinstance(v, list):
            if len(v) >= 2 and isinstance(v[0], str) and isinstance(v[1], (int, float)): ts.append(v[1])
            else:
                for x in v: walk(x)
    for k, v in sc.items():
        if k not in ("t0", "t1"): walk(v)
    return min(ts) if ts else None


def align(scenes, plan):
    """For each scene the engine drew, the storyboard entry it came from (same type and start phrase, in order) — the engine leaves some
    out (outro before the ending), so the lists differ in length. None when they cannot be matched."""
    out, j = [], 0
    for sc in scenes:
        while j < len(plan) and not (plan[j].get("type") == sc.get("type") and plan[j].get("at") == sc.get("at")): j += 1
        if j >= len(plan): return None
        out.append(j); j += 1
    return out


def numbers(scenes, st, written):
    """Each drawn scene's storyboard number, in the order the 점검 시트 lays its cells (preview() draws every scene the engine made): the
    decks an opening's acts became count as the opening (1). None when the drawn scenes cannot be matched to the storyboard."""
    plan = st.get("scenes") or []
    idx = align(scenes, plan)
    if not idx: return None
    decks = max(0, len(plan) - written) if written else 0
    return [1 if j <= decks else j - decks + 1 for j in idx]


def timing(scenes, plan, idx, words, end, out_time, decks):
    """덱 배치 v2 timing problems [(storyboard entry, kind, text)]; plan[idx[i]] is the entry the engine drew as scenes[i], and entries up to
    `decks` are the opening and the decks the engine made from its acts."""
    txt, pos, k = "", [], 0
    for w in words:
        pos.append(k); n = norm(w[2]); txt += n; k += len(n)

    def said(phrase, after):
        p = norm(phrase)
        if not p: return None
        start = next((pos[j] for j, w in enumerate(words) if w[0] >= after - 0.05), len(txt))
        i = txt.find(p, start)
        if i < 0: return None
        return words[max(j for j, q in enumerate(pos) if q <= i)][0]
    out, prev = [], 0.0
    for i, sc in enumerate(scenes):
        j, raw = idx[i], plan[idx[i]]
        if j <= decks or sc["type"] in FRAME: continue
        ta = said(raw.get("at"), prev) if raw.get("at") else None
        # 앞 장면의 멈춤을 문장 끝에 두려고 엔진이 이 장면을 미룬 만큼(_pushed, 2026-11-17)은 늦은 것으로 세지 않는다.
        if ta is not None and sc["t0"] - sc.get("_pushed", 0) - ta > LATE:
            out.append((j, "late", f"말보다 화면이 늦게 바뀜: 말 {ta:.1f}초 → 화면 {sc['t0']:.1f}초({sc['t0'] - ta:.1f}초 늦음)"))
        prev = ta if ta is not None else sc["t0"]
        ft = first_shown(sc)
        limit = EMPTY_FIRST if j == decks + 1 else EMPTY
        if ft is not None and ft - sc["t0"] > limit:
            out.append((j, "empty", f"장면 시작 뒤 빈 화면 {ft - sc['t0']:.1f}초(첫 내용 {ft:.1f}초) — 첫 요소를 장면 첫 말에"))
        t1 = scenes[i + 1]["t0"] if i + 1 < len(scenes) else end
        shown = out_time(t1) - out_time(sc["t0"])
        least = SHORT_MARK if sc["type"] in MARKS or raw.get("recall") is not None else SHORT
        if shown < least: out.append((j, "short", f"{least:g}초 미만 장면: 영상에서 {shown:.1f}초 — 앞뒤 장면과 합치거나 비트 안에서 더하기로"))
    return out


def carried(redraw_file, lines_file):
    """(engine scenes not to draw, the earlier check's 빈 화면 · 그리기 오류 lines of kept scenes under their numbers now)."""
    if not redraw_file: return set(), []
    redraw, lines = json.load(open(redraw_file, encoding="utf-8")), json.load(open(lines_file, encoding="utf-8"))
    now = {o: n for n, o in redraw.get("kept", [])}
    out = []
    for line in lines:
        m = re.match(r"^\[장면 (\d+)\] (빈 화면|그리기 오류)", line)
        if m and int(m.group(1)) in now: out.append(f"[장면 {now[int(m.group(1))]}]{line[m.end(1) + 1:]}")
    return {int(i) for i in redraw.get("keep", {})}, out


def main():
    job, out = sys.argv[1], sys.argv[2]
    points = int(sys.argv[3]) if len(sys.argv) > 3 else 5
    skip, before = carried(*sys.argv[4:6]) if len(sys.argv) > 5 else (set(), [])
    t0 = time.time()
    sys.path.insert(0, os.getcwd())          # run from the release's tools folder, inside the engine's myin_pipeline
    import render_myin as R
    M = R.M
    wd, scenes, st = R.load(job)
    errors = []
    flat = flat_moments(scenes, M, points, errors, skip)
    # The storyboard as the OS keeps it: the engine replaces an opening's acts with decks (its plan = opening + decks + the rest) and leaves
    # some scenes out, so each drawn scene is matched to its plan entry, and plan entry j is storyboard scene j − decks (the decks count as the opening).
    try: written = len(json.load(open(os.path.join(wd, os.environ.get("STORY", "myin_storyboard.json")), encoding="utf-8"))["scenes"])
    except Exception: written = 0
    plan = st.get("scenes") or []
    idx = align(scenes, plan)
    decks = max(0, len(plan) - written) if written else 0
    no = lambda j: 1 if j <= decks else j - decks + 1
    drawn = lambda i: no(idx[i]) if idx else i + 1
    timed = []
    if idx:
        try:
            words = json.load(open(os.path.join(wd, "words.json"), encoding="utf-8"))
            timed = timing(scenes, plan, idx, words, st.get("end", scenes[-1].get("t1", 0)), M.out_time, decks)
        except Exception as e: print(f"시간 검사 못 함: {type(e).__name__}: {e}", flush=True)
    else: print("시간 검사 못 함: 그린 장면을 기획표와 맞추지 못함", flush=True)
    # One line per scene, as the preview prints its 「문구 못 찾음」 (the OS reads both the same way).
    lines = [f"[장면 {drawn(s - 1)}] 빈 화면: {', '.join(str(f['t']) + '초' for f in flat if f['scene'] == s)}" for s in sorted({f["scene"] for f in flat})]
    lines += [f"[장면 {drawn(s - 1)}] 그리기 오류: {', '.join(str(f['t']) + '초' for f in errors if f['scene'] == s)} ({next(f['error'] for f in errors if f['scene'] == s)})"
              for s in sorted({f["scene"] for f in errors})]
    lines += before
    end = st.get("end", scenes[-1].get("t1", 0))
    # Only a run on an engine with both fixes (apply_1201_clean.py) is held to them: an older run keeps the engine it was cloned with, and a
    # storyboard sent back for its blank first frame or a moved cut would come back the same, again and again.
    fixed = all("MYIN_CLEAN_CUTS_1201" in open(mod.__file__, encoding="utf-8").read() for mod in (R, M))
    early, crossed = (early_blanks(scenes, M, end), overlaps(scenes, M)) if fixed else ([], [])
    if not fixed: print("첫 1분 · 글자 겹침 검사 건너뜀: 이 영상의 엔진에 고친 줄(MYIN_CLEAN_CUTS_1201)이 없음", flush=True)
    lines += [f"[장면 {drawn(i)}] 빈 화면(첫 1분): " + ("첫 화면이 비어 있음" if a == 0 and b == 0 else f"{a}~{b}초") + " — 0~60초에는 빈 화면 · 암전 없이, 첫 화면은 그림이 다 뜬 모습으로"
              for i, a, b in early]
    lines += [f"[장면 {drawn(i)}] 글자 겹침: {T}초 — 앞 장면과 이 장면의 글자가 함께 보여요(장면을 옮긴 곳). 겹치지 않게 넘기는 엔진에서 다시 그려 주세요"
              for i, T in crossed]
    lines += [f"[장면 {no(j)}] {text}" for j, _, text in timed]
    # 멈춤이 문장 중간 (2026-11-17, 영상 피드백 73): 엔진이 원고의 문장 끝에 놓지 못한 멈춤(render_myin.HOLD_PROBLEMS — 그 엔진부터).
    holds = [(n, t, why) for n, t, why in getattr(R, "HOLD_PROBLEMS", [])]
    lines += [f"[장면 {drawn(n)}] 멈춤이 문장 중간: {t}초 — {why}. 다음 장면 문구를 문장 첫 말로" for n, t, why in holds]
    json.dump({"scenes": len(scenes), "points": points, "kept": len(skip), "flat": flat, "errors": errors, "timing": [{"scene": no(j), "kind": kind, "text": text} for j, kind, text in timed],
               "early": [{"scene": drawn(i), "from": a, "to": b} for i, a, b in early], "overlaps": [{"scene": drawn(i), "t": T} for i, T in crossed],
               "holds": [{"scene": drawn(n), "t": t, "why": why} for n, t, why in holds],
               "lines": lines, "sec": round(time.time() - t0, 1)}, open(out, "w", encoding="utf-8"), ensure_ascii=False)
    print(f"빈 화면 · 그리기 오류 · 시간 검사: 장면 {len(scenes) - len(skip)}개 × {points}순간(전 검사 그대로 {len(skip)}개) · 빈 화면 {len({f['scene'] for f in flat})}장면 · 오류 {len({f['scene'] for f in errors})}장면"
          f" · 첫 1분 빈 화면 {len(early)}곳 · 글자 겹침 {len(crossed)}곳 · 시간 {len(timed)}곳 · {round(time.time() - t0, 1)}초", flush=True)


if __name__ == "__main__":
    main()
