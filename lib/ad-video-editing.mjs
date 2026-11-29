/** Shared by the editor, signed render plan and offline renderer. No copy is invented. */
export function adCaptionBeats(text, duration) {
  if (!Number.isFinite(duration) || duration <= 0) throw Object.assign(new Error("Invalid scene duration"), { code: "SHORTFORM_RANGE_INVALID" });
  const chunks = [];
  for (const line of String(text).trim().split(/\n+/)) {
    let current = "";
    for (const word of line.trim().split(/\s+/).filter(Boolean)) {
      const letters = Array.from(word);
      while (letters.length > 24) {
        if (current) { chunks.push(current); current = ""; }
        chunks.push(letters.splice(0, 24).join(""));
      }
      const tail = letters.join("");
      if (Array.from(current + (current ? " " : "") + tail).length > 24) {
        chunks.push(current); current = tail;
      } else current += (current ? " " : "") + tail;
    }
    if (current) chunks.push(current);
  }
  if (!chunks.length) return [];
  // Reading budget, not forced-aligned speech. Never speed up or truncate audio.
  const minimums = chunks.map(chunk => Math.max(1.1, Array.from(chunk.replace(/\s/g, "")).length / 9 + .2));
  const minimum = minimums.reduce((sum, seconds) => sum + seconds, 0);
  if (minimum > duration + .001) throw Object.assign(new Error("Caption needs more reading time"), { code: "SHORTFORM_CAPTION_TOO_FAST" });
  let start = 0;
  return chunks.map((chunk, index) => {
    const end = index === chunks.length - 1 ? duration : start + minimums[index] / minimum * duration;
    const beat = { text: chunk, start, end }; start = end; return beat;
  });
}

export function auditAdVideo(scenes, duration) {
  let elapsed = 0;
  const warnings = [], blockers = [];
  const timeline = scenes.map((scene, index) => {
    const seconds = index === scenes.length - 1 ? duration - elapsed : scene.seconds;
    elapsed += seconds;
    const name = `장면 ${index + 1}`;
    if (seconds > 4.5) warnings.push(`${name}: ${Number(seconds.toFixed(1))}초 동안 같은 소재가 보여요. AI로 장면을 다시 구성하거나 다른 소재로 나눠 보세요.`);
    if (index === 0 && seconds > 3) warnings.push("첫 장면은 2~3초 안에 핵심 메시지를 전달하도록 줄여 보세요.");
    if (index === scenes.length - 1 && seconds < 2) warnings.push("마지막 행동 유도는 읽을 수 있도록 2초 이상 확보해 주세요.");
    if (Array.from((scene.voice ?? "").replace(/\s/g, "")).length > seconds * 6) warnings.push(`${name}: 내레이션이 빠듯해요. 대본을 줄이거나 시간을 늘려 주세요.`);
    if (index > 0 && scene.assetId && scene.assetId === scenes[index - 1].assetId) warnings.push(`${name}: 앞 장면과 같은 이미지예요. 다른 구도나 실제 사용 화면을 권장해요.`);
    let beats = [];
    if (!scene.diagram) {
      try { beats = adCaptionBeats(scene.text, seconds); }
      catch { blockers.push(`${name}: 자막을 읽을 시간이 부족해요. 문구를 줄이거나 장면 시간을 늘려 주세요.`); }
    }
    return { seconds, beats, motion: scene.diagram ? "도식 원본" : ["천천히 확대", "가로 이동", "천천히 축소", "세로 이동"][index % 4] };
  });
  return { warnings, blockers, timeline };
}
