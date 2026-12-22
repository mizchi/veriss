import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createSSRApp} from 'vue';
import {renderToString} from 'vue/server-renderer';
import {parse} from 'vue/compiler-sfc';
import {expandVue, analyzeVue} from '../src/index.mjs';

const fixture = name => readFileSync(new URL(`../fixtures/${name}`, import.meta.url), 'utf8');
const pageCSS = '*{box-sizing:border-box;margin:0}html,body{display:grid;grid-template-columns:minmax(0,1fr)}';
const viewport = {min: 320, max: 800, height: {min: 600, max: 900}};
// Vue's own server rendering of the template with given data, for fidelity.
const ssr = async (source, data) => renderToString(createSSRApp({template: parse(source).descriptor.template.content, data: () => data}));
// Class order and an empty style attribute (v-show true) do not change what the CSS matches.
const normalize = html => html.replace(/<!--[^]*?-->/g, '').replace(/\s*data-v-[a-z0-9]+(?:="")?/g, '').replace(/ style=""/g, '').replace(/style="display:\s*none;?"/g, 'style="display: none"').replace(/class="([^"]*)"/g, (m, c) => `class="${c.split(/\s+/).filter(Boolean).sort().join(' ')}"`).replace(/>\s+</g, '><').trim();

test('v-if/v-else, :class, v-for and v-show are states; the same condition is one choice', () => {
  const {states, unknowns} = expandVue(fixture('Card.vue'));
  assert.deepEqual(unknowns, []);
  assert.equal(states.length, 2 * 3 * 2);
  for (const s of states) {
    assert.equal(s.html.includes('class="panel active"'), s.choices.open === true);
    assert.equal((s.html.match(/class="item"/g) ?? []).length, s.choices['#for item in items']);
    assert.equal(s.html.includes('style="display: none"'), s.choices.hidden === true);
  }
});

test('each expanded state is the markup Vue server-renders for that data', async () => {
  const source = fixture('Card.vue');
  for (const s of expandVue(source).states) {
    const data = {open: s.choices.open, hidden: s.choices.hidden, items: Array.from({length: s.choices['#for item in items']}, (_, i) => i)};
    assert.equal(normalize(await ssr(source, data)), normalize(s.html), JSON.stringify(data));
  }
});

test('every state is laid out; the violation names its state; unused scoped selectors', () => {
  assert.equal(analyzeVue(fixture('Card.vue'), {pageCSS, viewport}).status, 'verified');
  const wide = analyzeVue(fixture('Wide.vue'), {pageCSS, viewport});
  assert.equal(wide.status, 'violated');
  assert.deepEqual(wide.states.filter(s => s.report.status === 'violated').map(s => s.choices), [{compact: false}]);
  const unused = analyzeVue(fixture('Card.vue'), {pageCSS, viewport, selectors: true}).selectors.warnings.map(w => w.selector).filter(s => !/^(?:html|body|\*)/.test(s)).sort();
  assert.deepEqual(unused, ['.empty.active', '.page > .item']);
});

test('what the template does not say statically is Unknown', () => {
  for (const [template, code] of [
    ['<main class="page"><Child /></main>', 'U_VUE_COMPONENT'],
    ['<main class="page"><div v-html="raw"></div></main>', 'U_VUE_HTML'],
    ['<main :class="kind"></main>', 'U_VUE_DYNAMIC_CLASS'],
    ['<main class="page" :style="{width: w}"></main>', 'U_VUE_DYNAMIC_STYLE'],
    // (a <slot /> with no fallback is where the parent's markup goes: ADR-0031 stage 5; its fallback is not read)
    ['<main class="page"><slot>fallback</slot></main>', 'U_VUE_SLOT'],
  ]) {
    // (scoped: a plain <style> is page-wide CSS, reported as E_SCOPE_GLOBAL; this test is about the template.)
    const report = analyzeVue(`<template>${template}</template><style scoped>.page{display:grid;grid-template-columns:minmax(0,1fr)}</style>`, {pageCSS, viewport});
    assert.equal(report.status, 'unknown', template);
    assert.ok(report.unknowns.some(u => u.code === code), `${template}: ${JSON.stringify(report.unknowns)}`);
  }
  // A ternary of literals and an array of them are choices.
  const {states, unknowns} = expandVue(`<template><main :class="[on ? 'a' : 'b', 'c']" :dir="rtl ? 'rtl' : 'ltr'"></main></template>`);
  assert.deepEqual(unknowns, []);
  assert.deepEqual(states.map(s => s.html).sort(), ['<main class="a c" dir="ltr"></main>', '<main class="a c" dir="rtl"></main>', '<main class="b c" dir="ltr"></main>', '<main class="b c" dir="rtl"></main>']);
});

test('props typed as literal unions (defineProps<…>()): each value is a state, and the markup equals Vue SSR for it', async () => {
  const source = `<template><div class="badge"><span class="label">{{ status }}</span><i v-if="status === 'Active'" class="dot"></i></div></template>
<script setup lang="ts">
type Props = { status: 'Active' | 'Pending review' };
defineProps<Props>();
</script>
<style scoped>.badge { display: block; }</style>`;
  const {states, assumptions} = expandVue(source);
  assert.equal(states.length, 2, JSON.stringify(states));
  for (const state of states) assert.equal(normalize(state.html), normalize(await ssr(source, state.choices)), JSON.stringify(state.choices));
  assert.ok(assumptions.some(a => /literal unions \(status\)/.test(a)));
});

test('props with a literal default (withDefaults, or a runtime default): the default is a state, equal to Vue SSR without the prop', async () => {
  for (const script of [`<script setup lang="ts">\nwithDefaults(defineProps<{ label?: string }>(), { label: 'Save changes' });\n</script>`, `<script setup>\ndefineProps({ label: { type: String, default: 'Save changes' } });\n</script>`]) {
    const source = `<template><button class="b" type="button">{{ label }}</button></template>\n${script}\n<style scoped>.b { display: block; }</style>`;
    const {states} = expandVue(source);
    assert.deepEqual(states.map(s => s.html).sort(), ['<button class="b" type="button">Save changes</button>', '<button class="b" type="button">…</button>']);
    assert.equal(normalize(states.find(s => s.choices['label given'] === false).html), normalize(await ssr(source, {label: 'Save changes'})));
  }
});

test('an SFC that does not parse carries its compile errors (an error in lint), and the recovered template is still analysed', () => {
  const result = analyzeVue('<template>\n  <div><span></div>\n</template>\n');
  assert.equal(result.status, 'violated');
  assert.ok(result.states.length >= 1);
  const [error] = result.compileErrors;
  assert.deepEqual([error.line, error.column], [2, 8]);
  assert.match(error.message, /missing end tag/);
  assert.ok(!result.unknowns.some(u => u.code === 'U_VUE_PARSE'));
  // <script setup> is parsed by the adapter, not by the SFC parser: its syntax error is placed in the file.
  const script = analyzeVue('<script setup lang="ts">\nconst a: number = ;\n</script>\n<template><div>x</div></template>\n');
  assert.deepEqual([script.compileErrors[0].line, script.compileErrors[0].column], [2, 19]);
  assert.equal(analyzeVue('<script setup>\nconst a = 1;\n</script>\n<template><div>{{ a }}</div></template>\n').compileErrors, undefined);
});

test('a static style attribute on an inline element inside text is checked like a class: edges or a display there are Unknown', () => {
  const run = inner => analyzeVue(`<template><p class="t">ab ${inner} ef</p></template>`, {pageCSS, viewport, assumeText: true, css: '.t{width:60px}'});
  const codes = r => r.states.flatMap(s => s.report.diagnostics.filter(d => d.severity === 'unknown').map(d => d.code));
  for (const inner of ['<span style="padding-left:10px">cd</span>', '<a href="/x" style="display:inline-block">cd</a>', '<b style="white-space:nowrap">cd</b>']) {
    const r = run(inner);
    assert.equal(r.status, 'unknown', inner);
    assert.ok(codes(r).includes('U_LAYOUT_INLINE'), `${inner}: ${codes(r)}`);
  }
  assert.equal(run('<span style="color:red">cd</span>').status, 'verified');
  // :style stays the adapter's Unknown (its value is not known statically).
  assert.ok(run('<span :style="{paddingLeft: \'10px\'}">cd</span>').unknowns.some(u => u.code === 'U_VUE_DYNAMIC_STYLE'));
});

test('an img sized only by a value bound at run time is Unknown for E_LAYOUT_IMAGE_SIZE_UNDECLARED, neither verified nor an error', () => {
  const css = '*{margin:0;box-sizing:border-box}.v{display:block;overflow:hidden;width:300px;height:170px}img{display:block}';
  const options = {css, viewport: {min: 800, max: 800, height: {min: 600, max: 600}}, images: {'/a.png': {width: 200, height: 100}}};
  const of = img => analyzeVue(`<template><div class="v">${img}</div></template>`, options);
  for (const img of ['<img src="/a.png" alt="" :width="w" :height="h">', '<img src="/a.png" alt="" :style="{width: w, height: h}">']) {
    const r = of(img);
    assert.equal(r.status, 'unknown', img);
    assert.ok(!r.findings.some(f => f.code === 'E_LAYOUT_IMAGE_SIZE_UNDECLARED'), img);
  }
  assert.equal(of('<img src="/a.png" alt="">').status, 'violated');
});
