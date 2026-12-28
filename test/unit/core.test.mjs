import assert from 'node:assert/strict';
import { test } from 'node:test';
import { duskView, sunLongitude } from '../../src/engine.js';
import { loadSource } from '../../src/load.js';
import { findKnown, findPlace, knownPlaces, parseCoordinates, parsePhotos, parsePlace, photosUrl, tidy, wikipediaUrl } from '../../src/places.js';
import { LEVELS, pickQuality } from '../../src/quality.js';
import { snapshot } from '../../src/snapshot.js';
import { EVENT_KINDS, SOURCES } from '../../src/sources.js';
import { decodeHeight, heightsFor, locate } from '../../src/terrain.js';
import { commons, eonet, heightColour, usgs, wikipedia } from '../fixtures/answers.mjs';

const answer = (body, ok = true, status = 200) => async () => ({ ok, status, json: async () => body });

test('quality: software graphics, phones, weak and strong computers', () => {
  assert.equal(pickQuality({ renderer: 'ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero)))', cores: 16, memory: 32 }).level, 'minimal');
  assert.equal(pickQuality({ renderer: 'ANGLE (Mesa, Vulkan 1.4 (llvmpipe))' }).level, 'minimal');
  assert.equal(pickQuality({ renderer: 'Apple GPU', touch: true, width: 390, pixelRatio: 3 }).level, 'phone');
  assert.equal(pickQuality({ renderer: 'ANGLE (Intel, Intel(R) HD Graphics 620)', cores: 4, memory: 8 }).level, 'medium');
  assert.equal(pickQuality({ renderer: 'ANGLE (Intel, Intel(R) Iris Xe Graphics)', cores: 8, memory: 16 }).level, 'high');
  assert.equal(pickQuality({ renderer: 'ANGLE (NVIDIA, GeForce RTX 3060)', cores: 12, memory: 8 }).level, 'high');
  assert.equal(pickQuality({ renderer: 'ANGLE (Apple, ANGLE Metal Renderer: Apple M2)', cores: 8, memory: 8 }).level, 'high');
});

test('quality: never draws more pixels than the screen has', () => {
  const nvidia = { renderer: 'NVIDIA', cores: 12, memory: 8 };
  assert.equal(pickQuality({ ...nvidia, pixelRatio: 1 }).scale, 1);
  assert.equal(pickQuality({ ...nvidia, pixelRatio: 3 }).scale, LEVELS.high.scale);
  assert.equal(pickQuality({ renderer: 'llvmpipe', pixelRatio: 2 }).scale, 0.75);
});

test('terrain: colour to metres', () => {
  assert.equal(decodeHeight(128, 0, 0), 0);
  assert.equal(decodeHeight(...heightColour(8848)), 8848);
  assert.equal(decodeHeight(...heightColour(-430)), -430);
});

test('terrain: finds the tile and the pixel of a point', () => {
  assert.deepEqual(locate(0, 0, 1), { x: 1, y: 1, px: 0, py: 0 });
  assert.deepEqual(locate(-180, 85, 0), { x: 0, y: 0, px: 0, py: 0 });
  assert.equal(locate(179.999, 0, 3).x, 7);
  assert.equal(locate(10, 88, 3), null, 'no tiles near the poles');
  const { x, y } = locate(14.993, 37.751, 10); // Etna, checked against the slippy map formula
  assert.deepEqual([x, y], [554, 395]);
});

test('terrain: a grid of heights, and sea level where a tile is missing', async () => {
  const pixels = (m) => { const [r, g, b] = heightColour(m); const a = new Uint8ClampedArray(256 * 256 * 4); for (let i = 0; i < a.length; i += 4) a.set([r, g, b, 255], i); return a; };
  const box = { west: 14, south: 37, east: 16, north: 38.5 };
  const asked = new Set();
  const heights = await heightsFor(box, 6, 9, async (z, x, y) => { asked.add(`${z}/${x}/${y}`); return pixels(1500); });
  assert.equal(heights.length, 81);
  assert.ok(heights.every((h) => h === 1500));
  assert.ok(asked.size >= 1 && asked.size <= 6, 'each tile is asked once');
  assert.ok((await heightsFor(box, 6, 9, async () => null)).every((h) => h === 0));
  assert.ok((await heightsFor(box, 6, 9, async () => pixels(-9000))).every((h) => h === -500), 'the deep sea is cut');
});

test('earthquakes: reads the USGS format, drops broken records', () => {
  const points = SOURCES.earthquakes.parse(usgs());
  assert.equal(points.length, snapshot.earthquakes.points.length);
  assert.deepEqual(points[0], snapshot.earthquakes.points[0]);
  assert.deepEqual(SOURCES.earthquakes.parse(null), []);
  assert.deepEqual(SOURCES.earthquakes.parse({ features: [null, {}, { id: 'a', geometry: { coordinates: [200, 10] }, properties: { mag: 5 } }, { id: 'b', geometry: { coordinates: [10, 10] }, properties: { mag: null } }] }), []);
  const [unsafe] = SOURCES.earthquakes.parse({ features: [{ id: 'c', geometry: { coordinates: [1, 2, 3] }, properties: { mag: 5, url: 'javascript:alert(1)' } }] });
  assert.equal(unsafe.url, '', 'only https links are kept');
});

test('events: reads the EONET format and takes the last position', () => {
  const points = SOURCES.events.parse(eonet());
  assert.equal(points.length, snapshot.events.points.length);
  const cyclone = points.find((p) => p.kind === 'severeStorms');
  assert.deepEqual([cyclone.lon, cyclone.lat], [-165.7, -10.5]);
  assert.deepEqual(SOURCES.events.parse({ events: [{ id: 'x', geometry: [{ type: 'Polygon', coordinates: [] }] }] }), []);
});

test('points: bigger with magnitude, dimmer with age, cards with no empty titles', () => {
  const now = Date.now();
  const { style, card, label } = SOURCES.earthquakes;
  assert.ok(style({ mag: 7, time: now }, now).size > style({ mag: 5, time: now }, now).size + 5);
  assert.ok(style({ mag: 5, time: now }, now).alpha > style({ mag: 5, time: now - 3 * 86400000 }, now).alpha);
  assert.deepEqual(label({ mag: 5, title: 'X' }), { value: 'M 5.0', name: 'X' });
  for (const [name, s] of Object.entries(SOURCES)) for (const p of snapshot[name].points) assert.ok(s.card(p).title && s.label(p).name && s.style(p, now).size > 0, p.id);
  assert.equal(card({ mag: 5.25, title: 'Y', depth: null, time: now, url: '' }).lines[1], '');
  assert.ok(snapshot.events.points.every((p) => EVENT_KINDS[p.kind]), 'every saved kind has a name and a colour');
  assert.ok(!/^Prescribed/.test([...snapshot.events.points].sort(SOURCES.events.rank)[0].title), 'planned burns come last');
});

test('loading: live data when the service answers', async () => {
  const r = await loadSource(SOURCES.earthquakes, { fetch: answer(usgs()), now: 1000 });
  assert.equal(r.live, true);
  assert.equal(r.takenAt, 1000);
  assert.equal(r.points.length, 56);
});

test('loading: the saved copy when it fails, in every way it can fail', async () => {
  const cases = {
    'network error': async () => { throw new TypeError('Failed to fetch'); }, 'HTTP 503': answer({}, false, 503), 'empty answer': answer({ features: [] }), 'not JSON': async () => ({ ok: true, json: async () => { throw new SyntaxError('bad'); } }),
    'no answer in time': (url, { signal }) => new Promise((ok, ko) => signal.addEventListener('abort', () => ko(new Error('aborted')))),
  };
  for (const [why, fetch] of Object.entries(cases)) {
    const r = await loadSource(SOURCES.earthquakes, { fetch, timeoutMs: 30 });
    assert.equal(r.live, false, why);
    assert.equal(r.points.length, 56, why);
    assert.equal(new Date(r.takenAt).toISOString(), '2026-12-23T03:22:04.000Z');
    assert.ok(r.error, why);
  }
});

test('places: coordinates, known names, accents', async () => {
  assert.deepEqual([parseCoordinates('48.86, 2.35').lat, parseCoordinates('-33.9 151.2').lon], [48.86, 151.2]);
  assert.equal(parseCoordinates('95, 10'), null);
  assert.equal(parseCoordinates('Rome'), null);
  assert.equal(findKnown('etna').title, 'Mount Etna');
  assert.equal(findKnown('TOKYO').title, 'Tokyo');
  assert.equal(findKnown('zzz'), null);
  assert.equal(findKnown(''), null);
  assert.ok(knownPlaces.length >= 40 && new Set(knownPlaces).size === knownPlaces.length);
  assert.equal((await findPlace('10, 20')).lat, 10);
  assert.equal(await findPlace('  '), null);
});

test('places: Wikipedia first, with free photos that carry author and licence', async () => {
  const place = parsePlace(wikipedia);
  assert.equal(place.title, 'Mount Etna', 'the first result has no position');
  assert.equal(place.viewKm, 45);
  assert.equal(parsePlace({}), null);
  const photos = parsePhotos(commons);
  assert.deepEqual(photos, [{ src: 'https://upload.wikimedia.org/thumb/x.jpg', page: 'https://commons.wikimedia.org/wiki/File:Etna_at_dawn.jpg', title: 'Etna at dawn', author: 'Example & Author', license: 'CC BY-SA 4.0' }]);
  const found = await findPlace('etna', { fetch: async (url) => ({ ok: true, json: async () => (url.includes('commons') ? commons : wikipedia) }) });
  assert.equal(found.photos.length, 1);
  assert.equal(found.live, true);
  assert.match(wikipediaUrl('a b&c'), /origin=\*|origin=%2A/);
  assert.match(photosUrl(1, 2), /ggscoord=1%7C2/);
});

test('places: the empty pronunciation that Wikipedia leaves in the text goes away', () => {
  assert.equal(tidy('Kyoto ( or ; Japanese: 京都) is a city'), 'Kyoto (Japanese: 京都) is a city');
  assert.equal(tidy('Matera ( ) is a city (in Italy)'), 'Matera is a city (in Italy)');
  assert.equal(tidy(undefined), '');
});

test('places: without network the short list answers', async () => {
  const offline = { fetch: async () => { throw new Error('offline'); } };
  await assert.rejects(findPlace('Kyoto', offline), /Wikipedia does not answer/, 'a service that is down is not "no such place"');
  assert.equal(await findPlace('zzz', { fetch: async () => ({ ok: true, json: async () => ({}) }) }), null);
  assert.equal((await findPlace('Tokyo', offline)).live, false);
});

test('sun: noon in London at 12 UTC, dusk is east of noon', () => {
  assert.equal(sunLongitude(new Date('2026-12-24T12:00:00Z')), 0);
  assert.equal(sunLongitude(new Date('2026-12-24T18:00:00Z')), -90);
  for (let h = 0; h < 24; h++) { const lon = duskView(new Date(Date.UTC(2026, 0, 1, h))); assert.ok(lon >= -180 && lon <= 180, h + ' h'); }
});
