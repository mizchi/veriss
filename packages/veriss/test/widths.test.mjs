import {test} from 'vite-plus/test';
import assert from 'node:assert/strict';
import {analyzeHTML} from '../src/html.mjs';
import {witnessWidths} from '../src/widths.mjs';

// #229's editor: a 600px child in a parent with 20px padding, in a body whose inline padding is 40px in all.
const html = '<div class="host"><div id="editor"></div></div>';
const base = '* { box-sizing: border-box } .host { padding: 20px } ';
const analyze = (css, extra = {}) => analyzeHTML(html, {css: base + css, viewport: {min: 320, max: 1280}, hostInset: 40, ...extra});
const widths = plan => plan.widths.map(w => w.width);
const row = (plan, width) => plan.widths.find(w => w.width === width);

test('samples both sides of each end of a violated interval, inside the analysed range only', () => {
  const report = analyze('#editor { width: 600px }');
  assert.deepEqual(report.diagnostics.map(d => [d.code, d.range.minExact, d.range.maxExact, d.range.minInclusive, d.range.maxInclusive]),
    [['E_LAYOUT_ITEM_SIZE', '320', '680', true, false]]);
  const plan = witnessWidths(report);
  // 319 is outside the analysed range [320, 1280]: left out.
  assert.deepEqual(widths(plan), [320, 321, 679, 680, 681]);
  assert.deepEqual(plan.widths.map(w => w.predicted), ['violated', 'violated', 'violated', 'clear', 'clear']);
  const [reason] = row(plan, 680).reasons;
  assert.deepEqual({code: reason.code, box: reason.box, diagnostic: reason.diagnostic, inside: reason.inside, bounds: reason.bounds},
    {code: 'E_LAYOUT_ITEM_SIZE', box: '#editor', diagnostic: 0, inside: false, bounds: [{end: 'max', at: '680', inclusive: false, edge: false}]});
  assert.equal(row(plan, 679).reasons[0].inside, true);
  // The lower end is the analysed range's own: the violation may go on below it.
  assert.deepEqual(row(plan, 320).reasons[0].bounds, [{end: 'min', at: '320', inclusive: true, edge: true}]);
  assert.deepEqual(plan.exact, []);
});

test('a closed upper end puts the bound itself inside, an open one outside', () => {
  const closed = witnessWidths(analyze('@media (max-width: 680px) { #editor { width: 641px } }'));
  const [d] = closed.widths.find(w => w.width === 680).reasons;
  assert.equal(d.interval.maxInclusive, true);
  assert.equal(d.inside, true);
  assert.equal(row(closed, 681).predicted, 'clear');
  const open = witnessWidths(analyze('#editor { width: 600px }'));
  assert.equal(row(open, 680).reasons[0].inside, false);
});

test('a violation at one width only is sampled at that width and both neighbours', () => {
  const report = analyze('@media (min-width: 500px) and (max-width: 500px) { #editor { width: 600px } }');
  const plan = witnessWidths(report);
  assert.deepEqual(widths(plan), [499, 500, 501]);
  assert.deepEqual(plan.widths.map(w => w.reasons[0].inside), [false, true, false]);
  assert.deepEqual(row(plan, 500).reasons[0].bounds.map(b => b.end), ['min', 'max']);
  assert.deepEqual(plan.widths.map(w => w.predicted), ['clear', 'violated', 'clear']);
});

test('an interval with no integer width keeps its exact counterexample and no rounded width reproduces it', () => {
  const report = analyze('@media (min-width: 400.1px) and (max-width: 400.2px) { #editor { width: 600px } }');
  const plan = witnessWidths(report);
  assert.deepEqual(widths(plan), [399, 400, 401, 402]);
  assert.ok(plan.widths.every(w => w.predicted === 'clear' && w.reasons.every(r => !r.inside)));
  assert.deepEqual(plan.exact.map(e => [e.reason, e.code, e.viewportExact, e.interval.minExact, e.interval.maxExact]),
    [['no-integer-width', 'E_LAYOUT_ITEM_SIZE', '8003/20', '4001/10', '2001/5']]);
  const point = witnessWidths(analyze('@media (min-width: 500.5px) and (max-width: 500.5px) { #editor { width: 600px } }'));
  assert.deepEqual(point.exact.map(e => e.viewportExact), ['1001/2']);
  assert.ok(point.widths.every(w => w.predicted === 'clear'));
});

test('a fractional end is sampled at the integers on both sides of it', () => {
  const plan = witnessWidths(analyze('@media (min-width: 400.5px) { #editor { width: 420px } }'));
  assert.deepEqual(widths(plan), [399, 400, 401, 402, 499, 500, 501]);
  assert.deepEqual([400, 401].map(w => row(plan, w).predicted), ['clear', 'violated']);
});

test('a width two diagnostics need is tested once and keeps both reasons', () => {
  const report = analyze('#editor { width: 600px }');
  const twice = {...report, diagnostics: [report.diagnostics[0], {...report.diagnostics[0], box: '#other', path: 'Document/1'}]};
  const plan = witnessWidths(twice);
  assert.deepEqual(widths(plan), [320, 321, 679, 680, 681]);
  assert.deepEqual(row(plan, 680).reasons.map(r => [r.diagnostic, r.box]), [[0, '#editor'], [1, '#other']]);
});

test('select narrows the sampled diagnostics and the prediction to them', () => {
  const report = analyze('#editor { width: 600px }');
  const plan = witnessWidths(report, {select: d => d.box === '#nothing'});
  assert.deepEqual(plan.widths, []);
});

test('an Unknown at a width makes its prediction unknown, never clear', () => {
  const report = analyze('#editor { width: 600px }');
  const unknownRange = {min: 680, max: 700, minInclusive: true, maxInclusive: true, minExact: '680', maxExact: '700'};
  const withUnknown = {...report, status: 'unknown', diagnostics: [...report.diagnostics, {code: 'U_LAYOUT_FLEX', severity: 'unknown', message: 'x', range: unknownRange}]};
  const plan = witnessWidths(withUnknown);
  assert.deepEqual(plan.widths.map(w => [w.width, w.predicted]), [[320, 'violated'], [321, 'violated'], [679, 'violated'], [680, 'unknown'], [681, 'unknown']]);
  const everywhere = {...report, status: 'unknown', diagnostics: [...report.diagnostics, {code: 'U_LAYOUT_GEOMETRY', severity: 'unknown', message: 'x'}]};
  assert.ok(witnessWidths(everywhere).widths.filter(w => w.width >= 680).every(w => w.predicted === 'unknown'));
});

test('with a height range, the interval is the diagnostic\'s region at the plan\'s height', () => {
  const report = analyze('#editor { width: calc(100vh) }', {viewport: {min: 320, max: 1280, height: {min: 400, max: 900}}});
  const [d] = report.diagnostics;
  assert.equal(d.code, 'E_LAYOUT_ITEM_SIZE');
  assert.ok(d.region);
  // required 100vh against the available width - 80: violated where width < height + 80.
  const low = witnessWidths(report);
  assert.equal(low.height, 400);
  assert.deepEqual(widths(low), [320, 321, 479, 480, 481]);
  assert.deepEqual(row(low, 479).reasons[0].interval.maxExact, '480');
  const high = witnessWidths(report, {height: 600});
  assert.deepEqual(widths(high), [320, 321, 679, 680, 681]);
  assert.throws(() => witnessWidths(report, {height: 1000}), /height/);
  assert.throws(() => witnessWidths(report, {height: 600.5}), /height/);
});

test('a diagnostic that holds at other heights only is not sampled, and is listed with its witness', () => {
  const report = analyze('@media (max-height: 500px) { #editor { width: 600px } }', {viewport: {min: 320, max: 1280, height: {min: 400, max: 900}}});
  assert.equal(report.diagnostics[0].code, 'E_LAYOUT_ITEM_SIZE');
  const plan = witnessWidths(report, {height: 700});
  assert.deepEqual(plan.widths, []);
  assert.deepEqual(plan.exact.map(e => e.reason), ['other-height']);
  assert.ok(plan.exact[0].viewportHeightExact);
});

test('a verified report needs no width', () => {
  const plan = witnessWidths(analyze('#editor { max-width: 600px }'));
  assert.deepEqual(plan, {viewport: plan.viewport, widths: [], exact: []});
  assert.equal(plan.viewport.maxExact, '1280');
});
