"""sound.py : the ad's music and effects, made here from nothing (drums, plucked strings, bass, noises), on the beat of www/timeline.js, with the voice on top when mix/<id>.wav exists → sound.wav"""
import json, os, re, subprocess, wave, sys, numpy as np; from functools import lru_cache
from scipy.signal import lfilter, butter, sosfilt, fftconvolve
F=os.path.dirname(os.path.abspath(__file__))+'/'; SR=48000; T=json.loads(open(F+'www/timeline.js').read()[10:]); B=T['beat']; DUR=T['dur']; N=int(SR*(DUR+3)); rng=np.random.default_rng(11)
S={s['id']:s for s in T['shots']}; t0=lambda i:S[i]['t0']; w=lambda i,k:S[i]['t0']+S[i]['words'][k]; end=lambda i:S[i]['t1']
M=np.zeros((2,N)); X=np.zeros((2,N)); W=np.zeros((2,N))   # music, effects, what goes to the room
def put(bus,x,t,g=1.,pan=0.,room=0.):
    i=int(round(t*SR)); 
    if i<0: x=x[...,-i:]; i=0
    n=min(x.shape[-1],N-i)
    if n<=0: return
    x=np.stack([x*np.cos((pan+1)*np.pi/4),x*np.sin((pan+1)*np.pi/4)])*1.3 if x.ndim==1 else x
    bus[:,i:i+n]+=x[:,:n]*g
    if room: W[:,i:i+n]+=x[:,:n]*g*room
def tt(d): return np.arange(int(SR*d))/SR
def bp(x,a,b,o=2): return sosfilt(butter(o,[a,b],'band',fs=SR,output='sos'),x)
def lp(x,f,o=2): return sosfilt(butter(o,f,'low',fs=SR,output='sos'),x)
def hp(x,f,o=2): return sosfilt(butter(o,f,'high',fs=SR,output='sos'),x)
def noise(d): return rng.normal(size=int(SR*d))
mid=lambda n:440*2**((n-69)/12); nz=lambda x:x/np.abs(x).max()
# ---------- instruments
def _sweep(f0,f1,d,k): t=tt(d); f=f1+(f0-f1)*np.exp(-t*k); return np.sin(2*np.pi*np.cumsum(f)/SR),t
@lru_cache(None)
def doum():
    s,t=_sweep(165,66,.5,38); return nz(s*np.exp(-t*8.5)+.22*lp(noise(.5),900)*np.exp(-t*60))
@lru_cache(None)
def tek(v=0):
    t=tt(.16); x=bp(noise(.16),1700+v*300,6400)*np.exp(-t*52)+.5*np.sin(2*np.pi*(880+v*60)*t)*np.exp(-t*60)+.3*np.sin(2*np.pi*1730*t)*np.exp(-t*75); return nz(x)
@lru_cache(None)
def riq(v=0): t=tt(.09); return nz(hp(noise(.09),6500)*np.exp(-t*(58-v*14)))
@lru_cache(None)
def clap():
    t=tt(.3); e=sum(np.where(t>=d,np.exp(-(t-d)*(170 if d<.03 else 21)),0) for d in(0,.011,.022,.034)); return nz(bp(noise(.3),900,3800)*e)
@lru_cache(None)
def kick():
    s,t=_sweep(150,46,.42,30); return nz(np.tanh(1.8*s*np.exp(-t*8))+.1*hp(noise(.42),3000)*np.exp(-t*160))
@lru_cache(None)
def oud(n,d=1.5,bright=.5,mute=0.):
    out=0
    for det in(-.035,.03):
        f=mid(n+det); p=SR/f-.5; P=int(p); fr=p-P; g=.9965-.0025*(n-50)/20-mute*.045; m=int(SR*d); ex=np.zeros(m); k=int(SR/f); q=rng.uniform(-1,1,k); q=lfilter([1-bright*.45],[1,-bright*.45],q); pk=int(k*.17); ex[:k]=q; ex[pk:pk+k]-=q*.75
        a=np.zeros(P+3); a[0]=1; a[P]=-g*.5*(1-fr); a[P+1]=-g*.5; a[P+2]=-g*.5*fr; out=out+lfilter([1],a,ex)
    x=out+.55*bp(out,150,340,1)+.25*bp(out,900,1600,1); t=tt(d); return nz(lp(x,5200)*np.minimum(1,(d-t[:len(x)])/.08))
@lru_cache(None)
def bass(n,d):
    t=tt(d); f=mid(n); x=sum(np.sin(2*np.pi*f*h*t)/h**1.25*np.exp(-t*h*1.7) for h in range(1,8)); return nz(np.tanh(1.5*x)*np.minimum(1,t/.004)*np.minimum(1,(d-t)/.04))
@lru_cache(None)
def strings(ns,d,att=.05,rel=.12,cut=2600):
    t=tt(d); o=np.zeros((2,len(t)))
    for n in ns:
        for k,dt in enumerate((-.11,-.04,.05,.12)):
            f=mid(n+dt)*(1+.0028*np.sin(2*np.pi*(5.1+k*.2)*t+k)); ph=np.cumsum(f)/SR+rng.random(); s=2*(ph%1)-1; o[k%2]+=s
    o=np.stack([lp(hp(c,160),cut) for c in o]); return o/np.abs(o).max()*np.minimum(1,t/att)*np.minimum(1,(d-t)/rel)
@lru_cache(None)
def bell(n,d=1.6):
    t=tt(d); f=mid(n); return nz(sum(a*np.sin(2*np.pi*f*r*t)*np.exp(-t*k) for r,a,k in((1,1,3.2),(2.0,.5,4.5),(2.98,.32,7),(4.1,.18,11),(5.4,.1,16)))*np.minimum(1,t/.002))
@lru_cache(None)
def pizz(n): t=tt(.5); return nz(oud(n,.5,.25,1.)*np.exp(-t*7))
# ---------- effects
def whoosh(d=.55,a=350,b=5200,peak=.5,spin=0):
    m=int(SR*d); u=np.linspace(0,1,m); e=np.where(u<peak,(u/peak)**2.2,((1-u)/(1-peak))**1.6); n=noise(d); o=np.zeros(m); K=12; fc=np.geomspace(a,b,K); pos=np.where(u<peak,u/peak,1-(u-peak)/(1-peak)*.6)*(K-1)
    for k in range(K): o+=bp(n,fc[k]*.75,fc[k]*1.33,1)*np.clip(1-np.abs(pos-k)/1.6,0,1)
    if np.any(spin): o*=.45+.55*np.sin(np.pi*np.cumsum(np.resize(np.asarray(spin,float),m) if np.ndim(spin) else np.full(m,spin))/SR)**2
    return nz(o*e)
def boom(d=1.9,f0=120,f1=34):
    s,t=_sweep(f0,f1,d,9); return nz(np.tanh(2*s*np.exp(-t*2.3))+.55*lp(noise(d),320)*np.exp(-t*5)+.25*hp(noise(d),2500)*np.exp(-t*16))
def thud(f=90,d=.35,hard=.4): s,t=_sweep(f*2.1,f,d,45); return nz(s*np.exp(-t*13)+hard*lp(noise(d),1700)*np.exp(-t*55))
def pop(f=520,up=1.9): s,t=_sweep(f,f*up,.11,-9 if False else 30); return nz(np.sin(2*np.pi*np.cumsum(f*(1+(up-1)*np.minimum(1,t/.06)))/SR)*np.exp(-t*34)*np.minimum(1,t/.003))
def tick(f=2400): t=tt(.05); return nz(np.sin(2*np.pi*f*t)*np.exp(-t*150)+.5*hp(noise(.05),3500)*np.exp(-t*260))
def paper(d=.14): t=tt(d); return nz(bp(noise(d),1800,8500)*np.exp(-t*26)*(1+.8*np.sin(2*np.pi*70*t)))
def riser(d): u=np.linspace(0,1,int(SR*d)); f=160*2**(u*3.2); ph=np.cumsum(f)/SR; x=(2*(ph%1)-1)*.35+(2*((ph*1.008)%1)-1)*.35; return nz((lp(x,3800)+1.1*whoosh(d,300,8000,.985))*u**2.2)
def shimmer(t,g=.06,n0=86,k=9,sp=.045,up=True):
    sc=[0,3,5,7,10]
    for i in range(k): j=i if up else k-1-i; put(X,bell(n0+12*(j//5)+sc[j%5],.9),t+i*sp,g*(1-.05*i),(-1)**i*.5,.6)
def clink(t,g=.2): 
    for f,d in((3170,0),(4230,.03),(5480,.07),(3890,.13)): q=tt(.3); put(X,np.sin(2*np.pi*f*q)*np.exp(-q*22),t+d,g*.5,.2,.4)
# ---------- music
maq=[(0,'d',1),(.5,'t',.7),(1.5,'t',.85),(2,'d',.9),(3,'t',.85)]; fill=[(.25,'t',.3),(.75,'t',.3),(1,'t',.35),(1.25,'t',.3),(2.5,'t',.45),(2.75,'t',.3),(3.25,'t',.35),(3.5,'t',.55),(3.75,'t',.4)]
CH=[(38,(62,65,69)),(34,(62,65,70)),(41,(60,65,69)),(36,(60,64,67))]
HOOK=[[(0,69),(1,74),(1.5,74),(2,72),(3,69)],[(0,70),(1,74),(2,72),(2.5,70),(3,69)],[(0,69),(1,72),(1.5,72),(2,70),(3,69),(3.5,67)],[(0,67),(1,69),(1.5,70),(2,69),(2.5,67),(3,64)]]
HOOK2=[[(0,74),(.5,76),(1,77),(2,76),(2.5,74),(3,72)],[(0,74),(1,77),(1.5,76),(2,74),(3,72),(3.5,70)],[(0,72),(.5,74),(1,77),(2,76),(3,72)],[(0,76),(1,74),(1.5,72),(2,72),(2.5,70),(3,69),(3.5,67)]]
def groove(a,b,lvl=1.,hook=0,start=0,drums=1,lead=True):
    """from a to b seconds: one bar after another, a chord each"""
    t=a; k=start
    while t<b-.01:
        bs,ch=CH[k%4]
        for p,c,v in maq+[(q,c,v*.8) for q,c,v in fill]:
            s=t+p*B
            if s>=b-.02 or not drums: continue
            put(M,doum() if c=='d' else tek(int(p*4)%3),s+(0 if p in(0,2) else rng.normal(0,.003)),(.5 if c=='d' else .2)*v*lvl,0 if c=='d' else .18,.0 if c=='d' else .18)
        for q in range(8):
            s=t+q*.5*B
            if s<b-.02 and drums: put(M,riq(q%2),s,(.075 if q%2 else .045)*lvl,-.35)
        if drums:
            for q in(0,2):
                if t+q*B<b-.02: put(M,kick(),t+q*B,.42*lvl)
            for q in(1,3):
                if t+q*B<b-.02: put(M,clap(),t+q*B,.13*lvl,-.08,.3)
        for q,n,d in((0,bs,.9),(1.5,bs,.45),(2,bs+12,.45),(2.5,bs,.45),(3.5,bs+7,.45)):
            if t+q*B<b-.02: put(M,bass(n,d*B*1.0),t+q*B,.3*lvl)
        for q in(.5,1.5,2.5,3.5):
            if t+q*B<b-.02:
                for j,n in enumerate(ch): put(M,pizz(n+12),t+q*B,.07*lvl,(j-1)*.45,.25)
        if lead:
            for q,n in (HOOK2 if hook==2 else HOOK)[k%4]:
                if t+q*B<b-.02:
                    put(M,oud(n,1.1,.6),t+q*B,.21*lvl,-.12,.28); put(M,oud(n-12,1.1,.35),t+q*B+.006,.1*lvl,.2,.2)
                    if hook: put(M,bell(n+12,.8),t+q*B,.035*lvl,.3,.5)
        d=min(4*B,b-t)
        if hook and d>.5: put(M,strings(ch,d+.1,.08,.1,2400 if hook==1 else 3200),t,.085*lvl,0,.3)
        t+=4*B; k+=1
# act one: small steps on muted strings
def steps(a,b,seq,g=.2,every=1.,off=True):
    t=a; i=0
    while t<b-.02:
        n=seq[i%len(seq)]
        if n: put(M,pizz(n),t,g,.1*(-1)**i,.2)
        if off and i%2: put(M,riq(1),t,.05,-.3)
        t+=every*B; i+=1
H=w('hit',2)-.05; steps(0,H-.05,[50,62,57,65,53,64,57,62],.34,.5)
for i in range(int(H/.34)): put(X,thud(110,.12,.5),i*.34+.06,.09,.25-i*.05,.1)
put(X,thud(70,.5,.9),H,.75,0,.3); put(X,thud(190,.2,1),H,.4,0,.2); clink(H+.05,.3); put(X,whoosh(.5,500,6000,.25),H-.02,.16)
for d,g in((.62,.28),(.84,.2),(1.0,.14)): put(X,thud(120,.25,.8),H+d,g,.45,.3)
q=tt(.55); put(X,np.sin(2*np.pi*np.cumsum(330+170*np.sin(2*np.pi*9*q)*np.exp(-q*4)+120*np.exp(-q*5))/SR)*np.exp(-q*6),H+.08,.12,0,.2)
put(M,strings((50,53,56),1.6,.01,1.2,1500),H,.1,0,.4)
W1=t0('wrap'); steps(W1,end('wrap')-2*B,[50,None,57,53,50,None,55,52],.3,.5)
for k in range(5): put(X,whoosh(.42,900,4200,.5),W1+.1+k*.36,.085+.01*k,(-1)**k*.5)
x0=w('wrap',5); put(X,pop(480),x0,.22,0,.2); shimmer(x0+.04,.05,81,5); [put(M,oud(n,1.4,.5),x0+i*.02,.15,0,.3) for i,n in enumerate((50,57,62,66))]
# days: a clock that runs away
D0=t0('days'); t=D0; k=0
while t<end('days')-.03: put(X,tick(2600 if k%2 else 1900),t,.3,(-1)**k*.25,.15); u=(t-D0)/(end('days')-D0); t+=B*.5*(1-.84*u**.8); k+=1
for i in range(64): u=rng.random()**.55; put(X,paper(),D0+u*(end('days')-D0-.15),.05+.07*u,rng.uniform(-.9,.9),.1)
put(M,strings((50,57,62),end('days')-D0,1.2,.05,1400),D0,.09,0,.3); put(X,whoosh(3.1,200,3600,.97),D0,.2)
for i,n in enumerate((50,53,55,57,58,61)): put(M,pizz(n),D0+i*B,.3,0,.2)
# gags: one joke a word
for j,(k0,n) in enumerate(((0,50),(1,53),(2,55))):
    a=w('gags',k0)-.06 if k0 else t0('gags'); put(X,thud(100,.3,.7),a+.12,.5,0,.2); [put(M,strings((n,n+3,n+6,n+12),.28,.005,.2,3200),a+.1,.15,0,.3)]
G0=t0('gags')
for i in range(3): put(X,thud(150,.14,.7),G0+.24+i*.28,.2,-.1+.1*i,.2); put(M,pizz(62+i*2),G0+.24+i*.28,.24)
b0=w('gags',1)-.06; b1=w('gags',2)-.06; q=tt(b1-b0); f=78+14*np.sin(2*np.pi*3*q); eng=lp(np.sign(np.sin(2*np.pi*np.cumsum(f)/SR))*(.6+.4*np.sin(2*np.pi*13*q)),420); put(X,nz(eng)*np.minimum(1,q/.05)*np.minimum(1,(q[-1]-q)/.1),b0,.16)
for d in(.34,.52): q=tt(.13); put(X,nz(lp(sum(np.sign(np.sin(2*np.pi*f*q)) for f in(392,494)),2600))*np.minimum(1,q/.008)*np.minimum(1,(.13-q)/.02),b0+d,.13,.3,.2)
put(X,bell(79,1.),b1+.2,.16,-.4,.4); put(X,bell(75,1.2),b1+.48,.16,-.4,.4)
# ask: everything stops
A0=t0('ask'); A1=end('ask'); put(X,boom(2.4,90,30),A0,.5,0,.4); put(M,strings((38,45,50),A1-A0,.8,.5,520),A0,.15,0,.3)
for i,(b,n) in enumerate(((1,74),(3,77),(5,76),(7,69))): put(M,bell(n,2.4),A0+b*B,.085,(-1)**i*.3,.9)
for b in(1,3,5,7): put(X,thud(52,.4,.1),A0+b*B,.42); put(X,thud(48,.35,.1),A0+b*B+.2,.28)
# drop: it comes down turning
L0=t0('drop')+4*B; d=L0-t0('drop')+.9; put(X,riser(d),L0-d,.34,0,.2); m=int(SR*(4*B)); put(X,whoosh(4*B,260,5200,.96,np.linspace(3,9,m)),L0-4*B,.5,0,.15)
for i in range(16): u=1-(1-i/16)**.6; put(M,tek(i%3),L0-4*B+u*4*B,.06+.012*i,0,.2)
put(X,boom(),L0,.85,0,.35); put(X,thud(60,.5,.9),L0,.5); shimmer(L0+.1,.085,86,13,.05)
groove(L0,w('chat',6)-.1,1,0)
put(M,strings((62,65,69,74),1.1,.01,.9,3400),L0,.16,0,.4)
# second half of the features: strings join
R0=t0('ring'); groove_add=[]
def sweeten(a,b,k0):
    t=a; k=k0
    while t<b-.3: d=min(4*B,b-t); put(M,strings(CH[k%4][1],d+.08,.08,.1,2500),t,.07,0,.3); t+=4*B; k+=1
k0=int(round((t0('ride')-L0)/(4*B))); sweeten(L0+k0*4*B,w('chat',6)-.1,k0)
# cuts
for s in T['shots']:
    c=s['in']; 
    if c in('whip','whipUp','zoom'): put(X,whoosh(.5,420,6800,.5),s['t0']-.25,.34,0,.1)
    if c=='flash': put(X,whoosh(.9,300,8200,.55),s['t0']-.5,.32,0,.3); put(X,boom(1.2,140,50),s['t0'],.35)
    if c=='orange': put(X,whoosh(1.0,250,5200,.5),s['t0']-.45,.36,0,.2)
for i in range(9): put(X,pop(420+i*55),R0+.25+i*.055+.12,.085,(-1)**i*.5,.15)
# scan
s0=t0('scan'); put(X,whoosh(.7,300,4200,.6,9),s0+.05,.22); a=w('scan',2); q=tt(a+.95-s0-.85); put(X,nz(np.sin(2*np.pi*np.cumsum(620+260*np.sin(2*np.pi*q/(q[-1]/2)))/SR)+.4*bp(noise(len(q)/SR),2000,5000))*np.minimum(1,q/.1)*np.minimum(1,(q[-1]-q)/.1),s0+.85,.045,0,.3)
for i in range(12): put(X,tick(1500+i*120),w('scan',2)+i*(w('scan',3)+.5-w('scan',2))/12,.1,.1,.1)
put(X,bell(86,1.),w('scan',3)+.5,.1,0,.5); c0=w('scan',5)-.22; put(X,whoosh(.7,300,5200,.5,8),c0-.1,.24)
for i in range(3): put(X,pop(620-i*110),c0+.32+i*.27,.24,.4-i*.4,.2); put(M,bell((81,77,74)[i],1.1),c0+.34+i*.27,.07,.4-i*.4,.5)
# docs: the wheel
s0=t0('docs'); h=w('docs',3)-.1
for i in range(17): u=1-(1-(i+.5)/17)**.45; put(X,tick(1700),s0+u*(h-s0),.2+.006*i,0,.1); put(X,thud(210,.08,.8),s0+u*(h-s0),.1)
put(X,whoosh(.55,400,4600,.5),h-.05,.22); put(X,pop(560),h+.5,.16); bk=w('docs',5)-.05; put(X,pop(430),bk-.42,.16,.3); put(X,whoosh(.35,800,5200,.5),bk,.2); [put(X,bell(n,1.3),bk+.36+i*.08,.13,0,.5) for i,n in enumerate((74,81,86))]
# stamp
s0=t0('stamp')
for i in range(3): put(X,whoosh(.4,900,5200,.5),s0+i*.16,.13,(.5,-.5,0)[i]); put(X,paper(.2),s0+.35+i*.16,.14,(.4,-.4,0)[i])
for j in(w('stamp',3)+.02,w('stamp',3)+.62): put(X,whoosh(.28,300,2600,.9),j-.26,.2); put(X,thud(58,.5,1.),j,.95,0,.35); put(X,boom(.8,130,44),j,.42); put(X,tick(900),j,.25)
# ride
s0=t0('ride'); d=end('ride')-s0; put(X,whoosh(.5,300,4200,.6),s0+.3,.3,.3); put(X,pop(330),s0+.43,.2,.2)
q=tt(d-1.45); v=np.clip((q-.3)/.5,0,1)*(1-.55*np.clip((q-(q[-1]-.6))/.6,0,1)); f=62+118*v+9*np.sin(2*np.pi*1.6*q)*v; ph=np.cumsum(f)/SR; e=nz(lp(bp(np.sign(np.sin(2*np.pi*ph))+.7*np.sign(np.sin(2*np.pi*ph*1.5)),90,1500),1300)); put(X,e*np.minimum(1,q/.3)*np.minimum(1,(q[-1]-q)/.18)*(.5+.5*v),s0+.1,.13,0,.05)
q=tt(.5); put(X,nz(bp(noise(.5),1900,3400,2)*(.6+.4*np.sin(2*np.pi*88*q)))*np.minimum(1,q/.05)*(1-q/.5)**1.3,s0+d-1.55,.16,0,.2); put(X,thud(110,.2,.5),s0+1.15,.3); put(X,bell(83,1.),s0+d-.95,.16,-.2,.4); put(X,bell(79,1.3),s0+d-.68,.16,-.2,.4)
# chart
s0=t0('chart'); E1=w('chart',4)-.35
for i,n in enumerate((86,84,81,77,79,74,81)): put(X,bell(n,.8),s0+.25+i*(E1-s0)/6.2,.09,.5-i*.16,.4)
put(X,whoosh(E1-s0+.3,180,1900,.8,7),s0,.17); put(X,whoosh(.9,300,5200,.45),E1-.1,.26); put(X,pop(500),E1+.45,.18,.3); put(X,pop(440),E1+.6,.18,-.3)
# chat, and the one answer to an emergency
s0=t0('chat'); put(X,pop(520),w('chat',0)+.02,.28,.2,.15); put(X,pop(390,1.6),w('chat',2)-.02,.28,-.3,.15); R=w('chat',6)-.1; E=end('chat'); put(X,whoosh(.5,300,7000,.8),R-.38,.34); put(X,boom(1.6),R,.75,0,.3)
q=tt(E-R); f=np.where((q/(B)).astype(int)%2==0,740.,587.); f=lfilter([.004],[1,-.996],f-650)+650; put(X,nz(lp(np.sign(np.sin(2*np.pi*np.cumsum(f)/SR))+.5*np.sin(2*np.pi*np.cumsum(f)/SR),2300))*np.minimum(1,q/.05)*np.minimum(1,(q[-1]-q)/.25),R+.02,.085,0,.35)
for i in range(3): put(X,thud(64,.5,1.),R+i*.14+.23,.8,(-.35,0,.35)[i],.3)
k=0; t=s0+np.ceil((R+.5-s0)/B)*B
while t<E-.1: put(M,kick(),t,.5); put(M,strings((50,53,57),.2,.005,.12,2600),t,.1,0,.2); t+=B; k+=1
# family, five more, and the team: the tune goes up
f0=t0('family'); m0=t0('more'); c0=t0('team'); e0=t0('tetra'); groove(f0,e0-.02,1.,2)
for i in range(4): put(X,thud(120-i*8,.25,.6),f0+.15+i*.16+.2,.36,(.3,-.3,.6,-.6)[i],.15); put(X,pop(500+i*70),w('family',1)+i*.13+.05,.12,(.3,-.3,.6,-.6)[i],.1)
put(X,whoosh(1.5,250,3800,.25,4),f0,.2); put(X,whoosh(.9,500,5200,.5),w('family',4)-.7,.18)
at=[m0]+[w('more',k)-.07 for k in(2,3,4,5)]
for j,a in enumerate(at): put(X,whoosh(.4,450,7200,.6),a-.2,.28) if j else None; put(X,thud(95,.3,.8),a+.15,.5,0,.2)
q=tt(.85); put(X,nz(sum(np.sin(2*np.pi*f*q) for f in(2093,2637,3950))*(np.sin(2*np.pi*15*q)>-.2))*np.minimum(1,q/.01)*np.exp(-q*1.6),at[0]+.28,.1,0,.3)
for i in range(3): put(X,paper(.25),at[1]+.22+i*.14,.2,(.5,-.5,.2)[i],.1)
put(X,thud(140,.2,1.),at[2]-.28,.45,0,.15); put(X,whoosh(at[3]-at[2]-.5,350,3600,.5,6),at[2]+.3,.22,0,.1); put(X,pop(470),at[3]-.28,.2,-.4)
for i,n in enumerate((74,77,81,84,86)): put(X,bell(n,1.),at[3]+.14+i*.1,.16,.6-i*.3,.5)
for i,n in enumerate(((62,65,69),(65,69,74),(69,74,77))): put(M,strings(n,(.2,.2,1.1)[i],.006,.1,4200),at[4]+(.02,.27,.52)[i],.17,0,.35)
shimmer(at[4]+.1,.06,86,12,.06)
put(X,whoosh(.95,280,4200,.35,5),c0,.24); put(X,thud(110,.25,.6),c0+.42,.34,.5,.15); put(X,thud(120,.25,.6),c0+.58,.34,-.5,.15); put(X,whoosh(.5,500,5600,.5),w('team',1)+.25,.24)
for i in range(3): put(X,pop(430+i*90),w('team',2+i)-.02,.26,.5-i*.5,.2); put(X,bell((77,81,86)[i],.9),w('team',2+i)+.05,.08,.5-i*.5,.4)
# tetra: clean and light
t=e0; k=0; e1=t0('home')
while t<e1-.05:
    bs,ch=CH[(0,2,1,3)[k%4]]; d=min(4*B,e1-t); put(M,strings(ch,d+.25,.35,.25,1900),t,.12,0,.4); put(M,bass(bs,d*.9),t,.2)
    for q in range(8):
        if t+q*.5*B<e1-.05: put(M,bell(ch[(0,1,2,1,2,0,1,2)[q]]+12,1.1),t+q*.5*B,.055,(-1)**q*.4,.6); put(M,riq(q%2),t+q*.5*B,.05,-.3)
    for q in(0,2):
        if t+q*B<e1-.05: put(M,kick(),t+q*B,.3)
    for q in(1,3):
        if t+q*B<e1-.05: put(M,clap(),t+q*B,.07,0,.4)
    t+=4*B; k+=1
m=int(SR*1.5); put(X,whoosh(1.5,280,4600,.2,np.linspace(9,2,m)),e0+.05,.28,.35); put(X,whoosh(1.5,280,4600,.25,np.linspace(8,2,m)),e0+.2,.24,-.35); put(X,thud(85,.35,.5),w('tetra',1)+.02,.34,.4,.2); ms=w('tetra',3); q=tt(.5); put(X,nz(hp(noise(.5),3200))*np.minimum(1,q/.015)*(1-q/.5)**1.4,ms,.15,-.2,.2); bx=w('tetra',4)-.15
put(X,whoosh(.45,260,2600,.7),bx-.05,.26,-.4); put(X,thud(90,.3,.8),bx+.3,.35); put(X,thud(150,.2,.8),bx+.82,.3,.2); put(X,thud(140,.2,.8),bx+.97,.3,-.2); put(X,thud(100,.3,1.),bx+1.25,.5,0,.15); q=tt(.3); put(X,nz(bp(noise(.3),1400,5200)*(np.sin(2*np.pi*190*q)>0))*np.minimum(1,q/.02),bx+1.17,.11); put(X,whoosh(.6,300,5200,.85),e1-.55,.28)
# home: warm and slow
t=e1; k=0; e2=t0('end')
for bar,(bs,ch,mel) in enumerate(((41,(60,65,69),((0,77),(1,76),(2,72),(3,69))),(34,(58,62,65),((0,74),(1,72),(2,70),(3,69))),(36,(60,64,67),((0,67),(1,69),(2,72))))):
    a=e1+bar*4*B; d=min(4*B,e2-a)
    if d<=0: break
    put(M,strings(ch,d+.5,.4,.5,1500),a,.13,0,.5); put(M,bass(bs,d*.95),a,.2)
    for q,n in mel:
        if a+q*B<e2-.1: put(M,oud(n,1.9,.4),a+q*B,.26,-.1,.5)
    for q in range(4):
        if a+(q+.5)*B<e2-.1: put(M,pizz(ch[q%3]+12),a+(q+.5)*B,.12,.3,.4)
        if a+q*B<e2-.1: put(M,riq(1),a+q*B,.035,-.3)
for i in range(3): put(X,pop(560-i*80),w('home',3)-.1+i*.22,.17,.35-i*.35,.2)
# end: the name
m=int(SR*1.75); put(X,whoosh(1.75,220,3600,.62,np.linspace(5,13,m)),e2-.1,.5,0,.2); put(X,lp(whoosh(1.7,90,900,.6),900),e2-.05,.3,0,.1); F1=w('end',0); m=int(SR*(DUR-F1+.2)); q=np.arange(m)/SR; put(X,whoosh(m/SR,300,1500,.12,np.full(m,6.5/np.pi))*np.exp(-q*.12),F1-.2,.055,.4,.3)
for i in range(14): put(X,tick(1300+i*60),e2+.75+i*.05,.1,(-1)**i*.5,.1)
for b in range(3): put(M,doum() if b!=1 else tek(),e2+b*B,.35,0,.1)
put(X,riser(1.1),e2+.25,.14); La=e2+1.4
put(X,boom(2.2,130,38),La,.6,0,.3); shimmer(La+.02,.08,86,14,.055); put(M,strings((50,57,62,65,69,74),2.4,.01,1.6,3300),La,.17,0,.4)
g0=e2+3*B; groove(g0,g0+8*B,.72,2,0); Z=g0+8*B
for i,n in enumerate((38,50,57,62,65,69,74,81)): put(M,oud(n,4.5,.5),Z+i*.03,.17,(n-60)/40,.6)
put(M,strings((50,57,62,65,69),DUR-Z,.3,2.6,2200),Z,.12,0,.5); put(M,bass(38,3.2),Z,.26); put(M,kick(),Z,.5); shimmer(Z+.1,.05,86,10,.09)
for k,y in enumerate(('بدعم',)): put(X,pop(480),T['lines'][-1]['show1']+.2,.1,0,.3)
# ---------- the room, the voice, the level
q=tt(1.7); R2=[]
for ch in range(2): ir=bp(rng.normal(size=len(q))*np.exp(-q*4.2),220,5600,1); ir[:int(.012*SR)]*=.2; ir/=np.sqrt((ir**2).sum()); R2.append(fftconvolve(W[ch],ir)[:N])
room=np.stack(R2)*.55; V=np.zeros((2,N)); dk=np.zeros(N); voice=0
def rd(p): r=subprocess.run(['ffmpeg','-loglevel','error','-i',p,'-f','f32le','-ac','2','-ar',str(SR),'-'],capture_output=True).stdout; return np.frombuffer(r,'<f4').reshape(-1,2).T.astype(float).copy()
for l in T['lines']:
    p=F+f"mix/{l['id']}.wav"
    if os.path.exists(p): v=rd(p); i=int(l['t0']*SR); n=min(v.shape[1],N-i); V[:,i:i+n]+=v[:,:n]; dk[max(0,i-int(.12*SR)):i+n]=1; voice+=1
k=int(.13*SR); c=np.cumsum(np.pad(dk,(k,k),'edge')); dk=((c[2*k:]-c[:-2*k])/(2*k))[:N]; M*=1-.62*dk; X*=1-.45*dk; room*=1-.5*dk
tq=np.arange(N)/SR; ride_=np.interp(tq,[0,L0-.06,L0-.02,e0-.1,e0+.1,e2-.1,e2+1.3,DUR],[1.95,1.95,1.,1.,1.5,1.5,1.1,1.15]); mix=(M*.9+X*.85+room)*ride_
lo=np.stack([lp(c,130,1) for c in mix]); hi_=np.stack([hp(c,2200,1) for c in mix]); y=hp(mix-.5*lo+.28*hi_,38)+V*1.5; y=np.tanh(y*.95)/.95; n=int(DUR*SR); y=y[:,:n]; g=int(SR*1.4); y[:,-g:]*=np.linspace(1,0,g)**1.3
def wr(p,y): f=wave.open(p,'wb'); f.setnchannels(2); f.setsampwidth(2); f.setframerate(SR); f.writeframes((np.clip(y,-1,1).T*32767).astype('<i2').tobytes()); f.close()
wr(F+'premix.wav',y/np.abs(y).max()*.9); r=subprocess.run(['ffmpeg','-hide_banner','-y','-i',F+'premix.wav','-af','loudnorm=I=-14.5:TP=-1.2:LRA=11:print_format=json','-f','null','-'],capture_output=True,text=True).stderr; j=json.loads(r[r.rindex('{'):r.rindex('}')+1]); gain=-14.5-float(j['input_i'])
subprocess.run(['ffmpeg','-hide_banner','-loglevel','error','-y','-i',F+'premix.wav','-af',f'volume={gain:.2f}dB,alimiter=limit=0.8:attack=3:release=60:level=false','-ar',str(SR),F+'sound.wav'])
r=subprocess.run(['ffmpeg','-hide_banner','-i',F+'sound.wav','-af','ebur128=peak=true:framelog=quiet','-f','null','-'],capture_output=True,text=True).stderr; bands=[(40,125),(125,250),(250,500),(500,1000),(1000,2000),(2000,4000),(4000,8000),(8000,16000)]; seg=y[0,int(30*SR):int(50*SR)]; print('bands',[round(20*np.log10(np.sqrt((bp(seg,a,b)**2).mean())+1e-9),1) for a,b in bands]); print('voices',voice,'| loudness',re.findall(r'I:\s+(-?[\d.]+) LUFS',r)[-1],'| range',re.findall(r'LRA:\s+([\d.]+)',r)[-1],'| peak',re.findall(r'Peak:\s+(-?[\d.]+)',r)[-1],'| length',round(DUR,2),'| before',j['input_i'],j['input_tp'])
