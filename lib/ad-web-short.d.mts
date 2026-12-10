export const AD_ENDCARD_SECONDS: number;
export function adLookTitle(title?: string): string[];
export function adWebStory(input: { scenes: readonly { seconds: number; text: string; photo: string }[]; name: string; line?: string; button?: string; look?: "letterbox" | "toon"; title?: string }): Record<string, unknown>;
export function adWebTheme<T extends Record<string, unknown>>(theme: T): T;
