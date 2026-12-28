// Automatic tables with percentage columns: every cell's rectangle (x and width) from the static model against the
// browser, at several viewport widths. The cells' min- and max-content widths are measured in the browser under
// test (the trusted contracts); the model then distributes the table's width as Chromium does
// (packages/veriss/src/layout/auto-table.ts). Firefox agrees everywhere; WebKit agrees except where auto columns
// share the room between their min- and max-content widths (as for automatic tables without percentages).
import {test, expect} from '@playwright/test';
import {analyzeHTML} from '../packages/veriss/src/html.ts';
import {applyBrowserBaseline} from './support/browser-baseline.mjs';
test.beforeEach(({}, testInfo) => applyBrowserBaseline(testInfo));

const up64 = v => Math.ceil(v * 64 - 1e-9) / 64;
const value = text => { const [n, d = '1'] = String(text ?? '0').split('/'); return Number(n) / Number(d); };
const font = 'font-family:sans-serif;font-size:13px;line-height:18px';
const words = ['Account', 'From', 'Note text here', 'file.xlsx', '1000000', 'Amount tax', '2024/12/16', 'A much longer sentence that keeps going on', 'Short words', 'x'];

// A table: a header row whose cells carry the percentages, two body rows; every cell has its own class.
function layout({percents, table = 'inline-size:100%', spacing = 'border-spacing:0', cell = 'padding:0 10px', sizing = 'border-box', nowrapLast = false}) {
  const n = percents.length, id = (r, c) => `c${r}_${c}`;
  const text = (r, c) => words[(c * 3 + r) % words.length];
  const head = percents.map((_, c) => `<th class="${id(0, c)}">${text(0, c)}</th>`).join('');
  const body = [1, 2].map(r => `<tr>${percents.map((_, c) => `<td class="${id(r, c)}">${text(r, c)}</td>`).join('')}</tr>`).join('');
  const html = `<main class="page"><table class="t"><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table></main>`;
  const css = `*{box-sizing:${sizing};margin:0;padding:0}html,body{margin:0}.page{padding:0 8px;background:#fff;color:#000}` +
    `.t{${table};${spacing}}th,td{${cell};${font};text-align:left;vertical-align:top;font-weight:400}` +
    percents.map((p, c) => p === null ? '' : `.${id(0, c)}{inline-size:${p}%}`).join('') + (nowrapLast ? `td.${id(1, n - 1)},td.${id(2, n - 1)}{white-space:nowrap}` : '');
  const cells = [0, 1, 2].flatMap(r => percents.map((_, c) => ({cls: id(r, c), text: text(r, c), nowrap: nowrapLast && r > 0 && c === n - 1})));
  return {html, css, cells};
}

async function compare(page, sample, widths) {
  // The contracts: each cell's min- and max-content width in this browser's fonts.
  await page.setContent(`<!doctype html><html lang="en"><body>${sample.cells.map((c, i) => `<div><span id="mn${i}" style="display:inline-block;${font};width:min-content;${c.nowrap ? 'white-space:nowrap' : ''}">${c.text}</span></div><div><span id="mx${i}" style="display:inline-block;${font};width:max-content">${c.text}</span></div>`).join('')}</body></html>`);
  const ranges = await page.evaluate(n => Array.from({length: n}, (_, i) => [document.getElementById(`mn${i}`).getBoundingClientRect().width, document.getElementById(`mx${i}`).getBoundingClientRect().width]), sample.cells.length);
  const boxes = Object.fromEntries(sample.cells.map((c, i) => [`.${c.cls}`, {minInlineSize: up64(ranges[i][0]), maxInlineSize: up64(ranges[i][1]), intrinsicBlockSize: 18, overflowBlock: 'visible'}]));
  // (WebKit shares the room of auto columns in another way: that range is Unknown but in a Chromium profile, which Firefox lays out alike.)
  const ua = test.info().project.name === 'webkit' ? undefined : 'chromium';
  const report = analyzeHTML(sample.html, {name: 'Page', ua, css: sample.css, viewport: {min: 320, max: 1600, height: {min: 600, max: 900}}, boxes});
  // Unknown only where the percent columns grow from unlike minima (not affine in the width), and where WebKit shares otherwise.
  for (const d of report.diagnostics.filter(d => d.severity === 'unknown')) expect(d.message, JSON.stringify(d)).toMatch(ua ? /percentage columns: below the percentage guess/ : /percentage columns: below the percentage guess|WebKit shares the room/);
  // Where the model gives no rectangle, an Unknown range must cover that width (the ranges differ by platform: they
  // depend on the fonts' min-content widths). Everywhere else every cell is compared.
  const unknownAt = width => report.diagnostics.some(d => d.severity === "unknown" && d.range && width >= d.range.min && width <= d.range.max);
  let compared = 0;
  for (const width of widths) {
    await page.setViewportSize({width, height: 700});
    await page.setContent(`<!doctype html><html lang="en"><head><style>${sample.css}</style></head><body>${sample.html}</body></html>`);
    for (const [c, cell] of sample.cells.entries()) {
      const row = report.sizes.find(r => r.box === `.${cell.cls}` && r.rect && r.range && width >= r.range.min && width <= r.range.max);
      if (!row) { expect(unknownAt(width), `.${cell.cls} has no rectangle at ${width} outside an Unknown range`).toBe(true); continue; }
      const browser = await page.evaluate(cls => { const r = document.querySelector(`.${cls}`).getBoundingClientRect(); return {x: r.left, width: r.width}; }, cell.cls);
      const model = {x: value(row.rect.inlineStart.constant) + value(row.rect.inlineStart.coefficient) * width, width: value(row.rect.inlineSize.constant) + value(row.rect.inlineSize.coefficient) * width};
      // Browsers truncate each percentage to 1/64px and give the rounding to one column: 1/64 per column.
      const tolerance = (c % (sample.cells.length / 3) + 1) / 64 + 1e-6;
      for (const key of ['x', 'width']) expect(Math.abs(browser[key] - model[key]), `.${cell.cls} ${key} at ${width}: browser ${browser[key]} model ${model[key]}`).toBeLessThanOrEqual(tolerance + (key === 'width' ? 1 / 64 : 0));
      compared++;
    }
  }
  // Decided at one viewport at least: every cell of the table compared there.
  expect(compared).toBeGreaterThanOrEqual(sample.cells.length);
  return {report, compared};
}

const widths = [320, 480, 700, 1024, 1280, 1600];

test('percent columns summing to 100% (an invoice list): each takes its share, or holds its minimum', async ({page}) => {
  const {compared} = await compare(page, layout({percents: [25, 10, 16, 16, 13, 13, 7], nowrapLast: true}), widths);
  // (Unknown in a band of widths, about 528–973px with macOS fonts, where the 7% column holds its minimum and the others
  // grow from unlike minima; compare() checks that only Unknown widths are skipped.)
  expect(compared).toBeGreaterThanOrEqual(21);
});

test('percent columns under 100% with no auto column share the rest by percentage; spacing, borders and content-box cells', async ({page}) => {
  const {compared} = await compare(page, layout({percents: [20, 20], spacing: 'border-spacing:3px;border:2px solid #000;padding:4px', cell: 'padding:6px 8px;border:1px solid #888', sizing: 'content-box', table: 'inline-size:600px;box-sizing:border-box'}), widths);
  expect(compared).toBeGreaterThanOrEqual(30);
  const {compared: full} = await compare(page, layout({percents: [20, 20]}), widths);
  expect(full).toBeGreaterThanOrEqual(30);
});

test('percentages over 100% are clamped in column order; a small percentage under a long nowrap cell holds its minimum', async ({page}) => {
  // (Unknown below about 867px with macOS fonts, where the 50% and 40% columns grow from unlike minima.)
  const {compared} = await compare(page, layout({percents: [50, 40, 30]}), widths);
  expect(compared).toBeGreaterThanOrEqual(9);
  const {compared: long} = await compare(page, layout({percents: [10, 10, null], nowrapLast: true}), widths);
  expect(long).toBeGreaterThanOrEqual(54);
});

test('percent columns beside auto columns that share between their min- and max-content', async ({page}) => {
  const {compared} = await compare(page, layout({percents: [20, 30, null, null]}), widths);
  expect(compared).toBeGreaterThanOrEqual(60);
  // An auto-width table: its maximum grows so the percent column can take its share.
  const {compared: auto} = await compare(page, layout({percents: [30, null, null, null], table: 'inline-size:auto'}), widths);
  expect(auto).toBeGreaterThanOrEqual(test.info().project.name === 'webkit' ? 12 : 60);
});
