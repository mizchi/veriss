// calc() of px lengths and numbers (#60): calc(8px * -1), calc(10px / 4 + 2px). The value is a px constant, as the
// browsers compute it; a property that takes no negative length clamps it to 0 (CSS Values 4 §10.12). The e2e
// (layout-calc-px.spec.mjs) checks foldPxCalc against getComputedStyle in each browser.
import {test} from 'vite-plus/test';
import assert from 'node:assert/strict';
import {foldPxCalc} from '../src/layout/calc-px.mjs';
import {analyzeHTML} from '../src/html.mjs';

test('foldPxCalc folds px and number arithmetic to a px constant', () => {
  assert.equal(foldPxCalc('margin-left', 'calc(8px * -1)'), '-8px');
  assert.equal(foldPxCalc('margin-left', 'calc(-1 * 8px)'), '-8px');
  assert.equal(foldPxCalc('margin-left', 'calc(10px / 4 + 2px)'), '4.5px');
  assert.equal(foldPxCalc('margin-left', 'calc((4px + 2px) * 2 - 1px)'), '11px');
  assert.equal(foldPxCalc('margin', 'calc(8px * -1) 0 calc(2px * 3)'), '-8px 0 6px');
  assert.equal(foldPxCalc('transform', 'translateX(calc(10px * -1))'), 'translateX(-10px)');
  assert.equal(foldPxCalc('margin-left', 'calc(calc(2px * 2) * 2)'), '8px');
});

test('foldPxCalc clamps where the property takes no negative length', () => {
  for (const property of ['padding-left', 'padding', 'gap', 'row-gap', 'border-left-width', 'outline-width', 'scroll-padding-top']) assert.equal(foldPxCalc(property, 'calc(8px * -1)'), '0px', property);
  for (const property of ['margin-top', 'left', 'top', 'letter-spacing', 'text-indent', 'scroll-margin-top', 'outline-offset']) assert.equal(foldPxCalc(property, 'calc(8px * -1)'), '-8px', property);
});

test('foldPxCalc leaves what it cannot fold exactly', () => {
  for (const value of ['calc(100% - 8px)', 'calc(1vw * 2)', 'calc(8px * 2px)', 'calc(8px + 2)', 'calc(10px / 3)', 'calc(8px / 0)', 'min(8px, 2px)', 'calc(var(--x) * 2)', 'calc(2em * 2)']) assert.equal(foldPxCalc('margin-left', value), value, value);
  // A number-only calc is not a length (line-height: calc(2 * 1) is a number).
  assert.equal(foldPxCalc('line-height', 'calc(2 * 1)'), 'calc(2 * 1)');
});

test('a margin, a padding, an inset and a translation with calc(px * n) are decided', () => {
  const run = css => analyzeHTML('<main><div class="p"><div class="a"></div></div></main>', {name: 'C', accessibility: true,
    css: `main{display:block}.p{display:block;position:relative;width:200px;height:100px;overflow:hidden}.a{display:block;width:50px;height:20px;${css}}`, viewport: {min: 400, max: 400, height: {min: 300, max: 300}}});
  for (const css of ['margin-left:calc(10px * 2)', 'padding-left:calc(4px * -1)', 'position:absolute;left:calc(10px * 2);top:calc(5px * -1)', 'transform:translateX(calc(10px * -1))', 'gap:calc(4px * 2)']) {
    const r = run(css);
    assert.ok(!r.diagnostics.some(d => d.severity === 'unknown' && /calc/.test(d.message)), `${css}: ${r.diagnostics.filter(d => d.severity === 'unknown').map(d => d.message)}`);
  }
  // The folded value is the one used: 60px of margin pushes a 150px box out of the 200px clipping box.
  assert.equal(run('width:150px;margin-left:calc(30px * 2)').status, 'violated');
  assert.equal(run('width:150px;margin-left:calc(25px * 2)').status, 'verified');
});
