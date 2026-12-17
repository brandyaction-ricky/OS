import { expect, test, type Page } from "@playwright/test";
import { getSharp } from "next/dist/server/image-optimizer";
import { newProjectMeta, type YpProject } from "../../lib/youtube-process/project";
import { STAGE_RECORD, stageData, type YpStageKind } from "../../lib/youtube-process/stages";
import type { YpShortView, YpBundle } from "../../components/youtube-process-data";
import type { VideoImageResult } from "../../lib/video-scene-images";

test.skip(process.env.VIDEO_IMAGE_MOCK_E2E !== "true", "Fictional auth and intercepted generation only.");
const script=`퇴근하고 소파에 누워 휴대폰만 봐요
할 일은 두 개뿐이었는데 말이죠
[사람] 시험 속 지은 씨도 그랬어요
지은 씨는 하루 종일 바쁘지 않았어요
그런데 저녁만 되면 힘이 하나도 없어요
다들 체력 문제라고 생각하죠
근데 진짜 이유는 따로 있었어요
[관계] 일한 시간보다 고른 횟수가 문제였어요
메일 하나 열 때마다 뭘 먼저 할지 정했거든요
작은 결정이 하루에 여러 번 쌓였어요
그래서 몸보다 머리가 먼저 지친 거예요
지은 씨는 아침에 순서를 한 번만 정했어요
그날 저녁엔 산책 나갈 힘이 남았대요
지친 건 일이 많아서가 아니었어요
어떤 결정을 반복했는지 떠올려 봐요`;

async function fixture(page:Page,old=false) {
  const owner=crypto.randomUUID(), id=crypto.randomUUID(), now=new Date().toISOString(), source={id:crypto.randomUUID(),title:"시험 상품 정본",version:3};
  const expires=Math.floor(Date.now()/1000)+3600, token=Buffer.from('{"alg":"HS256","typ":"JWT"}').toString("base64url")+"."+Buffer.from(JSON.stringify({sub:owner,role:"authenticated",exp:expires})).toString("base64url")+".fixture";
  await page.addInitScript(({owner,token,expires})=>{
    localStorage.setItem("sb-image-ui-test-auth-token",JSON.stringify({access_token:token,refresh_token:"fixture",expires_at:expires,expires_in:3600,token_type:"bearer",user:{id:owner,aud:"authenticated",role:"authenticated",email:"fixture@example.test",app_metadata:{provider:"email"},user_metadata:{},created_at:"2026-01-01T00:00:00Z"}}));
    localStorage.setItem("brandy-os-menu-guide-final","seen");
  },{owner,token,expires});
  const product={id:"fictional",product:"시험용 업무 노트",brand:"시험",audience:"작은 결정을 여러 번 반복하는 시험 독자",offer:"기록을 정리하는 시험용 노트. ".repeat(15),objective:"상세 내용 확인",funnel:"상품 확인",source};
  const meta=newProjectMeta({type:"short",purpose:"ad",target:product.audience,note:"",refs:[]},now);
  let project:YpProject={id,title:"시험용 업무 노트 영상 광고",version:1,ownerId:owner,assigneeId:owner,updatedAt:now,yp:{...meta.yp,adSetup:{product:product.product,brand:product.brand,audience:product.audience,offer:product.offer,goal:product.objective,evidence:product.offer,landingUrl:"",campaign:"fixture",path:"paid",aspects:["9x16"],productSource:{productId:product.id,source}}}};
  const stages=Object.fromEntries((Object.keys(STAGE_RECORD) as YpStageKind[]).map(kind=>[kind,{id:crypto.randomUUID(),version:1,data:stageData(kind,null,"short")} ])) as YpBundle["stages"];
  // An older ad: its 대본 was confirmed without a 포맷, so it is made in the scene editor.
  if(old){project={...project,yp:{...project.yp,stage:"make",gates:{...project.yp.gates,topic:{...project.yp.gates.topic,state:"ok",decidedAt:now},draft:{...project.yp.gates.draft,state:"ok",decidedAt:now}}}};
    stages.shortScript.data={...stages.shortScript.data,headCopy:"작은 결정이 쌓일 때",text:script,confirmed:{at:now,text:script,headCopy:"작은 결정이 쌓일 때"}};}
  let short:YpShortView={id:crypto.randomUUID(),version:1,brief:{purpose:"ad",duration:30,product:product.product,audience:product.audience,goal:product.objective,landingUrl:"",evidence:product.offer,appeal:""},scenes:[],images:{},appeals:[],ai:null,aiScenes:null,render:null,square:null,portrait:null};
  const jobs=new Map<string,object>(), images=new Map<string,VideoImageResult>(), requests:string[]=[], notes:string[]=[], errors:string[]=[], renders:object[]=[], finals:object[]=[];
  const png=await getSharp(undefined)({create:{width:64,height:96,channels:3,background:"#685588"}}).png().toBuffer();
  let rejectCanon=false;
  page.on("pageerror",error=>errors.push(error.message));
  await page.route("**/*",async route=>{
    const req=route.request(),url=new URL(req.url()),body=req.headers()["content-type"]?.includes("application/json")?req.postDataJSON():null;
    if(url.hostname==="image-ui-test.supabase.co"){
      if(url.pathname==="/rest/v1/os_profiles")return route.fulfill({json:{id:owner,role:"admin",display_name:"시험 담당자",is_active:true}});
      return route.fulfill({json:{user:{id:owner},Key:"fixture"}});
    }
    if(url.hostname!=="127.0.0.1")return route.abort();
    if(url.pathname==="/fixture.png")return route.fulfill({contentType:"image/png",body:png});
    if(!url.pathname.startsWith("/api/"))return route.continue();
    const base="/api/v1/content/youtube/projects";
    if(url.pathname===base){
      if(req.method()==="POST")return route.fulfill({json:{project}});
      return route.fulfill({json:{projects:[project]}});
    }
    if(url.pathname===`${base}/${id}`){
      if(body){expect(body.expectedVersion).toBe(project.version);project={...project,title:body.title??project.title,version:project.version+1,yp:{...project.yp,topic:{...project.yp.topic,target:body.target??project.yp.topic.target,note:body.note??project.yp.topic.note}}};}
      return route.fulfill({json:{project,stages,finals}});
    }
    if(url.pathname===`${base}/${id}/stages/shortScript`){
      const stage=stages.shortScript;expect(body.expectedVersion).toBe(stage.version);stage.data={...stage.data,...body.patch};stage.version++;project={...project,version:project.version+1};
      return route.fulfill({json:{project,stage}});
    }
    if(url.pathname.includes(`${base}/${id}/gates/`)){
      expect(body.expectedVersion).toBe(project.version);
      const gate=url.pathname.split("/").at(-1) as "topic"|"draft";
      project={...project,version:project.version+1,yp:{...project.yp,stage:gate==="topic"?"draft":"make",gates:{...project.yp.gates,[gate]:{state:"ok",decidedAt:now}}}};
      if(gate==="draft"){const format=stages.shortScript.data.shortFormat;stages.shortScript.data.confirmed={at:now,text:script,headCopy:stages.shortScript.data.headCopy,...(format?{shortFormat:format}:{})};stages.shortScript.version++;}
      return route.fulfill({json:{project,created:[]}});
    }
    if(url.pathname===`${base}/${id}/short`){
      if(req.method()==="PATCH"){expect(body.expectedVersion).toBe(short.version);short={...short,...body,version:short.version+1};}
      if(body?.action==="image"){
        const assetId=crypto.randomUUID();short.images[assetId]={name:"시험 이미지",url:"/fixture.png"};
        return route.fulfill({json:{assetId,path:"fixture/scene.png",token:"fixture-upload",mimeType:"image/png"}});
      }
      if(body?.action==="render"){
        expect(body.expectedVersion).toBe(short.version);renders.push(body);short.render={id:crypto.randomUUID(),status:"done",error:null,at:now,duration:30};
        finals.push({v:1,at:now,source:"short",runId:short.render.id,durationSeconds:30,name:"시험 영상"});
      }
      if(url.searchParams.has("video"))return route.fulfill({json:{url:"/fixture-video.mp4"}});
      return route.fulfill({json:{short}});
    }
    if(url.pathname==="/api/v1/content/youtube-automation/ai-jobs"){
      if(body){
        if(rejectCanon)return route.fulfill({status:409,json:{error:{code:"IMAGE_PRODUCT_CHANGED",message:"상품 정본이 바뀌었어요. 최신 상품 정보를 확인해 주세요."}}});
        expect(body.gpt).toBe("saving");requests.push(body.task);notes.push(project.yp.topic.note);
        if(body.task==="short-formula"){
          stages.shortScript.data.research={origin:"canon",trace:[source],by:"시험 AI",model:"gpt-fixture",at:now,jobId:crypto.randomUUID(),picked:[],formulas:[{name:"시험 구성",head:"[장면]의 이유",cover:"",hook:"[장면]",flow:"고민 → 근거 → 행동",why:"시험",refs:[]}],topics:[1,2,3].map(n=>({title:`시험 추천 방향 ${n}`,insight:`작은 결정을 기록하는 시험 방향 ${n}`,formula:"시험 구성",why:"정본에 있는 제공 내용"})),notes:"외부 성과 미검증"};stages.shortScript.version++;
        } else if(body.task==="short-script"){
          stages.shortScript.data={...stages.shortScript.data,headCopy:"작은 결정이 쌓일 때",text:script,insight:"기록으로 결정을 살펴봐요",hooks:[],ai:{by:"시험 AI",model:"gpt-fixture",at:now,jobId:crypto.randomUUID(),picked:[],text:script,trace:[source],formulas:[],notes:"시험 초안"}};stages.shortScript.version++;
        } else if(body.task==="short"){
          short={...short,version:short.version+1,brief:{...short.brief,appeal:"확인된 내용을 기록해요"},ai:{by:"시험 AI",model:"gpt-fixture",at:now},scenes:[1,2,3].map((n,i)=>({seconds:i===2?0:10,text:`시험 장면 ${n}`,voice:"시험용 대사",asset:`노트 위에 기록한 장면 ${n}`,note:""}))};
        }
        jobs.set(body.task,{id:crypto.randomUUID(),task:body.task,status:"done",stage:"done",executor:"gpt",tier:"saving",requestedAt:now});
      }
      return route.fulfill({json:{job:jobs.get(body?.task??url.searchParams.get("task"))??null,myAi:{keys:0,lastUsedAt:null},gptConfigured:true}});
    }
    if(url.pathname==="/api/v1/content/video-images"){
      if(!body)return route.fulfill({json:url.searchParams.has("id")?images.get(url.searchParams.get("id")!):{images:[...images.values()].filter(row=>row.input.target.kind==="short"&&row.input.target.scene===JSON.parse(url.searchParams.get("target")??"{}").scene)}});
      if(body.action==="create")images.set(body.id,{id:body.id,version:1,input:body.input,status:"ready",attempts:0,activeUntil:null});
      const row=images.get(body.id)!;if(body.action==="generate"){row.status="done";row.version++;row.attempts++;row.url="/fixture.png";}
      return route.fulfill({json:row});
    }
    if(url.pathname==="/api/v1/content/image-creatives/products")return route.fulfill({json:{products:[product]}});
    if(url.pathname.endsWith("/short-refs"))return route.fulfill({json:{refs:null}});
    if(url.pathname.endsWith("/channel-styles"))return route.fulfill({json:{styles:[],version:0,purposes:[]}});
    if(url.pathname.endsWith("/menu-access"))return route.fulfill({json:{policies:[],ready:true}});
    return route.fulfill({json:{projects:[],items:[],topics:[],members:[],formulas:[],records:[],channels:[],connections:[],jobs:[],canConfirm:true}});
  });
  return {id,requests,notes,errors,renders,images,short:()=>short,confirmed:()=>stages.shortScript.data.confirmed,reject:()=>{rejectCanon=true;}};
}
const ai=async(page:Page,name:string)=>{await page.getByRole("button",{name,exact:false}).click();await expect(page.getByRole("dialog").getByLabel("GPT 모델")).not.toBeVisible();await page.getByRole("dialog").getByRole("button",{name:"GPT로 만들기",exact:true}).click();};

// 광고 영상 경로 통일 (수정 요청 2026-12-15): an ad opens on its plan screen (it starts from 「숏폼 쓰임: 광고」); a new ad picks a 포맷 — 「기본」
// too — before its 대본 확정, and every 포맷 is then made automatically.
test("a new ad takes a direction and a script, must pick a format, then goes to automatic making",async({page},info)=>{
  const f=await fixture(page);await page.goto(`/content/plan?project=${f.id}&view=topic`);
  await expect(page.getByLabel("정밀 타겟",{exact:true})).not.toBeVisible();
  for(const theme of ["dark","light"]){await page.evaluate(theme=>{document.documentElement.dataset.theme=theme;},theme);await page.screenshot({path:info.outputPath(`new-ad-${theme}.png`),fullPage:true});}
  await ai(page,"정본으로 광고 방향 추천받기");await expect(page.getByText("시험 추천 방향 2",{exact:true})).toBeVisible();
  await page.getByRole("button",{name:"이 주제로",exact:true}).nth(1).click();
  const topicConfirm=page.locator(".yp-foot").getByRole("button",{name:/주제 확정하고 다음으로/});await expect(topicConfirm).toBeEnabled();await topicConfirm.click();
  // 광고에도 포맷 (대표 12-09): the picker sits above the AI button, without the looping one-sheet; nothing is picked for a new ad
  const formats=page.getByRole("radiogroup",{name:"광고 포맷"});await expect(formats.getByRole("radio")).toHaveCount(13);
  await expect(formats.getByRole("radio",{name:/한 장 목록/})).toHaveCount(0);await expect(formats.getByRole("radio",{name:/툰 컷/})).toBeVisible();await expect(formats.getByRole("radio",{name:/세 칸 표/})).toBeVisible();await expect(formats.getByRole("radio",{name:/세 원 겹침/})).toBeVisible();await expect(formats.getByRole("radio",{name:/사진 위 체크리스트/})).toBeVisible();await expect(formats.getByRole("radio",{name:/브이로그 자막/})).toBeVisible();
  await expect(formats.getByRole("radio",{checked:true})).toHaveCount(0);
  await formats.scrollIntoViewIfNeeded();await page.screenshot({path:info.outputPath("ad-formats.png")});
  await ai(page,"AI로 광고 대본 채우기");await expect(page.getByRole("region",{name:"광고 대본 미리보기"})).toContainText("작은 결정이 쌓일 때");
  const scriptConfirm=page.locator(".yp-foot").getByRole("button",{name:/대본 확정하고 다음으로/});
  await expect(scriptConfirm).toBeDisabled();
  await formats.getByRole("radio",{name:/^기본/}).click();await expect(formats.getByRole("radio",{name:/^기본/})).toHaveAttribute("aria-checked","true");
  await expect(scriptConfirm).toBeEnabled();await scriptConfirm.click();
  await expect(page.getByText("확정한 대본으로 광고 영상을 자동으로 만들어요.",{exact:true})).toBeVisible();
  expect(f.confirmed()?.shortFormat).toBe("classic");
  expect(f.requests).toEqual(["short-formula","short-script"]);expect(f.errors).toEqual([]);
});

test("an older ad confirmed without a format stays in the scene editor: scenes, images and the vertical MP4",async({page},info)=>{
  const f=await fixture(page,true);await page.goto(`/content/make?project=${f.id}`);
  await ai(page,"AI로 장면·이미지 요청 채우기");await expect(page.locator(".ad-scene-copy").getByText("시험 장면 1",{exact:true})).toBeVisible();
  const editing=page.getByRole("region",{name:"광고 편집과 가독성 점검"});
  await expect(editing.getByRole("button",{name:"기본 편집",exact:true})).toHaveAttribute("aria-pressed","true");
  await editing.getByRole("button",{name:"광고 리듬 · 추천",exact:true}).click();
  await expect.poll(()=>f.short().brief.adEditing).toBe("dynamic");
  await expect(editing).toContainText("10초 동안 같은 소재");
  await editing.getByText("장면별 움직임 · 자막 순서 확인",{exact:true}).click();
  await expect(editing).toContainText("천천히 확대");
  await expect(editing).toContainText("가로 이동");
  await page.reload();
  await expect(editing.getByRole("button",{name:"광고 리듬 · 추천",exact:true})).toHaveAttribute("aria-pressed","true");
  // 광고 화면 틀 (대표 12-09): the choice is saved with the head copy as its two-line title; the scene image is then asked in the toon style
  const frame=page.getByRole("region",{name:"광고 화면 틀"});
  await frame.getByRole("button",{name:"툰 컷 틀",exact:true}).click();
  await expect.poll(()=>f.short().brief.look).toBe("toon");expect(f.short().brief.lookTitle).toBe("작은 결정이\n쌓일 때");
  await expect(frame.getByLabel("화면 틀 제목")).toHaveValue("작은 결정이\n쌓일 때");
  await page.getByRole("button",{name:"장면 1 AI 이미지 만들기",exact:true}).click();
  await expect(page.getByRole("region",{name:"AI로 장면 이미지 만들기"}).getByLabel("이미지 요청")).toHaveValue(/^Korean webtoon style illustration.* 노트 위에 기록한 장면 1$/);
  await page.getByRole("button",{name:"장면 1 AI 이미지 만들기",exact:true}).click();
  await frame.scrollIntoViewIfNeeded();await page.screenshot({path:info.outputPath("ad-frame.png")});
  await frame.getByRole("button",{name:"기본",exact:true}).click();await expect.poll(()=>f.short().brief.look).toBe("classic");
  await page.setViewportSize({width:390,height:844});await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await page.screenshot({path:info.outputPath("ad-scenes-mobile.png"),fullPage:true});
  for(let scene=1;scene<=3;scene++){
    await page.getByRole("button",{name:`장면 ${scene} AI 이미지 만들기`,exact:true}).click();const panel=page.getByRole("region",{name:"AI로 장면 이미지 만들기"});
    await expect(panel.getByLabel("이미지 요청")).toHaveValue(`노트 위에 기록한 장면 ${scene}`);
    await panel.getByRole("button",{name:"새 이미지 만들기",exact:true}).click();await page.getByRole("dialog").getByRole("button",{name:"이미지 생성",exact:true}).click();
    await expect(panel.getByRole("img",{name:/AI 생성 장면 이미지/})).toBeVisible();await panel.getByRole("button",{name:`${scene}번 장면에 적용`,exact:true}).click();
  }
  await page.getByRole("button",{name:"세로 9:16 만들기",exact:true}).click();await page.getByRole("dialog").getByRole("button",{name:"확인하고 만들기",exact:true}).click();
  await expect.poll(()=>f.renders.length).toBe(1);await expect(page.getByRole("button",{name:"MP4 내려받기",exact:true})).toBeVisible();
  expect(f.requests).toEqual(["short"]);expect(f.short().scenes.every(scene=>scene.assetId)).toBe(true);expect(f.errors).toEqual([]);
});

test("changed canon stays actionable and does not create a paid AI job",async({page})=>{
  const f=await fixture(page);f.reject();await page.goto(`/content/plan?project=${f.id}&view=topic`);
  await ai(page,"정본으로 광고 방향 추천받기");await expect(page.getByRole("dialog").getByRole("alert")).toContainText("상품 정본이 바뀌었어요");expect(f.requests).toEqual([]);
});


test("an optional direction edit is saved before requesting AI",async({page})=>{
  const f=await fixture(page);await page.goto(`/content/plan?project=${f.id}&view=topic`);
  await page.getByText("전달 사항 더 쓰기 (선택)",{exact:true}).click();
  await page.getByLabel("전달 사항",{exact:true}).fill("시험용 요청: 기록하는 장면으로 시작");
  await ai(page,"정본으로 광고 방향 추천받기");
  await expect.poll(()=>f.notes[0]).toBe("시험용 요청: 기록하는 장면으로 시작");
  expect(f.errors).toEqual([]);
});
