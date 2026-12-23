import {test} from 'vite-plus/test';
import assert from 'node:assert/strict';
import {fileURLToPath} from 'node:url';
import {analyzeHTML} from '../src/html.mjs';
import {loadTextMetrics} from '../src/text-node.mjs';
import {aatLayout} from '../src/text.mjs';

// text-rendering: optimizeLegibility and geometricPrecision turn on kerning and ligatures, which the shaping of the
// text metrics already applies (as the browsers do under auto): the same widths and heights in Chromium, Firefox and
// WebKit (e2e/layout-text-rendering.spec.mjs), except that WebKit also applies a font's AAT tables under
// optimizeLegibility. optimizeSpeed turns them off in Chromium and WebKit: Unknown.
const file = fileURLToPath(new URL('../text-metrics/fixtures/roboto-variable.ttf', import.meta.url));
const metrics = await loadTextMetrics({fonts: {Roboto: {file}, JP: {file: fileURLToPath(new URL('../text-metrics/fixtures/japanese-variable.ttf', import.meta.url))}}});
const run = value => analyzeHTML('<html lang="en"><body><div class="t">AVATAR office</div></body></html>', metrics.resolveOptions({
  name: 'P', viewport: {min: 320, max: 800, height: {min: 600, max: 900}},
  css: `*{margin:0}html,body{display:grid;grid-template-columns:minmax(0,1fr);align-content:start}body{font-family:Roboto;font-weight:400}.t{font-size:16px;line-height:24px;text-rendering:${value}}`,
  boxes: {'.t': {text: {font: {family: 'Roboto', size: 16, lineHeight: 24, weight: 400}, content: 'AVATAR office'}, wrap: 'one-line'}}}));
const unknowns = r => r.diagnostics.filter(d => d.severity === 'unknown').map(d => d.message);
const rect = r => r.sizes.filter(s => s.box === '.t' && s.rect).map(s => JSON.stringify(s.rect));

test('optimizeLegibility and geometricPrecision lay the text out as auto does', () => {
  const auto = run('auto');
  assert.equal(auto.status, 'verified', JSON.stringify(unknowns(auto)));
  for (const value of ['optimizeLegibility', 'optimizelegibility', 'geometricPrecision']) {
    const r = run(value);
    assert.equal(r.status, 'verified', `${value} ${JSON.stringify(unknowns(r))}`);
    assert.deepEqual(rect(r), rect(auto));
  }
});

test('optimizeSpeed, which turns kerning and ligatures off, stays Unknown', () => {
  const r = run('optimizeSpeed');
  assert.equal(r.status, 'unknown');
  assert.ok(unknowns(r).some(m => /text-rendering/.test(m)), JSON.stringify(unknowns(r)));
});

// Found in review (#150): WebKit applies a font's Apple Advanced Typography tables (morx, kerx, trak) under
// optimizeLegibility, in Latin text too (PingFang, Hoefler Text, Apple Chancery, Skia were wider or narrower).
test('optimizeLegibility is decided only with a font known to carry no AAT tables', () => {
  const options = (value, aat) => {
    const o = metrics.resolveOptions({name: 'P', viewport: {min: 320, max: 800, height: {min: 600, max: 900}},
      css: `*{margin:0}html,body{display:grid;grid-template-columns:minmax(0,1fr);align-content:start}body{font-family:Roboto;font-weight:400;text-rendering:${value}}.t{font-size:16px;line-height:24px}`,
      boxes: {'.t': {text: {font: {family: 'Roboto', size: 16, lineHeight: 24, weight: 400}, content: 'Save changes'}, wrap: 'one-line'}}});
    const font = Object.values(o.boxes)[0].textMetrics.font;
    if (aat === undefined) delete font.aat; else font.aat = aat;
    return o;
  };
  const page = (value, aat) => analyzeHTML('<html lang="en"><body><div class="t">Save changes</div></body></html>', options(value, aat));
  // Inherited from body; the fixture font has no AAT table.
  assert.equal(page('optimizeLegibility', false).status, 'verified');
  for (const aat of [true, undefined]) {
    const r = page('optimizeLegibility', aat);
    assert.equal(r.status, 'unknown', String(aat));
    assert.ok(unknowns(r).some(m => /Apple Advanced Typography/.test(m)), JSON.stringify(unknowns(r)));
    // auto and geometricPrecision do not apply them.
    assert.equal(page('geometricPrecision', aat).status, 'verified');
    assert.equal(page('auto', aat).status, 'verified');
  }
});

test('the AAT tables are read from the font file, in every face of a collection', () => {
  const sfnt = tags => { const b = new Uint8Array(12 + 16 * tags.length), v = new DataView(b.buffer); v.setUint32(0, 0x00010000); v.setUint16(4, tags.length); tags.forEach((t, i) => b.set([...t].map(c => c.charCodeAt(0)), 12 + 16 * i)); return b; };
  assert.equal(aatLayout(sfnt(['GPOS', 'GSUB', 'cmap'])), false);
  for (const t of ['morx', 'mort', 'kerx', 'trak']) assert.equal(aatLayout(sfnt(['cmap', t])), true, t);
  const face = sfnt(['cmap', 'trak']), ttc = new Uint8Array(20 + face.length), v = new DataView(ttc.buffer);
  ttc.set([...'ttcf'].map(c => c.charCodeAt(0))); v.setUint32(8, 1); v.setUint32(12, 20); ttc.set(face, 20);
  // Offsets inside the face are from the start of the file.
  assert.equal(aatLayout(ttc), true);
  assert.equal(aatLayout(new Uint8Array(3)), true, 'unreadable data counts as carrying them');
});

// Found in review (#150): a value given by var() was never checked (the declaration was dropped at parse time).
test('text-rendering and font-kerning given by var() are checked once substituted', () => {
  const page = css => analyzeHTML('<html lang="en"><body><div class="t">AVATAR office</div></body></html>', metrics.resolveOptions({
    name: 'P', viewport: {min: 320, max: 800, height: {min: 600, max: 900}},
    css: `*{margin:0}html,body{display:grid;grid-template-columns:minmax(0,1fr);align-content:start}body{font-family:Roboto;font-weight:400}.t{font-size:16px;line-height:24px}${css}`,
    boxes: {'.t': {text: {font: {family: 'Roboto', size: 16, lineHeight: 24, weight: 400}, content: 'AVATAR office'}, wrap: 'one-line'}}}));
  assert.equal(page(':root{--r:optimizeSpeed}body{text-rendering:var(--r)}').status, 'unknown');
  assert.equal(page('body{text-rendering:var(--nope, optimizeSpeed)}').status, 'unknown');
  assert.equal(page(':root{--r:optimizeLegibility}body{text-rendering:var(--r)}').status, 'verified');
  // font-kerning: none turns kerning off (wider in every browser); auto and normal kern as the shaping does.
  assert.equal(page('body{font-kerning:none}').status, 'unknown');
  assert.equal(page(':root{--k:none}body{font-kerning:var(--k)}').status, 'unknown');
  assert.equal(page('body{font-kerning:normal}').status, 'verified');
  assert.equal(page('.t{font-kerning:auto}').status, 'verified');
});
