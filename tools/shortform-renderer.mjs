import { spawn,execFileSync } from "node:child_process";
import { readFileSync,writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { prepareShortformDiagrams } from "./shortform-diagrams.mjs";
import { adCaptionBeats } from "../lib/ad-video-editing.mjs";

const captionTool=fileURLToPath(new URL("./shortform-caption.py",import.meta.url));
// 9:16 for Shorts · Reels, 1:1 and 4:5 for feed ads (owner requests 2026-10-25). A wide original keeps its own band; the caption plate sits below it.
export const SHORTFORM_LAYOUTS={
  "9:16":{w:720,h:1280,bgW:180,bgH:320,wideH:600,wideY:220,maxrate:"2500k",caption:{font:38,line:52,maxWidth:600,margin:36,compactTop:840,bottom:1100}},
  "1:1":{w:1080,h:1080,bgW:270,bgH:270,wideH:608,wideY:80,maxrate:"3000k",caption:{font:52,line:70,maxWidth:940,margin:50,compactTop:752,bottom:1040}},
  "4:5":{w:1080,h:1350,bgW:216,bgH:270,wideH:608,wideY:220,maxrate:"3500k",caption:{font:52,line:70,maxWidth:940,margin:50,compactTop:900,bottom:1270}},
};
const fail=(code)=>Object.assign(new Error(code),{code});
export function checkShortformRuntime(){
  try{
    execFileSync(process.env.SHORTFORM_FFMPEG||"ffmpeg",["-version"],{stdio:"ignore"});
    execFileSync(process.env.SHORTFORM_FFPROBE||"ffprobe",["-version"],{stdio:"ignore"});
    execFileSync(process.env.MINDMAP_PYTHON||"python3",["-c",
      "import os; from PIL import ImageFont; ImageFont.truetype(os.environ.get('SHORTFORM_FONT_FILE', '/System/Library/Fonts/AppleSDGothicNeo.ttc'), 38)"],
    {stdio:"ignore"});
  }catch{throw fail("SHORTFORM_RUNTIME_MISSING");}
}
async function run(command,args){
  await new Promise((resolve,reject)=>{
    const child=spawn(command,args,{stdio:["ignore","ignore","pipe"]});let stderr="";
    const timer=setTimeout(()=>{child.kill("SIGKILL");reject(fail("SHORTFORM_RENDER_TIMEOUT"));},10*60_000);
    child.stderr.on("data",chunk=>{stderr=(stderr+chunk).slice(-4000);});
    child.on("error",error=>{clearTimeout(timer);reject(error);});
    child.on("close",code=>{clearTimeout(timer);if(code===0)resolve();else reject(fail(stderr.includes("SHORTFORM_CAPTION_TOO_LONG")?"SHORTFORM_CAPTION_TOO_LONG":"SHORTFORM_RENDER_FAILED"));});
  });
}
export function probeShortform(file,ffprobe=process.env.SHORTFORM_FFPROBE||"ffprobe"){
  const value=JSON.parse(execFileSync(ffprobe,["-v","error","-show_streams","-show_format","-of","json",file],{encoding:"utf8",timeout:20_000}));
  return {duration:Number(value.format.duration),video:value.streams.find(stream=>stream.codec_type==="video"),
    audio:value.streams.find(stream=>stream.codec_type==="audio")};
}
/** Local files only. URL fetching and credentials stay in the worker. */
export async function renderShortform({mode,scenes,sourceFile,dir,aspect="9:16",ad1080=false,adEditing,ffmpeg=process.env.SHORTFORM_FFMPEG||"ffmpeg",python=process.env.MINDMAP_PYTHON||"python3"}){
  const L=SHORTFORM_LAYOUTS[aspect];
  if(!L||!["direct","reuse"].includes(mode)||!Array.isArray(scenes)||!scenes.length||scenes.length>20)throw fail("SHORTFORM_PLAN_INVALID");
  if((adEditing!==undefined&&adEditing!=="dynamic")||(adEditing&&mode!=="direct"))throw fail("SHORTFORM_PLAN_INVALID");
  scenes=await prepareShortformDiagrams({mode,scenes,dir,aspect,python,ffmpeg});
  const segments=[];let total=0;
  const source=mode==="reuse"?probeShortform(sourceFile):null;
  if(source&&!source.audio)throw fail("SHORTFORM_SOURCE_AUDIO_MISSING");
  for(const [index,scene] of scenes.entries()){
    const duration=scene.end-scene.start;
    if(!Number.isFinite(duration)||duration<=0||scene.start<0||duration>60||source&&scene.end>source.duration+0.1)
      throw fail("SHORTFORM_RANGE_INVALID");
    total+=duration;if(total>60)throw fail("SHORTFORM_DURATION_INVALID");
    if(mode==="direct"&&scene.audioFile&&probeShortform(scene.audioFile).duration>duration+0.1)
      throw fail("SHORTFORM_VOICE_TOO_LONG");
    if(mode==="direct"&&scene.hasVoice&&!scene.audioFile)throw fail("SHORTFORM_VOICE_MISSING");
    if(scene.diagramFile&&(mode!=="direct"||aspect!=="9:16"||scene.imageFile))throw fail("SHORTFORM_DIAGRAM_INVALID");
    const diagram=scene.diagramFile?probeShortform(scene.diagramFile):null;
    if(diagram&&(diagram.video?.width!==720||diagram.video?.height!==1280||diagram.audio||!Number.isFinite(diagram.duration)||Math.abs(diagram.duration-duration)>0.1))
      throw fail("SHORTFORM_DIAGRAM_INVALID");
    const visual=source?.video??diagram?.video??probeShortform(scene.imageFile).video;
    if(!visual?.width||!visual?.height)throw fail("SHORTFORM_IMAGE_INVALID");
    const wide=visual.width/visual.height>1;
    const dynamic=adEditing==="dynamic"&&!diagram;
    const beats=dynamic?adCaptionBeats(scene.text,duration):[{text:scene.text,start:0,end:duration}];
    const captions=[],output=path.join(dir,`scene-${index}.mov`);
    for(const [beatIndex,beat] of beats.entries()){
      const caption=path.join(dir,`caption-${index}-${beatIndex}.png`),data=path.join(dir,`caption-${index}-${beatIndex}.json`);
      const emphasis=index===0||index===scenes.length-1;
      writeFileSync(data,JSON.stringify({text:beat.text,compact:wide,width:L.w,height:L.h,...L.caption,...(diagram?{maxLines:2}:{}),
        ...(dynamic?{ad:true,emphasis,compact:false,font:Math.round(L.w*(emphasis?1/15:0.064)),line:Math.round(L.w*.087),maxWidth:Math.round(L.w*.84),margin:Math.round(L.w*.06),bottom:Math.round(L.h*.8),maxLines:2}:{})}));
      await run(python,[captionTool,data,caption]);captions.push(caption);
    }
    const inputs=mode==="reuse"?["-ss",String(scene.start),"-t",String(duration),"-i",sourceFile]:
      scene.diagramFile?["-i",scene.diagramFile]:["-loop","1","-framerate","30","-i",scene.imageFile];
    for(const caption of captions)inputs.push("-loop","1","-framerate","30","-i",caption);
    const audioIndex=1+captions.length;
    if(mode==="direct"){
      if(scene.audioFile)inputs.push("-i",scene.audioFile);
      else inputs.push("-f","lavfi","-i","anullsrc=channel_layout=stereo:sample_rate=48000");
    }
    // Never crop the readable foreground. A low-resolution, blurred duplicate fills unused space.
    const progress=`min(t/${duration},1)`,motion=index%4;
    // The largest foreground remains inside the frame, including its movement.
    // UI screenshots and product labels are never cropped for the sake of a zoom.
    const scale=motion===0?`(0.88+0.06*${progress})`:motion===2?`(0.94-0.06*${progress})`:"0.9";
    const front=dynamic?`[front]scale=w='trunc(${L.w}*${scale}/2)*2':h='trunc(${wide?L.wideH:L.h}*${scale}/2)*2':force_original_aspect_ratio=decrease:eval=frame,setsar=1[fg];`:
      `[front]scale=${L.w}:${wide?L.wideH:L.h}:force_original_aspect_ratio=decrease,setsar=1[fg];`;
    const x=dynamic&&motion===1?`(W-w)/2+${L.w*.025}*(2*${progress}-1)`:"(W-w)/2";
    const y=(wide?`${L.wideY}+(${L.wideH}-h)/2`:"(H-h)/2")+(dynamic&&motion===3?`+${L.h*.02}*(1-2*${progress})`:"");
    let composition=scene.diagramFile?"[0:v]setsar=1[base];":"[0:v]split=2[back][front];"+
      `[back]scale=${L.bgW}:${L.bgH}:force_original_aspect_ratio=increase,crop=${L.bgW}:${L.bgH},boxblur=12:2,eq=brightness=-0.18:saturation=0.55,scale=${L.w}:${L.h},setsar=1[bg];`+
      front+`[bg][fg]overlay=x='${x}':y='${y}'[base];`;
    for(const [beatIndex,beat] of beats.entries()){
      const previous=beatIndex===0?"base":`captioned${beatIndex-1}`,next=`captioned${beatIndex}`;
      composition+=`[${previous}][${beatIndex+1}:v]overlay=x=0:y='${dynamic?`12*max(0,1-(t-${beat.start})/0.12)`:"0"}':enable='gte(t,${beat.start})*lt(t,${beat.end})'[${next}];`;
    }
    composition+=`[${beats.length?`captioned${beats.length-1}`:"base"}]format=yuv420p[v]`;
    await run(ffmpeg,["-v","error","-y",...inputs,"-filter_complex",composition,
      "-map","[v]","-map",mode==="reuse"?"0:a:0":`${audioIndex}:a:0`,"-af","apad","-t",String(duration),"-r","30",
      "-c:v","libx264","-preset","veryfast","-crf","23","-maxrate",L.maxrate,"-bufsize","5000k","-threads","2",
      "-c:a","pcm_s16le","-ar","48000","-ac","2","-movflags","+faststart",output]);
    segments.push({file:output,duration});
  }
  const list=path.join(dir,"segments.txt"),output=path.join(dir,"shortform.mp4");
  // Generated basenames avoid quoting user-supplied filenames in the concat manifest.
  // PCM intermediates avoid AAC priming at every cut. Use editorial durations
  // for the next cut's timestamp, then encode audio once on the joined timeline.
  writeFileSync(list,segments.map(({file,duration})=>`file '${path.basename(file)}'\nduration ${duration}`).join("\n"));
  const outWidth=ad1080?1080:L.w,outHeight=ad1080?Math.round(1080*L.h/L.w):L.h;
  await run(ffmpeg,["-v","error","-y","-f","concat","-safe","1","-i",list,
    ...(ad1080?["-vf",`scale=${outWidth}:${outHeight}:flags=lanczos`]:[]),"-af","aresample=async=1:first_pts=0","-t",String(total),"-r","30",
    "-c:v","libx264","-preset","veryfast","-crf","23","-threads","2",
    "-c:a","aac","-ar","48000","-ac","2","-b:a","128k","-movflags","+faststart",output]);
  const result=probeShortform(output);
  if(result.video?.width!==outWidth||result.video?.height!==outHeight||!result.audio||Math.abs(result.duration-total)>0.2
    ||readFileSync(output).length>50_000_000)throw fail("SHORTFORM_OUTPUT_INVALID");
  return {file:output,duration:result.duration};
}
