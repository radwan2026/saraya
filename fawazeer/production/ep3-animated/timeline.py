import json, numpy as np, soundfile as sf
FPS=25; SR=48000; TOTAL=180.0
L=json.load(open("lines.json")); lines={l["id"]:l for l in L}
aud={i:sf.read(f"audio/{i}.wav")[0].astype(np.float32) for i in lines}; dur={i:len(a)/SR for i,a in aud.items()}
ev=[]
def say(i,at):
    l=lines[i]
    if l.get("nar"): ev.append({"type":"nar","id":i,"t0":round(at,3),"t1":round(at+dur[i],3)})
    else: ev.append({"type":"line","id":i,"who":l["who"],"text":l["text"],"vo":l.get("vo",False),"t0":round(at,3),"t1":round(at+dur[i],3)})
    return at+dur[i]
M={"square":8.0}
say("NAME",6.15)
e=say("H",8.4); M["heading"]=8.3; M["heading_end"]=e+0.6
e=say("L1",e+0.7); M["abufatin_in"]=e+0.3
e=say("L2",e+1.1)
M["shop"]=e+1.3
e=say("L3",M["shop"]+1.0); M["abufatin_shop"]=e+0.2
e=say("L4",e+0.6); e=say("L5",e+0.6)
M["inv"]=e+1.1; say("INV",M["inv"]+0.4)
M["clue"]=M["inv"]+5.6; e=say("L6",M["clue"]+0.9)
t=e+1.0
for k,(c,q,a) in enumerate([("C0","L7","L8"),("C1","L9","L10"),("C2","L11","L12")]):
    M[f"card{k}"]=t; e=say(c,t+0.4); t=max(t+4.6,e+0.5)
    e=say(q,t); e=say(a,e+0.6)
    M[f"note{k}"]=e+0.7; t=M[f"note{k}"]+3.8
M["recap"]=t; M["freeze"]=145.0
assert M["recap"]<139, M["recap"]
e=say("L13",146.6); M["who"]=e; say("WHO",M["who"]+0.15)
M["outro"]=max(165.0,M["who"]+3.2)
e=say("L14",M["outro"]+1.0); M["endcard"]=e+0.5; e=say("END",M["endcard"]+0.4); assert e<178.6,e
M["total"]=TOTAL
print(json.dumps({k:round(v,1) for k,v in M.items()}))
v=np.zeros(int(TOTAL*SR),np.float32)
for x in ev:
    a=aud[x["id"]]; s=int(x["t0"]*SR); v[s:s+len(a)]+=a
sf.write("voice.wav",np.clip(v,-1,1),SR,subtype="PCM_16")
env={}
for x in ev:
    if x["type"]!="line": continue
    a=aud[x["id"]]; n=int(np.ceil(len(a)/SR*FPS)); hop=SR//FPS
    r=np.array([np.sqrt(np.mean(a[k*hop:(k+1)*hop]**2)+1e-9) for k in range(n)])
    env[x["id"]]=np.clip(r/(np.percentile(r,95)+1e-6),0,1).round(3).tolist()
json.dump({"events":ev,"marks":M,"env":env},open("timeline.json","w"),ensure_ascii=False)
