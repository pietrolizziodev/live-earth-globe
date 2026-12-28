import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { test } from 'node:test';
import { snapshot } from '../../src/snapshot.js';
import { BASE_CREDITS, IMAGERY, SOURCES } from '../../src/sources.js';

const root = new URL('../../', import.meta.url);
const read = (p) => readFileSync(new URL(p, root), 'utf8');
const code = [...readdirSync(new URL('src/', root)).map((f) => 'src/' + f), ...readdirSync(new URL('demo/', root)).map((f) => 'demo/' + f), 'index.html'];

test('saved data: real positions, real dates, unique ids', () => {
  for (const [name, { takenAt, points }] of Object.entries(snapshot)) {
    assert.ok(Date.parse(takenAt) > Date.parse('2026-12-01'), name);
    assert.equal(new Set(points.map((p) => p.id)).size, points.length, name);
    for (const p of points) {
      assert.ok(Math.abs(p.lat) <= 90 && Math.abs(p.lon) <= 180, p.id);
      assert.ok(p.time <= Date.parse(takenAt) && p.time > Date.parse('2026-11-01'), p.id);
    }
  }
  assert.ok(snapshot.earthquakes.points.every((p) => p.mag >= 4.5 && p.mag < 10));
});

test('every host the code can call is explained in docs/sources.md, and none needs a key', () => {
  const docs = read('docs/sources.md');
  const hosts = new Set(code.filter((f) => /\.(js|html)$/.test(f)).flatMap((f) => [...read(f).matchAll(/https:\/\/([a-z0-9.-]+\.[a-z]{2,})/g)].map((m) => m[1])));
  for (const host of hosts) assert.ok(docs.includes(host), host + ' is not in docs/sources.md');
  for (const f of code) assert.doesNotMatch(read(f), /api[_-]?key=|access_token=|Bearer /i, f);
});

test('every source has a credit with a link, and the notices name them all', () => {
  const notices = read('THIRD_PARTY_NOTICES.md');
  for (const c of [...BASE_CREDITS, ...Object.values(IMAGERY).map((i) => i.credit), ...Object.values(SOURCES).map((s) => s.credit)]) {
    assert.match(c.url, /^https:\/\//, c.text);
    assert.ok(notices.includes(c.url), c.url + ' is not in THIRD_PARTY_NOTICES.md');
  }
});

test('Cesium is the untouched file of the npm package 1.147.0', () => {
  const sha = createHash('sha256').update(readFileSync(new URL('vendor/cesium/Cesium.js', root))).digest('hex');
  assert.equal(sha, 'ca180396f07e0c96f5f53b4d18d95ffab7a8a2b5cc115aa9a6fe7037a043c2c7');
  assert.ok(existsSync(new URL('vendor/cesium/LICENSE.md', root)));
});

test('the page works from any folder: no absolute paths, no other server', () => {
  const html = read('index.html');
  assert.doesNotMatch(html, /(src|href)="\//);
  assert.doesNotMatch(html, /<script[^>]+src="https?:/);
  for (const [, path] of html.matchAll(/(?:src|href)="((?!data:|https?:|#)[^"]+)"/g)) assert.ok(existsSync(new URL(path, root)), path);
});

test('text from the network never becomes HTML', () => {
  for (const f of code) assert.doesNotMatch(read(f), /innerHTML|outerHTML|insertAdjacentHTML|\beval\(/, f);
});

test('no secrets and no personal data in the files of the project', () => {
  const skip = new Set(['.git', 'node_modules', 'vendor', 'media', 'assets', 'dist', 'package-lock.json']);
  const list = (dir) => readdirSync(dir, { withFileTypes: true }).flatMap((e) => (skip.has(e.name) ? [] : e.isDirectory() ? list(new URL(e.name + '/', dir)) : [new URL(e.name, dir)]));
  const rules = { 'Google API key': /AIza[0-9A-Za-z_-]{35}/, 'private key': /-----BEGIN [A-Z ]*PRIVATE KEY/, 'GitHub token': /\bgh[pousr]_[A-Za-z0-9]{36}/, 'JSON web token': /\beyJ[A-Za-z0-9_-]{15,}\.[A-Za-z0-9_-]{15,}/, 'email address': /[A-Za-z0-9._%+-]+@(?!example\.(com|org|net)\b)[A-Za-z0-9-]+\.(com|org|net|it|de|io|dev)\b/, 'public IP address': /\b(?!127\.|0\.|10\.|192\.168\.)\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3}\b/, 'home folder': /\/(home|Users)\/[A-Za-z0-9]+/ };
  for (const file of list(root)) for (const [what, re] of Object.entries(rules)) assert.doesNotMatch(readFileSync(file, 'utf8'), re, `${what} in ${file.pathname}`);
});
