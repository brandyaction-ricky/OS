import test from "node:test";
import assert from "node:assert/strict";
import { quickAdDefaults } from "../lib/ad-quick-start.ts";
import { adSetupSchema, dispositionSchema } from "../lib/ad-production-schema.ts";
import { adDisposition } from "../lib/ad-production.ts";

const brief={product:"시험 상품",brand:"시험",audience:"시험 독자",offer:"검증된 제공 내용",facts:"",objective:"내용 확인",funnel:""};
test("minimal ad defaults use only supplied facts and do not invent a destination or promises",()=>{
  const defaults=quickAdDefaults(brief,"video","","fixture-campaign");
  assert.equal(defaults.evidence,brief.offer);assert.equal(defaults.title,"시험 상품 영상 광고");assert.equal(defaults.aspect,"9x16");
  assert.equal(defaults.path,undefined);assert.equal(defaults.landingUrl,undefined);
  assert.equal(quickAdDefaults({...brief,facts:"담당자가 확인한 내용"},"image","요청 한 줄\n추가 설명","c").title,"요청 한 줄");
  assert.equal(quickAdDefaults({...brief,facts:"담당자가 확인한 내용"},"image","","c").evidence,"담당자가 확인한 내용");
});
test("creation may defer destination while retaining canon provenance; invalid URLs and fake provenance fail",()=>{
  const setup={product:brief.product,evidence:brief.offer,goal:brief.objective,landingUrl:"",campaign:"fixture",aspects:["9x16"],path:"free"};
  assert(adSetupSchema.safeParse(setup).success);
  for(const landingUrl of ["javascript:alert(1)","http://fixture.test","https://user:pass@fixture.test"])
    assert(!adSetupSchema.safeParse({...setup,landingUrl}).success);
  assert(!adSetupSchema.safeParse({...setup,productSource:{productId:"test",source:{id:"not-a-document",version:0}}}).success);
});
test("a valid destination survives the final delivery receipt and an unsafe destination is rejected",()=>{
  const receipt={kind:"published",value:"123456789012345",landingUrl:"https://fixture.test/product"};
  assert.deepEqual(adDisposition(receipt),receipt); assert.deepEqual(dispositionSchema.parse(receipt),receipt);
  assert.equal(adDisposition({...receipt,landingUrl:"javascript:alert(1)"}),undefined);
});
