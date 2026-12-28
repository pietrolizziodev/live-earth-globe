/* live-earth-globe 1.0.0, MIT. Built from src/ by scripts/build.mjs. */
var LiveEarthGlobe = (() => {
  var __defProp = Object.defineProperty;
  var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
  var __getOwnPropNames = Object.getOwnPropertyNames;
  var __hasOwnProp = Object.prototype.hasOwnProperty;
  var __export = (target, all) => {
    for (var name in all)
      __defProp(target, name, { get: all[name], enumerable: true });
  };
  var __copyProps = (to, from, except, desc) => {
    if (from && typeof from === "object" || typeof from === "function") {
      for (let key of __getOwnPropNames(from))
        if (!__hasOwnProp.call(to, key) && key !== except)
          __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
    }
    return to;
  };
  var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);

  // src/index.js
  var index_exports = {};
  __export(index_exports, {
    BASE_CREDITS: () => BASE_CREDITS,
    EVENT_KINDS: () => EVENT_KINDS,
    IMAGERY: () => IMAGERY,
    SOURCES: () => SOURCES,
    createGlobe: () => createGlobe,
    findPlace: () => findPlace,
    knownPlaces: () => knownPlaces,
    loadSource: () => loadSource,
    pickQuality: () => pickQuality
  });

  // src/terrain.js
  var TERRAIN_URL = "https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png";
  var MAX_LAT = 85.0511;
  var decodeHeight = (r, g, b) => r * 256 + g + b / 256 - 32768;
  function locate(lon, lat, z) {
    if (Math.abs(lat) > MAX_LAT) return null;
    const n = 2 ** z;
    const rad = lat * Math.PI / 180;
    const fx = (lon + 180) / 360 * n;
    const fy = (1 - Math.log(Math.tan(rad) + 1 / Math.cos(rad)) / Math.PI) / 2 * n;
    const x = Math.min(n - 1, Math.max(0, Math.floor(fx)));
    const y = Math.min(n - 1, Math.max(0, Math.floor(fy)));
    const pixel = (f, t) => Math.min(255, Math.max(0, Math.floor((f - t) * 256)));
    return { x, y, px: pixel(fx, x), py: pixel(fy, y) };
  }
  async function fetchPixels(url) {
    const response = await fetch(url, { mode: "cors" });
    if (!response.ok) throw new Error("HTTP " + response.status);
    const bitmap = await createImageBitmap(await response.blob());
    const canvas = new OffscreenCanvas(256, 256);
    const context = canvas.getContext("2d", { willReadFrequently: true });
    context.drawImage(bitmap, 0, 0);
    bitmap.close?.();
    return context.getImageData(0, 0, 256, 256).data;
  }
  async function heightsFor({ west, south, east, north }, level, size, pixelsOf) {
    const z = Math.min(12, Math.max(1, level + 1));
    const points = [];
    const tiles = /* @__PURE__ */ new Map();
    for (let j = 0; j < size; j++) {
      const lat = north - (north - south) * j / (size - 1);
      for (let i = 0; i < size; i++) {
        const at = locate(west + (east - west) * i / (size - 1), lat, z);
        points.push(at);
        if (at) {
          const key = `${z}/${at.x}/${at.y}`;
          at.key = key;
          if (!tiles.has(key)) tiles.set(key, pixelsOf(z, at.x, at.y));
        }
      }
    }
    const data = new Map(await Promise.all([...tiles].map(async ([key, pending]) => [key, await pending])));
    return Float32Array.from(points, (at) => {
      const pixels = at && data.get(at.key);
      if (!pixels) return 0;
      const o = (at.py * 256 + at.px) * 4;
      return Math.max(-500, decodeHeight(pixels[o], pixels[o + 1], pixels[o + 2]));
    });
  }
  function createTerrain(Cesium, { maxLevel, url = TERRAIN_URL, size = 33, onResult = () => {
  } }) {
    const cache = /* @__PURE__ */ new Map();
    const pixelsOf = (z, x, y) => {
      const key = `${z}/${x}/${y}`;
      if (!cache.has(key)) {
        cache.set(key, fetchPixels(url.replace("{z}", z).replace("{x}", x).replace("{y}", y)).then((p) => {
          onResult(true);
          return p;
        }, () => {
          onResult(false);
          return null;
        }));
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
        if (level < 2) return new Float32Array(size * size);
        const r = tilingScheme.tileXYToRectangle(x, y, level);
        return heightsFor({ west: degrees(r.west), south: degrees(r.south), east: degrees(r.east), north: degrees(r.north) }, level, size, pixelsOf);
      }
    });
    provider.getTileDataAvailable = (x, y, level) => level <= maxLevel;
    provider.heightAt = async (lon, lat) => {
      const at = locate(lon, lat, 10);
      const pixels = at && await pixelsOf(10, at.x, at.y);
      if (!pixels) return 0;
      const o = (at.py * 256 + at.px) * 4;
      return Math.max(-500, decodeHeight(pixels[o], pixels[o + 1], pixels[o + 2]));
    };
    return provider;
  }

  // src/quality.js
  var SOFTWARE = /SwiftShader|llvmpipe|lavapipe|Software|Microsoft Basic/i;
  var INTEGRATED = /Intel|Mali|Adreno|PowerVR|Apple GPU/i;
  var STRONG = /Iris Xe|\bArc\b|Apple M\d/i;
  var LEVELS = {
    high: { scale: 1.5, screenError: 1.5, terrain: 13, fxaa: true, tileCache: 300, clouds: true, fog: true },
    medium: { scale: 1, screenError: 2.5, terrain: 11, fxaa: false, tileCache: 120, clouds: true, fog: true },
    phone: { scale: 1.125, screenError: 3, terrain: 10, fxaa: false, tileCache: 90, clouds: false, fog: true },
    minimal: { scale: 0.75, screenError: 4, terrain: 0, fxaa: false, tileCache: 60, clouds: false, fog: false }
  };
  function pickQuality({ renderer = "", touch = false, width = 1280, cores = 4, memory = 8, pixelRatio = 1 } = {}) {
    const software = SOFTWARE.test(renderer);
    const phone = touch || width < 768;
    const integrated = INTEGRATED.test(renderer) && !STRONG.test(renderer);
    const level = software ? "minimal" : phone ? "phone" : integrated || cores <= 4 || memory <= 4 ? "medium" : "high";
    const settings = LEVELS[level];
    return { level, renderer, ...settings, scale: Math.min(settings.scale, level === "minimal" ? settings.scale : Math.max(1, pixelRatio)) };
  }
  function readDevice(win = window) {
    let renderer = "";
    try {
      const canvas = win.document.createElement("canvas");
      const gl = canvas.getContext("webgl2") || canvas.getContext("webgl");
      const info = gl && gl.getExtension("WEBGL_debug_renderer_info");
      renderer = gl ? String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER)) : "";
      gl?.getExtension("WEBGL_lose_context")?.loseContext();
    } catch {
    }
    return {
      renderer,
      touch: win.matchMedia("(pointer: coarse)").matches,
      width: win.innerWidth,
      cores: win.navigator.hardwareConcurrency || 4,
      memory: win.navigator.deviceMemory || 8,
      pixelRatio: win.devicePixelRatio || 1
    };
  }

  // src/stars.js
  function starFaces(doc = document, size = 1024, perFace = 420, seed = 20261224) {
    let s = seed;
    const random = () => {
      s = (s * 1664525 + 1013904223) % 4294967296;
      return s / 4294967296;
    };
    return Object.fromEntries(["positiveX", "negativeX", "positiveY", "negativeY", "positiveZ", "negativeZ"].map((face) => {
      const canvas = doc.createElement("canvas");
      canvas.width = canvas.height = size;
      const g = canvas.getContext("2d");
      g.fillStyle = "#000005";
      g.fillRect(0, 0, size, size);
      for (let i = 0; i < perFace; i++) {
        const light = random() ** 3;
        g.fillStyle = `hsla(${random() < 0.3 ? 30 : 215}, ${Math.round(random() * 45)}%, 88%, ${(0.18 + light * 0.82).toFixed(2)})`;
        g.beginPath();
        g.arc(random() * size, random() * size, 0.4 + light * 0.75, 0, Math.PI * 2);
        g.fill();
      }
      return [face, canvas];
    }));
  }

  // src/engine.js
  var EOX = "https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless_3857/default/g/{z}/{y}/{x}.jpg";
  var GIBS = "https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/";
  var DAY = 864e5;
  var NEAR = 3e5;
  var LOW = 6e5;
  var clamp = (v) => Math.max(0, Math.min(1, v));
  function withoutSideFiles(Cesium) {
    Cesium.Iau2006XysData.prototype.preload = () => Promise.resolve();
    Cesium.Iau2006XysData.prototype.computeXysRadians = (day, second, result) => Object.assign(result ?? {}, { x: 0, y: 0, s: 0 });
    Cesium.ApproximateTerrainHeights.initialize = () => Promise.resolve();
    Cesium.CreditDisplay.cesiumCredit = new Cesium.Credit("CesiumJS");
  }
  var sunLongitude = (date) => {
    const h = date.getUTCHours() + date.getUTCMinutes() / 60;
    return (12 - h) * 15;
  };
  var duskView = (date) => {
    const lon = sunLongitude(date) + 48;
    return lon > 180 ? lon - 360 : lon;
  };
  function createEngine(container, options = {}) {
    const Cesium = options.Cesium ?? globalThis.Cesium;
    if (!Cesium) throw new Error("CesiumJS is not loaded. Add vendor/cesium/Cesium.js before this library, or pass { Cesium }.");
    const { textures = {}, idleMs = 3e4, onPick, onMove, onImagery } = options;
    const measured = pickQuality(options.device ?? readDevice());
    const quality = typeof options.quality === "string" ? { ...measured, level: options.quality, ...LEVELS[options.quality] } : { ...measured, ...options.quality ?? {} };
    const online = options.offline !== true;
    if (!online) quality.terrain = 0;
    const now = () => options.time ? new Date(options.time) : /* @__PURE__ */ new Date();
    Cesium.Ion.defaultAccessToken = "";
    if (options.slimCesium) withoutSideFiles(Cesium);
    const stage = document.createElement("div");
    stage.className = "leg-stage";
    const fill = "position:absolute;inset:0;width:100%;height:100%;";
    stage.style.cssText = fill;
    if (getComputedStyle(container).position === "static") container.style.position = "relative";
    container.appendChild(stage);
    const hidden = document.createElement("div");
    const widget = new Cesium.CesiumWidget(stage, {
      baseLayer: false,
      creditContainer: hidden,
      creditViewport: hidden,
      skyBox: false,
      terrainProvider: quality.terrain ? createTerrain(Cesium, { maxLevel: quality.terrain, onResult: (ok) => report("terrain", ok) }) : new Cesium.EllipsoidTerrainProvider(),
      requestRenderMode: true,
      maximumRenderTimeChange: Infinity,
      useBrowserRecommendedResolution: true,
      msaaSamples: 1,
      shouldAnimate: false,
      contextOptions: { webgl: { antialias: false, powerPreference: quality.level === "high" ? "high-performance" : "default" } }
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
    scene.backgroundColor = Cesium.Color.fromCssColorString("#000005");
    scene.skyBox = new Cesium.SkyBox({ sources: starFaces() });
    if (scene.moon) scene.moon.show = false;
    globe.baseColor = Cesium.Color.fromCssColorString("#0b1a33");
    globe.maximumScreenSpaceError = quality.screenError;
    globe.tileCacheSize = quality.tileCache;
    globe.enableLighting = true;
    globe.dynamicAtmosphereLighting = true;
    globe.dynamicAtmosphereLightingFromSun = true;
    globe.lightingFadeOutDistance = 15e5;
    globe.lightingFadeInDistance = 4e6;
    globe.depthTestAgainstTerrain = false;
    widget.clock.currentTime = Cesium.JulianDate.fromDate(now());
    const mercator = new Cesium.WebMercatorTilingScheme();
    const status = {};
    function report(name, ok) {
      const s = status[name] ??= { ok: 0, failed: 0 };
      s[ok ? "ok" : "failed"]++;
      if (name === "detail" && ok) scene.screenSpaceCameraController.minimumZoomDistance = 150;
      if (s.ok + s.failed === 1 || ok && s.ok === 1) onImagery?.(name, s.ok > 0);
    }
    async function hasDetail() {
      if (!online) return false;
      if (status.detail?.ok) return true;
      const url = EOX.replace("{z}", 0).replace("{y}", 0).replace("{x}", 0);
      const answer = await fetch(url, { mode: "cors", signal: AbortSignal.timeout(5e3) }).then((r) => r.ok, () => false);
      report("detail", answer);
      return answer;
    }
    function watch(name, provider) {
      const request = provider.requestImage.bind(provider);
      provider.requestImage = (...args) => {
        const p = request(...args);
        p?.then?.(() => report(name, true), () => report(name, false));
        return p;
      };
      provider.errorEvent.addEventListener((e) => {
        e.retry = false;
      });
      return provider;
    }
    const picture = (url, width, height) => new Cesium.SingleTileImageryProvider({ url, tileWidth: width, tileHeight: height });
    const tiles = (name, url, maximumLevel) => watch(name, new Cesium.UrlTemplateImageryProvider({ url, tilingScheme: mercator, maximumLevel }));
    const add = (provider, set) => Object.assign(widget.imageryLayers.addImageryProvider(provider), set);
    if (textures.day) add(picture(textures.day, 4096, 2048), { brightness: 1.12, saturation: 1.08 });
    const detail = add(tiles("detail", EOX, 14), { show: false });
    const layers = {};
    const make = {
      clouds: () => add(tiles("clouds", GIBS + `VIIRS_NOAA20_CorrectedReflectance_TrueColor/default/${new Date(now() - DAY).toISOString().slice(0, 10)}/GoogleMapsCompatible_Level9/{z}/{y}/{x}.jpg`, 6), { alpha: 0.85, nightAlpha: 0.25, maximumTerrainLevel: 6 }),
      rain: () => add(watch("rain", new Cesium.WebMapServiceImageryProvider({ url: "https://gibs.earthdata.nasa.gov/wms/epsg4326/best/wms.cgi", layers: "IMERG_Precipitation_Rate_30min", parameters: { format: "image/png", transparent: true, styles: "" }, tilingScheme: new Cesium.GeographicTilingScheme(), maximumLevel: 6 })), { alpha: 0.85 }),
      lights: () => textures.night ? add(picture(textures.night, 4096, 2048), { dayAlpha: 0, nightAlpha: 1 }) : add(tiles("lights", GIBS + "VIIRS_Black_Marble/default/2016-01-01/GoogleMapsCompatible_Level8/{z}/{y}/{x}.png", 8), { dayAlpha: 0, nightAlpha: 0.9, maximumTerrainLevel: 7 })
    };
    function setImagery(name, on) {
      if (!make[name]) return false;
      if (!online && !(name === "lights" && textures.night)) {
        if (on) report(name, false);
        return false;
      }
      if (on && !layers[name]) layers[name] = make[name]();
      if (!on && layers[name]) {
        widget.imageryLayers.remove(layers[name], true);
        delete layers[name];
        delete status[name];
      }
      followHeight(true);
      wake();
      return true;
    }
    let lastHeight = 0;
    function followHeight(force) {
      const height = camera.positionCartographic.height;
      if (!force && Math.abs(height - lastHeight) < lastHeight * 5e-3) return;
      lastHeight = height;
      detail.alpha = clamp((9e6 - height) / 35e5);
      detail.show = online && detail.alpha > 0;
      const near = height < NEAR;
      globe.enableLighting = !near;
      globe.showGroundAtmosphere = !near;
      for (const layer of Object.values(layers)) layer.show = !near;
    }
    scene.preRender.addEventListener(() => followHeight());
    let active = true, lastInput = Date.now(), sleepTimer = 0, frames = 0, busy = 0;
    scene.postRender.addEventListener(() => {
      frames++;
    });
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
      else sleepTimer = setTimeout(trySleep, Math.min(idleMs, 5e3));
    }
    const inputs = ["pointerdown", "pointermove", "wheel", "touchstart", "keydown"];
    const onInput = () => {
      if (!widget.useDefaultRenderLoop || Date.now() - lastInput > 1e3) wake();
    };
    inputs.forEach((t) => stage.addEventListener(t, onInput, { passive: true }));
    const onVisibility = () => {
      if (document.hidden) widget.useDefaultRenderLoop = false;
      else wake();
    };
    document.addEventListener("visibilitychange", onVisibility);
    const sunTimer = setInterval(() => {
      if (!active || document.hidden) return;
      widget.clock.currentTime = Cesium.JulianDate.fromDate(now());
      if (!widget.useDefaultRenderLoop) widget.render();
      else scene.requestRender();
    }, 6e4);
    const collections = {};
    function setPoints(name, points, style) {
      if (collections[name]) {
        scene.primitives.remove(collections[name]);
        delete collections[name];
      }
      if (points?.length) {
        const c = new Cesium.PointPrimitiveCollection();
        const outline = Cesium.Color.fromCssColorString("#05070f").withAlpha(0.85);
        for (const p of points) {
          const s = style(p);
          c.add({ position: Cesium.Cartesian3.fromDegrees(p.lon, p.lat, (p.ground ?? 0) + 30), pixelSize: s.size, color: Cesium.Color.fromCssColorString(s.color).withAlpha(s.alpha ?? 0.95), outlineColor: outline, outlineWidth: 1.5, id: { layer: name, point: p } });
        }
        collections[name] = scene.primitives.add(c);
      }
      wake();
    }
    const mouse = new Cesium.ScreenSpaceEventHandler(scene.canvas);
    const at = (position) => scene.pick(position, quality.touchPick ?? 18, quality.touchPick ?? 18)?.id;
    mouse.setInputAction((e) => {
      const hit = at(e.position);
      if (hit?.layer) onPick?.(hit.layer, hit.point);
      wake();
    }, Cesium.ScreenSpaceEventType.LEFT_CLICK);
    let lastHover = 0;
    mouse.setInputAction((e) => {
      if (Date.now() - lastHover < 80) return;
      lastHover = Date.now();
      scene.canvas.style.cursor = at(e.endPosition)?.layer ? "pointer" : "grab";
    }, Cesium.ScreenSpaceEventType.MOUSE_MOVE);
    const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
    function center() {
      const { clientWidth, clientHeight } = scene.canvas;
      const hit = camera.pickEllipsoid(new Cesium.Cartesian2(clientWidth / 2, clientHeight / 2), globe.ellipsoid);
      const c = hit ? Cesium.Cartographic.fromCartesian(hit) : camera.positionCartographic;
      return { lat: Cesium.Math.toDegrees(c.latitude), lon: Cesium.Math.toDegrees(c.longitude), height: camera.positionCartographic.height };
    }
    async function groundAt(lat, lon) {
      const { heightAt } = widget.terrainProvider;
      return heightAt ? Promise.race([heightAt(lon, lat), new Promise((r) => setTimeout(r, 4e3, 0))]) : 0;
    }
    async function flyTo(lat, lon, { height = 22e5, seconds = 3, tilt = false } = {}) {
      wake();
      const duration = calm() ? 0 : seconds;
      busy++;
      const ground = tilt ? await groundAt(lat, lon) : 0;
      return new Promise((resolve) => {
        let ended = false;
        const end = () => {
          if (ended) return;
          ended = true;
          busy--;
          followHeight(true);
          wake();
          resolve();
        };
        const common = { duration, complete: end, cancel: end };
        if (tilt) {
          camera.flyToBoundingSphere(new Cesium.BoundingSphere(Cesium.Cartesian3.fromDegrees(lon, lat, ground), 10), { offset: new Cesium.HeadingPitchRange(0, -0.6, height), ...common });
        } else camera.flyTo({ destination: Cesium.Cartesian3.fromDegrees(lon, lat, height), ...common });
        if (!duration) setTimeout(end, 50);
      });
    }
    function wholeEarth(fill2 = 0.82) {
      const { clientWidth: w, clientHeight: h } = scene.canvas;
      const half = Math.tan(camera.frustum.fov / 2) * (Math.min(w, h) / Math.max(w, h, 1));
      const radius = globe.ellipsoid.maximumRadius;
      return radius / Math.sin(Math.atan(fill2 * half)) - radius;
    }
    camera.setView({ destination: Cesium.Cartesian3.fromDegrees(options.lon ?? duskView(now()), options.lat ?? 18, options.height ?? wholeEarth()) });
    camera.percentageChanged = 0.1;
    camera.changed.addEventListener(() => onMove?.(center()));
    scene.screenSpaceCameraController.minimumZoomDistance = LOW;
    scene.screenSpaceCameraController.maximumZoomDistance = 6e7;
    const keys = { ArrowLeft: [-1, 0, 0], ArrowRight: [1, 0, 0], ArrowUp: [0, 1, 0], ArrowDown: [0, -1, 0], "+": [0, 0, 1], "=": [0, 0, 1], "-": [0, 0, -1] };
    const onKey = (e) => {
      const k = keys[e.key];
      if (!k || e.ctrlKey || e.metaKey || e.altKey) return;
      e.preventDefault();
      const { height } = camera.positionCartographic;
      const angle = Math.min(0.2, height / 6e7);
      if (k[0]) camera.rotate(Cesium.Cartesian3.UNIT_Z, -k[0] * angle);
      if (k[1]) camera[k[1] > 0 ? "rotateUp" : "rotateDown"](angle);
      if (k[2] && !(k[2] < 0 && height > 5e7)) camera[k[2] > 0 ? "zoomIn" : "zoomOut"](height * 0.2);
      wake();
    };
    container.addEventListener("keydown", onKey);
    async function measureFps({ seconds = 10, warmUp = 2, turn = 36 } = {}) {
      busy++;
      wake();
      const times = [];
      let last = performance.now();
      const step = () => {
        const t = performance.now();
        camera.rotate(Cesium.Cartesian3.UNIT_Z, -Cesium.Math.toRadians(turn) * (t - last) / 1e3);
        times.push(t);
        last = t;
        scene.requestRender();
      };
      scene.preRender.addEventListener(step);
      scene.requestRender();
      await new Promise((r) => setTimeout(r, (seconds + warmUp) * 1e3));
      scene.preRender.removeEventListener(step);
      busy--;
      wake();
      const start = times[0] + warmUp * 1e3;
      const kept = times.filter((t) => t >= start);
      const gaps = kept.slice(1).map((t, i) => t - kept[i]).sort((a, b) => b - a);
      const slow = gaps.slice(0, Math.max(1, Math.round(gaps.length / 100)));
      const mean = (list) => list.reduce((a, b) => a + b, 0) / list.length;
      if (!gaps.length) return { average: 0, slowest1percent: 0, frames: 0, seconds };
      return { average: Math.round(1e3 / mean(gaps) * 10) / 10, slowest1percent: Math.round(1e3 / mean(slow) * 10) / 10, frames: gaps.length, seconds: Math.round((kept.at(-1) - kept[0]) / 100) / 10, width: scene.drawingBufferWidth, height: scene.drawingBufferHeight, quality: quality.level, renderer: quality.renderer };
    }
    setImagery("lights", true);
    followHeight(true);
    wake();
    return {
      quality,
      widget,
      setImagery,
      setPoints,
      flyTo,
      groundAt,
      hasDetail,
      center,
      wholeEarth,
      wake,
      measureFps,
      imagery: () => Object.keys(layers),
      imageryStatus: () => structuredClone(status),
      frames: () => frames,
      isDrawing: () => widget.useDefaultRenderLoop,
      pause() {
        active = false;
        widget.useDefaultRenderLoop = false;
        clearTimeout(sleepTimer);
      },
      resume() {
        active = true;
        widget.resize();
        wake();
      },
      destroy() {
        active = false;
        clearInterval(sunTimer);
        clearTimeout(sleepTimer);
        document.removeEventListener("visibilitychange", onVisibility);
        container.removeEventListener("keydown", onKey);
        mouse.destroy();
        widget.destroy();
        stage.remove();
      }
    };
  }

  // src/load.js
  async function loadSource(source, { fetch: request = globalThis.fetch, timeoutMs = 12e3, now = Date.now() } = {}) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const response = await request(source.url(now), { signal: controller.signal, credentials: "omit" });
      if (!response.ok) throw new Error("HTTP " + response.status);
      const points = source.parse(await response.json());
      if (!points.length) throw new Error("empty answer");
      return { points, live: true, takenAt: now, error: "" };
    } catch (error) {
      return { points: source.snapshot.points, live: false, takenAt: Date.parse(source.snapshot.takenAt), error: controller.signal.aborted ? "no answer in " + timeoutMs / 1e3 + " s" : String(error?.message || error) };
    } finally {
      clearTimeout(timer);
    }
  }

  // src/places.js
  var strip = (html) => String(html ?? "").replace(/<[^>]*>/g, " ").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#0?39;/g, "'").replace(/\s+/g, " ").trim();
  var web = (url) => typeof url === "string" && /^https:\/\//.test(url) ? url : "";
  var KNOWN = [
    ["Amazon River", -3.1, -60, 1500],
    ["Amsterdam", 52.37, 4.9, 40],
    ["Athens", 37.98, 23.73, 40],
    ["Bangkok", 13.75, 100.5, 60],
    ["Barcelona", 41.39, 2.17, 40],
    ["Beijing", 39.9, 116.4, 60],
    ["Berlin", 52.52, 13.4, 50],
    ["Buenos Aires", -34.6, -58.38, 60],
    ["Cairo", 30.04, 31.24, 60],
    ["Cape Town", -33.92, 18.42, 60],
    ["Chicago", 41.88, -87.63, 60],
    ["Dubai", 25.2, 55.27, 60],
    ["Everest", 27.988, 86.925, 40],
    ["Fuji", 35.361, 138.727, 40],
    ["Grand Canyon", 36.1, -112.11, 80],
    ["Great Barrier Reef", -18.29, 147.7, 900],
    ["Hawaii", 20.6, -157, 700],
    ["Himalaya", 28.6, 84, 1200],
    ["Hong Kong", 22.3, 114.17, 50],
    ["Iceland", 64.9, -18.6, 700],
    ["Istanbul", 41.01, 28.98, 60],
    ["Jakarta", -6.2, 106.83, 60],
    ["Lagos", 6.45, 3.4, 60],
    ["Lisbon", 38.72, -9.14, 40],
    ["London", 51.507, -0.128, 50],
    ["Los Angeles", 34.05, -118.24, 80],
    ["Madrid", 40.42, -3.7, 50],
    ["Matterhorn", 45.976, 7.658, 25],
    ["Mexico City", 19.43, -99.13, 60],
    ["Mount Etna", 37.751, 14.993, 40],
    ["Mount Kilimanjaro", -3.07, 37.355, 60],
    ["Mumbai", 19.08, 72.88, 60],
    ["Nairobi", -1.29, 36.82, 50],
    ["New York", 40.71, -74, 60],
    ["Nile Delta", 30.9, 31.1, 400],
    ["Panama Canal", 9.12, -79.75, 90],
    ["Paris", 48.857, 2.352, 40],
    ["Patagonia", -49.3, -72.9, 700],
    ["Rio de Janeiro", -22.91, -43.2, 50],
    ["Rome", 41.9, 12.5, 40],
    ["Sahara", 23.4, 12, 2600],
    ["San Francisco", 37.77, -122.42, 60],
    ["Santorini", 36.4, 25.43, 40],
    ["Seoul", 37.57, 126.98, 50],
    ["Shanghai", 31.23, 121.47, 60],
    ["Singapore", 1.35, 103.82, 50],
    ["Suez Canal", 30.5, 32.34, 200],
    ["Sydney", -33.87, 151.21, 50],
    ["Tokyo", 35.68, 139.77, 70],
    ["Venice", 45.44, 12.33, 30],
    ["Vesuvius", 40.821, 14.426, 25]
  ];
  var plain = (t) => String(t).toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9 ]+/g, " ").replace(/\s+/g, " ").trim();
  var knownPlaces = KNOWN.map((k) => k[0]);
  function findKnown(query) {
    const q = plain(query);
    if (q.length < 2) return null;
    const hit = KNOWN.find((k) => plain(k[0]) === q) || KNOWN.find((k) => plain(k[0]).startsWith(q)) || KNOWN.find((k) => plain(k[0]).split(" ").includes(q));
    return hit ? { title: hit[0], lat: hit[1], lon: hit[2], viewKm: hit[3], about: "", url: "", photos: [], live: false } : null;
  }
  function parseCoordinates(query) {
    const m = String(query).match(/^\s*(-?\d{1,2}(?:\.\d+)?)\s*[,; ]\s*(-?\d{1,3}(?:\.\d+)?)\s*$/);
    if (!m || Math.abs(m[1]) > 90 || Math.abs(m[2]) > 180) return null;
    const [lat, lon] = [Number(m[1]), Number(m[2])];
    return { title: lat + ", " + lon, lat, lon, viewKm: 60, about: "", url: "", photos: [], live: false };
  }
  var wikipediaUrl = (query, lang = "en") => `https://${lang}.wikipedia.org/w/api.php?` + new URLSearchParams({
    action: "query",
    format: "json",
    formatversion: "2",
    origin: "*",
    generator: "search",
    gsrsearch: query,
    gsrlimit: "5",
    prop: "extracts|coordinates|description|info",
    exintro: "1",
    explaintext: "1",
    exlimit: "5",
    colimit: "5",
    coprop: "type|dim",
    inprop: "url"
  });
  var photosUrl = (lat, lon, radius = 3e3) => "https://commons.wikimedia.org/w/api.php?" + new URLSearchParams({
    action: "query",
    format: "json",
    formatversion: "2",
    origin: "*",
    generator: "geosearch",
    ggsnamespace: "6",
    ggslimit: "20",
    ggsradius: String(radius),
    ggscoord: lat + "|" + lon,
    prop: "imageinfo",
    iiprop: "url|extmetadata|mime|size",
    iiurlwidth: "640"
  });
  var tidy = (text) => String(text ?? "").replace(/\(\s*(?:(?:or|and|,|;)\s*)+/g, "(").replace(/\s*\(\s*\)/g, "");
  function parsePlace(json) {
    const pages = [...json?.query?.pages ?? []].sort((a, b) => a.index - b.index);
    const page = pages.find((p) => p.coordinates?.[0]);
    if (!page) return null;
    const { lat, lon, dim } = page.coordinates[0];
    const viewKm = Math.min(4e3, Math.max(6, (Number(dim) || 1e4) / 1e3 * 1.5));
    return { title: String(page.title), lat, lon, viewKm, about: tidy(page.extract).slice(0, 700), description: String(page.description ?? ""), url: web(page.fullurl), photos: [], live: true };
  }
  function parsePhotos(json) {
    return (json?.query?.pages ?? []).map((p) => {
      const info = p.imageinfo?.[0];
      const meta = (key) => strip(info?.extmetadata?.[key]?.value);
      return info && { src: web(info.thumburl || info.url), page: web(info.descriptionurl), title: meta("ObjectName") || strip(String(p.title).replace(/^File:/, "").replace(/\.\w+$/, "")), author: meta("Artist").slice(0, 80) || "unknown author", license: meta("LicenseShortName"), ok: /^image\/(jpeg|png|webp)$/.test(info.mime) && info.width >= 640 };
    }).filter((p) => p && p.ok && p.src && p.license && !/fair use|non-?free/i.test(p.license)).slice(0, 6).map(({ ok, ...photo }) => photo);
  }
  async function findPlace(query, { fetch: request = globalThis.fetch, lang = "en", timeoutMs = 9e3 } = {}) {
    const text = String(query ?? "").trim().slice(0, 100);
    if (!text) return null;
    const point = parseCoordinates(text);
    if (point) return point;
    const get = async (url) => {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeoutMs);
      try {
        const r = await request(url, { signal: controller.signal, credentials: "omit" });
        if (!r.ok) throw new Error("HTTP " + r.status);
        return await r.json();
      } finally {
        clearTimeout(timer);
      }
    };
    try {
      const place = parsePlace(await get(wikipediaUrl(text, lang)));
      if (!place) return findKnown(text);
      place.photos = await get(photosUrl(place.lat, place.lon, place.viewKm > 100 ? 1e4 : 3e3)).then(parsePhotos, () => []);
      return place;
    } catch (error) {
      const known = findKnown(text);
      if (known) return { ...known, noAnswer: true };
      throw new Error("Wikipedia does not answer: " + (error?.message || error));
    }
  }

  // src/snapshot.js
  var snapshot = {
    earthquakes: {
      takenAt: "2026-12-23T03:22:04Z",
      points: [
        { "id": "us7000u7y7", "lon": -172.1082, "lat": -17.2391, "depth": 10, "mag": 5.2, "title": "229 km SE of Hihifo, Tonga", "time": 1797970868767, "url": "https://earthquake.usgs.gov/earthquakes/eventpage/us7000u7y7" },
        { "id": "us7000u7y1", "lon": -78.6952, "lat": 3.902, "depth": 10, "mag": 4.7, "title": "152 km WSW of Santa Genoveva de Docordó, Colombia", "time": 1797969301062, "url": "https://earthquake.usgs.gov/earthquakes/eventpage/us7000u7y1" },
        { "id": "us7000u7xj", "lon": -17.7905, "lat": 64.6137, "depth": 10, "mag": 5.4, "title": "120 km S of Akureyri, Iceland", "time": 1797961411332, "url": "https://earthquake.usgs.gov/earthquakes/eventpage/us7000u7xj" },
        { "id": "us7000u7x8", "lon": 67.6018, "lat": -1.3491, "depth": 10, "mag": 4.6, "title": "Carlsberg Ridge", "time": 1797957479594, "url": "https://earthquake.usgs.gov/earthquakes/eventpage/us7000u7x8" },
        { "id": "us7000u7x6", "lon": -3.8537, "lat": 37.0406, "depth": 7.412, "mag": 4.8, "title": "2 km WNW of Agrón, Spain", "time": 1797957155699, "url": "https://earthquake.usgs.gov/earthquakes/eventpage/us7000u7x6" },
        { "id": "us7000u7w9", "lon": 149.3026, "lat": -6.5535, "depth": 68.056, "mag": 4.5, "title": "46 km SW of Kandrian, Papua New Guinea", "time": 1797951629682, "url": "https://earthquake.usgs.gov/earthquakes/eventpage/us7000u7w9" },
        { "id": "us7000u7vj", "lon": 165.4691, "lat": 55.5117, "depth": 10, "mag": 4.5, "title": "203 km ESE of Ust’-Kamchatsk Staryy, Russia", "time": 1797939198465, "url": "https://earthquake.usgs.gov/earthquakes/eventpage/us7000u7vj" },
        { "id": "us7000u7v7", "lon": 104.4741, "lat": -6.0516, "depth": 30.82, "mag": 5, "title": "111 km SW of Bandar Lampung, Indonesia", "time": 1797931813456, "url": "https://earthquake.usgs.gov/earthquakes/eventpage/us7000u7v7" },
        { "id": "us7000u7uc", "lon": -73.5616, "lat": -38.9123, "depth": 34.867, "mag": 4.9, "title": "41 km WSW of Carahue, Chile", "time": 1797918170246, "url": "https://earthquake.usgs.gov/earthquakes/eventpage/us7000u7uc" },
        { "id": "us7000u7u1", "lon": -173.463, "lat": -18.7536, "depth": 10, "mag": 4.7, "title": "56 km ESE of Neiafu, Tonga", "time": 1797911210062, "url": "https://earthquake.usgs.gov/earthquakes/eventpage/us7000u7u1" },
        { "id": "us7000u7tr", "lon": -73.7341, "lat": -38.8972, "depth": 32.091, "mag": 4.5, "title": "53 km WSW of Carahue, Chile", "time": 1797906041181, "url": "https://earthquake.usgs.gov/earthquakes/eventpage/us7000u7tr" },
        { "id": "us7000u7tf", "lon": 160.2466, "lat": 51.8132, "depth": 23.278, "mag": 4.9, "title": "176 km SE of Vilyuchinsk, Russia", "time": 1797902179029, "url": "https://earthquake.usgs.gov/earthquakes/eventpage/us7000u7tf" },
        { "id": "us7000u7tc", "lon": 130.447, "lat": -5.3599, "depth": 100.951, "mag": 4.6, "title": "257 km W of Tual, Indonesia", "time": 1797900538228, "url": "https://earthquake.usgs.gov/earthquakes/eventpage/us7000u7tc" },
        { "id": "us7000u7t6", "lon": 93.6104, "lat": 32.3849, "depth": 10, "mag": 4.5, "title": "178 km NE of Nagqu, China", "time": 1797898396262, "url": "https://earthquake.usgs.gov/earthquakes/eventpage/us7000u7t6" },
        { "id": "us7000u7qu", "lon": -174.9995, "lat": 52.2169, "depth": 118.503, "mag": 5.5, "title": "54 km W of Atka, Alaska", "time": 1797886024311, "url": "https://earthquake.usgs.gov/earthquakes/eventpage/us7000u7qu" },
        { "id": "us7000u7pn", "lon": 141.4622, "lat": 29.1149, "depth": 54.115, "mag": 5.1, "title": "Izu Islands, Japan region", "time": 1797879331717, "url": "https://earthquake.usgs.gov/earthquakes/eventpage/us7000u7pn" },
        { "id": "us7000u7nf", "lon": 112.8761, "lat": -9.4352, "depth": 35, "mag": 4.6, "title": "136 km S of Dampit, Indonesia", "time": 1797872202307, "url": "https://earthquake.usgs.gov/earthquakes/eventpage/us7000u7nf" },
        { "id": "us7000u7n8", "lon": 34.3729, "lat": -11.1023, "depth": 10, "mag": 4.9, "title": "28 km W of Liuli, Tanzania", "time": 1797871985186, "url": "https://earthquake.usgs.gov/earthquakes/eventpage/us7000u7n8" },
        { "id": "us7000u7lr", "lon": 141.9074, "lat": 38.9596, "depth": 56.682, "mag": 4.5, "title": "20 km SE of Ōfunato, Japan", "time": 1797858954068, "url": "https://earthquake.usgs.gov/earthquakes/eventpage/us7000u7lr" },
        { "id": "us7000u7lg", "lon": 43.6766, "lat": 38.866, "depth": 10, "mag": 5.3, "title": "32 km ESE of Erciş, Turkey", "time": 1797856837432, "url": "https://earthquake.usgs.gov/earthquakes/eventpage/us7000u7lg" },
        { "id": "us7000u7kb", "lon": -65.5325, "lat": -27.7143, "depth": 10, "mag": 5, "title": "8 km NE of La Cocha, Argentina", "time": 1797837791957, "url": "https://earthquake.usgs.gov/earthquakes/eventpage/us7000u7kb" },
        { "id": "us7000u7k7", "lon": 140.5808, "lat": 36.1702, "depth": 40.166, "mag": 4.6, "title": "15 km S of Ōarai, Japan", "time": 1797836046166, "url": "https://earthquake.usgs.gov/earthquakes/eventpage/us7000u7k7" },
        { "id": "us7000u7j0", "lon": 147.6117, "lat": -7.2934, "depth": 46.888, "mag": 4.5, "title": "85 km SSW of Finschhafen, Papua New Guinea", "time": 1797826260728, "url": "https://earthquake.usgs.gov/earthquakes/eventpage/us7000u7j0" },
        { "id": "us7000u7ir", "lon": -174.9116, "lat": -17.842, "depth": 205.106, "mag": 4.9, "title": "132 km NW of Neiafu, Tonga", "time": 1797817725915, "url": "https://earthquake.usgs.gov/earthquakes/eventpage/us7000u7ir" },
        { "id": "us7000u7ic", "lon": -92.0008, "lat": -0.0743, "depth": 10, "mag": 4.8, "title": "150 km NW of Puerto Villamil, Ecuador", "time": 1797811579742, "url": "https://earthquake.usgs.gov/earthquakes/eventpage/us7000u7ic" },
        { "id": "us7000u7fm", "lon": -66.6695, "lat": -23.2648, "depth": 203.268, "mag": 4.5, "title": "101 km W of El Aguilar, Argentina", "time": 1797777663591, "url": "https://earthquake.usgs.gov/earthquakes/eventpage/us7000u7fm" },
        { "id": "us7000u7fl", "lon": 57.2327, "lat": 28.2863, "depth": 10, "mag": 4.6, "title": "117 km SSE of Kūh Sefīd, Iran", "time": 1797777423001, "url": "https://earthquake.usgs.gov/earthquakes/eventpage/us7000u7fl" },
        { "id": "us7000u7f6", "lon": -172.5998, "lat": -17.6194, "depth": 10, "mag": 5.2, "title": "185 km NE of Neiafu, Tonga", "time": 1797772165881, "url": "https://earthquake.usgs.gov/earthquakes/eventpage/us7000u7f6" },
        { "id": "us7000u7ep", "lon": 146.3345, "lat": -5.2479, "depth": 143.923, "mag": 4.7, "title": "60 km E of Madang, Papua New Guinea", "time": 1797763222785, "url": "https://earthquake.usgs.gov/earthquakes/eventpage/us7000u7ep" },
        { "id": "us7000u7eh", "lon": -16.2558, "lat": -43.9571, "depth": 10, "mag": 4.7, "title": "southern Mid-Atlantic Ridge", "time": 1797759855524, "url": "https://earthquake.usgs.gov/earthquakes/eventpage/us7000u7eh" },
        { "id": "us7000u7ea", "lon": -27.619, "lat": 45.951, "depth": 10, "mag": 5.4, "title": "northern Mid-Atlantic Ridge", "time": 1797757005246, "url": "https://earthquake.usgs.gov/earthquakes/eventpage/us7000u7ea" },
        { "id": "us7000u7e5", "lon": 126.098, "lat": 0.5122, "depth": 35, "mag": 4.9, "title": "146 km WSW of Ternate, Indonesia", "time": 1797754615179, "url": "https://earthquake.usgs.gov/earthquakes/eventpage/us7000u7e5" },
        { "id": "us7000u7e2", "lon": -100.3591, "lat": -36.1957, "depth": 10, "mag": 4.9, "title": "southeast of Easter Island", "time": 1797753670839, "url": "https://earthquake.usgs.gov/earthquakes/eventpage/us7000u7e2" },
        { "id": "us7000u7dn", "lon": -87.1141, "lat": 12.4815, "depth": 123.393, "mag": 4.9, "title": "6 km E of Corinto, Nicaragua", "time": 1797745694452, "url": "https://earthquake.usgs.gov/earthquakes/eventpage/us7000u7dn" },
        { "id": "us7000u7df", "lon": 130.3766, "lat": -5.3676, "depth": 73.315, "mag": 4.6, "title": "264 km W of Tual, Indonesia", "time": 1797742149350, "url": "https://earthquake.usgs.gov/earthquakes/eventpage/us7000u7df" },
        { "id": "us7000u7db", "lon": 58.5184, "lat": -31.17, "depth": 10, "mag": 4.7, "title": "Southwest Indian Ridge", "time": 1797739396056, "url": "https://earthquake.usgs.gov/earthquakes/eventpage/us7000u7db" },
        { "id": "us7000u7da", "lon": 58.4951, "lat": -31.247, "depth": 10, "mag": 4.9, "title": "Southwest Indian Ridge", "time": 1797739263646, "url": "https://earthquake.usgs.gov/earthquakes/eventpage/us7000u7da" },
        { "id": "us7000u7d7", "lon": 48.2911, "lat": 32.0558, "depth": 10, "mag": 4.5, "title": "15 km SSE of Shūsh, Iran", "time": 1797738891634, "url": "https://earthquake.usgs.gov/earthquakes/eventpage/us7000u7d7" },
        { "id": "us7000u7ci", "lon": -23.2279, "lat": -60.9289, "depth": 10, "mag": 5.8, "title": "South Sandwich Islands region", "time": 1797728418662, "url": "https://earthquake.usgs.gov/earthquakes/eventpage/us7000u7ci" },
        { "id": "us7000u7cg", "lon": -76.6138, "lat": 19.8674, "depth": 10, "mag": 4.8, "title": "43 km S of Guisa, Cuba", "time": 1797726764682, "url": "https://earthquake.usgs.gov/earthquakes/eventpage/us7000u7cg" },
        { "id": "us7000u7bx", "lon": 167.9554, "lat": -18.1242, "depth": 35, "mag": 4.7, "title": "57 km SW of Port-Vila, Vanuatu", "time": 1797718673262, "url": "https://earthquake.usgs.gov/earthquakes/eventpage/us7000u7bx" },
        { "id": "us7000u7bu", "lon": 166.0975, "lat": -11.6288, "depth": 74.967, "mag": 4.5, "title": "105 km SSE of Lata, Solomon Islands", "time": 1797717375341, "url": "https://earthquake.usgs.gov/earthquakes/eventpage/us7000u7bu" },
        { "id": "us7000u7bn", "lon": 43.7259, "lat": 38.91, "depth": 10, "mag": 5.8, "title": "34 km ESE of Erciş, Turkey", "time": 1797716182332, "url": "https://earthquake.usgs.gov/earthquakes/eventpage/us7000u7bn" },
        { "id": "us7000u7bi", "lon": 155.1675, "lat": 49.1678, "depth": 61.97, "mag": 4.7, "title": "181 km SSW of Severo-Kuril’sk, Russia", "time": 1797713599061, "url": "https://earthquake.usgs.gov/earthquakes/eventpage/us7000u7bi" },
        { "id": "us7000u7b4", "lon": -178.6966, "lat": -29.0162, "depth": 213.822, "mag": 4.5, "title": "Kermadec Islands, New Zealand", "time": 1797704999491, "url": "https://earthquake.usgs.gov/earthquakes/eventpage/us7000u7b4" },
        { "id": "us7000u7af", "lon": -177.9005, "lat": -18.1089, "depth": 525.171, "mag": 4.9, "title": "294 km E of Levuka, Fiji", "time": 1797691413467, "url": "https://earthquake.usgs.gov/earthquakes/eventpage/us7000u7af" },
        { "id": "us7000u7ac", "lon": 70.8944, "lat": 36.46, "depth": 210.61, "mag": 4.5, "title": "45 km S of Jurm, Afghanistan", "time": 1797689638751, "url": "https://earthquake.usgs.gov/earthquakes/eventpage/us7000u7ac" },
        { "id": "us7000u79f", "lon": 26.6955, "lat": 36.2756, "depth": 127.872, "mag": 4.6, "title": "43 km SE of Astypálaia, Greece", "time": 1797669045439, "url": "https://earthquake.usgs.gov/earthquakes/eventpage/us7000u79f" },
        { "id": "us7000u79d", "lon": 151.5398, "lat": -6.181, "depth": 10, "mag": 4.5, "title": "170 km ESE of Kimbe, Papua New Guinea", "time": 1797668579141, "url": "https://earthquake.usgs.gov/earthquakes/eventpage/us7000u79d" },
        { "id": "us7000u78j", "lon": 130.4188, "lat": -5.059, "depth": 10, "mag": 5.7, "title": "252 km SE of Masohi, Indonesia", "time": 1797660181622, "url": "https://earthquake.usgs.gov/earthquakes/eventpage/us7000u78j" },
        { "id": "us7000u78h", "lon": -91.7017, "lat": 13.9482, "depth": 35, "mag": 4.5, "title": "44 km SSE of Champerico, Guatemala", "time": 1797658973637, "url": "https://earthquake.usgs.gov/earthquakes/eventpage/us7000u78h" },
        { "id": "us7000u78e", "lon": -91.9133, "lat": 13.7809, "depth": 35, "mag": 5.5, "title": "56 km S of Champerico, Guatemala", "time": 1797656206701, "url": "https://earthquake.usgs.gov/earthquakes/eventpage/us7000u78e" },
        { "id": "us7000u78b", "lon": -91.8242, "lat": 13.8943, "depth": 35, "mag": 5.3, "title": "45 km SSE of Champerico, Guatemala", "time": 1797653551922, "url": "https://earthquake.usgs.gov/earthquakes/eventpage/us7000u78b" },
        { "id": "us7000u789", "lon": 95.6609, "lat": 16.9002, "depth": 10, "mag": 4.6, "title": "16 km S of Nyaungdon, Burma (Myanmar)", "time": 1797652835529, "url": "https://earthquake.usgs.gov/earthquakes/eventpage/us7000u789" },
        { "id": "us7000u77a", "lon": 69.0005, "lat": 34.9484, "depth": 10, "mag": 4.9, "title": "17 km WSW of Charikar, Afghanistan", "time": 1797636092707, "url": "https://earthquake.usgs.gov/earthquakes/eventpage/us7000u77a" },
        { "id": "us7000u775", "lon": -26.4298, "lat": 1.0695, "depth": 10, "mag": 5, "title": "central Mid-Atlantic Ridge", "time": 1797634813875, "url": "https://earthquake.usgs.gov/earthquakes/eventpage/us7000u775" }
      ]
    },
    events: {
      takenAt: "2026-12-21T08:31:00Z",
      points: [
        { "id": "EONET_27297", "kind": "wildfires", "title": "Prescribed Fire TPR Texas Point RX, Jefferson, Texas", "lon": -93.939825, "lat": 29.692123, "time": 17973522e5, "amount": 2166, "unit": "acres", "url": "https://eonet.gsfc.nasa.gov/api/v3/events/EONET_27297" },
        { "id": "EONET_27298", "kind": "wildfires", "title": "Prescribed Fire TXBRR-HFR-FY26-RX-Austin Bayou, Brazoria, Texas", "lon": -95.566083, "lat": 28.91415, "time": 179734254e4, "amount": 4739, "unit": "acres", "url": "https://eonet.gsfc.nasa.gov/api/v3/events/EONET_27298" },
        { "id": "EONET_27299", "kind": "wildfires", "title": "Prescribed Fire BRR Brood Pond RX, Matagorda, Texas", "lon": -95.822778, "lat": 28.761167, "time": 179734254e4, "amount": 917, "unit": "acres", "url": "https://eonet.gsfc.nasa.gov/api/v3/events/EONET_27299" },
        { "id": "EONET_27300", "kind": "wildfires", "title": "Prescribed Fire BRR Middle Bayou RX, Brazoria, Texas", "lon": -95.271117, "lat": 29.098483, "time": 179734248e4, "amount": 2145, "unit": "acres", "url": "https://eonet.gsfc.nasa.gov/api/v3/events/EONET_27300" },
        { "id": "EONET_27088", "kind": "severeStorms", "title": "Tropical Cyclone Yani", "lon": -165.7, "lat": -10.5, "time": 1797444e6, "amount": 35, "unit": "kts", "url": "https://eonet.gsfc.nasa.gov/api/v3/events/EONET_27088" },
        { "id": "EONET_27140", "kind": "wildfires", "title": "Wildfire Marsh 2, Yuma, Arizona", "lon": -114.455283, "lat": 32.871133, "time": 179697258e4, "amount": 908, "unit": "acres", "url": "https://eonet.gsfc.nasa.gov/api/v3/events/EONET_27140" },
        { "id": "EONET_27141", "kind": "wildfires", "title": "Prescribed Fire NP RX - KINGS LAKE TS, Pend Oreille, Washington", "lon": -117.206955, "lat": 48.41652, "time": 179690322e4, "amount": 515, "unit": "acres", "url": "https://eonet.gsfc.nasa.gov/api/v3/events/EONET_27141" },
        { "id": "EONET_27005", "kind": "wildfires", "title": "Prescribed Fire SL RX - CEDAR SMACKOUT, Pend Oreille, Washington", "lon": -117.531232, "lat": 48.808126, "time": 179673348e4, "amount": 1088, "unit": "acres", "url": "https://eonet.gsfc.nasa.gov/api/v3/events/EONET_27005" },
        { "id": "EONET_27142", "kind": "wildfires", "title": "Prescribed Fire RX - Race Piles, Rio Grande, Colorado", "lon": -106.603477, "lat": 37.509806, "time": 179672802e4, "amount": 687, "unit": "acres", "url": "https://eonet.gsfc.nasa.gov/api/v3/events/EONET_27142" },
        { "id": "EONET_27010", "kind": "volcanoes", "title": "Karangtang Volcano, Indonesia", "lon": 125.407, "lat": 2.781, "time": 1796688e6, "amount": null, "unit": "", "url": "https://eonet.gsfc.nasa.gov/api/v3/events/EONET_27010" },
        { "id": "EONET_27006", "kind": "wildfires", "title": "Prescribed Fire BRR FY 27 Butterfly RX, Brazoria, Texas", "lon": -95.2637, "lat": 29.15425, "time": 179663634e4, "amount": 1094, "unit": "acres", "url": "https://eonet.gsfc.nasa.gov/api/v3/events/EONET_27006" },
        { "id": "EONET_27295", "kind": "wildfires", "title": "Prescribed Fire RX UPPER SHIRTS, Boise, Idaho", "lon": -116.191438, "lat": 44.140261, "time": 179663616e4, "amount": 525, "unit": "acres", "url": "https://eonet.gsfc.nasa.gov/api/v3/events/EONET_27295" },
        { "id": "EONET_27008", "kind": "wildfires", "title": "Prescribed Fire NP RX - KALISPEL MOON TS, Pend Oreille, Washington", "lon": -117.212877, "lat": 48.44989, "time": 179630256e4, "amount": 825, "unit": "acres", "url": "https://eonet.gsfc.nasa.gov/api/v3/events/EONET_27008" },
        { "id": "EONET_26869", "kind": "severeStorms", "title": "Tropical Cyclone Bertrand", "lon": 68, "lat": -21.4, "time": 17974224e5, "amount": 45, "unit": "kts", "url": "https://eonet.gsfc.nasa.gov/api/v3/events/EONET_26869" },
        { "id": "EONET_27009", "kind": "wildfires", "title": "Prescribed Fire RED - Left Fork RX, Leslie, Kentucky", "lon": -83.505467, "lat": 37.0913, "time": 179622846e4, "amount": 2241, "unit": "acres", "url": "https://eonet.gsfc.nasa.gov/api/v3/events/EONET_27009" },
        { "id": "EONET_26866", "kind": "wildfires", "title": "Prescribed Fire CON Rock Creek 01 RX, Escambia, Alabama", "lon": -86.753737, "lat": 31.0263, "time": 17961993e5, "amount": 620, "unit": "acres", "url": "https://eonet.gsfc.nasa.gov/api/v3/events/EONET_26866" },
        { "id": "EONET_26865", "kind": "wildfires", "title": "Prescribed Fire Ruby Springs RX, Harney, Oregon", "lon": -118.710841, "lat": 42.936235, "time": 179612016e4, "amount": 747, "unit": "acres", "url": "https://eonet.gsfc.nasa.gov/api/v3/events/EONET_26865" },
        { "id": "EONET_26867", "kind": "wildfires", "title": "Prescribed Fire BRR FY27 Bermuda Triangle RX, Brazoria, Texas", "lon": -95.249783, "lat": 29.156017, "time": 179611548e4, "amount": 1297, "unit": "acres", "url": "https://eonet.gsfc.nasa.gov/api/v3/events/EONET_26867" },
        { "id": "EONET_27068", "kind": "volcanoes", "title": "Yasur Volcano, Vanuatu", "lon": 169.447, "lat": -19.532, "time": 17959968e5, "amount": null, "unit": "", "url": "https://eonet.gsfc.nasa.gov/api/v3/events/EONET_27068" },
        { "id": "EONET_26791", "kind": "wildfires", "title": "Wildfire Dugger, Cleburne, Alabama", "lon": -85.567703, "lat": 33.877067, "time": 179560338e4, "amount": 567, "unit": "acres", "url": "https://eonet.gsfc.nasa.gov/api/v3/events/EONET_26791" }
      ]
    }
  };

  // src/sources.js
  var finite = (v) => typeof v === "number" && Number.isFinite(v);
  var onEarth = (lat, lon) => finite(lat) && finite(lon) && Math.abs(lat) <= 90 && Math.abs(lon) <= 180;
  var web2 = (url) => typeof url === "string" && /^https:\/\//.test(url) ? url : "";
  var EVENT_KINDS = {
    wildfires: ["Wildfire", "#ff7a2f"],
    volcanoes: ["Volcano", "#ff4d5e"],
    severeStorms: ["Storm", "#9d8cff"],
    floods: ["Flood", "#3fa9ff"],
    seaLakeIce: ["Ice", "#d9f1ff"],
    landslides: ["Landslide", "#c58b5a"],
    dustHaze: ["Dust and haze", "#e2c48d"],
    snow: ["Snow", "#ffffff"],
    drought: ["Drought", "#d8a13a"],
    tempExtremes: ["Extreme temperature", "#ff9ecb"],
    waterColor: ["Water colour", "#53d8b8"],
    manmade: ["Man-made", "#b9c0cc"],
    earthquakes: ["Earthquake", "#ffc233"]
  };
  var SOURCES = {
    earthquakes: {
      title: "Earthquakes",
      hint: "magnitude 4.5 and up, last 7 days",
      about: "Every earthquake of magnitude 4.5 or more in the last seven days. The dot grows with the magnitude and fades with age.",
      credit: { text: "U.S. Geological Survey", url: "https://earthquake.usgs.gov/earthquakes/feed/" },
      color: "#ffc233",
      url: () => "https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/4.5_week.geojson",
      everyMinutes: 5,
      snapshot: snapshot.earthquakes,
      parse: (json) => (json?.features ?? []).map((f) => ({
        id: String(f?.id ?? ""),
        lon: f?.geometry?.coordinates?.[0],
        lat: f?.geometry?.coordinates?.[1],
        depth: f?.geometry?.coordinates?.[2] ?? null,
        mag: f?.properties?.mag,
        title: String(f?.properties?.place || "Unknown place"),
        time: f?.properties?.time ?? null,
        url: web2(f?.properties?.url)
      })).filter((p) => p.id && onEarth(p.lat, p.lon) && finite(p.mag)),
      style: (p, now) => ({ size: 5 + Math.max(0, p.mag - 4) * 5.5, color: "#ffc233", alpha: now - p.time < 864e5 ? 0.95 : 0.6 }),
      rank: (a, b) => b.mag - a.mag,
      label: (p) => ({ value: "M " + p.mag.toFixed(1), name: p.title }),
      card: (p) => ({ title: "Magnitude " + p.mag.toFixed(1), lines: [p.title, finite(p.depth) ? "Depth " + Math.round(p.depth) + " km" : ""], time: p.time, url: p.url, link: "Open the USGS page" })
    },
    events: {
      title: "Natural events",
      hint: "fires, storms, volcanoes, ice",
      about: "Open events tracked by NASA: wildfires, storms, volcanoes, floods, ice. Curated for browsing, not an official source for exact places and times.",
      credit: { text: "NASA EONET", url: "https://eonet.gsfc.nasa.gov/" },
      color: "#ff7a2f",
      url: () => "https://eonet.gsfc.nasa.gov/api/v3/events?status=open&days=30&limit=300",
      everyMinutes: 60,
      snapshot: snapshot.events,
      parse: (json) => (json?.events ?? []).map((e) => {
        const last = (e?.geometry ?? []).filter((g) => g?.type === "Point").at(-1);
        return {
          id: String(e?.id ?? ""),
          kind: String(e?.categories?.[0]?.id ?? ""),
          title: String(e?.title || "Event"),
          lon: last?.coordinates?.[0],
          lat: last?.coordinates?.[1],
          time: last ? Date.parse(last.date) || null : null,
          amount: last?.magnitudeValue ?? null,
          unit: String(last?.magnitudeUnit ?? ""),
          url: web2(e?.sources?.[0]?.url)
        };
      }).filter((p) => p.id && onEarth(p.lat, p.lon)),
      style: (p) => ({ size: p.kind === "severeStorms" ? 13 : 10, color: (EVENT_KINDS[p.kind] ?? ["", "#ff7a2f"])[1], alpha: 0.95 }),
      // Planned burns are most of the list and the least interesting part of it: they come last.
      rank: (a, b) => /^prescribed/i.test(a.title) - /^prescribed/i.test(b.title) || (b.time ?? 0) - (a.time ?? 0),
      label: (p) => ({ value: (EVENT_KINDS[p.kind] ?? ["Event"])[0], name: p.title }),
      card: (p) => ({ title: p.title, lines: [(EVENT_KINDS[p.kind] ?? ["Event"])[0], p.amount != null ? Number(p.amount).toLocaleString("en") + " " + p.unit : ""], time: p.time, url: p.url, link: "Open the source" })
    }
  };
  var IMAGERY = {
    detail: { title: "Satellite detail", credit: { text: "EOxCloudless by EOX IT Services GmbH (Contains modified Copernicus Sentinel data 2016 & 2017), CC BY 4.0", url: "https://cloudless.eox.at" } },
    terrain: { title: "Mountains", credit: { text: "Terrain Tiles (Mapzen, AWS Open Data; list of data sources)", url: "https://github.com/tilezen/joerd/blob/master/docs/attribution.md" } },
    clouds: { title: "Clouds", hint: "yesterday, from space", about: "What the VIIRS instrument on the NOAA-20 satellite photographed yesterday. It hides when you come close.", color: "#e8f1ff", credit: { text: "NASA GIBS, VIIRS NOAA-20", url: "https://www.earthdata.nasa.gov/gibs" } },
    rain: { title: "Rain", hint: "last satellite estimate", about: "Rain and snow estimated by the GPM satellites (IMERG), a new picture every half hour.", color: "#46b4ff", credit: { text: "NASA GIBS, GPM IMERG", url: "https://www.earthdata.nasa.gov/gibs" } },
    lights: { title: "City lights", hint: "on the dark side", about: "Night lights photographed in 2016. You see them where it is night right now.", color: "#ffd98a", credit: { text: "NASA Black Marble", url: "https://science.nasa.gov/earth/earth-observatory/earth-at-night/maps" } }
  };
  var BASE_CREDITS = [{ text: "NASA Blue Marble", url: "https://science.nasa.gov/earth/earth-observatory/blue-marble-next-generation/base-topography-bathymetry" }, { text: "CesiumJS", url: "https://cesium.com/platform/cesiumjs/" }];

  // src/index.js
  function createGlobe(target, options = {}) {
    const container = typeof target === "string" ? document.querySelector(target) : target;
    if (!container) throw new Error("No element matches " + target);
    const listeners = { pick: [], move: [], data: [], imagery: [] };
    const emit = (name, ...args) => listeners[name].forEach((fn) => fn(...args));
    const sources = { ...SOURCES, ...options.sources ?? {} };
    const on = /* @__PURE__ */ new Set();
    const data = {};
    const timers = {};
    const engine = createEngine(container, { ...options, onPick: (...a) => emit("pick", ...a), onMove: (...a) => emit("move", ...a), onImagery: (...a) => emit("imagery", ...a) });
    const draw = (name) => {
      const d = data[name];
      engine.setPoints(name, d.points, (p) => sources[name].style(p, d.live ? Date.now() : d.takenAt));
    };
    async function refresh(name) {
      clearTimeout(timers[name]);
      if (!on.has(name)) return;
      timers[name] = setTimeout(() => refresh(name), sources[name].everyMinutes * 6e4);
      if (document.hidden && data[name]) return;
      const answer = await loadSource(sources[name], { fetch: options.fetch, timeoutMs: options.timeoutMs });
      if (!on.has(name)) return;
      if (!answer.live && data[name]?.live) data[name] = { ...data[name], error: answer.error };
      else data[name] = answer;
      draw(name);
      emit("data", name, data[name]);
    }
    const globe = {
      engine,
      quality: engine.quality,
      layers: () => [...on, ...engine.imagery()],
      data: (name) => data[name],
      // name: 'earthquakes', 'events', 'clouds', 'rain', 'lights', or one of your own sources
      async setLayer(name, visible = true) {
        if (IMAGERY[name]) return engine.setImagery(name, visible);
        if (!sources[name]) throw new Error('Unknown layer "' + name + '". Known: ' + [...Object.keys(sources), "clouds", "rain", "lights"].join(", "));
        if (visible) {
          on.add(name);
          await refresh(name);
        } else {
          on.delete(name);
          clearTimeout(timers[name]);
          delete data[name];
          engine.setPoints(name, null);
        }
        return true;
      },
      refresh,
      flyTo: engine.flyTo,
      async goTo(query) {
        const place = await findPlace(query, { fetch: options.fetch });
        if (!place) return null;
        place.ground = await engine.groundAt(place.lat, place.lon);
        engine.setPoints("place", [place], () => ({ size: 12, color: "#ffffff", alpha: 1 }));
        const wide = place.viewKm > 400;
        const close = !wide && await engine.hasDetail();
        await engine.flyTo(place.lat, place.lon, { height: close ? place.viewKm * 700 : Math.max(16e5, place.viewKm * 1200), seconds: 3.5, tilt: close });
        return place;
      },
      clearPlace: () => engine.setPoints("place", null),
      home: (seconds = 2.5) => {
        const c = engine.center();
        return engine.flyTo(Math.max(-35, Math.min(35, c.lat)), c.lon, { height: engine.wholeEarth(), seconds });
      },
      on(name, fn) {
        if (!listeners[name]) throw new Error("Unknown event " + name);
        listeners[name].push(fn);
        return () => {
          listeners[name] = listeners[name].filter((f) => f !== fn);
        };
      },
      // What has to be written on the page for what is on screen now.
      credits() {
        const seen = engine.imageryStatus();
        const used = [...Object.keys(IMAGERY).filter((k) => engine.imagery().includes(k) || (seen[k]?.ok ?? 0) > 0).map((k) => IMAGERY[k].credit), ...[...on].map((k) => sources[k].credit)];
        return [...BASE_CREDITS, ...used].filter((c, i, all) => c && all.findIndex((x) => x.text === c.text) === i);
      },
      measureFps: engine.measureFps,
      pause: engine.pause,
      resume: engine.resume,
      destroy() {
        Object.values(timers).forEach(clearTimeout);
        on.clear();
        engine.destroy();
      }
    };
    for (const name of options.layers ?? ["earthquakes"]) globe.setLayer(name, true);
    return globe;
  }
  return __toCommonJS(index_exports);
})();
