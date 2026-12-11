"""OHC logo render laboratory: make versioned panel assets in CI, never replace live logo."""
import sys
from pathlib import Path
import cv2 as cv
import numpy as np
from PIL import Image, ImageDraw, ImageFont

SLOTS = [(224,378,290,465),(290,373,352,458),(1027,391,1101,481),(1102,397,1176,491)]
REGIONS = [(218,367,363,477),(1018,383,1185,502)]
ORIGINAL = ["26","27"]
REFERENCES = {"0":(162,387,229,472),"2":SLOTS[0],"6":SLOTS[1],"7":SLOTS[3]}
FONT = "/usr/share/fonts/truetype/liberation2/LiberationSans-BoldItalic.ttf"

def build(source, target):
    base = np.array(Image.open(source).convert("RGBA"))
    if base.shape != (1254,1254,4):
        raise ValueError(f"Unexpected original size: {base.shape}")
    target.mkdir(parents=True, exist_ok=True)
    Image.fromarray(base).save(target/"original.png")
    font = ImageFont.truetype(FONT, 160)
    def face(box):
        x,y,X,Y = box
        rgb = base[y:Y,x:X,:3].astype(int)
        lo,hi = rgb.min(2),rgb.max(2)
        mask = ((lo>112)&(hi-lo<85)).astype("uint8")
        n,lab,stats,_ = cv.connectedComponentsWithStats(mask, connectivity=8)
        if n<2: raise ValueError("Original digit not found")
        m = (lab==1+int(np.argmax(stats[1:,4]))).astype("uint8")*255
        return cv.morphologyEx(m,cv.MORPH_CLOSE,np.ones((3,3),np.uint8))
    def glyph(d,i):
        x,y,X,Y=SLOTS[i]; w,h=X-x,Y-y
        # The four available digits use contours extracted from the original.
        # Missing contours are draft, not approved artwork.
        if d in REFERENCES:
            m=face(REFERENCES[d])
            ys,xs=np.where(m>0)
            m=m[ys.min():ys.max()+1,xs.min():xs.max()+1]
            mask=cv.resize(m,(w,h),interpolation=cv.INTER_CUBIC)
        else:
            img=Image.new("L",(220,220))
            ImageDraw.Draw(img).text((10,-4),d,font=font,fill=255)
            img=img.crop(img.getbbox())
            width=round(w*.75) if d=="1" else w
            m=np.array(img.resize((width*3,h*3),Image.Resampling.LANCZOS))
            canvas=np.zeros((h*3,w*3),np.uint8)
            offset=(w-width)*3//2
            canvas[:,offset:offset+width*3]=m
            if i<2: mat=np.float32([[1,0,0],[-.10,.91,.10*w*3]])
            else: mat=np.float32([[1,0,0],[.10,.91,0]])
            mask=cv.resize(cv.warpAffine(canvas,mat,(w*3,h*3),flags=cv.INTER_CUBIC),(w,h),interpolation=cv.INTER_AREA)
        t=np.linspace(0,1,h)
        shade=np.interp(t,[0,.20,.43,.65,.82,1],[254,245,251,181,192,226])
        dist=cv.distanceTransform((mask>100).astype("uint8"),cv.DIST_L2,3)
        shade=np.broadcast_to(shade[:,None],(h,w)).copy()
        shade[dist<1.6]=245
        rgba=np.zeros((h,w,4),np.uint8)
        rgba[:,:,:3]=shade[:,:,None];rgba[:,:,3]=mask
        return rgba
    # Compute each slot mask and glyph once. Full panel patches include background,
    # allowing an exact copy of unmodified pixels rather than a global re-render.
    for side,(a,b,c,d) in enumerate(REGIONS):
        region=base[b:d,a:c].copy()
        rgb=region[:,:,:3].astype(int);r,g,bl=rgb[:,:,0],rgb[:,:,1],rgb[:,:,2]
        rim=((r>190)&(g>145)&(bl<135)) | ((g>225)&(r<150)&(bl<150)) | ((r>230)&(bl>230)&(g<150))
        masks=[];faces=[];glyphs=[]
        for i in range(side*2,side*2+2):
            x,y,X,Y=SLOTS[i]
            m=np.zeros(region.shape[:2],np.uint8)
            m[y-b:Y-b,x-a:X-a]=face(SLOTS[i])
            faces.append(m)
            m=cv.dilate(m,cv.getStructuringElement(cv.MORPH_ELLIPSE,(13,13)))
            m[rim]=0
            masks.append(m)
            glyphs.append({str(n):glyph(str(n),i) for n in range(10)})
        sheet=Image.new("RGBA",(region.shape[1]*2,region.shape[0]*5),(0,0,0,0))
        for n in range(100):
            suffix=f"{n:02d}"
            changed=[j for j in range(2) if suffix[j]!=ORIGINAL[side][j]]
            result=region.copy()
            if changed:
                mask=np.zeros(region.shape[:2],np.uint8)
                for j in changed: mask|=masks[j]
                for j in range(2):
                    if j not in changed: mask[faces[j]>0]=0
                result[:,:,:3]=cv.inpaint(region[:,:,:3].copy(),mask,7,cv.INPAINT_TELEA)
                im=Image.fromarray(result)
                for j in changed:
                    x,y,X,Y=SLOTS[side*2+j]
                    gl=glyphs[j][suffix[j]]
                    shadow=Image.new("RGBA",(X-x,Y-y),(0,0,0,0))
                    shadow.putalpha(Image.fromarray(gl[:,:,3]).point(lambda p:int(p*.85)))
                    im.alpha_composite(shadow,(x-a+3,y-b+5))
                    im.alpha_composite(Image.fromarray(gl),(x-a,y-b))
                result=np.array(im)
                # Protect the face of the other existing digit when it did not change.
                for j in range(2):
                    if j not in changed: result[faces[j]>0]=region[faces[j]>0]
            Image.fromarray(result).save(target/f"{side}-{suffix}.png")
            if n%11==0:
                k=n//11
                sheet.paste(Image.fromarray(result),(k%2*region.shape[1],k//2*region.shape[0]))
            if suffix==ORIGINAL[side]:
                assert np.array_equal(result,region)
        sheet.save(target/f"digits-{side}.png")
    # Prove the original edition reproduces every decoded pixel exactly.
    copy=base.copy()
    for side,(a,b,c,d) in enumerate(REGIONS):
        copy[b:d,a:c]=np.array(Image.open(target/f"{side}-{ORIGINAL[side]}.png").convert("RGBA"))
    assert np.array_equal(copy,base)
    assert len(list(target.glob("[01]-[0-9][0-9].png")))==200
    print("OHC: 200 draft panel variants; original 2026–2027 exact.")

if __name__=="__main__":
    build(Path(sys.argv[1]),Path(sys.argv[2]))
