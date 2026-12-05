// font-synthesis lets a browser fake bold, oblique, small caps or sub/superscript glyphs the used face lacks. The text
// metrics never ask for one: they shape a mapped font file only at a weight it serves, and the engine decides text only
// in font-style and font-variant normal (packages/veriss/test/font-synthesis.test.mjs). Measured here in Chromium,
// Firefox and WebKit: with a face that serves the weight (a variable font with no weight descriptor, or one declaring
// its range), every font-synthesis value gives text the widths and heights of the initial value, and the analysis
// decides the rectangles the browsers draw. Where a face does not serve the weight (its @font-face declares 400, the
// text asks for 700), synthetic bold widens Firefox's text and font-synthesis: none or style turns that off: the value
// does change geometry, which is why the decided text must never be synthesized.
import {test, expect} from '@playwright/test';
import {readFileSync} from 'node:fs';
import {analyzeHTML} from '../packages/veriss/src/html.mjs';
import {loadTextMetrics} from '../packages/veriss/src/text-node.mjs';

const fixtures = new URL('../packages/veriss/text-metrics/fixtures/', import.meta.url);
const data = readFileSync(new URL('roboto-variable.ttf', fixtures)).toString('base64');
const faces = {plain: '', range: 'font-weight:100 900;', w400: 'font-weight:400;'};
const face = Object.entries(faces).map(([name, descriptor]) => `@font-face{font-family:"R-${name}";src:url(data:font/ttf;base64,${data});${descriptor}}`).join('')
  + `@font-face{font-family:"Roboto";src:url(data:font/ttf;base64,${data})}`;
const texts = ['AVATAR Wave To Yo', 'office affluent fifty flow', 'Save changes'];
const sizes = [12, 13.33, 16, 21.7];
const weights = [400, 550, 700];
const values = ['none', 'weight', 'style', 'small-caps', 'weight style', 'weight style small-caps'];

async function measure(page, html) {
  await page.setContent(`<!doctype html><html lang="en"><head><meta charset="utf-8"><style>${face}</style></head><body>${html}</body></html>`);
  // Every face loaded before measuring (document.fonts.ready alone can settle before a data: face is in use).
  await page.evaluate(async () => { await Promise.all([...document.fonts].map(f => f.load())); await document.fonts.ready; });
  return page.evaluate(() => [...document.querySelectorAll('div[data-k]')].map(d => { const r = d.getBoundingClientRect(); return [d.dataset.k, d.dataset.v, r.width, r.height]; }));
}
const row = (family, size, weight, value, text) => `<div data-k="${family}|${size}|${weight}|${text}" data-v="${value}" style="display:flow-root;width:max-content;font-family:${family};font-size:${size}px;line-height:normal;font-weight:${weight};${value === 'initial' ? '' : `font-synthesis:${value};`}white-space:pre">${text}</div>`;

test('with a face that serves the weight, every font-synthesis value gives the widths and heights of the initial one', async ({page}) => {
  let html = '';
  for (const family of ['R-plain', 'R-range']) for (const size of sizes) for (const weight of weights) for (const text of texts) for (const value of ['initial', ...values])
    html += row(family, size, weight, value, text);
  const rows = await measure(page, html);
  const initial = new Map(rows.filter(r => r[1] === 'initial').map(r => [r[0], r]));
  let compared = 0;
  for (const [key, value, width, height] of rows.filter(r => r[1] !== 'initial')) {
    const [, , w, h] = initial.get(key);
    expect(Math.abs(width - w), `${key} ${value} width`).toBeLessThanOrEqual(1e-4);
    expect(Math.abs(height - h), `${key} ${value} height`).toBeLessThanOrEqual(1e-4);
    compared++;
  }
  expect(compared).toBe(2 * sizes.length * weights.length * texts.length * values.length);
});

test('a face that does not serve the weight is synthesized bold, which widens Firefox\'s text unless font-synthesis forbids it', async ({page, browserName}) => {
  let html = '';
  for (const text of texts) for (const value of ['initial', 'none', 'style', 'weight']) html += row('R-w400', 16, 700, value, text);
  const rows = await measure(page, html);
  const at = (text, value) => rows.find(r => r[0] === `R-w400|16|700|${text}` && r[1] === value)[2];
  for (const text of texts) {
    // Without synthesis the text is the 400 instance (the face's declared weight) in every browser.
    expect(Math.abs(at(text, 'style') - at(text, 'none')), text).toBeLessThanOrEqual(1e-4);
    expect(Math.abs(at(text, 'weight') - at(text, 'initial')), text).toBeLessThanOrEqual(1e-4);
    if (browserName === 'firefox') expect(at(text, 'initial') - at(text, 'none'), `${text}: synthetic bold in Firefox`).toBeGreaterThan(1);
  }
});

// The analysis decides text under font-synthesis and its rectangles are the browsers'.
const num = t => { const [n, d = '1'] = String(t ?? '0').split('/'); return Number(n) / Number(d); };
// Text the model measures may be up to 1/4px wider in Firefox; WebKit rounds positions to 1/64px.
const textSlack = 0.5;
for (const value of ['none', 'weight', 'style small-caps']) for (const weight of [400, 700]) test(`font-synthesis: ${value} at weight ${weight}: the decided text is where the browsers draw it`, async ({page}) => {
  const metrics = await loadTextMetrics({fonts: {Roboto: {file: new URL('roboto-variable.ttf', fixtures).pathname}}});
  const css = `*{margin:0;padding:0}html,body{display:grid;grid-template-columns:minmax(0,1fr);align-content:start}body{font-family:Roboto;font-weight:${weight};font-synthesis:${value}}.r{display:flex}.t{flex:none;white-space:nowrap;font-size:16px;line-height:24px}.k{flex:none;width:40px;height:10px}`;
  const html = '<div class="r"><div class="t">AVATAR office</div><div class="k"></div></div>';
  const report = analyzeHTML(`<html lang="en"><body>${html}</body></html>`, metrics.resolveOptions({name: 'P', css, viewport: {min: 320, max: 800, height: {min: 600, max: 600}},
    boxes: {'.t': {text: {font: {family: 'Roboto', size: 16, lineHeight: 24, weight}, content: 'AVATAR office'}, wrap: 'one-line'}}}));
  expect(report.status, JSON.stringify(report.diagnostics.filter(d => d.severity === 'unknown').map(d => d.message))).toBe('verified');
  let compared = 0;
  for (const width of [320, 800]) {
    await page.setViewportSize({width, height: 600});
    await page.setContent(`<!doctype html><html lang="en"><head><meta charset="utf-8"><style>${face}${css}</style></head><body>${html}</body></html>`);
    await page.evaluate(async () => { await Promise.all([...document.fonts].map(f => f.load())); await document.fonts.ready; });
    for (const row of report.sizes.filter(s => s.rect && ['.t', '.k'].includes(s.box))) {
      const browser = await page.evaluate(selector => { const r = document.querySelector(selector).getBoundingClientRect(); return [r.left, r.top, r.width, r.height]; }, row.box);
      const model = ['inlineStart', 'blockStart', 'inlineSize', 'blockSize'].map(k => num(row.rect[k].constant) + width * num(row.rect[k].coefficient));
      for (const k of [0, 1, 2, 3]) expect(Math.abs(model[k] - browser[k]), `${row.box} ${['x', 'y', 'width', 'height'][k]} at ${width}: model ${model[k]}, browser ${browser[k]}`).toBeLessThanOrEqual(textSlack);
      compared++;
    }
  }
  expect(compared).toBeGreaterThan(0);
});
