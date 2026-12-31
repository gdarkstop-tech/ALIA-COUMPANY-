/**
 * Renders every Dress My Wound | غير لي brand file from the outlines in packages/tokens/src/mark-artwork.ts: app icons
 * (iOS light / dark / tinted, Android adaptive foreground / background / monochrome), the splash picture, favicons,
 * store graphics and high-resolution exports. Each size is drawn from vectors by Chromium, never scaled from a bitmap.
 *
 *   pnpm brand:assets                                  (runs this, then flatten-icon.py)
 *   PW_CHROMIUM_PATH=/path/to/chrome pnpm exec tsx scripts/brand/generate-assets.mts
 *
 * Rules (docs/release/BRAND_IDENTITY.md):
 *   - The app icon is the dressed hand on flat navy, without words, inside each platform's safe circle.
 *   - The name (غير لي with Dress My Wound on its gauze) is never stretched, recoloured or put on orange.
 *   - TetraSol logos are not touched here (scripts/brand/prepare-supplied-assets.py).
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { brandConfig } from '../../packages/tokens/src/brand.ts';
import { markAspect, markBox, markColors, markPaint, markShapes, markSvg } from '../../packages/tokens/src/mark.ts';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const NIGHT = '#0B1628';

const svg = (w: number, h: number, body: string) => `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">${body}</svg>`;
const fill = (s: number, colour: string) => `<rect width="${s}" height="${s}" fill="${colour}"/>`;

const [hx, hy, hw, hh] = markBox('hand');
/** The hand's farthest visible point from its box centre, in its own units (measured in the browser below). */
let reach = Math.hypot(hw / 2, hh / 2);

/** The hand centred on a square of side `s`, no point farther than `radius` × s from the middle. */
function hand(s: number, radius: number, paint: Parameters<typeof markShapes>[1]) {
  const k = (radius * s) / reach;
  const shapes = markShapes('hand', paint).map((p) => `<path d="${p.d}" fill="${p.fill}"/>`).join('');
  return `<g transform="translate(${s / 2} ${s / 2}) scale(${k}) translate(${-(hx + hw / 2)} ${-(hy + hh / 2)})">${shapes}</g>`;
}

/** Square icons: clear of the iOS corner mask. */
const ICON = 0.4;
/** Android adaptive layers are 108 dp with 66 dp kept: 29 dp leaves a margin inside the 33 dp safe circle. */
const SAFE = 29 / 108;

const inverse = markPaint({ inverse: true });
const icon = (s: number, background: string) => svg(s, s, fill(s, background) + hand(s, ICON, inverse));
/** iOS derives the tint from luminance: a white hand, the gauze a step darker. */
const tinted = (s: number) => svg(s, s, fill(s, '#000000') + hand(s, ICON, { ink: '#FFFFFF', gauze: '#9A9A9A', fold: '#5E5E5E', latin: '#9A9A9A' }));
/** Themed icons and stamps have one colour, so the gauze is told apart by the gaps between its turns. */
const flat = (s: number, colour: string, radius: number, background?: string) => svg(s, s, (background ? fill(s, background) : '') + hand(s, radius, markPaint({ flat: colour })));
const tile = (s: number) => svg(s, s, `<rect width="${s}" height="${s}" rx="${s * 0.22}" fill="${markColors.ink}"/>${hand(s, ICON, inverse)}`);

const name = (w: number, onDark: boolean) => {
  const h = Math.round(w / markAspect('name'));
  return { w, h, svg: markSvg({ part: 'name', inverse: onDark, width: w, height: h }) };
};

/** Google Play feature graphic 1024×500: the name on navy and one line of Arabic, set in the app's own font. */
function featureGraphic(): string {
  const font = readFileSync(resolve(root, 'node_modules/@expo-google-fonts/alyamama/500Medium/Alyamama_500Medium.ttf')).toString('base64');
  return `<!doctype html><html><head><meta charset="utf-8"><style>@font-face{font-family:Alyamama;src:url(data:font/ttf;base64,${font}) format('truetype')}
  html,body{margin:0;width:1024px;height:500px;overflow:hidden;background:${markColors.ink}}
  main{height:100%;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:28px;font-family:Alyamama;color:${markColors.ivory}}
  p{margin:0;font-size:30px;line-height:1.5}</style></head><body><main>${name(430, true).svg}<p lang="ar" dir="rtl">تمريض منزلي وأطباء ومستلزمات عناية</p></main></body></html>`;
}

type Job = { out: string | string[]; width: number; height: number; html: string; transparent: boolean };
const page = (markup: string, w: number, h: number) => `<!doctype html><html><head><style>html,body{margin:0;width:${w}px;height:${h}px;background:transparent;overflow:hidden}svg{display:block}</style></head><body>${markup}</body></html>`;
const EXPORTS = 'store/assets/official/mark';

function jobs(): Job[] {
  const sq = (out: string | string[], s: number, markup: string, transparent: boolean): Job => ({ out, width: s, height: s, html: page(markup, s, s), transparent });
  const wide = (out: string, m: ReturnType<typeof name>): Job => ({ out, width: m.w, height: m.h, html: page(m.svg, m.w, m.h), transparent: true });
  return [
    // iOS (ios.icon light / dark / tinted); the light icon is also the top-level and App Store icon.
    sq(['apps/mobile/assets/icon.png', `${EXPORTS}/icon-light-1024.png`], 1024, icon(1024, markColors.ink), false),
    sq(['apps/mobile/assets/icon-ios-dark.png', `${EXPORTS}/icon-dark-1024.png`], 1024, icon(1024, NIGHT), false),
    sq(['apps/mobile/assets/icon-ios-tinted.png', `${EXPORTS}/icon-tinted-1024.png`], 1024, tinted(1024), false),
    // Android adaptive icon layers.
    sq('apps/mobile/assets/adaptive-icon.png', 1024, svg(1024, 1024, hand(1024, SAFE, inverse)), true),
    sq('apps/mobile/assets/adaptive-icon-background.png', 1024, svg(1024, 1024, fill(1024, markColors.ink)), false),
    sq('apps/mobile/assets/adaptive-icon-monochrome.png', 1024, flat(1024, '#FFFFFF', SAFE), true),
    // Splash: the hand alone on navy, where the app's opening then puts its letter.
    sq('apps/mobile/assets/splash-icon.png', 1024, svg(1024, 1024, hand(1024, 0.47, inverse)), true),
    sq(['apps/mobile/assets/favicon.png', 'apps/admin/public/favicon.png', 'apps/mobile/public/icons/hand-196.png'], 196, tile(196), true),
    // The picture on a phone's home screen when the web app is added there.
    sq('apps/mobile/public/icons/hand-180.png', 180, icon(180, markColors.ink), false),
    sq('store/assets/google-play/icon-512.png', 512, icon(512, markColors.ink), false),
    { out: 'store/assets/google-play/feature-graphic-1024x500.png', width: 1024, height: 500, html: featureGraphic(), transparent: false },
    // High-resolution exports.
    sq(`${EXPORTS}/icon-mono-1024.png`, 1024, flat(1024, markColors.ink, ICON, '#FFFFFF'), false),
    sq(`${EXPORTS}/hand-2048.png`, 2048, svg(2048, 2048, hand(2048, 0.47, markPaint())), true),
    wide(`${EXPORTS}/name-4096.png`, name(4096, false)),
    wide(`${EXPORTS}/name-inverse-4096.png`, name(4096, true)),
  ];
}

/** Vector masters: the admin console serves these directly; designers get the same files. */
function vectors(): [string, string][] {
  const title = `${brandConfig.product.nameEn} | ${brandConfig.product.nameAr}`;
  const files: [string, string][] = [
    ['name.svg', markSvg({ part: 'name', title })],
    ['name-inverse.svg', markSvg({ part: 'name', inverse: true, title })],
    ['hand.svg', markSvg({ part: 'hand', title })],
    ['hand-inverse.svg', markSvg({ part: 'hand', inverse: true, title })],
  ];
  return ['apps/admin/public/brand', EXPORTS].flatMap((dir) => files.map(([n, s]): [string, string] => [`${dir}/${n}`, s]));
}

const browser = await chromium.launch({ executablePath: process.env.PW_CHROMIUM_PATH ?? '/opt/pw-browsers/chromium' });
try {
  const probe = await browser.newPage();
  await probe.setContent(page('', 10, 10));
  reach = await probe.evaluate(
    async ({ markup, w, h }) => {
      const k = 4;
      const img = new Image();
      img.src = `data:image/svg+xml;base64,${btoa(markup)}`;
      await img.decode();
      const c = document.createElement('canvas');
      c.width = Math.ceil(w * k);
      c.height = Math.ceil(h * k);
      const ctx = c.getContext('2d')!;
      ctx.drawImage(img, 0, 0, c.width, c.height);
      const { data } = ctx.getImageData(0, 0, c.width, c.height);
      let r = 0;
      for (let y = 0; y < c.height; y++)
        for (let x = 0; x < c.width; x++) if (data[(y * c.width + x) * 4 + 3]! > 8) r = Math.max(r, Math.hypot(x + 0.5 - c.width / 2, y + 0.5 - c.height / 2));
      return r / k;
    },
    { markup: markSvg({ part: 'hand', width: hw, height: hh }), w: hw, h: hh },
  );
  await probe.close();

  await Promise.all(
    jobs().map(async (job) => {
      const p = await browser.newPage({ viewport: { width: job.width, height: job.height }, deviceScaleFactor: 1 });
      await p.setContent(job.html, { waitUntil: 'load' });
      await p.evaluate(() => document.fonts.ready);
      const png = await p.screenshot({ omitBackground: job.transparent, clip: { x: 0, y: 0, width: job.width, height: job.height } });
      for (const out of [job.out].flat()) {
        const file = resolve(root, out);
        mkdirSync(dirname(file), { recursive: true });
        writeFileSync(file, png);
        console.log(`wrote ${out} (${job.width}×${job.height}${job.transparent ? ', transparent' : ''})`);
      }
      await p.close();
    }),
  );
  for (const [out, content] of vectors()) {
    const file = resolve(root, out);
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, content);
    console.log(`wrote ${out}`);
  }
} finally {
  await browser.close();
}
