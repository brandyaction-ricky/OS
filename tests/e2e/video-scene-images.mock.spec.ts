import { expect, test, type Page } from "@playwright/test";
import { getSharp } from "next/dist/server/image-optimizer";
import { newProjectMeta } from "../../lib/youtube-process/project";
import { STAGE_RECORD, stageData, type YpStageKind } from "../../lib/youtube-process/stages";
import type { VideoImageResult } from "../../lib/video-scene-images";

test.skip(process.env.VIDEO_IMAGE_MOCK_E2E !== "true", "Requires a local server with fictional auth settings.");

async function fixture(page: Page, failFirst = false) {
  const owner = crypto.randomUUID(), projectId = crypto.randomUUID(), expires = Math.floor(Date.now()/1000)+3600;
  const token = Buffer.from('{"alg":"HS256","typ":"JWT"}').toString("base64url")+"."+Buffer.from(JSON.stringify({sub:owner,role:"authenticated",exp:expires})).toString("base64url")+".fixture";
  await page.addInitScript(({owner,token,expires}) => {
    localStorage.setItem("sb-image-ui-test-auth-token",JSON.stringify({access_token:token,refresh_token:"fixture",expires_at:expires,expires_in:3600,token_type:"bearer",
      user:{id:owner,aud:"authenticated",role:"authenticated",email:"fixture@example.test",app_metadata:{provider:"email"},user_metadata:{},created_at:"2026-01-01T00:00:00Z"}}));
    localStorage.setItem("brandy-os-menu-guide-final","seen");
  },{owner,token,expires});
  const png=await getSharp(undefined)({create:{width:32,height:48,channels:3,background:"#456987"}}).png().toBuffer();
  const meta=newProjectMeta({type:"short",purpose:"ad",target:"시험 독자",note:"",refs:[]},new Date().toISOString()); meta.yp.stage="make";
  const project={id:projectId,title:"시험 영상",version:1,ownerId:owner,assigneeId:owner,updatedAt:new Date().toISOString(),yp:meta.yp};
  const stages=Object.fromEntries((Object.keys(STAGE_RECORD) as YpStageKind[]).map(kind=>[kind,{id:crypto.randomUUID(),version:1,data:stageData(kind,null,"short")} ]));
  let short={version:1,brief:{purpose:"ad",duration:30,product:"시험 상품",audience:"시험 독자",goal:"상세 내용 확인",landingUrl:"",evidence:"검증된 설명",appeal:"편한 사용"},
    scenes:[{seconds:10,text:"첫 장면",voice:"시험용 대사",note:"",asset:"종이 위 연필",assetId:"old-image"},{seconds:0,text:"둘째 장면",voice:"다른 대사",note:"",asset:"책상",assetId:"second-image"}],
    images:{"old-image":{name:"기존 이미지",url:"/fixture-old.png"},"second-image":{name:"둘째 이미지",url:"/fixture-second.png"}},appeals:[],ai:null,aiScenes:null,render:null,square:null,portrait:null};
  const records=new Map<string,VideoImageResult>(), created:Record<string,unknown>[]=[], uploads:string[]=[], errors:string[]=[];
  let calls=0;
  page.on("pageerror",error=>errors.push(error.message));
  await page.route("**/*",async route=>{
    const req=route.request(),url=new URL(req.url());
    if(url.hostname==="image-ui-test.supabase.co") {
      if(url.pathname==="/rest/v1/os_profiles")return route.fulfill({json:{id:owner,role:"admin",display_name:"시험 담당자",is_active:true}});
      if(url.pathname.startsWith("/storage/")){uploads.push(url.pathname);return route.fulfill({json:{Key:"fixture"}});}
      return route.fulfill({json:{user:{id:owner}}});
    }
    if(url.hostname!=="127.0.0.1")return route.abort();
    if(url.pathname.startsWith("/fixture-"))return route.fulfill({contentType:"image/png",body:png});
    if(!url.pathname.startsWith("/api/"))return route.continue();
    const base="/api/v1/content/youtube/projects";
    if(url.pathname===base){
      if(req.method()==="POST"){created.push(req.postDataJSON());return route.fulfill({json:{project:{...project,yp:{...project.yp,stage:"topic"}}}});}
      return route.fulfill({json:{projects:[project]}});
    }
    if(url.pathname===`${base}/${projectId}`)return route.fulfill({json:{project,stages,finals:[]}});
    if(url.pathname===`${base}/${projectId}/short`){
      if(req.method()==="PATCH"){const body=req.postDataJSON();expect(body.expectedVersion).toBe(short.version);short={...short,...body,version:short.version+1};}
      if(req.method()==="POST"){
        Object.assign(short.images,{"new-image":{name:"생성 이미지",url:"/fixture-generated.png"}});
        return route.fulfill({json:{assetId:"new-image",path:"fixture/scene.png",token:"fixture-upload",mimeType:"image/png"}});
      }
      return route.fulfill({json:{short}});
    }
    if(url.pathname==="/api/v1/content/video-images"){
      if(req.method()==="GET")return route.fulfill({json:url.searchParams.has("id")?records.get(url.searchParams.get("id")!):{images:[...records.values()]}});
      const body=req.postDataJSON();
      if(body.action==="create")records.set(body.id,{id:body.id,version:1,input:body.input,status:"ready",attempts:0,activeUntil:null});
      const row=records.get(body.id)!;
      if(body.action==="generate"){
        calls++;row.attempts++;row.version+=2;
        if(failFirst&&calls===1){row.status="failed";row.error="시험용 생성 실패";return route.fulfill({status:503,json:{error:{code:"FIXTURE",message:row.error}}});}
        row.status="done";row.url="/fixture-generated.png";delete row.error;
      }
      return route.fulfill({json:row});
    }
    if(url.pathname==="/api/v1/content/image-creatives/products")return route.fulfill({json:{products:[{id:"fixture",product:"시험 상품",brand:"시험",audience:"시험 독자",offer:"검증된 설명",objective:"상세 내용 확인",funnel:"상품 확인",source:{id:crypto.randomUUID(),title:"시험 상품 정본",version:2}}]}});
    if(url.pathname==="/api/v1/content/youtube-automation/ai-jobs")return route.fulfill({json:{job:null,myAi:{keys:0,lastUsedAt:null}}});
    if(url.pathname.endsWith("/channel-styles"))return route.fulfill({json:{styles:[],version:0,purposes:[]}});
    if(url.pathname.endsWith("/menu-access"))return route.fulfill({json:{policies:[],ready:true}});
    return route.fulfill({json:{projects:[],items:[],topics:[],members:[],records:[],channels:[],connections:[],policies:[],jobs:[],canConfirm:true}});
  });
  return {projectId,records,created,uploads,errors,calls:()=>calls,short:()=>short};
}

test("one product choice starts an ad with preserved canon facts and no destination or campaign typing",async({page})=>{
  const f=await fixture(page);await page.goto("/content/projects?platform=ad");
  await page.getByRole("button",{name:"정본으로 광고 만들기",exact:true}).click();
  await page.getByRole("combobox",{name:"상품 선택",exact:true}).selectOption("fixture");
  await expect(page.getByLabel("이번에 강조할 내용")).toBeVisible();
  await expect(page.getByLabel("캠페인 이름 · 비워 두면 자동")).not.toBeVisible();
  await page.getByRole("button",{name:"이 설정으로 영상 광고 시작",exact:true}).click();
  await expect.poll(()=>f.created.length).toBe(1);
  const input=f.created[0] as {title:string;adSetup:{evidence:string;landingUrl:string;campaign:string;productSource:{source:{version:number}}}};
  expect(input.title).toBe("시험 상품 영상 광고");expect(input.adSetup.evidence).toBe("검증된 설명");expect(input.adSetup.landingUrl).toBe("");
  expect(input.adSetup.campaign).toMatch(/^ad-/);expect(input.adSetup.productSource.source.version).toBe(2);
});

test("generate, recover after reload, retry and explicitly apply to only the chosen scene",async({page},info)=>{
  const f=await fixture(page,true);await page.goto(`/content/make?project=${f.projectId}`);
  await page.getByRole("button",{name:"장면 1 AI 이미지 만들기",exact:true}).click();
  const panel=page.getByRole("region",{name:"AI로 장면 이미지 만들기"});
  await expect(panel.getByLabel("이미지 요청")).toHaveValue("종이 위 연필");
  await panel.getByRole("button",{name:"새 이미지 만들기",exact:true}).click();
  await page.getByRole("dialog").getByRole("button",{name:"이미지 생성",exact:true}).click();
  await expect(panel.getByRole("alert")).toContainText("시험용 생성 실패");expect(f.uploads).toHaveLength(0);
  await page.reload();await page.getByRole("button",{name:"장면 1 AI 이미지 만들기",exact:true}).click();
  expect(f.calls()).toBe(1);
  await panel.getByRole("button",{name:"이 요청으로 다시 생성",exact:true}).click();
  await page.getByRole("dialog").getByRole("button",{name:"이미지 생성",exact:true}).click();
  await expect(panel.getByRole("img",{name:/AI 생성 장면 이미지/})).toBeVisible();
  expect(f.short().scenes[0].assetId).toBe("old-image");expect(f.uploads).toHaveLength(0);
  await page.setViewportSize({width:390,height:844});
  await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await page.screenshot({path:info.outputPath("scene-image-preview-mobile.png"),fullPage:true});
  await panel.getByRole("button",{name:"1번 장면에 적용",exact:true}).click();
  await expect.poll(()=>f.short().scenes[0].assetId).toBe("new-image");expect(f.short().scenes[1].assetId).toBe("second-image");
  expect(f.calls()).toBe(2);expect(f.uploads).toHaveLength(1);expect(f.errors).toEqual([]);
});

test("editing the selected scene while waiting keeps the saved candidate but refuses a stale apply",async({page})=>{
  const f=await fixture(page);await page.goto(`/content/make?project=${f.projectId}`);
  await page.getByRole("button",{name:"장면 1 AI 이미지 만들기",exact:true}).click();
  const panel=page.getByRole("region",{name:"AI로 장면 이미지 만들기"});
  await panel.getByRole("button",{name:"새 이미지 만들기",exact:true}).click();
  await page.getByRole("dialog").getByRole("button",{name:"이미지 생성",exact:true}).click();
  await expect(panel.getByRole("img",{name:/AI 생성 장면 이미지/})).toBeVisible();
  await page.getByText("자막 · 내레이션 · 길이 수정",{exact:true}).first().click();
  await page.getByLabel("장면 1 자막",{exact:true}).fill("고친 장면");
  await panel.getByRole("button",{name:"1번 장면에 적용",exact:true}).click();
  await expect(panel.getByRole("alert")).toContainText("장면 내용이나 순서가 바뀌었어요");
  expect(f.uploads).toHaveLength(0);expect(f.short().scenes[0].assetId).toBe("old-image");
});
