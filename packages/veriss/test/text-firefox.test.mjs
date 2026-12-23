// Firefox's text width (ua: 'firefox'): Gecko takes each glyph's own advance in whole font units, adds the kerning
// unrounded and keeps the sum in app units (1/60 CSS px): a line is Σ round((round(own advance in font units) · size /
// unitsPerEm + kerning) · 60) / 60. Chromium
// and WebKit add the unrounded advances (Chromium snapping the run to 1/64 px), so a long string can be wider in
// Firefox than the Chromium bound (Roboto 12px, 73 characters: 0.17px).
import {test} from 'vite-plus/test';
import assert from 'node:assert/strict';
import {analyzeHTML} from '../src/html.mjs';
import {loadTextMetrics} from '../src/text-node.mjs';
import { fileURLToPath } from 'node:url';

const fixture = name => fileURLToPath(new URL(`../text-metrics/fixtures/${name}`, import.meta.url));
const metrics = await loadTextMetrics({fonts: {Roboto: {file: fixture('roboto-variable.ttf')}, 'Noto Sans JP': {file: fixture('japanese-variable.ttf')}}});
const roboto = (size, weight = 400, extra = {}) => ({family: 'Roboto', size, lineHeight: 22, weight, ...extra});
const name = 'Campaign: Sample Advertising Holdings International Autumn Video Campaign';

// Range widths in Firefox 157 (Playwright 1.64.1), the same on Linux and macOS, as app units (1/60 px).
const recorded = [
  [name, roboto(12), 25238],
  ['Brand: Sample', roboto(12), 4640],
  ['Campaign', roboto(14), 3810],
  ['The quick brown fox jumps over the lazy dog', roboto(16, 500), 19103], // an interpolated weight: whole font units
  ['The quick brown fox jumps over the lazy dog', roboto(20, 700), 24023],
  ['Publish now', roboto(16, 400, {letterSpacing: 0.33}), 5421], // letter-spacing in app units too
  ['iiiiiiiiiiiiiiiiiiii', roboto(16), 4660],
  ['AVAVAVAVAVAVAVAV', roboto(13.5, 700), 8125], // kerning at an interpolated weight: added unrounded
  ['To Ty LT', roboto(12, 700), 2685],
];

test('measureText gives the width Firefox lays the line out at, and its 1/64 px bound', () => {
  for (const [text, font, appUnits] of recorded) {
    const m = metrics.measureText({font, text});
    assert.ok(Math.abs(m.firefox.width - appUnits / 60) < 1e-9, `${text} ${font.size}px ${font.weight}: ${m.firefox.width} vs Firefox ${appUnits / 60}`);
    assert.equal(m.firefox.bound, Math.ceil(appUnits / 60 * 64 - 1e-9) / 64);
  }
  // The observed case: the Chromium bound is below Firefox's width.
  const long = metrics.measureText({font: roboto(12), text: name});
  assert.ok(long.bound < long.firefox.width && long.firefox.width - long.bound > 0.14, `${long.bound} ${long.firefox.width}`);
});

test('a one-line text contract carries the Firefox width; wrapping, inline pieces and CJK do not', () => {
  const r = metrics.resolveBoxes({
    '.a': {text: {font: roboto(12), content: name, lang: 'en'}, wrap: 'nowrap'},
    '.b': {text: {font: roboto(12), content: 'Publish now', lang: 'en', inline: {'.k': 'now'}}, wrap: 'nowrap'},
    '.c': {text: {font: {family: 'Noto Sans JP', size: 16, lineHeight: 24, weight: 400}, content: 'テキスト', lang: 'ja'}, wrap: 'nowrap'},
    '.d': {text: {font: roboto(12), characters: 'abcW', maxLength: 10}},
  });
  assert.deepEqual(r['.a'].textMetrics.engines, {firefox: {width: 25238 / 60, bound: Math.ceil(25238 / 60 * 64) / 64}});
  assert.equal(r['.b'].textMetrics.engines, undefined);
  assert.equal(r['.c'].textMetrics.engines, undefined);
  // A character domain: each glyph may round up by half a font unit and 1/120 px.
  const d = r['.d'].textMetrics;
  assert.equal(d.engines.firefox.bounds.length, d.bounds.length);
  d.bounds.forEach((b, n) => assert.ok(d.engines.firefox.bounds[n] >= b && d.engines.firefox.bounds[n] - b <= n * (12 / 2 / 2048 + 1 / 120) + 2 / 64, `n=${n}`));
});

// A nowrap text item, then a 40px block: the block starts where the text ends in that browser.
const page = `<html lang="en"><body><main class="row"><span class="t">${name}</span><div class="k"></div></main></body></html>`;
const css = '*{margin:0;padding:0;box-sizing:border-box}html,body{display:grid;grid-template-columns:minmax(0,1fr)}.row{display:flex}.t{white-space:nowrap;font-family:Roboto;font-size:12px;line-height:22px}.k{flex:none;width:40px;height:10px}';
const boxes = () => metrics.resolveBoxes({'.t': {text: {font: roboto(12), content: name, lang: 'en'}, wrap: 'nowrap'}});
const at = ua => { const r = analyzeHTML(page, {name: 'P', css, viewport: {min: 800, max: 800, height: {min: 300, max: 300}}, boxes: boxes(), ...(ua ? {ua} : {})});
  assert.notEqual(r.status, 'unknown', JSON.stringify(r.diagnostics.filter(d => d.severity === 'unknown').map(d => d.message)));
  const row = r.sizes.find(s => s.box === '.k'); return Number(row.rect.inlineStart.constant.split('/').reduce((a, b) => a / b)); };

test("the analysis under ua: 'firefox' places boxes after the text at Firefox's width", () => {
  const chromium = metrics.measureText({font: roboto(12), text: name});
  assert.equal(at(), chromium.bound);
  assert.equal(at('chromium'), chromium.bound);
  assert.equal(at('webkit'), chromium.bound); // WebKit adds the unrounded advances: within the Chromium bound
  assert.equal(at('firefox'), chromium.firefox.bound);
  assert.equal(at('firefox-linux'), chromium.firefox.bound);
});

test('under Firefox a measured text contract without a Firefox width is Unknown', () => {
  const [selector, contract] = Object.entries(boxes())[0];
  const {engines, ...older} = contract.textMetrics; // a contract resolved before Firefox widths were measured
  assert.ok(engines);
  const r = analyzeHTML(page, {name: 'P', css, viewport: {min: 800, max: 800, height: {min: 300, max: 300}}, boxes: {[selector]: {...contract, textMetrics: older}}, ua: 'firefox'});
  assert.equal(r.status, 'unknown');
  assert.ok(r.diagnostics.some(d => d.code === 'U_LAYOUT_BROWSER' && /1\/60/.test(d.message)), JSON.stringify(r.diagnostics.map(d => d.message)));
  // Chromium still uses it.
  assert.notEqual(analyzeHTML(page, {name: 'P', css, viewport: {min: 800, max: 800, height: {min: 300, max: 300}}, boxes: {[selector]: {...contract, textMetrics: older}}}).status, 'unknown');
});

test('a box between the Chromium bound and the Firefox width: fits in Chromium and WebKit, overflows in Firefox', () => {
  // 420.55px: Chromium 420.47 (bound 420.484), WebKit 420.463, Firefox 420.633 (measured).
  const html = `<html lang="en"><body><main class="box"><span class="t">${name}</span></main></body></html>`;
  const fixed = '*{margin:0;padding:0;box-sizing:border-box}html,body{display:grid;grid-template-columns:minmax(0,1fr)}.box{display:block;width:420.55px}.t{display:block;white-space:nowrap;font-family:Roboto;font-size:12px;line-height:22px}';
  const run = ua => analyzeHTML(html, {name: 'P', css: fixed, viewport: {min: 800, max: 800, height: {min: 300, max: 300}}, boxes: boxes(), ...(ua ? {ua} : {})});
  for (const ua of [undefined, 'chromium', 'webkit']) assert.equal(run(ua).status, 'verified', String(ua));
  const firefox = run('firefox');
  assert.equal(firefox.status, 'violated');
  assert.ok(firefox.diagnostics.some(d => d.code === 'E_LAYOUT_CONTENT' && d.box === '.t'), JSON.stringify(firefox.diagnostics.map(d => d.message)));
});
