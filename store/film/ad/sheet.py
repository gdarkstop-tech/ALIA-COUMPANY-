import sys,glob; from PIL import Image
pre,out,cols=sys.argv[1],sys.argv[2],int(sys.argv[3]); f=sorted(glob.glob(pre+'-*.jpg')); im=[Image.open(x) for x in f]; w,h=im[0].size; r=(len(im)+cols-1)//cols; o=Image.new('RGB',(cols*w+(cols-1)*6,r*h+(r-1)*6),'#888')
for i,x in enumerate(im): o.paste(x,((i%cols)*(w+6),(i//cols)*(h+6)))
o.save(out,quality=90); print(o.size)
