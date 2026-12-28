import {test} from 'vite-plus/test';
import assert from 'node:assert/strict';
import {analyzeHTML} from '../src/html.ts';

// A single-line column flex container stacks its items, so its min- and max-content widths are the widest
// contribution of its items plus its own padding and border, as a block's are (CSS Flexbox §9.9.1). Measured in
// Chromium, Firefox and WebKit as the item of a content-sized or bare fr column
// (e2e/layout-grid-implicit-column.spec.mjs). The content: a wrapping row of three 60px items (min-content 60px,
// max-content 190px) and a 100px block. (column-reverse, flexible items in an indefinite height and negative inline
// margins on column items are not laid out by the flex layout, whatever their width.)
const base = '*{box-sizing:border-box;margin:0}html,body{display:grid;grid-template-columns:minmax(0,1fr);align-content:start}.s{display:grid}'
  + '.w{display:flex;flex-wrap:wrap;column-gap:5px}.w i{display:block;width:60px;height:4px}.b{width:100px;height:4px}.f{display:flex;flex-direction:column;gap:6px}.z{height:4px}';
const w = '<div class="w"><i></i><i></i><i></i></div>';
const run = (css, inner = `${w}<div class="b"></div>`) => analyzeHTML(`<html lang="en"><body><div class="s"><div class="f">${inner}</div><div class="z"></div></div></body></html>`, {name: 'P', css: base + css, viewport: {min: 150, max: 400, height: {min: 600, max: 900}}});
const value = (a, vw) => Number(String(a.coefficient).split('/').reduce((p, c) => p / c)) * vw + Number(String(a.constant).split('/').reduce((p, c) => p / c));
const width = (r, vw) => { const s = r.sizes.find(s => s.box === '.f' && s.rect && s.range.min <= vw && vw <= s.range.max); return s && value(s.rect.inlineSize, vw); };
const unknowns = r => r.diagnostics.filter(d => d.severity === 'unknown').map(d => d.message);

for (const [name, css, inner, expected] of [
  ['a min-content column', '.s{grid-template-columns:min-content 1fr}', undefined, 100],
  ['a max-content column', '.s{grid-template-columns:max-content 1fr}', undefined, 190],
  ['a bare fr column narrower than the minimum', '.s{grid-template-columns:1fr 1fr;width:150px}', undefined, 100],
  ['padding and border on the container', '.s{grid-template-columns:min-content 1fr}.f{padding:0 10px;border:2px solid}', undefined, 124],
  ['align-items: center', '.s{grid-template-columns:max-content 1fr}.f{align-items:center}', undefined, 190],
  ['margins on an item', '.s{grid-template-columns:min-content 1fr}.w{margin:0 15px}', w, 90],
]) test(`a column flex item in ${name}`, () => {
  const r = run(css, inner);
  assert.notEqual(r.status, 'unknown', JSON.stringify(unknowns(r)));
  for (const vw of [400, 150]) assert.equal(width(r, vw), expected, `${name} at ${vw}px`);
});

test('a wrapping column flex item: its min-content width is its widest item, its max-content width stays Unknown', () => {
  assert.equal(width(run('.s{grid-template-columns:min-content 1fr}.f{flex-wrap:wrap}'), 400), 100);
  const r = run('.s{grid-template-columns:max-content 1fr}.f{flex-wrap:wrap}');
  assert.equal(r.status, 'unknown');
  assert.match(unknowns(r)[0], /display: flex/);
});

// flex-basis does not count in the contribution of a row flex item that may grow and shrink: flex: 1, 1 1 100px and
// 1 1 300px contribute the item's content (measured in Chromium, Firefox and WebKit: beside a 50px item with a 12px
// gap, 122px min-content and 252px max-content). Chromium clamps one that may not shrink up to its basis (162px for
// 1 0 100px) and one that may not grow down to it, and Firefox and WebKit do not (122px): Unknown.
const rowRun = (cols, css, inner = `<div class="t">${w}</div><div class="v"></div>`) => analyzeHTML(`<html lang="en"><body><div class="s"><div class="r">${inner}</div><div class="z"></div></div></body></html>`, {name: 'P', css: base + `.s{grid-template-columns:${cols}}.r{display:flex;gap:12px}.v{width:50px;height:4px;flex:none}` + css, viewport: {min: 400, max: 500, height: {min: 600, max: 900}}});
const rowWidth = r => { const s = r.sizes.find(s => s.box === '.r' && s.rect); return s && value(s.rect.inlineSize, 400); };
for (const flex of ['1', '1 1 100px', '1 1 300px']) test(`a row flex item with flex: ${flex} contributes its content`, () => {
  for (const [cols, expected] of [['min-content 1fr', 122], ['max-content 1fr', 252]]) {
    const r = rowRun(cols, `.t{flex:${flex}}`);
    assert.notEqual(r.status, 'unknown', JSON.stringify(unknowns(r)));
    assert.equal(rowWidth(r), expected, `${flex} in ${cols}`);
  }
});
test('an empty flex: 1 track beside a 50px item contributes nothing', () => {
  const r = rowRun('min-content 1fr', '.t{flex:1;height:6px}', '<div class="t"></div><div class="v"></div>');
  assert.notEqual(r.status, 'unknown', JSON.stringify(unknowns(r)));
  assert.equal(rowWidth(r), 62);
});
test('a row flex item that may not grow or may not shrink, sized by flex-basis, stays Unknown', () => {
  for (const flex of ['1 0 100px', '0 1 300px', '0 1 30px']) {
    const r = rowRun('min-content 1fr', `.t{flex:${flex}}`);
    assert.equal(r.status, 'unknown', flex);
    assert.match(unknowns(r)[0], /flex-basis/, flex);
  }
});
