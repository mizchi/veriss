import test from 'node:test';
import assert from 'node:assert/strict';
import * as playwright from 'playwright';
import {analyzeLocator, analyzePage} from '../src/index.mjs';

const required = process.env.VERISS_PLAYWRIGHT_ENGINES?.split(',').filter(Boolean);
const engines = [];
for (const name of required ?? ['chromium', 'firefox', 'webkit']) {
  try { engines.push([name, await playwright[name].launch()]); } catch (error) {
    if (required) throw error;
    console.error(`${name} skipped: ${error.message.split('\n')[0]}`);
  }
}
const skip = engines.length ? false : 'no browser is installed (npx playwright install chromium firefox webkit)';
test.after(() => Promise.all(engines.map(([, b]) => b.close())));
let browser;
const test3 = (name, opts, body) => {
  if (!engines.length) return test(name, opts, body);
  for (const [engine, b] of engines) test(`${name} [${engine}]`, opts, () => { browser = b; return body(); });
};
async function withPage(html, run) {
  const page = await browser.newPage();
  try { await page.setContent(`<!doctype html><html lang="en">${html}</html>`); return await run(page); } finally { await page.close(); }
}
const options = {name: 'P', viewport: {min: 375, max: 375}, measure: true};

// #231: a colour row of a side panel, a label and a group of swatches in a flex row. The label's text has no width
// the static analysis knows, so the row is Unknown until the label is measured.
const row = (width, css = '') => `<style>*{box-sizing:border-box}body{margin:0;font:16px/20px Arial}.panel{width:${width}px}.row{display:flex;gap:4px}.label{font-family:Arial;font-size:16px;line-height:20px}.sw{display:flex;gap:4px}.sw button{flex:none;width:40px;padding:0;border:0}${css}</style><body><div class="panel"><div class="row"><span class="label">Stroke</span><div class="sw"><button></button><button></button><button></button><button></button></div></div></div></body>`;
const overflow = page => page.evaluate(() => { const r = document.querySelector('.row'); return r.scrollWidth - r.clientWidth; });

test3('a label measured in the browser lets the row be analysed, and the overflow matches the browser', {skip}, () => withPage(row(194), async page => {
  const report = await analyzePage(page, options);
  const m = report.measurement;
  assert.equal(m.first.status, 'unknown');
  assert.deepEqual(m.first.diagnostics.flatMap(d => d.needs ?? []).map(n => [n.box, n.contract]), [['.label', 'minInlineSize']]);
  assert.deepEqual(m.supplied.map(s => s.box), ['.label']);
  assert.equal(m.supplied[0].source, 'range');
  assert.ok(m.supplied[0].minInlineSize > 0 && m.supplied[0].minInlineSize === m.supplied[0].maxInlineSize, JSON.stringify(m.supplied));
  assert.equal(m.outcome, 'violated', JSON.stringify(report.diagnostics));
  const d = report.diagnostics.find(x => x.code === 'E_LAYOUT_TRACKS');
  assert.ok(d, JSON.stringify(report.diagnostics));
  assert.equal(d.witness.available, 194);
  assert.ok(Math.abs(d.witness.required - d.witness.available - await overflow(page)) < 1, `${d.witness.required} vs ${await overflow(page)}`);
  assert.equal(m.conditions.viewport.width, page.viewportSize().width);
}));

test3('a row that fits once measured passes as observed, not as verified', {skip}, () => withPage(row(300), async page => {
  const report = await analyzePage(page, options);
  assert.equal(report.status, 'verified', JSON.stringify(report.diagnostics));
  assert.equal(report.measurement.outcome, 'observed-pass');
}));

test3('a font that changes with the viewport keeps the measured row Unknown at the other widths', {skip}, () => withPage(row(300, '@media (max-width:600px){.label{font-size:30px}}'), async page => {
  const report = await analyzePage(page, {...options, viewport: {min: 375, max: 1280}});
  assert.equal(report.measurement.outcome, 'unknown', JSON.stringify(report.diagnostics));
  assert.notEqual(report.status, 'verified');
}));

test3('text whose width cannot be measured on its own stays unresolved, with the reason', {skip}, () => withPage(row(194, '.label{line-height:normal}'), async page => {
  const report = await analyzePage(page, options);
  assert.equal(report.measurement.outcome, 'unknown');
  assert.deepEqual(report.measurement.supplied, []);
  assert.match(report.measurement.unresolved[0].reason, /line-height/);
  assert.equal(report.measurement.unresolved[0].box, '.label');
}));

test3('a page that changes while it is measured is not passed', {skip}, () => withPage(row(300), async page => {
  let calls = 0;
  const changing = {evaluate: async (fn, arg) => { if (++calls === 2) await page.evaluate(() => document.body.append(document.createElement('div'))); return page.evaluate(fn, arg); }};
  const report = await analyzePage(changing, options);
  assert.equal(report.measurement.outcome, 'unknown');
  assert.match(report.measurement.unresolved[0].reason, /changed/);
  assert.notEqual(report.status, 'verified');
}));

test3('analyzeLocator measures too', {skip}, () => withPage(`<h1 style="margin:1em 0">T</h1>${row(194)}`, async page => {
  const report = await analyzeLocator(page.locator('.panel'), options);
  assert.equal(report.measurement.outcome, 'violated', JSON.stringify(report.diagnostics));
}));

test3('a selector on the class attribute leaves the measured contracts unused', {skip}, () => withPage(row(194, '[class^="lab"]{color:red}'), async page => {
  const report = await analyzePage(page, options);
  assert.equal(report.measurement.outcome, 'unknown');
  assert.match(report.measurement.unresolved[0].reason, /class attribute/);
}));
