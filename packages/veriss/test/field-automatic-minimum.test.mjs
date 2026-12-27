// A field's min-width is auto in the browsers' UA styles, so in a flex row or an auto-minimum grid column it does not
// shrink below its default width (its size or cols attribute in its font), which is not known here.
import {test} from 'vite-plus/test';
import assert from 'node:assert/strict';
import {analyzeHTML} from '../src/html.ts';

const fields = {text: '<input class="i" type="text">', number: '<input class="i" type="number">', textarea: '<textarea class="i"></textarea>', range: '<input class="i" type="range">'};
const run = (field, layout, css) => analyzeHTML(`<html lang="en"><body><div class="w">${field}</div></body></html>`, {name: 'P', css: `*{box-sizing:border-box;margin:0}.w{width:60px;${layout}}.i{font:16px/20px Arial;padding:4px;border:1px solid;${css}}`, viewport: {min: 320, max: 1280}});

for (const [name, field] of Object.entries(fields)) {
  test(`${name}: its default width may be its minimum, so a narrow row or column is not verified`, () => {
    for (const [layout, css] of [['display:flex', 'flex-basis:150px'], ['display:flex', 'flex:1 1 0px'], ['display:grid', ''], ['display:grid;grid-template-columns:1fr', ''], ['display:grid;grid-template-columns:auto', '']])
      assert.equal(run(field, layout, css).status, 'unknown', `${layout} ${css}`);
  });
  test(`${name}: min-width: 0 lets it shrink, and the Unknown says so`, () => {
    for (const [layout, css] of [['display:flex', 'flex-basis:150px'], ['display:flex', 'flex:1 1 0px'], ['display:grid', ''], ['display:grid;grid-template-columns:1fr', '']])
      assert.equal(run(field, layout, `${css};min-width:0`).status, 'verified', `${layout} ${css}`);
    assert.equal(run(field, 'display:grid;grid-template-columns:minmax(0,1fr)', '').status, 'verified');
    assert.match(run(field, 'display:grid', '').diagnostics[0].message, /min-width: 0/);
    assert.match(run(field, 'display:flex', 'flex:0 0 240px').diagnostics[0].message, /flex-basis with min-width: 0/);
  });
}

test('overflow does not let a field shrink: Chromium and Firefox do not take it on an input, nor Chromium on a select', () => {
  const at = (field, css, more = {}) => analyzeHTML(`<html lang="en"><body><div class="w">${field}</div></body></html>`, {name: 'P', css: `*{box-sizing:border-box;margin:0}.w{width:20px;display:grid}.i{font:16px/20px Arial;padding:3px;border:1px solid;${css}}`, viewport: {min: 320, max: 1280}, ...more}).status;
  for (const field of [fields.text, fields.number, '<input class="i" type="date">', '<select class="i"><option>Solid line</option></select>']) {
    for (const overflow of ['hidden', 'auto', 'clip']) for (const ua of [{}, {ua: 'chromium'}, {ua: 'firefox'}]) assert.equal(at(field, `overflow:${overflow}`, ua), 'unknown', `${field} ${overflow}`);
    assert.equal(at(field, 'overflow:hidden;min-width:0'), 'verified');
    assert.equal(at(field, 'overflow:hidden', {ua: 'webkit-macos'}), 'verified');
  }
  assert.equal(at(fields.textarea, 'overflow:hidden'), 'verified');
});

test('overflow on an input out of flow is left as written: the warning about its containing block stays', () => {
  const codes = (type, css) => analyzeHTML(`<html lang="en"><body><div class="w"><input class="i" type="${type}" aria-label="File"></div></body></html>`, {name: 'P', css: `body{margin:0}.w{display:grid;grid-template-columns:minmax(0,1fr);padding:16px}.i{appearance:none;display:block;box-sizing:border-box;margin:0;padding:0;border-width:0;position:absolute;width:1px;height:1px;overflow:hidden;${css}}`, block: true, viewport: {min: 320, max: 1280, height: {min: 480, max: 900}}}).layoutWarnings?.map(w => w.code) ?? [];
  for (const [type, css] of [['text', ''], ['text', 'min-width:0;min-height:0'], ['file', 'min-width:0;min-height:0']]) assert.ok(codes(type, css).includes('W_LAYOUT_ABSOLUTE_PAGE'), `${type} ${css}: ${codes(type, css)}`);
});
