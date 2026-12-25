import os, json
os.environ["REQUESTS_CA_BUNDLE"]="/root/.ccr/ca-bundle.crt"; os.environ["SSL_CERT_FILE"]="/root/.ccr/ca-bundle.crt"
from faster_whisper import WhisperModel
import librosa
m=WhisperModel("small",device="cpu",compute_type="int8")
aud,_=librosa.load("voiceover.mp3",sr=16000)
segs,_=m.transcribe(aud,language="ar",word_timestamps=True,vad_filter=False,beam_size=5)
out=[]
for s in segs:
    out.append({"s":s.start,"e":s.end,"t":s.text,"w":[(w.start,w.end,w.word) for w in s.words]})
json.dump(out,open("asr.json","w"),ensure_ascii=False)
W=[w for s in out for w in s["w"]]
for i,(a,b,t) in enumerate(W): print(i,round(a,2),round(b,2),t.strip())
