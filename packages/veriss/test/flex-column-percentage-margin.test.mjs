import {test} from 'vite-plus/test';
import assert from 'node:assert/strict';
import {analyzeHTML} from '../src/html.ts';

// Measured in Chromium, Firefox and WebKit (e2e/layout-flex-column-percentage-margin.spec.mjs): a percentage width is
// that part of the flex container, whatever the item's margins.
const run = css => analyzeHTML('<html lang="en"><body><div class="f"><div class="c"></div></div></body></html>', {name: 'P', block: true, viewport: {min: 300, max: 800, height: {min: 600, max: 600}},
  css: `*{margin:0;box-sizing:border-box}.f{display:flex;flex-direction:column;width:200px}.c{height:20px;${css}}`});
const rect = report => { const {rect} = report.sizes.find(s => s.box === '.c' && s.rect); return [Number(rect.inlineStart.constant), Number(rect.inlineSize.constant)]; };

test('a percentage width in a column flex container does not lose the item\'s margins', () => {
  assert.deepEqual(rect(run('width:100%;margin:0 7px')), [7, 200]);
  assert.deepEqual(rect(run('width:50%;margin-left:7px')), [7, 100]);
  assert.deepEqual(rect(run('margin:0 7px')), [7, 186]);
});

test('an item as wide as the container, plus its margins, overflows it', () => {
  assert.notEqual(run('width:100%;margin:0 7px').status, 'verified');
  assert.equal(run('width:50%;margin:0 7px').status, 'verified');
});
