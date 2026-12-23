// ::-webkit-scrollbar creates no box: it styles the scrollbar of the element it is attached to. What the layout sees
// is only the scrollbar's thickness. Chromium and WebKit draw a custom scrollbar (always classic, even on an overlay
// platform) as thick as the bare ::-webkit-scrollbar's width (vertical bar) and height (horizontal bar), 0 with
// display: none; Firefox ignores ::-webkit-scrollbar (and Chromium / WebKit do where scrollbar-width or scrollbar-color
// is set). So each declared scrollbar profile is also checked as a browser that draws it (the case
// "<name>+webkit-scrollbar"): the profile's thickness in one case, the custom one in the other. A thickness that is not
// a px length is Unknown (U_LAYOUT_SCROLLBAR) on that scroll container only, and
// the scrollbar parts (-thumb, -track, …) only paint. Measured in Chromium and WebKit with classic scrollbars.
import {test} from 'vite-plus/test';
import assert from 'node:assert/strict';
import {analyzeHTML} from '../src/html.mjs';

const g = 'display:grid;grid-template-columns:minmax(0,1fr)';
const overlay = {name: 'overlay', inlineSize: 0, blockSize: 0}, classic = {name: 'classic', inlineSize: 15, blockSize: 15};
const run = (css, {scrollbars = [overlay], html = '<main class="page"><div class="a"><div class="c"></div></div></main>', ...options} = {}) => analyzeHTML(`<html lang="en"><body>${html}</body></html>`,
  {name: 'P', viewport: {min: 400, max: 400, height: {min: 600, max: 600}}, scrollbars, boxes: {'.a': {overflowBlock: 'scroll'}}, ...options, css: `*{box-sizing:border-box;margin:0}html,body,.page{${g}}.a{${g};height:100px;overflow-y:scroll;overflow-x:hidden}.c{height:300px}${css}`});
const unknown = r => r.diagnostics.filter(d => d.severity === 'unknown').map(d => `${d.code} ${d.box ?? ''} ${d.message}`);
const widths = (r, box = '.a') => [...new Set((r.scrollbars ?? []).filter(s => s.box === box).map(s => s.inlineSize))].sort((x, y) => x - y);

test('a px width on ::-webkit-scrollbar: the scroll container is checked with the custom thickness and the profile one', () => {
  const plain = run('');
  assert.deepEqual(unknown(plain), []);
  assert.deepEqual(widths(plain), [0]);
  const r = run('.a::-webkit-scrollbar{width:10px;height:10px}');
  assert.deepEqual(unknown(r), []);
  assert.equal(r.status, 'verified');
  assert.deepEqual(widths(r), [0, 10]);
  assert.deepEqual(widths(run('.a::-webkit-scrollbar{width:10px}', {scrollbars: [classic]})), [10, 15]);
  // Each profile is also a case of its own for the browsers that draw it: the rows say which.
  assert.deepEqual([...new Set(r.scrollbars.filter(s => s.box === '.a').map(s => `${s.scrollbarProfile}:${s.inlineSize}`))].sort(), ['overlay+webkit-scrollbar:10', 'overlay:0']);
  assert.deepEqual(r.scope.scrollbarProfiles.map(p => p.name), ['overlay']);
});

test('display: none or width: 0 hides it in Chromium and WebKit (0 besides the profile width)', () => {
  assert.deepEqual(widths(run('.a::-webkit-scrollbar{display:none}', {scrollbars: [classic]})), [0, 15]);
  assert.deepEqual(widths(run('.a::-webkit-scrollbar{width:0}', {scrollbars: [classic]})), [0, 15]);
});

test('the scrollbar parts only paint, and a rule for an element that is not a scroll container changes nothing', () => {
  for (const css of ['.a::-webkit-scrollbar-thumb{background:red;border-radius:4px}', '.a::-webkit-scrollbar-track{background:transparent}', '.a::-webkit-scrollbar-corner{background:red}', '.a::-webkit-scrollbar-button{display:none}', '.c::-webkit-scrollbar{width:4px}', '.zzz::-webkit-scrollbar{width:4px}', '.c::-webkit-scrollbar{background:red}']) {
    const r = run(css, {scrollbars: [classic]});
    assert.deepEqual(unknown(r), [], css);
    assert.deepEqual(widths(r), [15], css);
  }
});

test('a thickness that is not a px length is Unknown on that scroll container only (U_LAYOUT_SCROLLBAR)', () => {
  for (const css of ['.a::-webkit-scrollbar{background:#eee}', '.a::-webkit-scrollbar{width:1em}', '.a::-webkit-scrollbar{width:50%}', '.a::-webkit-scrollbar{width:8px}.a::-webkit-scrollbar:vertical{width:8px}', '.a::-webkit-scrollbar{width:var(--w)}']) {
    const r = run(css);
    assert.deepEqual(unknown(r).map(u => u.split(' ').slice(0, 2).join(' ')), ['U_LAYOUT_SCROLLBAR .a'], css);
    assert.match(unknown(r)[0], /::-webkit-scrollbar/, css);
  }
  // A rule with a pseudo-class alone makes no custom scrollbar (measured): nothing changes.
  assert.deepEqual(unknown(run('.a::-webkit-scrollbar:vertical{width:8px}')), []);
  // The horizontal bar's thickness matters only where it may show (overflow-x hidden here, auto below).
  assert.deepEqual(unknown(run('.a::-webkit-scrollbar{width:10px}')), []);
  assert.deepEqual(unknown(run('.a{overflow-x:auto}.a::-webkit-scrollbar{width:10px}')).map(u => u.split(' ')[0]), ['U_LAYOUT_SCROLLBAR']);
  assert.deepEqual(unknown(run('.a{overflow-x:scroll;overflow-y:hidden}.a::-webkit-scrollbar{width:10px}')).map(u => u.split(' ')[0]), ['U_LAYOUT_SCROLLBAR']);
  assert.deepEqual(unknown(run('.a{overflow-x:auto}.a::-webkit-scrollbar{width:10px;height:6px}')), []);
  const both = run('.a{overflow-x:scroll;overflow-y:hidden}.a::-webkit-scrollbar{width:10px;height:6px}');
  assert.deepEqual(unknown(both), []);
  assert.deepEqual([...new Set(both.scrollbars.filter(s => s.box === '.a').map(s => s.blockSize))].sort(), [0, 6]);
});

test('scrollbar-width (not auto) on the element: Chromium and WebKit ignore ::-webkit-scrollbar; a Firefox profile never reads it', () => {
  assert.deepEqual(widths(run('.a{scrollbar-width:none}.a::-webkit-scrollbar{width:10px}', {scrollbars: [classic]})), [0]);
  assert.deepEqual(unknown(run('.a{scrollbar-width:none}.a::-webkit-scrollbar{background:red}')), []);
  assert.deepEqual(widths(run('.a::-webkit-scrollbar{width:10px}', {scrollbars: [classic], ua: 'firefox'})), [15]);
  assert.deepEqual(unknown(run('.a::-webkit-scrollbar{width:1em}', {ua: 'firefox'})), []);
});

test('the cascade between ::-webkit-scrollbar rules picks the thickness (specificity, order)', () => {
  assert.deepEqual(widths(run('::-webkit-scrollbar{width:4px;height:4px}.a::-webkit-scrollbar{width:10px}', {scrollbars: [classic]})), [10, 15]);
  assert.deepEqual(widths(run('.a::-webkit-scrollbar{width:10px}::-webkit-scrollbar{width:4px}', {scrollbars: [classic]})), [10, 15]);
  assert.deepEqual(widths(run('.a::-webkit-scrollbar{width:10px}.page .a::-webkit-scrollbar{width:6px}', {scrollbars: [classic]})), [6, 15]);
  // A selector list with another selector keeps that rule for the other one.
  const r = run('.c, .a::-webkit-scrollbar{width:8px}', {scrollbars: [classic]});
  assert.deepEqual(widths(r), [8, 15]);
});

test('the viewport: a universal or html / body ::-webkit-scrollbar rule is read for the page scrollbar', () => {
  const html = '<main class="page"><div class="tall"></div></main>';
  const page = (css, scrollbars = [classic]) => run(`html{overflow-y:auto}.tall{height:2000px}${css}`, {html, scrollbars, boxes: {}});
  const viewport = r => [...new Set((r.scrollbars ?? []).filter(s => s.viewport).map(s => s.inlineSize))].sort((x, y) => x - y);
  assert.deepEqual(viewport(page('')), [15]);
  for (const css of ['::-webkit-scrollbar{width:6px;height:6px}', 'html::-webkit-scrollbar{width:6px;height:6px}', 'body::-webkit-scrollbar{width:6px;height:6px}']) {
    const r = page(css);
    assert.deepEqual(unknown(r), [], css);
    assert.deepEqual(viewport(r), [6, 15], css);
  }
  assert.deepEqual(viewport(page('::-webkit-scrollbar{display:none}')), [0, 15]);
});

// Regression (perf): an absolute scroll container (overflow-y: scroll, a viewport-relative height) with an absolute
// sheet inside, under html > body > main. Each scrollbar frame of the scroller came back as an ending of the same
// region from the out-of-flow layout of its parent, so every ancestor re-laid out its subtree once per duplicate
// (16 copies of the scroller here, minutes on a 1024–1920 × 700–1200 domain). The bare rule sets only a width:
// the webkit-scrollbar cases end at once with U_LAYOUT_SCROLLBAR on the scroller; the plain cases are checked in full.
test('an absolute scroller under html > body: each scrollbar frame is laid out once (time budget)', () => {
  const row = '<div class="row"><div class="line"></div><div class="line"></div></div>';
  const html = `<main><div class="pane"><div class="sheet"><div class="head"></div>${row.repeat(3)}<div class="slot"><iframe title="slot" src="about:blank"></iframe></div>${row.repeat(3)}</div></div></main>`;
  const css = 'html,body{margin:0;padding:0}.pane{width:calc(100% - 300px);height:calc(100vh - 110px);position:absolute;left:280px;top:90px;overflow-y:scroll}'
    + '.sheet{width:100%;position:absolute;left:0;top:0}.head{height:50px}.row{max-width:1000px;margin:25px auto;padding:0 45px}.line{height:10px;margin-bottom:12px}'
    + '.slot iframe{display:block;width:970px;height:250px;border:0}'
    + '.pane::-webkit-scrollbar{width:10px}.pane::-webkit-scrollbar-track{background:transparent}.pane::-webkit-scrollbar-thumb{background:#aaa}';
  const started = performance.now();
  const r = analyzeHTML(`<html lang="en"><body>${html}</body></html>`, {name: 'P', css: `*{box-sizing:border-box}${css}`,
    viewport: {min: 1024, max: 1100, height: {min: 700, max: 710}}, scrollbars: [overlay, classic], boxes: {'.pane': {overflowBlock: 'scroll'}}});
  const elapsed = performance.now() - started;
  // Generous: well under a second once each frame is laid out once (it took tens of seconds before).
  assert.ok(elapsed < 5000, `took ${Math.round(elapsed)} ms`);
  assert.equal(r.status, 'unknown');
  assert.deepEqual(unknown(r).map(u => u.split(' ').slice(0, 2).join(' ')), ['U_LAYOUT_SCROLLBAR .pane', 'U_LAYOUT_SCROLLBAR .pane']);
  assert.deepEqual([...new Set(r.diagnostics.filter(d => d.code === 'U_LAYOUT_SCROLLBAR').map(d => d.scrollbarProfile))].sort(), ['classic+webkit-scrollbar', 'overlay+webkit-scrollbar']);
  // One row per scrollbar frame of the scroller and case, not one per duplicate layout.
  const rows = r.scrollbars.filter(s => s.box === '.pane').map(s => JSON.stringify(s));
  assert.equal(rows.length, new Set(rows).size);
});
