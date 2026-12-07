import test from 'node:test';
import assert from 'node:assert/strict';
import {fileURLToPath} from 'node:url';
import {compile, preprocess} from 'svelte/compiler';
import {analyzeSvelte, verissPreprocess} from '../src/index.mjs';
import {loadTextMetrics} from '../../veriss/src/text-node.mjs';

const file = fileURLToPath(new URL('../../veriss/text-metrics/fixtures/roboto-variable.ttf', import.meta.url));
const fonts = {Roboto: {file}};
const pageCSS = '*{box-sizing:border-box;margin:0}html,body{display:grid;grid-template-columns:minmax(0,1fr)}';
const viewport = {min: 320, max: 800, height: {min: 600, max: 900}};
const component = n => `<script>let { name, open = false } = $props();</script>
<div class="c">{#if open}<span class="name">{name}</span>{/if}</div>
<style>
  .c { display: grid; grid-template-columns: 120px; }
  .name { display: block; font-family: Roboto; font-size: 16px; line-height: 24px; font-weight: 400; color: #000; }
  @veriss .name { max-length: ${n}; chars: "abcdefghijklmnopqrstuvwxyz"; lines: 1 }
</style>`;
const codes = r => [...new Set(r.findings.map(f => f.code))];

test('@veriss in a component <style> constrains its elements; a rule matched in one state is not unmatched', async () => {
  const textMetrics = await loadTextMetrics({fonts});
  const run = n => analyzeSvelte(component(n), {pageCSS, viewport, assumeText: true, textMetrics, fonts});
  const fits = run(8), overflows = run(30);
  assert.equal(fits.status, 'verified', JSON.stringify(fits.findings.map(f => f.message)));
  assert.ok(!codes(fits).includes('W_CONTRACT_UNMATCHED'), 'the element exists when open');
  assert.ok(codes(overflows).includes('E_LAYOUT_CONTENT'));
});

test('verissPreprocess removes the @veriss rules from the built CSS and leaves the rest', async () => {
  const {code} = await preprocess(component(8), [verissPreprocess()], {filename: 'C.svelte'});
  const css = compile(code, {filename: 'C.svelte', css: 'external'}).css.code;
  assert.ok(!/@veriss/.test(css) && /grid-template-columns: 120px/.test(css), css);
});
