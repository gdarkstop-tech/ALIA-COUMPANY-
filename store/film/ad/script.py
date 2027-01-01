"""script.py : the story, its words and their times → www/timeline.js. With mix/<id>.wav (voice.py) the times come from the voice, each written word at the moment it is said (said.json); without, from an estimate."""
import json, os, re, subprocess, sys; F=os.path.dirname(os.path.abspath(__file__))+'/'
BPM=112; BEAT=60/BPM
# shot, cut into it, silence before the voice, after it, [line id, what the voice reads, the words as written: * marks the ones on gauze, q = written in the picture itself]
S=[
 ('hit',None,0.55,1.15,('a1','الحكاية بدأت بجرح صغير.','الحكاية|بدأت|*بجرح صغير')),
 ('wrap',None,0.15,0.35,('a2','عمّ محمود لَفّ عليه شاش، وقال: بكرة يِخِفّ!','عم محمود|لفّ|عليه|*شاش،|وقال:|*بكرة يخف!')),
 ('days','whip',0.3,0.45,('a3','عَدّى يوم... وأسبوع... وشهر.','عدّى|يوم،|وأسبوع،|*وشهر.')),
 ('gags','whip',0.15,0.35,('a4','سلالم، ومواصلات، وطوابير.','q سلالم،|ومواصلات،|وطوابير.')),
 ('ask','dark',0.5,0.9,('a5','ولسه مش عارف... الجرح بيخِفّ؟ ولّا بيكبر؟','ولسه|مش عارف:|الجرح|بيخف؟|ولا|*بيكبر؟')),
 ('drop',None,2.75,0.9,('b1','عشان كده، عملنا: غَيَّر لي!','عشان كده،|عملنا|*غيّر لي!')),
 ('ring','zoom',0.25,0.4,('c1','تطبيق واحد، فيه كل اللي جرحك محتاجه.','تطبيق|واحد،|فيه|*كل اللي جرحك محتاجه.')),
 ('scan','whip',0.35,0.9,('c2','صوّر الجرح، يِحسِب مساحته، ويِوَرّيك الفرق يوم بيوم.','صوّر|الجرح،|يحسب|*مساحته،|ويوريك|*الفرق|يوم بيوم.')),
 ('docs','whip',0.3,0.6,('c3','عايز دكتور؟ اختار اللي يناسبك، واحجِز.','عايز|دكتور؟|اختار|اللي|يناسبك،|*واحجز.')),
 ('stamp','whipUp',0.3,0.5,('c4','وكل دكتور وممرض، راجِعنا أوراقه الأول.','وكل|دكتور|وممرض،|*راجعنا أوراقه|الأول.')),
 ('ride','whip',0.5,1.3,('c5','مش قادر تنزل؟ الممرض يِجيلك لحد البيت.','مش قادر|تنزل؟|*الممرض|يجيلك|*لحد البيت.')),
 ('chart','whip',0.35,0.6,('c6','ضغطك وسُكَّرك، قدامك في رسم واضح.','ضغطك|وسكرك،|قدامك|في|*رسم واضح.')),
 ('chat','whip',0.3,0.5,('c7','عندك سؤال؟ المساعد الذكي يرد عليك. ولو طوارئ، يقول لك: اتصل بالإسعاف فورًا.','عندك|سؤال؟|*المساعد الذكي|يرد|عليك.|ولو|*طوارئ،|يقول لك:|اتصل|بالإسعاف|فورًا.')),
 ('family','whip',0.3,0.5,('c8','وأهلك كلهم معاك، في نفس الحساب.','وأهلك|كلهم|معاك،|في|*نفس الحساب.')),
 ('more','whip',0.15,0.35,('c9','وكمان: يفَكَّرك بالدوا، ويِحفَظ تحاليلك، وتشارِكها مع دكتورك، وتقَيِّم زيارتك، وتِجَمَّع إنجازاتك.','q وكمان:|يفكرك بالدوا،|ويحفظ تحاليلك،|وتشاركها مع دكتورك،|وتقيّم زيارتك،|وتجمع إنجازاتك.')),
 ('team','zoom',0.3,0.6,('c10','ولو إنت دكتور أو ممرض؟ مواعيدك، ومَرضاك، وأرباحك، كلها قدامك.','ولو إنت|*دكتور أو ممرض؟|مواعيدك،|ومرضاك،|وأرباحك،|كلها قدامك.')),
 ('tetra','flash',0.5,0.9,('d1','وبدعم من تِتراسول: الجِل والسبراي، يوصلوا لحد بابك.','وبدعم من|*TetraSol:|الجل|والسبراي،|يوصلوا|*لحد بابك.')),
 ('home','whip',0.5,0.8,('e1','وعمّ محمود؟ بقى عارف جرحه ماشي إزاي، وهو قاعد في بيته.','وعم محمود؟|بقى|عارف|*جرحه ماشي إزاي،|وهو قاعد|*في بيته.')),
 ('end','orange',1.5,5.6,('f1','غَيَّر لي. جرحك متابَع، وإنت مطمّن.','*غيّر لي.|جرحك متابَع،|وإنت|*مطمّن.')),
]
def dur(i,say):
    p=F+f'mix/{i}.wav'
    if os.path.exists(p): return float(subprocess.run(['ffprobe','-v','error','-show_entries','format=duration','-of','csv=p=0',p],capture_output=True,text=True).stdout)
    return 0.25+sum({'،':.22,'.':.25,':':.25,'؟':.35,'!':.2}.get(c,.068) for c in re.sub('[\u064b-\u0652]|\\.\\.(?=\\.)','',say))
AL=json.load(open(F+'said.json')) if os.path.exists(F+'said.json') else {}
count=lambda x: len(re.sub('[^ء-ي ]','',re.sub('[\u064b-\u0652]','',x)).split()) or 1
shots=[]; lines=[]; t=0.0
for id,cut,a,b,(lid,say,txt) in S:
    q=txt.startswith('q '); tok=[x for x in (txt[2:] if q else txt).split('|')]; d=dur(lid,say); v0=t+a; end=v0+d+b; n=max(4,round((end-t)/BEAT)); n=max(n,-(-(end-t-0.12)//BEAT)); t1=t+n*BEAT
    wt=[len(x.strip('*'))+sum({'،':3,'.':3,':':3,'؟':5,'!':3}.get(c,0) for c in x) for x in tok]; s=0; W=[]
    for x,k in zip(tok,wt): W.append({'s':x.strip('*'),'t':round(v0+d*s/sum(wt),3),**({'key':1} if x[0]=='*' else {})}); s+=k
    k=0
    for i,x in enumerate(tok):   # a written piece appears when its first word is said
        a_=AL.get(lid,[])[k:k+1]; k+=count(x)
        if a_ and a_[0] is not None: W[i]['t']=round(v0+max(0,a_[0]-.05),3)
    for i in range(1,len(W)): W[i]['t']=max(W[i]['t'],round(W[i-1]['t']+.05,3))
    shots.append({'id':id,'in':cut,'t0':round(t,4),'t1':round(t1,4),'v':[round(a,3),round(a+d,3)],'words':[round(x['t']-t,3) for x in W]}); lines.append({'id':lid,'t0':round(v0,3),'t1':round(v0+d,3),'show0':round(v0-.12,3),'show1':round(v0+d+.55 if id=='end' else min(t1-.02,v0+d+max(b,.5)),3),'words':W,**({'quiet':1} if q else {})}); t=t1
told=all(os.path.exists(F+f'mix/{l[4][0]}.wav') for l in S)   # the closing card then says that the voice is made by AI
json_=json.dumps({'dur':round(t,4),'beat':BEAT,**({'voice':True} if told else {}),'shots':shots,'lines':lines},ensure_ascii=False); open(F+'www/timeline.js','w').write('window.TL='+json_); json.dump([(l[4][0],l[4][1]) for l in S],open(F+'say.json','w'),ensure_ascii=False)
print('length',round(t,1),'s'); print('  '.join(f"{s['id']} {s['t0']:.1f}+{s['t1']-s['t0']:.1f}" for s in shots))
