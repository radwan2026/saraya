import json, numpy as np, subprocess, wave
FPS=25; SR=48000; TOTAL=180.0
lines={l["id"]:l for l in json.load(open("lines.json"))}
def load(i):
    w=wave.open(f"audio/{i}.wav"); a=np.frombuffer(w.readframes(w.getnframes()),dtype=np.int16).astype(np.float32)/32768
    return a
aud={i:load(i) for i in lines}
dur={i:len(a)/SR for i,a in aud.items()}
ev=[]; t=0
def say(i,at):
    ev.append({"type":"line","id":i,"who":lines[i]["who"],"text":lines[i]["text"],"vo":lines[i].get("vo",False),"t0":round(at,3),"t1":round(at+dur[i],3)})
    return at+dur[i]
marks={}
# S0 titles 0-8 ; S1 square: solution of ep1
marks["square"]=8.0
e=say("A1",9.6); marks["abufatin_in"]=e+0.3
e=say("A2",e+1.1); marks["solved"]=e-2.5
marks["samir_in"]=e+0.6
e=say("A3",e+1.4)
marks["salim_in"]=e+0.6
e=say("A4",e+1.4)
marks["moral"]=e+0.6
e=say("A5",e+1.2); marks["moral_end"]=e+1.0
marks["shop"]=e+1.6
e=say("B1",marks["shop"]+1.0); marks["clock"]=e-4.0; marks["abufatin_shop"]=e+0.2
e=say("B2",e+0.6)
marks["inv"]=e+1.2
t=marks["inv"]+6.0
sus=[("farmer","C1","C2"),("neighbor","C3","C4"),("mahfouz","C5","C6")]
for k,(who,q,a) in enumerate(sus):
    marks[f"card{k}"]=t; t+=4.0
    e=say(q,t); e=say(a,e+0.7)
    marks[f"note{k}"]=e+0.8; t=e+0.8+5.0
marks["recap"]=t
marks["freeze"]=145.0
assert marks["recap"]<marks["freeze"]-6, marks["recap"]
e=say("D1",146.6)
marks["who"]=e
marks["outro"]=max(165.0,marks["who"]+3.2)
e=say("E1",marks["outro"]+1.0)
marks["endcard"]=e+0.5
marks["total"]=TOTAL
print(json.dumps(marks,indent=0))
# voice track
v=np.zeros(int(TOTAL*SR),np.float32)
for x in ev:
    a=aud[x["id"]]; s=int(x["t0"]*SR); v[s:s+len(a)]+=a
import scipy.io.wavfile as wf
wf.write("voice.wav",SR,(np.clip(v,-1,1)*32767).astype(np.int16))
# envelopes per line per frame
env={}
for x in ev:
    a=aud[x["id"]]; n=int(np.ceil(len(a)/SR*FPS)); hop=SR//FPS
    r=np.array([np.sqrt(np.mean(a[k*hop:(k+1)*hop]**2)+1e-9) for k in range(n)])
    r=r/ (np.percentile(r,95)+1e-6); env[x["id"]]=np.clip(r,0,1).round(3).tolist()
json.dump({"events":ev,"marks":marks,"env":env},open("timeline.json","w"),ensure_ascii=False)
