export interface AdCaptionBeat { text: string; start: number; end: number }
export function adCaptionBeats(text: string, duration: number): AdCaptionBeat[];
export function auditAdVideo(scenes: readonly { seconds: number; text: string; voice?: string; assetId?: string; diagram?: unknown }[], duration: number): {
  warnings: string[]; blockers: string[];
  timeline: { seconds: number; beats: AdCaptionBeat[]; motion: string }[];
};
