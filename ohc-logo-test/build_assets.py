"""OHC logo render laboratory: make versioned panel assets in CI, never replace live logo."""
import sys
from pathlib import Path
import cv2 as cv
import numpy as np
from PIL import Image

SLOTS = [(224,378,290,465),(290,373,352,458),(1027,391,1101,481),(1102,397,1176,491)]
REGIONS = [(218,367,363,477),(1018,383,1185,502)]
ORIGINAL = ["26","27"]
REFERENCES = {"0":(162,387,229,472),"2":SLOTS[0],"6":SLOTS[1],"7":SLOTS[3]}


def build(source, target):
    base = np.array(Image.open(source).convert("RGBA"))
    if base.shape != (1254,1254,4):
        raise ValueError(f"Unexpected original size: {base.shape}")
    target.mkdir(parents=True, exist_ok=True)
    Image.fromarray(base).save(target/"original.png")
    def face(box):
        x,y,X,Y = box
        rgb = base[y:Y,x:X,:3].astype(int)
        lo,hi = rgb.min(2),rgb.max(2)
        mask = ((lo>112)&(hi-lo<85)).astype("uint8")
        n,lab,stats,_ = cv.connectedComponentsWithStats(mask, connectivity=8)
        if n<2: raise ValueError("Original digit not found")
        m = (lab==1+int(np.argmax(stats[1:,4]))).astype("uint8")*255
        return cv.morphologyEx(m,cv.MORPH_CLOSE,np.ones((3,3),np.uint8))
    # Separate local curvature for each position, measured from the uploaded
    # 2027/28 artwork. The green baseline rises, the purple baseline falls.
    # Pixel masks are first flattened, then reprojected into the actual slot.
    SLOPE = (-.12, -.07, .15, .18)
    CURVE = (.00045, .00045, .00040, .00040)
    def bend(x, w, i):
        z=x-(w-1)/2
        return SLOPE[i]*z+CURVE[i]*z*z

    def flatten(m, i):
        h,w=m.shape
        yy,xx=np.mgrid[:h+36,:w].astype(np.float32)
        out=cv.remap(m,xx,yy-18+bend(xx,w,i),cv.INTER_CUBIC,
                     borderMode=cv.BORDER_CONSTANT)
        y,x=np.where(out>90)
        return out[y.min():y.max()+1,x.min():x.max()+1]

    # The 8 is traced from the supplied 2027/28 PNG, in flattened coordinates.
    # Preserve both counters; the remaining unobserved numerals are draft paths.
    eight = [
        [(56,4.8),(45,5.8),(30,9.3),(23,14.4),(19,19.1),(16,25.5),(16,34.5),(18,38.2),(24,43.3),(17,47.4),(11,52.3),(7,57.8),(4,65.3),(4,74.3),(6,80),(12,87.1),(20,90.9),(31,92.2),(44,89),(54,83.2),(59,78.2),(65,69.1),(67,62.7),(67,53.7),(64,47.3),(57,42.6),(64,37.3),(70,29.1),(72,23.7),(72,16.7),(70,12.1),(64,7.3)],
        [(33,51.8),(41,50.5),(49,57.1),(49,62.1),(47,67.4),(42,73.3),(33,76.8),(26,75),(23,71.4),(23,62.4),(27,55.8)],
        [(39,18.8),(45,17.1),(52,18.5),(54,21.2),(54,28.2),(51,32.7),(46,36.6),(41,37.5),(38,37),(33,32.8),(32,29),(33,24.8)]
    ]
    def trace8():
        m=np.zeros((400,320),np.uint8)
        for j,p in enumerate(eight):
            cv.fillPoly(m,[np.round(np.array(p)*4).astype(np.int32)],255 if j==0 else 0)
        m=cv.GaussianBlur(m,(5,5),.9)
        y,x=np.where(m>90)
        return m[y.min():y.max()+1,x.min():x.max()+1]

    # Hand-authored Bezier outlines, rather than a substituted system font.
    # Coordinates are normalized and slightly italicized like the observed 0/2.
    outlines={
      "1":[("M",12,22),("L",43,0),("L",70,0),("L",70,100),("L",43,100),("L",43,25),("L",22,39)],
      "3":[("M",7,20),("C",18,-4,69,-8,85,12),("C",102,30,87,44,74,47),("C",96,51,104,75,88,91),("C",71,110,18,107,3,84),("L",22,67),("C",34,83,60,85,71,73),("C",80,61,64,56,40,58),("L",40,40),("C",65,41,77,32,68,23),("C",57,13,35,16,24,31)],
      "4":[("M",57,0),("L",84,0),("L",84,62),("L",98,62),("L",98,82),("L",84,82),("L",84,100),("L",58,100),("L",58,82),("L",1,82),("L",1,62),("L",53,0)],
      "5":[("M",19,0),("L",91,0),("L",91,20),("L",39,20),("L",36,40),("C",62,29,92,40,96,64),("C",105,101,47,114,5,86),("L",20,68),("C",42,87,70,83,72,69),("C",75,52,48,50,33,61),("L",10,53)]
    }
    def pathmask(commands, hole=None):
        def points(cmd):
            p=[]
            for c in cmd:
                if c[0] in ("M","L"): p.append(np.array(c[1:3],float))
                else:
                    a=p[-1];b,d,e=np.array(c[1:],float).reshape(3,2)
                    for t in np.linspace(0,1,25)[1:]:
                        p.append((1-t)**3*a+3*(1-t)**2*t*b+3*(1-t)*t*t*d+t**3*e)
            p=np.array(p)
            p[:,0]+= .23*(100-p[:,1])
            return np.round((p+12)*4).astype(np.int32)
        m=np.zeros((500,600),np.uint8)
        cv.fillPoly(m,[points(commands)],255)
        if hole: cv.fillPoly(m,[points(hole)],0)
        y,x=np.where(m>0)
        return m[y.min():y.max()+1,x.min():x.max()+1]

    # References from the actual 2026/27 website artwork. For the 2, use the
    # same panel whenever possible; don't just stretch an already curved digit.
    neutral={
       "0":flatten(face(REFERENCES["0"]),0),
       "2":flatten(face(SLOTS[0]),0),
       "6":flatten(face(SLOTS[1]),1),
       "7":flatten(face(SLOTS[3]),3),
       "8":trace8(),
    }
    neutral["9"]=cv.rotate(neutral["6"],cv.ROTATE_180)
    for d,commands in outlines.items():
        neutral[d]=pathmask(commands,
          [("M",58,30),("L",32,62),("L",58,62)] if d=="4" else None)
    right2=flatten(face(SLOTS[2]),2)

    def glyph(d,i):
        x,y,X,Y=SLOTS[i]; w,h=X-x,Y-y
        src=face(SLOTS[i])
        sy,sx=np.where(src>90)
        xx,yy=np.meshgrid(np.arange(w,dtype=np.float32),np.arange(h,dtype=np.float32))
        flat=yy-bend(xx,w,i)
        y0,y1=np.min(flat[sy,sx]),np.max(flat[sy,sx])
        x0,x1=float(sx.min()),float(sx.max())
        if d=="1":
            delta=(x1-x0)*.15
            x0+=delta;x1-=delta
        m=right2 if d=="2" and i>=2 else neutral[d]
        u=(xx-x0)/(x1-x0)*(m.shape[1]-1)
        v=(flat-y0)/(y1-y0)*(m.shape[0]-1)
        mask=cv.remap(m,u,v,cv.INTER_CUBIC,borderMode=cv.BORDER_CONSTANT)
        # Sample the original silver shading in flattened coordinates, not
        # along the global Y axis. Preserve the bright bevel and darker edge.
        t=np.clip((flat-y0)/(y1-y0),0,1)
        rgb=base[y:Y,x:X,:3].astype(float)
        luminance=rgb.mean(2)
        inner=cv.distanceTransform((src>100).astype(np.uint8),cv.DIST_L2,3)>2
        bins=np.linspace(0,1,11)
        profile=[]
        for k,b in enumerate(bins):
            vals=luminance[inner & (np.abs(t-b)<.075)]
            profile.append(float(np.median(vals)) if len(vals) else np.interp(b,[0,.2,.48,.75,1],[245,252,238,172,226]))
        shade=np.interp(t,bins,profile)
        dist=cv.distanceTransform((mask>100).astype(np.uint8),cv.DIST_L2,3)
        gx=cv.Sobel(mask.astype(np.float32)/255,cv.CV_32F,1,0,ksize=3)
        gy=cv.Sobel(mask.astype(np.float32)/255,cv.CV_32F,0,1,ksize=3)
        bevel=np.clip(1-dist/2.2,0,1)
        shade=shade*(1-bevel)+np.clip(233+9*(gx+gy),185,255)*bevel
        rgba=np.zeros((h,w,4),np.uint8)
        rgba[:,:,:3]=np.clip(shade,0,255).astype(np.uint8)[:,:,None]
        rgba[:,:,3]=mask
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
            m=cv.dilate(m,cv.getStructuringElement(cv.MORPH_ELLIPSE,(17,17)))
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
                    if j not in changed: mask[cv.dilate(faces[j],cv.getStructuringElement(cv.MORPH_ELLIPSE,(7,7)))>0]=0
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
                    if j not in changed:
                        keep=cv.dilate(faces[j],cv.getStructuringElement(cv.MORPH_ELLIPSE,(7,7)))>0
                        result[keep]=region[keep]
                result[rim]=region[rim]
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
    print("OHC: 200 curvature-aware v2 draft panel variants; original 2026–2027 exact.")

if __name__=="__main__":
    build(Path(sys.argv[1]),Path(sys.argv[2]))
