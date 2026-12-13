"""OHC logo render laboratory: make versioned panel assets in CI, never replace live logo."""
import sys
from pathlib import Path
import cv2 as cv
import numpy as np
from PIL import Image

REGIONS = [(78,362,370,505),(880,362,1190,510)]
ORIGINAL = ["2026","2027"]


def build(source, target):
    base = np.array(Image.open(source).convert("RGBA"))
    if base.shape != (1254,1254,4):
        raise ValueError(f"Unexpected original size: {base.shape}")
    target.mkdir(parents=True, exist_ok=True)
    Image.fromarray(base).save(target/"original.png")
    # Detect the four actual silver faces in each original year. Ignore the
    # large border components and tiny glints; fail closed if detection is
    # ambiguous rather than generating a misaligned test image.
    SLOTS=[]; faces=[]; baselines=[]; heights=[]; centers=[]
    SLOPE=[]; CURVE=[]
    for side,(a,b,c,d) in enumerate(REGIONS):
        rgb=base[b:d,a:c,:3].astype(int)
        lo,hi=rgb.min(2),rgb.max(2)
        mask=((lo>112)&(hi-lo<85)).astype(np.uint8)
        n,labels,stats,_=cv.connectedComponentsWithStats(mask,connectivity=8)
        candidates=[(k,st) for k,st in enumerate(stats) if k and
                    40<=st[2]<=90 and 55<=st[3]<=112 and st[4]>1050]
        if len(candidates)!=4:
            raise ValueError(f"Expected four silver numeral faces on side {side}, found {len(candidates)}")
        candidates.sort(key=lambda t:t[1][0])
        boxes=[]; local_faces=[]; cx=[]; lower=[]; height=[]
        initial_slope=(-.13 if side==0 else .15)
        for k,(x,y,w,h,area) in candidates:
            left=max(0,x-6); top=max(0,y-9)
            right=min(c-a,x+w+6); bottom=min(d-b,y+h+9)
            m=(labels[top:bottom,left:right]==k).astype(np.uint8)*255
            m=cv.morphologyEx(m,cv.MORPH_CLOSE,np.ones((3,3),np.uint8))
            ys,xs=np.where(m>0)
            center=a+left+float(xs.min()+xs.max())/2
            flat=b+top+ys-initial_slope*(a+left+xs-center)
            cx.append(center)
            lower.append(float(np.percentile(flat,99)))
            height.append(float(np.percentile(flat,99)-np.percentile(flat,1)))
            boxes.append((a+left,b+top,a+right,b+bottom)); local_faces.append(m)
        # One continuous baseline per panel, not independent per-digit tilts.
        # Limit the curvature to avoid overfitting small extraction errors.
        mid=float(np.mean(cx))
        xx=np.array(cx)-mid
        coeff=np.polyfit(xx,lower,2)
        q=float(np.clip(coeff[0],-.00055,.00055))
        p=float(np.clip(coeff[1],-.32,.32))
        intercept=float(np.mean(np.array(lower)-p*xx-q*xx*xx))
        height_fit=np.polyfit(xx,height,1)
        for j,box in enumerate(boxes):
            z=cx[j]-mid
            x,y,X,Y=box
            SLOTS.append(box); faces.append(local_faces[j])
            SLOPE.append(p+2*q*z); CURVE.append(q)
            centers.append(cx[j]-(x+X-1)/2)
            baselines.append(intercept+p*z+q*z*z-y)
            heights.append(float(np.clip(np.polyval(height_fit,z),height[j]-4,height[j]+4)))
        print("OHC v5 panel",side,"slots",boxes,"baseline",p,q)

    def slot_face(i):
        return faces[i]

    def bend(x,w,i):
        z=x-(w-1)/2-centers[i]
        return SLOPE[i]*z+CURVE[i]*z*z

    def flatten(m, i):
        h,w=m.shape
        yy,xx=np.mgrid[:h+36,:w].astype(np.float32)
        out=cv.remap(m,xx,yy-18+bend(xx,w,i),cv.INTER_CUBIC,
                     borderMode=cv.BORDER_CONSTANT)
        y,x=np.where(out>90)
        return out[y.min():y.max()+1,x.min():x.max()+1]

    # Contours measured directly from the uploaded 2027/28 PNG at native
    # resolution, after removing the local purple panel inclination.
    eight = [
        [(60,2),(54,0),(44,0),(38,0),(33,2),(27,4),(22,7),(15,14),(12,21),(12,30),(14,34),(20,39),(16,41),(10,45),(6,49),(3,53),(0,61),(0,70),(2,76),(8,83),(14,86),(27,88),(33,87),(41,83),(48,80),(59,68),(63,58),(63,49),(60,42),(53,38),(64,28),(68,19),(68,12),(66,7)],
        [(39,46),(45,53),(45,57),(43,63),(36,70),(29,72),(22,70),(19,67),(19,58),(22,52),(29,47),(34,46)],
        [(48,14),(50,17),(50,23),(48,27),(42,32),(37,33),(32,31),(29,28),(28,24),(29,20),(35,14),(39,12)]
    ]
    def trace8():
        m=np.zeros((400,320),np.uint8)
        for j,p in enumerate(eight):
            cv.fillPoly(m,[np.round(np.array(p)*4).astype(np.int32)],255 if j==0 else 0)
        m=cv.GaussianBlur(m,(9,9),2.1)
        y,x=np.where(m>90)
        return m[y.min():y.max()+1,x.min():x.max()+1]

    # Hand-authored Bezier outlines, rather than a substituted system font.
    # Coordinates are normalized and slightly italicized like the observed 0/2.
    # Individually drawn trial contours. The unknown glyphs are optically
    # matched to the width, roundness and stroke contrast of the source 0/2/6/7.
    # Unlike a rotated 6, the 9 has its own bowl, waist and descending terminal.
    outlines={
      "1":[("M",5,19),("L",43,0),("L",65,0),("L",65,100),("L",43,100),("L",43,25),("L",12,40)],
      "3":[("M",6,17),("C",18,3,33,-2,49,-2),("C",76,-2,94,12,93,30),("C",93,41,85,49,73,53),("C",87,56,97,64,96,77),("C",95,95,78,103,50,103),("C",29,103,12,96,1,84),("L",17,68),("C",26,78,37,83,50,83),("C",64,83,72,78,72,69),("C",72,60,63,57,51,57),("L",36,57),("L",36,39),("L",51,39),("C",63,39,70,34,70,26),("C",70,19,62,15,49,15),("C",36,15,26,20,19,29)],
      "4":[("M",57,0),("L",80,0),("L",80,62),("L",96,62),("L",96,81),("L",80,81),("L",80,100),("L",57,100),("L",57,81),("L",2,81),("L",2,63),("L",53,0)],
      "5":[("M",18,0),("L",91,0),("L",91,19),("L",39,19),("L",36,40),("C",44,36,51,35,59,35),("C",81,35,96,47,96,68),("C",96,90,78,103,52,103),("C",30,103,13,96,2,84),("L",18,68),("C",27,78,38,83,51,83),("C",64,83,73,77,73,67),("C",73,56,64,52,52,52),("C",44,52,36,55,30,61),("L",11,53)],
      "9":[("M",48,-2),("C",76,-2,94,16,94,43),("C",94,77,78,103,48,103),("C",30,103,15,97,5,85),("L",20,69),("C",27,78,36,83,47,83),("C",61,83,71,72,73,55),("C",65,62,55,65,43,65),("C",18,65,4,52,4,32),("C",4,12,22,-2,48,-2)]
    }
    holes={
      "4":[("M",57,27),("L",29,62),("L",57,62)],
      "9":[("M",48,17),("C",35,17,27,23,27,33),("C",27,43,35,49,48,49),("C",61,49,70,43,70,33),("C",70,23,61,17,48,17)]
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
            p[:,0]+= .22*(100-p[:,1])
            return np.round((p+12)*4).astype(np.int32)
        m=np.zeros((500,600),np.uint8)
        cv.fillPoly(m,[points(commands)],255)
        if hole: cv.fillPoly(m,[points(hole)],0)
        m=cv.GaussianBlur(m,(5,5),.85)
        y,x=np.where(m>32)
        return m[y.min():y.max()+1,x.min():x.max()+1]

    # References from the actual 2026/27 website artwork. For the 2, use the
    # same panel whenever possible; don't just stretch an already curved digit.
    neutral={
       "0":flatten(slot_face(1),1),
       "2":flatten(slot_face(0),0),
       "6":flatten(slot_face(3),3),
       "7":flatten(slot_face(7),7),
       "8":trace8(),
    }
    for d,commands in outlines.items():
        neutral[d]=pathmask(commands,holes.get(d))
    right2=flatten(slot_face(4),4)
    right0=flatten(slot_face(5),5)

    # Measured luminance from the central silver faces of 2, 7, 2 and 8
    # in the user-supplied PNG. Samples run along each local letter axis.
    PROFILES = np.array([
        [248,252,252,252,251,236,220,203,188,184,220],
        [249,251,251,253,246,229,211,186,179,187,220],
        [250,252,252,253,247,234,212,201,185,184,240],
        [250,252,253,250,242,238,226,198,181,177,215]
    ],dtype=np.float32)

    def glyph(d,i):
        x,y,X,Y=SLOTS[i]; w,h=X-x,Y-y
        src=slot_face(i); sy,sx=np.where(src>90)
        flat_src=sy-bend(sx,w,i)
        y1=baselines[i]
        y0=y1-heights[i]
        x0,x1=float(sx.min()),float(sx.max())
        # Optical widths per numeral, rather than forcing each outline into
        # the same rectangle. Narrow glyphs keep a small side bearing, and
        # round glyphs fill more of the available width.
        width_factor={"0":.99,"1":.61,"2":1.0,"3":.95,"4":.96,
                      "5":.96,"6":.99,"7":.99,"8":.99,"9":.98}[d]
        full_width=x1-x0
        center=(x0+x1)/2
        # Slightly bias a narrow glyph inward, without changing the fixed 20
        # or moving the neighboring original numeral.
        if d=="1":
            center-=min(2.0,full_width*.035)
        half=full_width*width_factor/2
        x0,x1=center-half,center+half
        m=right2 if d=="2" and i>=4 else right0 if d=="0" and i>=4 else neutral[d]
        # Render the coverage and lighting at 4x resolution; do not threshold
        # the final alpha. A thin, antialiased edge survives the reduction.
        ss=4
        xx,yy=np.meshgrid((np.arange(w*ss,dtype=np.float32)+.5)/ss-.5,
                          (np.arange(h*ss,dtype=np.float32)+.5)/ss-.5)
        flat=yy-bend(xx,w,i)
        u=((xx-x0)/(x1-x0)*(m.shape[1]-1)).astype(np.float32)
        v=((flat-y0)/(y1-y0)*(m.shape[0]-1)).astype(np.float32)
        cover=cv.remap(m,u,v,cv.INTER_CUBIC,borderMode=cv.BORDER_CONSTANT)
        cover=cv.GaussianBlur(cover,(5,5),.85)
        inside=(cover>=128).astype(np.uint8)
        din=cv.distanceTransform(inside,cv.DIST_L2,5)/ss
        dout=cv.distanceTransform(1-inside,cv.DIST_L2,5)/ss
        signed=din-dout
        t=np.clip((flat-y0)/(y1-y0),0,1)
        shade=np.interp(t,np.linspace(0,1,11),PROFILES[0 if i<4 else 2]).astype(np.float32)
        # A gentle lateral reflection gives the silver surface volume.
        shade+=5*np.sin(np.pi*np.clip((xx-x0)/(x1-x0),0,1))
        nx=cv.Sobel(signed,cv.CV_32F,1,0,ksize=3)
        ny=cv.Sobel(signed,cv.CV_32F,0,1,ksize=3)
        norm=np.maximum(np.sqrt(nx*nx+ny*ny),.0001)
        light=(.42*nx+.91*ny)/norm
        # Polished bright outer lip, sculpted inner bevel, and a narrow
        # darker transition into the metallic face.
        bevel=np.clip(1-din/2.6,0,1)
        lip=np.exp(-((din-.8)/.55)**2)
        edge=224+30*light
        shade=shade*(1-bevel)+edge*bevel
        shade=shade*(1-lip*.65)+255*lip*.65
        shade-=9*np.exp(-((din-2.7)/.85)**2)
        rgb=np.stack([shade+1,shade,shade-1],axis=2)
        rgba=np.dstack([np.clip(rgb,0,255).astype(np.uint8),cover])
        # Average premultiplied samples, avoiding dark antialias halos.
        alpha=rgba[:,:,3].astype(np.float32)/255
        small_a=cv.resize(alpha,(w,h),interpolation=cv.INTER_AREA)
        premul=cv.resize(rgba[:,:,:3].astype(np.float32)*alpha[:,:,None],(w,h),interpolation=cv.INTER_AREA)
        small_rgb=premul/np.maximum(small_a[:,:,None],1e-6)
        return np.dstack([np.clip(small_rgb,0,255).astype(np.uint8),
                          np.rint(small_a*255).astype(np.uint8)])

    def paint_glyph(im, gl, xy, side):
        # Cast shadow, dark extrusion and a reflected coloured lower rim,
        # all derived from the exact same alpha silhouette as the face.
        x,y=xy
        W,H=im.size
        m=np.zeros((H,W),np.uint8)
        h,w=gl.shape[:2]
        m[y:y+h,x:x+w]=gl[:,:,3]
        def shifted(dx,dy):
            return cv.warpAffine(m,np.float32([[1,0,dx],[0,1,dy]]),(W,H),
                                 flags=cv.INTER_LINEAR,borderMode=cv.BORDER_CONSTANT)
        def layer(mask, rgb, opacity=1):
            image=Image.new("RGBA",(W,H),rgb+(0,))
            image.putalpha(Image.fromarray(np.rint(mask.astype(float)*opacity).clip(0,255).astype(np.uint8)))
            im.alpha_composite(image)
        # The real digits cast a soft dark shadow well below their bevel.
        layer(cv.GaussianBlur(shifted(3.2,6.0),(11,11),2.1),(2,1,4),.84)
        layer(cv.GaussianBlur(shifted(1.7,3.8),(5,5),.7),(9,8,12),.96)
        for k in (3.4,2.7,2.0):
            layer(shifted(k*.45,k),(27,24,30) if side else (16,26,17))
        color=(154,54,151) if side else (76,118,57)
        layer(shifted(.7,1.8),color,.92)
        layer(shifted(.4,1.0),(195,187,190),.96)
        im.alpha_composite(Image.fromarray(gl),(x,y))
    # Both original prefix digits and suffix digits use the same material,
    # baseline and spacing rules. The surrounding artwork is never repainted.
    for side,(a,b,c,d) in enumerate(REGIONS):
        region=base[b:d,a:c].copy()
        rgb=region[:,:,:3].astype(int);r,g,bl=rgb[:,:,0],rgb[:,:,1],rgb[:,:,2]
        rim=((r>190)&(g>145)&(bl<135)) | ((g>225)&(r<150)&(bl<150)) | ((r>230)&(bl>230)&(g<150))
        mask=np.zeros(region.shape[:2],np.uint8)
        for i in range(side*4,side*4+4):
            x,y,X,Y=SLOTS[i]
            mask[y-b:Y-b,x-a:X-a] |= slot_face(i)
        mask=cv.dilate(mask,cv.getStructuringElement(cv.MORPH_ELLIPSE,(17,17)))
        mask[rim]=0
        clean=region.copy()
        clean[:,:,:3]=cv.inpaint(region[:,:,:3].copy(),mask,7,cv.INPAINT_TELEA)
        glyphs=[{str(n):glyph(str(n),i) for n in range(10)}
                for i in range(side*4,side*4+4)]
        sheet=Image.new("RGBA",(region.shape[1],region.shape[0]*10),(0,0,0,0))
        for n in range(100):
            suffix=f"{n:02d}"
            year="20"+suffix
            im=Image.fromarray(clean.copy())
            for j,digit in enumerate(year):
                x,y,X,Y=SLOTS[side*4+j]
                gl=glyphs[j][digit]
                paint_glyph(im,gl,(x-a,y-b),side)
            result=np.array(im)
            result[rim]=region[rim]
            Image.fromarray(result).save(target/f"{side}-{suffix}.png")
            if n%11==0:
                sheet.paste(Image.fromarray(result),(0,(n//11)*region.shape[0]))
            if year==ORIGINAL[side]:
                assert not np.array_equal(result,region), "Full-year test must also rebuild original digits"
        sheet.save(target/f"digits-{side}.png")
    assert len(list(target.glob("[01]-[0-9][0-9].png")))==200
    print("OHC: 200 full-year v5 draft panels. V4 assets remain separate.")

if __name__=="__main__":
    build(Path(sys.argv[1]),Path(sys.argv[2]))
