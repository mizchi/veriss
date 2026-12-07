import test from 'node:test';
import assert from 'node:assert/strict';
import {analyzeVue} from '../src/index.mjs';

// items: <min>..<max> on the element around a v-for element: every count in the range is checked (svelte-adapter's
// authored-items.test.mjs has the same cases).
const pageCSS = '*{box-sizing:border-box;margin:0}html,body{display:grid;grid-template-columns:minmax(0,1fr)}';
const viewport = {min: 320, max: 800, height: {min: 600, max: 900}};
const row = (attribute = '', inner = '<i v-for="item in items" :key="item" class="i"></i>') => `<script setup lang="ts">defineProps<{ items: string[] }>();</script>
<template><div class="row"${attribute}>${inner}</div></template>
<style scoped>
.row { display: flex; width: 200px; height: 20px; overflow: hidden; }
.i { display: block; flex: none; width: 60px; height: 20px; }
</style>`;

test('items: 0..4 on the element around v-for checks every count, so the fourth item that overflows is found', () => {
  const r = analyzeVue(row(' data-veriss="items: 0..4"'), {pageCSS, viewport});
  assert.equal(r.status, 'violated', JSON.stringify(r.unknowns));
  assert.deepEqual([...new Set(r.states.map(s => Object.entries(s.choices).find(([k]) => k.startsWith('#for'))?.[1]))].sort(), [0, 1, 2, 3, 4]);
  assert.notEqual(analyzeVue(row(), {pageCSS, viewport}).status, 'violated');
  assert.equal(analyzeVue(row(' data-veriss="items: 1..3"'), {pageCSS, viewport}).status, 'verified');
});

test('items on an element whose content is not one v-for element is a syntax error', () => {
  const r = analyzeVue(row(' data-veriss="items: 0..4"', '<span>a</span>'), {pageCSS, viewport});
  assert.equal(r.status, 'violated');
  assert.ok(r.findings.some(f => f.code === 'E_CONTRACT_SYNTAX' && /v-for/.test(f.message)), JSON.stringify(r.findings.map(f => f.message)));
});
