"""Builds the Dress My Wound | غير لي mark as flat outlines: packages/tokens/src/mark-artwork.ts.

    pip install fonttools skia-pathops
    python3 scripts/brand/build-mark.py

The name غير لي is written in Kufic letters, and its last letter is one strip of gauze: it is wrapped round the lam,
folds at the left, runs back under the name carrying "Dress My Wound" and ends in its roll. The sign is an open hand
that has just been dressed. Gaps between turns of gauze are real holes, so the mark sits on any background without a
background colour, a mask or a clip. Letters come from Reem Kufi (SIL OFL 1.1); everything else is drawn here.
"""
import json
import math
from pathlib import Path

import pathops
from fontTools.pens.basePen import AbstractPen
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen
from fontTools.svgLib.path import parse_path

ROOT = Path(__file__).resolve().parents[2]
SRC = json.loads((ROOT / 'scripts/brand/reem-kufi-outlines.json').read_text())


def P(d, m=None):
    p = pathops.Path()
    pen: AbstractPen = p.getPen(glyphSet=None)
    parse_path(d, TransformPen(pen, m) if m else pen)
    return p


def rot(deg, cx, cy):
    a = math.radians(deg)
    c, s = math.cos(a), math.sin(a)
    return (c, s, -s, c, cx - c * cx + s * cy, cy - s * cx - c * cy)


def U(*ps):
    out = pathops.Path()
    for p in ps:
        out = pathops.op(out, p, pathops.PathOp.UNION, fix_winding=True)
    return out


def minus(a, b):
    return pathops.op(a, b, pathops.PathOp.DIFFERENCE, fix_winding=True)


def both(a, b):
    return pathops.op(a, b, pathops.PathOp.INTERSECTION, fix_winding=True)


def stroke(d, w, cap=pathops.LineCap.ROUND_CAP, join=pathops.LineJoin.MITER_JOIN):
    p = P(d)
    p.stroke(w, cap, join, 6)
    p.convertConicsToQuads(0.1)
    p.simplify(fix_winding=True)
    return p


def rrect(x, y, w, h, r):
    k = r * 0.5523
    return (f'M{x+r} {y}H{x+w-r}C{x+w-r+k} {y} {x+w} {y+r-k} {x+w} {y+r}V{y+h-r}C{x+w} {y+h-r+k} {x+w-r+k} {y+h} {x+w-r} {y+h}'
            f'H{x+r}C{x+r-k} {y+h} {x} {y+h-r+k} {x} {y+h-r}V{y+r}C{x} {y+r-k} {x+r-k} {y} {x+r} {y}Z')


def spiral(cx, cy, r0, r1, turns, start=90, step=30):
    """The edge of a roll seen from its end, as cubic curves (the same curve as spiralPath in geometry.ts)."""
    total = turns * 2 * math.pi
    n = max(1, round(turns * 360 / step))
    at = lambda i: (r0 + (r1 - r0) * i / n, math.radians(start) + total * i / n)
    pt = lambda r, a: (cx + r * math.cos(a), cy + r * math.sin(a))
    dr = (r1 - r0) / total
    dv = lambda r, a: (dr * math.cos(a) - r * math.sin(a), dr * math.sin(a) + r * math.cos(a))
    h = total / n / 3
    out = 'M%f %f' % pt(*at(0))
    for i in range(n):
        (r, a), (q, b) = at(i), at(i + 1)
        (x0, y0), (x1, y1), (u0, v0), (u1, v1) = pt(r, a), pt(q, b), dv(r, a), dv(q, b)
        out += f'C{x0+u0*h} {y0+v0*h} {x1-u1*h} {y1-v1*h} {x1} {y1}'
    return out


def svg(p, digits):
    pen = SVGPathPen(None, ntos=lambda v: ('%.*f' % (digits, v)).rstrip('0').rstrip('.') if digits else str(round(v)))
    p.draw(pen)
    return pen.getCommands()


def name():
    """غير لي in a box of 2026 x 1323."""
    g = SRC['name']
    S, yb, xl, xr, r, shift = 184, 296, 210, 1975, 218, 112
    y0, cy = -162, yb + S - r
    x0, x1 = 724, 880
    gauze = U(P(f'M600 {y0}H{xl+S}L{xl} {y0+S}H600Z'), P(f'M{xl} {yb}H{xr}V{yb+S}H{xl+S}Z'), P(rrect(xr - r, cy - r, 2 * r, 2 * r, r)), P(f'M{xl+S} {y0}H716L660 {S+y0}H{xl}Z'))
    gauze = minus(gauze, stroke(spiral(xr, cy, 26, r - 26 * 1.35, 2.35), 26))
    fold = P(f'M{xl} {y0+S}H{xl+S}V{yb}H{xl}Z')
    ink = P('M620 0V-140H724V-769L880 -803V-23Q880 0 840 0Z')
    for y in (-330, -449):
        d = f'M{x0-13} {y+34}L{x1+13} {y-34}v104L{x0-13} {y+138}Z'
        gap = U(P(d), stroke(d, 17))
        ink, gauze = minus(ink, gap), U(minus(gauze, gap), P(d))
    move = (1, 0, 0, 1, shift, 0)
    ink = U(ink, *[P(g[k], move) for k in ('ain', 'beh', 'reh', 'dots')])
    gauze = U(gauze, P(g['dot'], move))
    s = 0.139
    left = (xl + S * 0.72 + xr - r - 26) / 2 - SRC['latin']['width'] * s / 2
    latin = P(SRC['latin']['d'], (s, 0, 0, s, left, yb + S / 2 + 37))
    return dict(box=[190, -823, 2026, 1323], digits=0, ink=ink, gauze=gauze, fold=fold, latin=latin)


def hand():
    """The dressed hand in a box of 192 x 208. The end of the gauze is not tucked in yet."""
    def finger(x, y1, y2, w, deg):
        return P(rrect(x - w / 2, y1, w, y2 - y1, w / 2), rot(deg, x, 130))
    arm = P('M54 84L160 92V126Q160 152 143 168V202H71V168Q55 152 49 134L52 108Z')
    ink = U(finger(71, 36, 126, 22.5, -8), finger(95, 15, 130, 23, -2.5), finger(119.5, 17, 130, 23, 3), finger(144, 40, 126, 21.5, 10),
            P('M60 100H154.5V128Q154 150 140 163V196H74V166Q60 156 51 142L20 108Q11 97 20 88.5Q30 81 40 90.5L60 112Z'))
    edge = lambda y, deg, x: y + math.tan(math.radians(deg)) * (x - 107)
    top = 111 - 12 - 4.6
    ink = minus(ink, both(arm, P(f'M0 {edge(top,-22,0)}L210 {edge(top,-22,210)}V210H0Z')))
    turns = [P(f'M0 {edge(a-12,p,0)}L210 {edge(a-12,p,210)}V{edge(b-12,q,210)}L0 {edge(b-12,q,0)}Z') for a, p, b, q in ((111, -22, 137, -20), (142, -20, 163, -11), (168, -11, 184, 0), (189, 0, 210, 3))]
    return dict(box=[4, 4, 192, 208], digits=2, ink=ink, gauze=U(*[both(arm, t) for t in turns]), fold=P('M143 179L176 189L169 208L143 199Z'), latin=None)


HEAD = '/**\n * GENERATED by scripts/brand/build-mark.py. Do not edit: change the script and run it again.\n *\n'


def main():
    parts = []
    for key, a in (('name', name()), ('hand', hand())):
        rows = [f"    {k}: '{svg(a[k], a['digits'])}'," for k in ('ink', 'fold', 'gauze', 'latin') if a[k] is not None]
        parts.append(f"  {key}: {{\n    box: {a['box']},\n" + '\n'.join(rows) + '\n  },')
    (ROOT / 'packages/tokens/src/mark-artwork.ts').write_text(
        HEAD + ' * The Dress My Wound | غير لي mark as outlines (y down). Paint order: ink, fold, gauze, latin.\n */\nexport const markArtwork = {\n' + '\n'.join(parts) + '\n} as const;\n')
    for f in ('mark-artwork.ts',):
        print(f, (ROOT / 'packages/tokens/src' / f).stat().st_size, 'bytes')


main()
