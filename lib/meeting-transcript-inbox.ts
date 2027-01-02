// 회의 녹음은 메뉴를 옮겨도 이어진다(리키님 #177 이어받기, 2026-10-31). 받아쓴 구간은 그 회의 화면이 열려 있으면
// 메모에 바로 붙고, 아니면 여기서 기다렸다가 그 회의로 돌아오면 순서대로 한 번에 붙는다. 붙이지 못한 글은 남는다.
/** A segment that could not be transcribed leaves this line in the notes, in its place, so a gap is never silent (2026-12-30 요청). */
export const segmentGap = (no: number, seconds: number) => `[${no}구간 받아쓰기 실패 · 약 ${Math.max(1, Math.round(seconds / 60))}분 분량이 빠져 있음]`;
/** The same segment transcribed after 「다시 시도」: placeTranscript puts it where its gap line is. */
export const segmentRetried = (no: number, text: string) => `[${no}구간 다시 받아씀]\n${text}`;
export const hasTranscriptGap = (notes: string) => /\[\d+구간 받아쓰기 실패/.test(notes);
/** Adds a transcript to the notes: at the end, or over its own gap line (the last one, as a second recording counts from 1 again). */
export function placeTranscript(notes: string, text: string) {
  const retried = /^\[(\d+)구간 다시 받아씀\]\n([\s\S]*)$/.exec(text);
  const gap = retried ? [...notes.matchAll(new RegExp(`\\[${retried[1]}구간 받아쓰기 실패[^\\]]*\\]`, "g"))].at(-1) : undefined;
  return retried && gap ? notes.slice(0, gap.index) + retried[2] + notes.slice(gap.index + gap[0].length) : [notes, text].filter(Boolean).join("\n\n");
}

export function createTranscriptInbox() {
  const waiting = new Map<string, string[]>();
  return {
    push(meetingId: string, text: string) { waiting.set(meetingId, [...(waiting.get(meetingId) ?? []), text]); },
    /** Appends what waits for this meeting in order; whatever append refuses stays for the next try. Returns how many still wait. */
    flush(meetingId: string, append: (text: string) => boolean) {
      const left = (waiting.get(meetingId) ?? []).filter(text => !append(text));
      if (left.length) waiting.set(meetingId, left); else waiting.delete(meetingId);
      return left.length;
    },
    count(meetingId: string) { return waiting.get(meetingId)?.length ?? 0; },
    clear() { waiting.clear(); },
  };
}
