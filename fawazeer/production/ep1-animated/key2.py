# generic solid-background key: edge-connected region close to bg colour, soft edge, despill toward neighbours
import numpy as np
from PIL import Image, ImageFilter
from scipy import ndimage
def ycc(x):
    r,g,b=x[...,0],x[...,1],x[...,2]
    return np.stack([0.299*r+0.587*g+0.114*b,-0.1687*r-0.3313*g+0.5*b,0.5*r-0.4187*g-0.0813*b],-1)
def key2(rgb,thr=20,hole_thr=10):
    im=rgb.astype(np.float32)
    border=np.concatenate([im[:20].reshape(-1,3),im[:,:20].reshape(-1,3),im[:,-20:].reshape(-1,3)])
    bg=np.median(border,0)
    Y=ycc(im);B=ycc(bg[None,None])[0,0]
    d=np.sqrt(((Y[...,1:]-B[1:])**2).sum(-1))+0.35*np.abs(Y[...,0]-B[0])
    cand=d<thr
    lab,n=ndimage.label(cand)
    edge=set(np.unique(np.concatenate([lab[0],lab[:,0],lab[:,-1]])))-{0}
    bgm=np.isin(lab,list(edge))
    sizes=ndimage.sum(cand,lab,range(1,n+1)); md=ndimage.mean(d,lab,range(1,n+1))
    holes=[i+1 for i in range(n) if sizes[i]>200 and (i+1) not in edge and md[i]<hole_thr]
    if holes: bgm|=np.isin(lab,holes)
    bgm=ndimage.binary_opening(bgm,iterations=1)|(bgm&(d<thr*.5))
    soft=np.clip((d-thr*.55)/(thr*1.4-thr*.55),0,1)
    near=ndimage.binary_dilation(bgm,iterations=3)&~ndimage.binary_erosion(bgm,iterations=2)
    a=np.where(bgm,0.,1.); a=np.where(near,np.where(bgm,soft*0,soft),a)
    a=np.where(near&~bgm,np.maximum(soft,0.0),a)
    a=np.asarray(Image.fromarray((a*255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(0.9))).astype(np.float32)/255
    # despill: in the edge band, remove the bg colour contribution assuming over-composite
    out=im.copy(); band=(a>0.02)&(a<0.98)
    aa=np.clip(a,0.25,1)[...,None]
    fg=(im-(1-aa)*bg)/aa
    out=np.where(band[...,None],np.clip(fg,0,255),im)
    return np.dstack([out,a*255]).astype(np.uint8),bg
