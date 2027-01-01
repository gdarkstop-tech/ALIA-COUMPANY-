// rec.cjs : records the real app, slowed down SLOW times so that every film frame is caught, with the presses and their places noted.
// shot(name, async (r) => …) writes shots/<name>/NNNNN.jpg + shots/<name>.json ({frames:[{f,t}], marks:[{t,kind,x,y,label}]}), times in film seconds.
const fs = require('fs'); const { chromium } = require('playwright');
const SLOW = +(process.env.SLOW || 3), W = 390, H = 812, SCALE = 2; const DIR = __dirname + '/shots/'; const BASE = 'http://localhost:8081';
const TEN = new Date(new Date().toLocaleDateString('en-CA', { timeZone: 'Africa/Cairo' }) + 'T10:00:00+02:00').getTime(); // every page opens at ten in the morning
const slowClock = ([k, start]) => { // the page lives k times slower; its clock still starts at the real time
  const p0 = performance.now(), d0 = start, pn = performance.now.bind(performance), D = Date; const now = () => p0 + (pn() - p0) / k;
  performance.now = now; const raf = window.requestAnimationFrame.bind(window); window.requestAnimationFrame = (f) => raf(() => f(now()));
  const st = window.setTimeout.bind(window), si = window.setInterval.bind(window); window.setTimeout = (f, ms = 0, ...a) => st(f, ms * k, ...a); window.setInterval = (f, ms = 0, ...a) => si(f, ms * k, ...a);
  const dn = () => d0 + (pn() - p0) / k; window.Date = class extends D { constructor(...a) { a.length ? super(...a) : super(dn()); } static now() { return dn(); } };
};
exports.BASE = BASE; exports.SLOW = SLOW;
exports.session = async (who, { init } = {}) => {
  const browser = await chromium.launch({ args: ['--force-color-profile=srgb', '--hide-scrollbars', '--force-device-scale-factor=2'] });
  const ctx = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 1, isMobile: false, hasTouch: true, locale: 'ar-EG', timezoneId: 'Africa/Cairo', colorScheme: 'light', userAgent: 'Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 Chrome/140 Mobile Safari/537.36' });
  const fast = await ctx.newPage(); if (who) { await fast.goto(BASE + '/sign-in'); await fast.getByTestId('sign-in-email').fill(who + '@demo.ghayarly.test'); await fast.getByTestId('sign-in-password').fill('DressMyWound-Demo-2026'); await fast.getByTestId('sign-in-submit').click(); await fast.waitForURL(/\/(patient|clinician|staff|consent)/, { timeout: 30000 }); await fast.waitForTimeout(600); if (init) await init(fast); }
  await fast.close();
  const page = await ctx.newPage(); page.setDefaultTimeout(40000); await page.addInitScript(slowClock, [SLOW, TEN]);
  page.on('pageerror', (e) => console.log('PAGE', String(e).slice(0, 200))); page.on('response', (r) => { if (r.status() >= 400 && !/favicon/.test(r.url())) console.log('HTTP', r.status(), r.url().slice(21, 130)); });
  const cdp = await ctx.newCDPSession(page); await cdp.send('Emulation.clearDeviceMetricsOverride'); await cdp.send('Animation.enable'); await cdp.send('Animation.setPlaybackRate', { playbackRate: 1 / SLOW });
  let rec = null; // one picture after the other at double sharpness (the browser's own screencast is single sharpness)
  const roll = async (k) => { while (rec === k) { const a = Date.now(); let d; try { d = (await cdp.send('Page.captureScreenshot', { format: 'jpeg', quality: 93, optimizeForSpeed: true })).data; } catch { await new Promise((ok) => setTimeout(ok, 15)); continue; } const t = ((a + Date.now()) / 2000 - k.t0) / SLOW; const n = String(k.frames.length).padStart(5, '0') + '.jpg'; k.frames.push({ f: n, t: +t.toFixed(4) }); k.w.push(fs.promises.writeFile(k.dir + n, Buffer.from(d, 'base64'))); const left = 1000 * SLOW / 36 - (Date.now() - a); if (left > 1) await new Promise((ok) => setTimeout(ok, left)); } };
  const vis = (id) => page.locator(`[data-testid="${id}"]:not([aria-hidden="true"] *)`).filter({ visible: true }).first();
  const r = {
    page, ctx, cdp, vis, wait: (s) => page.waitForTimeout(s * 1000 * SLOW), now: () => (Date.now() / 1000 - rec.t0) / SLOW,
    async tap(loc, { label, pre = 0.45, at } = {}) { const l = typeof loc === 'string' ? vis(loc) : loc; await l.waitFor(); const b = await l.boundingBox(); const x = b.x + b.width * (at?.[0] ?? 0.5), y = b.y + b.height * (at?.[1] ?? 0.5); rec?.marks.push({ t: +(r.now() + pre).toFixed(3), kind: 'tap', x, y, label }); await r.wait(pre); await page.mouse.click(x, y); },
    async mark(kind, loc, label) { const b = loc ? await (typeof loc === 'string' ? vis(loc) : loc).boundingBox() : null; rec?.marks.push({ t: +r.now().toFixed(3), kind, label, ...(b && { x: b.x, y: b.y, w: b.width, h: b.height }) }); },
    raw(kind, o) { rec?.marks.push({ t: +r.now().toFixed(3), kind, ...o }); },
    async type(id, text, s = 1) { const l = vis(id); await l.focus(); for (const c of text) { await page.keyboard.insertText(c); await r.wait(s / text.length); } },
    async scroll(dy, s = 1.2, inside) { // an eased scroll of the page's own scroller (the one under the middle of the screen)
      await page.evaluate(([dy, s, id]) => new Promise((done) => { let e = id ? document.querySelector(`[data-testid="${id}"]`) : document.elementFromPoint(195, 420); while (e && !(e.scrollHeight > e.clientHeight + 4 && /auto|scroll/.test(getComputedStyle(e).overflowY))) e = e.parentElement; if (!e) return done(); const a = e.scrollTop, t0 = performance.now(); const step = (n) => { const k = Math.min(1, (n - t0) / (s * 1000)); e.scrollTop = a + dy * (k < 0.5 ? 4 * k ** 3 : 1 - (-2 * k + 2) ** 3 / 2); k < 1 ? requestAnimationFrame(step) : done(); }; requestAnimationFrame(step); }), [dy, s, inside]); },
    async scrollTo(loc, { top = 300, s = 1.2 } = {}) { const b = await (typeof loc === 'string' ? vis(loc) : loc).boundingBox(); await r.scroll(b.y - top, s); },
  };
  const shot = async (name, fn, { before } = {}) => { if (process.env.ONLY && !process.env.ONLY.split(',').includes(name)) return; if (before) await before(r); const dir = DIR + name + '/'; fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(dir, { recursive: true });
    rec = { dir, frames: [], marks: [], w: [], t0: Date.now() / 1000 }; const rolling = roll(rec); try { await fn(r); } finally { const end = r.now(); const k = rec; rec = null; await rolling; await Promise.all(k.w); fs.writeFileSync(DIR + name + '.json', JSON.stringify({ name, W, H, end: +end.toFixed(3), marks: k.marks, frames: k.frames })); const g = k.frames.slice(1).map((f, i) => f.t - k.frames[i].t); console.log(name, end.toFixed(1) + 's', k.frames.length, 'frames, fastest run', (1 / Math.max(0.001, g.sort((a, b) => a - b)[Math.floor(g.length / 2)] || 1)).toFixed(0), 'fps'); } };
  return { browser, r, shot };
};
