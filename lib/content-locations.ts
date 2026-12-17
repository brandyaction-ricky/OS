// 콘텐츠 위치 (2026-12-16 수정 요청): the folders OS saves into by itself and the fixed documents it reads, kept in ONE company setting
// instead of in code. Moving or renaming a folder in 회사 문서 rewrites the saved paths under it, so the next reorganisation needs no
// code change or redeploy. While documents move, the old path is still read (previous) and the same document id shows once;
// new documents go only to the current path. Fixed documents are kept by id, never found again by title.

export const CONTENT_LOCATION_SETTING_KEY = "content_locations";

export const FOLDER_DEFAULTS = {
  scriptDrafts: "03_Content/롱폼/스크립트/02_초안",
  archive: "03_Content/레퍼런스",
  thumbnailLog: "03_Content/썸네일결정로그",
  ideaInbox: "01_Raw/아이디어인박스",
  productReviews: "02_Wiki/상품후기",
  insights: "01_Raw/개인인사이트",
  phoneCaptures: "01_Raw/폰캡처",
  performanceReports: "콘텐츠/성과/주간리포트",
} as const;
export type FolderKey = keyof typeof FOLDER_DEFAULTS;
export const FOLDER_LABELS: Record<FolderKey, string> = {
  scriptDrafts: "롱폼 원고 초안", archive: "텔레그램 레퍼런스", thumbnailLog: "썸네일 결정 로그", ideaInbox: "아이디어 인박스",
  productReviews: "상품 후기", insights: "개인 인사이트", phoneCaptures: "폰 캡처", performanceReports: "콘텐츠 성과 주간 리포트",
};

/** Fixed documents, by id. Each has the title and folders it was found by once, to pin it the first time. */
export const FIXED_DOCS = {
  youtubeMap: { title: "유튜브 채널 지도", label: "유튜브 채널 지도", folders: ["02_Wiki/콘텐츠/채널운영"] },
  instagramMap: { title: "인스타그램 계정 지도", label: "인스타그램 계정 지도", folders: ["02_Wiki/콘텐츠/채널운영/인스타그램"] },
  classroomPolicy: { title: "네 교실 유튜브 운영 기준 대조표와 영상 검토표", label: "네 교실 공통 검토표", folders: ["마케팅/콘텐츠"] },
  scriptProcess: { title: "원고 공정 정본", label: "원고 공정 정본", folders: [] },
  scriptStructure: { title: "원고 구조 정본", label: "원고 구조 정본", folders: [] },
  scriptTone: { title: "원고 말투 정본", label: "원고 말투 정본", folders: [] },
  scriptReview: { title: "원고 검수 정본", label: "원고 검수 정본", folders: [] },
  packagingProcedure: { title: "패키징_절차", label: "패키징_절차", folders: [] },
} as const;
/** The four 원고 정본, in the order of SCRIPT_CANON. */
export const SCRIPT_CANON_KEYS = ["scriptProcess", "scriptStructure", "scriptTone", "scriptReview"] as const satisfies readonly FixedDocKey[];

/** The one document to pin the first time: the single one with the title in its known folders, else the single one anywhere. */
export function pinCandidate(key: FixedDocKey, rows: Array<{ id: string; folder: string; title: string }>) {
  const named = rows.filter(row => row.title === FIXED_DOCS[key].title);
  const known = named.filter(row => (FIXED_DOCS[key].folders as readonly string[]).includes(row.folder));
  return known.length === 1 ? known[0].id : !known.length && named.length === 1 ? named[0].id : null;
}
export type FixedDocKey = keyof typeof FIXED_DOCS;

export interface FolderLocation { path: string; previous: string[] }
export interface ContentLocations { folders: Record<FolderKey, FolderLocation>; docs: Partial<Record<FixedDocKey, string>> }

const PREVIOUS_KEPT = 5;
const cleanPath = (value: unknown) => typeof value === "string" ? value.trim().replace(/^\/+|\/+$/g, "") : "";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The stored setting with every missing folder at its default; unreadable values are dropped. */
export function withLocationDefaults(raw: unknown): ContentLocations {
  const stored = raw && typeof raw === "object" ? raw as { folders?: Record<string, { path?: unknown; previous?: unknown }>; docs?: Record<string, unknown> } : {};
  const folders = Object.fromEntries((Object.keys(FOLDER_DEFAULTS) as FolderKey[]).map(key => {
    const row = stored.folders?.[key];
    const path = cleanPath(row?.path) || FOLDER_DEFAULTS[key];
    const previous = (Array.isArray(row?.previous) ? row.previous : []).map(cleanPath).filter(item => item && item !== path).slice(0, PREVIOUS_KEPT);
    return [key, { path, previous: [...new Set(previous)] }];
  })) as Record<FolderKey, FolderLocation>;
  const docs = Object.fromEntries(Object.entries(stored.docs ?? {}).filter(([key, id]) => key in FIXED_DOCS && typeof id === "string" && UUID.test(id))) as ContentLocations["docs"];
  return { folders, docs };
}

const under = (folder: string, root: string) => folder === root || folder.startsWith(`${root}/`);

/** A folder moved from → to: every saved path at or under it follows, and its old path is still read while documents move. */
export function remapLocations(locations: ContentLocations, from: string, to: string) {
  const source = cleanPath(from), target = cleanPath(to);
  const changed: FolderKey[] = [];
  if (!source || !target || source === target) return { next: locations, changed };
  const folders = { ...locations.folders };
  for (const key of Object.keys(folders) as FolderKey[]) {
    const { path, previous } = folders[key];
    if (!under(path, source)) continue;
    const moved = target + path.slice(source.length);
    folders[key] = { path: moved, previous: [...new Set([path, ...previous])].filter(item => item !== moved).slice(0, PREVIOUS_KEPT) };
    changed.push(key);
  }
  return { next: { ...locations, folders }, changed };
}

/** Where to read: the current path first, then the old ones. */
export const readRoots = (location: FolderLocation) => [location.path, ...location.previous];

/** A folder under an old root shown under the current root, so one video's versions stay one group while they move. */
export function currentFolder(location: FolderLocation, folder: string) {
  for (const old of location.previous) if (under(folder, old) && !under(folder, location.path)) return location.path + folder.slice(old.length);
  return folder;
}

/** Documents read from several roots: each id once, the copy under the current path winning. */
export function uniqueById<T extends { id: string }>(rows: T[]) {
  const seen = new Map<string, T>();
  for (const row of rows) if (!seen.has(row.id)) seen.set(row.id, row);
  return [...seen.values()];
}
