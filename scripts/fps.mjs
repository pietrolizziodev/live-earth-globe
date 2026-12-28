// Frames per second of the demo, measured in a real browser: node scripts/fps.mjs [rounds]
// Same method as the "?fps" button in the page (docs/fps.md). Prints one line per case and the median of the rounds.
import { createRequire } from 'node:module';
import { cpus } from 'node:os';
import { serve } from './serve.mjs';
const { chromium } = createRequire(import.meta.url)('playwright');
const rounds = Number(process.argv[2]) || 3;
const site = await serve();
const browser = await chromium.launch();
console.log(`${cpus()[0].model.trim()}, ${cpus().length} threads, Chromium ${browser.version()}, Node ${process.version}`);
const cases = [
  ['computer, 1280x720', { viewport: { width: 1280, height: 720 } }, ''],
  ['computer, 1280x720, medium quality forced', { viewport: { width: 1280, height: 720 } }, '&quality=medium'],
  ['phone screen, 390x844', { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 3 }, ''],
];
for (const [name, context, extra] of cases) {
  const page = await (await browser.newContext(context)).newPage();
  await page.goto(site.url + '?offline&time=2026-12-24T11:00Z&lon=20' + extra);
  await page.waitForFunction(() => document.body.dataset.ready === 'yes' && globe.engine.widget.scene.globe.tilesLoaded, null, { timeout: 60000 });
  const results = [];
  for (let i = 0; i < rounds; i++) results.push(await page.evaluate(() => globe.measureFps({ seconds: 10 })));
  results.sort((a, b) => a.average - b.average);
  const r = results[results.length >> 1];
  console.log(`${name}: ${r.average} fps on average, ${r.slowest1percent} in the slowest 1% (rounds: ${results.map((x) => x.average).join(', ')}; ${r.width}x${r.height} pixels, quality ${r.quality}, ${r.renderer})`);
  await page.context().close();
}
await browser.close(); site.close();
