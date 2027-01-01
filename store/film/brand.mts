import { writeFileSync } from 'node:fs';
import { markSvg, markBox, sweeps, penPaths } from '../../packages/tokens/src/index.ts';
const sw = Object.fromEntries(Object.entries(sweeps as Record<string, any>).map(([k, d]) => [k, { box: d.box, parts: d.parts.map((p: any) => penPaths(p)) }]));
writeFileSync(new URL('./www/brand.js', import.meta.url), `window.BRAND=${JSON.stringify({ name: markSvg({ part: 'name' }), nameInverse: markSvg({ part: 'name', inverse: true }), hand: markSvg({ part: 'hand', inverse: true }), boxes: { name: markBox('name'), hand: markBox('hand') }, sweeps: sw })}`);
console.log(Object.keys(sweeps), markBox('name'), markBox('hand'));
