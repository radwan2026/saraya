import json,numpy as np, scipy.io.wavfile as wf
from scipy.signal import butter,lfilter
SR=48000; T=180.0; N=int(T*SR); rng=np.random.default_rng(7)
M=json.load(open("timeline.json"))["marks"]
mus=np.zeros(N); sfx=np.zeros(N)
def add(buf,sig,t,g=1.0):
    s=int(t*SR); e=min(N,s+len(sig)); 
    if s<N: buf[s:e]+=g*sig[:e-s]
def env(n,a=0.002,d=0.3):
    t=np.arange(n)/SR; return np.minimum(1,t/a)*np.exp(-t/d)
def hp(x,f): b,a=butter(2,f/(SR/2),'high'); return lfilter(b,a,x)
def lp(x,f): b,a=butter(2,f/(SR/2),'low'); return lfilter(b,a,x)
def dum():
    n=int(.45*SR); t=np.arange(n)/SR; f=95*np.exp(-t*4)+55
    return np.sin(2*np.pi*np.cumsum(f)/SR)*env(n,.001,.18)+0.15*lp(rng.normal(size=n),900)*env(n,.001,.03)
def tak(g=1):
    n=int(.12*SR); return g*(hp(rng.normal(size=n),2500)*env(n,.0005,.025)*0.5+np.sin(2*np.pi*620*np.arange(n)/SR)*env(n,.0005,.03)*0.4)
def pluck(f,dur=1.2,g=1):
    n=int(dur*SR); p=int(SR/f); buf=rng.uniform(-1,1,p); out=np.zeros(n)
    for i in range(n):
        out[i]=buf[i%p]; buf[i%p]=0.5*(buf[i%p]+buf[(i+1)%p])*0.996
    return g*lp(out,3000)*env(n,.003,dur/2.2)
def pad(f,dur):
    n=int(dur*SR); t=np.arange(n)/SR
    s=sum(np.sin(2*np.pi*f*k*t*(1+0.002*k))/k for k in (1,2,3))*0.5
    fade=np.minimum(1,np.minimum(t/1.5,(dur-t)/1.5)); return lp(s,1200)*fade
D=146.83; hij=[1,16/15,5/4,4/3,3/2,8/5,16/9,2]  # D Eb F# G A Bb C D
def note(k,o=1): return D*hij[k%8]*(2**(k//8))*o
BPM=96; beat=60/BPM
# maqsum: D T - T D - T -  (8 eighths)
pat=["D","T","","T","D","","T",""]
def drums(t0,t1,g=1):
    t=t0
    while t<t1-1e-6:
        for k,p in enumerate(pat):
            tt=t+k*beat/2
            if tt>=t1: break
            if p=="D": add(mus,dum(),tt,0.55*g)
            if p=="T": add(mus,tak(),tt,0.35*g)
            if p=="" and k%2: add(mus,tak(0.4),tt,0.25*g)
        t+=4*beat
motif=[(0,0,1),(1,.5,.5),(2,1,1),(1,2,.5),(0,2.5,1.5),(4,4,1),(5,4.5,.5),(4,5,1),(2,6,.5),(1,6.5,.5),(0,7,1)]
def melody(t0,t1,g=1):
    t=t0; bar=8*beat
    while t<t1-bar+1e-6:
        for k,st,du in motif: add(mus,pluck(note(k),du*beat*2+0.4),t+st*beat,0.32*g)
        t+=bar*2
# intro 0-8: drone + spotlight motif, build
add(mus,pad(D/2,8.5),0,0.35)
for k,st in [(0,0.5),(1,1.2),(2,1.9),(1,2.6),(0,3.3),(5,4.4),(4,5.1)]: add(mus,pluck(note(k,1),1.4),st,0.4)
for i in range(16): add(mus,tak(0.5+i/20),6.0+i*0.12,0.3)
add(mus,dum(),7.95,1.0); add(mus,lp(rng.normal(size=int(2*SR)),6000)*env(int(2*SR),.002,.6),7.95,0.25)
# main bed
for a,b in [(8,M["freeze"]-0.2)]:
    drums(a,b,0.8); melody(a+beat*8,b,0.9)
    tt=a
    while tt<b-1: add(mus,pad(D/2 if int((tt-a)/ (16*beat))%2==0 else D/2*4/3,16*beat),tt,0.16); tt+=16*beat
# freeze: hit + ticking + tense drone
add(sfx,dum()*1.4,M["freeze"],1.0); add(sfx,lp(rng.normal(size=int(1.5*SR)),3000)*env(int(1.5*SR),.001,.4),M["freeze"],0.35)
add(mus,pad(D/2*16/15,M["outro"]-M["freeze"]),M["freeze"]+0.3,0.3)
tt=M["freeze"]+0.5
while tt<M["outro"]-0.3: add(mus,tak(0.6),tt,0.3); tt+=0.5
add(sfx,dum(),M["who"],1.0)
# outro
drums(M["outro"],T-2.5,0.8); melody(M["outro"],T-2.5,0.9); add(mus,pad(D/2,T-M["outro"]),M["outro"],0.16)
add(mus,dum()*1.2,T-2.4,1); add(mus,pluck(note(0,.5),2.5),T-2.4,0.5); add(mus,pluck(note(4,.5),2.5),T-2.4,0.4)
# sfx
def whoosh(d=0.7):
    n=int(d*SR); x=rng.normal(size=n); t=np.arange(n)/SR
    out=np.zeros(n); 
    for s in range(0,n,1024):
        f=300+3500*np.sin(np.pi*s/n); out[s:s+1024]=lp(x[s:s+1024],f)
    return out*np.sin(np.pi*t/d)**2
def flip():
    n=int(.35*SR); return hp(rng.normal(size=n),1500)*env(n,.01,.06)
add(sfx,dum()*1.2,M["solved"],0.8)
for k in ["shop","inv","card0","card1","card2","samir_in","salim_in","moral"]: add(sfx,whoosh(),M[k]-0.3,0.35)
for k in ["abufatin_in","abufatin_shop"]: add(sfx,whoosh(.5),M[k]-0.1,0.2)
for k in ["note0","note1","note2","recap"]: add(sfx,flip(),M[k],0.35)
tt=M["recap"]+0.5
while tt<M["freeze"]-0.5: add(sfx,tak(0.5),tt,0.18); tt+=1.0
add(sfx,whoosh(),M["outro"]-0.3,0.35)
mus/=np.max(np.abs(mus))+1e-9; sfx/=max(1,np.max(np.abs(sfx)))
wf.write("music.wav",SR,(mus*0.85*32767).astype(np.int16)); wf.write("sfx.wav",SR,(sfx*0.9*32767).astype(np.int16))
print("ok")
