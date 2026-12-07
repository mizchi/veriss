import test from 'node:test';
import assert from 'node:assert/strict';
import {fileURLToPath} from 'node:url';
import {loadTextMetrics} from '../../veriss/src/text-node.mjs';
import {analyzeVue} from '../src/index.mjs';

const fixtures = fileURLToPath(new URL('../../veriss/text-metrics/fixtures/', import.meta.url));
const metrics = await loadTextMetrics({fonts: {NotoJP: {file: fixtures + 'japanese-variable.ttf'}}});
const font = {family: 'NotoJP', size: 16, lineHeight: 24, weight: 400};
const options = metrics.resolveOptions({
  css: '*{margin:0;padding:0;box-sizing:border-box}body{font-family:NotoJP;font-size:16px;line-height:24px}.t{width:48.5px}',
  viewport: {min: 300, max: 300, height: {min: 600, max: 600}}, scrollbars: [{name: 'o', inlineSize: 0, blockSize: 0}],
  boxes: {'.t': {text: {font, content: '日日パン日日'}, wrap: 'normal'}},
});
// The height each state claims for .t (null: none).
const heights = result => result.states.map(state => {
  const row = state.report.sizes.find(s => s.box === '.t' && s.rect);
  return state.report.status === 'verified' && row ? Number(row.rect.blockSize.constant) : null;
});

// Chromium at 48.5px: 日日パン日日 as one text node takes 3 lines (72px); split into text items 2 (48px). Vue renders a
// v-if on a <template> as 日日<!--[-->パン<!--]-->日日, a false v-if as <!---->, and an element beside the text: the
// adapter's markup is not the DOM, so no text in it is taken as one text node.
test('text that Vue may split into text nodes is not claimed at the one-node height', () => {
  for (const source of [
    `<template><p class="t">日日<template v-if="c">パン</template>日日</p></template><script setup>defineProps(['c'])</script>`,
    `<template><p class="t">日日<span v-if="c" class="x"></span>パン日日</p></template><script setup>defineProps(['c'])</script>`,
    `<template><p class="t">日日{{ k }}日日</p></template><script setup>const k = 'パン'</script>`,
  ]) for (const h of heights(analyzeVue(source, {...options, pageCSS: options.css}))) assert.notEqual(h, 72, source);
});
