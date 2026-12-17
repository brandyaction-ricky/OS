/** On a full load of a 영상 step screen (기획 · 제작 · 최종 검토 · 업로드 · 쇼츠) the session asks for the project beside the profile
 *  (대표 12-17 「페이지별 로딩 속도」: it waited for the profile first). */
export function firstProjectRead(pathname: string, search: string) {
  if (!/^\/content\/(plan|make|final-check|upload|shorts)$/.test(pathname)) return null;
  const id = new URLSearchParams(search).get("project");
  return id && /^[\w-]{1,80}$/.test(id) ? `/api/v1/content/youtube/projects/${id}` : null;
}
