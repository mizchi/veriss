import {test} from 'vite-plus/test';
import assert from 'node:assert/strict';
import {fileURLToPath} from 'node:url';
import {analyzeHTML} from '../src/html.mjs';
import {loadTextMetrics} from '../src/text-node.mjs';

// Several inline-level boxes on one line of a block (#57): inline-block and inline-flex siblings with no whitespace
// between them in the markup sit side by side from the line's start (or moved by text-align), on their common
// baseline. Where they would not fit on the line (they wrap), or what a box alone on its line would not admit
// (checklist I22), stays Unknown. The rectangles are the browsers' (e2e/layout-inline-row.spec.mjs).
const file = fileURLToPath(new URL('../text-metrics/fixtures/roboto-variable.ttf', import.meta.url));
const metrics = await loadTextMetrics({fonts: {Roboto: {file}}});
const font = (size, lineHeight) => ({family: 'Roboto', size, lineHeight, weight: 400});
const base = '*{box-sizing:border-box;margin:0}html,body{display:grid;grid-template-columns:minmax(0,1fr);align-content:start}body{font-family:Roboto;font-weight:400}'
  + '.p{font-size:16px;line-height:24px}.c{display:inline-block;font-size:14px;line-height:20px;padding:6px 12px;border:1px solid #000}';
const label = (content, f = font(14, 20)) => ({text: {font: f, content}, wrap: 'one-line'});
const buttons = '<div class="c a">Save</div><div class="c b">Cancel</div>';
const spacedButtons = '  ' + buttons.replace('</div><div', '</div> \n <!-- split --> \t <div') + '  ';
const boxes = {'.a': label('Save'), '.b': label('Cancel')};
const run = (css, inner = buttons, extra = boxes, viewport = {min: 320, max: 800, height: {min: 600, max: 900}}) =>
  analyzeHTML(`<html lang="en"><body><div class="p">${inner}</div><div class="n"></div></body></html>`, metrics.resolveOptions({name: 'P', css: base + css, viewport, boxes: extra}));
const value = (a, vw) => Number(String(a.coefficient).split('/').reduce((p, c) => p / c)) * vw + Number(String(a.constant).split('/').reduce((p, c) => p / c));
const rect = (r, box, vw) => { const s = r.sizes.find(s => s.box === box && s.rect && s.range.min <= vw && vw <= s.range.max); return s && ['inlineStart', 'blockStart', 'inlineSize', 'blockSize'].map(k => Math.round(value(s.rect[k], vw) * 1e6) / 1e6); };
const unknowns = r => r.diagnostics.filter(d => d.severity === 'unknown').map(d => d.message);
const width = content => metrics.resolveBoxes({x: label(content)}).x.minInlineSize + 26;

test('two inline-blocks sit side by side on one line, as tall as they are', () => {
  const r = run('');
  assert.equal(r.status, 'verified', JSON.stringify(unknowns(r)));
  const save = width('Save'), cancel = width('Cancel');
  assert.deepEqual(rect(r, '.c.a', 500), [0, 0, save, 34]);
  assert.deepEqual(rect(r, '.c.b', 500), [save, 0, cancel, 34]);
  assert.deepEqual(rect(r, '.n', 500)[1], 34);
});

test('text-align: right moves the line\'s boxes together', () => {
  const r = run('.p{text-align:right}');
  assert.equal(r.status, 'verified', JSON.stringify(unknowns(r)));
  const save = width('Save'), cancel = width('Cancel');
  assert.deepEqual(rect(r, '.c.a', 500)[0], Math.round((500 - save - cancel) * 1e6) / 1e6);
  assert.deepEqual(rect(r, '.c.b', 500)[0], Math.round((500 - cancel) * 1e6) / 1e6);
});

test('on one baseline, a box with less room above its text sits lower', () => {
  const r = run('.a{padding-top:9px}.b{padding-top:14px;padding-bottom:3px}');
  assert.equal(r.status, 'verified', JSON.stringify(unknowns(r)));
  // .b's text starts 5px lower in its box: .a moves down by 5px, and the line ends at the lower of the two bottoms.
  const [, ay, , ah] = rect(r, '.c.a', 500), [, by, , bh] = rect(r, '.c.b', 500);
  assert.deepEqual([ay, ah], [5, 37]);
  assert.deepEqual([by, bh], [0, 39]);
  assert.deepEqual(rect(r, '.n', 500)[1], 42);
});

test('where the boxes do not fit on the line they wrap: a box goes to the next line', () => {
  const r = run('.c{width:200px}', buttons, boxes, {min: 300, max: 800, height: {min: 600, max: 900}});
  assert.equal(r.status, 'verified', JSON.stringify(unknowns(r)));
  // 400px fit on the line at 400px and wider; below that, .b goes under .a.
  assert.deepEqual(rect(r, '.c.b', 399).slice(0, 2), [0, 34]);
  assert.deepEqual(rect(r, '.n', 399)[1], 68);
  assert.deepEqual(rect(r, '.c.b', 400).slice(0, 2), [200, 0]);
  assert.deepEqual(rect(r, '.n', 400)[1], 34);
});

test('nowrap stays Unknown where it does not fit and baseline offsets are calculated per wrapped line', () => {
  // white-space: nowrap: no wrap opportunity, the boxes overflow.
  const nowrap = run('.p{white-space:nowrap}.c{width:200px}', buttons, boxes, {min: 300, max: 800, height: {min: 600, max: 900}});
  assert.equal(nowrap.status, 'unknown');
  assert.ok(unknowns(nowrap).some(m => /may not fit on one line/.test(m)), JSON.stringify(unknowns(nowrap)));
  // Boxes at different heights on their baseline: which share a line, and so how far each is lowered, changes.
  const lowered = run('.c{width:200px}.a{padding-top:9px}.b{padding-top:14px;padding-bottom:3px}', buttons, boxes, {min: 300, max: 800, height: {min: 600, max: 900}});
  assert.equal(lowered.status, 'verified', JSON.stringify(unknowns(lowered)));
  assert.equal(rect(lowered, '.c.a', 399)[1], 0);
  assert.equal(rect(lowered, '.c.b', 399)[1], 37);
  assert.equal(rect(lowered, '.n', 399)[1], 76);
  assert.equal(rect(lowered, '.c.a', 400)[1], 5);
  assert.equal(rect(lowered, '.n', 400)[1], 42);
  // Wide enough everywhere, both are decided.
  assert.equal(run('.p{white-space:nowrap}.c{width:200px}', buttons, boxes, {min: 400, max: 800, height: {min: 600, max: 900}}).status, 'verified');
});

test('what the line model does not cover stays Unknown', () => {
  // Whitespace between the boxes is a space of the parent's font.
  assert.equal(run('.p{font-family:serif}', spacedButtons, boxes).status, 'unknown');
  assert.equal(run('.p{white-space:pre}', spacedButtons).status, 'unknown');
  assert.equal(run('', buttons.replace('</div><div', '</div>&nbsp;<div')).status, 'unknown');
  // Baselines from texts in different fonts meet where the browsers' rounding puts them.
  const mixed = run('.b{font-size:18px;line-height:24px}', buttons, {'.a': label('Save'), '.b': label('Cancel', font(18, 24))});
  assert.equal(mixed.status, 'unknown');
  assert.ok(unknowns(mixed).some(m => /another font/.test(m)), JSON.stringify(unknowns(mixed)));
  // An inline-block's baseline is its last line's: text that may wrap.
  assert.equal(run('', buttons, {'.a': label('Save'), '.b': {...label('Cancel'), wrap: 'normal'}}).status, 'unknown');
  // display: inline boxes (a span next to another) are not atomic: their line layout is not modeled.
  assert.equal(run('.c{display:inline}').status, 'unknown');
  // vertical-align other than baseline.
  assert.equal(run('.b{vertical-align:middle}').status, 'unknown');
});

// Found in review (#144): shapes that look like a line of boxes but are not one, or not where the line model puts them.
test('a details is not a line: its summary and its other content render apart', () => {
  const html = open => `<html lang="en"><body><details class="p"${open ? ' open' : ''}><summary class="c a">Save</summary><div class="c b">Cancel</div></details><div class="n"></div></body></html>`;
  const run = open => analyzeHTML(html(open), metrics.resolveOptions({name: 'P', css: `${base}details.p{display:block}summary.c{display:inline-block}.b{padding-top:14px}`, viewport: {min: 320, max: 800, height: {min: 600, max: 900}}, boxes}));
  // Closed: only the summary renders, alone on its line (the hidden content does not lower it). Measured in Chromium:
  // the summary at y 0, the details 34px tall.
  const closed = run(false);
  assert.equal(closed.status, 'verified', JSON.stringify(unknowns(closed)));
  assert.deepEqual(rect(closed, '.c.a', 500)[1], 0);
  assert.deepEqual(rect(closed, '.p', 500)[3], 34);
  // Open: the rest goes below the summary, in a block of its own (not modeled).
  assert.equal(run(true).status, 'unknown');
});

test('whitespace at font-size 0 is no gap only without letter-spacing', () => {
  const spaced = '<div class="c a">Save</div> <div class="c b">Cancel</div>';
  const zero = run('.p{font-size:0px;line-height:0px}', spaced);
  assert.equal(zero.status, 'verified', JSON.stringify(unknowns(zero)));
  assert.deepEqual(rect(zero, '.c.b', 500)[0], width('Save'));
  // Chromium and Firefox add letter-spacing to the collapsed space between the boxes.
  assert.equal(run('.p{font-size:0px;line-height:0px;letter-spacing:8px}.c{letter-spacing:0}', spaced).status, 'unknown');
});

test('content-visibility: auto on a box of the line is Unknown: offscreen its width collapses to its padding', () => {
  const r = run('.a{content-visibility:auto}');
  assert.equal(r.status, 'unknown');
  assert.ok(unknowns(r).some(m => /content-visibility/.test(m)), JSON.stringify(unknowns(r)));
});

// Found in review (#145).
test('a box sized by its text breaks near a width the analysis cannot pin down: Unknown there, decided away from it', () => {
  // Text widths are upper bounds (rounded up to 1/64px; Firefox's are up to 0.053px narrower): within 1/16px per box of
  // a break, a browser may still fit the next box.
  const across = run('', buttons, boxes, {min: 100, max: 200, height: {min: 600, max: 900}});
  assert.equal(across.status, 'unknown');
  assert.ok(unknowns(across).some(m => /cannot tell whether the next box still fits/.test(m)), JSON.stringify(unknowns(across)));
  // At one width well below the break: .b on the second line.
  const below = run('', buttons, boxes, {min: 110, max: 110, height: {min: 600, max: 900}});
  assert.equal(below.status, 'verified', JSON.stringify(unknowns(below)));
  assert.deepEqual(rect(below, '.c.b', 110).slice(0, 2), [0, 34]);
});

test('a box wider than its line that can wrap inside shrinks to the line in the browsers: Unknown', () => {
  const r = run('', '<div class="c a">Save changes</div><div class="c b">Cancel</div>', {'.a': label('Save changes'), '.b': label('Cancel')}, {min: 90, max: 90, height: {min: 600, max: 900}});
  assert.equal(r.status, 'unknown');
  assert.ok(unknowns(r).some(m => /wider than its line/.test(m)), JSON.stringify(unknowns(r)));
});

test('a max-height on the line\'s block is not laid out as a row (the flex rewrite would skip its clamping)', () => {
  assert.equal(run('.p{max-height:20px}').status, 'unknown');
});

test('a collapsed space is measured in the parent font and is omitted at the edges', () => {
  const css = '.c{width:80px}';
  for (const mode of ['normal', 'nowrap']) {
    const r = run(css + '.p{white-space:' + mode + '}', spacedButtons);
    assert.equal(r.status, 'verified', JSON.stringify(unknowns(r)));
    assert.deepEqual(rect(r, '.c.a', 500), [0, 0, 80, 34]);
    assert.deepEqual(rect(r, '.c.b', 500), [83.96875, 0, 80, 34]);
    assert.equal(rect(r, '.n', 500)[1], 34);
  }
});

test('word and letter spacing affect only those pairs with intervening whitespace', () => {
  const inner = spacedButtons.trimEnd() + '<div class="c d">Save</div>';
  const r = run('.p{letter-spacing:1.5px;word-spacing:2.25px}.c{width:80px;letter-spacing:normal;word-spacing:normal}', inner,
    {...boxes, '.d': label('Save')});
  assert.equal(r.status, 'verified', JSON.stringify(unknowns(r)));
  assert.equal(rect(r, '.c.b', 500)[0], 87.71875);
  assert.equal(rect(r, '.c.d', 500)[0], 167.71875);
});

test('a wrapped inline row drops the space at the line break', () => {
  const viewport = {min: 320, max: 400, height: {min: 600, max: 600}};
  const r = run('.a,.b{width:165px}', spacedButtons, boxes, viewport);
  assert.equal(r.status, 'unknown');
  assert.ok(unknowns(r).some(m => /line break is not known/.test(m)), JSON.stringify(unknowns(r)));
  const decided = width => run('.a,.b{width:165px}', spacedButtons, boxes, {...viewport, min: width, max: width});
  assert.deepEqual(rect(decided(320), '.c.b', 320), [0, 34, 165, 34]);
  assert.deepEqual(rect(decided(400), '.c.b', 400), [168.96875, 0, 165, 34]);
});

test('equal font metrics across line-heights, with an integral change in half-leading', () => {
  const r = run('.b{line-height:24px}', buttons, {'.a': label('Save'), '.b': label('Cancel', font(14, 24))});
  assert.equal(r.status, 'verified', JSON.stringify(unknowns(r)));
  assert.equal(rect(r, '.c.a', 500)[1], 2);
  assert.equal(rect(r, '.n', 500)[1], 38);
});

test('vertical-align positions an item relative to the baseline or the established line edges', () => {
  const shifted = run('.b{vertical-align:20%}');
  assert.equal(shifted.status, 'verified', JSON.stringify(unknowns(shifted)));
  assert.equal(rect(shifted, '.c.a', 500)[1], 4);
  assert.equal(rect(shifted, '.n', 500)[1], 38);
  const top = run('.a{padding-top:12px}.b{vertical-align:top}');
  const bottom = run('.a{padding-top:12px}.b{vertical-align:bottom}');
  for (const r of [top, bottom]) assert.equal(r.status, 'verified', JSON.stringify(unknowns(r)));
  assert.equal(rect(top, '.c.b', 500)[1], 0);
  assert.equal(rect(bottom, '.c.b', 500)[1], 6);
  assert.equal(run('.b{vertical-align:bottom;padding-bottom:25px}').status, 'unknown');
});
