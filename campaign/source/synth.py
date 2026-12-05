import numpy as np, wave, sys
sr=44100; D=19.0; N=int(sr*D); t=np.arange(N)/sr
L=np.zeros(N); R=np.zeros(N); rng=np.random.default_rng(7)
def f(n): return 440*2**((n-69)/12)
def add(sig,start,pan=0.0,gain=1.0):
    i=int(start*sr); s=sig[:max(0,N-i)]*gain
    L[i:i+len(s)]+=s*(1-pan)/1; R[i:i+len(s)]+=s*(1+pan)/1
def tone(fr,dur,att=0.01,dec=None,harm=(1,.5,.25)):
    n=int(dur*sr); tt=np.arange(n)/sr
    w=sum(a*np.sin(2*np.pi*fr*(k+1)*tt) for k,a in enumerate(harm))
    env=np.minimum(1,tt/att)*(np.exp(-tt/dec) if dec else 1)
    return w*env
chords=[[57,60,64],[53,57,60],[48,52,55,60],[55,59,62]]
seg=D/4.0
for ci,ch in enumerate(chords):
    for n in ch:
        n2=int(seg*sr)+sr; tt=np.arange(n2)/sr
        w=np.sin(2*np.pi*f(n)*tt)+.3*np.sin(2*np.pi*f(n)*2.003*tt)+.15*np.sin(2*np.pi*f(n-12)*tt)
        env=np.minimum(1,tt/1.2)*np.minimum(1,np.maximum(0,(seg+1-tt)/1.0))
        add(w*env,ci*seg,pan=rng.uniform(-.3,.3),gain=.035)
    # arpeggio
    tones=sorted(ch)+[ch[0]+12,ch[1]+12]
    step=0.3
    for k in range(int(seg/step)):
        st=ci*seg+k*step
        n=tones[[0,2,1,3,4,2,3,1][k%8]]+12
        add(tone(f(n),1.2,0.004,0.35,(1,.35,.12)),st,pan=0.4*np.sin(k),gain=.05 if st>1.0 else .025)
# soft beat
for k in range(int((15.6-4.0)/0.6)):
    st=4.0+k*0.6; n=int(.25*sr); tt=np.arange(n)/sr
    kick=np.sin(2*np.pi*(55+90*np.exp(-tt*30))*tt)*np.exp(-tt*14)
    add(kick,st,gain=.22)
    if k%2: add(rng.standard_normal(int(.05*sr))*np.exp(-np.arange(int(.05*sr))/sr*90),st,gain=.03)
def whoosh(st,dur=0.9,g=.18,up=True):
    n=int(dur*sr); x=rng.standard_normal(n); tt=np.arange(n)/sr
    # moving one-pole lowpass
    a=np.linspace(.02,.35,n) if up else np.linspace(.35,.02,n); y=np.zeros(n); p=0
    for i in range(n): p+=a[i]*(x[i]-p); y[i]=p
    env=np.sin(np.pi*tt/dur)**2
    add(y*env,st,gain=g)
for s in (0.0,3.8,12.5,15.5): whoosh(s,1.0,.5)
whoosh(13.8,1.3,.4)
def click(st):
    n=int(.03*sr); add(rng.standard_normal(n)*np.exp(-np.arange(n)/sr*250),st,pan=rng.uniform(-.2,.2),gain=.12)
for i in range(9): click(4.6+i*1.1/9)
for i in range(17): click(5.8+i*1.0/17)
def pop(st,fr=880,g=.18):
    n=int(.18*sr); tt=np.arange(n)/sr
    add(np.sin(2*np.pi*fr*(1+.5*np.exp(-tt*40))*tt)*np.exp(-tt*22),st,gain=g)
pop(6.85,660,.25)
for i in range(6): pop(8.1+i*.28+.05,[784,880,988,1047,1175,1319][i],.15)
pop(12.7,523,.2); pop(17.85,784,.2)
for n,dl in ((76,0),(81,.12),(88,.24)): add(tone(f(n),2.5,.005,.9,(1,.2,.05)),16.2+dl,gain=.12)
mix=np.stack([L,R],1)
fade=np.ones(N); fo=int(1.3*sr); fade[-fo:]=np.linspace(1,0,fo); fade[:int(.05*sr)]=np.linspace(0,1,int(.05*sr))
mix*=fade[:,None]; mix/=np.abs(mix).max()/0.89
w=wave.open(sys.argv[1],'wb'); w.setnchannels(2); w.setsampwidth(2); w.setframerate(sr)
w.writeframes((mix*32767).astype('<i2').tobytes()); w.close()
