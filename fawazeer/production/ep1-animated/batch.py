import numpy as np, subprocess, json, os, sys
from PIL import Image
from multiprocessing import Pool
from key import key
V={"fahlawi":("v1.mp4",None),"samir":("v2.mp4",650),"mahfouz":("v3.mp4",None),"salim":("v4.mp4",None),"omar":("v5.mp4",None),"abufatin":("v6.mp4",None)}
OPT={"abufatin":dict(thr=13,teal=True)}
W,H=1920,1080
def frames(path):
    global W,H
    W,H=map(int,subprocess.run(["ffprobe","-v","error","-select_streams","v","-show_entries","stream=width,height","-of","csv=p=0",path],capture_output=True,text=True).stdout.split(","))
    p=subprocess.run(["ffmpeg","-v","error","-i",path,"-f","rawvideo","-pix_fmt","rgb24","-"],capture_output=True).stdout
    return np.frombuffer(p,np.uint8).reshape(-1,H,W,3)
def job(args):
    name,i,fr,bg,py=args
    r,_=key(fr,bg=bg,protect_y=py,**OPT.get(name,{}))
    np.save(f"tmp/{name}_{i:03d}.npy",r); return i
if __name__=="__main__":
    os.makedirs("tmp",exist_ok=True); meta={}
    ONLY=sys.argv[1:]
    meta=json.load(open("out/meta.json")) if ONLY else {}
    for name,(p,py) in V.items():
        if ONLY and name not in ONLY: continue
        F=frames(p)
        b=np.concatenate([F[0,:20].reshape(-1,3),F[0,:,:20].reshape(-1,3),F[0,:,-20:].reshape(-1,3)]).astype(float)
        bg=np.median(b,0)
        with Pool(4) as pool: pool.map(job,[(name,i,F[i],bg,py) for i in range(len(F))])
        A=[np.load(f"tmp/{name}_{i:03d}.npy") for i in range(len(F))]
        U=np.max(np.stack([a[...,3] for a in A]),0)>12
        ys,xs=np.where(U); x0,x1,y0,y1=xs.min()-6,xs.max()+6,ys.min()-6,H
        x0=max(0,x0);y0=max(0,y0);x1=min(W,x1)
        os.makedirs(f"out/{name}",exist_ok=True)
        sc=1000/(y1-y0)
        for i,a in enumerate(A):
            im=Image.fromarray(a[y0:y1,x0:x1]).resize((round((x1-x0)*sc),1000),Image.LANCZOS)
            im.save(f"out/{name}/{i:03d}.webp",quality=88,method=4)
        meta[name]={"n":len(F),"w":round((x1-x0)*sc),"h":1000,"fps":24}
        for f in os.listdir("tmp"): os.remove("tmp/"+f)
        print(name,meta[name],"bg",bg.round(),flush=True)
    json.dump(meta,open("out/meta.json","w"))
