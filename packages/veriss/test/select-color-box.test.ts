// #317: a drop-down <select> and an <input type="color"> with a definite width are boxes of that width. Their UA box
// is border-box in Chromium, Firefox and WebKit, and what is inside does not change it (measured).
import {test} from 'vite-plus/test';
import assert from 'node:assert/strict';
import {analyzeHTML} from '../src/html.ts';
import {analyzeLayout} from '../src/index.ts';

const fields: Record<string, string> = {select: '<select class="i"><option>Solid</option><option>A much longer option</option></select>', group: '<select class="i"><optgroup label="Lines"><option>Solid</option></optgroup><hr><option>None</option></select>', empty: '<select class="i"></select>', color: '<input class="i" type="color">'};
const run = (field: string, css: string, {width = 80, layout = 'display:flex', ...more}: any = {}): any => analyzeHTML(`<html lang="en"><body><div class="w">${field}</div></body></html>`, {name: 'P', css: `*{margin:0}.w{width:${width}px;${layout}}.i{padding:2px;border:1px solid;${css}}`, viewport: {min: 320, max: 1280}, ...more});
const required = (r: any) => r.diagnostics.find((d: any) => d.code === 'E_LAYOUT_TRACKS')?.witness.required;

for (const [name, field] of Object.entries(fields)) {
  test(`${name}: a px width is the width of its box`, () => {
    for (const ua of [undefined, 'firefox', 'webkit-macos', 'chromium']) {
      const more = ua ? {ua} : {};
      assert.equal(run(field, 'flex:none;width:80px', more).status, 'verified', ua);
      assert.equal(required(run(field, 'flex:none;width:90px', more)), 90, ua);
    }
    assert.equal(run(field, 'display:block;width:90px', {layout: '', width: 90}).status, 'verified');
    assert.equal(run(field, 'display:block;width:90px', {layout: ''}).status, 'violated');
    assert.equal(run(field, 'display:block;width:100%', {layout: ''}).status, 'verified');
  });
  test(`${name}: in a flex row and a grid it takes the width it is given`, () => {
    assert.equal(run(field, 'flex:1;min-width:0').status, 'verified');
    assert.equal(required(run(field, 'flex:1;min-width:90px')), 90);
    // Firefox does not make a colour input narrower than its default 64px in a grid.
    assert.equal(run(field, 'min-width:0', {layout: 'display:grid;grid-template-columns:minmax(0,1fr)'}).status, name === 'color' ? 'unknown' : 'verified');
  });
  test(`${name}: a width from its content is not known`, () => {
    for (const css of ['flex:none', 'flex:1', 'flex:0 1 auto;width:90px']) assert.equal(run(field, css).status, 'unknown', css);
  });
}

test('a list box, a customizable select and a content-box select stay Unknown', () => {
  assert.equal(run('<select class="i" multiple><option>Solid</option></select>', 'flex:none;width:80px').status, 'unknown');
  assert.equal(run('<select class="i" size="3"><option>Solid</option></select>', 'flex:none;width:80px').status, 'unknown');
  assert.equal(run(fields.select, 'flex:none;width:80px;appearance:base-select').status, 'unknown');
  assert.equal(run(fields.select, 'flex:none;width:40px;box-sizing:content-box').status, 'unknown');
});

test("a select's UA padding and border are known with a ua profile, a colour input's are to be set", () => {
  const html = (field: string, more: any) => analyzeHTML(`<html lang="en"><body><div class="w">${field}</div></body></html>`, {name: 'P', css: '*{margin:0}.w{width:80px;display:flex}.i{flex:none;width:90px}', viewport: {min: 320, max: 1280}, ...more}) as any;
  assert.equal(required(html(fields.select, {ua: 'firefox'})), 90);
  assert.match(html(fields.select, {}).diagnostics[0].message, /padding|: ua/);
  assert.match(html(fields.color, {ua: 'firefox'}).diagnostics[0].message, /padding|: ua/);
});

test('its height: a set height is the height of its box, an automatic one is not known', () => {
  const block = (field: string, css: string, height: number, more = {}) => run(field, `flex:none;width:60px;${css}`, {layout: `display:flex;height:${height}px`, block: true, viewport: {min: 320, max: 1280, height: {min: 600, max: 600}}, ...more});
  for (const field of [fields.select, fields.color]) {
    assert.equal(block(field, 'height:28px', 28).status, 'verified');
    assert.equal(block(field, 'height:28px', 20).status, 'violated');
    assert.equal(block(field, '', 28).status, 'unknown');
    // WebKit gives it a minimum height of its own (18px, 15px) with some of its looks, in place of the author's.
    for (const css of ['height:12px', 'height:20px;min-height:24px', 'height:20px;max-height:10px', 'height:100%']) {
      assert.equal(block(field, css, 28, {ua: 'webkit-macos'}).status, 'unknown', css);
      assert.equal(block(field, css, 28, {ua: 'firefox'}).status, css.includes('max-height') ? 'unknown' : 'verified', css);
    }
  }
});

test('WebKit takes no padding on a select with an author border or background', () => {
  const at = (css: string, ua: string) => run(fields.select, `display:block;width:20px;padding:0 14px;box-sizing:border-box;${css}`, {layout: '', ua}).status;
  assert.equal(at('', 'webkit-macos'), 'verified');
  assert.equal(at('appearance:none', 'webkit-macos'), 'violated');
  assert.equal(at('', 'firefox'), 'violated');
  const bare = (css: string) => (analyzeHTML(`<html lang="en"><body>${fields.select}</body></html>`, {name: 'P', css: `body{margin:0}.i{display:block;margin:0;width:20px;padding:0 14px;${css}}`, viewport: {min: 320, max: 1280}, ua: 'webkit-macos'} as any) as any).status;
  assert.equal(bare(''), 'violated');
});

test('an option outside a select is not a box that is known, and a size given in a tree makes a list box', () => {
  for (const field of ['<option class="i">Solid</option>', '<optgroup class="i"></optgroup>', '<div class="i"><option></option></div>'])
    assert.equal(run(field, 'flex:none;width:20px').status, 'unknown', field);
  const tree = (attributes: any) => analyzeLayout({tag: 'div', children: [{tag: 'select', classes: ['i'], attributes, children: [{tag: 'option', attributes: {}, children: []}]}]} as any, {name: 'P', css: '.i{display:block;width:20px;margin:0;padding:0;border:0}', viewport: {min: 320, max: 1280}} as any).status;
  assert.equal(tree({}), 'verified');
  for (const attributes of [{size: '3'}, {multiple: ''}]) assert.equal(tree(attributes), 'unknown', JSON.stringify(attributes));
});

test('a look declaration that may be invalid does not take a select\'s padding away in WebKit', () => {
  const at = (css: string) => (analyzeHTML(`<html lang="en"><body>${fields.select}</body></html>`, {name: 'P', css: `body{margin:0}.i{display:block;margin:0;padding:0 14px;${css}}`, viewport: {min: 320, max: 1280}, ua: 'webkit-macos'} as any) as any).status;
  for (const look of ['border-radius:foo', 'border-radius:-4px', 'border-style:foo', 'border-color:foo', 'border:foo', 'border:1px solid foo', 'background:foo bar', 'background-color:nope', 'background-clip:foo', 'border-radius:revert', 'border-radius:4px']) {
    assert.equal(at(`width:20px;${look}`), 'unknown', look);
    assert.equal(at(`width:90px;${look}`), 'verified', look);
    assert.equal(at(`width:90px;max-width:20px;${look}`), 'unknown', look);
  }
  // A look that is known to hold.
  for (const look of ['border:1px solid red', 'border-top:1px solid', 'background:#eee', 'background-color:red', 'border-color:red']) assert.equal(at(`width:20px;${look}`), 'verified', look);
});
