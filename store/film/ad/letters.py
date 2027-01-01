"""letters.py : the 3D words of the ad, shaped as Arabic should be and joined into clean outlines → www/letters.js"""
import os; HERE=os.path.dirname(os.path.abspath(__file__))+'/'
import uharfbuzz as hb, json, pathops
from fontTools.ttLib import TTFont
from fontTools.pens.svgPathPen import SVGPathPen
F=HERE+'www/Alyamama_700Bold.ttf'; W=['سلالم','مواصلات','طوابير','يوم','أسبوع','شهر','؟','١٢٣','آه!','✓','بيخف','بيكبر','سم²']+list('٠١٢٣٤٥٦٧٨٩')+['٫','/','غيّر لي','جرح صغير','تذكير بالدوا','ملفك الطبي','شارك دكتورك','قيّم زيارتك','إنجازاتك']
tt=TTFont(F); gs=tt.getGlyphSet(); order=tt.getGlyphOrder(); face=hb.Face(open(F,'rb').read()); font=hb.Font(face); out={}
for w in W:
    b=hb.Buffer(); b.add_str(w); b.guess_segment_properties(); hb.shape(font,b); p=pathops.Path(); x=0; miss=False
    for i,o in zip(b.glyph_infos,b.glyph_positions):
        if i.codepoint==0: miss=True
        q=pathops.Path(); gs[order[i.codepoint]].draw(q.getPen(glyphSet=gs)); 
        pen=p.getPen(); from fontTools.pens.transformPen import TransformPen; q.draw(TransformPen(pen,(1,0,0,1,x+o.x_offset,o.y_offset))); x+=o.x_advance
    if miss: print('no glyph for',w); continue
    p.simplify(fix_winding=True); s=SVGPathPen(gs); p.draw(s); out[w]={'a':x,'d':s.getCommands(),'b':list(p.bounds)}
open(HERE+'www/letters.js','w').write('export const LETTERS='+json.dumps(out,ensure_ascii=False)); print({k:(v['a'],len(v['d'])) for k,v in out.items()})
