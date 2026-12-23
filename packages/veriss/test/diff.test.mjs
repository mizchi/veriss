import {test} from 'vite-plus/test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {diffLayout} from '../src/diff.mjs';

const read = file => readFileSync(new URL('../../../examples/browser/diff/' + file, import.meta.url), 'utf8');
const html = read('toolbar.html'), before = read('common.css') + read('base.css'), after = read('common.css') + read('head.css');
const options = {before, after, boxes: JSON.parse(read('boxes.json')), targets: ['save'], viewport: {min: 360, max: 450, height: 190}};
const compare = extra => diffLayout(html, {...options, ...extra});

test('finds the entire narrow difference and chooses its first integer witness', () => {
  const diff = compare({});
  assert.equal(diff.status, 'changed');
  assert.deepEqual(diff.changes.map(c => [c.range.minExact,c.range.maxExact,c.range.minInclusive,c.range.maxInclusive,c.fields]), [
    ['400','408',true,false,['inlineStart','blockStart']],
  ]);
  assert.deepEqual(diff.shots, [{width:400,height:190}]);
  assert.equal(diff.changes[0].witness.after.inlineStart,'212');
  assert.equal(diff.after.status,'violated');
  assert.equal(diff.changes[0].witness.shortfalls.after.find(c => c.code === 'E_LAYOUT_TRACKS').shortfall,'8');
  assert.equal(compare({after:before}).status,'equal');
});
test('keeps the equality point of two intersecting affine functions out of the changed range', () => {
  const css = '*{margin:0;padding:0;box-sizing:border-box}html,body,main{display:grid;grid-template-columns:minmax(0,1fr)}#a{height:20px}';
  const diff = diffLayout('<main><div id="a"></div></main>', {...options, boxes:undefined, targets:['a'], before:css+'#a{width:50%}', after:css+'#a{width:200px}'});
  assert.equal(diff.status,'changed');
  assert.deepEqual(diff.changes.map(x=>[x.range.min,x.range.max,x.range.minInclusive,x.range.maxInclusive]), [[360,400,true,false],[400,450,false,true]]);
});
test('compares CSS box presence, empty and fractional domains, and refuses unsupported inputs', () => {
  const diff = compare({after:before+'@media (min-width:400.1px) and (max-width:400.2px){#save{display:none}}'});
  assert.equal(diff.status,'changed');
  assert.deepEqual(diff.changes.map(c=>c.fields),[['presence']]);
  assert.deepEqual(diff.shots,[]);
  assert.equal(compare({before:before+'#save{display:none}',after:after+'#save{display:none}'}).status,'equal');
  assert.equal(compare({targets:['typo']}).status,'unknown');
  assert.equal(compare({after:after+'.toolbar{writing-mode:vertical-rl}'}).status,'unknown');
});
test('classifies candidate fit independently from differences with base', () => {
  const compact = compare({after:after+read('compact.css')});
  assert.equal(compact.after.status,'verified');
  assert.deepEqual(compact.changes.map(c=>[c.range.min,c.range.max,c.fields]),[
    [400,408,['inlineStart','blockStart']], [408,450,['inlineStart']],
  ]);
  assert.deepEqual(compact.shots.map(s=>s.width),[400,408]);
});
test('a hidden ancestor proves absence; missing IDs, duplicate IDs and unmeasured inlines do not', () => {
  assert.deepEqual(compare({after:before+'@media(min-width:408px){.toolbar{display:none}}'}).changes.map(x=>x.fields), [['presence']]);
  const css = '*{margin:0;padding:0;box-sizing:border-box}main{display:grid;grid-template-columns:minmax(0,1fr)}';
  assert.equal(diffLayout('<main><div id="a"></div><div id="a"></div></main>',
    {...options, boxes:{}, targets:['a'], before:css, after:css}).status, 'unknown');
  assert.equal(diffLayout('<main><p>text <span id="a">more</span></p></main>',
    {...options, boxes:{p:{minInlineSize:60,intrinsicBlockSize:24}}, targets:['a'], before:css, after:css}).status, 'unknown');
  assert.equal(compare({viewport:{min:408,max:408,height:140}}).status,'equal');
});
