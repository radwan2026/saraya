import json, numpy as np, wave
FPS=25; SR=48000; TOTAL=180.0
lines={l["id"]:l for l in json.load(open("lines.json"))}
def load(i):
    w=wave.open(f"audio/{i}.wav"); return np.frombuffer(w.readframes(w.getnframes()),dtype=np.int16).astype(np.float32)/32768
names=["NAME","H","INV","C0","C1","C2","WHO","END"]+[f"L{i}" for i in range(1,13)]
aud={i:load(i) for i in names}; dur={i:len(a)/SR for i,a in aud.items()}
ev=[]
def say(i,at):
    if i in lines: ev.append({"type":"line","id":i,"who":lines[i]["who"],"text":lines[i]["text"],"vo":lines[i].get("vo",False),"t0":round(at,3),"t1":round(at+dur[i],3)})
    else: ev.append({"type":"nar","id":i,"t0":round(at,3),"t1":round(at+dur[i],3)})
    return at+dur[i]
M={}
M["square"]=8.0
say("NAME",6.15); e=say("H",8.4); M["heading"]=8.3; M["heading_end"]=e+0.6
e=say("L1",e+0.7); M["abufatin_in"]=e+0.3
e=say("L2",e+1.1)
M["shop"]=max(35.0,e+1.5)
e=say("L3",M["shop"]+1.0); M["abufatin_shop"]=e+0.2
e=say("L4",e+0.6)
M["inv"]=e+1.2
say("INV",M["inv"]+0.4)
t=M["inv"]+6.0
for k,(c,q,a,n) in enumerate([("C0","L5","L6","N0"),("C1","L7","L8","N1"),("C2","L9","L10","N2")]):
    M[f"card{k}"]=t; e=say(c,t+0.4); t=max(t+5.0,e+0.6)
    e=say(q,t); e=say(a,e+0.7)
    M[f"note{k}"]=e+0.8; t=M[f"note{k}"]+5.0          # notebook entry shown on screen, no narration in this recording
M["recap"]=t
M["freeze"]=145.0
assert M["recap"]<139, M["recap"]
e=say("L11",146.6); M["who"]=e; say("WHO",M["who"]+0.15)
M["outro"]=max(165.0,M["who"]+3.2)
e=say("L12",M["outro"]+1.0); M["endcard"]=e+0.5; e=say("END",M["endcard"]+0.4); assert e<178.4,e
M["total"]=TOTAL
print(json.dumps({k:round(v,1) for k,v in M.items()}))
v=np.zeros(int(TOTAL*SR),np.float32)
for x in ev:
    a=aud[x["id"]]; s=int(x["t0"]*SR); v[s:s+len(a)]+=a
import scipy.io.wavfile as wf
wf.write("voice.wav",SR,(np.clip(v,-1,1)*32767).astype(np.int16))
env={}
for x in ev:
    if x["type"]!="line": continue
    a=aud[x["id"]]; n=int(np.ceil(len(a)/SR*FPS)); hop=SR//FPS
    r=np.array([np.sqrt(np.mean(a[k*hop:(k+1)*hop]**2)+1e-9) for k in range(n)])
    env[x["id"]]=np.clip(r/(np.percentile(r,95)+1e-6),0,1).round(3).tolist()
json.dump({"events":ev,"marks":M,"env":env},open("timeline.json","w"),ensure_ascii=False)
