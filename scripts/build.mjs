// dist/ holds plain scripts, so the demo also opens with a double click (browsers block modules and images from disk).
//   node scripts/build.mjs           writes dist/
//   node scripts/build.mjs --check   fails if dist/ is not what the sources produce
import { build } from 'esbuild';
import { readFileSync, writeFileSync } from 'node:fs';
const at = (p) => new URL('../' + p, import.meta.url);
const bundle = await build({ entryPoints: [at('src/index.js').pathname], bundle: true, format: 'iife', globalName: 'LiveEarthGlobe', target: 'es2022', charset: 'utf8', write: false, legalComments: 'inline', banner: { js: '/* live-earth-globe 1.0.0, MIT. Built from src/ by scripts/build.mjs. */' } });
const inline = (file) => 'data:image/jpeg;base64,' + readFileSync(at(file)).toString('base64');
const out = {
  'dist/live-earth-globe.js': bundle.outputFiles[0].text,
  'dist/live-earth-globe.textures.js': `/* The two NASA pictures in assets/, written as text. Only needed when the page is opened from disk. */\nwindow.LiveEarthGlobeTextures = {\n  day: '${inline('assets/earth-day.jpg')}',\n  night: '${inline('assets/earth-night.jpg')}',\n};\n`,
};
for (const [file, text] of Object.entries(out)) {
  if (!process.argv.includes('--check')) writeFileSync(at(file), text);
  else if (readFileSync(at(file), 'utf8') !== text) { console.error(file + ' is out of date: run "npm run build"'); process.exitCode = 1; }
}
if (!process.exitCode) console.log('dist/ ' + (process.argv.includes('--check') ? 'matches the sources' : 'written'));
