import { adCaptionBeats } from "./ad-video-editing.mjs";

// 광고 영상 → 웹 숏폼 (2026-12-02 기능 QA 요청): the ad's scenes drawn by tools/web-short instead of the ffmpeg ad rhythm, which shrank
// the picture, laid a silent track and put the caption on the character's body. Each scene image fills the frame (photo); the
// caption runs at the top, where the generated scenes keep background; the last seconds of the last scene turn into the action card.
// No opening title: over a full-frame character it sat on the face for the whole first scene (preview 12-02).
export const AD_ENDCARD_SECONDS = 3;
const letters = text => text.replace(/\s/g, "").length;

/** The frame's fixed title as two lines: the lines as written, or one line cut at the space nearest its middle. */
export function adLookTitle(title = "") {
  const lines = String(title).split(/\n+/).map(l => l.trim()).filter(Boolean);
  if (lines.length !== 1 || lines[0].length <= 8 || !lines[0].includes(" ")) return lines.slice(0, 2);
  const t = lines[0], cuts = [...t.matchAll(/ /g)].map(m => m.index), at = cuts.reduce((best, c) => Math.abs(c - t.length / 2) < Math.abs(best - t.length / 2) ? c : best, cuts[0]);
  return [t.slice(0, at), t.slice(at + 1)];
}

/**
 * scenes: [{ seconds, text, photo }] in order → the web short's story.json.
 * look (광고 화면 틀, 대표 2026-12-09 「광고쪽」): "letterbox" | "toon" draw the same scenes in that short format's frame — the title fixed on
 * top, each scene's picture in the band, the caption in the format's own style, and the action card inside the frame (more, kind "ad").
 */
export function adWebStory({ scenes, name, line, button = "자세히 보기", look, title }) {
  let at = 0;
  const out = [], subtitles = [];
  scenes.forEach((scene, index) => {
    const from = at, to = at + scene.seconds;
    at = to;
    const last = index === scenes.length - 1, card = last ? Math.max(from, to - AD_ENDCARD_SECONDS) : to;
    if (card > from) out.push({ type: look ? "panel" : "photo", from, to: card, photo: scene.photo });
    if (last && look) out.push({ type: "more", kind: "ad", from: card, to, lines: [name.slice(0, 24), ...(line ? [line.slice(0, 40)] : [])], button });
    else if (last) out.push({ type: "endcard", from: card, to, photo: scene.photo, name: name.slice(0, 24), ...(line ? { line: line.slice(0, 40) } : {}), button });
    for (const beat of adCaptionBeats(scene.text, scene.seconds)) {
      // a frame's caption is one short line (toon 12 letters, letterbox 11): a longer beat is cut at spaces into even lines (a word joins
      // the line only when that brings it nearer the even length, so 「왜」 leads the next line instead of trailing) and timed by letters
      const max = look === "toon" ? 12 : 11, n = letters(beat.text), even = n / Math.ceil(n / max);
      const parts = look ? beat.text.split(" ").filter(Boolean).reduce((all, w) => {
        const l = letters(all.at(-1) ?? ""), m = l + letters(w);
        if (l && m <= max && Math.abs(m - even) < Math.abs(l - even)) all[all.length - 1] += ` ${w}`; else all.push(w); return all; }, []) : [beat.text];
      const total = letters(parts.join("")) || 1; let t = from + beat.start;
      for (const part of parts) {
        const end = t + (beat.end - beat.start) * letters(part) / total;
        // in a frame the action card takes the caption's place (one text at a time); the plain ad keeps its caption on top of the card
        if (!look || t < card - 0.3) subtitles.push([t, look ? Math.min(end, card) : end, part]);
        t = end;
      }
    }
  });
  // grade "none": the scene pictures stay as drawn (letterbox grades its stock photos)
  return { ...(look ? { look, grade: "none", title: { lines: adLookTitle(title).map(text => [{ text }]) } } : {}), duration: at, scenes: out, subtitles };
}

/** The web short's design with the ad's own: the picture as drawn (no veil), the caption larger and near the top. */
export function adWebTheme(theme) {
  return { ...theme, photo: { ...theme.photo, veil: "rgba(0,0,0,0)", saturate: 1, contrast: 1 },
    subtitle: { ...theme.subtitle, bottom: theme.frame.h - 290 }, type: { ...theme.type, subtitle: 60 } };
}
