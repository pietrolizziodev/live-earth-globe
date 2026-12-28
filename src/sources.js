// The data layers. Each one says where it reads, how to turn the answer into points, and how to describe a point.
// `parse` is pure: the unit tests run it on saved answers. Licences and check dates are in docs/sources.md.
import { snapshot } from './snapshot.js';

const finite = (v) => typeof v === 'number' && Number.isFinite(v);
const onEarth = (lat, lon) => finite(lat) && finite(lon) && Math.abs(lat) <= 90 && Math.abs(lon) <= 180;
const web = (url) => (typeof url === 'string' && /^https:\/\//.test(url) ? url : '');

export const EVENT_KINDS = {
  wildfires: ['Wildfire', '#ff7a2f'], volcanoes: ['Volcano', '#ff4d5e'], severeStorms: ['Storm', '#9d8cff'], floods: ['Flood', '#3fa9ff'],
  seaLakeIce: ['Ice', '#d9f1ff'], landslides: ['Landslide', '#c58b5a'], dustHaze: ['Dust and haze', '#e2c48d'], snow: ['Snow', '#ffffff'],
  drought: ['Drought', '#d8a13a'], tempExtremes: ['Extreme temperature', '#ff9ecb'], waterColor: ['Water colour', '#53d8b8'], manmade: ['Man-made', '#b9c0cc'], earthquakes: ['Earthquake', '#ffc233'],
};

export const SOURCES = {
  earthquakes: {
    title: 'Earthquakes',
    hint: 'magnitude 4.5 and up, last 7 days',
    about: 'Every earthquake of magnitude 4.5 or more in the last seven days. The dot grows with the magnitude and fades with age.',
    credit: { text: 'U.S. Geological Survey', url: 'https://earthquake.usgs.gov/earthquakes/feed/' },
    color: '#ffc233',
    url: () => 'https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/4.5_week.geojson',
    everyMinutes: 5,
    snapshot: snapshot.earthquakes,
    parse: (json) => (json?.features ?? []).map((f) => ({
      id: String(f?.id ?? ''), lon: f?.geometry?.coordinates?.[0], lat: f?.geometry?.coordinates?.[1], depth: f?.geometry?.coordinates?.[2] ?? null,
      mag: f?.properties?.mag, title: String(f?.properties?.place || 'Unknown place'), time: f?.properties?.time ?? null, url: web(f?.properties?.url),
    })).filter((p) => p.id && onEarth(p.lat, p.lon) && finite(p.mag)),
    style: (p, now) => ({ size: 5 + Math.max(0, p.mag - 4) * 5.5, color: '#ffc233', alpha: now - p.time < 86400000 ? 0.95 : 0.6 }),
    rank: (a, b) => b.mag - a.mag,
    label: (p) => ({ value: 'M ' + p.mag.toFixed(1), name: p.title }),
    card: (p) => ({ title: 'Magnitude ' + p.mag.toFixed(1), lines: [p.title, finite(p.depth) ? 'Depth ' + Math.round(p.depth) + ' km' : ''], time: p.time, url: p.url, link: 'Open the USGS page' }),
  },
  events: {
    title: 'Natural events',
    hint: 'fires, storms, volcanoes, ice',
    about: 'Open events tracked by NASA: wildfires, storms, volcanoes, floods, ice. Curated for browsing, not an official source for exact places and times.',
    credit: { text: 'NASA EONET', url: 'https://eonet.gsfc.nasa.gov/' },
    color: '#ff7a2f',
    url: () => 'https://eonet.gsfc.nasa.gov/api/v3/events?status=open&days=30&limit=300',
    everyMinutes: 60,
    snapshot: snapshot.events,
    parse: (json) => (json?.events ?? []).map((e) => {
      const last = (e?.geometry ?? []).filter((g) => g?.type === 'Point').at(-1);
      return {
        id: String(e?.id ?? ''), kind: String(e?.categories?.[0]?.id ?? ''), title: String(e?.title || 'Event'), lon: last?.coordinates?.[0], lat: last?.coordinates?.[1],
        time: last ? Date.parse(last.date) || null : null, amount: last?.magnitudeValue ?? null, unit: String(last?.magnitudeUnit ?? ''), url: web(e?.sources?.[0]?.url),
      };
    }).filter((p) => p.id && onEarth(p.lat, p.lon)),
    style: (p) => ({ size: p.kind === 'severeStorms' ? 13 : 10, color: (EVENT_KINDS[p.kind] ?? ['', '#ff7a2f'])[1], alpha: 0.95 }),
    // Planned burns are most of the list and the least interesting part of it: they come last.
    rank: (a, b) => /^prescribed/i.test(a.title) - /^prescribed/i.test(b.title) || (b.time ?? 0) - (a.time ?? 0),
    label: (p) => ({ value: (EVENT_KINDS[p.kind] ?? ['Event'])[0], name: p.title }),
    card: (p) => ({ title: p.title, lines: [(EVENT_KINDS[p.kind] ?? ['Event'])[0], p.amount != null ? Number(p.amount).toLocaleString('en') + ' ' + p.unit : ''], time: p.time, url: p.url, link: 'Open the source' }),
  },
};

// Pictures drawn on the globe. They come from the network and have no copy inside the repository.
export const IMAGERY = {
  detail: { title: 'Satellite detail', credit: { text: 'EOxCloudless by EOX IT Services GmbH (Contains modified Copernicus Sentinel data 2016 & 2017), CC BY 4.0', url: 'https://cloudless.eox.at' } },
  terrain: { title: 'Mountains', credit: { text: 'Terrain Tiles (Mapzen, AWS Open Data; list of data sources)', url: 'https://github.com/tilezen/joerd/blob/master/docs/attribution.md' } },
  clouds: { title: 'Clouds', hint: 'yesterday, from space', about: 'What the VIIRS instrument on the NOAA-20 satellite photographed yesterday. It hides when you come close.', color: '#e8f1ff', credit: { text: 'NASA GIBS, VIIRS NOAA-20', url: 'https://www.earthdata.nasa.gov/gibs' } },
  rain: { title: 'Rain', hint: 'last satellite estimate', about: 'Rain and snow estimated by the GPM satellites (IMERG), a new picture every half hour.', color: '#46b4ff', credit: { text: 'NASA GIBS, GPM IMERG', url: 'https://www.earthdata.nasa.gov/gibs' } },
  lights: { title: 'City lights', hint: 'on the dark side', about: 'Night lights photographed in 2016. You see them where it is night right now.', color: '#ffd98a', credit: { text: 'NASA Black Marble', url: 'https://science.nasa.gov/earth/earth-observatory/earth-at-night/maps' } },
};
export const BASE_CREDITS = [{ text: 'NASA Blue Marble', url: 'https://science.nasa.gov/earth/earth-observatory/blue-marble-next-generation/base-topography-bathymetry' }, { text: 'CesiumJS', url: 'https://cesium.com/platform/cesiumjs/' }];
