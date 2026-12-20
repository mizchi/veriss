// A slot's text contract in a compiled layout (models/style/check.ts) against Chromium: the widths veriss reports a
// one-line title as not fitting are the widths where Chromium wraps it, and a title veriss verifies stays on one line.
// Chromium only, as the other text-contract checks (docs/layout-checking.md, "フォントから導出するテキスト寸法").
import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { cell, flex, fr, grid, item, slot } from '../models/style/layout.ts';
import { compile, render } from '../models/style/render.ts';
import { check } from '../models/style/check.ts';
import { leanOracle, fracToNumber } from '../models/lean/oracle.mjs';

const fontFile = fileURLToPath(new URL('../packages/veriss/text-metrics/fixtures/roboto-variable.ttf', import.meta.url));
const font = { family: 'Roboto', size: 16, lineHeight: 24 };
const card = title => grid({ columns: [96, fr(1)], rows: [24, 72], columnGap: 12 }, [
  cell({ column: [1, 2], row: [1, 3] }, slot('avatar')),
  cell({ column: [2, 3], row: [1, 2] }, slot('title', { font, wrap: 'one-line', content: title })),
  cell({ column: [2, 3], row: [2, 3] }, flex({ gap: 8 }, [item({ basis: 0, grow: 1 }, slot('body'))])),
]);

for (const title of ['Title', 'A title that is far too long for one line on a phone']) test(`a one-line title in a compiled layout: veriss's widths are Chromium's (${title.length} characters)`, async ({ page, browserName }) => {
  test.skip(browserName !== 'chromium', 'text contracts are checked against Chromium');
  const sheet = compile(card(title), 'card');
  const report = await check(sheet, { viewport: { min: 320, max: 1280 }, fonts: { Roboto: { file: fontFile } } });
  expect(report.diagnostics.filter(d => d.severity === 'unknown')).toEqual([]);
  const wraps = report.diagnostics.filter(d => d.code === 'E_LAYOUT_CONTENT' && d.box === '.card-1').map(d => d.range);
  const predicted = w => wraps.some(r => (r.minInclusive ? w >= r.min : w > r.min) && (r.maxInclusive ? w <= r.max : w < r.max));
  // Served from an http origin: a page set with setContent is about:blank, where url(/roboto.ttf) does not resolve and the
  // text would be measured in a fallback font (it did, and Chromium then fitted the long title 28px earlier).
  let html = '';
  await page.route('http://veriss.test/roboto.ttf', route => route.fulfill({ body: readFileSync(fontFile), contentType: 'font/ttf' }));
  await page.route('http://veriss.test/', route => route.fulfill({ body: html, contentType: 'text/html' }));
  // The widths on both sides of each reported range's end, and the ends of the viewport range.
  const widths = [320, 1280, ...wraps.flatMap(r => [Math.floor(r.max), Math.floor(r.max) + 1])];
  const seen = [];
  for (const width of widths) {
    await page.setViewportSize({ width, height: 800 });
    html = `<!doctype html><html lang="en"><head><style>@font-face{font-family:Roboto;src:url(/roboto.ttf)}html,body{margin:0;display:grid;grid-template-columns:minmax(0,1fr);align-content:start}${sheet.css}</style></head><body>${render(sheet, (type, props, ...children) => `<${type} class="${props.class}">${children.join('')}</${type}>`, { title })}</body></html>`;
    await page.goto('http://veriss.test/');
    expect(await page.evaluate(async () => { await document.fonts.ready; return document.fonts.check('16px Roboto') && [...document.fonts].every(f => f.status === 'loaded'); })).toBe(true);
    const lines = await page.evaluate(() => { const r = document.createRange(); r.selectNodeContents(document.querySelector('.card-1')); return new Set([...r.getClientRects()].map(x => Math.round(x.top))).size; });
    seen.push([width, lines, predicted(width)]);
  }
  expect(seen.every(([, lines, wrap]) => (lines > 1) === wrap), JSON.stringify(seen)).toBe(true);
  if (title.length > 10) expect(seen.some(([, lines]) => lines > 1) && seen.some(([, lines]) => lines === 1), JSON.stringify(seen)).toBe(true);
});

// An auto row sized by a one-line title (docs/adr/0027-auto-rows.md): Lean takes the title's line height as its content
// height, so at every width where veriss verifies that the title fits one line, Lean's boxes are Chromium's. Where veriss
// reports that it wraps, the row grows in Chromium and the boxes differ: the comparison is not vacuous.
const { skip: noLean, run } = leanOracle();
const titled = title => grid({ columns: [64, fr(1)], rows: ['auto', 48], columnGap: 12, rowGap: 8 }, [
  cell({ column: [1, 2], row: [1, 2], align: 'start', height: 32 }, slot('avatar')),
  cell({ column: [2, 3], row: [1, 2], padding: [6, 8, 6, 8], boxSizing: 'border-box' }, slot('title', { font, wrap: 'one-line', content: title })),
  cell({ column: [1, 3], row: [2, 3] }, flex({ gap: 8 }, [item({ basis: 0, grow: 1 }, slot('body')), item({ basis: 80 })])),
]);

for (const title of ['Title', 'A title that is far too long for one line on a phone']) test(`an auto row as tall as a one-line title: Lean's boxes are Chromium's where veriss verifies the title (${title.length} characters)`, async ({ page, browserName }) => {
  test.skip(browserName !== 'chromium', 'text contracts are checked against Chromium');
  test.skip(Boolean(noLean), String(noLean));
  const sheet = compile(titled(title), 'card');
  const report = await check(sheet, { viewport: { min: 320, max: 1280 }, fonts: { Roboto: { file: fontFile } } });
  expect(report.diagnostics.filter(d => d.severity === 'unknown')).toEqual([]);
  const wraps = report.diagnostics.filter(d => d.code === 'E_LAYOUT_CONTENT' && d.box === '.card-1').map(d => d.range);
  const predicted = w => wraps.some(r => (r.minInclusive ? w >= r.min : w > r.min) && (r.maxInclusive ? w <= r.max : w < r.max));
  let html = '';
  await page.route('http://veriss.test/roboto.ttf', route => route.fulfill({ body: readFileSync(fontFile), contentType: 'font/ttf' }));
  await page.route('http://veriss.test/', route => route.fulfill({ body: html, contentType: 'text/html' }));
  const widths = [320, 360, 414, 480, 600, 768, 1024, 1280, ...wraps.flatMap(r => [Math.floor(r.max), Math.floor(r.max) + 1])];
  const lean = run(widths.map(W => ({ config: sheet.config, W })));
  const seen = [];
  for (const [j, width] of widths.entries()) {
    await page.setViewportSize({ width, height: 800 });
    html = `<!doctype html><html lang="en"><head><style>@font-face{font-family:Roboto;src:url(/roboto.ttf)}html,body{margin:0;display:grid;grid-template-columns:minmax(0,1fr);align-content:start}${sheet.css}</style></head><body>${render(sheet, (type, props, ...children) => `<${type} class="${props.class}">${children.join('')}</${type}>`, { title, body: 'Body text' })}</body></html>`;
    await page.goto('http://veriss.test/');
    expect(await page.evaluate(async () => { await document.fonts.ready; return [...document.fonts].every(f => f.status === 'loaded'); })).toBe(true);
    const got = await page.evaluate(() => { const o = document.querySelector('.card').getBoundingClientRect(); return [...document.querySelectorAll('.card div')].map(e => { const r = e.getBoundingClientRect(); return [r.x - o.x, r.y - o.y, r.width, r.height]; }); });
    const want = lean[j].map(b => ['x', 'y', 'w', 'h'].map(k => fracToNumber(b[k])));
    const same = want.length === got.length && want.every((b, k) => b.every((v, n) => Math.abs(v - got[k][n]) < 0.05));
    seen.push({ width, verified: !predicted(width), same, title: got[1]?.[3] });
  }
  expect(seen.filter(r => r.verified && !r.same), JSON.stringify(seen)).toEqual([]);
  if (title.length > 10) expect(seen.some(r => !r.verified && !r.same) && seen.some(r => r.verified), JSON.stringify(seen)).toBe(true);
});
