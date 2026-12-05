// letter-spacing in em / rem (and leading-dot numbers such as .02em): the computed value is an absolute length taken at
// the element that declares it, and descendants inherit that length whatever their own font-size (CSS Text 3 §8.2).
// Measured: body { font-size: 16px; letter-spacing: .02em } is 0.32px on a 12px and a 24px child in Chromium, Firefox
// and WebKit (getComputedStyle, and each line grows by 0.32px per character). Firefox takes the font size at 1/64 px
// first (13.33px × .07em is 0.932969px there, 0.9331px in Chromium and WebKit), which matters only to Firefox text, and
// text with letter-spacing is Unknown for ua firefox / webkit anyway (textBrowserMismatch). A percentage inherits as a
// percentage (Chromium 156, Firefox 157, WebKit 27.2) and stays Unsupported.
//
// The analysis: a text contract measured at the computed spacing places the box after a nowrap line where Chromium
// does (within the 1/64 px bound); measured at the spacing a child's own font-size would give, it is Unknown.
import {test, expect} from '@playwright/test';
import {readFileSync} from 'node:fs';
import {analyzeHTML} from '../packages/veriss/src/html.mjs';
import {loadTextMetrics} from '../packages/veriss/src/text-node.mjs';

const fonts = new URL('../packages/veriss/text-metrics/fixtures/', import.meta.url);
const face = `@font-face{font-family:"Roboto";src:url(data:font/ttf;base64,${readFileSync(new URL('roboto-variable.ttf', fonts)).toString('base64')});font-weight:100 900}`;
const reset = '*{margin:0;padding:0;box-sizing:border-box}html,body{display:grid;grid-template-columns:minmax(0,1fr)}';
let metrics;
test.beforeAll(async () => { metrics = await loadTextMetrics({fonts: {Roboto: {file: new URL('roboto-variable.ttf', fonts).pathname}}}); });
const num = t => { const [n, d = '1'] = String(t).split('/'); return Number(n) / Number(d); };
const text = 'The quick brown fox jumps over the lazy dog';

// [declaring element's CSS, child font-size, the computed spacing in Chromium]
const cases = [
  ['font-size:16px;letter-spacing:.02em', 12, 0.32],
  ['font-size:16px;letter-spacing:.02em', 24, 0.32],
  ['font-size:1rem;letter-spacing:.02em', 13, 0.32],
  ['font-size:1.25rem;letter-spacing:.1em', 14, 2],
  ['font-size:15px;letter-spacing:-.01em', 20, -0.15],
  ['font-size:15px;letter-spacing:.3em', 10, 4.5],
  ['font-size:13.33px;letter-spacing:.07em', 13.33, 0.9331],
  ['font-size:16px;letter-spacing:.5rem', 12, 8],
  ['font-size:16px;letter-spacing:.5px', 12, 0.5],
];
const page = (decl, size) => ({
  css: `${reset}html{font-size:16px}.d{${decl}}.row{display:flex}.t{white-space:nowrap;font-family:Roboto;font-size:${size}px;line-height:22px}.k{flex:none;width:40px;height:10px}`,
  body: `<main class="d"><div class="row"><span class="t">${text}</span><div class="k"></div></div></main>`,
});

test('the computed spacing is taken at the declaring element and inherited as a length', async ({page: browser, browserName}) => {
  const html = cases.map(([decl, size]) => `<div style="${decl}"><span style="font-size:${size}px">x</span></div>`).join('');
  await browser.setContent(`<!doctype html><html><head><style>html{font-size:16px}</style></head><body>${html}</body></html>`);
  const got = await browser.evaluate(() => [...document.querySelectorAll('span')].map(s => [getComputedStyle(s).letterSpacing, getComputedStyle(s).fontSize]));
  cases.forEach(([decl, size, want], i) => {
    const spacing = parseFloat(got[i][0]);
    // Firefox: the declaring element's font size at 1/64 px, times the em factor (13.328125 × .07).
    const expected = browserName === 'firefox' && /13\.33px/.test(decl) ? 853 / 64 * 0.07 : want;
    expect(Math.abs(spacing - expected), `${decl} child ${size}px: ${got[i][0]}`).toBeLessThan(1e-5);
  });
});

for (const [decl, size, spacing] of cases) {
  test(`${decl} on the parent: a ${size}px line is placed at the inherited ${spacing}px`, async ({page: browser, browserName}) => {
    const {css, body} = page(decl, size);
    const html = `<html lang="en"><body>${body}</body></html>`;
    const measured = ls => metrics.resolveBoxes({'.t': {text: {font: {family: 'Roboto', size, lineHeight: 22, weight: 400, letterSpacing: ls}, content: text, lang: 'en'}, wrap: 'nowrap'}});
    const report = analyzeHTML(html, {name: 'P', css, viewport: {min: 1200, max: 1200, height: {min: 300, max: 300}}, boxes: measured(spacing), ua: browserName});
    // Firefox and WebKit space letters differently from the Chromium measurement: Unknown there.
    if (browserName !== 'chromium') { expect(report.status).toBe('unknown'); return; }
    expect(report.status, JSON.stringify(report.diagnostics.map(d => d.message))).toBe('verified');
    // The spacing a child's own font-size would give (a different length) is not the computed one: Unknown.
    const own = Number((/(-?[\d.]+)r?em$/.exec(decl)?.[1] ?? NaN)) * size;
    if (Number.isFinite(own) && Math.abs(own - spacing) > 1e-6) {
      const wrong = analyzeHTML(html, {name: 'P', css, viewport: {min: 1200, max: 1200, height: {min: 300, max: 300}}, boxes: measured(own)});
      expect(wrong.status).toBe('unknown');
      expect(wrong.diagnostics.map(d => d.message).join('\n')).toMatch(/differs from the measured/);
    }
    const model = num(report.sizes.find(s => s.box === '.k').rect.inlineStart.constant);
    await browser.setViewportSize({width: 1200, height: 300});
    await browser.setContent(`<!doctype html><html lang="en"><head><meta charset="utf-8"><style>${face}${css}</style></head><body>${body}</body></html>`);
    await browser.evaluate(async () => { await Promise.all([...document.fonts].map(f => f.load())); await document.fonts.ready; });
    const left = await browser.evaluate(() => document.querySelector('.k').getBoundingClientRect().left);
    expect(model - left, `model ${model}, ${browserName} ${left}`).toBeGreaterThanOrEqual(-1e-4);
    // The text's width is an upper bound: at a fractional size Chromium may draw it narrower than the shaping (on Linux,
    // 13.33px with 0.9331px spacing: 0.047px over 33 glyphs), within the layout rounding the engine allows (1/16px).
    expect(model - left, `model ${model}, ${browserName} ${left}`).toBeLessThanOrEqual(1 / 16 + 1e-4);
  });
}

test('a percentage, and em over a font-size that is not a known px length, stay Unknown', () => {
  for (const decl of ['font-size:16px;letter-spacing:10%', 'font-size:larger;letter-spacing:.02em', 'font-size:100%;letter-spacing:.02em']) {
    const {css, body} = page(decl, 12);
    const report = analyzeHTML(`<html lang="en"><body>${body}</body></html>`, {name: 'P', css, viewport: {min: 1200, max: 1200, height: {min: 300, max: 300}},
      boxes: metrics.resolveBoxes({'.t': {text: {font: {family: 'Roboto', size: 12, lineHeight: 22, weight: 400, letterSpacing: 0.32}, content: text, lang: 'en'}, wrap: 'nowrap'}})});
    expect(report.status, decl).toBe('unknown');
  }
});
