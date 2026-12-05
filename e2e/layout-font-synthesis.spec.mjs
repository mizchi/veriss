// font-synthesis lets a browser fake bold, oblique or small caps glyphs the used face lacks. Which face is used, at
// which wght, and whether it is synthesized, follows the page's @font-face descriptors (font-weight, font-style,
// unicode-range), not the font file: the engine decides text measured from a font only where a declared face serves its
// weight in normal style and holds every character (packages/veriss/test/font-synthesis.test.mjs). Measured here in
// Chromium, Firefox and WebKit:
// - with a face that serves the weight (a variable font with no weight descriptor, or one declaring its range), every
//   font-synthesis value gives text the widths and heights of the initial value, and the analysis decides the
//   rectangles the browsers draw;
// - a variable face declared 400 draws weight 700 as its 400 instance (Chromium, WebKit; Firefox synthesizes bold on
//   it, wider), and a static bold file declared with no weight is synthesized bold again in Firefox: the analysis is
//   Unknown there, whatever font-synthesis is;
// - under font-synthesis: none a face declared 400 draws weight 700 regular, so its text is not large by weight;
// - a character outside a face's unicode-range is drawn in the next family.
import {test, expect} from '@playwright/test';
import {readFileSync} from 'node:fs';
import {analyzeHTML} from '../packages/veriss/src/html.mjs';
import {loadTextMetrics} from '../packages/veriss/src/text-node.mjs';

const fixtures = new URL('../packages/veriss/text-metrics/fixtures/', import.meta.url);
const data = readFileSync(new URL('roboto-variable.ttf', fixtures)).toString('base64');
const bold = readFileSync(new URL('roboto-bold-static.ttf', fixtures)).toString('base64');
const faces = {plain: '', range: 'font-weight:100 900;', w400: 'font-weight:400;'};
const face = Object.entries(faces).map(([name, descriptor]) => `@font-face{font-family:"R-${name}";src:url(data:font/ttf;base64,${data});${descriptor}}`).join('')
  + `@font-face{font-family:"RB-plain";src:url(data:font/ttf;base64,${bold})}@font-face{font-family:"RB-700";src:url(data:font/ttf;base64,${bold});font-weight:700}`
  + `@font-face{font-family:"R-latin";src:url(data:font/ttf;base64,${data});unicode-range:U+0-40}`;
const texts = ['AVATAR Wave To Yo', 'office affluent fifty flow', 'Save changes'];
const sizes = [12, 13.33, 16, 21.7];
const weights = [400, 550, 700];
const values = ['none', 'weight', 'style', 'small-caps', 'weight style', 'weight style small-caps'];

async function load(page, html, css = '') {
  await page.setContent(`<!doctype html><html lang="en"><head><meta charset="utf-8"><style>${face}${css}</style></head><body>${html}</body></html>`);
  // Every face loaded before measuring (document.fonts.ready alone can settle before a data: face is in use).
  await page.evaluate(async () => { await Promise.all([...document.fonts].map(f => f.load())); await document.fonts.ready; });
}
async function measure(page, html) {
  await load(page, html);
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
  // No weight descriptor on a variable face is its wght axis: the same as font-weight: 100 900.
  for (const [key, value, width] of rows.filter(r => r[0].startsWith('R-plain|'))) {
    const other = rows.find(r => r[0] === key.replace('R-plain|', 'R-range|') && r[1] === value);
    expect(Math.abs(width - other[2]), `${key} ${value}: no descriptor and 100 900`).toBeLessThanOrEqual(1e-4);
  }
});

test('the face the descriptors give, not the file, decides the widths', async ({page, browserName}) => {
  let html = '';
  for (const text of texts) for (const value of ['initial', 'none', 'style', 'weight']) for (const family of ['R-w400', 'R-range', 'RB-plain', 'RB-700']) html += row(family, 16, 700, value, text);
  for (const text of texts) html += row('R-range', 16, 400, 'initial', text);
  const rows = await measure(page, html);
  const at = (family, text, value, weight = 700) => rows.find(r => r[0] === `${family}|16|${weight}|${text}` && r[1] === value)[2];
  for (const text of texts) {
    // 1b: a variable face declared 400, at weight 700, without synthesis: its 400 instance in every browser, not 700.
    for (const value of ['none', 'style']) expect(Math.abs(at('R-w400', text, value) - at('R-range', text, 'initial', 400)), `${text} ${value}`).toBeLessThanOrEqual(1e-4);
    expect(at('R-range', text, 'none') - at('R-w400', text, 'none'), `${text}: the 700 instance is wider`).toBeGreaterThan(0.5);
    // A static bold file declared 700: no synthesis, the same under every value.
    for (const value of ['none', 'style', 'weight']) expect(Math.abs(at('RB-700', text, value) - at('RB-700', text, 'initial')), `${text} ${value}`).toBeLessThanOrEqual(1e-4);
    if (browserName === 'firefox') {
      // Synthetic bold: on the 400 instance (1b) and on the bold file declared with no weight (1a).
      expect(at('R-w400', text, 'initial') - at('R-w400', text, 'none'), `${text}: synthetic bold on the 400 instance`).toBeGreaterThan(1);
      expect(at('RB-plain', text, 'initial') - at('RB-700', text, 'initial'), `${text}: synthetic bold on a bold file`).toBeGreaterThan(1);
      expect(Math.abs(at('RB-plain', text, 'none') - at('RB-700', text, 'initial')), `${text}`).toBeLessThanOrEqual(1e-4);
    }
  }
});

test('a character outside a face\'s unicode-range is drawn in the next family', async ({page}) => {
  const rows = await measure(page, texts.flatMap(text => [row('R-latin, serif', 16, 400, 'initial', text), row('R-range, serif', 16, 400, 'initial', text)]).join(''));
  for (const text of texts) {
    const [a, b] = ['R-latin, serif', 'R-range, serif'].map(f => rows.find(r => r[0] === `${f}|16|400|${text}`)[2]);
    expect(Math.abs(a - b), text).toBeGreaterThan(0.5);
  }
});

// The analysis against the browsers.
const num = t => { const [n, d = '1'] = String(t ?? '0').split('/'); return Number(n) / Number(d); };
// Text the model measures may be up to 1/4px wider in Firefox; WebKit rounds positions to 1/64px.
const textSlack = 0.5;
let metrics;
test.beforeAll(async () => { metrics = await loadTextMetrics({fonts: {Roboto: {file: new URL('roboto-variable.ttf', fixtures).pathname}, RB: {file: new URL('roboto-bold-static.ttf', fixtures).pathname, weight: 700}}}); });
const html = '<div class="r"><div class="t">AVATAR office</div><div class="k"></div></div>';
const analyse = ({family, descriptor, weight, value}) => {
  const fontFace = descriptor === undefined ? '' : `@font-face{font-family:${family};src:url(data:font/ttf;base64,${family === 'RB' ? bold : data});${descriptor}}`;
  const css = `${fontFace}*{margin:0;padding:0}html,body{display:grid;grid-template-columns:minmax(0,1fr);align-content:start}body{font-family:${family};font-weight:${weight};${value ? `font-synthesis:${value};` : ''}}.r{display:flex}.t{flex:none;white-space:nowrap;font-size:16px;line-height:24px}.k{flex:none;width:40px;height:10px}`;
  const report = analyzeHTML(`<html lang="en"><body>${html}</body></html>`, metrics.resolveOptions({name: 'P', css, viewport: {min: 320, max: 800, height: {min: 600, max: 600}},
    boxes: {'.t': {text: {font: {family, size: 16, lineHeight: 24, weight}, content: 'AVATAR office'}, wrap: 'one-line'}}}));
  // (With no @font-face in the analysed CSS the family is a local font to the analysis; the browser gets the file.)
  return {report, css: descriptor === undefined ? `@font-face{font-family:${family};src:url(data:font/ttf;base64,${data})}${css}` : css};
};
const decided = [
  ...['none', 'weight', 'style small-caps'].flatMap(value => [400, 700].map(weight => ({family: 'Roboto', weight, value}))),
  {family: 'Roboto', descriptor: '', weight: 700, value: 'none'},
  {family: 'Roboto', descriptor: 'font-weight:100 900;', weight: 700, value: ''},
  {family: 'Roboto', descriptor: 'font-weight:400;', weight: 400, value: 'none'},
  {family: 'RB', descriptor: 'font-weight:700;', weight: 700, value: ''},
  {family: 'RB', descriptor: 'font-weight:700;', weight: 700, value: 'none'},
];
for (const c of decided) test(`decided: ${JSON.stringify(c)}: the text is where the browsers draw it`, async ({page}) => {
  const {report, css} = analyse(c);
  expect(report.status, JSON.stringify(report.diagnostics.filter(d => d.severity === 'unknown').map(d => d.message))).toBe('verified');
  let compared = 0;
  for (const width of [320, 800]) {
    await page.setViewportSize({width, height: 600});
    await load(page, html, css);
    for (const r of report.sizes.filter(s => s.rect && ['.t', '.k'].includes(s.box))) {
      const browser = await page.evaluate(selector => { const b = document.querySelector(selector).getBoundingClientRect(); return [b.left, b.top, b.width, b.height]; }, r.box);
      const model = ['inlineStart', 'blockStart', 'inlineSize', 'blockSize'].map(k => num(r.rect[k].constant) + width * num(r.rect[k].coefficient));
      for (const k of [0, 1, 2, 3]) expect(Math.abs(model[k] - browser[k]), `${r.box} ${['x', 'y', 'width', 'height'][k]} at ${width}: model ${model[k]}, browser ${browser[k]}`).toBeLessThanOrEqual(textSlack);
      compared++;
    }
  }
  expect(compared).toBeGreaterThan(0);
});

// Found in review: these were verified at the measured wght 700 width, which no browser draws.
const undecided = [
  ...['', 'none', 'weight'].map(value => ({family: 'Roboto', descriptor: 'font-weight:400;', weight: 700, value})),
  {family: 'Roboto', descriptor: 'font-weight:100 600;', weight: 700, value: ''},
  ...['', 'none'].map(value => ({family: 'RB', descriptor: '', weight: 700, value})),
];
for (const c of undecided) test(`Unknown: ${JSON.stringify(c)}: the browsers do not draw the measured face`, async ({page}) => {
  const {report, css} = analyse(c);
  expect(report.status).toBe('unknown');
  expect(report.diagnostics.some(d => d.severity === 'unknown' && /@font-face/.test(d.message))).toBe(true);
  // What the analysis would have said, from the face the file is measured as (a descriptor that serves the weight).
  const {report: served} = analyse({...c, descriptor: c.family === 'RB' ? 'font-weight:700;' : 'font-weight:100 900;'});
  const width = served.sizes.find(s => s.rect && s.box === '.t' && s.range.min <= 800 && s.range.max >= 800).rect.inlineSize;
  await page.setViewportSize({width: 800, height: 600});
  await load(page, html, css);
  const drawn = await page.evaluate(() => document.querySelector('.t').getBoundingClientRect().width);
  // Recorded, not asserted per browser: Chromium and WebKit draw the face declared 400 narrower, Firefox's synthetic
  // bold is wider; a static bold file declared with no weight is drawn as measured except under Firefox's bold.
  test.info().annotations.push({type: 'width', description: `measured ${num(width.constant) + 800 * num(width.coefficient)}, drawn ${drawn}`});
});

// Found in review: bold text from 14pt counts as large text (3:1); under font-synthesis: none a face with no bold draws
// it regular, which needs 4.5:1.
test('under font-synthesis: none a face declared 400 draws weight 700 regular, so its contrast is not decided as large text', async ({page}) => {
  const css = '.t{font-size:19px;line-height:24px;white-space:nowrap;width:max-content}';
  await load(page, ['R-w400|700|none', 'R-w400|400|none', 'R-w400|700|initial'].map(k => { const [family, weight, value] = k.split('|'); return `<div class="t" data-k="${k}" style="font-family:${family};font-weight:${weight};${value === 'none' ? 'font-synthesis:none;' : ''}">Low contrast text</div>`; }).join(''), css);
  const widths = Object.fromEntries(await page.evaluate(() => [...document.querySelectorAll('[data-k]')].map(d => [d.dataset.k, d.getBoundingClientRect().width])));
  expect(Math.abs(widths['R-w400|700|none'] - widths['R-w400|400|none'])).toBeLessThanOrEqual(1e-4);
  const report = analyzeHTML('<html lang="en"><body><main class="page"><p class="t">Low contrast text</p></main></body></html>', {name: 'P', viewport: {min: 400, max: 400, height: {min: 600, max: 600}}, accessibility: true,
    css: '@font-face{font-family:Only400;src:url(only400.woff2);font-weight:400}*{box-sizing:border-box;margin:0;padding:0}html,body,.page{display:grid;grid-template-columns:minmax(0,1fr);align-content:start}.page{background:#fff}.t{font-family:Only400,sans-serif;font-weight:700;font-size:19px;line-height:24px;font-synthesis:none;color:#888;height:24px;overflow:hidden;white-space:nowrap}',
    boxes: {'.t': {minInlineSize: 0, overflow: 'clip', overflowBlock: 'clip'}}});
  expect(report.status).toBe('unknown');
  expect(report.diagnostics.some(d => d.code === 'U_A11Y_CONTRAST')).toBe(true);
});
