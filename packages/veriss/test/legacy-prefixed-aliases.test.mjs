import {test} from 'vite-plus/test';
import assert from 'node:assert/strict';
import {analyzeHTML} from '../src/html.mjs';

// Legacy prefixed spellings that Chromium, Firefox and WebKit all read as the standard property or value (checklist
// I49): -webkit-box-sizing, -webkit-border-radius, display: -webkit-flex / -webkit-inline-flex. Measured with
// tools/browser-diff.cjs: the prefixed and the standard declaration give the same boxes and pixels in all three, and
// against no declaration they change geometry (box-sizing, display) or paint (border-radius), so the alias is live.
// -webkit-user-drag changes neither boxes nor pixels in any of the three: it does not take part in layout.
const run = (css, inner) => analyzeHTML(`<html lang="en"><body><div class="a">${inner}</div><div class="p"></div></body></html>`, {name: 'P', css: `*{margin:0}html,body{display:grid;grid-template-columns:minmax(0,1fr);align-content:start}.p{height:10px}${css}`, viewport: {min: 320, max: 800, height: {min: 600, max: 900}}});
const unknowns = r => r.diagnostics.filter(d => d.severity === 'unknown').map(d => `${d.code} ${d.message}`);
const size = (r, box, vw = 500) => { const s = r.sizes.find(s => s.box === box && s.rect && s.range.min <= vw && vw <= s.range.max); const v = a => Number(String(a.coefficient).split('/').reduce((p, c) => p / c)) * vw + Number(String(a.constant).split('/').reduce((p, c) => p / c)); return s && [v(s.rect.inlineSize), v(s.rect.blockSize)]; };
const kids = '<div class="k"></div><div class="k"></div>';
const k = '.k{width:50px;height:20px}';

for (const [name, prefixed, standard, inner, box] of [
  ['-webkit-box-sizing', '.a{-webkit-box-sizing:border-box;width:120px;height:60px;padding:10px;border:4px solid}', '.a{box-sizing:border-box;width:120px;height:60px;padding:10px;border:4px solid}', '', '.a'],
  ['display: -webkit-flex', `.a{display:-webkit-flex}${k}`, `.a{display:flex}${k}`, kids, 'k@P/0/0/1'],
  ['display: -webkit-inline-flex', `.a{display:-webkit-inline-flex}${k}`, `.a{display:inline-flex}${k}`, kids, 'k@P/0/0/1'],
  ['-webkit-border-radius', '.a{-webkit-border-radius:20px;width:120px;height:60px;background:#c33}', '.a{border-radius:20px;width:120px;height:60px;background:#c33}', '', '.a'],
]) test(`a legacy prefixed alias is read as the standard: ${name}`, () => {
  const a = run(prefixed, inner), b = run(standard, inner);
  assert.deepEqual(unknowns(b), [], 'the standard declaration is modeled');
  assert.deepEqual(unknowns(a), []);
  assert.equal(a.status, b.status);
  assert.deepEqual(size(a, box), size(b, box));
  assert.deepEqual(size(a, '.p'), size(b, '.p'));
});

test('-webkit-box-sizing: border-box sizes the box as box-sizing does (control: without it the box is larger)', () => {
  const css = '.a{width:120px;height:60px;padding:10px;border:4px solid}';
  assert.deepEqual(size(run(`${css}.a{-webkit-box-sizing:border-box}`, ''), '.a'), [120, 60]);
  assert.deepEqual(size(run(css, ''), '.a'), [148, 88]);
});

test('-webkit-user-drag takes no part in layout', () => {
  assert.deepEqual(unknowns(run('.a{-webkit-user-drag:none;height:20px}', '')), []);
});

test('a prefixed fallback before its standard property is not a duplicate declaration', () => {
  const r = run('.a{-webkit-border-radius:4px;border-radius:4px;-webkit-box-sizing:border-box;box-sizing:border-box;display:-webkit-flex;display:flex}', kids);
  assert.deepEqual(unknowns(r), []);
  assert.deepEqual(r.diagnostics.filter(d => /DUPLICATE|OVERRIDDEN/.test(d.code)).map(d => d.code), []);
});

// An alias is the same property: the later of the two wins, in either order (measured in all three).
for (const [css, width] of [['.a{box-sizing:content-box;-webkit-box-sizing:border-box}', 120], ['.a{-webkit-box-sizing:border-box;box-sizing:content-box}', 148]])
  test(`an alias and its standard property cascade as one property: ${css}`, () => {
    assert.deepEqual(size(run(`.a{width:120px;height:60px;padding:10px;border:4px solid}${css}`, ''), '.a')[0], width);
  });
