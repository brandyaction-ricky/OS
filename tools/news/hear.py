"""클립 원문 대조 (대표 2026-12-24, 요청 74b81a89): what is said in each part of a 최신정보형 원고's clips.

  python hear.py clips.json out.json     clips.json: [{url, start, end}]

Only the sound of the part is taken from its address (as splice.py takes the picture for the video), heard by faster-whisper small and
medium, and deleted. out.json: [{url, start, end, ok, heard: [small, medium]}]; ok is false when the sound could not be taken.
"""
import json, os, shutil, subprocess, sys, tempfile
from concurrent.futures import ThreadPoolExecutor
from splice import safe_url

MODELS = ("small", "medium")


def take_sound(clip, base):
    """The part's sound as 16 kHz mono, or None. Its own picture is taken only from a site that has no separate sound."""
    if not safe_url(clip["url"]): return None
    args = ["yt-dlp", "--no-playlist", "--no-progress", "-f", "ba/b[height<=480]/b", "--download-sections", f"*{clip['start']}-{clip['end']}",
            "--force-keyframes-at-cuts", "--max-filesize", "400M", "-o", base + ".%(ext)s", "--", clip["url"]]
    wav = base + "-heard.wav"
    try:
        subprocess.run(args, check=True, capture_output=True, timeout=300)
        got = next(os.path.join(os.path.dirname(base), f) for f in sorted(os.listdir(os.path.dirname(base))) if f.startswith(os.path.basename(base) + "."))
        subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", got, "-vn", "-ac", "1", "-ar", "16000", wav], check=True, capture_output=True, timeout=300)
    except (subprocess.CalledProcessError, subprocess.TimeoutExpired, StopIteration) as error:
        print(f"hear: {clip['url']} {str(getattr(error, 'stderr', '') or error)[-300:]}", file=sys.stderr)
        return None
    return wav


def main(clips_path, out_path):
    clips, tmp = json.load(open(clips_path, encoding="utf-8")), tempfile.mkdtemp(prefix="news-hear-")
    try:
        with ThreadPoolExecutor(3) as pool: wavs = list(pool.map(lambda row: take_sound(row[1], os.path.join(tmp, f"c{row[0]}")), enumerate(clips)))
        heard = [[] for _ in clips]
        if any(wavs):
            from faster_whisper import WhisperModel
            for name in MODELS:
                model = WhisperModel(name, device="cpu", compute_type="int8")
                for k, wav in enumerate(wavs):
                    if wav: heard[k].append(" ".join(s.text.strip() for s in model.transcribe(wav)[0])[:6000])
        json.dump([{**{k: clip[k] for k in ("url", "start", "end")}, "ok": bool(wav), "heard": h} for clip, wav, h in zip(clips, wavs, heard)],
                  open(out_path, "w", encoding="utf-8"), ensure_ascii=False)
    finally: shutil.rmtree(tmp, ignore_errors=True)


if __name__ == "__main__": main(*sys.argv[1:])
