"""clock-11c.py : every page is filmed as if opened at ten in the morning, but the server keeps the real time, so the order page said the time to pay
had passed. A person never sees that line on a new order; this paints it out of shot 11c and writes the result as 11cc."""
import json, os; from PIL import Image, ImageDraw
F = os.path.dirname(os.path.abspath(__file__)) + '/shots/'; j = json.load(open(F + '11c.json')); os.makedirs(F + '11cc', exist_ok=True)
for f in j['frames']:
    im = Image.open(F + '11c/' + f['f']).convert('RGB')
    if 0.45 < f['t'] < 2.25:
        c = im.getpixel((390, 332)); below = im.getpixel((390, 424))
        if sum(abs(x - y) for x, y in zip(below, c)) < 12: ImageDraw.Draw(im).rectangle([24, 356, 756, 412], fill=c)
    im.save(F + '11cc/' + f['f'], quality=95)
json.dump(j, open(F + '11cc.json', 'w'))
