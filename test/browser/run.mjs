// The demo in a real browser: node test/browser/run.mjs   (SHOW=1 to watch it)
// The network is fake: known hosts get the answers in test/fixtures, everything else is blocked. Pictures go to test/browser/out.
import { mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { serve } from '../../scripts/serve.mjs';
import { commons, eonet, heightColour, png, usgs, wikipedia } from '../fixtures/answers.mjs';

const { chromium } = createRequire(import.meta.url)('playwright');
const out = new URL('./out/', import.meta.url);
mkdirSync(out, { recursive: true });
const site = await serve();
const browser = await chromium.launch({ headless: !process.env.SHOW, ...(process.env.CHROMIUM_PATH && { executablePath: process.env.CHROMIUM_PATH }) });
let passed = 0, failed = 0;
const check = (name, ok, info) => { if (ok) { passed++; console.log('  ok   ' + name); } else { failed++; console.log('  FAIL ' + name + (info === undefined ? '' : ' -> ' + JSON.stringify(info))); } };
const near = (a, b, d) => Math.abs(a - b) <= d;

const TILES = { 'tiles.maps.eox.at': [46, 112, 60], 'gibs.earthdata.nasa.gov': [235, 240, 250, 120], 's3.amazonaws.com': heightColour(1500) };
async function open({ url = site.url, network = 'live', down = [], ready = true, ...context } = {}) {
  const c = await browser.newContext({ viewport: { width: 1280, height: 800 }, ...context });
  const page = await c.newPage();
  page.asked = {}; page.errors = [];
  page.on('pageerror', (e) => page.errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) page.errors.push(m.text()); });
  await c.route(/^https:/, (route) => {
    const { hostname, searchParams } = new URL(route.request().url());
    page.asked[hostname] = (page.asked[hostname] ?? 0) + 1;
    if (network === 'dead') return route.abort();
    if (down.includes(hostname)) return route.fulfill({ status: 503, body: 'down' });
    const cors = { 'access-control-allow-origin': '*' };
    const json = (body) => route.fulfill({ status: 200, headers: cors, contentType: 'application/json', body: JSON.stringify(body) });
    if (hostname === 'earthquake.usgs.gov') return json(usgs());
    if (hostname === 'eonet.gsfc.nasa.gov') return json(eonet());
    if (hostname.endsWith('.wikipedia.org')) return json(/nowhere/.test(searchParams.get('gsrsearch')) ? {} : wikipedia);
    if (hostname === 'commons.wikimedia.org') return json(commons);
    if (hostname === 'upload.wikimedia.org') return route.fulfill({ status: 200, headers: cors, contentType: 'image/png', body: png([200, 90, 40]) });
    if (TILES[hostname]) return route.fulfill({ status: 200, headers: cors, contentType: 'image/png', body: png(TILES[hostname]) });
    return route.abort();
  });
  await page.goto(url);
  if (ready) { await page.waitForFunction(() => document.body.dataset.ready === 'yes', null, { timeout: 60000 }); await settle(page); }
  return page;
}
const settle = (page) => page.waitForFunction(() => window.globe?.engine.widget.scene.globe.tilesLoaded, null, { timeout: 60000 }).catch(() => {});
const shot = (page, name) => page.screenshot({ path: fileURLToPath(new URL(name + '.png', out)) });
const state = (page) => page.evaluate(() => ({ layers: globe.layers(), live: ['earthquakes', 'events'].map((n) => globe.data(n)?.live), points: ['earthquakes', 'events'].map((n) => globe.data(n)?.points.length), notice: document.getElementById('notice').hidden ? '' : document.getElementById('notice').textContent, credits: document.getElementById('credits').textContent, center: globe.engine.center(), status: globe.engine.imageryStatus() }));
const switchLayer = (page, name) => page.locator('.layer', { hasText: name }).click();
// The clouds of the middle of the picture: enough to know that something is drawn there.
const middle = (page, aside = 0) => page.evaluate((aside) => new Promise((resolve) => { const { scene } = globe.engine.widget; const done = scene.postRender.addEventListener(() => { done(); const gl = scene.context._gl; const p = new Uint8Array(4); gl.readPixels((gl.drawingBufferWidth >> 1) + aside, gl.drawingBufferHeight >> 1, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, p); resolve([...p]); }); scene.requestRender(); }), aside);

console.log('\nNo network at all');
{
  const page = await open({ network: 'dead' });
  const s = await state(page);
  check('the globe is drawn from the pictures in the repository', (await middle(page)).slice(0, 3).some((v) => v > 12), await middle(page));
  check('saved data takes the place of the live one', s.live.every((v) => v === false) && s.points.join() === '56,20', s);
  check('the page says it, with the dates', /No answer from U\.S\. Geological Survey and NASA EONET/.test(s.notice) && /23 Dec 2026/.test(s.notice) && /21 Dec 2026/.test(s.notice), s.notice);
  await page.fill('#q', 'Etna'); await page.keyboard.press('Enter');
  await page.waitForFunction(() => document.getElementById('card-title').textContent === 'Mount Etna', null, { timeout: 30000 });
  const c = (await state(page)).center;
  check('a known place still works, and stops where the picture is not a blur', near(c.lat, 37.75, 0.5) && near(c.lon, 14.99, 0.5) && c.height > 1.4e6, c);
  await page.fill('#q', 'Nowhere at all'); await page.keyboard.press('Enter');
  await page.waitForFunction(() => document.getElementById('card-title').textContent === 'No answer from Wikipedia', null, { timeout: 30000 });
  check('an unknown place says so', true);
  check('no errors in the console', !page.errors.length, page.errors);
  await shot(page, 'offline'); await page.context().close();
}

console.log('\nEverything answers');
{
  const page = await open({ url: site.url + '?quality=medium&time=2026-12-24T11:00Z&layers=earthquakes,events,lights' });
  let s = await state(page);
  check('live data, no warning', s.live.every(Boolean) && s.notice === '', s);
  check('from far away no satellite tile is asked', !page.asked['tiles.maps.eox.at'], page.asked);
  await switchLayer(page, 'Clouds'); await switchLayer(page, 'Rain');
  await page.waitForFunction(() => { const i = globe.engine.imageryStatus(); return i.clouds?.ok && i.rain?.ok; }, null, { timeout: 30000 });
  s = await state(page);
  check('clouds and rain arrive from NASA GIBS and are credited', /VIIRS NOAA-20/.test(s.credits) && /GPM IMERG/.test(s.credits), s.credits);
  await shot(page, 'live');
  await switchLayer(page, 'Clouds'); await switchLayer(page, 'Rain');
  s = await state(page);
  check('switched off, they leave the globe and the credits', !s.layers.includes('clouds') && !/VIIRS/.test(s.credits), s);
  await page.fill('#q', 'Etna'); await page.keyboard.press('Enter');
  await page.waitForFunction(() => /stratovolcano/.test(document.getElementById('card-body').textContent), null, { timeout: 40000 });
  await settle(page);
  const card = await page.locator('#card').innerText();
  s = await state(page);
  check('a place: text from Wikipedia, photo with author and licence', /CC BY-SA 4\.0/.test(card) && /Example & Author/.test(card), card);
  check('the camera goes down to it', s.center.height < 60000, s.center);
  check('satellite detail and mountains arrive and are credited', s.status.detail?.ok > 0 && s.status.terrain?.ok > 0 && /EOxCloudless/.test(s.credits) && /Terrain Tiles/.test(s.credits), s.status);
  const height = await page.evaluate(() => globe.engine.widget.scene.globe.getHeight(Cesium.Cartographic.fromDegrees(14.993, 37.751)));
  check('the ground is as high as the terrain tile says', near(height, 1500, 5), height);
  check('the marker is in the middle of the screen', (await middle(page)).slice(0, 3).every((v) => v > 240), await middle(page));
  const [r, g, b] = await middle(page, 60); // beside the marker
  check('and shows the satellite tile, without the shadow of the night', g > r && g > b && g > 60, [r, g, b]);
  await shot(page, 'place');
  check('no errors in the console', !page.errors.length, page.errors); await page.context().close();
}

console.log('\nMountains on, close to the ground');
{
  // Cesium must stop asking for heights below the last level: otherwise it never loads the sharp pictures and never sleeps.
  const page = await open({ url: site.url + '?quality=medium&layers=earthquakes', viewport: { width: 640, height: 400 } });
  await page.evaluate(() => globe.flyTo(35.01, 135.77, { height: 10500, seconds: 0.5, tilt: true }));
  const loaded = await page.waitForFunction(() => globe.engine.widget.scene.globe.tilesLoaded, null, { timeout: 60000 }).then(() => true, () => false);
  const r = await page.evaluate(() => {
    const { scene } = globe.engine.widget; const { camera } = scene;
    const look = Cesium.Cartographic.fromCartesian(scene.globe.pick(camera.getPickRay(new Cesium.Cartesian2(scene.canvas.clientWidth / 2, scene.canvas.clientHeight / 2)), scene));
    return { level: Math.max(...scene.globe._surface._tilesToRender.map((t) => t.level)), camera: camera.positionCartographic.height, lat: Cesium.Math.toDegrees(look.latitude), lon: Cesium.Math.toDegrees(look.longitude) };
  });
  check('everything loads, down to the sharpest pictures', loaded && r.level > 11, { loaded, ...r });
  check('the camera stops above the ground, at the height asked', near(r.camera, 1500 + 10500 * Math.sin(0.6), 200), r);
  check('and looks at the place', near(r.lat, 35.01, 0.005) && near(r.lon, 135.77, 0.005), r);
  await page.context().close();
}

console.log('\nWikipedia down, photo missing');
{
  const page = await open({ url: site.url + '?layers=earthquakes', down: ['en.wikipedia.org'] });
  await page.fill('#q', 'Matera'); await page.keyboard.press('Enter');
  await page.waitForFunction(() => !document.getElementById('card').hidden, null, { timeout: 30000 });
  check('the page says that Wikipedia does not answer, not that the place does not exist', (await page.locator('#card-title').textContent()) === 'No answer from Wikipedia', await page.locator('#card').innerText());
  await page.context().close();
  const other = await open({ url: site.url + '?layers=earthquakes', down: ['upload.wikimedia.org'] });
  await other.fill('#q', 'Etna'); await other.keyboard.press('Enter');
  await other.waitForFunction(() => /stratovolcano/.test(document.getElementById('card-body').textContent), null, { timeout: 40000 });
  await other.waitForFunction(() => !document.querySelector('#card figure'), null, { timeout: 5000 }).catch(() => {});
  check('a photo that does not load leaves no empty frame', await other.locator('#card figure').count() === 0);
  await other.context().close();
}

console.log('\nOne service down');
{
  const page = await open({ down: ['earthquake.usgs.gov', 'gibs.earthdata.nasa.gov'] });
  let s = await state(page);
  check('only that one falls back', s.live.join() === 'false,true' && /Geological/.test(s.notice) && !/EONET/.test(s.notice), s);
  await switchLayer(page, 'Rain');
  await page.waitForFunction(() => /Rain: the pictures are not reachable/.test(document.getElementById('notice').textContent), null, { timeout: 30000 }).catch(() => {});
  s = await state(page);
  check('missing pictures are announced too', /Rain: the pictures are not reachable/.test(s.notice), s.notice);
  await page.context().close();
}

console.log('\nMouse, keyboard, tour');
{
  const page = await open({ url: site.url + '?time=2026-12-24T11:00Z&lat=38&lon=40&layers=earthquakes' });
  const spot = await page.evaluate(() => { const p = globe.data('earthquakes').points.find((q) => q.mag === 5.8 && q.lat > 38); const w = Cesium.SceneTransforms.worldToWindowCoordinates(globe.engine.widget.scene, Cesium.Cartesian3.fromDegrees(p.lon, p.lat, 30)); return { x: w.x, y: w.y }; });
  await page.mouse.click(spot.x, spot.y);
  await page.waitForFunction(() => !document.getElementById('card').hidden, null, { timeout: 10000 }).catch(() => {});
  const card = await page.locator('#card').innerText().catch(() => '');
  check('a click on a dot opens its card', /Magnitude 5\.\d/.test(card) && /Turkey/.test(card) && /UTC/.test(card), card);
  await page.click('#card-close');
  check('and the card closes', await page.locator('#card').isHidden());
  const a = (await state(page)).center;
  await page.focus('#globe');
  for (let i = 0; i < 3; i++) await page.keyboard.press('ArrowRight');
  await page.keyboard.press('+'); await page.waitForTimeout(500);
  const b = (await state(page)).center;
  check('arrows turn the Earth, plus comes closer', b.lon > a.lon + 5 && b.height < a.height * 0.9, [a, b]);
  await page.mouse.move(500, 400); await page.mouse.down(); await page.mouse.move(700, 400, { steps: 6 }); await page.mouse.up(); await page.waitForTimeout(500);
  check('dragging turns it too', Math.abs((await state(page)).center.lon - b.lon) > 3);
  await page.click('#tour');
  await page.waitForFunction(() => /Magnitude 5\.8/.test(document.getElementById('card-title').textContent), null, { timeout: 20000 });
  check('the tour starts from the strongest earthquake', (await page.textContent('#tour')) === 'Stop the tour');
  await page.click('#tour');
  check('and stops when asked', (await page.textContent('#tour')) === 'Take the tour');
  await page.click('#home'); await page.waitForTimeout(3500);
  const h = (await state(page)).center;
  check('"Whole Earth" goes back up', h.height > 1.5e7, h);
  check('no errors in the console', !page.errors.length, page.errors); await page.context().close();
}

console.log('\nThe library alone');
{
  const page = await open({ url: site.url + '?offline&layers=lights' });
  const r = await page.evaluate(async () => {
    globe.destroy();
    const empty = document.querySelectorAll('#globe canvas').length;
    const seen = [];
    const g = window.globe = LiveEarthGlobe.createGlobe('#globe', { offline: true, slimCesium: true, idleMs: 1500, layers: ['mine'], textures: { day: 'assets/earth-day.jpg' }, fetch: () => Promise.reject(new Error('x')), sources: { mine: { title: 'Mine', url: () => 'https://example.com', everyMinutes: 60, parse: (j) => j, snapshot: { takenAt: '2026-01-01', points: [{ id: '1', lat: 0, lon: 0 }] }, credit: { text: 'Me', url: 'https://example.com' }, style: () => ({ size: 10, color: '#fff' }) } } });
    g.on('data', (n) => seen.push(n));
    let wrong = ''; try { await g.setLayer('nope'); } catch (e) { wrong = e.message; }
    let missing = ''; try { LiveEarthGlobe.createGlobe('#absent'); } catch (e) { missing = e.message; }
    await new Promise((ok) => setTimeout(ok, 500));
    return { empty, seen, wrong, missing, layers: g.layers(), credits: g.credits().map((c) => c.text) };
  });
  check('destroy() removes everything', r.empty === 0, r.empty);
  check('your own source becomes a layer, with its credit', r.layers.includes('mine') && r.seen.includes('mine') && r.credits.includes('Me'), r);
  check('mistakes get a clear message', /Unknown layer "nope"/.test(r.wrong) && /No element matches #absent/.test(r.missing), r);
  const asleep = await page.waitForFunction(() => !globe.engine.isDrawing(), null, { timeout: 30000 }).then(() => true, () => false);
  const [f1, f2] = await page.evaluate(async () => { const a = globe.engine.frames(); await new Promise((ok) => setTimeout(ok, 3000)); return [a, globe.engine.frames()]; });
  check('with nobody touching it, it stops drawing', asleep && f1 === f2, { asleep, f1, f2 });
  await page.mouse.move(400, 400); await page.mouse.move(420, 420); await page.waitForTimeout(600);
  check('and wakes up at the first move', await page.evaluate((f) => globe.engine.frames() > f, f2));
  check('offline mode asks nothing to the network', Object.keys(page.asked).length === 0, page.asked);
  check('no errors in the console', !page.errors.length, page.errors); await page.context().close();
}

console.log('\nIn a page of yours, with no style sheet');
{
  const page = await open({ url: site.url + '?offline', viewport: { width: 700, height: 500 } });
  await page.evaluate(() => { document.head.innerHTML = ''; document.body.innerHTML = '<h1>My site</h1><div id="mine" style="height: 300px"></div>'; window.globe = LiveEarthGlobe.createGlobe('#mine', { slimCesium: true, offline: true, textures: { day: 'assets/earth-day.jpg' } }); });
  const loaded = await page.waitForFunction(() => globe.engine.widget.scene.globe.tilesLoaded, null, { timeout: 30000 }).then(() => true, () => false);
  const box = await page.evaluate(() => { const c = document.querySelector('#mine canvas').getBoundingClientRect(), m = document.querySelector('#mine').getBoundingClientRect(); return [c.width === m.width, c.height, c.top === m.top]; });
  check('the globe fills the box it was given', box[0] && box[1] === 300 && box[2], box);
  check('and draws the Earth in it', loaded && (await middle(page)).slice(0, 3).some((v) => v > 12), await middle(page));
  await page.context().close();
}

console.log('\nPhone');
{
  const page = await open({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 3 });
  check('the page fits the screen', await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth && document.documentElement.scrollHeight <= innerHeight));
  const earth = await page.evaluate(() => { const { scene } = globe.engine.widget; const e = scene.camera.pickEllipsoid(new Cesium.Cartesian2(innerWidth * 0.14, innerHeight / 2)); const o = scene.camera.pickEllipsoid(new Cesium.Cartesian2(innerWidth * 0.03, innerHeight / 2)); return [!!e, !!o]; });
  check('the whole Earth fits in the width', earth[0] && !earth[1], earth);
  check('the panel starts closed', await page.locator('#panel-body').isHidden());
  await shot(page, 'phone');
  await page.tap('#handle');
  check('a tap opens it', await page.locator('#layers').isVisible());
  await shot(page, 'phone-panel');
  await page.tap('#now li:nth-child(1) button'); await page.waitForTimeout(400);
  check('choosing a line closes the panel and opens the card', await page.locator('#panel-body').isHidden() && await page.locator('#card').isVisible());
  const small = await page.evaluate(() => [...document.querySelectorAll('button, input')].filter((n) => n.offsetParent && n.type !== 'checkbox' && n.getBoundingClientRect().height < 32).map((n) => n.id || n.textContent));
  check('buttons are big enough for a finger', !small.length, small);
  check('no errors in the console', !page.errors.length, page.errors); await page.context().close();
}

console.log('\nOpened from disk with a double click');
{
  const page = await open({ url: new URL('../../index.html', import.meta.url).href, network: 'dead' });
  check('it starts without a web server', (await middle(page)).slice(0, 3).some((v) => v > 12), await middle(page));
  check('no errors in the console', !page.errors.length, page.errors);
  await shot(page, 'from-disk'); await page.context().close();
}

console.log('\nReduced motion');
{
  const page = await open({ url: site.url + '?offline', reducedMotion: 'reduce' });
  const ms = await page.evaluate(async () => { const t = performance.now(); await globe.flyTo(10, 10, { seconds: 5 }); return performance.now() - t; });
  check('no long flights for who asked for less motion', ms < 1500, ms); await page.context().close();
}

await browser.close(); site.close();
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
