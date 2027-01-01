import { z } from "zod";
import { kosisInputSchema } from "../kosis.ts";

const documentId = z.string().uuid();

export const MCP_TOOLS = [
  {
    name: "query_statistics",
    description: "KOSIS 공식 통계를 읽기 전용으로 조회합니다. search로 표를 찾고 metadata(ITM·PRD·UNIT·SOURCE)로 대상·항목·단위를 확인한 뒤 data로 실제 수치를 조회하세요. query에는 공개 검색어만 넣고 회사 문서·개인정보를 보내지 마세요. 수치·단위·시점·출처를 함께 인용하고 자동 저장·사업 판단은 하지 않습니다.",
    inputSchema: {
      type: "object", properties: {
        action: { type: "string", enum: ["search", "metadata", "data"] }, query: { type: "string", minLength: 2, maxLength: 120 },
        page: { type: "integer", minimum: 1, maximum: 100 }, limit: { type: "integer", minimum: 1, maximum: 20 }, sort: { type: "string", enum: ["RANK", "DATE"] },
        orgId: { type: "string" }, tblId: { type: "string" }, type: { type: "string", enum: ["TBL", "ORG", "PRD", "ITM", "UNIT", "SOURCE"] },
        itmId: { type: "string" }, objL1: { type: "string" }, objL2: { type: "string" }, objL3: { type: "string" }, objL4: { type: "string" }, objL5: { type: "string" }, objL6: { type: "string" }, objL7: { type: "string" }, objL8: { type: "string" },
        prdSe: { type: "string", enum: ["Y", "M", "Q", "S", "D", "F", "IR"] }, newEstPrdCnt: { type: "integer", minimum: 1, maximum: 12 },
      }, required: ["action"], additionalProperties: false,
    },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true },
  },
  {
    name: "list_canonical_rule_jobs",
    description: "이 키 소유자의 정본 규칙 추출 구독 대기열을 읽습니다. knowledge.read·records.write 범위가 필요합니다. nextAfter가 있으면 after_run_id로 전달해 다음 페이지를 확인합니다. runs가 비어 있어도 nextAfter가 있으면 계속 조회합니다.",
    inputSchema: {type:"object",properties:{after_run_id:{type:"string",format:"uuid"}},additionalProperties:false},
    annotations:{readOnlyHint:true,destructiveHint:false,idempotentHint:true,openWorldHint:false},
  },
  {
    name: "process_canonical_rule_job",
    description: "정본 규칙 작업을 claim으로 선점하고 받은 원문 지시서로 규칙 JSON을 만든 뒤 complete로 저장합니다. 규칙은 자동 확정되지 않습니다. 실패 시 fail을 호출합니다.",
    inputSchema: {type:"object",properties:{action:{type:"string",enum:["claim","complete","fail"]},run_id:{type:"string",format:"uuid"},result:{type:"object"},model:{type:"string"}},required:["action","run_id"],additionalProperties:false},
    annotations:{readOnlyHint:false,destructiveHint:false,idempotentHint:false,openWorldHint:false},
  },
  {
    name: "list_youtube_ai_jobs",
    description: "이 키 주인이 유튜브 ② 원고·③ 영상 제작·⑦ 유튜브 관리 화면에서 요청한 AI 작업(원고 작성, 화면 설계와 발음 검토, 마이인 기획표, 발행키트, 이미지 광고) 대기열을 읽습니다. knowledge.read·records.write 범위가 필요합니다. 작업이 있으면 process_youtube_ai_job으로 하나씩 처리합니다.",
    inputSchema: {type:"object",properties:{image_text_only:{type:"boolean",description:"이미지 광고 기획·카피 전용으로 표시된 직원 작업만 가져옵니다."}},additionalProperties:false},
    annotations:{readOnlyHint:true,destructiveHint:false,idempotentHint:true,openWorldHint:false},
  },
  {
    name: "process_youtube_ai_job",
    description: "유튜브 AI 작업을 claim으로 가져가 받은 지시대로 결과 JSON을 만든 뒤 complete(job_id, lease, model, result, report)로 제출합니다. report는 사람이 먼저 읽는 결론 한 줄 · 한 일 · 근거 · 정본 점검입니다. OS가 형식을 검사해 틀린 곳을 돌려주면 고쳐 다시 complete 합니다. 처리할 수 없으면 fail에 reason을 적습니다. 승인·업로드·게시는 하지 않습니다. 썸네일 후보 작업은 그림마다 upload(mime_type, file_size)로 받은 upload_url에 파일을 PUT 한 뒤 add(candidate)로 등록하고, 다 올리면 complete 합니다. 기획안 · 썸네일 후보 · 다시 뽑기 작업에서 참고 영상이 모자라면 search(stage 1~4, queries 문장 1~4개; 4단계는 queries 없이)로 OS가 더 찾아 줍니다.",
    inputSchema: {type:"object",properties:{action:{type:"string",enum:["claim","complete","fail","upload","add","search"]},stage:{type:"integer",minimum:1,maximum:4},queries:{type:"array",items:{type:"string"},maxItems:4},job_id:{type:"string",format:"uuid"},lease:{type:"string",format:"uuid"},model:{type:"string"},result:{type:"object"},mime_type:{type:"string",enum:["image/png","image/jpeg"]},file_size:{type:"integer"},candidate:{type:"object"},report:{type:"object",properties:{conclusion:{type:"string"},did:{type:"array",items:{type:"string"}},evidence:{type:"array",items:{type:"string"}},canon:{type:"string"}},required:["conclusion"],additionalProperties:false},reason:{type:"string"}},required:["action","job_id"],additionalProperties:false},
    annotations:{readOnlyHint:false,destructiveHint:false,idempotentHint:false,openWorldHint:false},
  },
  {
    name: "image_creative_asset",
    description: "내 AI가 가져간 이미지 광고 작업에 구독 도구로 만든 그림을 넣습니다. prepare(job_id, lease, mime_type, file_size)로 받은 signedUrl에 해당 파일을 PUT한 다음 commit(job_id, lease, path, receipt)합니다. 실제 파일·크기·소유자를 확인한 뒤 반환된 path,w,h만 결과에 사용하세요. 새 AI API 호출·소재 승인·광고 집행은 하지 않습니다.",
    inputSchema: { type: "object", properties: { action: { type: "string", enum: ["prepare", "commit"] }, job_id: { type: "string", format: "uuid" }, lease: { type: "string", format: "uuid" }, mime_type: { type: "string", enum: ["image/png", "image/jpeg"] }, file_size: { type: "integer", minimum: 1, maximum: 5242880 }, path: { type: "string" }, receipt: { type: "string", format: "uuid" } }, required: ["action", "job_id", "lease"], additionalProperties: false },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
  },
  {
    name: "broll_search",
    description: "B-roll 클립 창고(스톡과 우리가 직접 찍은 실사 영상): 장면을 말로 넣으면(예: 「밤 물가 걷는 뒷모습」, 「키보드 치는 손」) 쓸 수 있는 클립 후보를 id · kind(스톡 / 직접 촬영) · scene(장면 설명과 태그) · seconds(길이) · portrait(세로 영상) · fresh(한 번도 안 쓴 촬영본)로 돌려줍니다. 찾는 말은 문장에 나오는 사물 · 행동 · 장소로 넣습니다. 최근 5편에 쓴 촬영본(id 앞 12자리)과 한 사람 얼굴이 크게 잡힌 클립 · 간판 · 번호판이 보이는 클립은 나오지 않습니다(여러 사람이 함께 잡힌 장면은 나옴). skip에는 이미 기획표에 넣은 클립 id를 모두 넣습니다(같은 촬영본을 2장면 쓰면 그 촬영본은 빠짐). kind=stock은 스톡만, kind=own은 직접 촬영만 찾습니다(없으면 둘 다). B-roll 기획표 작업에서 씁니다. 읽기만 합니다. knowledge.read 범위가 필요합니다.",
    inputSchema: { type: "object", properties: { query: { type: "string" }, skip: { type: "array", items: { type: "string" } }, limit: { type: "integer", minimum: 1, maximum: 30 }, kind: { type: "string", enum: ["stock", "own"] } }, required: ["query"], additionalProperties: false },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  },
  {
    name: "get_video_editor",
    description: "영상 편집기(로건 개발 문서 2026-11-03): 완성본이 나온 유튜브 영상 하나를 고치기 전에 읽습니다. view=summary(버전 · 단계), scenes(기획표 장면과 음성 기준 시작 초), subtitles(자막 줄), assets(쓸 수 있는 사진 · 음악 · 효과음 · 도식), orders(아직 열린 최종 검토 피드백), edits(지금 편집 중인 사람과 보낸 편집 주문이 어떻게 됐는지), feed(편집 소식: since 뒤로 주문 들어옴·고치는 중·고친 영상 나옴·못 함·완성본 올라옴을 사람에게 그대로 전할 문장으로. 응답의 now를 다음 since로 써요. 「아직 편집 주문이 안 됐어요」인 최종 검토 피드백은 orders로 읽어 submit_video_edit(feedback_ids)로 주문하거나 decline_video_order(feedback_id)로 못 하는 이유를 남겨요). 진행 상황은 편집 화면이 아니라 이 채팅으로 알려 줘요. 읽기만 하고 아무것도 바꾸지 않습니다. 이 키 주인이 만들었거나 맡은 영상만 읽을 수 있습니다. knowledge.read 범위가 필요합니다.",
    inputSchema: { type: "object", properties: { project_id: { type: "string", format: "uuid" }, view: { type: "string", enum: ["summary", "scenes", "subtitles", "assets", "orders", "edits", "feed"] }, since: { type: "string", format: "date-time" } }, required: ["project_id"], additionalProperties: false },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  },
  {
    name: "submit_video_edit",
    description: "영상 편집기: 사람이 대화로 말한 고칠 점을 편집 주문으로 냅니다. get_video_editor로 읽은 기획표를 고쳐 storyboard 전체로 보내거나, 자막 줄만 고칠 때는 subtitles(i = subtitles 보기의 줄 번호, text = 새 자막)를 보냅니다. text는 사람이 한 말 그대로, meaning은 AI가 이해한 뜻(무엇을 어떻게 바꿨는지)입니다. 최종 검토 피드백에 답하는 주문이면 feedback_ids를 적습니다. 편집 화면에서 손으로 하는 것(블록 끝 끌기 · 구간 지우기 · 대사 넣기 · 사진 덱 · 자막 줄 · 효과음 · 장면 칸)을 말로 시킬 때는 manual(편집 화면이 쓰는 손 편집 기록, kind 필수)과 그 기록을 만든 버전 version을 보냅니다 — 손 편집은 「완성」을 누를 때 함께 만들어집니다. OS가 새 기획표와 똑같이 검사하고, 걸린 곳을 돌려주면 고쳐서 다시 냅니다. 주문은 그 영상의 편집기를 연 컴퓨터가 받아 후보 버전을 만듭니다. 이 키 주인이 만들었거나 맡은 영상만 됩니다. records.write 범위가 필요합니다.",
    inputSchema: { type: "object", properties: { project_id: { type: "string", format: "uuid" }, text: { type: "string" }, at: { type: "string" }, meaning: { type: "string" }, storyboard: { type: "object" }, subtitles: { type: "array", items: { type: "object", properties: { i: { type: "integer", minimum: 0 }, text: { type: "string" } }, required: ["i", "text"], additionalProperties: false } }, feedback_ids: { type: "array", items: { type: "string", format: "uuid" } }, manual: { type: "object", properties: { kind: { type: "string" } }, required: ["kind"] }, version: { type: "string" } }, required: ["project_id", "text"], additionalProperties: false },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
  },
  {
    name: "decline_video_order",
    description: "영상 편집기: 할 수 없는 편집 주문이나 최종 검토 피드백을 「못 함」으로 돌려보냅니다. reason에 왜 못 하는지 사람이 알아듣게 적습니다(피드백은 「반영 안 함」과 그 이유로 남습니다). order_id나 feedback_id 중 하나는 있어야 합니다. records.write 범위가 필요합니다.",
    inputSchema: { type: "object", properties: { project_id: { type: "string", format: "uuid" }, order_id: { type: "string", format: "uuid" }, feedback_id: { type: "string", format: "uuid" }, reason: { type: "string" } }, required: ["project_id", "reason"], additionalProperties: false },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
  },
  {
    name: "get_upload_studio_task",
    description: "스튜디오 작업: 유튜브 API로 안 되는 최종 화면 · 제목 · 썸네일 테스트 및 비교 · 고정 댓글을, 롱폼을 올린 뒤 이 키 주인의 AI가 본인 크롬의 유튜브 스튜디오에서 대신 넣습니다. project_id 없이 부르면 할 일이 있는 영상 목록(items의 state: ready = 지금 할 것, later = 고정 댓글처럼 공개 뒤에 할 것과 그 시각 from, done · failed · none)을 줍니다. 예약 작업으로 돌릴 때는 이 목록만 읽고 ready가 있을 때만 진행합니다. 한 영상을 할 때는 project_id와 start=true로 불러 작업을 맡고(같은 영상은 한 사람만, 30분), 채널 · 영상 주소 · 최종 화면(위치 · 동영상 요소 · 링크 요소 · 맞춤 메시지 · 클릭 유도문 · 이미지 주소) · 테스트(방식 · A/B/C 제목 · 썸네일 주소) · 고정 댓글 글 · 절차 문서(procedure: get_document로 읽고 그대로 따릅니다)를 받습니다. 이미지 주소는 6시간 동안 내려받을 수 있습니다. 올릴 채널이 아닌 계정이면 먼저 채널을 바꿉니다. missing이 있는 항목은 하지 말고 report_studio_done에 못 함과 그 이유로 남깁니다. 스튜디오의 마지막 저장 · 게시 전에는 사람에게 확인받고, 이미 고정된 다른 댓글이 있으면 바꾸기 전에 사람에게 묻습니다. knowledge.read 범위가 필요합니다.",
    inputSchema: { type: "object", properties: { project_id: { type: "string", format: "uuid" }, start: { type: "boolean" } }, additionalProperties: false },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  },
  {
    name: "report_studio_done",
    description: "스튜디오 작업: 한 항목(item = endscreen 최종 화면 · test 제목 · 썸네일 테스트 · pin 고정 댓글)을 스튜디오에 넣었으면 done=true(테스트는 kind에 건 방식), 못 했으면 done=false와 note에 사람이 알아듣는 이유를 적습니다. 업로드 탭에 「등록됨」이나 「못 함 · 이유」로 보입니다. 지금 할 항목을 모두 보고하면 작업이 풀려 다른 사람이 맡을 수 있습니다. records.write 범위가 필요합니다.",
    inputSchema: { type: "object", properties: { project_id: { type: "string", format: "uuid" }, item: { type: "string", enum: ["endscreen", "test", "pin"] }, done: { type: "boolean" }, note: { type: "string" }, kind: { type: "string" } }, required: ["project_id", "item", "done"], additionalProperties: false },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  },
  {
    name: "search_knowledge",
    description: "브랜디 OS 회사 정본과 이 AI 소유자의 초안에서 관련 근거를 검색합니다. 여러 번 찾을 때는 한 번에 하나씩 부르세요(동시에 부르면 실패할 수 있어요).",
    inputSchema: {
      type: "object",
      properties: {
        query: { type: "string", minLength: 1 },
        top_k: { type: "integer", minimum: 1, maximum: 20 },
        include_my_drafts: { type: "boolean", default: true },
      },
      required: ["query"],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  },
  {
    name: "get_document",
    description: "검색 결과나 쓰기 결과의 문서 원문과 현재 버전을 읽습니다.",
    inputSchema: {
      type: "object",
      properties: { document_id: { type: "string", format: "uuid" } },
      required: ["document_id"],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  },
  {
    name: "list_skills",
    description: "실행 가능한 회사 Skill과 이 AI 소유자의 개인 Skill을 시작 조건·결과물 요약과 함께 조회합니다.",
    inputSchema: {
      type: "object",
      properties: {
        query: { type: "string" },
        scope: { type: "string", enum: ["all", "company", "personal"] },
        limit: { type: "integer", minimum: 1, maximum: 100 },
        offset: { type: "integer", minimum: 0 },
      },
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  },
  {
    name: "get_skill",
    description: "Skill 하나의 시작 조건·입력·실행 절차·결과물·품질 기준을 읽습니다.",
    inputSchema: {
      type: "object",
      properties: { skill_id: { type: "string", format: "uuid" } },
      required: ["skill_id"],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  },
  {
    name: "create_document",
    description: "새 지식을 개인 초안으로 만듭니다. 회사 정본으로 바로 만들 수 없습니다.",
    inputSchema: {
      type: "object",
      properties: {
        title: { type: "string", minLength: 1 },
        content_md: { type: "string", minLength: 1 },
        folder: { type: "string", default: "AI 저장/검토 대기" },
        tags: { type: "array", items: { type: "string" } },
        reason: { type: "string" },
      },
      required: ["title", "content_md"],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
  },
  {
    name: "edit_document",
    description: "문서를 수정하고 새 버전을 남깁니다. 이 키가 만든 AI 초안은 바로 고치고, 정본과 다른 사람의 팀 문서 · 정본 요청 중 문서는 변경 제안으로 남겨 문서 주인(정본은 승인자)이 승인하면 반영됩니다(응답 202, proposalId). 사람이 쓴 개인 노트는 AI 키가 열 수 없습니다. expected_version으로 동시 수정 충돌을 감지할 수 있습니다.",
    inputSchema: {
      type: "object",
      properties: {
        document_id: { type: "string", format: "uuid" },
        expected_version: { type: "integer", minimum: 1 },
        title: { type: "string", minLength: 1 },
        content_md: { type: "string", minLength: 1 },
        folder: { type: "string" },
        tags: { type: "array", items: { type: "string" } },
        reason: { type: "string" },
      },
      required: ["document_id"],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: false },
  },
  {
    name: "delete_document",
    description: "문서를 영구 삭제하지 않고 OS 휴지통으로 옮깁니다. confirm=true가 반드시 필요합니다.",
    inputSchema: {
      type: "object",
      properties: {
        document_id: { type: "string", format: "uuid" },
        confirm: { type: "boolean" },
        reason: { type: "string" },
      },
      required: ["document_id", "confirm"],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: false },
  },
  {
    name: "upload_file",
    description: "문서에 파일을 붙입니다. 두 번 부릅니다. ① action=prepare(document_id · file_name · mime_type · file_size): 올리기 주소(upload_url, 2시간)와 path를 받습니다. 파일 바이트를 그 주소로 HTTP PUT 합니다(Content-Type: mime_type, 예: curl -X PUT -H \"Content-Type: application/pdf\" --data-binary @파일 \"upload_url\"). ② action=attach(같은 document_id · path · file_name · mime_type · file_size): 파일이 다 올라갔는지 크기로 확인하고 본문 맨 끝에 파일 연결 줄을 넣습니다. 바로 고칠 수 없는 문서(정본 · 다른 사람의 팀 문서)는 변경 제안으로 남고(proposal_id) 승인되면 보입니다. 잇따라 붙인 파일은 한 제안에 모입니다. 제안이 반려·취소되면 그 파일도 정리됩니다. ②를 하지 않으면 파일은 24시간 뒤 자동으로 지워집니다. 한 파일 100MB까지, PDF · 이미지 · 영상 · 오피스 · txt · csv · zip. 권한은 edit_document와 같습니다(knowledge.write).",
    inputSchema: {
      type: "object",
      properties: {
        action: { type: "string", enum: ["prepare", "attach"] },
        document_id: { type: "string", format: "uuid" },
        file_name: { type: "string", minLength: 1, maxLength: 240 },
        mime_type: { type: "string", description: "application/pdf · image/png · image/jpeg · video/mp4 · text/plain · text/csv · application/zip · 오피스 문서 종류" },
        file_size: { type: "integer", minimum: 1, maximum: 104857600 },
        path: { type: "string", description: "attach 때: prepare가 돌려준 path" },
      },
      required: ["action", "document_id", "file_name", "mime_type", "file_size"],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
  },
  {
    name: "download_file",
    description: "문서에 붙은 파일의 내려받기 주소(15분)를 받습니다. path는 list_files나 본문의 knowledge-attachment 연결 줄에서 얻습니다. 문서를 읽을 수 있으면 받을 수 있습니다(knowledge.read). 파일 지우기 도구는 없습니다: 문서에서 빼려면 edit_document로 연결 줄을 지웁니다(파일은 버전 기록에 남습니다).",
    inputSchema: {
      type: "object",
      properties: { path: { type: "string" }, file_name: { type: "string", maxLength: 240, description: "받을 때 쓸 파일 이름(선택)" } },
      required: ["path"],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  },
  {
    name: "list_files",
    description: "문서 본문에 연결된 파일의 이름 · 종류 · 크기 · 올린 날 · path를 봅니다. 받을 때는 path를 download_file에 넘깁니다.",
    inputSchema: {
      type: "object",
      properties: { document_id: { type: "string", format: "uuid" } },
      required: ["document_id"],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  },
  {
    name: "list_records",
    description: "업무·목표·회의·콘텐츠·성과·경영지원 등 OS 운영 기록을 유형별로 조회합니다. 브랜드·dataSource·metricMode·채널과 날짜 범위로 좁히고 정렬 기준을 고를 수 있습니다.",
    inputSchema: {
      type: "object",
      properties: {
        record_type: { type: "string" },
        brand: { type: "string", description: "브랜드 이름 그대로 (예: 브랜디액션, 마이인)" },
        data_source: { type: "string", description: "metadata.dataSource (예: youtube_analytics_daily, youtube_data_api)" },
        metric_mode: { type: "string", description: "metadata.metricMode (예: cumulative)" },
        channel_id: { type: "string", description: "metadata.channelId (유튜브 채널 ID)" },
        from: { type: "string", description: "시작 날짜. 2026-11-28처럼 날짜만 쓰면 한국 시간 그날 0시부터" },
        to: { type: "string", description: "끝 날짜(포함). 날짜만 쓰면 한국 시간 그날 끝까지" },
        date_field: { type: "string", enum: ["created_at", "updated_at", "starts_at", "day"], description: "from/to를 볼 칸. day는 metadata.day(영상별 일별 분석). 기본 created_at" },
        sort: { type: "string", enum: ["updated_at", "created_at", "starts_at"], description: "정렬 기준. 기본 updated_at" },
        order: { type: "string", enum: ["desc", "asc"], description: "기본 desc. 페이지를 넘길 때는 to를 정해 두면 새 기록이 끼지 않습니다" },
        limit: { type: "integer", minimum: 1, maximum: 200 },
        offset: { type: "integer", minimum: 0 },
      },
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  },
  {
    name: "get_record",
    description: "OS 운영 기록 하나의 현재 값과 버전을 조회합니다.",
    inputSchema: { type: "object", properties: { record_id: { type: "string", format: "uuid" } }, required: ["record_id"], additionalProperties: false },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  },
  {
    name: "get_project_context",
    description: "프로젝트의 현재 정보와 연결된 업무, AI 작업, 의사결정, 개발 로그, 배포 이력과 텔레그램 공지 상태를 조회합니다. releaseNotices에서 해당 운영 배포의 state가 sent인지, 방과 메시지 번호가 맞는지 확인하세요.",
    inputSchema: {
      type: "object",
      properties: { project_id: { type: "string", format: "uuid" } },
      required: ["project_id"],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  },
  {
    name: "create_development_log",
    description: "프로젝트에 연결된 구조화 개발 로그를 남깁니다. 운영 검수 후 deployment_record_id에 배포 기록 ID를 넣고 같은 커밋·요청으로 production completed 로그를 한 번만 작성합니다. get_project_context로 업무방 도착을 확인한 뒤 완료 보고하세요.",
    inputSchema: {
      type: "object",
      properties: {
        project_id: { type: "string", format: "uuid" },
        request_id: { type: ["string", "null"], format: "uuid", description: "같은 프로젝트의 개발 요청 ID" },
        title: { type: "string", minLength: 1 },
        summary: { type: "string", minLength: 1 },
        deployment_record_id: { type: "string", format: "uuid", description: "같은 프로젝트·커밋·요청의 운영 배포 기록 ID" },
        plain_summary: { type: "string", maxLength: 2500, description: "직원이 바로 이해할 쉬운 설명. 줄 수 제한 없이 이해에 맞춰 쓴다: 무엇이 생겼거나 바뀌었는지, 누가 어느 화면에서 언제 쓰는지(또는 언제 저절로 일어나는지), 전과 무엇이 달라졌는지, 직원이 할 일이 있으면 그것. 쉬운 말로, 코드 이름·PR 번호·기록 ID 없이. 운영·완료 로그면 brandyOS 봇이 업무방 공지에 제목과 함께 이 설명 전체를 씁니다. 없으면 연결된 요청의 쉬운 설명, 그것도 없으면 제목만 갑니다." },
        status: { type: "string", enum: ["working", "tested", "dev_deployed", "review", "completed", "blocked"] },
        environment: { type: "string", enum: ["local", "dev", "production"] },
        repository: { type: "string" },
        branch: { type: "string" },
        commit_sha: { type: "string" },
        changed_files: { type: "array", items: { type: "string" } },
        checks: { type: "array", items: { type: "string" } },
        risks: { type: "array", items: { type: "string" } },
        next_steps: { type: "array", items: { type: "string" } },
        result_url: { type: ["string", "null"], format: "uri" },
        reason: { type: "string" },
      },
      required: ["project_id", "title", "summary", "status", "environment"],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
  },
  {
    name: "record_deployment",
    description: "이미 수행한 DEV 또는 운영 배포 결과를 프로젝트 이력에 기록합니다. 운영 배포 성공 시 기존 완료 로그 유무를 확인하고 없으면 create_development_log로 기록하세요. 이 도구 자체는 배포를 실행하지 않습니다.",
    inputSchema: {
      type: "object",
      properties: {
        project_id: { type: "string", format: "uuid" },
        request_id: { type: ["string", "null"], format: "uuid", description: "같은 프로젝트의 개발 요청 ID" },
        title: { type: "string", minLength: 1 },
        environment: { type: "string", enum: ["dev", "production"] },
        status: { type: "string", enum: ["deploying", "ready", "failed", "rolled_back"] },
        commit_sha: { type: "string", minLength: 1 },
        branch: { type: "string" },
        deployment_url: { type: ["string", "null"], format: "uri" },
        checks: { type: "array", items: { type: "string" } },
        approval_reference: { type: "string", description: "운영 배포일 때 필요한 사람 승인 근거" },
        reason: { type: "string" },
      },
      required: ["project_id", "title", "environment", "status", "commit_sha"],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
  },
  {
    name: "create_record",
    description: "OS에 운영 기록을 생성합니다. 권한 정책과 외부 발행은 생성할 수 없습니다.",
    inputSchema: { type: "object", properties: { record_type: { type: "string" }, title: { type: "string", minLength: 1 }, description: { type: "string" }, status: { type: "string" }, brand: { type: "string" }, team: { type: "string" }, due_date: { type: ["string", "null"], format: "date" }, amount: { type: ["number", "null"] }, tags: { type: "array", items: { type: "string" } }, metadata: { type: "object" }, reason: { type: "string" } }, required: ["record_type", "title"], additionalProperties: false },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
  },
  {
    name: "edit_record",
    description: "OS 운영 기록을 버전 충돌 방지와 감사 로그를 적용해 수정합니다. 권한 변경과 외부 발행 승인은 차단됩니다.",
    inputSchema: { type: "object", properties: { record_id: { type: "string", format: "uuid" }, expected_version: { type: "integer", minimum: 1 }, title: { type: "string" }, description: { type: "string" }, status: { type: "string" }, brand: { type: "string" }, team: { type: "string" }, due_date: { type: ["string", "null"], format: "date" }, amount: { type: ["number", "null"] }, tags: { type: "array", items: { type: "string" } }, metadata: { type: "object" }, reason: { type: "string" } }, required: ["record_id", "expected_version"], additionalProperties: false },
    annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: false },
  },
  {
    name: "delete_record",
    description: "OS 운영 기록을 영구 삭제하지 않고 휴지통으로 옮깁니다. confirm=true가 필요합니다.",
    inputSchema: { type: "object", properties: { record_id: { type: "string", format: "uuid" }, confirm: { type: "boolean" }, reason: { type: "string" } }, required: ["record_id", "confirm"], additionalProperties: false },
    annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: false },
  },
  {
    name: "list_record_versions",
    description: "소유한 OS 운영 기록의 복원 가능한 버전과 변경 이력을 조회합니다.",
    inputSchema: { type: "object", properties: { record_id: { type: "string", format: "uuid" } }, required: ["record_id"], additionalProperties: false },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  },
  {
    name: "restore_record",
    description: "OS 운영 기록의 이전 스냅샷을 새 버전으로 복원합니다. 현재 버전과 복원 사유가 필수이며 권한·외부 발행 승인에는 사용할 수 없습니다.",
    inputSchema: { type: "object", properties: { record_id: { type: "string", format: "uuid" }, version: { type: "integer", minimum: 1 }, expected_version: { type: "integer", minimum: 1 }, reason: { type: "string", minLength: 1 } }, required: ["record_id", "version", "expected_version", "reason"], additionalProperties: false },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
  },
] as const;

const searchArgs = z.object({
  query: z.string().trim().min(1).max(2_000),
  top_k: z.number().int().min(1).max(20).optional().default(8),
  include_my_drafts: z.boolean().optional().default(true),
}).strict();

const getArgs = z.object({ document_id: documentId }).strict();
// File rules (types, size, path shape, link line) live in the attachments API; these only shape the call.
const uploadFileArgs = z.object({
  action: z.enum(["prepare", "attach"]),
  document_id: documentId,
  file_name: z.string().trim().min(1).max(240),
  mime_type: z.string().trim().min(1).max(120),
  file_size: z.number().int().positive(),
  path: z.string().max(200).optional(),
}).strict();
const downloadFileArgs = z.object({ path: z.string().max(200), file_name: z.string().trim().max(240).optional() }).strict();
const listSkillArgs = z.object({
  query: z.string().trim().max(200).optional().default(""),
  scope: z.enum(["all", "company", "personal"]).optional().default("all"),
  limit: z.number().int().min(1).max(100).optional().default(50),
  offset: z.number().int().min(0).optional().default(0),
}).strict();
const getSkillArgs = z.object({ skill_id: documentId }).strict();

const createArgs = z.object({
  title: z.string().trim().min(1).max(200),
  content_md: z.string().min(1).max(1_500_000),
  folder: z.string().trim().max(160).optional().default("AI 저장/검토 대기"),
  tags: z.array(z.string().trim().min(1).max(60)).max(30).optional().default([]),
  reason: z.string().trim().max(500).optional().default("원격 MCP 에이전트 생성"),
}).strict();

const editArgs = z.object({
  document_id: documentId,
  expected_version: z.number().int().positive().optional(),
  title: z.string().trim().min(1).max(200).optional(),
  content_md: z.string().min(1).max(1_500_000).optional(),
  folder: z.string().trim().max(160).optional(),
  tags: z.array(z.string().trim().min(1).max(60)).max(30).optional(),
  reason: z.string().trim().max(500).optional().default("원격 MCP 에이전트 수정"),
}).strict().refine((input) => [input.title, input.content_md, input.folder, input.tags].some((value) => value !== undefined), {
  message: "수정할 필드가 필요합니다.",
});

const deleteArgs = z.object({
  document_id: documentId,
  confirm: z.literal(true),
  reason: z.string().trim().max(500).optional().default("원격 MCP 에이전트 휴지통 이동"),
}).strict();

const listRecordArgs = z.object({
  record_type: z.string().trim().optional(), limit: z.number().int().min(1).max(200).optional().default(100), offset: z.number().int().min(0).optional().default(0),
  brand: z.string().trim().optional(), data_source: z.string().trim().optional(), metric_mode: z.string().trim().optional(), channel_id: z.string().trim().optional(),
  from: z.string().trim().optional(), to: z.string().trim().optional(),
  date_field: z.enum(["created_at", "updated_at", "starts_at", "day"]).optional(), sort: z.enum(["updated_at", "created_at", "starts_at"]).optional(), order: z.enum(["desc", "asc"]).optional(),
}).strict();
const getRecordArgs = z.object({ record_id: documentId }).strict();
const getProjectContextArgs = z.object({ project_id: documentId }).strict();
const createDevelopmentLogArgs = z.object({
  project_id: documentId,
  request_id: documentId.nullable().optional().default(null),
  title: z.string().trim().min(1).max(240),
  summary: z.string().trim().min(1).max(20_000),
  deployment_record_id: documentId.optional(),
  plain_summary: z.string().trim().max(2500).optional().default(""),
  status: z.enum(["working", "tested", "dev_deployed", "review", "completed", "blocked"]),
  environment: z.enum(["local", "dev", "production"]),
  repository: z.string().trim().max(300).optional().default(""),
  branch: z.string().trim().max(300).optional().default(""),
  commit_sha: z.string().trim().max(64).optional().default(""),
  changed_files: z.array(z.string().trim().min(1).max(500)).max(200).optional().default([]),
  checks: z.array(z.string().trim().min(1).max(500)).max(100).optional().default([]),
  risks: z.array(z.string().trim().min(1).max(1_000)).max(50).optional().default([]),
  next_steps: z.array(z.string().trim().min(1).max(1_000)).max(50).optional().default([]),
  result_url: z.string().url().max(2_000).nullable().optional().default(null),
  reason: z.string().trim().max(500).optional().default("ChatGPT Work 개발 로그 생성"),
}).strict();
const recordDeploymentArgs = z.object({
  project_id: documentId,
  request_id: documentId.nullable().optional().default(null),
  title: z.string().trim().min(1).max(240),
  environment: z.enum(["dev", "production"]),
  status: z.enum(["deploying", "ready", "failed", "rolled_back"]),
  commit_sha: z.string().trim().min(1).max(64),
  branch: z.string().trim().max(300).optional().default(""),
  deployment_url: z.string().url().max(2_000).nullable().optional().default(null),
  checks: z.array(z.string().trim().min(1).max(500)).max(100).optional().default([]),
  approval_reference: z.string().trim().max(1_000).optional().default(""),
  reason: z.string().trim().max(500).optional().default("ChatGPT Work 배포 결과 기록"),
}).strict().superRefine((input, context) => {
  if (input.environment === "production" && !input.approval_reference) {
    context.addIssue({ code: z.ZodIssueCode.custom, path: ["approval_reference"], message: "운영 배포 기록에는 사람 승인 근거가 필요합니다." });
  }
});
const recordFields = {
  title: z.string().trim().min(1).max(240).optional(), description: z.string().max(20_000).optional(),
  status: z.string().trim().min(1).max(40).optional(), brand: z.string().trim().max(120).optional(), team: z.string().trim().max(120).optional(),
  due_date: z.string().date().nullable().optional(), amount: z.number().finite().nullable().optional(),
  tags: z.array(z.string().trim().min(1).max(60)).max(30).optional(), metadata: z.record(z.unknown()).optional(),
  reason: z.string().trim().max(500).optional(),
};
const createRecordArgs = z.object({ record_type: z.string().trim().min(1), ...recordFields }).strict().refine((input) => Boolean(input.title), { message: "제목이 필요합니다." });
const editRecordArgs = z.object({ record_id: documentId, expected_version: z.number().int().positive(), ...recordFields }).strict().refine((input) => Object.keys(input).some((key) => !["record_id", "expected_version", "reason"].includes(key)), { message: "수정할 필드가 필요합니다." });
const deleteRecordArgs = z.object({ record_id: documentId, confirm: z.literal(true), reason: z.string().trim().max(500).optional().default("MCP 운영 기록 휴지통 이동") }).strict();

type ToolRequest = {
  name: string;
  arguments?: unknown;
};

type FetchApi = (path: string, init?: RequestInit) => Promise<unknown>;

export async function callMcpTool(request: ToolRequest, organizationId: string, fetchApi: FetchApi) {
  const args = request.arguments ?? {};
  if (request.name === "query_statistics") {
    const input = kosisInputSchema.parse(args);
    return fetchApi("/api/v1/statistics/kosis", { method: "POST", body: JSON.stringify(input) });
  }
  if(request.name==="list_canonical_rule_jobs"){
    const input=z.object({after_run_id:documentId.optional()}).strict().parse(args);
    return fetchApi(`/api/v1/knowledge/canonical/worker${input.after_run_id?`?after=${encodeURIComponent(input.after_run_id)}`:""}`);
  }
  if(request.name==="process_canonical_rule_job"){
    const input=z.object({action:z.enum(["claim","complete","fail"]),run_id:documentId,result:z.record(z.unknown()).optional(),model:z.string().trim().min(1).max(100).optional()}).strict().parse(args);
    return fetchApi("/api/v1/knowledge/canonical/worker",{method:"POST",body:JSON.stringify({action:input.action,runId:input.run_id,result:input.result,model:input.model})});
  }
  if(request.name==="list_youtube_ai_jobs"){
    const {image_text_only} = z.object({image_text_only:z.boolean().optional()}).strict().parse(args);
    return fetchApi("/api/v1/content/youtube-automation/ai-jobs/worker" + (image_text_only ? "?image_text_only=true" : ""));
  }
  if(request.name==="process_youtube_ai_job"){
    const input=z.object({action:z.enum(["claim","complete","fail","upload","add","search"]),stage:z.number().int().min(1).max(4).optional(),queries:z.array(z.string().trim().min(2).max(80)).max(4).optional(),job_id:documentId,lease:documentId.optional(),model:z.string().trim().min(1).max(100).optional(),result:z.record(z.unknown()).optional(),report:z.record(z.unknown()).optional(),reason:z.string().trim().min(1).max(1000).optional(),mime_type:z.enum(["image/png","image/jpeg"]).optional(),file_size:z.number().int().positive().optional(),candidate:z.record(z.unknown()).optional()}).strict().parse(args);
    return fetchApi("/api/v1/content/youtube-automation/ai-jobs/worker",{method:"POST",body:JSON.stringify({action:input.action,jobId:input.job_id,lease:input.lease,model:input.model,result:input.result,report:input.report,reason:input.reason,mimeType:input.mime_type,fileSize:input.file_size,candidate:input.candidate,...(input.action==="search"?{stage:input.stage,queries:input.queries}:{})})});
  }
  if (request.name === "image_creative_asset") {
    const input = z.object({ action: z.enum(["prepare", "commit"]), job_id: documentId, lease: documentId, mime_type: z.enum(["image/png", "image/jpeg"]).optional(), file_size: z.number().int().positive().max(5242880).optional(), path: z.string().max(200).optional(), receipt: documentId.optional() }).strict().parse(args);
    return fetchApi("/api/v1/content/image-creatives/assets/worker", { method: "POST", body: JSON.stringify({ action: input.action, jobId: input.job_id, lease: input.lease, mimeType: input.mime_type, fileSize: input.file_size, path: input.path, receipt: input.receipt }) });
  }
  if (request.name === "broll_search") {
    const input = z.object({ query: z.string().max(120), skip: z.array(z.string().regex(/^[0-9a-f]{12}-\d{3}$/)).max(400).optional(), limit: z.number().int().min(1).max(30).optional(), kind: z.enum(["stock", "own"]).optional() }).strict().parse(args);
    return fetchApi(`/api/v1/content/youtube-automation/broll?${new URLSearchParams({ search: input.query, ...(input.skip?.length ? { skip: input.skip.join(",") } : {}), ...(input.limit ? { limit: String(input.limit) } : {}), ...(input.kind ? { kind: input.kind } : {}) })}`);
  }
  if (request.name === "get_video_editor") {
    const input = z.object({ project_id: documentId, view: z.enum(["summary", "scenes", "subtitles", "assets", "orders", "edits", "feed"]).default("summary"), since: z.string().datetime().optional() }).strict().parse(args);
    return fetchApi(`/api/v1/content/youtube-automation/editor?${new URLSearchParams({ projectId: input.project_id, view: input.view, ...(input.since ? { since: input.since } : {}) })}`);
  }
  if (request.name === "submit_video_edit") {
    const input = z.object({ project_id: documentId, text: z.string(), at: z.string().optional(), meaning: z.string().optional(), storyboard: z.record(z.unknown()).optional(), subtitles: z.array(z.object({ i: z.number().int(), text: z.string() }).strict()).optional(), feedback_ids: z.array(documentId).optional(), manual: z.record(z.unknown()).optional(), version: z.string().optional() }).strict().parse(args);
    return fetchApi("/api/v1/content/youtube-automation/editor", { method: "POST", body: JSON.stringify({ action: "order", projectId: input.project_id, text: input.text, at: input.at, meaning: input.meaning, storyboard: input.storyboard, subtitles: input.subtitles, feedbackIds: input.feedback_ids, manual: input.manual, version: input.version }) });
  }
  if (request.name === "decline_video_order") {
    const input = z.object({ project_id: documentId, order_id: documentId.optional(), feedback_id: documentId.optional(), reason: z.string() }).strict().parse(args);
    return fetchApi("/api/v1/content/youtube-automation/editor", { method: "POST", body: JSON.stringify({ action: "decline", projectId: input.project_id, orderId: input.order_id, feedbackId: input.feedback_id, reason: input.reason }) });
  }
  if (request.name === "get_upload_studio_task") {
    const input = z.object({ project_id: documentId.optional(), start: z.boolean().optional() }).strict().parse(args);
    if (!input.project_id) return fetchApi("/api/v1/content/youtube/studio");
    return fetchApi(`/api/v1/content/youtube/studio?${new URLSearchParams({ projectId: input.project_id, view: "task", ...(input.start ? { start: "1" } : {}) })}`);
  }
  if (request.name === "report_studio_done") {
    const input = z.object({ project_id: documentId, item: z.enum(["endscreen", "test", "pin"]), done: z.boolean(), note: z.string().optional(), kind: z.string().optional() }).strict().parse(args);
    return fetchApi("/api/v1/content/youtube/studio", { method: "POST", body: JSON.stringify({ action: "report", projectId: input.project_id, item: input.item, done: input.done, note: input.note, kind: input.kind }) });
  }
  if (request.name === "list_record_versions") {
    const input = getRecordArgs.parse(args);
    return fetchApi(`/api/v1/records/${input.record_id}/versions?${new URLSearchParams({ organizationId })}`);
  }
  if (request.name === "restore_record") {
    const input = z.object({ record_id: documentId, version: z.number().int().positive(), expected_version: z.number().int().positive(), reason: z.string().trim().min(1).max(500) }).strict().parse(args);
    return fetchApi(`/api/v1/records/${input.record_id}/versions?${new URLSearchParams({ organizationId })}`, { method: "POST", body: JSON.stringify({ version: input.version, expectedVersion: input.expected_version, reason: input.reason }) });
  }
  if (request.name === "search_knowledge") {
    const input = searchArgs.parse(args);
    const statuses = ["canonical"];
    if (input.include_my_drafts) statuses.push("draft", "team", "review", "reviewed");
    return fetchApi("/api/v1/search", {
      method: "POST",
      body: JSON.stringify({
        organizationId,
        query: input.query,
        mode: "hybrid",
        topK: input.top_k,
        filters: { statuses },
      }),
    });
  }
  if (request.name === "get_document") {
    const input = getArgs.parse(args);
    const query = new URLSearchParams({ organizationId, documentId: input.document_id });
    return fetchApi(`/api/v1/knowledge-documents?${query}`);
  }
  if (request.name === "list_skills") {
    const input = listSkillArgs.parse(args);
    const query = new URLSearchParams({ organizationId, scope: input.scope, limit: String(input.limit), offset: String(input.offset) });
    if (input.query) query.set("q", input.query);
    return fetchApi(`/api/v1/agent-skills?${query}`);
  }
  if (request.name === "get_skill") {
    const input = getSkillArgs.parse(args);
    return fetchApi(`/api/v1/agent-skills?${new URLSearchParams({ organizationId, skillId: input.skill_id })}`);
  }
  if (request.name === "create_document") {
    const input = createArgs.parse(args);
    return fetchApi("/api/v1/knowledge-documents", {
      method: "POST",
      body: JSON.stringify({
        organizationId,
        title: input.title,
        contentMd: input.content_md,
        folder: input.folder,
        tags: input.tags,
        status: "draft",
        reason: input.reason,
      }),
    });
  }
  if (request.name === "edit_document") {
    const input = editArgs.parse(args);
    return fetchApi("/api/v1/knowledge-documents", {
      method: "PATCH",
      body: JSON.stringify({
        organizationId,
        documentId: input.document_id,
        expectedVersion: input.expected_version,
        title: input.title,
        contentMd: input.content_md,
        folder: input.folder,
        tags: input.tags,
        reason: input.reason,
      }),
    });
  }
  if (request.name === "delete_document") {
    const input = deleteArgs.parse(args);
    const query = new URLSearchParams({ organizationId, documentId: input.document_id, reason: input.reason });
    return fetchApi(`/api/v1/knowledge-documents?${query}`, { method: "DELETE" });
  }
  if (request.name === "upload_file") {
    const input = uploadFileArgs.parse(args);
    if (input.action === "prepare") {
      const made = await fetchApi("/api/v1/knowledge-attachments", { method: "POST", body: JSON.stringify({ documentId: input.document_id, fileName: input.file_name, fileSize: input.file_size, mimeType: input.mime_type }) }) as { path: string; uploadUrl: string };
      return { path: made.path, upload_url: made.uploadUrl, method: "PUT", headers: { "Content-Type": input.mime_type },
        next: "바이트를 upload_url로 PUT 한 뒤 같은 값과 이 path로 action=attach를 부르세요. 하지 않으면 24시간 뒤 지워집니다." };
    }
    if (!input.path || input.path.split("/")[1] !== input.document_id) throw new Error("attach에는 이 문서로 prepare해 받은 path가 필요합니다.");
    const { line } = await fetchApi("/api/v1/knowledge-attachments", { method: "POST", body: JSON.stringify({ path: input.path, fileSize: input.file_size, fileName: input.file_name, mimeType: input.mime_type }) }) as { line: string };
    const { document } = await fetchApi(`/api/v1/knowledge-documents?${new URLSearchParams({ organizationId, documentId: input.document_id })}`) as { document: { content_md: string; current_version: number } };
    if (document.content_md.includes(input.path)) return { attached: true, already: true, line };
    const saved = await fetchApi("/api/v1/knowledge-documents", { method: "PATCH", body: JSON.stringify({ organizationId, documentId: input.document_id,
      expectedVersion: document.current_version, appendMd: line, reason: `파일 연결: ${input.file_name}` }) }) as { proposalId?: string; applied?: boolean };
    if (saved.proposalId && !saved.applied) return { attached: false, proposed: true, proposal_id: saved.proposalId, line,
      next: "변경 제안으로 남겼어요. 승인되면 문서에 파일이 보입니다. 다시 붙이지 마세요. 파일은 승인을 기다리는 동안 지워지지 않습니다." };
    return { attached: true, line, result: saved };
  }
  if (request.name === "download_file") {
    const input = downloadFileArgs.parse(args);
    return fetchApi(`/api/v1/knowledge-attachments?${new URLSearchParams({ path: input.path, ...(input.file_name ? { download: input.file_name } : {}) })}`);
  }
  if (request.name === "list_files") {
    const input = getArgs.parse(args);
    return fetchApi(`/api/v1/knowledge-attachments?${new URLSearchParams({ documentId: input.document_id })}`);
  }
  if (request.name === "list_records") {
    const input = listRecordArgs.parse(args);
    const query = new URLSearchParams({ organizationId, limit: String(input.limit), offset: String(input.offset) });
    if (input.record_type) query.set("type", input.record_type);
    for (const [arg, param] of [["brand", "brand"], ["data_source", "dataSource"], ["metric_mode", "metricMode"], ["channel_id", "channelId"], ["from", "from"], ["to", "to"], ["date_field", "dateField"], ["sort", "sort"], ["order", "order"]] as const)
      if (input[arg]) query.set(param, input[arg]!);
    return fetchApi(`/api/v1/agent-records?${query}`);
  }
  if (request.name === "get_record") {
    const input = getRecordArgs.parse(args);
    return fetchApi(`/api/v1/agent-records?${new URLSearchParams({ organizationId, recordId: input.record_id })}`);
  }
  if (request.name === "get_project_context") {
    const input = getProjectContextArgs.parse(args);
    const query = new URLSearchParams({ organizationId, projectId: input.project_id });
    return fetchApi(`/api/v1/project-context?${query}`);
  }
  if (request.name === "create_development_log") {
    const input = createDevelopmentLogArgs.parse(args);
    return fetchApi("/api/v1/agent-records", {
      method: "POST",
      body: JSON.stringify({
        organizationId,
        recordType: "development_log",
        parentId: input.project_id,
        title: input.title,
        description: input.summary,
        status: input.status,
        stage: input.environment,
        sourceUrl: input.result_url,
        tags: ["development-log", input.environment],
        metadata: {
          requestId: input.request_id,
          ...(input.deployment_record_id ? { deploymentRecordId: input.deployment_record_id } : {}),
          plainSummary: input.plain_summary,
          repository: input.repository,
          branch: input.branch,
          commitSha: input.commit_sha,
          changedFiles: input.changed_files,
          checks: input.checks,
          risks: input.risks,
          nextSteps: input.next_steps,
        },
        reason: input.reason,
      }),
    });
  }
  if (request.name === "record_deployment") {
    const input = recordDeploymentArgs.parse(args);
    return fetchApi("/api/v1/agent-records", {
      method: "POST",
      body: JSON.stringify({
        organizationId,
        recordType: "deployment",
        parentId: input.project_id,
        title: input.title,
        description: input.checks.join("\n"),
        status: input.status,
        stage: input.environment,
        sourceUrl: input.deployment_url,
        tags: ["deployment", input.environment],
        metadata: {
          requestId: input.request_id,
          branch: input.branch,
          commitSha: input.commit_sha,
          checks: input.checks,
          approvalReference: input.approval_reference,
        },
        reason: input.reason,
      }),
    });
  }
  if (request.name === "create_record") {
    const input = createRecordArgs.parse(args);
    const { record_type, due_date, ...rest } = input;
    return fetchApi("/api/v1/agent-records", { method: "POST", body: JSON.stringify({ organizationId, recordType: record_type, dueDate: due_date, ...rest }) });
  }
  if (request.name === "edit_record") {
    const input = editRecordArgs.parse(args);
    const { record_id, expected_version, due_date, ...rest } = input;
    return fetchApi("/api/v1/agent-records", { method: "PATCH", body: JSON.stringify({ organizationId, id: record_id, expectedVersion: expected_version, dueDate: due_date, ...rest }) });
  }
  if (request.name === "delete_record") {
    const input = deleteRecordArgs.parse(args);
    const query = new URLSearchParams({ organizationId, recordId: input.record_id, confirm: "true", reason: input.reason });
    return fetchApi(`/api/v1/agent-records?${query}`, { method: "DELETE" });
  }
  throw new Error("알 수 없는 도구입니다.");
}
