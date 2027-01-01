"""music.py <seconds> <out.wav>: a calm bed made here from nothing: soft struck strings, a slow pad and a low note, in D, resolving at the end"""
import numpy as np, sys, wave
from scipy.signal import fftconvolve, butter, sosfilt
SR=48000; T=float(sys.argv[1]); N=int(SR*(T+4)); rng=np.random.default_rng(7); L=np.zeros(N); R=np.zeros(N)
mid=lambda n:440*2**((n-69)/12); BPM=72; beat=60/BPM; bar=4*beat
def put(x,t,g,pan):
    i=int(t*SR); n=min(len(x),N-i)
    if n<=0: return
    L[i:i+n]+=x[:n]*g*np.cos((pan+1)*np.pi/4); R[i:i+n]+=x[:n]*g*np.sin((pan+1)*np.pi/4)
def felt(n,d=3.6):
    f=mid(n); t=np.arange(int(SR*d))/SR; x=np.zeros_like(t)
    for h,a in enumerate([1,.42,.2,.09,.05,.025],1):
        fh=f*h*np.sqrt(1+0.0004*h*h); x+=a*np.sin(2*np.pi*fh*t+rng.random()*.4)*np.exp(-t*(1.0+.55*h)*(f/260)**.35)
    return x*np.minimum(1,t/.012)*np.minimum(1,(d-t)/.3)
def pad(ns,d):
    t=np.arange(int(SR*d))/SR; x=np.zeros((2,len(t)))
    for n in ns:
        for k,dt in enumerate([-.09,-.03,.04,.1]):
            f=mid(n+dt); ph=rng.random()*6.28; s=sum(np.sin(2*np.pi*f*h*t+ph*h)/h**1.9 for h in range(1,7)); x[k%2]+=s
    env=np.minimum(1,t/1.9)*np.minimum(1,(d-t)/1.9); return x*np.clip(env,0,1)**1.3/len(ns)
# D  A/C#  Bm  G  |  D  F#m  G  A
CH=[([50,57,62,66],38),([49,57,61,64],37),([50,54,59,66],35),([50,55,59,62],43-12),([50,57,62,66],38),([49,54,57,61],42-12),([50,55,59,62],43-12),([49,52,57,64],45-12)]
PAT=[[0,2,3,2],[0,1,3,2],[1,2,3,1],[0,2,1,3]]; t=0; k=0; END=T-7.2
while t<END:
    ch,b=CH[k%8]; d=min(bar*1.0,END-t) if END-t<bar*1.5 else bar
    p=pad(ch,d+1.9); i=int(t*SR); n=min(p.shape[1],N-i); L[i:i+n]+=p[0,:n]*.085; R[i:i+n]+=p[1,:n]*.085
    put(felt(b+12,4),t,.16,0); quiet=(k%16)>=12
    if t>1.5:
        for q in range(4):
            if quiet and q%2: continue
            put(felt(ch[PAT[k%4][q]]+12),t+q*beat+rng.normal(0,.006),.1*(1.15 if q==0 else .85),[-.35,.1,.35,-.1][q])
        if k%4==3 and not quiet: put(felt(ch[3]+19),t+3.5*beat,.045,.3)
    t+=d; k+=1
for n,g in [(38,.17),(50,.12),(57,.1),(62,.1),(66,.1),(74,.08)]: put(felt(n,6.5),t+(n-38)*.012,g,(n-56)/40)
p=pad([50,57,62,66],6.8); i=int(t*SR); n=min(p.shape[1],N-i); L[i:i+n]+=p[0,:n]*.09; R[i:i+n]+=p[1,:n]*.09
m=int(SR*2.6); tt=np.arange(m)/SR; out=[]
for x in (L,R):
    ir=rng.normal(size=m)*np.exp(-tt*2.5); ir=sosfilt(butter(2,[180,4200],'band',fs=SR,output='sos'),ir); ir/=np.sqrt((ir**2).sum()); w=fftconvolve(x,ir)[:N]; out.append(x+.32*w)
y=np.stack(out); y=sosfilt(butter(2,55,'high',fs=SR,output='sos'),y); y=sosfilt(butter(1,5200,'low',fs=SR,output='sos'),y); y=y[:,:int(SR*T)]; y/=np.abs(y).max()/.7
f=int(SR*1.2); y[:,:f]*=np.linspace(0,1,f); g=int(SR*1.6); y[:,-g:]*=np.linspace(1,0,g)**1.5
w=wave.open(sys.argv[2],'wb'); w.setnchannels(2); w.setsampwidth(2); w.setframerate(SR); w.writeframes((y.T*32767).astype('<i2').tobytes()); w.close(); print('music',T,'s')
