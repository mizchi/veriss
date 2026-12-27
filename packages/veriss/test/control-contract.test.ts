// #231: a field's default width, measured in a browser, given to the analysis with the style it was measured under
// (contract.control). It is used only where every value that may decide the width is the same.
import {test} from 'vite-plus/test';
import assert from 'node:assert/strict';
import {analyzeHTML} from '../src/html.ts';

const field = {input: '<input class="i" type="text">', textarea: '<textarea class="i"></textarea>', range: '<input class="i" type="range">'};
const own = 'font:16px/20px Arial;padding:4px;border:1px solid;';
const run = (css, {layout = 'display:flex', width = 200, tag = 'input', viewport = {min: 320, max: 1200}, ...options} = {}) => analyzeHTML(`<html lang="en"><body><div class="w">${field[tag]}</div></body></html>`, {name: 'P', css: `*{box-sizing:border-box;margin:0}.w{width:${width}px;${layout}}.i{${own}}${css}`, viewport, ...options});
const path = 'P/0/0/0';
const styleOf = (css, more) => run(css, {...more, viewport: {min: 1200, max: 1200}, reportControlStyles: true}).controlStyles.find(c => c.path === path);
const given = (css, more = {}, inlineSize = 170) => run(css, {...more, boxesByPath: {[path]: {control: {inlineSize, style: styleOf(css, more).style}}}});

test('the Unknown names the contract, and the measured width decides the row', () => {
  for (const tag of ['input', 'range']) {
    const first = run('', {tag});
    assert.deepEqual(first.diagnostics.flatMap(d => d.needs ?? []).map(n => [n.path, n.contract])[0], [path, 'control'], tag);
    assert.equal(given('', {tag}).status, 'verified', JSON.stringify(given('', {tag}).diagnostics));
    const over = given('', {tag, width: 160});
    assert.equal(over.status, 'violated', tag);
    assert.equal(over.diagnostics.find(d => d.code === 'E_LAYOUT_TRACKS').witness.required, 170);
  }
  assert.equal(given('.i{display:block}', {layout: ''}).status, 'verified');
  assert.equal(given('.i{display:block}', {layout: '', width: 160}).status, 'violated');
});

test('where a value that may decide the width differs, the width is not used', () => {
  for (const d of ['font-size:20px', 'font-family:monospace', 'font-weight:700', 'letter-spacing:1px', 'padding-left:20px', 'border-width:5px', 'background:#eee', 'background-image:linear-gradient(red,red)', 'direction:rtl', 'font-stretch:50%', 'appearance:none', 'font-synthesis:none', 'scrollbar-width:none', 'box-sizing:content-box', 'border-color:red', 'aspect-ratio:2'])
    assert.equal(given(`@media(max-width:600px){.i{${d}}}`).status, 'unknown', d);
  // (Only WebKit takes overflow on an input.)
  assert.equal(given('@media(max-width:600px){.i{overflow:hidden}}', {ua: 'webkit-macos'}).status, 'unknown');
  assert.equal(given('@media(max-width:600px){.i{overflow:hidden}}', {ua: 'firefox'}).status, 'verified');
  for (const d of ['margin-left:4px', 'color:red', 'line-height:30px', 'opacity:.5'])
    assert.equal(given(`@media(max-width:600px){.i{${d}}}`).status, 'verified', d);
});

test('a relative value names no size: it is not taken for the same one', () => {
  assert.equal(styleOf('.i{font-size:1.25em}').style['font-size'], '1.25em');
  assert.equal(given('.i{font-size:1.25em}').status, 'unknown');
});

test('a width the CSS sets, or a layout that stretches the field, does not take the measured one', () => {
  assert.equal(given('.i{width:190px}', {width: 180}).status, run('.i{width:190px}', {width: 180}).status);
  for (const layout of ['display:grid', 'display:grid;grid-template-columns:1fr', 'display:flex;flex-direction:column']) for (const width of [160, 200])
    assert.equal(given('', {layout, width}).status, run('', {layout, width}).status, `${layout} ${width}`);
  assert.equal(given('.i{max-width:100px}', {width: 120}).status, 'unknown');
});

test('a content-box field takes its border box as measured', () => {
  assert.equal(given('.i{box-sizing:content-box}', {width: 171}).status, 'verified');
  const over = given('.i{box-sizing:content-box}', {width: 169});
  assert.equal(over.diagnostics.find(d => d.code === 'E_LAYOUT_TRACKS')?.witness.required, 170, JSON.stringify(over.diagnostics));
});

test('a textarea, a scroll container in some browsers only, is not held at its width where it would shrink', () => {
  assert.equal(given('', {tag: 'textarea', width: 160}).status, 'unknown');
  assert.equal(given('.i{flex:none}', {tag: 'textarea', width: 160}).status, 'violated');
  assert.equal(given('.i{flex:none}', {tag: 'textarea', width: 180}).status, 'verified');
});

test('an invalid control contract is an error', () => {
  for (const control of [{}, {inlineSize: 10}, {inlineSize: -1, style: {}}, {inlineSize: 1, style: {a: 1}}, {inlineSize: 1, style: {}, more: 1}])
    assert.throws(() => run('', {boxesByPath: {[path]: {control}}}), /control/, JSON.stringify(control));
});

test('a declaration the analysis otherwise drops, but which may decide the width, tells the styles apart', () => {
  const media = (d: string, on = '.i') => `@media(min-width:900px){${on}{${d}}}`;
  for (const d of ['border-radius:4px', 'border-style:dashed', 'border-image:none', 'background-clip:padding-box', 'background-size:2px', 'font-optical-sizing:none'])
    assert.equal(given(media(d)).status, 'unknown', d);
  assert.equal(given(media('font-optical-sizing:none', '.w')).status, 'unknown', 'inherited');
  // The font shorthand resets it.
  assert.equal(given(`.i{font-optical-sizing:none}${media('font:16px/20px Arial')}`).status, 'unknown');
  assert.equal(given(media('font:16px/20px Arial')).status, 'verified');
  assert.equal(given('.i{font-optical-sizing:var(--o)}').status, 'unknown', 'a variable');
  // The same at every width, or on a box that does not pass it on.
  for (const css of ['.i{border-radius:4px;border-style:dashed;font-optical-sizing:none}', media('border-radius:4px', '.w'), media('accent-color:red')])
    assert.equal(given(css).status, 'verified', css);
});

test('a field with a percentage flex-basis (flex: 1 is 0%) takes the width the row gives it', () => {
  const row = (css: string, width: number, more = {}) => run(`.i{${css}}`, {width, ...more});
  assert.equal(row('flex:1;min-width:0', 60).status, 'verified');
  assert.equal(row('flex:1;min-width:80px', 200).status, 'verified');
  assert.equal(row('flex:1;min-width:80px', 60).diagnostics.find((d: any) => d.code === 'E_LAYOUT_TRACKS').witness.required, 80);
  assert.equal(row('flex:0 0 150%;min-width:0', 200).status, 'violated');
  // Without a min-width it cannot shrink below its default width, which is measured.
  assert.equal(row('flex:1', 200).status, 'unknown');
  for (const flex of ['1', '1 1 auto', '1 1 0px']) {
    assert.equal(given(`.i{flex:${flex}}`).status, 'verified', flex);
    assert.equal(given(`.i{flex:${flex}}`, {width: 160}).diagnostics.find((d: any) => d.code === 'E_LAYOUT_TRACKS').witness.required, 170, flex);
  }
});
