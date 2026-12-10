import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import test from "node:test";
import ts from "typescript";
import * as crypto from "node:crypto";
import * as zod from "zod";
import { imageBriefMatchesProduct } from "../lib/image-creative/products.ts";

class ApiError extends Error { constructor(status, code, message) { super(message); this.status=status; this.code=code; } }
const source={id:"11111111-1111-4111-8111-111111111111",title:"시험 상품 정본",version:3};
const product={id:"fictional-product",product:"시험 상품",brand:"시험",audience:"시험 독자",offer:"확인된 제공 내용",objective:"상품 확인",source};
const project={id:"p1",title:"시험 광고",yp:{topic:{type:"short",purpose:"ad",target:product.audience,note:"",refs:[]},adSetup:{...product,goal:product.objective,evidence:product.offer,productSource:{productId:product.id,source}}}};
function moduleAt(file, modules) {
  const compiled={exports:{}};
  runInNewContext(ts.transpileModule(readFileSync(new URL(file,import.meta.url),"utf8"),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,
    {module:compiled,exports:compiled.exports,require:name=>modules[name],console,Date,Map,Set});
  return compiled.exports;
}
test("ad generation resolves only actor-readable canon and rejects stale or edited facts",async()=>{
  let rows=[product], seen;
  const api=moduleAt("../lib/server/ad-canon-context.ts",{"@/lib/http":{ApiError},"@/lib/youtube-process/canon-trace":{PRODUCT_CANON_SECTIONS:["0. 한눈에 보기","1. 상품 사실"]},"@/lib/image-creative/products":{imageBriefMatchesProduct},"./image-ad-products":{readImageAdProducts:async actor=>{seen=actor;return rows;}}});
  const actor={ownerId:"fictional-owner"};
  assert.equal(JSON.stringify(await api.adCanonContext(actor,project)),JSON.stringify([{...source,sections:["0. 한눈에 보기","1. 상품 사실"]}]));assert.equal(seen,actor);
  for(const changed of [[],[{...product,source:{...source,version:4}}],[{...product,offer:"변경된 제공 내용"}],[{...product,needsData:"원문 확인 필요"}]]) {
    rows=changed;await assert.rejects(api.adCanonContext(actor,project),error=>error.code==="IMAGE_PRODUCT_CHANGED");
  }
  assert.equal((await api.adCanonContext(actor,{yp:{topic:{purpose:"organic"}}})).length,0);
});
test("canon topic requests carry actual product facts, skip external evidence claims and invalidate on product changes",async()=>{
  const db={from:()=>({select:()=>({eq:()=>({maybeSingle:async()=>({data:null})})})})};
  const api=moduleAt("../lib/server/youtube-process-short-script.ts",{
    "node:crypto":crypto,zod,"@/lib/http":{ApiError},"@/lib/youtube-process/project":{projectName:p=>p.title},
    "@/lib/youtube-process/short-script":{SHORT_TOPIC_MAX:50,SHORT_REF_BAR_TEXT:"시험 기준"},"@/lib/ad-production":{AD_COPY_RULES:[]},
    "@/lib/image-creative/products":{IMAGE_PRODUCT_CANON_TITLES:[]},"./youtube-process-ai":{v1Stages:state=>state},
    "./youtube-process-stages":{ypUuid:()=>"warehouse"},"./youtube-process-short-refs":{doneShortRefs:async()=>null},
    "@/lib/web-short-formats":await import("../lib/web-short-formats.ts"),
  });
  const state={project,shortScript:{data:{query:"",refs:[]}}};
  const card=await api.shortFormulaCard(db,state,45,undefined,true,[source]);
  assert(card.includes(product.offer));assert(card.includes(source.id));assert(card.includes("외부 레퍼런스 없이 정본에서 만든 초안"));
  assert(!card.includes("두 이미지를 반드시 내려받아"));assert(card.includes("picked는 []"));
  const sectioned=await api.shortFormulaCard(db,state,45,undefined,true,[{...source,sections:["0. 한눈에 보기","1. 상품 사실"]}]);
  assert(sectioned.includes("「0. 한눈에 보기」 · 「1. 상품 사실」 절만 읽습니다"),"a staff AI reads the same sections GPT is given");
  const changed={...state,project:{...project,yp:{...project.yp,adSetup:{...project.yp.adSetup,offer:"바뀐 제공 내용"}}}};
  assert.notEqual(api.shortFormulaInputKey(state),api.shortFormulaInputKey(changed));
});
