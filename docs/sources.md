# Sources

Checked on 24 December 2026. Everything here is read by the visitor's browser: there is no server in between, and no key.

## Data

| Layer | Service | Address | Terms | How often |
|---|---|---|---|---|
| Earthquakes | U.S. Geological Survey, [GeoJSON feed](https://earthquake.usgs.gov/earthquakes/feed/v1.0/geojson.php) | `earthquake.usgs.gov` | [U.S. public domain](https://www.usgs.gov/faqs/are-usgs-reportspublications-copyrighted), credit requested. The feed page says it is "intended to be used as a programatic interface for applications" | Every 5 minutes while the layer is on. The feed changes every minute |
| Natural events | NASA [EONET v3](https://eonet.gsfc.nasa.gov/docs/v3) | `eonet.gsfc.nasa.gov` | Open, no key. Curated for browsing: NASA says it "should not be regarded as an official source for precise spatial or temporal data" | Every 60 minutes |
| Places, text | Wikipedia, [API with `origin=*`](https://www.mediawiki.org/wiki/API:Cross-site_requests) | `en.wikipedia.org` | Text CC BY-SA 4.0: the card links to the article and names the licence | One call per search |
| Places, photos | Wikimedia Commons | `commons.wikimedia.org`, `upload.wikimedia.org`, `thumb.wikimedia.org` | Each photo has its own licence. Photos without a clear free licence are skipped, the others show author and licence | One call per search |

## Pictures loaded while you use the globe

| Picture | Service | Address | Terms |
|---|---|---|---|
| Satellite detail, below 9,000 km | [EOxCloudless 2016](https://cloudless.eox.at) by EOX | `tiles.maps.eox.at` | CC BY 4.0, for 2016 only. From 2018 on it is non-commercial (CC BY-NC-SA): do not change the year in the address. EOX limits the rate of requests |
| Mountains | [Terrain Tiles](https://registry.opendata.aws/terrain-tiles) on AWS Open Data | `s3.amazonaws.com` | Open data from many agencies. The [credits](https://github.com/tilezen/joerd/blob/master/docs/attribution.md) are in `THIRD_PARTY_NOTICES.md` |
| Clouds and rain | [NASA GIBS](https://www.earthdata.nasa.gov/gibs): VIIRS NOAA-20 of yesterday, GPM IMERG every half hour | `gibs.earthdata.nasa.gov` | Free and open, credit requested |

## Pictures inside the repository

| File | What it is | Terms |
|---|---|---|
| `assets/earth-day.jpg` | NASA [Blue Marble: Next Generation, with topography and bathymetry](https://science.nasa.gov/earth/earth-observatory/blue-marble-next-generation/base-topography-bathymetry), 4096×2048 | [NASA media guidelines](https://www.nasa.gov/nasa-brand-center/images-and-media/): generally no copyright in the United States, credit NASA, no suggestion of endorsement |
| `assets/earth-night.jpg` | NASA [Black Marble 2016](https://science.nasa.gov/earth/earth-observatory/earth-at-night/maps), 4096×2048. Changed: darker land, brighter lights (`scripts/night-texture.py`) | Same |

Both were taken from the npm package `three-globe` 2.45.7 (MIT), which ships them among its examples.

`src/snapshot.js` is the copy used when a service does not answer. Real records: 56 earthquakes read on 23 December 2026 and 20 events read on 21 December 2026. The raw lines are in `scripts/snapshot-data.txt`.

## What each service sees

A browser that asks for a picture shows its IP address to the server that has it. If you put this globe on a public page, say it in your privacy notice. With `offline: true` nothing is asked to anyone.

The other addresses in the code (`cesium.com`, `github.com`, `science.nasa.gov`, `www.earthdata.nasa.gov`, `cloudless.eox.at`) are links in the credits: the browser opens them only after a click.

## Left out

This globe was a page of a private application, with a server behind it. These layers stayed there:

| Layer | Reason |
|---|---|
| Flights (adsb.lol) | Their API project was archived in November 2026 and announces a key for the future. No word on use from a browser |
| Weather of a point (MET Norway) | Their [terms](https://api.met.no/doc/TermsOfService) say that browsers should not contact the API directly, except from low-volume sites. A library cannot promise that |
| Ships, webcams | They need a key |
| Conflicts in the news (GDELT) | Zipped files, every 15 minutes: a server has to open them |
| Exchange rates, television channels | Not about the planet |
| Cesium ion terrain and pictures | They need an account and a token |

## Your own source

```js
createGlobe('#globe', {
  layers: ['buoys'],
  sources: {
    buoys: {
      title: 'Buoys',
      url: () => 'https://example.com/buoys.json',      // must allow calls from other sites (CORS)
      everyMinutes: 15,
      parse: (json) => json.map((b) => ({ id: b.id, lat: b.lat, lon: b.lon, title: b.name })),
      style: () => ({ size: 9, color: '#4be3c1' }),
      credit: { text: 'Example Institute', url: 'https://example.com' },
      snapshot: { takenAt: '2026-12-24', points: [] },  // what to show when it does not answer
    },
  },
});
```
