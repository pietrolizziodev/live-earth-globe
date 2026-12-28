// The 3D scene. It uses CesiumJS without a Cesium ion token: every picture comes from open sources or from this repository.
// Two rules keep it light. It draws only when something changed. After 30 seconds without input it stops completely.
import { createTerrain } from './terrain.js';
import { LEVELS, pickQuality, readDevice } from './quality.js';
import { starFaces } from './stars.js';

const EOX = 'https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless_3857/default/g/{z}/{y}/{x}.jpg'; // 2016: the edition under CC BY 4.0
const GIBS = 'https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/';
const DAY = 86400000;
const NEAR = 3e5; // metres: below this height the sun no longer matters, you want to see the place
const LOW = 6e5; // metres: closer than this the built-in picture is only a blur, so you stop here until sharp pictures arrive
const clamp = (v) => Math.max(0, Math.min(1, v));

// The copy of Cesium in this repository is only the main file. Three things it would load from other files are not needed here:
// the drift of the Earth's axis (it moves sun and stars by a fraction of a degree), rough terrain heights, and a logo.
function withoutSideFiles(Cesium) {
  Cesium.Iau2006XysData.prototype.preload = () => Promise.resolve();
  Cesium.Iau2006XysData.prototype.computeXysRadians = (day, second, result) => Object.assign(result ?? {}, { x: 0, y: 0, s: 0 });
  Cesium.ApproximateTerrainHeights.initialize = () => Promise.resolve();
  Cesium.CreditDisplay.cesiumCredit = new Cesium.Credit('CesiumJS');
}

// Longitude where the sun is at its highest at this moment (within a few degrees), and a view from there towards the evening.
export const sunLongitude = (date) => { const h = date.getUTCHours() + date.getUTCMinutes() / 60; return (12 - h) * 15; };
export const duskView = (date) => { const lon = sunLongitude(date) + 48; return lon > 180 ? lon - 360 : lon; };

export function createEngine(container, options = {}) {
  const Cesium = options.Cesium ?? globalThis.Cesium;
  if (!Cesium) throw new Error('CesiumJS is not loaded. Add vendor/cesium/Cesium.js before this library, or pass { Cesium }.');
  const { textures = {}, idleMs = 30000, onPick, onMove, onImagery } = options;
  const measured = pickQuality(options.device ?? readDevice());
  const quality = typeof options.quality === 'string' ? { ...measured, level: options.quality, ...LEVELS[options.quality] } : { ...measured, ...(options.quality ?? {}) };
  const online = options.offline !== true;
  if (!online) quality.terrain = 0;
  const now = () => (options.time ? new Date(options.time) : new Date());
  Cesium.Ion.defaultAccessToken = '';
  if (options.slimCesium) withoutSideFiles(Cesium);

  const stage = document.createElement('div');
  stage.className = 'leg-stage';
  // The size is set here, not in a style sheet: the globe fills its box in any page. The box needs a height of its own.
  const fill = 'position:absolute;inset:0;width:100%;height:100%;';
  stage.style.cssText = fill;
  if (getComputedStyle(container).position === 'static') container.style.position = 'relative';
  container.appendChild(stage);
  const hidden = document.createElement('div'); // Cesium wants a place for its own credits. Ours are written by the page.
  const widget = new Cesium.CesiumWidget(stage, {
    baseLayer: false, creditContainer: hidden, creditViewport: hidden, skyBox: false,
    terrainProvider: quality.terrain ? createTerrain(Cesium, { maxLevel: quality.terrain, onResult: (ok) => report('terrain', ok) }) : new Cesium.EllipsoidTerrainProvider(),
    requestRenderMode: true, maximumRenderTimeChange: Infinity, useBrowserRecommendedResolution: true, msaaSamples: 1, shouldAnimate: false,
    contextOptions: { webgl: { antialias: false, powerPreference: quality.level === 'high' ? 'high-performance' : 'default' } },
  });
  widget.container.firstElementChild.style.cssText += fill;
  widget.canvas.style.cssText += fill;
  widget.resize();
  const { scene, camera } = { scene: widget.scene, camera: widget.scene.camera };
  const { globe } = scene;
  widget.resolutionScale = quality.scale;
  scene.postProcessStages.fxaa.enabled = quality.fxaa;
  scene.highDynamicRange = false;
  scene.fog.enabled = quality.fog;
  scene.backgroundColor = Cesium.Color.fromCssColorString('#000005');
  scene.skyBox = new Cesium.SkyBox({ sources: starFaces() });
  if (scene.moon) scene.moon.show = false;
  globe.baseColor = Cesium.Color.fromCssColorString('#0b1a33');
  globe.maximumScreenSpaceError = quality.screenError;
  globe.tileCacheSize = quality.tileCache;
  globe.enableLighting = true; // the real sun: day and night as they are right now
  globe.dynamicAtmosphereLighting = true;
  globe.dynamicAtmosphereLightingFromSun = true;
  globe.lightingFadeOutDistance = 1.5e6;
  globe.lightingFadeInDistance = 4e6;
  globe.depthTestAgainstTerrain = false; // points stay visible above mountains
  widget.clock.currentTime = Cesium.JulianDate.fromDate(now());

  // ---- pictures -------------------------------------------------------------------------------------------------
  const mercator = new Cesium.WebMercatorTilingScheme();
  const status = {}; // name -> { ok, failed }: how many answers arrived from each picture source
  function report(name, ok) {
    const s = (status[name] ??= { ok: 0, failed: 0 });
    s[ok ? 'ok' : 'failed']++;
    if (name === 'detail' && ok) scene.screenSpaceCameraController.minimumZoomDistance = 150;
    if (s.ok + s.failed === 1 || (ok && s.ok === 1)) onImagery?.(name, s.ok > 0);
  }
  // Is it worth going down to the ground? Only if the sharp pictures answer. Asks once, then remembers.
  async function hasDetail() {
    if (!online) return false;
    if (status.detail?.ok) return true;
    const url = EOX.replace('{z}', 0).replace('{y}', 0).replace('{x}', 0);
    const answer = await fetch(url, { mode: 'cors', signal: AbortSignal.timeout(5000) }).then((r) => r.ok, () => false);
    report('detail', answer);
    return answer;
  }
  function watch(name, provider) {
    const request = provider.requestImage.bind(provider);
    provider.requestImage = (...args) => { const p = request(...args); p?.then?.(() => report(name, true), () => report(name, false)); return p; };
    provider.errorEvent.addEventListener((e) => { e.retry = false; });
    return provider;
  }
  const picture = (url, width, height) => new Cesium.SingleTileImageryProvider({ url, tileWidth: width, tileHeight: height });
  const tiles = (name, url, maximumLevel) => watch(name, new Cesium.UrlTemplateImageryProvider({ url, tilingScheme: mercator, maximumLevel }));
  const add = (provider, set) => Object.assign(widget.imageryLayers.addImageryProvider(provider), set);

  // From far away: one picture from the repository, there at once and without network. Closer: Sentinel-2, 10 metres per pixel.
  if (textures.day) add(picture(textures.day, 4096, 2048), { brightness: 1.12, saturation: 1.08 });
  const detail = add(tiles('detail', EOX, 14), { show: false });
  const layers = {};
  const make = {
    clouds: () => add(tiles('clouds', GIBS + `VIIRS_NOAA20_CorrectedReflectance_TrueColor/default/${new Date(now() - DAY).toISOString().slice(0, 10)}/GoogleMapsCompatible_Level9/{z}/{y}/{x}.jpg`, 6), { alpha: 0.85, nightAlpha: 0.25, maximumTerrainLevel: 6 }),
    rain: () => add(watch('rain', new Cesium.WebMapServiceImageryProvider({ url: 'https://gibs.earthdata.nasa.gov/wms/epsg4326/best/wms.cgi', layers: 'IMERG_Precipitation_Rate_30min', parameters: { format: 'image/png', transparent: true, styles: '' }, tilingScheme: new Cesium.GeographicTilingScheme(), maximumLevel: 6 })), { alpha: 0.85 }),
    lights: () => (textures.night ? add(picture(textures.night, 4096, 2048), { dayAlpha: 0, nightAlpha: 1 }) : add(tiles('lights', GIBS + 'VIIRS_Black_Marble/default/2016-01-01/GoogleMapsCompatible_Level8/{z}/{y}/{x}.png', 8), { dayAlpha: 0, nightAlpha: 0.9, maximumTerrainLevel: 7 })),
  };
  function setImagery(name, on) {
    if (!make[name]) return false;
    if (!online && !(name === 'lights' && textures.night)) { if (on) report(name, false); return false; }
    if (on && !layers[name]) layers[name] = make[name]();
    if (!on && layers[name]) { widget.imageryLayers.remove(layers[name], true); delete layers[name]; delete status[name]; }
    followHeight(true);
    wake();
    return true;
  }

  // What you see depends on how high you are: sharp pictures fade in, sun, clouds, rain and night leave when you land.
  let lastHeight = 0;
  function followHeight(force) {
    const height = camera.positionCartographic.height;
    if (!force && Math.abs(height - lastHeight) < lastHeight * 0.005) return;
    lastHeight = height;
    detail.alpha = clamp((9e6 - height) / 3.5e6);
    detail.show = online && detail.alpha > 0;
    const near = height < NEAR;
    globe.enableLighting = !near;
    globe.showGroundAtmosphere = !near;
    for (const layer of Object.values(layers)) layer.show = !near;
  }
  scene.preRender.addEventListener(() => followHeight());

  // ---- drawing only when needed --------------------------------------------------------------------------------
  let active = true, lastInput = Date.now(), sleepTimer = 0, frames = 0, busy = 0;
  scene.postRender.addEventListener(() => { frames++; });
  function wake() {
    lastInput = Date.now();
    if (!active || document.hidden) return;
    widget.useDefaultRenderLoop = true;
    scene.requestRender();
    clearTimeout(sleepTimer);
    sleepTimer = setTimeout(trySleep, idleMs);
  }
  function trySleep() {
    const quiet = Date.now() - lastInput >= idleMs - 50 && !busy && globe.tilesLoaded;
    if (quiet) widget.useDefaultRenderLoop = false;
    else sleepTimer = setTimeout(trySleep, Math.min(idleMs, 5000));
  }
  const inputs = ['pointerdown', 'pointermove', 'wheel', 'touchstart', 'keydown'];
  const onInput = () => { if (!widget.useDefaultRenderLoop || Date.now() - lastInput > 1000) wake(); };
  inputs.forEach((t) => stage.addEventListener(t, onInput, { passive: true }));
  const onVisibility = () => { if (document.hidden) widget.useDefaultRenderLoop = false; else wake(); };
  document.addEventListener('visibilitychange', onVisibility);
  const sunTimer = setInterval(() => { if (!active || document.hidden) return; widget.clock.currentTime = Cesium.JulianDate.fromDate(now()); if (!widget.useDefaultRenderLoop) widget.render(); else scene.requestRender(); }, 60000);

  // ---- points ---------------------------------------------------------------------------------------------------
  const collections = {};
  function setPoints(name, points, style) {
    if (collections[name]) { scene.primitives.remove(collections[name]); delete collections[name]; }
    if (points?.length) {
      const c = new Cesium.PointPrimitiveCollection();
      const outline = Cesium.Color.fromCssColorString('#05070f').withAlpha(0.85);
      for (const p of points) {
        const s = style(p);
        c.add({ position: Cesium.Cartesian3.fromDegrees(p.lon, p.lat, (p.ground ?? 0) + 30), pixelSize: s.size, color: Cesium.Color.fromCssColorString(s.color).withAlpha(s.alpha ?? 0.95), outlineColor: outline, outlineWidth: 1.5, id: { layer: name, point: p } });
      }
      collections[name] = scene.primitives.add(c);
    }
    wake();
  }
  const mouse = new Cesium.ScreenSpaceEventHandler(scene.canvas);
  // A finger is wider than a mouse pointer: look around the touched pixel too.
  const at = (position) => scene.pick(position, quality.touchPick ?? 18, quality.touchPick ?? 18)?.id;
  mouse.setInputAction((e) => { const hit = at(e.position); if (hit?.layer) onPick?.(hit.layer, hit.point); wake(); }, Cesium.ScreenSpaceEventType.LEFT_CLICK);
  let lastHover = 0;
  mouse.setInputAction((e) => { if (Date.now() - lastHover < 80) return; lastHover = Date.now(); scene.canvas.style.cursor = at(e.endPosition)?.layer ? 'pointer' : 'grab'; }, Cesium.ScreenSpaceEventType.MOUSE_MOVE);

  // ---- camera ---------------------------------------------------------------------------------------------------
  const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
  function center() {
    const { clientWidth, clientHeight } = scene.canvas;
    const hit = camera.pickEllipsoid(new Cesium.Cartesian2(clientWidth / 2, clientHeight / 2), globe.ellipsoid);
    const c = hit ? Cesium.Cartographic.fromCartesian(hit) : camera.positionCartographic;
    return { lat: Cesium.Math.toDegrees(c.latitude), lon: Cesium.Math.toDegrees(c.longitude), height: camera.positionCartographic.height };
  }
  // Metres above the sea. Zero when the mountains are off or do not answer in time.
  async function groundAt(lat, lon) {
    const { heightAt } = widget.terrainProvider;
    return heightAt ? Promise.race([heightAt(lon, lat), new Promise((r) => setTimeout(r, 4000, 0))]) : 0;
  }
  // tilt: look at the place from the side, so mountains stand up. Otherwise from straight above.
  async function flyTo(lat, lon, { height = 2.2e6, seconds = 3, tilt = false } = {}) {
    wake();
    const duration = calm() ? 0 : seconds;
    busy++;
    const ground = tilt ? await groundAt(lat, lon) : 0;
    return new Promise((resolve) => {
      let ended = false;
      const end = () => { if (ended) return; ended = true; busy--; followHeight(true); wake(); resolve(); };
      const common = { duration, complete: end, cancel: end };
      if (tilt) {
        camera.flyToBoundingSphere(new Cesium.BoundingSphere(Cesium.Cartesian3.fromDegrees(lon, lat, ground), 10), { offset: new Cesium.HeadingPitchRange(0, -0.6, height), ...common });
      } else camera.flyTo({ destination: Cesium.Cartesian3.fromDegrees(lon, lat, height), ...common });
      if (!duration) setTimeout(end, 50);
    });
  }
  // The whole Earth has to fit, also on a tall and narrow phone screen.
  function wholeEarth(fill = 0.82) {
    const { clientWidth: w, clientHeight: h } = scene.canvas;
    const half = Math.tan(camera.frustum.fov / 2) * (Math.min(w, h) / Math.max(w, h, 1)); // fov belongs to the longer side
    const radius = globe.ellipsoid.maximumRadius;
    return radius / Math.sin(Math.atan(fill * half)) - radius;
  }
  camera.setView({ destination: Cesium.Cartesian3.fromDegrees(options.lon ?? duskView(now()), options.lat ?? 18, options.height ?? wholeEarth()) });
  camera.percentageChanged = 0.1;
  camera.changed.addEventListener(() => onMove?.(center()));
  scene.screenSpaceCameraController.minimumZoomDistance = LOW;
  scene.screenSpaceCameraController.maximumZoomDistance = 6e7;

  // The globe also works from the keyboard: arrows turn it, plus and minus change the distance.
  const keys = { ArrowLeft: [-1, 0, 0], ArrowRight: [1, 0, 0], ArrowUp: [0, 1, 0], ArrowDown: [0, -1, 0], '+': [0, 0, 1], '=': [0, 0, 1], '-': [0, 0, -1] };
  const onKey = (e) => {
    const k = keys[e.key];
    if (!k || e.ctrlKey || e.metaKey || e.altKey) return;
    e.preventDefault();
    const { height } = camera.positionCartographic;
    const angle = Math.min(0.2, height / 6e7);
    if (k[0]) camera.rotate(Cesium.Cartesian3.UNIT_Z, -k[0] * angle);
    if (k[1]) camera[k[1] > 0 ? 'rotateUp' : 'rotateDown'](angle);
    if (k[2] && !(k[2] < 0 && height > 5e7)) camera[k[2] > 0 ? 'zoomIn' : 'zoomOut'](height * 0.2);
    wake();
  };
  container.addEventListener('keydown', onKey);

  // Average frames per second while the Earth turns once around, everything drawn at every frame. The method is in docs/fps.md.
  async function measureFps({ seconds = 10, warmUp = 2, turn = 36 } = {}) {
    busy++;
    wake();
    const times = [];
    let last = performance.now();
    const step = () => { const t = performance.now(); camera.rotate(Cesium.Cartesian3.UNIT_Z, (-Cesium.Math.toRadians(turn) * (t - last)) / 1000); times.push(t); last = t; scene.requestRender(); };
    scene.preRender.addEventListener(step);
    scene.requestRender();
    await new Promise((r) => setTimeout(r, (seconds + warmUp) * 1000));
    scene.preRender.removeEventListener(step);
    busy--;
    wake();
    const start = times[0] + warmUp * 1000;
    const kept = times.filter((t) => t >= start);
    const gaps = kept.slice(1).map((t, i) => t - kept[i]).sort((a, b) => b - a);
    const slow = gaps.slice(0, Math.max(1, Math.round(gaps.length / 100)));
    const mean = (list) => list.reduce((a, b) => a + b, 0) / list.length;
    if (!gaps.length) return { average: 0, slowest1percent: 0, frames: 0, seconds };
    return { average: Math.round(1000 / mean(gaps) * 10) / 10, slowest1percent: Math.round(1000 / mean(slow) * 10) / 10, frames: gaps.length, seconds: Math.round((kept.at(-1) - kept[0]) / 100) / 10, width: scene.drawingBufferWidth, height: scene.drawingBufferHeight, quality: quality.level, renderer: quality.renderer };
  }

  setImagery('lights', true);
  followHeight(true);
  wake();

  return {
    quality, widget, setImagery, setPoints, flyTo, groundAt, hasDetail, center, wholeEarth, wake, measureFps,
    imagery: () => Object.keys(layers), imageryStatus: () => structuredClone(status),
    frames: () => frames, isDrawing: () => widget.useDefaultRenderLoop,
    pause() { active = false; widget.useDefaultRenderLoop = false; clearTimeout(sleepTimer); },
    resume() { active = true; widget.resize(); wake(); },
    destroy() {
      active = false;
      clearInterval(sunTimer); clearTimeout(sleepTimer);
      document.removeEventListener('visibilitychange', onVisibility);
      container.removeEventListener('keydown', onKey);
      mouse.destroy(); widget.destroy(); stage.remove();
    },
  };
}
