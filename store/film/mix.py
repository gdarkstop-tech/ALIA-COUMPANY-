"""mix.py lines : cleans every spoken line into mix/<id>.wav   |   mix.py film : voice + bed + presses on the timeline → sound.wav"""
import sys,os,re,json,subprocess,wave,numpy as np; from concurrent.futures import ThreadPoolExecutor
F=os.path.dirname(os.path.abspath(__file__))+'/'; sys.path.insert(0,F); from lines import L; SR=48000
ff=lambda *a: subprocess.run(['ffmpeg','-hide_banner','-y',*a],capture_output=True,text=True)
def lufs(p): return float(re.findall(r'I:\s+(-?[\d.]+) LUFS',ff('-i',p,'-af','ebur128=framelog=quiet','-f','null','-').stderr)[-1])
def rd(p):
    r=subprocess.run(['ffmpeg','-loglevel','error','-i',p,'-f','f32le','-ac','2','-ar',str(SR),'-'],capture_output=True).stdout; return np.frombuffer(r,'<f4').reshape(-1,2).T.astype(float).copy()
def wr(p,y):
    w=wave.open(p,'wb'); w.setnchannels(2); w.setsampwidth(2); w.setframerate(SR); w.writeframes((np.clip(y,-1,1).T*32767).astype('<i2').tobytes()); w.close()
if sys.argv[1]=='lines':
    os.makedirs(F+'mix',exist_ok=True)
    def one(i):
        a=F+f'voice/{i}.wav'; t=F+f'mix/{i}.t.wav'; o=F+f'mix/{i}.wav'
        if not os.path.exists(a) or (os.path.exists(o) and os.path.getmtime(o)>os.path.getmtime(a)): return
        cut='silenceremove=start_periods=1:start_threshold=-44dB:start_silence=0.03'
        ff('-i',a,'-af',f'{cut},areverse,{cut.replace("0.03","0.10")},areverse,highpass=f=75,equalizer=f=250:t=q:w=1:g=-1.5,equalizer=f=3200:t=q:w=1:g=1.8,acompressor=threshold=-22dB:ratio=2.4:attack=8:release=140,afade=t=in:d=0.012','-ar',str(SR),t)
        ff('-i',t,'-af',f'volume={-17-lufs(t):.2f}dB,alimiter=limit=0.8:level=false','-ar',str(SR),o); return i,round(lufs(o),1)
    print([x for x in ThreadPoolExecutor(3).map(one,[l[0] for l in L]) if x])
else:
    T=json.loads(open(F+'www/timeline.js').read()[10:]); N=int(T['dur']*SR); V=np.zeros((2,N)); D=np.zeros(N)
    for l in T['lines']:
        p=F+f"mix/{l['id']}.wav"
        if not os.path.exists(p): print('no voice yet for',l['id']); continue
        v=rd(p); i=int(l['t0']*SR); n=min(v.shape[1],N-i); V[:,i:i+n]+=v[:,:n]; D[max(0,i-int(.25*SR)):i+n]=1
    k=int(.35*SR); c=np.cumsum(np.pad(D,(k,k),'edge')); D=((c[2*k:]-c[:-2*k])/(2*k))[:N]   # an easy way down and up
    bed=rd(F+'bed.wav')[:,:N]; bed=np.pad(bed,((0,0),(0,N-bed.shape[1]))); g=10**((-25.5-lufs(F+'bed.wav'))/20); bed*=g*(1-D*.52)
    X=np.zeros((2,N)); rng=np.random.default_rng(3); m=int(.05*SR); tt=np.arange(m)/SR; tick=(np.sin(2*np.pi*1150*tt)*np.exp(-tt*150)+.35*np.sin(2*np.pi*2300*tt)*np.exp(-tt*230))*np.minimum(1,tt/.0008)
    for l in T['lines']:
        for s in l['segs']:
            for q in T['shots'][s['shot']]['marks']:
                if q['kind']=='tap' and s['from']<=q['t']<=s['to']:
                    i=int((s['t0']+(q['t']-s['from'])/s['speed'])*SR); n=min(m,N-i); X[:,i:i+n]+=tick[:n]*.045
    wr(F+'premix.wav',V+bed+X); r=ff('-i',F+'premix.wav','-af','loudnorm=I=-15.5:TP=-1.5:LRA=11:print_format=json','-f','null','-').stderr; j=json.loads(r[r.rindex('{'):r.rindex('}')+1])
    ff('-i',F+'premix.wav','-af',f"loudnorm=I=-15.5:TP=-1.5:LRA=11:measured_I={j['input_i']}:measured_TP={j['input_tp']}:measured_LRA={j['input_lra']}:measured_thresh={j['input_thresh']}:offset={j['target_offset']}:linear=true",'-ar',str(SR),F+'sound.wav'); print('sound',round(T['dur'],1),'s',lufs(F+'sound.wav'),'LUFS')
