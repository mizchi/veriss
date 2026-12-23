// calc() of px lengths and numbers (#60): calc(8px * -1), calc(10px / 4 + 2px). The value is a px constant, as the
// browsers compute it; a property that takes no negative length clamps it to 0 (CSS Values 4 §10.12). The e2e
// (layout-calc-px.spec.mjs) checks foldPxCalc against getComputedStyle in each browser.
import {test} from 'vite-plus/test';
import assert from 'node:assert/strict';
import {foldPxCalc} from '../src/layout/calc-px.ts';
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

test('a negative calc() keeps its sign inside a math function: only the outermost result is clamped', () => {
  assert.equal(foldPxCalc('width', 'calc(100% + calc(8px * -1))'), 'calc(100% + -8px)');
  assert.equal(foldPxCalc('width', 'calc(100% + (1px * calc(8px * -1)))'), 'calc(100% + (1px * -8px))');
  assert.equal(foldPxCalc('padding-left', 'max(calc(8px * -1), 1vw)'), 'max(-8px, 1vw)');
  assert.equal(foldPxCalc('grid-template-columns', 'minmax(calc(8px * -1), 1fr) repeat(2, calc(8px * -1)) fit-content(calc(8px * -1))'), 'minmax(0px, 1fr) repeat(2, 0px) fit-content(0px)');
  // The page of the bug: 100% + -8px was verified as 100%.
  const r = analyzeHTML('<main><div class="a"></div></main>', {name: 'C', css: '*{margin:0}main{display:block}.a{height:20px;width:calc(100% + calc(8px * -1))}', viewport: {min: 400, max: 800, height: {min: 300, max: 300}}});
  assert.equal(r.status, 'verified');
  assert.deepEqual(r.sizes.filter(s => s.box === '.a').map(s => [s.inlineSize.coefficient, s.inlineSize.constant]), [['1', '-8']]);
});

test('a negative calc() is left as written where the place takes no negative length and is not one of the known ones', () => {
  for (const [property, value] of [['box-shadow', '1px 1px calc(8px * -1) red'], ['filter', 'blur(calc(8px * -1))'], ['transform', 'perspective(calc(8px * -1))'], ['clip-path', 'circle(calc(8px * -1))'], ['clip-path', 'inset(1px round calc(8px * -1))'], ['background', 'red 1px 1px / calc(8px * -1)'], ['left', 'var(--x, calc(8px * -1))']])
    assert.equal(foldPxCalc(property, value), value);
  // A positive one is folded anywhere.
  assert.equal(foldPxCalc('filter', 'blur(calc(8px * 2))'), 'blur(16px)');
});

test('an operator without its spaces is not evaluated, wherever it comes from', () => {
  const status = width => analyzeHTML('<main><div class="a"></div></main>', {name: 'C', css: `*{margin:0}main{display:block}.a{height:20px;--x:100% -10px;--y:2px;--z:calc(100%+var(--y));--w:calc(100% -(2px));--v:calc(100% - var(--y));width:${width}}`, viewport: {min: 400, max: 800, height: {min: 300, max: 300}}}).status;
  for (const width of ['var(--z)', 'var(--w)', 'calc(var(--x))', 'calc(100% +var(--y))', 'calc(100% +calc(1px * 2))', 'calc(100% +(2px))', 'calc(100% -(2px))']) assert.equal(status(width), 'unknown', width);
  for (const width of ['var(--v)', 'calc(100% - var(--y))', 'calc(100% + calc(1px * 2) - 9px)', 'calc(100% - (2px))']) assert.notEqual(status(width), 'unknown', width);
});

test('a string and a url are not read', () => {
  for (const value of ['"calc(1px * 2)"', "'calc(1px * 2)'", '"\\"calc(1px * 2)"', 'url(calc(1px*2))']) assert.equal(foldPxCalc('content', value), value);
  assert.equal(foldPxCalc('content', '"a" calc(1px * 2)'), '"a" 2px');
});
