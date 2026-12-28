// Records media/preview.jpg, media/close-up.jpg, media/social.png and media/demo.mp4 from the real page: node scripts/record.mjs
// The browser's clock is moved by hand, one frame at a time, so the video is smooth on a slow computer too.
// By default the two data services answer with the saved records and nothing else is reachable. LIVE=1 uses the real network.
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { eonet, usgs } from '../test/fixtures/answers.mjs';
import { serve } from './serve.mjs';

const { chromium } = createRequire(import.meta.url)('playwright');
const FPS = 24;
const media = (name) => fileURLToPath(new URL('../media/' + name, import.meta.url));
const site = await serve();
const proxy = process.env.HTTPS_PROXY && { server: process.env.HTTPS_PROXY, bypass: '127.0.0.1' };
const browser = await chromium.launch({ ...(process.env.CHROMIUM_PATH && { executablePath: process.env.CHROMIUM_PATH }), ...(proxy && { proxy }) });
const frames = mkdtempSync(join(tmpdir(), 'globe-'));

async function open(query, viewport, scale = 1) {
  const page = await (await browser.newContext({ viewport, deviceScaleFactor: scale })).newPage();
  if (!process.env.LIVE) await page.route(/^https:/, (route) => {
    const body = { 'earthquake.usgs.gov': usgs, 'eonet.gsfc.nasa.gov': eonet }[new URL(route.request().url()).hostname];
    return body ? route.fulfill({ status: 200, headers: { 'access-control-allow-origin': '*' }, contentType: 'application/json', body: JSON.stringify(body()) }) : route.abort();
  });
  await page.clock.install({ time: Date.now() });
  await page.goto(site.url + query);
  for (let i = 0; i < 900; i++) {
    await page.clock.runFor(50);
    if (await page.evaluate(() => document.body.dataset.ready === 'yes' && globe.engine.widget.scene.globe.tilesLoaded && document.getElementById('loading').hidden)) break;
    await new Promise((r) => setTimeout(r, 40));
  }
  await page.clock.runFor(500);
  await page.clock.pauseAt(await page.evaluate(() => Date.now() + 1000));
  await sharp(page);
  return page;
}
// Draws the same instant again until every picture has arrived, so no frame shows half-loaded ground.
const sharp = (page, tries = 60) => page.evaluate(async (tries) => {
  const { scene } = globe.engine.widget;
  for (let i = 0; i < tries; i++) { scene.render(); if (scene.globe.tilesLoaded) break; await new Promise((ok) => { const c = new MessageChannel(); fetch('LICENSE').then(() => { c.port1.onmessage = ok; c.port2.postMessage(0); }); }); }
}, tries);

// ---- pictures -----------------------------------------------------------------------------------------------------
const now = process.env.LIVE ? new Date().toISOString().slice(0, 10) + 'T18:00Z' : '2026-12-24T18:00Z';
const view = `?quality=high&layers=earthquakes,events,clouds,rain,lights&time=${now}&lon=-34&lat=24`;
const down = async (page) => { await page.evaluate(() => { globe.goTo('45.976, 7.658'); }); for (let i = 0; i < 200; i++) { await page.clock.runFor(100); await new Promise((r) => setTimeout(r, 20)); } await sharp(page, 200); };
let page;
if (!process.env.VIDEO) {
page = await open(view, { width: 1280, height: 720 }, 1.5);
await page.screenshot({ path: media('preview.jpg'), type: 'jpeg', quality: 88 });
if (process.env.LIVE) { await down(page); await page.screenshot({ path: media('close-up.jpg'), type: 'jpeg', quality: 86 }); }
await page.context().close();
page = await open(view, { width: 1280, height: 640 });
await page.screenshot({ path: media('social.png') });
await page.context().close();
}
if (process.env.PICTURES) { await browser.close(); site.close(); process.exit(0); }

// ---- video --------------------------------------------------------------------------------------------------------
page = await open(view.replace('lon=-34', 'lon=-10').replace('quality=high', 'quality=medium'), { width: 1280, height: 720 });
let n = 0;
async function roll(seconds, each = async () => {}) {
  for (let i = 0; i < seconds * FPS; i++) {
    await each(i / (seconds * FPS));
    await page.clock.runFor(1000 / FPS);
    await sharp(page);
    writeFileSync(join(frames, String(n++).padStart(5, '0') + '.jpg'), await page.screenshot({ type: 'jpeg', quality: 94 }));
    if (n % 60 === 0) console.log(n + ' frames');
  }
}
const turn = (degrees) => page.evaluate((d) => { const { camera } = globe.engine.widget.scene; camera.rotate(Cesium.Cartesian3.UNIT_Z, -Cesium.Math.toRadians(d)); globe.engine.wake(); }, degrees);
await roll(3, () => turn(-0.25));
await page.click('#now li:nth-child(1) button'); // the strongest earthquake of the week
await roll(3.5);
await page.click('#now li:nth-child(4) button'); // a storm
await roll(3.5);
if (process.env.LIVE) { await page.evaluate(() => { document.getElementById('card').hidden = true; globe.goTo('45.976, 7.658'); }); await roll(7); }
await page.click('#home');
await roll(3);
await browser.close(); site.close();
execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-framerate', String(FPS), '-i', join(frames, '%05d.jpg'), '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '23', '-preset', 'slow', '-movflags', '+faststart', media('demo.mp4')]);
rmSync(frames, { recursive: true, force: true });
console.log(`${n} frames, ${(n / FPS).toFixed(1)} s at ${FPS} frames per second`);
