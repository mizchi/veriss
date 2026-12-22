// Vue's scoped styles as the adapter models them, checked against Vue's own compiler (compileStyle): a scoped rule
// carries the component's attribute on its subject only, :deep() moves it to the compound before, and a child
// component's root element carries the parent's attribute too, so a parent's rule for the class written on a child's
// tag styles that child's root.
import test from 'node:test';
import assert from 'node:assert/strict';
import {compileStyle} from 'vue/compiler-sfc';
import {lint} from 'veriss-adapter-core';
import {analyzeVue, unscopeVueCSS} from '../src/index.mjs';

const pageCSS = '*{box-sizing:border-box;margin:0}';
const viewport = {min: 320, max: 800, height: {min: 600, max: 900}};
const run = source => lint(analyzeVue(source, {pageCSS, viewport, selectors: true, sourceLines: true}), {file: 'C.vue', source});
const scoped = css => compileStyle({source: css, filename: 'C.vue', id: 'data-v-1', scoped: true}).code.replace(/\s+/g, ' ').trim();

test("Vue's compiler: the scope attribute is on the subject; :deep() puts it on the compound before", () => {
  assert.equal(scoped('.card { padding: 16px; }'), '.card[data-v-1] { padding: 16px; }');
  assert.equal(scoped('.list :deep(.title) { color: red; }'), '.list[data-v-1] .title { color: red; }');
});

test("unscoped CSS is Vue's compiled selector without the scope attribute: :global(x) with anything around it is x", () => {
  const unscoped = css => scoped(css).replace(/\[data-v-1(?:-s)?\]/g, '').replace(/\s*,\s*/g, ',');
  for (const css of [':global(.theme-dark) .panel { color: red; }', '.a :global(.b) .c { color: red; }', ':global(.theme-dark .panel) { color: red; }',
    '.list :deep(.title) { color: red; }', '.a :slotted(.b) { color: red; }', '.x, :global(.y) .z { color: red; }',
    // Inside a pseudo-class's list, :global(x) is unwrapped in place; a comment is not part of the selector.
    ':is(:global(.a), .b) { color: red; }', '/* use :global(.theme) */ .panel { color: red; }'])
    assert.equal(unscopeVueCSS(css).replace(/\s+/g, ' ').replace(/\s*,\s*/g, ',').trim(), unscoped(css), css);
  // Line breaks are kept, so findings keep their lines.
  assert.equal(unscopeVueCSS('.a\n  :global(.b) .c { color: red; }\n.d { color: red; }').split('\n').length, 3);
  assert.equal(unscopeVueCSS(':global(.a\n.b) { color: red; }\n.c { color: blue; }'), '.a\n.b { color: red; }\n.c { color: blue; }');
});

test('a scope finding is on the line of its rule, not the first line that mentions the class', () => {
  const source = `<template>
  <ul class="list" role="list"><li class="title">Hi</li></ul>
</template>
<style scoped>
.list { display: grid; grid-template-columns: minmax(0, 1fr); padding: 0; list-style: none; }
.list :deep(.title) { color: #222; }
:global(.title) { font-size: 18px; }
</style>
<style>
.title { margin: 0; }
</style>
`;
  const lines = Object.fromEntries(run(source).filter(m => m.code.startsWith('E_SCOPE')).map(m => [`${m.code} ${m.message.split(' uses')[0].split(' applies')[0]}`, m.line]));
  assert.deepEqual(lines, {'E_SCOPE_ESCAPE .list :deep(.title)': 6, 'E_SCOPE_ESCAPE :global(.title)': 7, 'E_SCOPE_GLOBAL .title': 10});
});

test('a rule right after the opening <style> tag: its finding is on that line, not on the template', () => {
  const source = `<template>
  <div class="wrap"><p class="title">Hi</p></div>
</template>
<style scoped>:global(.title) { font-size: 18px; }
.wrap { display: grid; grid-template-columns: minmax(0, 1fr); }
</style>
`;
  const escape = run(source).find(m => m.code === 'E_SCOPE_ESCAPE');
  assert.equal(escape?.line, 4, JSON.stringify(escape));
});

test("a parent's scoped rule for the class on a child component's tag may style the child's root: not unmatched", () => {
  const source = `<script setup>
import BookCard from './BookCard.vue';
</script>
<template>
  <ul class="list" role="list">
    <li class="item"><BookCard class="card" /></li>
  </ul>
</template>
<style scoped>
.list { display: grid; grid-template-columns: minmax(0, 1fr); padding: 0; list-style: none; }
.card { padding: 16px; }
.item > .card { border: 1px solid #767676; }
.crad { color: #222; }
</style>
`;
  const unmatched = run(source).filter(m => m.code === 'W_CSS_SELECTOR_UNMATCHED').map(m => m.message.split(' ')[0]);
  assert.deepEqual(unmatched, ['.crad']);
});

test("a class on a child's tag keeps its identity: one with other characters is not read as another class", () => {
  const source = `<template>
  <div class="wrap"><BookCard class="card$large md:flex" /></div>
</template>
<style scoped>
.wrap { display: grid; grid-template-columns: minmax(0, 1fr); }
.cardlarge { padding: 16px; }
.card\\$large { padding: 16px; }
.md\\:flex { display: flex; }
</style>
`;
  const unmatched = run(source).filter(m => m.code === 'W_CSS_SELECTOR_UNMATCHED').map(m => m.message.split(' ')[0]);
  assert.deepEqual(unmatched, ['.cardlarge']);
});

test("more classes on a child's tag than a boundary holds: a named Unknown, and the state is still analysed", () => {
  const many = Array.from({length: 70}, (_, i) => `c${i}`).join(' ');
  const source = `<template>
  <div class="wrap"><BookCard class="${many}" /></div>
</template>
<style scoped>
.wrap { display: grid; grid-template-columns: minmax(0, 1fr); }
</style>
`;
  const out = run(source);
  assert.ok(!out.some(m => m.code === 'W_LINT_ANALYSIS_FAILED'), JSON.stringify(out.map(m => m.message)));
  assert.ok(out.some(m => m.code === 'U_VUE_ROOT_CLASSES' && /<BookCard>/.test(m.message)), JSON.stringify(out.map(m => m.code)));
});

test('a <style lang="scss"> is not compiled: an Unknown that names the language, beside the CSS it can read', () => {
  const source = `<template><div class="wrap"><p class="text">Hi</p></div></template>
<style scoped lang="scss">
$gap: 4px;
.wrap { display: grid; grid-template-columns: minmax(0, 1fr); gap: $gap; }
</style>
`;
  const out = run(source);
  assert.ok(out.some(m => m.code === 'U_VUE_STYLE_LANG' && /lang="scss"/.test(m.message)), JSON.stringify(out));
  assert.ok(!out.some(m => /is not iterable/.test(m.message)), JSON.stringify(out.map(m => m.message)));
});

// Vue scopes a rule by adding [data-v-<id>] to it, so .box in <style scoped> is .box[data-v-…] (0,2,0): it outranks a
// page rule div.box (0,1,1) wherever either is in the cascade. A component checked alone keeps that weight.
test('a scoped rule weighs as Vue compiles it, with its attribute, against the page\'s rules', () => {
  const alone = (pageRule, scopedRule) => analyzeVue(`<template><div class="box">x</div></template>\n<style scoped>\n${scopedRule}\n</style>\n`,
    {pageCSS: `${pageCSS}\n${pageRule}`, viewport: {min: 320, max: 800}, assumeText: true});
  const fits = alone('div.box { width: 2000px; }', '.box { width: 100px; }');
  assert.equal(fits.status, 'verified', JSON.stringify(fits.findings.map(f => f.code)));
  const wide = alone('div.box { width: 100px; }', '.box { width: 2000px; }');
  assert.ok(wide.findings.some(f => f.code === 'E_LAYOUT_ITEM_SIZE'), JSON.stringify(wide.findings.map(f => f.code)));
  // (the control: a page rule that outranks it, .box.box.box (0,3,0), wins)
  const page = alone('.box.box.box { width: 2000px; }', '.box { width: 100px; }');
  assert.ok(page.findings.some(f => f.code === 'E_LAYOUT_ITEM_SIZE'), JSON.stringify(page.findings.map(f => f.code)));
});
