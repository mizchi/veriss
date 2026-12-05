// Text widths per browser engine (docs/adr/0010-font-derived-text-metrics.md「Firefox の丸め」): Firefox takes each
// glyph's own advance in whole font units, adds the kerning, keeps the sum in app units (1/60 px) and shapes each word
// on its own; Chromium snaps the shaped run to 1/64 px and WebKit adds the unrounded advances. The analysis under ua: <this browser> places boxes where the browser does: the
// Firefox width exactly, the Chromium bound within 1/64 px of Chromium and WebKit.
import {test, expect} from '@playwright/test';
import {readFileSync} from 'node:fs';
import {analyzeHTML} from '../packages/veriss/src/html.mjs';
import {loadTextMetrics} from '../packages/veriss/src/text-node.mjs';

const fonts = new URL('../packages/veriss/text-metrics/fixtures/', import.meta.url);
const face = `@font-face{font-family:"Roboto";src:url(data:font/ttf;base64,${readFileSync(new URL('roboto-variable.ttf', fonts)).toString('base64')});font-weight:100 900}`;
const name = 'Campaign: Sample Advertising Holdings International Autumn Video Campaign';
const strings = [name, 'Brand: Sample', 'Campaign', 'The quick brown fox jumps over the lazy dog', 'WWWWWWWWWWWWWWWWWWWWWW', 'iiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiii', 'office affinity fluffy', 'AVAVAVAVAVAVAVAV', '0123456789'];
// Kerning against a space: Chromium and this shaping apply it, Firefox does not (it shapes each word on its own), and
// WebKit sets "a T" 0.31px wider than the Chromium bound (16px, not modeled), so these are checked in Firefox only.
const acrossSpaces = ['To Ty LT', 'a T Yo', 'AV AV AV AV'];
const sizes = [11, 12, 13.5, 14, 16, 20, 28];
const weights = [400, 500, 700];
const reset = '*{margin:0;padding:0;box-sizing:border-box}html,body{display:grid;grid-template-columns:minmax(0,1fr)}';
let metrics;
test.beforeAll(async () => { metrics = await loadTextMetrics({fonts: {Roboto: {file: new URL('roboto-variable.ttf', fonts).pathname}}}); });
const font = (size, weight = 400) => ({family: 'Roboto', size, lineHeight: 22, weight});

test("each line is as wide as the text model says for this browser's engine", async ({page, browserName}) => {
  await page.setContent(`<!doctype html><html lang="en"><head><style>${face}span{white-space:nowrap;font-family:Roboto}</style></head><body><span>x</span></body></html>`);
  await page.evaluate(() => document.fonts.ready);
  // Interpolated weights (500, 700) in Firefox only: Chromium and WebKit on Linux (FreeType) round those advances to
  // whole font units, so a line can be up to 1/64 px over the Chromium bound or well under it (not modeled here).
  const cases = sizes.flatMap(size => (browserName === 'firefox' ? weights : [400]).flatMap(weight => [...strings, ...(browserName === 'firefox' ? acrossSpaces : [])].map(text => ({text, size, weight}))));
  const widths = await page.evaluate(async cases => {
    document.body.innerHTML = cases.map(c => `<div><span style="font-size:${c.size}px;font-weight:${c.weight}"></span></div>`).join('');
    const spans = [...document.querySelectorAll('span')];
    cases.forEach((c, i) => { spans[i].textContent = c.text; });
    await document.fonts.ready;
    return spans.map(e => { const r = document.createRange(); r.selectNodeContents(e); return r.getBoundingClientRect().width; });
  }, cases);
  let firefoxAboveChromium = 0;
  cases.forEach((c, i) => {
    const m = metrics.measureText({font: font(c.size, c.weight), text: c.text, lang: 'en'}), w = widths[i], at = `"${c.text}" ${c.size}px ${c.weight}: ${browserName} ${w}`;
    if (browserName === 'firefox') {
      // Exact (Firefox reports app units as floats), and within its bound.
      expect(Math.abs(w - m.firefox.width), `${at}, model ${m.firefox.width}`).toBeLessThan(1e-4);
      expect(w, at).toBeLessThanOrEqual(m.firefox.bound + 1e-4);
      expect(m.firefox.bound - m.firefox.width, at).toBeLessThan(1 / 64);
      if (w > m.bound) firefoxAboveChromium++;
    } else {
      // Chromium and WebKit: in the line's range (the shaped advance less the snapping, up to the Chromium bound), the
      // bound at most 2/64 px above (WebKit reports single-precision floats: 1e-3).
      expect(w, `${at}, bound ${m.bound}`).toBeLessThanOrEqual(m.bound + 1e-3);
      expect(w, `${at}, range ${m.range}`).toBeGreaterThanOrEqual(m.range[0] - 1e-3);
      expect(m.bound - w, at).toBeLessThanOrEqual(2 / 64 + 1e-3);
    }
  });
  // The reason for the Firefox width: Firefox sets some of these lines wider than the Chromium bound.
  if (browserName === 'firefox') expect(firefoxAboveChromium).toBeGreaterThan(10);
});

// The analysis under this browser's ua: a 40px block after a nowrap name in a flex row starts where the browser puts
// it, and a 420.55px box holds the 12px name in Chromium and WebKit (420.47, 420.46) but not in Firefox (420.63).
const ua = browserName => ({chromium: 'chromium', firefox: 'firefox', webkit: 'webkit'})[browserName];
const contract = (text, size, weight) => metrics.resolveBoxes({'.t': {text: {font: font(size, weight), content: text, lang: 'en'}, wrap: 'nowrap'}});
const num = t => { const [n, d = '1'] = String(t).split('/'); return Number(n) / Number(d); };

for (const [text, size, weight] of [[name, 12, 400], [name, 16, 500], ['The quick brown fox jumps over the lazy dog', 20, 700], ['iiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiii', 14, 400], ['AVAVAVAVAVAVAVAV', 13.5, 700]]) {
  test(`the box after "${text.slice(0, 24)}" ${size}px ${weight} is where this browser puts it`, async ({page, browserName}) => {
    // (An interpolated weight in Firefox only, as above.)
    test.skip(weight !== 400 && browserName !== 'firefox', 'Chromium and WebKit on Linux round interpolated advances to whole font units');
    const css = `${reset}.row{display:flex}.t{white-space:nowrap;font-family:Roboto;font-size:${size}px;line-height:22px;font-weight:${weight}}.k{flex:none;width:40px;height:10px}`;
    const html = `<html lang="en"><body><main class="row"><span class="t">${text}</span><div class="k"></div></main></body></html>`;
    const report = analyzeHTML(html, {name: 'P', css, viewport: {min: 1200, max: 1200, height: {min: 300, max: 300}}, boxes: contract(text, size, weight), ua: ua(browserName)});
    expect(report.status, JSON.stringify(report.diagnostics.map(d => d.message))).toBe('verified');
    const model = num(report.sizes.find(s => s.box === '.k').rect.inlineStart.constant);
    await page.setViewportSize({width: 1200, height: 300});
    await page.setContent(`<!doctype html><html lang="en"><head><meta charset="utf-8"><style>${face}${css}</style></head><body><main class="row"><span class="t">${text}</span><div class="k"></div></main></body></html>`);
    await page.evaluate(() => document.fonts.ready);
    const left = await page.evaluate(() => document.querySelector('.k').getBoundingClientRect().left);
    // The bound is the browser's width rounded up to 1/64 px (Chromium: plus one unit of float noise).
    expect(model - left, `model ${model}, ${browserName} ${left}`).toBeGreaterThanOrEqual(-1e-4);
    expect(model - left, `model ${model}, ${browserName} ${left}`).toBeLessThanOrEqual(2 / 64 + 1e-4);
  });
}

test('a box between the Chromium bound and the Firefox width overflows exactly where the analysis says', async ({page, browserName}) => {
  const css = `${reset}.box{display:block;width:420.55px}.t{display:block;white-space:nowrap;font-family:Roboto;font-size:12px;line-height:22px}`;
  const html = `<html lang="en"><body><main class="box"><span class="t">${name}</span></main></body></html>`;
  const report = analyzeHTML(html, {name: 'P', css, viewport: {min: 800, max: 800, height: {min: 300, max: 300}}, boxes: contract(name, 12, 400), ua: ua(browserName)});
  expect(['verified', 'violated']).toContain(report.status);
  await page.setContent(`<!doctype html><html lang="en"><head><meta charset="utf-8"><style>${face}${css}</style></head><body><main class="box"><span class="t">${name}</span></main></body></html>`);
  await page.evaluate(() => document.fonts.ready);
  const overflows = await page.evaluate(() => { const r = document.createRange(); r.selectNodeContents(document.querySelector('.t')); return r.getBoundingClientRect().width > document.querySelector('.box').getBoundingClientRect().width; });
  // The text's overflow, not the status (another error would also make it violated).
  const overflowReported = report.diagnostics.some(d => d.severity === 'error' && ['E_LAYOUT_CONTENT', 'E_LAYOUT_ITEM_SIZE'].includes(d.code));
  expect(overflowReported, `${browserName}: analysis ${report.status} ${JSON.stringify(report.diagnostics.map(d => d.code))}, browser ${overflows ? 'overflows' : 'fits'}`).toBe(overflows);
  expect(overflows).toBe(browserName === 'firefox');
});
