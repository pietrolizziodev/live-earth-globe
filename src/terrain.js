// Real mountains without a paid terrain service: AWS Terrain Tiles store the height of each pixel in its colour.
// Cesium wants heights on a latitude/longitude grid, the tiles are in web mercator: this file does the conversion.
export const TERRAIN_URL = 'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png';
const MAX_LAT = 85.0511;

// height in metres = R * 256 + G + B / 256 - 32768
export const decodeHeight = (r, g, b) => r * 256 + g + b / 256 - 32768;

// Which tile, and which pixel of it, holds this point. Null beyond the limit of web mercator.
export function locate(lon, lat, z) {
  if (Math.abs(lat) > MAX_LAT) return null;
  const n = 2 ** z;
  const rad = (lat * Math.PI) / 180;
  const fx = ((lon + 180) / 360) * n;
  const fy = ((1 - Math.log(Math.tan(rad) + 1 / Math.cos(rad)) / Math.PI) / 2) * n;
  const x = Math.min(n - 1, Math.max(0, Math.floor(fx)));
  const y = Math.min(n - 1, Math.max(0, Math.floor(fy)));
  const pixel = (f, t) => Math.min(255, Math.max(0, Math.floor((f - t) * 256)));
  return { x, y, px: pixel(fx, x), py: pixel(fy, y) };
}

async function fetchPixels(url) {
  const response = await fetch(url, { mode: 'cors' });
  if (!response.ok) throw new Error('HTTP ' + response.status);
  const bitmap = await createImageBitmap(await response.blob());
  const canvas = new OffscreenCanvas(256, 256);
  const context = canvas.getContext('2d', { willReadFrequently: true });
  context.drawImage(bitmap, 0, 0);
  bitmap.close?.();
  return context.getImageData(0, 0, 256, 256).data;
}

// size x size heights for one Cesium tile. A missing tile counts as sea level, so a dead server gives a smooth globe.
export async function heightsFor({ west, south, east, north }, level, size, pixelsOf) {
  const z = Math.min(12, Math.max(1, level + 1));
  const points = [];
  const tiles = new Map();
  for (let j = 0; j < size; j++) {
    const lat = north - ((north - south) * j) / (size - 1);
    for (let i = 0; i < size; i++) {
      const at = locate(west + ((east - west) * i) / (size - 1), lat, z);
      points.push(at);
      if (at) { const key = `${z}/${at.x}/${at.y}`; at.key = key; if (!tiles.has(key)) tiles.set(key, pixelsOf(z, at.x, at.y)); }
    }
  }
  const data = new Map(await Promise.all([...tiles].map(async ([key, pending]) => [key, await pending])));
  return Float32Array.from(points, (at) => {
    const pixels = at && data.get(at.key);
    if (!pixels) return 0;
    const o = (at.py * 256 + at.px) * 4;
    return Math.max(-500, decodeHeight(pixels[o], pixels[o + 1], pixels[o + 2])); // the sea floor is never visible
  });
}

export function createTerrain(Cesium, { maxLevel, url = TERRAIN_URL, size = 33, onResult = () => {} }) {
  const cache = new Map();
  const pixelsOf = (z, x, y) => {
    const key = `${z}/${x}/${y}`;
    if (!cache.has(key)) {
      cache.set(key, fetchPixels(url.replace('{z}', z).replace('{x}', x).replace('{y}', y)).then((p) => { onResult(true); return p; }, () => { onResult(false); return null; }));
      if (cache.size > 96) cache.delete(cache.keys().next().value);
    }
    return cache.get(key);
  };
  const tilingScheme = new Cesium.GeographicTilingScheme();
  const degrees = Cesium.Math.toDegrees;
  const provider = new Cesium.CustomHeightmapTerrainProvider({
    width: size,
    height: size,
    tilingScheme,
    callback: (x, y, level) => {
      if (level < 2) return new Float32Array(size * size); // from far away the Earth is smooth: nothing to download
      const r = tilingScheme.tileXYToRectangle(x, y, level);
      return heightsFor({ west: degrees(r.west), south: degrees(r.south), east: degrees(r.east), north: degrees(r.north) }, level, size, pixelsOf);
    },
  });
  // Below the last level Cesium stretches the parent tile. It has to be told here: an empty answer from the callback means
  // "ask again later", so it would ask forever, never load the sharp pictures, and never let the globe sleep.
  provider.getTileDataAvailable = (x, y, level) => level <= maxLevel;
  // The height of one point, from the data. The drawn surface is too rough for this until the camera is close.
  provider.heightAt = async (lon, lat) => {
    const at = locate(lon, lat, 10);
    const pixels = at && (await pixelsOf(10, at.x, at.y));
    if (!pixels) return 0;
    const o = (at.py * 256 + at.px) * 4;
    return Math.max(-500, decodeHeight(pixels[o], pixels[o + 1], pixels[o + 2]));
  };
  return provider;
}
