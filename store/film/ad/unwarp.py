"""unwarp.py : the fronts of TetraSol's two packs, turned upright from the company's own pictures (turned and enlarged only), for the turning packs"""
import os; HERE=os.path.dirname(os.path.abspath(__file__))+'/'
import cv2, numpy as np
def up(src,tl,tr,bl,br,out,k=3.0,pad=.06):
    im=cv2.imread(HERE+'packs/'+src)[:,:,:3]; tl,tr,bl,br=map(np.float32,(tl,tr,bl,br)); a=(tl+tr)/2; b=(bl+br)/2; w=np.linalg.norm(tr-tl); h=np.linalg.norm(b-a); W=int(w*(1+2*pad)*k); H=int(h*k)
    M=cv2.getAffineTransform(np.float32([a,tr,b]),np.float32([[W/2,0],[W/2+w*k/2,0],[W/2,H]])); o=cv2.warpAffine(im,M,(W,H),flags=cv2.INTER_LANCZOS4,borderMode=cv2.BORDER_REPLICATE)
    o=cv2.addWeighted(o,1.35,cv2.GaussianBlur(o,(0,0),2.2),-.35,0); cv2.imwrite(HERE+'www/'+out,o,[cv2.IMWRITE_JPEG_QUALITY,95]); print(out,W,H,'width/height',round(w/h,4),'bottom width',round(float(np.linalg.norm(br-bl)/w),3))
up('Gel.png',(152,84),(380,37),(300,548),(448,515),'gel-front.jpg')
up('spray.png',(286,294),(464,256),(372,662),(549,632),'spray-front.jpg')
# the swirl at the size the film needs: enlarged only, with no change of colour (colour is weighted by opacity, so no pale edge appears)
from PIL import Image, ImageFilter
a=np.asarray(Image.open(HERE+'www/loader-swirl.png').convert('RGBA')).astype(float); al=a[...,3:]/255; p=np.dstack([a[...,:3]*al,a[...,3]]).clip(0,255).astype('uint8')
q=np.asarray(Image.merge('RGBA',[c.resize((1152,1152),Image.LANCZOS) for c in Image.fromarray(p).split()])).astype(float); A=np.maximum(q[...,3:],1)/255
Image.fromarray(np.dstack([(q[...,:3]/A).clip(0,255),q[...,3]]).astype('uint8')).filter(ImageFilter.UnsharpMask(4,70,2)).save(HERE+'www/swirl-big.png')
