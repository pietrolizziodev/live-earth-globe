// live-earth-globe: the public API. See README.md for examples.
import { createEngine } from './engine.js';
import { loadSource } from './load.js';
import { findPlace, knownPlaces } from './places.js';
import { BASE_CREDITS, EVENT_KINDS, IMAGERY, SOURCES } from './sources.js';

export { BASE_CREDITS, EVENT_KINDS, IMAGERY, SOURCES, findPlace, knownPlaces, loadSource };
export { pickQuality } from './quality.js';

export function createGlobe(target, options = {}) {
  const container = typeof target === 'string' ? document.querySelector(target) : target;
  if (!container) throw new Error('No element matches ' + target);
  const listeners = { pick: [], move: [], data: [], imagery: [] };
  const emit = (name, ...args) => listeners[name].forEach((fn) => fn(...args));
  const sources = { ...SOURCES, ...(options.sources ?? {}) };
  const on = new Set();
  const data = {};
  const timers = {};
  const engine = createEngine(container, { ...options, onPick: (...a) => emit('pick', ...a), onMove: (...a) => emit('move', ...a), onImagery: (...a) => emit('imagery', ...a) });

  const draw = (name) => { const d = data[name]; engine.setPoints(name, d.points, (p) => sources[name].style(p, d.live ? Date.now() : d.takenAt)); };
  async function refresh(name) {
    clearTimeout(timers[name]);
    if (!on.has(name)) return;
    timers[name] = setTimeout(() => refresh(name), sources[name].everyMinutes * 60000);
    if (document.hidden && data[name]) return; // nobody is looking: ask again at the next round
    const answer = await loadSource(sources[name], { fetch: options.fetch, timeoutMs: options.timeoutMs });
    if (!on.has(name)) return;
    // Live data that is a few minutes old is better than the saved copy.
    if (!answer.live && data[name]?.live) data[name] = { ...data[name], error: answer.error };
    else data[name] = answer;
    draw(name);
    emit('data', name, data[name]);
  }

  const globe = {
    engine,
    quality: engine.quality,
    layers: () => [...on, ...engine.imagery()],
    data: (name) => data[name],
    // name: 'earthquakes', 'events', 'clouds', 'rain', 'lights', or one of your own sources
    async setLayer(name, visible = true) {
      if (IMAGERY[name]) return engine.setImagery(name, visible);
      if (!sources[name]) throw new Error('Unknown layer "' + name + '". Known: ' + [...Object.keys(sources), 'clouds', 'rain', 'lights'].join(', '));
      if (visible) { on.add(name); await refresh(name); } else { on.delete(name); clearTimeout(timers[name]); delete data[name]; engine.setPoints(name, null); }
      return true;
    },
    refresh,
    flyTo: engine.flyTo,
    async goTo(query) {
      const place = await findPlace(query, { fetch: options.fetch });
      if (!place) return null;
      place.ground = await engine.groundAt(place.lat, place.lon);
      engine.setPoints('place', [place], () => ({ size: 12, color: '#ffffff', alpha: 1 }));
      const wide = place.viewKm > 400;
      const close = !wide && (await engine.hasDetail()); // without sharp pictures a city is only a blur: stay high
      await engine.flyTo(place.lat, place.lon, { height: close ? place.viewKm * 700 : Math.max(1.6e6, place.viewKm * 1200), seconds: 3.5, tilt: close });
      return place;
    },
    clearPlace: () => engine.setPoints('place', null),
    home: (seconds = 2.5) => { const c = engine.center(); return engine.flyTo(Math.max(-35, Math.min(35, c.lat)), c.lon, { height: engine.wholeEarth(), seconds }); },
    on(name, fn) { if (!listeners[name]) throw new Error('Unknown event ' + name); listeners[name].push(fn); return () => { listeners[name] = listeners[name].filter((f) => f !== fn); }; },
    // What has to be written on the page for what is on screen now.
    credits() {
      const seen = engine.imageryStatus();
      const used = [...Object.keys(IMAGERY).filter((k) => engine.imagery().includes(k) || (seen[k]?.ok ?? 0) > 0).map((k) => IMAGERY[k].credit), ...[...on].map((k) => sources[k].credit)];
      return [...BASE_CREDITS, ...used].filter((c, i, all) => c && all.findIndex((x) => x.text === c.text) === i);
    },
    measureFps: engine.measureFps,
    pause: engine.pause,
    resume: engine.resume,
    destroy() { Object.values(timers).forEach(clearTimeout); on.clear(); engine.destroy(); },
  };
  for (const name of options.layers ?? ['earthquakes']) globe.setLayer(name, true);
  return globe;
}
