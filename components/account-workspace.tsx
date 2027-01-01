"use client";
import { Fragment, useCallback, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { CircleAlert, Instagram, Youtube, MessageCircle, KeyRound } from "lucide-react";
import Link from "next/link";
import { apiRequest, listMembers, startYoutubeOAuth, type OsMember } from "@/lib/api-client";
import type { ChannelConnection, ChannelPlatform } from "@/lib/channel-types";
import { metaConnectionResultMessage } from "@/lib/meta-connection-result";
import type { OsRecord } from "@/lib/record-types";
import { PageTitle } from "./page-title";
import { PasswordChangeForm } from "./password-change-form";
import { useSession } from "./session-provider";

const PLATFORMS = [{ key: "youtube", label: "YouTube", icon: Youtube }, { key: "instagram", label: "인스타그램", icon: Instagram }, { key: "threads", label: "Threads", icon: MessageCircle }] as const;
type Theme = "light" | "dark" | "system";
type InstagramLogin = "legacy" | "available" | "unavailable";

function historyOnly(row: ChannelConnection) {
  return row.platform === "instagram" && row.accountType === "INSTAGRAM_UNIFIED_READ";
}

function expiryLabel(row: ChannelConnection) {
  if (historyOnly(row) && (!row.expiresAt || row.expiresAt.startsWith("9999-"))) return "연결 테스트로 상태 확인";
  if (row.expiresAt) return new Date(row.expiresAt).toLocaleDateString("ko-KR");
  return row.platform === "youtube" ? "Google 인증 상태에 따름" : "연습용 연결";
}

export function AccountWorkspace() {
  const { accessToken, profile, demo } = useSession(), search = useSearchParams();
  const [connections, setConnections] = useState<ChannelConnection[]>([]), [members,setMembers] = useState<OsMember[]>([]), [requests,setRequests] = useState<OsRecord[]>([]);
  const [loading,setLoading] = useState(true), [busy,setBusy] = useState(false), [error,setError] = useState(""), [notice,setNotice] = useState("");
  const [mode,setMode] = useState(""), [theme,setTheme] = useState<Theme>("system"), [password,setPassword] = useState(false);
  const [accepted,setAccepted] = useState<Record<string,boolean>>({});
  const [instagramLogin, setInstagramLogin] = useState<InstagramLogin>("legacy");
  const unifiedLogin = !demo && mode === "live" && instagramLogin !== "legacy";
  const [canPost, setCanPost] = useState(false);
  const canStartUnified = instagramLogin === "available" && profile?.role === "admin";
  const load = useCallback(async()=>{
    setError("");
    if(demo){setLoading(false);return;}
    try {
      const [channels, directory, tester] = await Promise.all([
        apiRequest<{connections:ChannelConnection[];mode:string;instagramUnified?:boolean;instagramUnifiedAvailable?:boolean;instagramPublishAvailable?:boolean}>("/api/v1/channels",{token:accessToken}), listMembers(accessToken),
        apiRequest<{requests:OsRecord[]}>("/api/v1/meta/tester",{token:accessToken}),
      ]);
      setInstagramLogin(!channels.instagramUnified ? "legacy" : channels.instagramUnifiedAvailable ? "available" : "unavailable");
      setCanPost(channels.instagramPublishAvailable===true);
      setConnections(channels.connections);setMode(channels.mode);setMembers(directory.members);setRequests(tester.requests);
    } catch(reason){setMode("");setError(reason instanceof Error?reason.message:"채널 연결을 확인하지 못했습니다.");}
    finally{setLoading(false);}
  },[accessToken,demo]);
  useEffect(()=>{void load();},[load]);
  useEffect(()=>{try{const saved=localStorage.getItem("brandy-os-theme");setTheme(saved==="light"||saved==="dark"?saved:"system");}catch{/* Keep device default. */}},[]);
  const ownerName=(id:string)=>id===profile?.id?"나":members.find(member=>member.id===id)?.display_name||"팀원";
  function changeTheme(value:Theme){
    const resolved=value==="system"?(window.matchMedia("(prefers-color-scheme: dark)").matches?"dark":"light"):value;
    document.documentElement.dataset.theme=resolved;document.documentElement.style.colorScheme=resolved;
    try{if(value==="system")localStorage.removeItem("brandy-os-theme");else localStorage.setItem("brandy-os-theme",value);}catch{/* Applied for this session. */}
    setTheme(value);window.dispatchEvent(new Event("brandy-os-theme-change"));
  }
  async function perform(action:()=>Promise<void>){setBusy(true);setError("");setNotice("");try{await action();}catch(reason){setError(reason instanceof Error?reason.message:"작업을 완료하지 못했습니다.");}finally{setBusy(false);}}
  async function channelAction(platform:ChannelPlatform, action:string, connection?:ChannelConnection, purpose?:"publish"){
    if(action==="disconnect"&&!window.confirm("OS 채널 연결을 해제할까요? 예약·게시물 기록은 남고 다시 연결할 수 있습니다. Meta 앱 권한은 플랫폼 설정에서 별도로 해제할 수 있습니다."))return;
    await perform(async()=>{
      if(demo){
        if(action==="start")setConnections(rows=>[...rows,{platform,...(platform==="youtube"?{channelId:`demo-${rows.length}`}:{accountKey:`demo-${rows.length}`}),ownerId:profile!.id,accountName:`연습용 ${PLATFORMS.find(item=>item.key===platform)!.label} 계정`,accountType:"MOCK",teamShared:false,status:"connected",connectedAt:new Date().toISOString(),expiresAt:null,expiresSoon:false,lastSuccessAt:null,lastErrorCode:null,mock:true}]);
        if(action==="share")setConnections(rows=>rows.map(row=>row===connection?{...row,teamShared:!row.teamShared}:row));
        if(action==="disconnect")setConnections(rows=>rows.filter(row=>row!==connection));
        setNotice("연습용 동작을 확인했습니다. 실제 계정·저장 데이터·게시물은 바뀌지 않았습니다.");return;
      }
      if(platform==="youtube"){
        if(action==="start"){const result=await startYoutubeOAuth(accessToken);window.location.assign(result.authorizationUrl);return;}
        // Each call names the channel (다채널 2단계): a person may hold several.
        const channelId=connection?.channelId;
        await apiRequest(`/api/v1/youtube/oauth${action==="test"?"/test":action==="disconnect"?`?${new URLSearchParams({ownerId:connection!.ownerId,...(channelId?{channelId}:{})})}`:""}`,{token:accessToken,method:action==="share"?"PATCH":action==="disconnect"?"DELETE":"POST",...(action==="share"?{body:JSON.stringify({teamShared:!connection?.teamShared,...(channelId?{channelId}:{})})}:action==="test"?{body:JSON.stringify({ownerId:connection?.ownerId,...(channelId?{channelId}:{})})}:{})});
      }else{
        const result=await apiRequest<{authorizationUrl?:string}>(`/api/v1/meta/${action}`,{token:accessToken,method:"POST",body:JSON.stringify({platform,ownerId:connection?.ownerId,...(action!=="start"&&connection?.accountKey?{accountKey:connection.accountKey}:{}),teamShared:action==="share"?!connection?.teamShared:undefined,purpose})});
        if(result.authorizationUrl){window.location.assign(result.authorizationUrl);return;}
      }
      await load();setNotice("채널 상태를 저장했습니다. 변경 기록에서 확인할 수 있습니다.");
    });
  }
  async function requestTester(platform:ChannelPlatform){await perform(async()=>{if(demo){setNotice("연습용 테스터 등록 요청입니다. 실제 알림은 보내지 않았습니다.");return;}await apiRequest("/api/v1/meta/tester",{token:accessToken,method:"POST",body:JSON.stringify({platform})});await load();setNotice("관리자에게 테스터 등록을 요청했습니다.");});}
  async function registered(record:OsRecord){await perform(async()=>{await apiRequest("/api/v1/meta/tester",{token:accessToken,method:"PATCH",body:JSON.stringify({id:record.id,expectedVersion:record.version,registered:true})});await load();setNotice("Meta 관리 화면 등록 확인을 저장했습니다.");});}
  const callback=search.get("meta")??search.get("youtube");
  return <>
    <header className="page-header"><div className="page-title-group"><PageTitle/><p>내 정보와 채널 연결을 관리합니다. 회사 전체 연결 상태는 <Link href="/settings/connections">작동 상태</Link>에서 확인하세요.</p></div></header>
    {error?<div className="inline-alert danger" role="alert"><CircleAlert size={16}/>{error}<button onClick={load}>다시 불러오기</button></div>:null}
    {notice?<div className="inline-alert success" role="status">{notice}</div>:null}
    {callback?<div className="inline-alert" role="status">{metaConnectionResultMessage(callback)}</div>:null}
    {demo||mode==="mock"?<div className="inline-alert">{demo?"로컬 연습용 화면":"Meta 연습용 모드"} · Meta 실제 인증·게시·답글은 실행하지 않습니다.</div>:null}
    <div className="account-layout"><aside>
      <section className="panel account-info"><h2>내 정보</h2><dl><dt>이름</dt><dd>{profile?.displayName}</dd><dt>팀</dt><dd>{profile?.team}</dd><dt>역할</dt><dd>{profile?.role==="admin"?"관리자":profile?.role==="lead"?"팀 리드":"구성원"}</dd></dl><label>화면 테마<select value={theme} onChange={event=>changeTheme(event.target.value as Theme)}><option value="system">기기 설정 따름</option><option value="light">밝게</option><option value="dark">다크</option></select></label><button className="secondary-button" onClick={()=>setPassword(true)}><KeyRound size={14}/>비밀번호 변경</button></section>
      <section className="panel account-shared"><h2>같이 쓰는 계정</h2><p>다른 사람이 ‘팀 공유’를 켠 계정입니다. 계정마다 사용 범위가 다릅니다.</p>{loading?<p role="status">불러오는 중…</p>:connections.filter(row=>row.ownerId!==profile?.id&&row.teamShared).map(row=><div className="account-shared-row" key={`${row.ownerId}:${row.platform}:${row.channelId??row.accountKey??""}`}><strong>{row.accountName}{historyOnly(row)?<small> · 발행 이력 조회 전용</small>:null}</strong><span>{ownerName(row.ownerId)}</span></div>)}{!loading&&!connections.some(row=>row.ownerId!==profile?.id&&row.teamShared)?<p>공유된 계정이 없습니다.</p>:null}</section>
    </aside><section className="account-channels" aria-label="채널 연결"><h2>채널 연결 <small>{loading?"불러오는 중…":`${connections.filter(row=>row.ownerId===profile?.id).length}개`}</small></h2><p>플랫폼마다 계정을 여러 개 연결할 수 있어요. YouTube는 Google 계정 선택 화면에서 채널을 고르세요. 팀 공유는 계정별로 켜고 끌 수 있어요.</p>
      <div className="account-channel-grid">{PLATFORMS.map(({key,label,icon:Icon})=>{
        // 다채널 2단계 (2026-11-07): each platform takes several accounts, one per 채널 카드 (YouTube: a brand channel picked in Google's account chooser).
        const mine=connections.filter(row=>row.platform===key&&row.ownerId===profile?.id), connection=mine[0], many=mine.length>1, tester=requests.find(row=>row.owner_id===profile?.id&&row.metadata.platform===key);
        const unified = key === "instagram" && unifiedLogin;
        const modeUnknown = key === "instagram" && !demo && !mode;
        const expired = mine.filter(row => historyOnly(row) && row.status === "expired").length;
        const startDisabled = unified ? !canStartUnified : !connection && key !== "youtube" && mode === "live" && !accepted[key];
        return <article className="panel account-channel-card" key={key}>
        <header><Icon size={17}/><h3>{label}</h3><span className={`status-pill status-${connection?.status==="connected"&&!expired?"ready":"waiting"}`}>{loading?"확인 중":!connection?"연결 전":many?expired?`${mine.length}개 중 ${expired}개 만료`:`${mine.length}개 연결됨`:connection.mock?"연습용 연결":connection.status==="expired"?"만료":connection.expiresSoon?"만료 임박":"연결됨"}</span></header>
        {connection?mine.map((row,index)=><Fragment key={row.channelId??row.accountKey??row.platform}><div className="account-channel-body" style={many?{minHeight:0}:undefined}><dl><dt>계정</dt><dd>{row.accountName}</dd><dt>연결</dt><dd>{new Date(row.connectedAt).toLocaleDateString("ko-KR")} · 나</dd>
          {historyOnly(row)?<><dt>권한</dt><dd>발행 이력 조회 전용</dd></>:null}
          <dt>만료</dt><dd>{expiryLabel(row)}</dd></dl>
          {row.expiresSoon||row.status==="expired"?<p className="inline-alert warning">{historyOnly(row)?"발행 이력을 계속 불러오려면 다시 연결해 주세요.":"만료되면 게시할 수 없습니다. 다시 연결해 주세요."}</p>:null}{key==="youtube"&&row.analyticsConnected===false?<p className="inline-alert warning">성과 자동 수집 권한이 없습니다. ‘다시 연결’에서 새 권한을 허용해 주세요.</p>:null}{key==="youtube"&&row.manageConnected===false?<p className="inline-alert warning">CTA 일괄 관리(올린 영상 설명란 바꾸기) 권한이 없습니다. ‘다시 연결’에서 「YouTube 동영상 관리」 권한을 허용해 주세요.</p>:null}<label className="channel-share"><input type="checkbox" role="switch" aria-label={row.accountName+" 팀 공유"} checked={row.teamShared} disabled={busy} onChange={()=>void channelAction(key,"share",row)}/>팀 공유 {row.teamShared?"켜짐":"꺼짐"}</label>
          {historyOnly(row)
            ? <p>{row.teamShared?"직원 모두 이 계정의 발행 이력만 볼 수 있습니다.":"팀 공유를 켜면 직원 모두 이 계정의 발행 이력만 볼 수 있습니다."}</p>
            : <p>{row.teamShared?"직원 누구나 이 계정으로 게시·답글·숨기기를 할 수 있습니다.":"나만 이 계정으로 게시·답글·숨기기를 할 수 있습니다."} 모든 작업은 변경 기록에 남습니다.</p>}
          {index===mine.length-1?key==="youtube"?<p className="muted">Google 앱이 테스트 상태이면 인증이 7일 후 만료될 수 있습니다. 회사 설정의 앱 상태를 확인하세요.</p>:null:null}</div>
          {many?<footer><button className="secondary-button" disabled={busy} onClick={()=>void channelAction(key,"test",row)}>연결 테스트</button><button className="ghost-button danger-text" disabled={busy} onClick={()=>void channelAction(key,"disconnect",row)}>연결 해제</button></footer>:null}</Fragment>)
        :modeUnknown?<div className="account-channel-body"><p>{loading?"연결 방식을 확인하고 있습니다.":"연결 방식을 확인하지 못했습니다. 다시 불러와 주세요."}</p></div>
        :unified?null:<div className="account-channel-body">{key==="youtube"?<p>내 Google 계정의 YouTube 채널을 연결합니다. 최종 승인된 영상만 업로드합니다.</p>:<><p>{key==="instagram"?"프로페셔널(비즈니스·크리에이터) 계정만 연결됩니다.":"Threads 계정을 연결합니다."} 회사 Meta 앱의 테스터 등록과 초대 수락이 필요합니다.</p><ol className="account-tester-steps"><li><button className="ghost-button" disabled={busy||loading||tester?.status==="backlog"} onClick={()=>void requestTester(key)}>관리자에게 테스터 등록 요청</button><small>{tester?.status==="done"?"관리자가 등록함 · 앱에서 초대를 수락하세요.":tester?.status==="backlog"?"관리자 등록 대기 중":"등록 후 연결할 수 있습니다."}</small></li><li><label><input type="checkbox" checked={Boolean(accepted[key])} onChange={event=>setAccepted(value=>({...value,[key]:event.target.checked}))}/>앱에서 테스터 초대 수락</label></li><li>아래 연결 버튼에서 권한 허용</li></ol></>}{key==="youtube"?<p className="muted">Google 앱이 테스트 상태이면 인증이 7일 후 만료될 수 있습니다. 회사 설정의 앱 상태를 확인하세요.</p>:null}</div>}
        {unified?<div className="account-channel-body" style={connection?{minHeight:0}:undefined}>
          <strong>Meta 통합 로그인 · 발행 이력 조회 전용</strong>
          <p>Instagram 기본 권한으로 계정 정보와 발행한 게시물만 조회합니다. DM·게시·댓글·광고 권한은 요청하지 않습니다.</p>
          {canStartUnified
            ? <p>Meta 비즈니스 포트폴리오 관리자 계정으로 로그인한 후 회사가 승인한 Instagram 계정만 선택하세요.</p>
            : <p>{profile?.role==="admin"?"통합 로그인 설정을 확인한 뒤 연결할 수 있습니다.":"회사 관리자만 계정을 연결할 수 있습니다."}</p>}
          {canPost?<><strong>게시용 연결</strong><p>카드뉴스를 OS에서 바로 올릴 계정만 연결하세요. 올릴 계정으로 인스타그램에 로그인한 뒤 게시 권한을 허용합니다.</p>
            <button className="secondary-button" disabled={loading||busy} onClick={()=>void channelAction("instagram","start",undefined,"publish")}>게시용 계정 연결</button></>:null}
        </div>:null}
        <footer><button className="primary-button" disabled={loading||busy||modeUnknown||startDisabled} onClick={()=>void channelAction(key,"start",connection)}>{connection?key==="youtube"?"채널 추가 · 다시 연결":"계정 추가 · 다시 연결":demo||(key!=="youtube"&&mode==="mock")?"연습용 연결":unified?"Meta로 연결하기":"연결하기"}</button>{connection&&!many?<><button className="secondary-button" disabled={busy} onClick={()=>void channelAction(key,"test",connection)}>연결 테스트</button><button className="ghost-button danger-text" disabled={busy} onClick={()=>void channelAction(key,"disconnect",connection)}>연결 해제</button></>:null}</footer>
      </article>;})}</div><p className="muted">연결 정보는 암호화해 보관합니다. 다른 계정을 연결해도 기존 연결은 그대로 남습니다.</p>
    </section></div>
    {profile?.role==="admin"&&requests.length?<section className="panel account-info"><h2>테스터 등록 요청</h2><p><a href="https://developers.facebook.com/apps/" target="_blank" rel="noreferrer">Meta 관리 화면</a>의 앱 역할에서 직접 등록한 뒤 확인을 남겨 주세요. OS는 Meta 역할을 자동으로 추가하지 않습니다.</p>{requests.map(row=><div className="account-shared-row" key={row.id}><span>{ownerName(row.owner_id??"")} · {String(row.metadata.platform)} · {row.status==="done"?"등록 확인됨":"등록 대기"}</span><button disabled={busy||row.status==="done"} className="secondary-button" onClick={()=>void registered(row)}>등록함</button></div>)}</section>:null}
    {password?<div className="modal-backdrop" onMouseDown={()=>setPassword(false)}><div onMouseDown={event=>event.stopPropagation()}><PasswordChangeForm onCancel={()=>setPassword(false)}/></div></div>:null}
  </>;
}
