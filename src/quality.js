// Picks how much to draw. A weak computer and a phone must both stay smooth without asking anything.
const SOFTWARE = /SwiftShader|llvmpipe|lavapipe|Software|Microsoft Basic/i;
const INTEGRATED = /Intel|Mali|Adreno|PowerVR|Apple GPU/i;
const STRONG = /Iris Xe|\bArc\b|Apple M\d/i;

export const LEVELS = {
  high: { scale: 1.5, screenError: 1.5, terrain: 13, fxaa: true, tileCache: 300, clouds: true, fog: true },
  medium: { scale: 1, screenError: 2.5, terrain: 11, fxaa: false, tileCache: 120, clouds: true, fog: true },
  phone: { scale: 1.125, screenError: 3, terrain: 10, fxaa: false, tileCache: 90, clouds: false, fog: true },
  minimal: { scale: 0.75, screenError: 4, terrain: 0, fxaa: false, tileCache: 60, clouds: false, fog: false },
};

// Pure: takes facts about the device, returns the settings.
export function pickQuality({ renderer = '', touch = false, width = 1280, cores = 4, memory = 8, pixelRatio = 1 } = {}) {
  const software = SOFTWARE.test(renderer);
  const phone = touch || width < 768;
  const integrated = INTEGRATED.test(renderer) && !STRONG.test(renderer);
  const level = software ? 'minimal' : phone ? 'phone' : integrated || cores <= 4 || memory <= 4 ? 'medium' : 'high';
  const settings = LEVELS[level];
  return { level, renderer, ...settings, scale: Math.min(settings.scale, level === 'minimal' ? settings.scale : Math.max(1, pixelRatio)) };
}

export function readDevice(win = window) {
  let renderer = '';
  try {
    const canvas = win.document.createElement('canvas');
    const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
    const info = gl && gl.getExtension('WEBGL_debug_renderer_info');
    renderer = gl ? String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER)) : '';
    gl?.getExtension('WEBGL_lose_context')?.loseContext();
  } catch { /* no WebGL: Cesium will say so */ }
  return {
    renderer,
    touch: win.matchMedia('(pointer: coarse)').matches,
    width: win.innerWidth,
    cores: win.navigator.hardwareConcurrency || 4,
    memory: win.navigator.deviceMemory || 8,
    pixelRatio: win.devicePixelRatio || 1,
  };
}
