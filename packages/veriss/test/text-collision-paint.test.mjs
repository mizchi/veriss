// E_LAYOUT_TEXT_COLLISION looks at paint order and at where the glyphs are.
// Two texts collide only where both stay visible: a popover that paints an opaque background over the text below it
// hides that text (E_A11Y_TEXT_OBSCURED's business) and its own text reads cleanly. And the overlap has to meet the
// ink: the content box, and for a single line its line box, not the padding or the line-height slack below it.
// Reconstructed from a header popover fix (z-index 1000 → 8000) where the fixed page was still reported.
import {test} from 'vite-plus/test';
import assert from 'node:assert/strict';
import {analyzeHTML} from '../src/html.mjs';

const label = {minInlineSize: 1, intrinsicBlockSize: 20};
const css = `*{box-sizing:border-box;margin:0;padding:0}html,body{margin:0}
body{font:14px/20px sans-serif;color:#333;background:#f2f2f2}
.header{display:flex;justify-content:flex-end;height:80px;padding:20px;background:#fff;position:relative}
.account{position:relative;width:200px;height:40px}
.name{height:40px;width:200px;overflow:hidden;white-space:nowrap}
.info{position:absolute;top:37px;right:0;width:300px}
.popover{position:relative;width:300px;background:#fff;border:1px solid #ddd}
.title{height:48px;padding:14px}
.item{display:flex;height:60px;padding:20px 15px}
.t{width:120px;height:20px}
.d{width:120px;height:20px}
.main{display:flex;width:100%;padding:0 10px}
.tab{display:flex;width:100%;height:100px;background:#fff}
.tip{position:relative;z-index:1000;width:100%;height:100px;padding:10px;background:#eee}
`;
const html = `<html lang="en"><body>
<header class="header"><div class="account"><p class="name">Account | User</p>
<div class="info"><div class="popover"><h3 class="title">User info</h3>
<div class="item"><div class="t">Language</div><div class="d">English</div></div>
<div class="item"><div class="t">Account</div><div class="d">acc</div></div>
</div></div></div></header>
<main class="main"><div class="tab"><p class="tip">video name</p></div></main>
</body></html>`;
const boxes = Object.fromEntries(['.name', '.title', '.t', '.d', '.tip'].map(s => [s, label]));
const run = (extra = '', options = {}) => analyzeHTML(html, {name: 'Page', css: css + extra, viewport: {min: 1024, max: 1600, height: {min: 600, max: 1000}}, accessibility: true, integrity: true, boxes, ...options});
const collisions = report => report.diagnostics.filter(d => d.code === 'E_LAYOUT_TEXT_COLLISION').map(d => [d.box, d.other]);
const obscured = report => [...new Set(report.diagnostics.filter(d => d.code === 'E_A11Y_TEXT_OBSCURED').map(d => d.box))].sort();

test('a popover that paints its opaque background over the text below is not a text collision', () => {
  // Fixed: the popover's context (z-index 8000) paints above the tooltip (z-index 1000).
  const report = run('.info{z-index:8000}');
  assert.deepEqual(collisions(report), [], JSON.stringify(collisions(report)));
  // The covered text stays on record: exempted as occlusion, naming the box that covers it.
  const exempted = report.integrity.exempted.filter(e => e.code === 'E_LAYOUT_TEXT_COLLISION');
  assert.ok(exempted.some(e => e.box === '.t' && e.other === 'Page/0/1/0/0' && /^occlusion: .*\.popover.*\.tip/.test(e.reason)), JSON.stringify(exempted));
  // The popover's own text is on top and reads; the tooltip's text shows beside the popover, so nothing is obscured.
  assert.deepEqual(obscured(report), []);
});

test('before the fix: the tooltip paints over the popover, and TEXT_OBSCURED (not TEXT_COLLISION) reports it', () => {
  // Pre-fix: both contexts are z-index 1000, the tooltip comes later in tree order and paints above.
  const report = run('.info{z-index:1000}');
  assert.deepEqual(collisions(report), []);
  assert.deepEqual(obscured(report).filter(b => ['.t', '.d'].includes(b)), ['.d', '.t']);
});

test('two texts that both stay visible still collide (no opaque background between them)', () => {
  const report = run('.info{z-index:8000}.popover{background:transparent}');
  const found = collisions(report).map(pair => pair.join(' ')).join('\n');
  assert.match(found, /\.t|\.d/, found);
  assert.match(found, /Page\/0\/1\/0\/0/, found); // the tooltip's text
  // A translucent background lets the lower text show through too.
  assert.ok(collisions(run('.info{z-index:8000}.popover{background:rgba(255,255,255,.5)}')).length > 0);
});

test('a line box that only reaches the other box through its line-height slack or padding is not a collision', () => {
  // .name (40px tall, one 20px line at its top) and the popover's title (starts 37px down, its text 14px below that)
  // share the 3px strip [37, 40] of their border boxes, where neither has glyphs. Transparent: no occlusion helps.
  const report = run('.info{z-index:8000}.popover{background:transparent}');
  const pairs = collisions(report).map(pair => pair.join(' '));
  assert.ok(!pairs.some(p => /\.name/.test(p)), pairs.join('\n'));
  // Moved up into .name's line, with the title's text at its top edge, it does collide.
  const up = collisions(run('.info{z-index:8000;top:10px}.popover{background:transparent}.title{padding:0}')).map(pair => pair.join(' '));
  assert.ok(up.some(p => /\.name/.test(p)), up.join('\n'));
});
