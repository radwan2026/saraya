import numpy as np, librosa, json
SR=16000; HOP=160
ids=[f"L{i}" for i in range(1,13)]
ref=[];bounds=[];t=0
for i in ids:
    a,_=librosa.load(f"../ep1/audio/{i}.wav",sr=SR); ref.append(a); bounds.append((t,t+len(a)/SR)); t+=len(a)/SR
    ref.append(np.zeros(int(.3*SR))); t+=.3
ref=np.concatenate(ref)
tgt,_=librosa.load("khaled.mp3",sr=SR)
def feat(x):
    m=librosa.feature.mfcc(y=x,sr=SR,n_mfcc=20,hop_length=HOP)[1:]
    m=(m-m.mean(1,keepdims=True))/(m.std(1,keepdims=True)+1e-6); return m
A,B=feat(ref),feat(tgt)
D,wp=librosa.sequence.dtw(X=A,Y=B,metric="cosine",subseq=False)
wp=wp[::-1]
cost=D[-1,-1]/len(wp)
def map_t(tr):
    f=int(tr*SR/HOP); k=np.searchsorted(wp[:,0],f); return wp[min(k,len(wp)-1),1]*HOP/SR
out=[]
for i,(a,b) in zip(ids,bounds):
    out.append((i,round(map_t(a),2),round(map_t(b),2),round(b-a,2)))
for o in out: print(o)
print("ref len",round(len(ref)/SR,1),"tgt len",round(len(tgt)/SR,1),"avg cost",round(cost,3))
# baseline: cost against reversed target (mismatch reference)
D2,wp2=librosa.sequence.dtw(X=A,Y=B[:, ::-1],metric="cosine"); print("mismatch cost",round(D2[-1,-1]/len(wp2),3))
json.dump(out,open("map.json","w"))
