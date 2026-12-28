// Answers in the shape the real services use, made from the saved records. Used by the unit tests and by the browser tests.
import { deflateSync } from 'node:zlib';
import { snapshot } from '../../src/snapshot.js';

export const usgs = (points = snapshot.earthquakes.points) => ({ type: 'FeatureCollection', metadata: { generated: Date.now(), count: points.length }, features: points.map((p) => ({ type: 'Feature', id: p.id, properties: { mag: p.mag, place: p.title, time: p.time, url: p.url, type: 'earthquake' }, geometry: { type: 'Point', coordinates: [p.lon, p.lat, p.depth] } })) });
export const eonet = (points = snapshot.events.points) => ({ title: 'EONET Events', events: points.map((p) => ({ id: p.id, title: p.title, description: null, link: p.url, closed: null, categories: [{ id: p.kind, title: p.kind }], sources: [{ id: 'TEST', url: p.url }], geometry: [{ magnitudeValue: 1, magnitudeUnit: 'old', date: '2020-01-01T00:00:00Z', type: 'Point', coordinates: [0, 0] }, { magnitudeValue: p.amount, magnitudeUnit: p.unit || null, date: new Date(p.time).toISOString(), type: 'Point', coordinates: [p.lon, p.lat] }] })) });
export const wikipedia = { query: { pages: [
  { pageid: 1, title: 'Etna (disambiguation)', index: 1, extract: 'Etna may refer to...' },
  { pageid: 2, title: 'Mount Etna', index: 2, extract: 'Mount Etna is an active stratovolcano on the east coast of Sicily, Italy.', description: 'Volcano in Italy', fullurl: 'https://en.wikipedia.org/wiki/Mount_Etna', coordinates: [{ lat: 37.751, lon: 14.993, primary: true, globe: 'earth', dim: 30000 }] },
] } };
export const commons = { query: { pages: [
  { title: 'File:Etna at dawn.jpg', imageinfo: [{ mime: 'image/jpeg', width: 3000, url: 'https://upload.wikimedia.org/x.jpg', thumburl: 'https://upload.wikimedia.org/thumb/x.jpg', descriptionurl: 'https://commons.wikimedia.org/wiki/File:Etna_at_dawn.jpg', extmetadata: { ObjectName: { value: 'Etna at dawn' }, Artist: { value: '<a href="//x">Example &amp; Author</a>' }, LicenseShortName: { value: 'CC BY-SA 4.0' } } }] },
  { title: 'File:Logo.svg', imageinfo: [{ mime: 'image/svg+xml', width: 3000, url: 'https://upload.wikimedia.org/l.svg', extmetadata: { LicenseShortName: { value: 'CC0' } } }] },
  { title: 'File:Unclear.jpg', imageinfo: [{ mime: 'image/jpeg', width: 3000, url: 'https://upload.wikimedia.org/u.jpg', extmetadata: {} }] },
] } };

// A 256 x 256 PNG of one colour: enough to play the part of a map tile, or of a terrain tile with one height.
export function png([r, g, b, a = 255]) {
  const crcTable = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
  const crc = (buffer) => { let c = 0xffffffff; for (const byte of buffer) c = crcTable[(c ^ byte) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  const chunk = (type, data) => { const body = Buffer.concat([Buffer.from(type), data]); const out = Buffer.alloc(body.length + 8); out.writeUInt32BE(data.length, 0); body.copy(out, 4); out.writeUInt32BE(crc(body), body.length + 4); return out; };
  const header = Buffer.alloc(13); header.writeUInt32BE(256, 0); header.writeUInt32BE(256, 4); header.set([8, 6, 0, 0, 0], 8);
  const row = Buffer.concat([Buffer.from([0]), Buffer.alloc(1024, Buffer.from([r, g, b, a]))]);
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', header), chunk('IDAT', deflateSync(Buffer.concat(Array(256).fill(row)))), chunk('IEND', Buffer.alloc(0))]);
}
export const heightColour = (metres) => { const v = metres + 32768; return [Math.floor(v / 256), Math.floor(v % 256), Math.round((v % 1) * 256)]; };
