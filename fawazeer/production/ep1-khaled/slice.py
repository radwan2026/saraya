# يقطّع تسجيل الصوت إلى مقاطع حسب توقيت الكلمات (asr.json) وأقرب سكتة
import json,subprocess,re,numpy as np,librosa,scipy.io.wavfile as wf
SRC="khaled.mp3"
A=json.load(open("asr.json")); W=[w for s in A for w in s["w"]]
out=subprocess.run(["ffmpeg","-i",SRC,"-af","silencedetect=noise=-35dB:d=0.15","-f","null","-"],capture_output=True,text=True).stderr
SIL=list(zip([float(x) for x in re.findall(r"silence_start: ([\d.]+)",out)],[float(x) for x in re.findall(r"silence_end: ([\d.]+)",out)]))
# (اسم المقطع، أول كلمة، الكلمة التي بعد آخر كلمة) — الكلمات 179..191 وصف مشهد محذوف
SEG=[("H",0,4),("L1",4,22),("L2",22,39),("L3",39,62),("L4",62,74),("INV",74,76),("C0",76,82),("L5",82,87),("L6",87,103),("N0",103,112),
("C1",112,117),("L7",117,121),("L8",121,138),("N1",138,144),("C2",144,150),("L9",150,155),("L10",155,173),("N2",173,179),("L11",192,218),("L12",218,228)]
def cut(i):
    if i>=len(W): return W[-1][1]+0.3
    a=W[i-1][1] if i>0 else 0; b=W[i][0]
    for s,e in SIL:
        if s<=b+0.35 and e>=a-0.35 and e-s>0.12: return (max(s,a-0.35)+min(e,b+0.35))/2
    return b
y,sr=librosa.load(SRC,sr=48000,mono=True)
for name,i,j in SEG:
    s=max(0,cut(i)-0.02) if i>0 else 0; e=cut(j)
    seg=y[int(s*sr):int(e*sr)].copy()
    idx=np.where(np.abs(seg)>10**(-45/20))[0]
    if len(idx): seg=seg[max(0,idx[0]-int(.03*sr)):idx[-1]+int(.06*sr)]
    f=int(.012*sr); seg[:f]*=np.linspace(0,1,f); seg[-f:]*=np.linspace(1,0,f)
    wf.write(f"audio/{name}.wav",sr,(np.clip(seg,-1,1)*32767).astype(np.int16))
