"""베이직한 마케팅 이야기 화면 부품 (GPT 인계본 drawing.py, 2026-12-14). 1920×1080 기준. 중앙 문구, 고정 원화, 하단 자막.
Ported as is, three changes: the asset folder comes from BASIC_ASSETS (the company character, fonts and opening live on the render PC,
never in git), the pose loader (puppet.py) is inlined, and the per-episode figure scenes (lesson_art) are left out."""
import json, os
from functools import lru_cache
from pathlib import Path
from PIL import Image, ImageFont, ImageDraw

ASSETS = Path(os.environ.get("BASIC_ASSETS", "assets"))
HOST = ASSETS / "host"


@lru_cache(4)
def base(pose):
    spec = json.loads((HOST / "poses.json").read_text())[pose]
    x, y, w, h = spec["crop"]
    with Image.open(HOST / spec["file"]) as src:
        return src.crop((x, y, x + w, y + h)).convert("RGBA")


@lru_cache(16)
def still(pose, height):
    im = base(pose)
    return im.resize((round(im.width * height / im.height), height), Image.Resampling.LANCZOS)
RED="#f60814"
BAND="#cc0012"
BAND_CENTER=950
BAND_TOP=886
WHITE="#ffffff"
FONTS={"caption":"Pretendard-ExtraBold.otf","bold":"Pretendard-Bold.otf","heavy":"Pretendard-Black.otf","pen":"NanumPenScript-Regular.ttf"}


@lru_cache(100)
def font(size,face):
    return ImageFont.truetype(str(ASSETS/"fonts"/FONTS[face]),round(size))


@lru_cache(180)
def label(line,size,face="bold",color=WHITE,maxwidth=1580,accent=RED):
    if not line.strip() or line.count("*")%2:
        raise ValueError("강조 표시 또는 빈 문장 확인 — "+line)
    words=line.split("*")
    f=font(size,face)
    length=sum(f.getlength(t) for t in words)
    if length>maxwidth:
        size=int(size*maxwidth/length)
        if size<32:
            raise ValueError("한 줄 문구가 너무 깁니다 — "+line)
        f=font(size,face)
    pic=Image.new("RGBA",(int(maxwidth+40),int(size*1.8)))
    pen=ImageDraw.Draw(pic)
    x=10
    for i,part in enumerate(words):
        pen.text((x,size*1.2),part,anchor="ls",fill=accent if i%2 else color,font=f)
        x+=f.getlength(part)
    rect=pic.getbbox()
    if not rect:
        raise ValueError("표시할 수 없는 문구 — "+line)
    return pic.crop(rect)


@lru_cache(90)
def subtitle(text):
    """1080p 실측. 띠 상단과 활자 기준선을 고정하고 쉼표 꼬리는 아래로 확장한다."""
    scale=4
    face=font(50*scale,"caption")
    # 드문 영문/숫자 단독 자막도 한글과 같은 기준선을 사용한다.
    size=round(face.getlength(text))+scale*20
    mask=Image.new("L",(size,scale*88))
    ImageDraw.Draw(mask).text((scale*8,scale*61),text,font=face,fill=255,anchor="ls")
    base_top=61*scale+face.getbbox('손님이',anchor='ls')[1]
    rect=mask.getbbox()
    if not rect:
        raise ValueError("빈 자막")
    top=min(rect[1],base_top)
    mask=mask.crop((rect[0],top,rect[2],max(rect[3],base_top+45*scale)))
    skew=.176
    ink=mask.transform((mask.width+scale*16,mask.height),Image.Transform.AFFINE,
                       (1,skew,-skew*mask.height,0,1,0),resample=Image.Resampling.BICUBIC)
    x0,_,x1,_=ink.point(lambda v: 255 if v>=64 else 0).getbbox()
    ink=ink.crop((x0,0,x1,ink.height))
    w=round(.978*ink.width/scale)
    h=round(ink.height/scale)
    if w>1632:
        raise ValueError("한 줄 자막이 너무 깁니다. caption_breaks로 나눠 주세요. "+text)
    ink=ink.resize((w,h),Image.Resampling.LANCZOS)
    width,height=w+24,max(69,h+24)
    mask=Image.new("L",(width*scale,height*scale))
    ImageDraw.Draw(mask).rounded_rectangle((0,0,mask.width-1,mask.height-1),radius=24*scale,fill=255)
    back=Image.new("RGBA",(width,height),BAND)
    back.putalpha(mask.resize(back.size,Image.Resampling.LANCZOS))
    back.paste(WHITE,(12,12,12+w,12+h),ink)
    return back


@lru_cache(120)
def headline(text,limit=1510):
    """중앙 문구는 하단 자막과 다른 크기·자간을 사용한다."""
    if not text.strip() or text.count('*')%2:
        raise ValueError("문구와 강조 표시를 확인하세요.")
    scale=3
    face=font(72*scale,'bold')
    x=8*scale
    canvas=Image.new('RGBA',(round(face.getlength(text))+x*2,116*scale))
    pen=ImageDraw.Draw(canvas)
    accent=False
    for ch in text:
        if ch=='*':
            accent=not accent
            continue
        pen.text((round(x),0),ch,font=face,fill=RED if accent else WHITE)
        x+=face.getlength(ch)-.04*face.size
    canvas=canvas.crop(canvas.getbbox())
    w=min(limit,round(canvas.width/scale))
    return canvas.resize((w,round(canvas.height*w/canvas.width)),Image.Resampling.LANCZOS)


def paste(im,layer,cx,cy,scale=1,opacity=1):
    if opacity<=0:
        return
    if scale!=1:
        layer=layer.resize((round(layer.width*scale),round(layer.height*scale)),Image.Resampling.LANCZOS)
    x,y=round(cx-layer.width/2),round(cy-layer.height/2)
    if min(x,y)<0 or x+layer.width>im.width or y+layer.height>im.height:
        raise ValueError(f"화면을 벗어난 부품 {x},{y} {layer.size}")
    mask=layer.getchannel('A')
    if opacity<1:
        mask=mask.point(lambda v:round(v*opacity))
    im.paste(layer,(x,y),mask)


def ramp(f,n=9):
    return 1-(1-min(1,max(0,(f+1)/n)))**3


def emphasis(im,text,feature,cy,amount,size=130):
    """정답 글자에 닿으면 확대한다. 앞뒤 글자도 폭에 맞춰 이동한다."""
    left,sep,right=text.replace("*","").partition(feature)
    if not sep or not left or not right:
        raise ValueError('확대할 글자 앞뒤에 문구가 필요합니다.')
    col=tuple(round(255*(1-amount)+v*amount) for v in (255,36,43))
    pieces=[label(left.strip(),size,"heavy"),label(sep,round(size*(1+.48*amount)),"heavy",col),
            label(right.strip(),size,"heavy")]
    x=(1920-sum(p.width for p in pieces)-size*.4)/2
    for part,gap in zip(pieces,(size*.07,size*.33,0)):
        paste(im,part,x+part.width/2,cy)
        x+=part.width+gap


def bubble(im,line,scene):
    txt=label(line,58,"pen","#fffafa",960)
    # 원본의 말풍선은 인물과 한 묶음으로 중앙에 놓인다.
    x,y,_=placement(scene)
    right=x-172
    d=ImageDraw.Draw(im)
    d.rounded_rectangle((right-txt.width-110,y-146,right,y-23),radius=21,fill="#3c3939")
    d.polygon([(right-55,y-27),(right+14,y-9),(right-4,y-72)],fill="#3c3939")
    paste(im,txt,right-txt.width/2-55,y-84)


def board(im,scene,fr):
    lines=scene['lines']
    part=scene["part"]
    reveal=scene.get("reveal_frame",scene["start"])
    if part in ("S10","S11"):
        bubble(im,scene["bubble"],scene)
    if part=="D05":
        for j,line in enumerate(lines):
            if j and fr<reveal:
                continue
            focus=j and fr>=scene.get("highlight_frame",reveal)
            tag=scene.get("labels",["A","B"])[j]
            emphasis=line if "*" in line else "*"+line+"*"
            text=headline(tag+"　"+(emphasis if focus else line.replace("*","")),1440)
            paste(im,text,960,494+j*87)
        return
    if part=="S11":
        if fr>=reveal:
            card=Image.new("RGBA",(1090,156))
            ImageDraw.Draw(card).rounded_rectangle((0,0,1089,155),radius=18,fill="#efeeee")
            paste(card,label(lines[0],66,"heavy","#070707",1020),545,78)
            paste(im,card,960,540)
        return
    # 발화 구절에 맞추어 글자를 한 번에 교체한다. 위치와 크기는 고정한다.
    for j,line in enumerate(lines):
        if j and fr<reveal:
            continue
        if scene.get("feature") and fr<reveal:
            line=line.replace("*","")
        if part=="S04":
            ink=label(line.replace("*",""),83,"pen","#dfdddd",1480)
        else:
            ink=headline(line)
        paste(im,ink,960,538+(j-(len(lines)-1)/2)*87)


def placement(scene):
    part=scene["part"]
    if part in ("S10","S11"):
        # 말풍선 글자 폭에 따라 인물만 좌우로 배치하고 장면 내내 고정한다.
        w=label(scene["bubble"],58,"pen","#fffafa",960).width
        return (round(960+(w+160)/2),300 if part=="S11" else 310,244)
    if part in ("S03","S04","S46"):
        return (960,297 if len(scene["lines"])==2 else 336,252)
    return None


def render_frame(scene,sub,fr,height=1080):
    im=Image.new("RGB",(1920,1080))
    if scene["number"]==1 and scene["part"]=="S01":
        # 브랜디액션의 첫 질문은 검은 배경 중앙에 대사 한 줄만 보인다.
        line=sub["text"] if sub else " ".join(scene["lines"]).replace("*","")
        paste(im,label(line,70,"bold",maxwidth=1670),960,540)
    else:
        board(im,scene,fr)
        spot=placement(scene)
        if spot:
            cx,cy,h=spot
            paste(im,still(scene.get("pose","talk"),h),cx,cy)
        if sub and sub.get('mode','band')=='band':
            band=subtitle(sub.get('display_text',sub['text']))
            paste(im,band,BAND_CENTER,BAND_TOP+band.height/2)
    if height!=1080:
        im=im.resize((height*16//9,height),Image.Resampling.LANCZOS)
    return im
