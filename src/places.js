// "Take me to..." : Wikipedia answers with a text and a position, Wikimedia Commons with free photos taken nearby.
// Without network a short list of well-known places still works.
const strip = (html) => String(html ?? '').replace(/<[^>]*>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#0?39;/g, "'").replace(/\s+/g, ' ').trim();
const web = (url) => (typeof url === 'string' && /^https:\/\//.test(url) ? url : '');

// name, latitude, longitude, width of the view in km
const KNOWN = [
  ['Amazon River', -3.1, -60.0, 1500], ['Amsterdam', 52.37, 4.9, 40], ['Athens', 37.98, 23.73, 40], ['Bangkok', 13.75, 100.5, 60], ['Barcelona', 41.39, 2.17, 40], ['Beijing', 39.9, 116.4, 60], ['Berlin', 52.52, 13.4, 50],
  ['Buenos Aires', -34.6, -58.38, 60], ['Cairo', 30.04, 31.24, 60], ['Cape Town', -33.92, 18.42, 60], ['Chicago', 41.88, -87.63, 60], ['Dubai', 25.2, 55.27, 60], ['Everest', 27.988, 86.925, 40], ['Fuji', 35.361, 138.727, 40],
  ['Grand Canyon', 36.1, -112.11, 80], ['Great Barrier Reef', -18.29, 147.7, 900], ['Hawaii', 20.6, -157.0, 700], ['Himalaya', 28.6, 84.0, 1200], ['Hong Kong', 22.3, 114.17, 50], ['Iceland', 64.9, -18.6, 700], ['Istanbul', 41.01, 28.98, 60],
  ['Jakarta', -6.2, 106.83, 60], ['Lagos', 6.45, 3.4, 60], ['Lisbon', 38.72, -9.14, 40], ['London', 51.507, -0.128, 50], ['Los Angeles', 34.05, -118.24, 80], ['Madrid', 40.42, -3.7, 50], ['Matterhorn', 45.976, 7.658, 25], ['Mexico City', 19.43, -99.13, 60],
  ['Mount Etna', 37.751, 14.993, 40], ['Mount Kilimanjaro', -3.07, 37.355, 60], ['Mumbai', 19.08, 72.88, 60], ['Nairobi', -1.29, 36.82, 50], ['New York', 40.71, -74.0, 60], ['Nile Delta', 30.9, 31.1, 400], ['Panama Canal', 9.12, -79.75, 90], ['Paris', 48.857, 2.352, 40],
  ['Patagonia', -49.3, -72.9, 700], ['Rio de Janeiro', -22.91, -43.2, 50], ['Rome', 41.9, 12.5, 40], ['Sahara', 23.4, 12.0, 2600], ['San Francisco', 37.77, -122.42, 60], ['Santorini', 36.4, 25.43, 40], ['Seoul', 37.57, 126.98, 50], ['Shanghai', 31.23, 121.47, 60],
  ['Singapore', 1.35, 103.82, 50], ['Suez Canal', 30.5, 32.34, 200], ['Sydney', -33.87, 151.21, 50], ['Tokyo', 35.68, 139.77, 70], ['Venice', 45.44, 12.33, 30], ['Vesuvius', 40.821, 14.426, 25],
];
const plain = (t) => String(t).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();
export const knownPlaces = KNOWN.map((k) => k[0]);
export function findKnown(query) {
  const q = plain(query);
  if (q.length < 2) return null;
  const hit = KNOWN.find((k) => plain(k[0]) === q) || KNOWN.find((k) => plain(k[0]).startsWith(q)) || KNOWN.find((k) => plain(k[0]).split(' ').includes(q));
  return hit ? { title: hit[0], lat: hit[1], lon: hit[2], viewKm: hit[3], about: '', url: '', photos: [], live: false } : null;
}

export function parseCoordinates(query) {
  const m = String(query).match(/^\s*(-?\d{1,2}(?:\.\d+)?)\s*[,; ]\s*(-?\d{1,3}(?:\.\d+)?)\s*$/);
  if (!m || Math.abs(m[1]) > 90 || Math.abs(m[2]) > 180) return null;
  const [lat, lon] = [Number(m[1]), Number(m[2])];
  return { title: lat + ', ' + lon, lat, lon, viewKm: 60, about: '', url: '', photos: [], live: false };
}

export const wikipediaUrl = (query, lang = 'en') => `https://${lang}.wikipedia.org/w/api.php?` + new URLSearchParams({
  action: 'query', format: 'json', formatversion: '2', origin: '*', generator: 'search', gsrsearch: query, gsrlimit: '5',
  prop: 'extracts|coordinates|description|info', exintro: '1', explaintext: '1', exlimit: '5', colimit: '5', coprop: 'type|dim', inprop: 'url',
});
export const photosUrl = (lat, lon, radius = 3000) => 'https://commons.wikimedia.org/w/api.php?' + new URLSearchParams({
  action: 'query', format: 'json', formatversion: '2', origin: '*', generator: 'geosearch', ggsnamespace: '6', ggslimit: '20', ggsradius: String(radius), ggscoord: lat + '|' + lon,
  prop: 'imageinfo', iiprop: 'url|extmetadata|mime|size', iiurlwidth: '640',
});

// The plain text of Wikipedia keeps the brackets of the pronunciation, but not what was inside: "Kyoto ( or ; Japanese: ...".
export const tidy = (text) => String(text ?? '').replace(/\(\s*(?:(?:or|and|,|;)\s*)+/g, '(').replace(/\s*\(\s*\)/g, '');

// The first result that has a position. A country needs a wider view than a statue: Wikipedia gives the size in metres.
export function parsePlace(json) {
  const pages = [...(json?.query?.pages ?? [])].sort((a, b) => a.index - b.index);
  const page = pages.find((p) => p.coordinates?.[0]);
  if (!page) return null;
  const { lat, lon, dim } = page.coordinates[0];
  const viewKm = Math.min(4000, Math.max(6, (Number(dim) || 10000) / 1000 * 1.5));
  return { title: String(page.title), lat, lon, viewKm, about: tidy(page.extract).slice(0, 700), description: String(page.description ?? ''), url: web(page.fullurl), photos: [], live: true };
}

// Only photos with a free licence, always with author and licence, because that is what the licences ask for.
export function parsePhotos(json) {
  return (json?.query?.pages ?? []).map((p) => {
    const info = p.imageinfo?.[0];
    const meta = (key) => strip(info?.extmetadata?.[key]?.value);
    return info && { src: web(info.thumburl || info.url), page: web(info.descriptionurl), title: meta('ObjectName') || strip(String(p.title).replace(/^File:/, '').replace(/\.\w+$/, '')), author: meta('Artist').slice(0, 80) || 'unknown author', license: meta('LicenseShortName'), ok: /^image\/(jpeg|png|webp)$/.test(info.mime) && info.width >= 640 };
  }).filter((p) => p && p.ok && p.src && p.license && !/fair use|non-?free/i.test(p.license)).slice(0, 6).map(({ ok, ...photo }) => photo);
}

export async function findPlace(query, { fetch: request = globalThis.fetch, lang = 'en', timeoutMs = 9000 } = {}) {
  const text = String(query ?? '').trim().slice(0, 100);
  if (!text) return null;
  const point = parseCoordinates(text);
  if (point) return point;
  const get = async (url) => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try { const r = await request(url, { signal: controller.signal, credentials: 'omit' }); if (!r.ok) throw new Error('HTTP ' + r.status); return await r.json(); } finally { clearTimeout(timer); }
  };
  try {
    const place = parsePlace(await get(wikipediaUrl(text, lang)));
    if (!place) return findKnown(text);
    place.photos = await get(photosUrl(place.lat, place.lon, place.viewKm > 100 ? 10000 : 3000)).then(parsePhotos, () => []);
    return place;
  } catch (error) {
    const known = findKnown(text);
    if (known) return { ...known, noAnswer: true };
    throw new Error('Wikipedia does not answer: ' + (error?.message || error)); // not the same as "no such place"
  }
}
