// Vue's scoped styles as the adapter models them, checked against Vue's own compiler (compileStyle): a scoped rule
// carries the component's attribute on its subject only, :deep() moves it to the compound before, and a child
// component's root element carries the parent's attribute too, so a parent's rule for the class written on a child's
// tag styles that child's root.
import test from 'node:test';
import assert from 'node:assert/strict';
import {compileStyle} from 'vue/compiler-sfc';
import {lint} from 'veriss-adapter-core';
import {analyzeVue} from '../src/index.mjs';

const pageCSS = '*{box-sizing:border-box;margin:0}';
const viewport = {min: 320, max: 800, height: {min: 600, max: 900}};
const run = source => lint(analyzeVue(source, {pageCSS, viewport, selectors: true, sourceLines: true}), {file: 'C.vue', source});
const scoped = css => compileStyle({source: css, filename: 'C.vue', id: 'data-v-1', scoped: true}).code.replace(/\s+/g, ' ').trim();

test("Vue's compiler: the scope attribute is on the subject; :deep() puts it on the compound before", () => {
  assert.equal(scoped('.card { padding: 16px; }'), '.card[data-v-1] { padding: 16px; }');
  assert.equal(scoped('.list :deep(.title) { color: red; }'), '.list[data-v-1] .title { color: red; }');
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
