# live-earth-globe

A 3D Earth for the browser that shows what is happening now: earthquakes, wildfires, storms, volcanoes, rain, clouds, and where it is day or night. No API key, no account, no server.

**[Open the demo](https://pietrolizziodev.github.io/live-earth-globe/)**, or run it on your computer (Node.js 20 or newer):

```bash
npx github:pietrolizziodev/live-earth-globe
```

Without Node.js: download the repository and double-click `index.html`.

![The Atlantic at dusk on 28 December 2026: a cyclone, rain, wildfires and earthquakes](media/preview.jpg)

![The Matterhorn, with 10-metre satellite pictures and real mountains](media/close-up.jpg)

Pictures and [video](media/demo.mp4) come from the demo itself, with the live data of 28 December 2026.

## The problem

Globes like this usually need one of three things: a paid token for terrain and pictures, a server that collects the data, or a powerful computer that keeps drawing even when nobody is looking.

This one reads open sources directly from the browser. When the earthquake or the natural events service does not answer, it shows a copy saved in the repository and tells you so, with the date. When you stop touching it, it stops drawing.

## What you can do

- Turn on and off **earthquakes** (USGS, magnitude 4.5 and up, last 7 days), **natural events** (NASA EONET), **clouds** and **rain** (NASA satellites), and **city lights** on the dark side.
- Search a place: "Etna", "Kyoto", or coordinates. The camera goes down to the ground, with 10-metre satellite pictures and real mountains, next to a short text and a free photo from Wikipedia.
- Click a dot, or a line of the list, to know what it is and open the original page.
- Take the tour: the strongest earthquake of the week, a storm, a volcano.
- Use a mouse, a finger or the keyboard.

## Use it in your own system

| You have | Do this |
|---|---|
| A site where you can paste HTML (WordPress, a wiki, a dashboard) | `<iframe src="https://pietrolizziodev.github.io/live-earth-globe/?layers=earthquakes" width="100%" height="600" style="border:0"></iframe>`. For steady use, publish your own copy ([see below](#publish-the-demo)) and put its address |
| A web page of yours | Copy `dist/`, `assets/` and `vendor/` next to it and use the code below |
| A project with a bundler (Vite, webpack) | `npm install github:pietrolizziodev/live-earth-globe cesium`, then [this](#with-a-bundler) |
| Your own data: sensors, vehicles, shops | Write a source of ten lines: [example](docs/sources.md#your-own-source) |

### In a page

```html
<div id="globe" style="height: 80vh"></div>
<p id="credits"></p>

<script>window.CESIUM_BASE_URL = 'vendor/cesium/';</script>
<script src="vendor/cesium/Cesium.js"></script>
<script src="dist/live-earth-globe.js"></script>
<script>
  const globe = LiveEarthGlobe.createGlobe('#globe', {
    layers: ['earthquakes', 'clouds'],
    textures: { day: 'assets/earth-day.jpg', night: 'assets/earth-night.jpg' },
    slimCesium: true,
  });
  globe.on('pick', (layer, point) => console.log(layer, point.title));
  globe.on('data', () => { document.querySelector('#credits').textContent = globe.credits().map((c) => c.text).join(' · '); });
</script>
```

| Method | What it does |
|---|---|
| `setLayer(name, on)` | `earthquakes`, `events`, `clouds`, `rain`, `lights`, or a source of yours |
| `flyTo(lat, lon, { height, seconds, tilt })` | Moves the camera, resolves when it arrives |
| `goTo('Mount Etna')` | Finds a place, flies there, returns text and photos |
| `data(name)` | `{ points, live, takenAt, error }`: `live` is false when you are looking at the saved copy |
| `credits()` | What you have to write on the page for what is on screen. Some licences require it |
| `on('pick' \| 'move' \| 'data' \| 'imagery', fn)` | Events. Returns a function that stops listening |
| `pause()`, `resume()`, `destroy()` | For pages with more than a globe |
| `measureFps()` | Frames per second, with [this method](docs/fps.md) |

Options: `layers`, `lat`, `lon`, `height`, `time` (any date, to see its light), `quality` (`high`, `medium`, `phone`, `minimal`), `idleMs`, `offline`, `sources`. 

The demo reads some of them from the address: `index.html?layers=earthquakes,rain&time=2026-06-21T12:00Z`.

### With a bundler

Tested with Vite 8.

```js
import * as Cesium from 'cesium';
import { createGlobe } from 'live-earth-globe';
import day from 'live-earth-globe/assets/earth-day.jpg?url';
import night from 'live-earth-globe/assets/earth-night.jpg?url';

createGlobe('#globe', { Cesium, textures: { day, night } });
```

Cesium looks for its own files at `window.CESIUM_BASE_URL`: copy `node_modules/cesium/Build/Cesium` into `public/cesium` and set it to `/cesium/` before the import.

The box needs a height: the globe fills it.

## How it works

```mermaid
flowchart LR
  U[USGS] --> L[load.js<br/>live, or the saved copy]
  N[NASA EONET] --> L
  L --> E[engine.js<br/>CesiumJS]
  P[Pictures in the repository] --> E
  S[Satellite tiles, mountains,<br/>clouds, rain] --> E
  W[Wikipedia, Commons] --> F[places.js] --> E
  Q[quality.js<br/>what can this device draw?] --> E
  E --> D[Your page]
```

| File | Job |
|---|---|
| `src/engine.js` | Scene, sun, layers of pictures, camera, and the loop that falls asleep |
| `src/sources.js` | The data layers: address, how to read the answer, how a point looks, credits |
| `src/load.js`, `src/snapshot.js` | Live data, or the saved copy with its date |
| `src/terrain.js` | Turns the colours of open terrain tiles into heights |
| `src/places.js` | Search, with a list of 51 places that works offline |
| `src/quality.js` | Chooses between four levels from what the device says about itself |

## Choices

- **CesiumJS without Cesium ion.** The library is open source, but its default pictures and terrain need an account. Here the pictures come from EOX and NASA, and the mountains from open terrain tiles, decoded in the browser.
- **2016 satellite pictures.** EOX publishes a new mosaic every year. The 2016 one is under CC BY 4.0, the ones from 2018 on are for non-commercial use only. An older picture that anyone can use was the better choice.
- **A picture in the repository under everything.** From far away the globe uses only that: it appears at once and asks nothing to anyone. Satellite tiles fade in below 9,000 km.
- **It sleeps.** After 30 seconds without input the drawing loop stops: zero frames, no work for the graphics card.
- **Near the ground the sun does not matter.** Below 300 km light, clouds and night go away. If you search Tokyo when it is night there, you want to see Tokyo.
- **Discarded: flights, ships, weather, webcams.** They need a key, a server, or a promise on traffic that a library cannot make. The reasons are in [docs/sources.md](docs/sources.md).

## Limits

- It needs WebGL and downloads about 8 MB the first time (Cesium is 6.1 MB, 1.8 MB compressed by most servers).
- No 3D buildings: I found no free source for the whole world.
- Satellite pictures stop at 10 metres per pixel, and they are from 2016.
- EONET is curated by people. Many of its winter events are planned burns in the United States: the list puts them last.
- The stars are drawn, they are not a map of the sky.
- Clouds are a daily picture: near the pole that is in winter darkness there are none, and the edge is visible.
- Wikipedia limits how many requests an address can make. When it refuses, the page says so. Coordinates and the 51 places of the list still work. Sometimes the photo search is busy: then you get the text without a photo.
- Tested in Chromium only. The automatic tests replace the network with saved answers. `npm run test:live` uses the real services: on 28 December 2026 earthquakes, events, clouds, rain, satellite pictures and mountains all answered. Text and photos from Wikipedia were checked in the published demo.
- On a slow connection the first picture of the Earth takes a while (15 seconds in one test), and a close-up needs about 20 seconds to become sharp.
- Frames per second: 55.5 on average on a laptop with an integrated graphics card, in a small 404×610 window, with a few late frames. On a machine without a graphics card, 6.5 at 1280×720. A full-size window on a real graphics card is not measured yet. [Method, numbers, and how to measure yours](docs/fps.md).

## Run and test

```bash
npm start              # http://127.0.0.1:8080
npm ci                 # only for the commands below
npm test               # 22 checks: data formats, terrain maths, fallback, licences, secrets
npm run test:browser   # 51 checks in a real browser: no network, one service down, phone, keyboard, opened from disk
npm run test:live      # the same demo against the real services
npm run build          # after a change in src/
```

## Publish the demo

1. In the repository: Settings → Pages → Source: **GitHub Actions**.
2. Actions → **pages** → Run workflow.
3. The address appears in the run. Put it in the "Website" field of the repository.

If the page is public, say in your privacy notice that visitors' browsers contact the services in [docs/sources.md](docs/sources.md).

## Built with Claude Code

This globe started as a page of a private application of mine. I took it out, removed everything that needed a server or a login, and rebuilt the page around it. The code, the tests and these pages were written with Claude Code.

## Author

Pietro Lizzio, software developer: [LinkedIn](https://www.linkedin.com/in/pietrolizziodev). Questions or problems: [open an issue](https://github.com/pietrolizziodev/live-earth-globe/issues).

## License

Code: [MIT](LICENSE). CesiumJS is under Apache 2.0. Data and pictures have their own terms: [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
