import test from 'node:test';
import assert from 'node:assert/strict';
import * as playwright from 'playwright';
import {analyzeHTML} from 'veriss/html';
import {testWidths, witnessWidths} from '../src/index.mjs';

// Every installed engine runs every case (as page.test.mjs).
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

// #229's editor: a 600px child in a parent with 20px padding, in a body with 20px inline padding on each side. The
// editor is added by a click after the page loads, so the setup has to repeat that action at every width.
const css = '* { box-sizing: border-box } .host { padding: 20px } #editor { width: 600px }';
const report = analyzeHTML('<div class="host"><div id="editor"></div></div>', {css, viewport: {min: 320, max: 1280}, hostInset: 40});
const page = rule => `<!doctype html><style>body { margin: 0; padding: 0 20px } ${css} ${rule}</style>
<div class="host"></div><button onclick="document.querySelector('.host').innerHTML = '<div id=editor></div>'">add</button>`;
const setup = rule => async p => { await p.setContent(page(rule)); await p.click('button'); };
// How far the editor passes its parent's content box (0 when it fits).
const measure = async p => {
  const overflow = await p.evaluate(() => {
    const host = document.querySelector('.host'), editor = document.getElementById('editor');
    const right = host.getBoundingClientRect().right - parseFloat(getComputedStyle(host).paddingRight);
    return Math.max(0, editor.getBoundingClientRect().right - right);
  });
  return {violated: overflow > 0, overflow};
};
async function withPage(run) {
  const p = await browser.newPage();
  try { return await run(p); } finally { await p.close(); }
}

test3('the widths around the violated interval reproduce it in the browser: 1px over at 679, none at 680 and 681', {skip}, () => withPage(async p => {
  const plan = witnessWidths(report);
  const run = await testWidths(p, plan, {setup: setup(''), measure});
  assert.deepEqual(run.runs.map(r => [r.width, r.predicted, r.observed.overflow, r.agrees]),
    [[320, 'violated', 360, true], [321, 'violated', 359, true], [679, 'violated', 1, true], [680, 'clear', 0, true], [681, 'clear', 0, true]]);
  assert.equal(run.status, 'consistent');
  assert.deepEqual(run.mismatches, []);
  // Each observation keeps what predicted it.
  assert.deepEqual(run.runs[2].reasons.map(r => [r.code, r.box, r.inside]), [['E_LAYOUT_ITEM_SIZE', '#editor', true]]);
  // Agreeing samples say nothing of the widths between them: the report's violation stands as it was.
  assert.equal(report.status, 'violated');
  assert.ok(!('verified' in run) && run.status !== 'verified');
}));

test3('a page that differs from the analysed CSS is a mismatch, kept with its diagnostic', {skip}, () => withPage(async p => {
  const run = await testWidths(p, witnessWidths(report), {setup: setup('#editor { max-width: 100% }'), measure});
  assert.equal(run.status, 'mismatch');
  assert.deepEqual(run.mismatches.map(r => [r.width, r.predicted, r.observed.violated]), [[320, 'violated', false], [321, 'violated', false], [679, 'violated', false]]);
  assert.equal(run.mismatches[0].reasons[0].code, 'E_LAYOUT_ITEM_SIZE');
}));

test3('an Unknown prediction and a failing measurement are recorded, never agreeing', {skip}, () => withPage(async p => {
  const unknown = {code: 'U_LAYOUT_GEOMETRY', severity: 'unknown', message: 'x'};
  const plan = witnessWidths({...report, status: 'unknown', diagnostics: [...report.diagnostics, unknown]});
  let calls = 0;
  const run = await testWidths(p, plan, {setup: setup(''), measure: async (q, at) => {
    calls++;
    if (at.width === 321) throw new Error('no editor');
    return measure(q);
  }});
  assert.equal(calls, 5);
  assert.equal(run.status, 'incomplete');
  assert.deepEqual(run.runs.map(r => [r.width, r.agrees]), [[320, true], [321, null], [679, true], [680, null], [681, null]]);
  assert.match(run.runs[1].observed.error, /no editor/);
}));

test3('the viewport is the plan\'s height, and each width is set before the setup runs', {skip}, () => withPage(async p => {
  const tall = analyzeHTML('<div class="host"><div id="editor"></div></div>', {css, viewport: {min: 320, max: 1280, height: {min: 500, max: 900}}, hostInset: 40});
  const plan = witnessWidths(tall, {height: 640});
  assert.deepEqual(plan.widths.map(c => c.width), [320, 321, 679, 680, 681]);
  const seen = [];
  const run = await testWidths(p, plan, {setup: async (q, at) => { seen.push([at.width, at.height, await q.evaluate(() => [innerWidth, innerHeight])]); await setup('')(q); }, measure});
  assert.deepEqual(seen.map(([w, h, inner]) => [w, h, ...inner]), plan.widths.map(c => [c.width, 640, c.width, 640]));
  assert.equal(run.height, 640);
  await assert.rejects(testWidths(p, plan, {setup: setup(''), measure, height: 700}), /height/);
}));
