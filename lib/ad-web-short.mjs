import { adCaptionBeats } from "./ad-video-editing.mjs";

// 광고 영상 → 웹 숏폼 (2026-12-02 기능 QA 요청): the ad's scenes drawn by tools/web-short instead of the ffmpeg ad rhythm, which shrank
// the picture, laid a silent track and put the caption on the character's body. Each scene image fills the frame (photo); the
// caption runs at the top, where the generated scenes keep background; the last seconds of the last scene turn into the action card.
// No opening title: over a full-frame character it sat on the face for the whole first scene (preview 12-02).
export const AD_ENDCARD_SECONDS = 3;

/** scenes: [{ seconds, text, photo }] in order → the web short's story.json. */
export function adWebStory({ scenes, name, line, button = "자세히 보기" }) {
  let at = 0;
  const out = [], subtitles = [];
  scenes.forEach((scene, index) => {
    const from = at, to = at + scene.seconds;
    at = to;
    const last = index === scenes.length - 1, card = last ? Math.max(from, to - AD_ENDCARD_SECONDS) : to;
    if (card > from) out.push({ type: "photo", from, to: card, photo: scene.photo });
    if (last) out.push({ type: "endcard", from: card, to, photo: scene.photo, name: name.slice(0, 24), ...(line ? { line: line.slice(0, 40) } : {}), button });
    for (const beat of adCaptionBeats(scene.text, scene.seconds)) subtitles.push([from + beat.start, from + beat.end, beat.text]);
  });
  return { duration: at, scenes: out, subtitles };
}

/** The web short's design with the ad's own: the picture as drawn (no veil), the caption larger and near the top. */
export function adWebTheme(theme) {
  return { ...theme, photo: { ...theme.photo, veil: "rgba(0,0,0,0)", saturate: 1, contrast: 1 },
    subtitle: { ...theme.subtitle, bottom: theme.frame.h - 290 }, type: { ...theme.type, subtitle: 60 } };
}
