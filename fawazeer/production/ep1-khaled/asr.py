import os
os.environ["REQUESTS_CA_BUNDLE"]="/root/.ccr/ca-bundle.crt"; os.environ["SSL_CERT_FILE"]="/root/.ccr/ca-bundle.crt"
from faster_whisper import WhisperModel
m=WhisperModel("small",device="cpu",compute_type="int8")
import librosa; aud,_=librosa.load("khaled16.wav",sr=16000)
segs,info=m.transcribe(aud,language="ar",word_timestamps=True,vad_filter=False,beam_size=5)
import json;out=[]
for s in segs:
    print(f"{s.start:6.2f}-{s.end:6.2f} {s.text}")
    out.append({"s":s.start,"e":s.end,"t":s.text,"w":[(w.start,w.end,w.word) for w in s.words]})
json.dump(out,open("asr.json","w"),ensure_ascii=False)
