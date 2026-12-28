// The page around the globe: layers, search, cards, tour. Everything it uses from the library is public API.
// Address options: ?layers=earthquakes,rain  ?lat=41.9&lon=12.5&height=900000  ?time=2026-06-21T12:00Z  ?quality=high  ?offline  ?fps
(() => {
  const $ = (id) => document.getElementById(id);
  const el = (tag, props = {}, ...children) => { const n = Object.assign(document.createElement(tag), props); n.append(...children); return n; };
  const { createGlobe, SOURCES, IMAGERY, knownPlaces } = window.LiveEarthGlobe ?? {};
  const params = new URLSearchParams(location.search);
  const number = (name) => (params.has(name) && Number.isFinite(Number(params.get(name))) ? Number(params.get(name)) : undefined);
  const time = params.has('time') && !Number.isNaN(Date.parse(params.get('time'))) ? Date.parse(params.get('time')) : undefined;
  const offline = params.has('offline');
  const phone = matchMedia('(max-width: 720px)');
  const day = (t) => new Date(t).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
  const moment = (t) => (t ? new Date(t).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'UTC' }) + ' UTC' : '');

  let globe;
  try {
    globe = window.globe = createGlobe('#globe', {
      textures: window.LiveEarthGlobeTextures ?? { day: 'assets/earth-day.jpg', night: 'assets/earth-night.jpg' },
      slimCesium: true, layers: [], time, lat: number('lat'), lon: number('lon'), height: number('height'),
      ...(params.has('quality') ? { quality: params.get('quality') } : {}),
      ...(offline ? { offline: true, fetch: () => Promise.reject(new Error('offline mode')) } : {}),
    });
  } catch (error) {
    $('loading').className = 'failed';
    $('loading').textContent = 'The 3D Earth cannot start here: ' + error.message;
    return;
  }

  // ---- layers ---------------------------------------------------------------------------------------------------
  const NAMES = ['earthquakes', 'events', 'clouds', 'rain', 'lights'];
  const info = (name) => SOURCES[name] ?? IMAGERY[name];
  const asked = params.get('layers')?.split(',').filter((n) => NAMES.includes(n));
  const start = asked ?? ['earthquakes', 'events', 'lights', ...(globe.quality.clouds && !offline ? ['clouds'] : [])];
  const boxes = {};
  for (const name of NAMES) {
    const box = boxes[name] = el('input', { type: 'checkbox', checked: start.includes(name) });
    box.setAttribute('role', 'switch');
    box.addEventListener('change', () => show(name, box.checked));
    const dot = el('i'); dot.style.setProperty('--dot', info(name).color);
    $('layers').append(el('label', { className: 'layer', title: info(name).about }, dot, el('span', {}, el('strong', { textContent: info(name).title }), el('small', { textContent: info(name).hint })), box));
  }
  async function show(name, on) {
    boxes[name].checked = on;
    await globe.setLayer(name, on);
    update();
  }

  function update() {
    // 1. what is saved and what is live
    const saved = ['earthquakes', 'events'].filter((name) => globe.data(name) && !globe.data(name).live);
    const notes = saved.length ? [`No answer from ${saved.map((n) => info(n).credit.text).join(' and ')}. You see saved data: ${saved.map((n) => `${info(n).title.toLowerCase()} of ${day(globe.data(n).takenAt)}`).join(', ')}.`] : [];
    const pictures = globe.engine.imageryStatus();
    for (const name of ['clouds', 'rain']) if (boxes[name].checked && pictures[name]?.failed && !pictures[name].ok) notes.push(`${info(name).title}: the pictures are not reachable now.`);
    $('notice').textContent = notes.join(' ');
    $('notice').hidden = !notes.length;
    // 2. what is happening
    const rows = ['earthquakes', 'events'].flatMap((name) => { const d = globe.data(name); return d ? [...d.points].sort(SOURCES[name].rank).slice(0, 3).map((p) => [name, p]) : []; });
    $('now').replaceChildren(...rows.map(([name, p]) => {
      const { value, name: where } = SOURCES[name].label(p);
      const b = el('b', { textContent: value }); b.style.setProperty('--dot', SOURCES[name].style(p, Date.now()).color);
      const button = el('button', { type: 'button', title: where }, b, el('span', { textContent: where }));
      button.addEventListener('click', () => { stopTour(); closeSheet(); visit(name, p); });
      return el('li', {}, button);
    }));
    $('now-title').hidden = !rows.length;
    // 3. credits: the licences ask for them, so they follow what is on screen
    $('credits').replaceChildren(...globe.credits().flatMap((c, i) => [i ? ' · ' : 'Data and pictures: ', el('a', { href: c.url, target: '_blank', rel: 'noopener', textContent: c.text })]));
  }

  // ---- cards ----------------------------------------------------------------------------------------------------
  const line = (text, className = '') => el('p', { textContent: text, className });
  const out = (url, text) => el('p', {}, el('a', { href: url, target: '_blank', rel: 'noopener', textContent: text }));
  function card(title, ...body) { $('card-title').textContent = title; $('card-body').replaceChildren(...body.filter(Boolean)); $('card').hidden = false; $('card').scrollTop = 0; }
  $('card-close').addEventListener('click', () => { $('card').hidden = true; globe.clearPlace(); });
  function describe(name, p) {
    const c = SOURCES[name].card(p);
    card(c.title, ...c.lines.filter(Boolean).map((t) => line(t, 'text')), c.time && line(moment(c.time)), c.url && out(c.url, c.link));
  }
  // Without the satellite tiles the built-in picture gets blurry up close, so stay a bit higher.
  async function visit(name, p, seconds = 3) { describe(name, p); return globe.flyTo(p.lat, p.lon, { height: (await globe.engine.hasDetail()) ? 2.8e6 : 5e6, seconds }); }
  globe.on('pick', (name, p) => { if (SOURCES[name]) { stopTour(); closeSheet(); describe(name, p); } });

  // The first photo that loads. If none does, no empty frame.
  function figure([photo, ...others]) {
    if (!photo) return null;
    const img = el('img', { src: photo.src, alt: photo.title, referrerPolicy: 'no-referrer' });
    const box = el('figure', {}, img, el('figcaption', {}, el('a', { href: photo.page, target: '_blank', rel: 'noopener', textContent: `${photo.title}. ${photo.author}, ${photo.license}` })));
    img.addEventListener('error', () => { const next = figure(others); if (next) box.replaceWith(next); else box.remove(); });
    return box;
  }

  $('known').append(...knownPlaces.map((value) => el('option', { value })));
  $('search').addEventListener('submit', async (e) => {
    e.preventDefault();
    const query = $('q').value.trim();
    const go = e.target.querySelector('button');
    if (!query || go.disabled) return;
    stopTour(); closeSheet(); $('q').blur();
    go.disabled = true;
    try {
      const place = await globe.goTo(query);
      if (!place) return card('Nothing found', line(`No place called "${query}" with a position.`, 'text'), !navigator.onLine && line('You are offline: only the names in the list work.'));
      card(place.title, figure(place.photos),
        place.about && line(place.about, 'text'), place.url ? out(place.url, 'Text from Wikipedia, CC BY-SA 4.0') : line(`${place.lat}, ${place.lon}`),
        place.noAnswer && line('Wikipedia does not answer now, so there is no text and no photo.', 'text'));
    } catch {
      card('No answer from Wikipedia', line(`I cannot look for "${query}" now. Try again in a minute. Coordinates and the names in the list still work.`, 'text'));
    } finally { go.disabled = false; }
  });

  // ---- tour -----------------------------------------------------------------------------------------------------
  let touring = 0;
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  function stopTour() { if (!touring) return; touring = 0; globe.engine.widget.scene.camera.cancelFlight(); $('tour').textContent = 'Take the tour'; }
  $('tour').addEventListener('click', async () => {
    if (touring) return stopTour();
    const id = touring = Date.now();
    $('tour').textContent = 'Stop the tour';
    closeSheet();
    const best = (name, test = () => true) => { const d = globe.data(name); return d && [...d.points].sort(SOURCES[name].rank).find(test); };
    const stops = [['earthquakes', best('earthquakes')], ['events', best('events', (p) => p.kind === 'severeStorms')], ['events', best('events', (p) => p.kind === 'volcanoes')]].filter((s) => s[1]);
    for (const [name, p] of stops) { if (touring !== id) return; await visit(name, p, 4); if (touring !== id) return; await wait(2600); }
    if (touring !== id) return;
    $('card').hidden = true;
    await globe.home(3.5);
    if (touring === id) stopTour();
  });
  $('home').addEventListener('click', () => { stopTour(); closeSheet(); $('card').hidden = true; globe.clearPlace(); globe.home(); });
  $('globe').addEventListener('pointerdown', stopTour);

  // ---- phone sheet, clock, frames per second --------------------------------------------------------------------
  function sheet(open) { $('panel').classList.toggle('open', open); document.body.classList.toggle('sheet', open); $('handle').setAttribute('aria-expanded', String(open)); }
  function closeSheet() { if (phone.matches) sheet(false); }
  $('handle').addEventListener('click', () => sheet(!$('panel').classList.contains('open')));
  sheet(false);
  const tick = () => { $('clock').textContent = (time ? 'Set to ' : '') + new Date(time ?? Date.now()).toLocaleString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'UTC' }) + ' UTC'; };
  tick(); setInterval(tick, 10000);
  if (params.has('fps')) {
    const text = el('span'); const button = el('button', { type: 'button', textContent: 'Measure for 10 seconds' });
    $('fps').append(button, el('br'), text); $('fps').hidden = false;
    button.addEventListener('click', async () => { button.disabled = true; text.textContent = 'Turning the Earth, do not touch it...'; const r = await globe.measureFps(); window.fpsResult = r; text.textContent = `${r.average} fps on average, ${r.slowest1percent} in the slowest 1% of frames. ${r.width}×${r.height}, quality ${r.quality}, ${r.renderer || 'unknown graphics'}`; button.disabled = false; });
  }

  // ---- start ----------------------------------------------------------------------------------------------------
  globe.on('data', update);
  globe.on('imagery', () => setTimeout(update, 300));
  update();
  Promise.all(start.map((name) => show(name, true))).then(() => { document.body.dataset.ready = 'yes'; });
  if (!start.includes('lights')) show('lights', false);
  const { scene } = globe.engine.widget;
  const off = scene.postRender.addEventListener(() => { if (scene.globe.tilesLoaded && scene.imageryLayers.get(0).ready) { $('loading').hidden = true; off(); } });
  setTimeout(() => { $('loading').hidden = true; }, 40000);
})();
