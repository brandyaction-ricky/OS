import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import ts from "typescript";
import * as crypto from "node:crypto";
import * as zod from "zod";
import * as editing from "../lib/ad-video-editing.mjs";

class ApiError extends Error { constructor(status,code,message){super(message);this.status=status;this.code=code;} }
function load(file,modules){
  const compiled={exports:{}};
  runInNewContext(ts.transpileModule(readFileSync(new URL(`../${file}`,import.meta.url),"utf8"),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,
    {module:compiled,exports:compiled.exports,require:name=>modules[name],URL,Date,Map,Set});
  return compiled.exports;
}
const catalog=load("lib/shortform-diagram-catalog.ts",{"./shortform-diagram-catalog.json":{default:JSON.parse(readFileSync(new URL("../lib/shortform-diagram-catalog.json",import.meta.url),"utf8"))}});
const contract=load("lib/shortform-production.ts",{zod,"./http":{ApiError},"./shortform-diagram-catalog":catalog});
const api=load("lib/server/youtube-process-short.ts",{zod,"node:crypto":crypto,"@/lib/http":{ApiError},"@/lib/ad-video-editing.mjs":editing,
  "@/lib/shortform-production":contract,"@/lib/youtube-process/project":{projectName:p=>p.title},"./content-generation":{SHORTFORM_CANON_TITLE:"Fixture procedure"}});
const brief={...contract.DEFAULT_SHORTFORM_BRIEF,mode:"direct",purpose:"ad",adEditing:"dynamic",duration:15,product:"Fixture",audience:"Reviewer",goal:"Check",evidence:"Supplied material",appeal:"One benefit"};
const project={id:"fixture",title:"Technical QA",yp:{topic:{target:"Reviewer",note:"",refs:[]}}};
test("AI ad instructions request short varied shots while preserving source and confirmed-script constraints",()=>{
  const prompt=api.shortJobCard(project,brief,[],30,"Confirmed fixture script");
  assert.ok(prompt.includes("5~7개"));assert.ok(prompt.includes("대부분 2~4초"));
  assert.ok(prompt.includes("인접 장면은 서로 다른 구도"));assert.ok(prompt.includes("확보하지 않은 실제 후기"));
  assert.ok(prompt.includes("Confirmed fixture script"));assert.ok(prompt.includes("대본에 없는 주장"));
  const organic=api.shortJobCard(project,{...brief,purpose:"organic"},[],30);
  assert.ok(organic.includes("3~8개"));assert.ok(!organic.includes("인접 장면은 서로 다른 구도"));
  assert.notEqual(api.shortJobInputKey(project,brief),api.shortJobInputKey(project,{...brief,adEditing:"basic"}));
});
test("AI results with unreadable captions are returned for repair instead of entering a paid render",()=>{
  const cut={start:"00:00",end:"00:15",text:"확인할 메시지",note:"",voice:"",asset:"Fixture",missingAsset:true};
  const result={appeals:[],chosen:null,cuts:[cut]};
  assert.equal(api.checkShortResult(result,brief).cuts.length,1);
  assert.throws(()=>api.checkShortResult({...result,cuts:[{...cut,text:"가".repeat(240)}]},brief),{code:"SHORTFORM_CAPTION_TOO_FAST"});
  assert.equal(api.shortSaveSchema.safeParse({expectedVersion:1,brief:{adEditing:"dynamic"}}).success,true);
  assert.equal(api.shortSaveSchema.safeParse({expectedVersion:1,brief:{adEditing:"unknown"}}).success,false);
});
