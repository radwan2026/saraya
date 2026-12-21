import mediapipe as mp, numpy as np, json, sys
from PIL import Image
from mediapipe.tasks import python as mpt
from mediapipe.tasks.python import vision
det=vision.FaceLandmarker.create_from_options(vision.FaceLandmarkerOptions(base_options=mpt.BaseOptions(model_asset_path="mp/face_landmarker.task"),num_faces=1))
im=Image.open(sys.argv[1]).convert("RGBA"); B=Image.new("RGBA",im.size,(200,200,200,255)); B.alpha_composite(im)
r=det.detect(mp.Image(image_format=mp.ImageFormat.SRGB,data=np.ascontiguousarray(np.asarray(B.convert("RGB")))))
lm=[[p.x*im.width,p.y*im.height] for p in r.face_landmarks[0]]
json.dump(lm,open(sys.argv[2],"w"))
