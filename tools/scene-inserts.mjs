// 장면에 그림 · 영상 넣기 (개발 요청 2026-12-30): the files a PD put in scenes, taken into the run's work folder and made one 1920×1080 picture (PNG)
// or silent 30 fps clip each, so every renderer shows them the same way in the sheets, the preview and the full video. A picture of about 16:9
// fills the screen; any other shape is shown whole above the subtitles, on a blurred copy of itself. The renderers read scene.insert as a path.
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, renameSync, rmSync } from "node:fs";
import path from "node:path";

const SECONDS = 60;   // no scene is that long
const BOX = { w: 1760, h: 850, y: 465 };   // above the subtitle bar, which starts at 886–925 in the three renderers

/** The filter for a w×h picture (as it is seen, after its rotation). Transparent parts are white, as a cut-out drawing is meant to be seen. */
export function fitFilter(w, h, video) {
  const flat = video ? "[0:v]null" : `color=white:s=${w}x${h}[paper];[0:v]format=rgba[art];[paper][art]overlay=format=auto:shortest=1,format=rgb24`;
  const fill = "scale=1920:1080:force_original_aspect_ratio=increase:flags=lanczos,crop=1920:1080";
  const end = `setsar=1${video ? ",fps=30,format=yuv420p" : ""}`;
  if (w / h >= 1.7 && w / h <= 1.86) return `${flat},${fill},${end}`;
  return `${flat},split[a][b];[a]${fill},scale=48:27:flags=area,boxblur=5:2,scale=1920:1080:flags=bicubic[bg];[b]scale=${BOX.w}:${BOX.h}:force_original_aspect_ratio=decrease:force_divisible_by=2:flags=lanczos[fg];[bg][fg]overlay=(W-w)/2:${BOX.y}-h/2,${end}`;
}

/** Makes `out` (.png or .mp4) from an uploaded file. */
export function fitInsert(raw, out) {
  const ff = (...args) => execFileSync("ffmpeg", ["-y", "-v", "error", "-nostdin", ...args]);
  const video = out.endsWith(".mp4"), first = `${out}.first.png`, part = out.replace(/(\.\w+)$/, ".part$1");
  try {
    ff("-i", raw, "-frames:v", "1", "-update", "1", first);   // ffmpeg turns a phone's photo or clip upright here; its size is read after that
    const [w, h] = execFileSync("ffprobe", ["-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height", "-of", "csv=p=0", first], { encoding: "utf8" }).trim().split(",").map(Number);
    ff("-i", video ? raw : first, "-filter_complex", fitFilter(w, h, video), "-an", ...(video ? ["-t", String(SECONDS), "-c:v", "libx264", "-preset", "veryfast", "-crf", "17", "-movflags", "+faststart"] : ["-frames:v", "1", "-update", "1"]), part);
    renameSync(part, out);
  } finally { for (const file of [first, part]) rmSync(file, { force: true }); }
}

/** A photo for the picture place of a phone or shop page (scene.photo): upright, no larger than needed; the renderer cuts it to the place. */
const fitPhoto = (raw, out) => execFileSync("ffmpeg", ["-y", "-v", "error", "-nostdin", "-i", raw, "-frames:v", "1", "-update", "1", "-vf", "scale=w='min(1600,iw)':h=-2:flags=lanczos", out]);

/** Every scene's insert or photo → the path of its finished file; a file already made for this run is used again. `fetchTo(url, file)` downloads one. */
export async function takeInserts(story, work, fetchTo) {
  for (const [i, scene] of (story?.scenes ?? []).entries()) {
    const place = scene.photo?.url ? "photo" : "insert", file = scene[place];
    if (!file?.url) continue;
    const dir = path.join(work, "inserts"), raw = path.join(dir, path.basename(file.file));
    const out = path.join(dir, `${path.parse(raw).name}.${place === "photo" ? "photo" : "fit"}${/\.(mp4|mov)$/i.test(raw) ? ".mp4" : ".png"}`);
    if (!existsSync(out)) {
      mkdirSync(dir, { recursive: true });
      try { await fetchTo(file.url, raw); (place === "photo" ? fitPhoto : fitInsert)(raw, out); }
      catch (error) { throw Object.assign(new Error(`${i + 1}번 장면에 넣은 파일: ${error.message}`), { code: "SCENE_INSERT_FAILED", lines: [`${i + 1}번 장면에 넣은 파일을 열지 못했어요`] }); }
      finally { rmSync(raw, { force: true }); }
    }
    scene[place] = out;
  }
}
