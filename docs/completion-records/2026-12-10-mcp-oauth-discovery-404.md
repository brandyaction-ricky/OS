# claude.ai 커넥터 연결: 로그인 안내 주소는 '없음'으로 답한다

- 작업: claude.ai에서 [내 AI 연결] 주소로 커스텀 커넥터를 추가하면 연결 오류가 나던 문제.
- 작업 브랜치: `codex/mcp-oauth-discovery-404-20261210`
- 기반: `32b9ef16` (2026-12-10 main).
- 변경 범위: `app/.well-known/[...path]/route.ts` 추가, `tests/remote-mcp.test.mjs`에 검증 1건.
- 제외: `/api/mcp` 동작, 연결 키 방식, DB, 환경 변수, 운영 배포.

MCP 클라이언트는 서버에 OAuth 로그인이 있는지 `/.well-known/oauth-protected-resource`, `oauth-authorization-server`, `openid-configuration`에서 확인한다. OS에는 OAuth가 없고 키는 `/api/mcp?key=` 주소에 실린다. 그런데 이 주소들을 `app/(os)/[stage]/[page]`가 받아 홈 화면(200, HTML)으로 답해서, claude.ai가 로그인 정보를 읽지 못하고 연결을 멈춘 것으로 본다. 이제 `/.well-known/` 아래 모든 주소는 404 JSON으로 답한다. `public/.well-known`에 파일을 두면 그 파일이 먼저 나간다.

## 검증

- 단위: 세 주소의 GET·POST가 404 JSON인지 확인하는 검증 추가. 전체 2,195건 중 실패 0 (2,182 통과, 13 조건부 제외).
- 로컬 개발 서버(운영 설정값 없이): 세 주소와 `/.well-known/oauth-protected-resource/api/mcp`가 Accept와 관계없이 404. `/api/mcp` GET 200, 이벤트 스트림 요청 405, `tools/list` 200으로 전과 같음. `/organization/tasks` 화면 200.
- 타입 검사 통과, 바꾼 파일 lint 통과.
- 하지 않음: 로컬 전체 빌드(운영 설정값을 쓰지 않으려고 Preview 빌드에 맡김), claude.ai에서 실제 커넥터 추가(운영 배포 뒤 사람 확인).

## 배포·기록

운영 배포 없음. main 병합 및 Production 배포에는 대상·영향을 지정한 별도 승인이 필요하다. 개발 관리에 쓸 수 있는 승인 연결이 없어 OS 개발 기록 동기화는 대기 중이다.
