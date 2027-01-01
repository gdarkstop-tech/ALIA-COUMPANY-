"""tl.py: the film's timeline, from the voice files (or an estimate for lines not spoken yet) and the recorded shots → www/timeline.js, and the status-bar colours"""
import json, os, subprocess, sys; from PIL import Image
F=os.path.dirname(os.path.abspath(__file__))+'/'; sys.path[:0]=[F]; from lines import L; from focus import FOCUS
CH=[('0',None,['01a','01b']),('p','تطبيق واحد لجرحك',['02a']),('1','الصفحة الرئيسية',['03a','03b']),('2','ابحث عن دكتور',['04a','04b','05a','05b']),('3','احجز ميعادك',['06a','06b']),('4','ممرض لحد البيت',['07a','07b','07c']),
 ('5','ملفك الصحي',['08a']),('6','سكان الجرح',['09a','09b','09c']),('7','المساعد الصحي',['10a','10b','10c']),('8','المتجر',['11a','11b','11c']),('9','العائلة',['12a']),('10','للدكتور والممرض',['13a','13b']),('end',None,['14a','14b'])]
SHOTS={'02a':[('03a',0,0.5,1.55),('04b',3.25,5.2,1.1),('07a',1.35,3.1,1.2),('09c',1.4,3.45,2.5),('03a',4.25,4.7,0)],'11c':['11cc','11d'],'13b':['13b','13c']}
T={i:(v,s) for i,v,s in L}
def dur(i):
    p=F+f'voice/{i}.wav'
    if os.path.exists(F+f'mix/{i}.wav'): p=F+f'mix/{i}.wav'
    if os.path.exists(p): return float(subprocess.run(['ffprobe','-v','error','-show_entries','format=duration','-of','csv=p=0',p],capture_output=True,text=True).stdout)
    return 0.6+len(T[i][1])*0.098
shots={}; lines=[]; chapters=[]; t=0.0
for n,title,ids in CH:
    c0=t; t+=0.9 if n=='0' else 1.0 if n=='p' else 0.7 if title else 0.8
    for k,i in enumerate(ids):
        d=dur(i); gap=0.45 if k<len(ids)-1 else 0.55; segs=[]; s0=t-(0.5 if k==0 and title else 0.12)
        names=SHOTS.get(i) or ([i] if os.path.exists(F+f'shots/{i}.json') else [])
        total=0; parts=[]
        for x in names:
            x,a,b,h=(x if isinstance(x,tuple) else (x,0,None,None)); j=shots.setdefault(x,json.load(open(F+f'shots/{x}.json'))); b=j['end'] if b is None else b; parts.append((x,a,b,h)); total+=b-a
        need=d+gap+(t-s0)
        if total and i!='02a': need=max(need,total/1.45)   # never faster than 1.45 times what a hand does
        sp=max(0.8,min(1.45,total/need)) if total else 1; u=s0
        for q,(x,a,b,h) in enumerate(parts):
            e=s0+need if q==len(parts)-1 else u+(h or (b-a)/sp); segs.append({'shot':x,'from':a,'to':b,'t0':round(u,3),'t1':round(e,3),'speed':round(sp,3),'focus':[list(z) for z in FOCUS.get(i+'/'+x,[])]}); u=e
        lines.append({'id':i,'t0':round(t,3),'t1':round(t+d,3),'text':T[i][1],'segs':segs,'ch':len(chapters)}); t=s0+need if parts else t+d+gap
    if n=='0': t+=0.15
    if n=='end': t+=4.2
    chapters.append({'n':n,'title':title,'t0':round(c0,3),'t1':round(t,3)})
col={}
for x,j in shots.items():
    last=None; out=[]
    for k,f in enumerate(j['frames']):
        im=Image.open(F+f'shots/{x}/'+f['f']); im.draft('RGB',(195,406)); w,h=im.size; c='#%02x%02x%02x'%im.convert('RGB').getpixel((w//60,1))
        if c!=last: out.append([k,c]); last=c
    col[x]=out
json.dump(None,open(os.devnull,'w'))
open(F+'www/timeline.js','w').write('window.TL='+json.dumps({'dur':round(t,3),'lines':lines,'chapters':chapters,'shots':{x:{'frames':[f['t'] for f in j['frames']],'marks':j['marks'],'end':j['end'],'bar':col[x]} for x,j in shots.items()}},ensure_ascii=False))
print('length',round(t,1),'s;',len(lines),'lines;',sum(os.path.exists(F+f'voice/{i}.wav') for i,_,_ in L),'spoken'); [print(l['id'],l['t0'],l['t1'],[(s['shot'],s['speed'],round(s['t1']-s['t0'],1)) for s in l['segs']]) for l in lines]
