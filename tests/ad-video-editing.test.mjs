import test from "node:test";
import assert from "node:assert/strict";
import { adCaptionBeats, auditAdVideo } from "../lib/ad-video-editing.mjs";
import { retainMatchingSceneImages } from "../lib/youtube-process/short.ts";

test("caption beats preserve the complete message, Unicode and punctuation with contiguous readable timing",()=>{
  const text="처음에는 전체를 살펴봅니다.\n다음에는 중요한 부분을 자세히 확인합니다. 마지막으로 비교해 보세요.";
  const beats=adCaptionBeats(text,12);
  assert.ok(beats.length>=3);
  assert.equal(beats.map(b=>b.text).join("").replace(/\s/g,""),text.replace(/\s/g,""));
  assert.equal(beats[0].start,0);assert.equal(beats.at(-1).end,12);
  beats.forEach((beat,i)=>{assert.ok(Array.from(beat.text).length<=24);assert.ok(beat.end-beat.start>=1.1);if(i)assert.equal(beat.start,beats[i-1].end);});
  const unicode="🎬".repeat(30);assert.equal(adCaptionBeats(unicode,8).map(b=>b.text).join(""),unicode);
  assert.equal(adCaptionBeats("문구 ' : %{sample} \\ 확인",4)[0].text,"문구 ' : %{sample} \\ 확인");
});
test("dense captions and invalid duration cannot be silently truncated or accelerated",()=>{
  assert.throws(()=>adCaptionBeats("가".repeat(80),2),{code:"SHORTFORM_CAPTION_TOO_FAST"});
  for(const time of [0,-1,NaN,Infinity])assert.throws(()=>adCaptionBeats("검수",time),{code:"SHORTFORM_RANGE_INVALID"});
  assert.deepEqual(adCaptionBeats("",3),[]);
});

test("AI shot replanning never reuses an old image by row number when its meaning or framing changed",()=>{
  const old={seconds:4,text:"검수 문구",voice:"검수 대사",asset:"제품 전경",note:"넓은 구도",assetId:"old"};
  assert.equal(retainMatchingSceneImages([{...old,seconds:3}],[old])[0].assetId,"old");
  for(const key of ["text","voice","asset","note"])assert.equal(retainMatchingSceneImages([{...old,[key]:"변경된 내용"}],[old])[0].assetId,undefined);
  assert.equal(retainMatchingSceneImages([{...old,diagram:{type:"fixture"}}],[old])[0].assetId,undefined);
  assert.equal(retainMatchingSceneImages([old,old],[old])[1].assetId,undefined);
});
test("QA uses actual final-scene remainder, finds repeated assets and voice density, and preserves diagrams",()=>{
  const result=auditAdVideo([{seconds:8,text:"전체 보기",voice:"말".repeat(60),assetId:"a"},{seconds:999,text:"확인",assetId:"a"}],9);
  assert.equal(result.timeline[1].seconds,1);
  assert.ok(result.warnings.some(x=>x.includes("같은 이미지")));
  assert.ok(result.warnings.some(x=>x.includes("내레이션")));
  assert.ok(result.warnings.some(x=>x.includes("마지막")));
  assert.equal(result.blockers.length,1);
  const diagram=auditAdVideo([{seconds:3,text:"가".repeat(100),diagram:{}}],3);
  assert.equal(diagram.blockers.length,0);assert.equal(diagram.timeline[0].motion,"도식 원본");
});
