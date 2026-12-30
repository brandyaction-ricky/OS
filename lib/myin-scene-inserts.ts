// 장면에 그림 · 영상 넣기 (개발 요청 2026-12-30): a PD's own picture or clip shown in place of what one scene draws. It is kept on the run beside
// the storyboard, never in it, so a storyboard written again keeps it: each time the scene is found again by where it starts.
import { sceneNow } from "./myin-scene-notes.ts";

/** The scene as it was when the file was put in: its number, the words it starts on, and the storyboard they belong to. */
export interface SceneInsert { n: number; key: string; storyboardAt: string; path: string; bytes: number; by: string; name: string; at: string }
type Scenes = Record<string, unknown>[];

/** Where a scene starts: its 시작 문구, or in an r16 plan the sentence it starts at (「p3s1」; the other renderers' `from` is seconds). */
export const sceneKey = (scene: Record<string, unknown> | undefined) => String(scene?.at || (typeof scene?.from === "string" ? scene.from : ""));
/** The scene number a kept file belongs to in this storyboard; null when no scene starts there any more. */
export const insertScene = (insert: SceneInsert, scenes: Scenes, storyboardAt: string) =>
  sceneNow({ runId: "", n: insert.n, at: insert.key, type: "", storyboardAt: insert.storyboardAt, sheetsAt: "" }, scenes.map((scene) => ({ at: sceneKey(scene) })), storyboardAt);
export const isVideo = (path: string) => /\.(mp4|mov)$/i.test(path);

/** The list with one more file; the one that was in the same scene goes. */
export const putInsert = (inserts: SceneInsert[], added: SceneInsert, scenes: Scenes, storyboardAt: string) =>
  [...inserts.filter((insert) => insertScene(insert, scenes, storyboardAt) !== insertScene(added, scenes, storyboardAt)), added];

/** What a new voice's run takes over. A changed 원고 numbers its sentences again, so an r16 place (「p3s1」) may be other words now: it is asked for again. */
export const carryInserts = (inserts: SceneInsert[], r16: boolean): SceneInsert[] => r16 ? inserts.map((insert) => ({ ...insert, key: "", storyboardAt: "" })) : inserts;

/** The storyboard a render PC gets: `insert` on each scene that has a file. Two files on one scene (scenes that merged): the later one. */
export function withInserts<T extends { scenes: Scenes }>(story: T, storyboardAt: string, files: (SceneInsert & { url: string })[]): T {
  const byScene = new Map([...files].sort((a, b) => a.at.localeCompare(b.at)).map((file) => [insertScene(file, story.scenes, storyboardAt), file]));
  return { ...story, scenes: story.scenes.map((scene, i) => { const file = byScene.get(i + 1); return file ? { ...scene, insert: { url: file.url, file: file.path.split("/").pop()! } } : scene; }) };
}
