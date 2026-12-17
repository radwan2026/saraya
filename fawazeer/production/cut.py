import numpy as np
from PIL import Image, ImageFilter
from scipy import ndimage
M={"abufatin":2,"fahlawi":3,"salim":4,"mahfouz":5,"samir":7,"omar":8,"farmer":1,"neighbor":6}
for name,i in M.items():
    im=np.asarray(Image.open(f"img/{i}.jpg").convert("RGB")).astype(float)
    h,w,_=im.shape
    border=np.concatenate([im[:8].reshape(-1,3),im[:, :8].reshape(-1,3),im[:, -8:].reshape(-1,3)])
    bg=np.median(border,axis=0)
    d=np.sqrt(((im-bg)**2).sum(-1))
    cand=d<38
    lab,_=ndimage.label(cand)
    ids=set(np.unique(np.concatenate([lab[0],lab[:,0],lab[:,-1]])))-{0}
    bgmask=np.isin(lab,list(ids))
    bgmask=ndimage.binary_opening(bgmask,iterations=1)
    alpha=(~bgmask).astype(np.uint8)*255
    a=Image.fromarray(alpha).filter(ImageFilter.MinFilter(3)).filter(ImageFilter.GaussianBlur(1.6))
    # despill: pull edge pixels away from bg color
    rgba=Image.fromarray(im.astype(np.uint8)).convert("RGBA"); rgba.putalpha(a)
    rgba.save(f"img/c_{name}.png")
    print(name,bg.round(),round((~bgmask).mean(),3))
