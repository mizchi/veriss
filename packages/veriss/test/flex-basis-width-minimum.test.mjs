import {test} from 'vite-plus/test';
import assert from 'node:assert/strict';
import {analyzeHTML} from '../src/html.mjs';

// A row flex item with a px flex-basis, a px width and min-width auto: the basis is the flex base size, and the width
// still feeds the automatic minimum, min(the width, the content's min-content width), capped by max-width (CSS Flexbox 1
// §4.5). The minimum may exceed the base (a width above the basis over wide content): it then holds even when the item
// does not shrink.
const reset = '*{box-sizing:border-box;margin:0;padding:0}html,body{display:grid;grid-template-columns:minmax(0,1fr)}';
const run = (css, min = 300, max = 500, html = '<div class="row"><div class="a"><div class="k"></div></div><div class="b"></div></div>') =>
  analyzeHTML(`<html lang="en"><body>${html}</body></html>`, {name: 'P', css: reset + '.row{display:flex;height:20px}.a{height:20px}.k{height:10px}.b{flex:none;width:200px;height:20px}' + css, viewport: {min, max, height: {min: 400, max: 400}}});
const value = (a, vw) => Number(String(a.coefficient).split('/').reduce((p, c) => p / c)) * vw + Number(String(a.constant).split('/').reduce((p, c) => p / c));
const width = (r, box, vw) => { const s = r.sizes.find(s => s.box === box && s.rect && s.range.min <= vw && vw <= s.range.max); return s && value(s.rect.inlineSize, vw); };
const unknowns = r => r.diagnostics.filter(d => d.severity === 'unknown').map(d => d.message);

test('px basis above a px width: the item shrinks to min(width, content)', () => {
  const r = run('.a{flex-basis:200px;width:150px}.k{width:100px}');
  assert.equal(r.status, 'verified', JSON.stringify(unknowns(r)));
  for (const [vw, w] of [[300, 100], [350, 150], [400, 200], [500, 200]]) assert.equal(width(r, '.a', vw), w, `${vw}`);
  // A width below the content: the width is the minimum, and the row overflows below it (violated).
  const narrow = run('.a{flex-basis:200px;width:120px}.k{width:150px}');
  assert.equal(narrow.status, 'violated', JSON.stringify(unknowns(narrow)));
  assert.equal(width(narrow, '.a', 300), 120);
});

test('a width above the basis over wide content raises the item above its basis, also when it does not shrink', () => {
  for (const flex of ['', '.a{flex-shrink:0}']) {
    const r = run(`.a{flex-basis:100px;width:300px}.k{width:150px}${flex}`, 300, 500);
    assert.notEqual(r.status, 'unknown', JSON.stringify(unknowns(r)));
    for (const vw of [300, 400, 500]) assert.equal(width(r, '.a', vw), 150, `${flex} ${vw}`);
  }
  // A max-width caps the width's part.
  const capped = run('.a{flex-basis:100px;width:300px;max-width:120px}.k{width:150px}');
  assert.equal(capped.status, 'violated', JSON.stringify(unknowns(capped)));
  assert.equal(width(capped, '.a', 500), 120);
});

test('content that cannot be measured: Unknown where the minimum may exceed the base', () => {
  // (A nested grid with an auto column: its min-content width is not measured.)
  const html = '<div class="row"><div class="a"><div class="k" style="display:grid;grid-template-columns:auto"><i style="display:block;width:150px;height:2px"></i></div></div><div class="b"></div></div>';
  const above = run('.a{flex:0 0 100px;width:300px}', 300, 500, html);
  assert.ok(unknowns(above).some(m => /exceeds its flex-basis/.test(m)), JSON.stringify(unknowns(above)));
  // A width at most the basis: the minimum is at most the base, so an item that does not shrink needs no content.
  const below = run('.a{flex:0 0 200px;width:150px}', 300, 500, html);
  assert.ok(!unknowns(below).some(m => /flex-basis|automatic minimum/.test(m)), JSON.stringify(unknowns(below)));
  // A percentage width with a px basis stays Unknown.
  assert.equal(run('.a{flex-basis:200px;width:40%}.k{width:100px}').status, 'unknown');
});
