import mediapipe as mp, numpy as np, json, sys
from PIL import Image
from mediapipe.tasks import python as mpt
from mediapipe.tasks.python import vision
opt=vision.FaceLandmarkerOptions(base_options=mpt.BaseOptions(model_asset_path="mp/face_landmarker.task"),num_faces=1,output_face_blendshapes=True)
det=vision.FaceLandmarker.create_from_options(opt)
names=sys.argv[1:]
res={}
for n in names:
    L=[]
    for i in range(241):
        im=Image.open(f"anim/out/{n}/{i:03d}.webp").convert("RGBA")
        B=Image.new("RGBA",im.size,(200,200,200,255)); B.alpha_composite(im)
        arr=np.ascontiguousarray(np.asarray(B.convert("RGB")))
        r=det.detect(mp.Image(image_format=mp.ImageFormat.SRGB,data=arr))
        if not r.face_landmarks: L.append(None); continue
        lm=np.array([[p.x*im.width,p.y*im.height] for p in r.face_landmarks[0]])
        bs={b.category_name:b.score for b in r.face_blendshapes[0]}
        L.append({"lm":lm.round(1).tolist(),"jaw":bs["jawOpen"],"close":bs["mouthClose"],"blink":(bs["eyeBlinkLeft"]+bs["eyeBlinkRight"])/2})
    ok=sum(x is not None for x in L); print(n,"detected",ok,flush=True)
    res[n]=L
json.dump(res,open("mp/lm_"+"_".join(names)+".json","w"))
