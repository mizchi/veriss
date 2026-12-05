import test from 'node:test';
import assert from 'node:assert/strict';
import {analyzeHTML} from '../src/html.mjs';

// A button (and input type=button/submit/reset) that is not a flex or grid container centres its content vertically
// in its content box when the content is shorter than the box, and puts it at the top when the content overflows
// (HTML rendering, "button layout"; measured in Chromium, Firefox and WebKit, e2e/layout-button-centre.spec.mjs). Its
// own align-content does nothing. A flex or grid button lays its children out as a div with the same CSS.
const reset = '.b{appearance:none;padding:0;border:0;font:inherit;display:block}.c{display:block;height:20px}';
const run = (css, html, extra = {}) => analyzeHTML(`<html lang="en"><body>${html}</body></html>`, {name: 'P', css: `*{box-sizing:border-box;margin:0}body{display:grid;grid-template-columns:minmax(0,1fr)}${reset}${css}`, viewport: {min: 300, max: 600, height: {min: 600, max: 900}}, ...extra});
const tops = (r, label) => r.sizes.filter(s => s.box === label && s.rect).map(s => s.rect.blockStart.constant + (s.rect.blockStart.coefficient === '0' ? '' : `+${s.rect.blockStart.coefficient}w`));
const one = '<button class="b"><span class="c"></span></button>';

test('a block button taller than its content centres it (height, min-height)', () => {
  for (const css of ['.b{height:40px}', '.b{min-height:40px}']) {
    const r = run(css, one);
    assert.equal(r.status, 'verified', css + JSON.stringify(r.diagnostics.filter(d => d.severity === 'unknown')));
    assert.deepEqual([...new Set(tops(r, '.c'))], ['10'], css);
  }
});

test('two children move together; the centring is within the content box (padding, border)', () => {
  const r = run('.b{height:60px}', '<button class="b"><span class="c"></span><span class="c"></span></button>');
  assert.deepEqual([...new Set(tops(r, '.c'))].sort(), ['10', '30']);
  // 40px border box − 4px − 10px padding − 3px border = 23px content box: (23 − 20) / 2 below its top (7px).
  const p = run('.b{height:40px;padding:4px 0 10px;border-top:3px solid}', one);
  assert.deepEqual([...new Set(tops(p, '.c'))], ['17/2']);
});

test('a stretched button centres its content (grid area, flex line)', () => {
  const g = run('.s{display:grid;grid-template-columns:50px 1fr}.a{height:40px}', `<div class="s"><div class="a"></div>${one}</div>`);
  assert.equal(g.status, 'verified', JSON.stringify(g.diagnostics.filter(d => d.severity === 'unknown')));
  assert.deepEqual([...new Set(tops(g, '.c'))], ['10']);
  const f = run('.s{display:flex}.a{height:40px;width:50px}.b{flex:1}', `<div class="s"><div class="a"></div>${one}</div>`);
  if (f.status === 'verified') assert.deepEqual([...new Set(tops(f, '.c'))], ['10']);
});

test('the button ignores its align-content', () => {
  for (const v of ['start', 'end', 'center', 'unsafe center', 'space-between']) assert.deepEqual([...new Set(tops(run(`.b{height:40px;align-content:${v}}`, one), '.c'))], ['10'], v);
});

test('content taller than the button stays at its top', () => {
  const r = run('.b{height:10px}', one, {boxes: {'.b': {overflowBlock: 'visible'}}});
  assert.deepEqual([...new Set(tops(r, '.c'))], ['0']);
});

test('content whose height changes with the width: centred where it fits, at the top where it overflows', () => {
  // Three 60px boxes (gap 5px) of 4px wrap onto 1, 2 or 3 lines; the button is 10px tall.
  const r = run('.b{height:10px}.w{display:flex;flex-wrap:wrap;column-gap:5px}.w i{display:block;width:60px;height:4px}.s{display:grid;grid-template-columns:minmax(0,1fr) 200px}',
    '<div class="s"><button class="b"><div class="w"><i></i><i></i><i></i></div></button><div></div></div>', {viewport: {min: 250, max: 600, height: {min: 600, max: 900}}, boxes: {'.b': {overflowBlock: 'visible'}}});
  // Content box 50–130px: 3 lines (12px, overflowing): 0. 130–195: 2 lines (8px): 1. From 195: 1 line (4px): 3.
  const rows = r.sizes.filter(s => s.box === '.w' && s.rect).map(s => [s.range.min, s.rect.blockStart.constant]).sort((a, b) => a[0] - b[0]);
  assert.deepEqual(rows.map(([, y]) => y).filter((y, i, a) => y !== a[i - 1]), ['0', '1', '3'], JSON.stringify(rows));
});

test('a flex or grid button lays its children out from the top, as a div', () => {
  assert.deepEqual([...new Set(tops(run('.b{height:40px;display:grid}', one), '.c'))], ['0']);
  assert.deepEqual([...new Set(tops(run('.b{height:40px;display:flex}', one), '.c'))], ['0']);
  assert.deepEqual([...new Set(tops(run('.b{height:40px;display:grid;align-content:end}', one), '.c'))], ['20']);
});

test('the same in each browser profile', () => {
  for (const ua of ['chromium', 'firefox', 'webkit-linux']) assert.deepEqual([...new Set(tops(run('.b{height:40px}', one, {ua}), '.c'))], ['10'], ua);
});

test('a nested block descendant moves with the centred content', () => {
  const r = run('.b{height:40px}.d{display:block}', '<button class="b"><span class="d"><span class="c"></span></span></button>');
  assert.deepEqual([...new Set(tops(r, '.c'))], ['10']);
  assert.deepEqual([...new Set(tops(r, '.d'))], ['10']);
});

test('a button whose content is a line of inline-blocks: modeled at its content height in block flow, Unknown where it may be taller', async () => {
  const {fileURLToPath} = await import('node:url');
  const {loadTextMetrics} = await import('../src/text-node.mjs');
  const metrics = await loadTextMetrics({fonts: {Roboto: {file: fileURLToPath(new URL('../text-metrics/fixtures/roboto-variable.ttf', import.meta.url))}}});
  const label = content => ({text: {font: {family: 'Roboto', size: 14, lineHeight: 20, weight: 400}, content}, wrap: 'one-line'});
  const css = '*{box-sizing:border-box;margin:0}html,body{display:grid;grid-template-columns:minmax(0,1fr);align-content:start}body{font-family:Roboto;font-weight:400}'
    + '.p{appearance:none;padding:0;border:0;display:block;font:16px/24px Roboto}.c{display:inline-block;font-size:14px;line-height:20px;padding:6px 12px;border:1px solid #000}';
  const go = (extra, wrap = x => `<div>${x}</div>`) => analyzeHTML(`<html lang="en"><body>${wrap('<button class="p"><span class="c a">Save</span><span class="c b">Cancel</span></button>')}</body></html>`, metrics.resolveOptions({name: 'P', css: css + extra, viewport: {min: 320, max: 800, height: {min: 600, max: 900}}, boxes: {'.a': label('Save'), '.b': label('Cancel')}}));
  const auto = go('');
  assert.equal(auto.status, 'verified', JSON.stringify(auto.diagnostics.filter(d => d.severity === 'unknown').map(d => d.message)));
  assert.deepEqual([...new Set(tops(auto, '.c.a'))], ['0']);
  // A declared height, and a grid area whose row another item may make taller (stretched).
  for (const tall of [go('.p{height:60px}'), go('', x => x)]) {
    assert.equal(tall.status, 'unknown');
    assert.ok(tall.diagnostics.some(d => d.severity === 'unknown' && /centred vertically/.test(d.message)), JSON.stringify(tall.diagnostics.map(d => d.message)));
  }
});

test('a button\'s text starts on its centred line: the text checks look there', () => {
  // A 60px button with one 20px line: the line is at 20–40px, its start point at y = 30px.
  const html = '<html lang="en"><body><main class="m"><div class="w"><button class="t" type="button">Save</button><div class="cv"></div></div></main></body></html>';
  const css = top => `*{margin:0;box-sizing:border-box}html,body,.m{display:grid;grid-template-columns:minmax(0,1fr);background:#fff}.w{position:relative;display:grid;grid-template-columns:minmax(0,1fr)}.t{appearance:none;padding:0;border:0;display:block;font-size:16px;line-height:20px;height:60px;background:#fff;color:#000}.cv{position:absolute;left:0;top:${top}px;width:10px;height:4px;background:#000}`;
  const start = top => analyzeHTML(html, {name: 'P', css: css(top), viewport: {min: 320, max: 800, height: {min: 480, max: 900}}, accessibility: true, boxes: {'.t': {minInlineSize: 0, intrinsicBlockSize: 20}}})
    .diagnostics.filter(d => d.code === 'E_A11Y_TEXT_START_OBSCURED').map(d => d.box);
  assert.deepEqual(start(28), ['.t']);
  assert.deepEqual(start(8), []);
});

// WebKit (macOS) draws a button that keeps its native look (appearance auto, with no author background or border) as
// an aqua push button at least 15px tall, whatever its height, display or font (measured: 15px for a 4px content, for
// height: 10px, for flex and grid buttons; an author background, border or border-radius, or appearance: none, drops
// it). Linux WebKit is not measured (the macOS floor is assumed). A WebKit profile leaves such a button Unknown where
// its height may be below 15px (a border-radius alone, which drops the native look too, is not read: still Unknown);
// Chromium and Firefox have no floor.
test('a WebKit button with its native look is Unknown (its native minimum height); styled, it is modeled', () => {
  const wk = '*{padding:0}.s{display:grid;grid-template-columns:100px 1fr}.w{display:block;height:4px}';
  const html = '<div class="s"><div></div><button class="x"><span class="w"></span></button></div>';
  const go = (css, ua) => run(`${wk}.x{appearance:auto;display:flex}${css}`, html, {ua});
  for (const ua of ['webkit', 'webkit-macos', 'webkit-linux']) {
    const r = go('', ua);
    assert.equal(r.status, 'unknown', ua);
    assert.ok(r.diagnostics.some(d => d.code === 'U_LAYOUT_BROWSER' && /native/.test(d.message)), ua + JSON.stringify(r.diagnostics.map(d => d.message)));
    for (const styled of ['.x{background:#fff}', '.x{background:none}', '.x{border:2px solid}', '.x{border-color:red}', '.x{appearance:none}']) assert.ok(!go(styled, ua).diagnostics.some(d => /native/.test(d.message)), ua + styled);
  }
  for (const ua of [undefined, 'chromium', 'firefox']) assert.equal(go('', ua).status, 'verified', String(ua));
  // At least 15px tall: the floor does not bind, and it is modeled.
  for (const ua of ['webkit-macos', 'webkit-linux']) assert.equal(go('.x{height:15px}', ua).status, 'verified', ua);
  assert.equal(go('.x{height:14px}', 'webkit-macos').status, 'unknown');
});
