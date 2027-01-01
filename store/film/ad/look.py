"""look.py : the sound drawn as a picture (loudness and pitch, with the shots marked) → st/sound.png"""
import os,subprocess,numpy as np,json
from PIL import Image,ImageDraw
F=os.path.dirname(os.path.abspath(__file__))+'/'; os.makedirs(F+'st',exist_ok=True); T=json.loads(open(F+'www/timeline.js').read()[10:])
subprocess.run(['ffmpeg','-loglevel','error','-y','-i',F+'sound.wav','-lavfi','showspectrumpic=s=1900x420:legend=0:scale=log:fscale=log',F+'st/spec.png'])
r=np.frombuffer(subprocess.run(['ffmpeg','-loglevel','error','-i',F+'sound.wav','-f','f32le','-ac','1','-ar','8000','-'],capture_output=True).stdout,'<f4'); n=len(r)//1900; e=np.abs(r[:n*1900]).reshape(1900,n); pk=e.max(1); rm=np.sqrt((e**2).mean(1))
im=Image.new('RGB',(1900,700),'#fff'); im.paste(Image.open(F+'st/spec.png').resize((1900,420)),(0,280)); d=ImageDraw.Draw(im)
for i in range(1900): d.line([(i,130-pk[i]*120),(i,130+pk[i]*120)],fill='#9DB6D3'); d.line([(i,130-rm[i]*120),(i,130+rm[i]*120)],fill='#0A1D3D')
for s in T['shots']: x=s['t0']/T['dur']*1900; d.line([(x,0),(x,700)],fill='#F26A1B'); d.text((x+3,262),s['id'],fill='#B9450A')
im.save(F+'st/sound.png')
