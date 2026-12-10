"""대본 맞춤 (영상 편집 반복 방식 v0.1 E, 대표 2026-12-08): words.json from the script itself, each word's time found in the sound.

His stage_words hears the whole voice with faster-whisper small and writes what it heard: one word in ten is spelled otherwise than
the script (일이 → 2, 과목 → 감옥), so storyboard cues had to be written as it heard them, and a word's start often lands inside the pause
before it (the subtitle lead went from 1 to 8 frames from one video to the next). We already know the words: this lines the script's own
words up with the sound (WhisperX forced alignment, wav2vec2 Korean model kresnik/wav2vec2-large-xlsr-korean), paragraph by paragraph,
so every word keeps the script's spelling and starts where its sound starts (median 0.04 s after it, vs 0.085 s either side before).

  <align python> myin_align.py <voice dir> <video dir>   → <video dir>/words.json  [[start, end, "word"], ...] as stage_words writes it

The voice dir has timings.json (each paragraph's text, start, dur) and pNN_t.wav, the paragraph sound as it sits in voice.wav.
A paragraph aligned before (same sound file, same text) is taken from align_cache.json beside them, so a fixed sentence aligns again
only its own paragraphs. Exits 2 when it cannot (no aligner, no model, a paragraph sound missing): the worker hears the voice as before.
The read check and the pause check keep hearing the voice themselves; only the word times come from here.
"""
import hashlib, json, os, re, subprocess, sys, wave

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.environ.get("MYIN_ALIGN", "")           # the aligner folder: python/, model/, nltk_data/
CACHE = "align_cache.json"


def norm(s): return re.sub(r"[^0-9A-Za-z가-힣]", "", s)


# 숏폼 대본의 화면 표시([장면] · [관계] · [목록] · [사람])는 읽지 않는 말: 맞추면 그 글자가 소리 없는 자리를 차지한다.
HINT = re.compile(r"\[[^\]\n]{1,6}\]\s*")
def spoken(line): return re.sub(r"\s+", " ", HINT.sub("", line)).strip()


def at_pace(wav, dur, out):
    """The paragraph sound at the voice's pace. The short package speeds the joined voice only (atempo 1.25 after the join, 2026-10-29),
    so its pNN_t.wav is slower than voice.wav while timings.json gives the sped length: aligning it as it is stretched every time 1.25×
    (2026-12-08, a 26.4 s short's last word at 32.7 s). Then a sped copy is aligned instead; the longform package speeds each paragraph."""
    try:
        with wave.open(wav) as w: d = w.getnframes() / w.getframerate()
    except Exception: return wav
    if not dur or abs(d / dur - 1) < 0.03: return wav
    if not (os.path.exists(out) and os.path.getmtime(out) >= os.path.getmtime(wav)):
        subprocess.run([os.environ.get("FFMPEG", "ffmpeg"), "-y", "-loglevel", "error", "-i", wav, "-af", f"atempo={d / dur:.5f}", out], check=True)
    return out


def file_sha(path):
    h = hashlib.sha1()
    with open(path, "rb") as fh:
        for chunk in iter(lambda: fh.read(1 << 20), b""): h.update(chunk)
    return h.hexdigest()


def fill(times, lo, hi):
    """Words the model gave no time (none of their letters in its alphabet): spread evenly between the timed words around them."""
    n, out, k = len(times), list(times), 0
    while k < n:
        if out[k] is not None: k += 1; continue
        j = k
        while j < n and out[j] is None: j += 1
        a = out[k - 1][1] if k else lo
        b = out[j][0] if j < n else hi
        step = max(b - a, 0.0) / (j - k)
        for m in range(k, j): out[m] = (a + step * (m - k), a + step * (m - k + 1))
        k = j
    return out


def place(tokens, segs):
    """Each script word's (start, end) in the paragraph from whisperx's word list (same words in order; matched by letters if not)."""
    got = [(w.get("start"), w.get("end"), w.get("word", "")) for w in segs]
    if len(got) != len(tokens) or any(norm(t) != norm(w) for t, (_, _, w) in zip(tokens, got)):
        import difflib
        a, b = [norm(t) for t in tokens], [norm(w) for _, _, w in got]
        pick = [None] * len(tokens)
        for blk in difflib.SequenceMatcher(a=a, b=b, autojunk=False).get_matching_blocks():
            for k in range(blk.size): pick[blk.a + k] = got[blk.b + k]
        got = [p or (None, None, "") for p in pick]
    return [(s, e) if s is not None and e is not None else None for s, e, _ in got]


def align_paragraph(wav, text, model, meta):
    import whisperx
    audio = whisperx.load_audio(wav)
    dur = len(audio) / 16000
    tokens = text.split()
    r = whisperx.align([{"start": 0.0, "end": dur, "text": " ".join(tokens)}], model, meta, audio, "cpu")
    times = fill(place(tokens, r["word_segments"]), 0.0, dur)
    out, last = [], 0.0
    for (s, e), t in zip(times, tokens):
        s = min(max(s, last), dur); e = min(max(e, s + 0.02), dur)
        out.append([round(s, 3), round(e, 3), t]); last = s
    return out


def main():
    if len(sys.argv) < 3: sys.exit(__doc__)
    voice_dir, video_dir = sys.argv[1], sys.argv[2]
    try:
        ps = json.load(open(os.path.join(voice_dir, "timings.json"), encoding="utf-8"))["paragraphs"]
        # the words are the script's (speech.txt, which the worker checked against the OS paragraphs), never a voice copy's
        lines = [l for l in open(os.path.join(voice_dir, "speech.txt"), encoding="utf-8").read().replace("\r", "").split("\n") if l.strip() and not l.startswith("#SECTION")]
        if len(lines) != len(ps): raise ValueError(f"speech.txt {len(lines)} paragraphs, timings {len(ps)}")
        for p, line in zip(ps, lines): p["text"] = spoken(line)
        wavs = [os.path.join(voice_dir, f"p{p['i']:02d}_t.wav") for p in ps]
        if not ps or not all(os.path.exists(w) for w in wavs): raise ValueError("no paragraph sound")
        wavs = [at_pace(w, p.get("dur"), os.path.join(voice_dir, f"p{p['i']:02d}_ta.wav")) for p, w in zip(ps, wavs)]
    except Exception as error:
        print(f"대본 맞춤 못 함: {error}"); sys.exit(2)
    cache_file = os.path.join(voice_dir, CACHE)
    try: cache = json.load(open(cache_file, encoding="utf-8"))
    except Exception: cache = {}
    keys = [f"{file_sha(w)}:{hashlib.sha1(p['text'].encode()).hexdigest()}" for p, w in zip(ps, wavs)]
    model = meta = None
    if any(k not in cache for k in keys):
        try:
            os.environ.setdefault("NLTK_DATA", os.path.join(ROOT, "nltk_data"))
            os.environ.setdefault("HF_HUB_OFFLINE", "1")
            import whisperx
            model, meta = whisperx.load_align_model(language_code="ko", device="cpu", model_name=os.path.join(ROOT, "model"))
        except Exception as error:
            print(f"대본 맞춤 못 함(정렬 모델): {error}"); sys.exit(2)
    sys.path.insert(0, HERE)
    from myin_words import paragraphs    # where each paragraph's sound really sits in voice.wav
    placed = paragraphs(voice_dir, wavs=wavs)
    words, new = [], 0
    for p, q, w, k in zip(ps, placed, wavs, keys):
        if k not in cache: cache[k] = align_paragraph(w, p["text"], model, meta); new += 1
        words += [[round(s + q["at"], 3), round(e + q["at"], 3), t] for s, e, t in cache[k]]
    for k in range(1, len(words)):           # paragraphs never run backwards into the one before
        if words[k][0] < words[k - 1][0]: words[k][0] = words[k - 1][0]
        if words[k][1] < words[k][0] + 0.02: words[k][1] = round(words[k][0] + 0.02, 3)
    json.dump({k: cache[k] for k in keys}, open(cache_file, "w", encoding="utf-8"), ensure_ascii=False)
    os.makedirs(video_dir, exist_ok=True)
    json.dump(words, open(os.path.join(video_dir, "words.json"), "w", encoding="utf-8"), ensure_ascii=False)
    print(f"대본 맞춤: 낱말 {len(words)}개 · 문단 {len(ps)}개 중 {new}개 새로 맞춤 -> {video_dir}/words.json")


def demo():
    assert fill([(0.0, 1.0), None, None, (4.0, 5.0)], 0, 6) == [(0.0, 1.0), (1.0, 2.5), (2.5, 4.0), (4.0, 5.0)]
    assert fill([None, (2.0, 3.0)], 0.0, 4.0) == [(0.0, 2.0), (2.0, 3.0)]
    assert place(["3가지,", "있어요."], [{"word": "3가지,", "start": 1, "end": 2}, {"word": "있어요.", "start": 2, "end": 3}]) == [(1, 2), (2, 3)]
    assert spoken("말해요. [장면] 사람들에게 [목록]  정리") == "말해요. 사람들에게 정리"
    assert place(["a", "b", "c"], [{"word": "a", "start": 0, "end": 1}, {"word": "c", "start": 2, "end": 3}]) == [(0, 1), None, (2, 3)]
    print("ok")


if __name__ == "__main__":
    demo() if sys.argv[1:] == ["--demo"] else main()
