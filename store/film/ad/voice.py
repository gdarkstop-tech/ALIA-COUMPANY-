"""voice.py : the narrator, from Gemini's speech (an AI voice; the closing card says so).
  voice.py cut <file> [file…]   one long reading of the whole script, in order → a clean mix/<id>.wav for every line, and words.json (when each word is said)
  voice.py make <Voice> [id…]   asks Gemini for every line (the key is added by the network, never here) → raw/all-<Voice>.wav, then the same cutting
  voice.py text                 the whole script, ready to paste"""
import base64,difflib,json,os,re,subprocess,sys,urllib.request,wave,numpy as np
F=os.path.dirname(os.path.abspath(__file__))+'/'; SR=48000; STYLE='Egyptian Arabic, Cairo accent. Energetic, upbeat advert voice. Fast, but every word is clear. Warm and smiling.'
SCRIPT=json.load(open(os.environ.get('SAY',F+'say.json'),encoding='utf8')); OUT=os.environ.get('MIX',F+'mix/')
norm=lambda s: re.sub('[^ء-ي ]','',re.sub('[ًٌٍَُِّْـ]','',s)).translate(str.maketrans('أإآىةؤئ','اااي'+'هوي')).split()
def read(p): return np.frombuffer(subprocess.run(['ffmpeg','-loglevel','error','-i',p,'-f','f32le','-ac','1','-ar',str(SR),'-'],capture_output=True,check=True).stdout,'<f4').astype(float)
def write(p,y): f=wave.open(p,'wb'); f.setnchannels(1); f.setsampwidth(2); f.setframerate(SR); f.writeframes((np.clip(y,-1,1)*32767).astype('<i2').tobytes()); f.close()
def gemini(voice,text,out):
    body={'model':os.environ.get('MODEL','gemini-3.8-flash-tts'),'input':[{'type':'user_input','content':[{'type':'text','text':text,'annotations':[{'type':'speech_metadata','style':STYLE}]}]}],'response_format':{'type':'audio'},'generation_config':{'speech_config':[{'voice':voice}]}}
    r=urllib.request.Request('https://generativelanguage.googleapis.com/v1beta/interactions',json.dumps(body).encode(),{'content-type':'application/json','x-goog-api-key':'added-by-the-network'}); d=json.load(urllib.request.urlopen(r,timeout=280)); au=[c for s in d.get('steps',[]) for c in s.get('content',[]) if c.get('type')=='audio' or str(c.get('mime_type','')).startswith('audio')]
    open(out,'wb').write(base64.b64decode(au[-1]['data'])); return out
def level(x,h=480): n=len(x)//h; return 20*np.log10(np.sqrt((x[:n*h].reshape(n,h)**2).mean(1))+1e-7)   # every 10 ms
def cut(files):
    from faster_whisper import WhisperModel
    x=np.concatenate([np.r_[read(f),np.zeros(SR//2)] for f in files]); x/=np.abs(x).max()+1e-9; tmp=F+'raw/heard.wav'; os.makedirs(F+'raw',exist_ok=True); os.makedirs(OUT,exist_ok=True); write(tmp,x)
    m=WhisperModel('large-v3-turbo',device='cpu',compute_type='int8',cpu_threads=4,download_root=os.environ.get('WHISPER')); seg,_=m.transcribe(tmp,language='ar',beam_size=5,word_timestamps=True,condition_on_previous_text=False,initial_prompt=' '.join(t for _,t in SCRIPT)[:400])
    H=[(w2,w.start,w.end) for s in seg for w in s.words for w2 in norm(w.word)[:1]]; W=[(w,i,j) for i,(_,t) in enumerate(SCRIPT) for j,w in enumerate(norm(t))]; n,k=len(W),len(H)
    sim=np.array([[difflib.SequenceMatcher(None,a[0],b[0]).ratio() for b in H] for a in W]); D=np.zeros((n+1,k+1)); B=np.zeros((n+1,k+1),int)
    for i in range(1,n+1):
        for j in range(1,k+1): c=(D[i-1,j-1]+(sim[i-1,j-1]-.35)*2,D[i-1,j]-.1,D[i,j-1]-.1); B[i,j]=int(np.argmax(c)); D[i,j]=max(c)
    hit={}; i,j=n,k
    while i and j:
        if B[i,j]==0:
            if sim[i-1,j-1]>.45: hit[i-1]=j-1
            i-=1; j-=1
        elif B[i,j]==1: i-=1
        else: j-=1
    L=level(x); edge=[0]; first={}; last={}; bad=[]
    for q,(a,(_,l,_)) in enumerate(zip(range(n),W)):
        if a in hit: first.setdefault(l,H[hit[a]][1]); last[l]=H[hit[a]][2]
    for l in range(len(SCRIPT)):
        got=sum(1 for a in hit if W[a][1]==l); tot=sum(1 for w in W if w[1]==l)
        if l not in first or got/tot<.5: bad.append((SCRIPT[l][0],f'{got}/{tot}'))
    for l in range(1,len(SCRIPT)):   # between two lines: the middle of the longest quiet stretch near the change
        a=last.get(l-1,first.get(l,edge[-1]/100)-1); b=first.get(l,a+1); lo=max(edge[-1]+5,int((a-.35)*100)); hi=max(lo+6,int((b+.25)*100)); z=L[lo:hi]; qz=z<max(np.percentile(L,8)+9,-52); best=(0,int(np.argmin(z)))
        c=0
        for p,v in enumerate(np.r_[qz,False]):
            if v: c+=1
            else:
                if c>best[0]: best=(c,p-c//2)
                c=0
        edge.append(lo+best[1])
    edge.append(len(L)); words={}; rep=[]
    for l,(id,t) in enumerate(SCRIPT):
        a,b=edge[l],edge[l+1]; on=np.where(L[a:b]>-42)[0]; s=max(0,(a+on[0])/100-.03); e=(a+on[-1]+1)/100+.1; raw=f'{F}raw/{id}.wav'; y=x[int(s*SR):int(e*SR)].copy(); f=int(.012*SR); y[:f]*=np.linspace(0,1,f); y[-f*3:]*=np.linspace(1,0,f*3); write(raw,y)
        I=lambda p: float(re.findall(r'I:\s+(-?[\d.]+) LUFS',subprocess.run(['ffmpeg','-hide_banner','-i',p,'-af','apad=whole_dur=1,ebur128=framelog=quiet','-f','null','-'],capture_output=True,text=True).stderr)[-1])
        t1=f'{F}raw/{id}.t.wav'; ff=lambda i,af,o: subprocess.run(['ffmpeg','-loglevel','error','-y','-i',i,'-af',af,'-ar',str(SR),o],check=True); ff(raw,'highpass=f=75,equalizer=f=240:t=q:w=1:g=-1.5,equalizer=f=3400:t=q:w=1:g=2,acompressor=threshold=-22dB:ratio=2.6:attack=6:release=120',t1); ff(t1,f'volume={-16-I(t1):.2f}dB,alimiter=limit=0.84:level=false',OUT+id+'.wav')
        words[id]=[round(max(0,H[hit[a]][1]-s),3) if a in hit else None for a,w in enumerate(W) if w[1]==l]; rep.append((id,round(s,2),round(e-s,2)))
    json.dump(words,open(F+'said.json','w')); print('heard',k,'of',n,'| matched',len(hit),'| look again at',bad or 'nothing'); print(' '.join(f'{i}@{s}+{d}' for i,s,d in rep)); return rep
if __name__=='__main__':
    c=sys.argv[1]
    if c=='text': print('\n\n'.join(t for _,t in SCRIPT))
    elif c=='cut': cut(sys.argv[2:])
    elif c=='make':
        from concurrent.futures import ThreadPoolExecutor
        os.makedirs(F+'raw',exist_ok=True); v=sys.argv[2]; text=' <long pause>\n\n'.join(t for _,t in SCRIPT); print(gemini(v,text,F+f'raw/all-{v}.wav')); cut([F+f'raw/all-{v}.wav'])
