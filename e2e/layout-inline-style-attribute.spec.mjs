// A style attribute on an inline element inside text (packages/veriss/test/inline-child-style-attribute.test.mjs):
// declarations that change the text's lines — inline box edges, the font, display or position, and the values that
// decide where lines break and how glyphs are shaped — make the paragraph a different height in the browser than the
// same text without them (each case is measured against that control here, so none is a no-op), and the analysis is
// Unknown for them, through the attribute as through a class. Declarations that leave the line alone, and edges the
// text contract measured, are verified, with every rectangle the browser's.
import {test, expect} from '@playwright/test';
import {readFileSync} from 'node:fs';
import {analyzeHTML} from '../packages/veriss/src/html.mjs';
import {loadTextMetrics} from '../packages/veriss/src/text-node.mjs';

const fonts = new URL('../packages/veriss/text-metrics/fixtures/', import.meta.url);
const face = ['NotoJP:japanese-variable.ttf', 'Roboto:roboto-variable.ttf'].map(entry => { const [family, file] = entry.split(':'); return `@font-face{font-family:"${family}";src:url(data:font/ttf;base64,${readFileSync(new URL(file, fonts)).toString('base64')});font-display:block}`; }).join('');
const reset = '*{margin:0;padding:0;box-sizing:border-box}html,body{display:grid;grid-template-columns:minmax(0,1fr);align-content:start}body{font-size:16px;line-height:24px;font-weight:400}';
const num = t => { const [n, d = '1'] = String(t ?? '0').split('/'); return Number(n) / Number(d); };
const holds = (r, w) => (r.minInclusive === false ? w > r.min : w >= r.min) && (r.maxInclusive === false ? w < r.max : w <= r.max);
let metrics;
test.beforeAll(async () => { metrics = await loadTextMetrics({fonts: {NotoJP: {file: new URL('japanese-variable.ttf', fonts).pathname}, Roboto: {file: new URL('roboto-variable.ttf', fonts).pathname}}}); });

// Japanese: six ideographs, the span around the third and fourth. English: Roboto words, the span around some of them
// (a long word that break-all splits, words that fit, words a bolder run pushes onto another line).
const ja = {lang: 'ja', family: 'NotoJP', width: 50, html: span => `日日${span('日日')}日日`, content: '日日日日日日'};
const en = {lang: 'en', family: 'Roboto', width: 80, html: span => `ab ${span('cd ef gh ij')} kl mn op`, content: 'ab cd ef gh ij kl mn op'};
const enLong = {lang: 'en', family: 'Roboto', width: 80, html: span => `ab ${span('cdefghijklmnop')} qr`, content: 'ab cdefghijklmnop qr'};
// (70.5px: the text alone is decided there, three lines, and the bolder run takes four in every browser. At 70px a
// line of the text alone ends within the rounding of its width and its count is Unknown without the span too; from
// 71px the bolder run fits.)
const enBold = {lang: 'en', family: 'Roboto', width: 70.5, html: span => `abc ${span('defghi jklm')} nopq`, content: 'abc defghi jklm nopq'};
const page = (text, inner, css) => ({html: `<html lang="${text.lang}"><body><p class="t">${inner}</p></body></html>`, css: `${reset}body{font-family:${text.family}}.t{width:${text.width}px}${css}`});
const analyze = (text, {html, css}, inline) => analyzeHTML(html, metrics.resolveOptions({name: 'Case', css, viewport: {min: 300, max: 300, height: {min: 600, max: 600}}, scrollbars: [{name: 'o', inlineSize: 0, blockSize: 0}],
  boxes: {'.t': {text: {font: {family: text.family, size: 16, lineHeight: 24, weight: 400}, content: text.content, ...(inline ? {inline} : {})}, wrap: 'normal'}}}));
const load = async (page, {html, css}) => {
  await page.setViewportSize({width: 300, height: 600});
  await page.setContent(`<!doctype html>${html.replace('<body>', `<head><meta charset="utf-8"><style>${face}${css}</style></head><body>`)}`);
  await page.evaluate(() => Promise.all([...document.fonts].map(f => f.load())));
  return page.evaluate(() => document.querySelector('.t').getBoundingClientRect().height);
};
const reasons = r => JSON.stringify(r.diagnostics.filter(d => d.severity === 'unknown').map(d => d.message));

// [text, declarations]: each changes the paragraph's height in Chromium, Firefox and WebKit.
const changing = [
  [ja, 'padding-left:10px'], [ja, 'margin-left:10px'], [ja, 'border-left:10px solid'], [ja, 'font-size:30px'], [ja, 'line-height:40px'], [ja, 'letter-spacing:10px'],
  [ja, 'display:block'], [ja, 'display:inline-block;width:40px'], [ja, 'float:left;width:40px'], [ja, 'vertical-align:super'],
  [ja, 'white-space:nowrap'], [ja, 'text-wrap-mode:nowrap'], [ja, 'writing-mode:vertical-rl'],
  [en, 'font-family:NotoJP'], [en, 'white-space:nowrap'], [en, 'word-spacing:20px'], [enLong, 'word-break:break-all'], [enBold, 'font-weight:700'],
];
// Declarations that leave every line where it was.
const neutral = [[ja, 'color:red'], [ja, 'padding-top:6px;margin-bottom:9px'], [ja, 'width:100px;height:3px'], [ja, 'text-decoration:underline'], [en, 'background:#eee'], [en, 'visibility:hidden'], [en, '']];

test('declarations on an inline child that change the lines: the browser\'s paragraph changes, and the analysis is Unknown through the attribute and a class', async ({page: p}) => {
  for (const [text, declarations] of changing) {
    const control = await load(p, page(text, text.html(s => `<span>${s}</span>`), ''));
    const attribute = page(text, text.html(s => `<span style="${declarations}">${s}</span>`), ''), rule = page(text, text.html(s => `<span class="s">${s}</span>`), `.s{${declarations}}`);
    // Not a no-op: the browser lays the paragraph out at another height.
    expect(await load(p, attribute), `${declarations}: the browser's height with the attribute`).not.toBe(control);
    expect(await load(p, rule), `${declarations}: the browser's height with the class`).not.toBe(control);
    for (const [how, input] of [['attribute', attribute], ['class', rule]]) {
      const r = analyze(text, input);
      expect(r.status, `${how} ${declarations}: ${reasons(r)}`).toBe('unknown');
      expect(r.diagnostics.some(d => d.severity === 'unknown' && ['U_LAYOUT_INLINE', 'U_LAYOUT_CSS'].includes(d.code)), `${how} ${declarations}: ${reasons(r)}`).toBe(true);
    }
  }
});

test('declarations on an inline child that leave the lines alone: verified at the browser\'s height', async ({page: p}) => {
  for (const [text, declarations] of neutral) {
    const input = page(text, text.html(s => `<span style="${declarations}">${s}</span>`), '');
    const r = analyze(text, input);
    expect(r.status, `${declarations}: ${reasons(r)}`).toBe('verified');
    const row = r.sizes.find(s => s.box === '.t' && s.rect && holds(s.range, 300));
    expect(num(row.rect.blockSize.constant), declarations).toBe(await load(p, input));
    // And the control without the attribute is the same height.
    expect(await load(p, page(text, text.html(s => `<span>${s}</span>`), '')), declarations).toBe(await load(p, input));
  }
});

test('inline edges in a style attribute that the text contract measured: verified at the browser\'s height', async ({page: p}) => {
  // Eight ideographs in 66px: four to a line, but the 10px before the fourth pushes it onto the second line (three lines).
  const text = {...ja, html: () => '日日日<span class="s" style="padding-left:10px">本</span>日日日日', content: '日日日本日日日日', width: 66};
  const input = page(text, text.html(), '');
  const r = analyze(text, input, {'.s': {text: '本', edges: [0, 10, 0, 0]}});
  expect(r.status, reasons(r)).toBe('verified');
  const row = r.sizes.find(s => s.box === '.t' && s.rect && holds(s.range, 300));
  const browser = await load(p, input);
  expect(num(row.rect.blockSize.constant)).toBe(browser);
  // Without the edges the paragraph is another height (the contract counted them).
  expect(await load(p, page(text, '日日日<span class="s">本</span>日日日日', ''))).not.toBe(browser);
});

// A hidden inline child (display: none) takes its text out of the line; visibility: hidden keeps its space.
test('a hidden inline child: Unknown with its text in the contract, verified at the browser\'s height with the rendered text', async ({page: p}) => {
  const six = '日日日日日日', five = '日日日日日';
  for (const [span, css, rendered] of [['<span hidden>日</span>', '', five], ['<span class="h">日</span>', '.h{display:none}', five], ['<span style="display:none">日</span>', '', five], ['<span style="visibility:hidden">日</span>', '', six]]) {
    const text = {...ja, width: 81, html: () => `日日日${span}日日`};
    const input = page(text, text.html(), css);
    const browser = await load(p, input);
    const r = analyze({...text, content: rendered}, input);
    expect(r.status, `${span}: ${reasons(r)}`).toBe('verified');
    const row = r.sizes.find(s => s.box === '.t' && s.rect && holds(s.range, 300));
    expect(num(row.rect.blockSize.constant), span).toBe(browser);
    if (rendered === five) {
      // The text with the hidden character is two lines, not the browser's one: Unknown.
      expect(browser, span).toBe(24);
      expect(analyze({...text, content: six}, input).status, span).toBe('unknown');
    }
  }
});

// White space between elements nested in the text (an inline element with no text of its own) is part of the rendered
// text: the contract without it is Unknown, the one with it is the browser's two lines.
test('a hidden inline child beside nested inline elements: the rendered text keeps the space between them', async ({page: p}) => {
  const text = {lang: 'en', family: 'Roboto', width: 80, html: () => 'ab <span hidden>x</span><span><span>cdef</span> <span>ghij</span></span>'};
  const input = page(text, text.html(), '');
  const browser = await load(p, input);
  const r = analyze({...text, content: 'ab cdef ghij'}, input);
  expect(r.status, reasons(r)).toBe('verified');
  expect(num(r.sizes.find(s => s.box === '.t' && s.rect && holds(s.range, 300)).rect.blockSize.constant)).toBe(browser);
  expect(analyze({...text, content: 'ab cdefghij'}, input).status).toBe('unknown');
});
