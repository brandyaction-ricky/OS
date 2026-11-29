import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, mkdirSync, copyFileSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { renderShortform, probeShortform } from "../tools/shortform-renderer.mjs";

const python=process.env.MINDMAP_PYTHON||"python3";
const ready=spawnSync("ffmpeg",["-version"]).status===0&&spawnSync(python,["-c","from PIL import ImageFont; import os; ImageFont.truetype(os.environ.get('SHORTFORM_FONT_FILE','/System/Library/Fonts/AppleSDGothicNeo.ttc'),38)"]).status===0;
const ff=(args,extra={})=>execFileSync("ffmpeg",["-v","error","-y",...args],{maxBuffer:12_000_000,...extra});
test("real dynamic ads retain every aspect, audio length, visible motion and changing readable caption plates",{skip:!ready,timeout:240_000},async()=>{
  const dir=mkdtempSync(path.join(os.tmpdir(),"ad-video-real-"));
  try{
    const image=path.join(dir,"test-pattern.png"),audio=path.join(dir,"tone.wav");
    // A technical fixture, not brand artwork or a generated customer advertisement.
    ff(["-f","lavfi","-i","testsrc2=size=720x1280","-frames:v","1",image]);
    ff(["-f","lavfi","-i","sine=frequency=440:duration=4","-c:a","pcm_s16le",audio]);
    const texts=["전체 화면을 먼저 확인합니다\n중요한 부분을 살펴보세요","가까이에서 확인하세요","다른 구도로 비교하세요","마지막 문구를 읽어 보세요"];
    for(const aspect of ["9:16","1:1","4:5"]){
      const result=await renderShortform({mode:"direct",dir,aspect,ad1080:true,adEditing:"dynamic",scenes:texts.map((text,i)=>({start:i*4,end:(i+1)*4,text,imageFile:image,audioFile:audio,hasVoice:true}))});
      const probe=probeShortform(result.file),height={"9:16":1920,"1:1":1080,"4:5":1350}[aspect];
      assert.equal(probe.video.width,1080);assert.equal(probe.video.height,height);assert.ok(probe.audio);assert.ok(Math.abs(probe.duration-16)<.1);
      const frames=[.4,3.6].map(time=>ff(["-ss",String(time),"-i",result.file,"-frames:v","1","-vf","scale=270:-1","-f","rawvideo","-pix_fmt","rgb24","pipe:1"]));
      const h=Math.round(height/4);
      const difference=(top,bottom)=>{let delta=0,count=0;for(let y=Math.floor(h*top);y<Math.floor(h*bottom);y++)for(let x=30;x<240;x++)for(let c=0;c<3;c++){const p=(y*270+x)*3+c;delta+=Math.abs(frames[0][p]-frames[1][p]);count++;}return delta/count;};
      assert.ok(difference(.15,.5)>2,`${aspect}: the foreground must actually move`);
      assert.ok(difference(.72,.8)>1,`${aspect}: a new caption must actually appear`);
      const samples=ff(["-sseof","-0.3","-i",result.file,"-vn","-f","f32le","-ac","1","pipe:1"]);
      let energy=0;for(let i=0;i<samples.length;i+=4)energy+=samples.readFloatLE(i)**2;
      assert.ok(Math.sqrt(energy/(samples.length/4))>.03,"Final narration tail must remain audible");
      if(process.env.AD_VIDEO_QA_DIR){
        mkdirSync(process.env.AD_VIDEO_QA_DIR,{recursive:true});const name=aspect.replace(":","x");
        copyFileSync(result.file,path.join(process.env.AD_VIDEO_QA_DIR,`ad-${name}.mp4`));
        for(const [i,time] of [.4,3.6,5,9,13].entries())ff(["-ss",String(time),"-i",result.file,"-frames:v","1",path.join(process.env.AD_VIDEO_QA_DIR,`${name}-${i}.png`)]);
      }
    }
    await assert.rejects(renderShortform({mode:"direct",dir,adEditing:"dynamic",scenes:[{start:0,end:2,text:"가".repeat(100),imageFile:image}]}),{code:"SHORTFORM_CAPTION_TOO_FAST"});
    await assert.rejects(renderShortform({mode:"reuse",dir,adEditing:"dynamic",scenes:[{start:0,end:2,text:"확인"}]}),{code:"SHORTFORM_PLAN_INVALID"});
  }finally{rmSync(dir,{recursive:true,force:true});}
});
