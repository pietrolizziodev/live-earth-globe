// The demo against the real services: npm run test:live
// Not part of the automatic tests: it fails when a service is down, which is not a fault of the code. Pictures go to test/browser/out.
import { existsSync, mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { serve } from '../../scripts/serve.mjs';

const { chromium } = createRequire(import.meta.url)('playwright');
const out = new URL('./out/', import.meta.url);
mkdirSync(out, { recursive: true });
const site = await serve();
const installed = process.env.CHROMIUM_PATH;
const proxy = process.env.HTTPS_PROXY && { server: process.env.HTTPS_PROXY, bypass: '127.0.0.1' };
const browser = await chromium.launch({ headless: !process.env.SHOW, ...(installed && existsSync(installed) && { executablePath: installed }), ...(proxy && { proxy }) });
let failed = 0;
const check = (name, ok, info) => { if (!ok) failed++; console.log((ok ? '  ok   ' : '  FAIL ') + name + (info === undefined ? '' : '  ' + JSON.stringify(info))); };
const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
const hosts = {}, errors = [];
page.on('pageerror', (e) => errors.push(e.message));
page.on('response', (r) => { const { protocol, hostname } = new URL(r.url()); if (protocol === 'https:') { const h = (hosts[hostname] ??= {}); h[r.status()] = (h[r.status()] ?? 0) + 1; } });
page.on('requestfailed', (r) => { const { protocol, hostname } = new URL(r.url()); const why = r.failure()?.errorText; if (protocol === 'https:' && why !== 'net::ERR_ABORTED') { const h = (hosts[hostname] ??= {}); h[why] = (h[why] ?? 0) + 1; } });
const settle = async () => { await page.waitForTimeout(1500); await page.waitForFunction(() => globe.engine.widget.scene.globe.tilesLoaded, null, { timeout: 90000 }).catch(() => console.log('  (still loading after 90 s)')); await page.waitForTimeout(800); };
const shot = (name) => page.screenshot({ path: fileURLToPath(new URL('live-' + name + '.png', out)) });
const status = () => page.evaluate(() => globe.engine.imageryStatus());

await page.goto(site.url + '?quality=medium&layers=earthquakes,events,clouds,rain,lights');
await page.waitForFunction(() => document.body.dataset.ready === 'yes', null, { timeout: 60000 });
await settle();
const data = await page.evaluate(() => ['earthquakes', 'events'].map((n) => { const d = globe.data(n); return { n, live: d.live, points: d.points.length, error: d.error, newest: new Date(Math.max(...d.points.map((p) => p.time ?? 0))).toISOString() }; }));
for (const d of data) check(d.n + ' are live', d.live && d.points > 0, d);
let s = await status();
for (const n of ['clouds', 'rain']) check(n + ' pictures arrive', (s[n]?.ok ?? 0) > 0, s[n]);
check('no notice on the page', await page.locator('#notice').isHidden(), await page.locator('#notice').textContent());
await shot('earth');
// By position, so these pictures do not depend on Wikipedia.
for (const [where, file] of [['37.751, 14.993', 'etna'], ['35.01, 135.77', 'kyoto'], ['40.666, 16.604', 'matera']]) {
  await page.fill('#q', where); await page.keyboard.press('Enter');
  await page.waitForFunction((title) => document.getElementById('card-title').textContent === title, where, { timeout: 60000 });
  await settle();
  check(file + ': everything on screen is loaded', await page.evaluate(() => globe.engine.widget.scene.globe.tilesLoaded));
  await shot(file);
}
await page.fill('#q', 'Matera'); await page.keyboard.press('Enter');
await page.waitForFunction(() => /^(Matera|No answer)/.test(document.getElementById('card-title').textContent), null, { timeout: 60000 });
await page.waitForTimeout(5000);
if (hosts['en.wikipedia.org']?.[429]) console.log('  skip Wikipedia: it limits this address (429). Try again later or from another network');
else {
  const card = await page.evaluate(() => ({ text: document.querySelector('#card-body .text')?.textContent.length ?? 0, photo: document.querySelector('#card-body img')?.naturalWidth ?? 0 }));
  check('Wikipedia: text and photo', card.text > 50 && card.photo > 0, card);
  await shot('wikipedia');
}
s = await status();
check('satellite detail arrives', (s.detail?.ok ?? 0) > 0, s.detail);
check('mountains arrive', (s.terrain?.ok ?? 0) > 0, s.terrain);
check('no errors in the page', !errors.length, errors);
console.log('\nAnswers by host:'); console.table(hosts);
await browser.close(); site.close();
process.exitCode = failed ? 1 : 0;
