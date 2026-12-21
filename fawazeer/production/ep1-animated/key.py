import numpy as np, sys
from PIL import Image, ImageFilter
from scipy import ndimage
def key(rgb, bg=None, protect_y=None, thr=26, teal=False):
    im=rgb.astype(np.float32)
    h,w,_=im.shape
    if bg is None:
        border=np.concatenate([im[:20].reshape(-1,3),im[:,:20].reshape(-1,3),im[:,-20:].reshape(-1,3)])
        bg=np.median(border,0)
    # chroma distance (YCbCr) + some luma tolerance (bg has gradient)
    def ycc(x): 
        r,g,b=x[...,0],x[...,1],x[...,2]
        return np.stack([0.299*r+0.587*g+0.114*b, -0.1687*r-0.3313*g+0.5*b, 0.5*r-0.4187*g-0.0813*b],-1)
    Y=ycc(im); B=ycc(bg[None,None,:])[0,0]
    dc=np.sqrt(((Y[...,1:]-B[1:])**2).sum(-1)); dy=np.abs(Y[...,0]-B[0])
    d=dc+0.25*dy
    cand=d<thr
    lab,n=ndimage.label(cand)
    edge=set(np.unique(np.concatenate([lab[0],lab[:,0],lab[:,-1]])))-{0}
    sizes=ndimage.sum(cand,lab,range(1,n+1))
    # enclosed holes very close to bg colour (gaps in hair/arms)
    hole=[i+1 for i,s in enumerate(sizes) if s>25 and (i+1) not in edge]
    bgm=np.isin(lab,list(edge))
    if hole:
        hm=np.isin(lab,hole); md=ndimage.mean(d,lab,hole)
        keep=[hid for hid,m in zip(hole,md) if m<12]
        bgm|=np.isin(lab,keep)
    gr=im[...,1]-np.maximum(im[...,0],im[...,2])
    greenish=gr>22
    if teal: greenish=(np.minimum(im[...,1],im[...,2])-im[...,0]>24)&(np.abs(im[...,1]-im[...,2])<22)
    gl,gn=ndimage.label(greenish)
    if gn:
        ids=np.arange(1,gn+1)
        gs=ndimage.sum(greenish,gl,ids); md=ndimage.mean(d,gl,ids)
        sy=ndimage.standard_deviation(Y[...,0],gl,ids)
        cy=ndimage.center_of_mass(greenish,gl,ids)
        rm=[]
        for i,s_,m_,v_,c_ in zip(ids,gs,md,sy,cy):
            if s_<=6: continue
            if protect_y is not None and c_[0]>=protect_y:
                if m_<32 and v_<9: rm.append(i)   # flat background gap, not a textured leaf
            else: rm.append(i)
        bgm|=np.isin(gl,rm)
    # soft alpha at boundary from distance
    soft=np.clip((d-thr*14/26)/(thr*30/26-thr*14/26),0,1)
    near=ndimage.binary_dilation(bgm,iterations=3)&~ndimage.binary_erosion(bgm,iterations=3)
    a=np.where(bgm,0.0,1.0); a=np.where(near,np.minimum(np.where(bgm,soft,1.0),1.0),a)
    a=np.asarray(Image.fromarray((a*255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(0.8))).astype(np.float32)/255
    # despill near edges: clamp green toward max(r,b) proportionally
    a=np.minimum(a,np.asarray(Image.fromarray((a*255).astype(np.uint8)).filter(ImageFilter.MinFilter(3))).astype(np.float32)/255*1.0+0.0)
    out=im.copy(); edgez=ndimage.binary_dilation(bgm,iterations=5)
    g=out[...,1]; lim=np.maximum(out[...,0],out[...,2])
    out[...,1]=np.where(edgez&(g>lim),lim+(g-lim)*0.05,g)
    if teal:
        r_=out[...,0]; gb=np.minimum(out[...,1],out[...,2]); m=edgez&(gb>r_+10)
        out[...,1]=np.where(m,out[...,1]-(gb-r_-10)*.7,out[...,1]); out[...,2]=np.where(m,out[...,2]-(gb-r_-10)*.7,out[...,2])
    return np.dstack([np.clip(out,0,255),a*255]).astype(np.uint8), bg
if __name__=="__main__":
    for i in range(1,5):
        im=np.asarray(Image.open(f"f{i}_2.5.jpg").convert("RGB").resize((1920,1080)))
        r,bg=key(im,protect_y=650 if i==2 else None); print(i,bg.round())
        Image.fromarray(r).save(f"k{i}.png")
