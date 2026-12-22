// ADR-0031 stage 5: the .vue components a component imports are summarized, and each tag is checked by its child's
// summary; the default and the named slots are checked at their own widths. A tag something falls through on (a class,
// a style, an attribute that is not a prop) is Unknown. The reference is the expansion (compose: true, ADR-0022): the
// summaries never verify what it does not.
import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {analyzeVue} from '../src/index.mjs';

const pageCSS = '*{margin:0}';
const viewport = {min: 200, max: 1200, height: {min: 480, max: 900}};
const write = files => { const dir = mkdtempSync(join(tmpdir(), 'veriss-vue-summary-')); for (const [name, text] of Object.entries(files)) writeFileSync(join(dir, name), text); return dir; };
const run = (files, opts = {}) => { const dir = write(files), file = join(dir, 'Page.vue'); return analyzeVue(files['Page.vue'], {file, pageCSS, viewport, assumeText: true, ...opts}); };
const codes = r => [...new Set([...r.unknowns.map(u => u.code), ...r.states.flatMap(s => s.report.diagnostics.map(d => d.code))])];
const errorMax = r => r.states.flatMap(s => s.report.diagnostics.filter(d => d.severity === 'error').map(d => d.range.maxExact));

const frame = css => `<script setup>
defineProps({ title: String });
</script>
<template>
  <section class="frame"><header class="h"><slot name="header" /></header><div class="b"><slot /></div></section>
</template>
<style scoped>
${css}
</style>`;
const page = body => `<script setup>
import Frame from './Frame.vue';
</script>
<template>
  <main class="p">${body}</main>
</template>
<style>
.w { width: 300px; }
</style>`;

test('a child is checked by its summary; each slot\'s markup at that slot\'s width', () => {
  // (Without the viewport's height: with it, a child of two slots given markup has no height, and is expanded.)
  const widths = {viewport: {min: 200, max: 1200}};
  const css = '.frame { min-width: 250px } .h { padding: 0 8px } .b { padding: 0 50px }';
  const r = run({'Frame.vue': frame(css), 'Page.vue': page('<Frame title="x"><template #header><div class="w">h</div></template></Frame>')}, widths);
  assert.ok(!codes(r).includes('U_VUE_COMPONENT'), JSON.stringify(codes(r)));
  assert.deepEqual(errorMax(r).sort(), ['250', '316'], JSON.stringify(codes(r)));
  const body = run({'Frame.vue': frame(css), 'Page.vue': page('<Frame><div class="w">b</div></Frame>')}, widths);
  assert.deepEqual(errorMax(body).sort(), ['250', '400']);
  // The same markup, expanded: violated too.
  assert.equal(run({'Frame.vue': frame(css), 'Page.vue': page('<Frame><div class="w">b</div></Frame>')}, {compose: true}).status, 'violated');
});

test('a class on the tag falls through to the child\'s root: the summary does not stand for the tag (Unknown); compose expands it', () => {
  const files = {'Frame.vue': frame('.frame { padding: 0 4px }'), 'Page.vue': `<script setup>
import Frame from './Frame.vue';
</script>
<template>
  <main class="p"><Frame class="wide" /></main>
</template>
<style scoped>
.wide { width: 900px; }
</style>`};
  const r = run(files);
  assert.ok(codes(r).includes('U_VUE_COMPONENT'), JSON.stringify(codes(r)));
  assert.notEqual(r.status, 'verified');
  assert.equal(run(files, {compose: true}).status, 'violated');
});

test('summaries never verify what the expansion finds violated or Unknown', () => {
  let compared = 0;
  for (const [childCSS, body] of [['.frame { min-width: 300px }', '<Frame />'], ['.b { padding: 0 150px }', '<Frame><p>x</p></Frame>'],
    ['.frame { display: grid; grid-template-columns: 250px }', '<Frame />'], ['.h { padding: 0 400px }', '<Frame><template #header><p>x</p></template></Frame>'],
    ['', '<Frame><div class="w">x</div></Frame>'], ['.b { display: flex }', '<Frame><p>x</p><p>y</p></Frame>'], ['', '<Frame title="t" />'], ['.frame { width: 50% }', '<Frame />']]) {
    const files = {'Frame.vue': frame(childCSS), 'Page.vue': page(body)};
    const r = run(files), e = run(files, {compose: true});
    compared++;
    if (e.status !== 'verified') assert.notEqual(r.status, 'verified', `${childCSS} / ${body}: expanded ${e.status} ${codes(e)}`);
  }
  assert.equal(compared, 8);
});

test('the parent\'s rule that reaches the child\'s elements is Unknown; a child\'s plain <style> styles the parent too', () => {
  const reached = run({'Frame.vue': frame(''), 'Page.vue': page('<Frame />').replace('.w { width: 300px; }', '.p section { padding: 0 400px; }')});
  assert.ok(codes(reached).includes('U_SUMMARY_SCOPE'), JSON.stringify(codes(reached)));
  assert.notEqual(reached.status, 'verified');
  // Frame's plain <style> is the page's: it makes the parent's main 900px wide.
  const global = run({'Frame.vue': `${frame('')}\n<style>\n.p { width: 900px; }\n</style>`, 'Page.vue': page('<Frame />')});
  assert.equal(global.status, 'violated', JSON.stringify(codes(global)));
});

test('on its own, a <slot> with no fallback is where the parent\'s markup goes (an OBLIGATION), not U_VUE_SLOT', () => {
  const r = analyzeVue(frame('.frame { padding: 0 4px }'), {pageCSS, viewport: {min: 320, max: 1200}, assumeText: true});
  assert.ok(!r.unknowns.some(u => u.code === 'U_VUE_SLOT'), JSON.stringify(r.unknowns));
  assert.ok(r.findings.some(f => f.code === 'OBLIGATION'), JSON.stringify(r.findings.map(f => f.code)));
});

test('v-model on a child whose defineModel() declares the prop is checked by its summary', () => {
  const tabs = `<script setup>
const model = defineModel({ type: String });
</script>
<template>
  <div class="tabs"><p class="t">x</p></div>
</template>
<style scoped>
.tabs { min-width: 300px }
</style>`;
  const r = run({'Tabs.vue': tabs, 'Page.vue': `<script setup>
import Tabs from './Tabs.vue';
</script>
<template>
  <main class="p"><Tabs v-model="f" /></main>
</template>`}, {viewport: {min: 200, max: 1200}});
  assert.ok(!codes(r).includes('U_VUE_COMPONENT'), JSON.stringify(codes(r)));
  assert.deepEqual(errorMax(r), ['300']);
});

test('named slot templates under v-if are not checked by the summary (Unknown); one unconditional #header still is', () => {
  const widths = {viewport: {min: 200, max: 1200}};
  const css = '.h { padding: 0 8px }';
  const tpl = cond => `<template ${cond}#header><div class="${cond.includes('else') ? 'small' : 'big'}">h</div></template>`;
  const body = `<Frame>${tpl('v-if="big" ')}${tpl('v-else ')}</Frame>`;
  const files = {'Frame.vue': frame(css), 'Page.vue': page(body).replace('<style>\n.w { width: 300px; }', '<style scoped>\n.big { width: 900px; } .small { width: 10px; }')};
  const r = run(files, widths);
  assert.ok(codes(r).includes('U_VUE_COMPONENT'), JSON.stringify(codes(r)));
  assert.notEqual(r.status, 'verified');
  // (control) the 900px header alone, unconditional: checked by the summary, and violated.
  const one = run({...files, 'Page.vue': files['Page.vue'].replace(body, `<Frame>${tpl('')}</Frame>`)}, widths);
  assert.ok(!codes(one).includes('U_VUE_COMPONENT'), JSON.stringify(codes(one)));
  assert.deepEqual(errorMax(one), ['916']);
});

test('v-slot on the component\'s tag passes its content to the slot it names', () => {
  const widths = {viewport: {min: 200, max: 1200}};
  const css = '.h { padding: 0 50px }';
  const onTag = run({'Frame.vue': frame(css), 'Page.vue': page('<Frame #header><div class="w">h</div></Frame>')}, widths);
  assert.ok(!codes(onTag).includes('U_VUE_COMPONENT'), JSON.stringify(codes(onTag)));
  // (control) the same content in <template #header>
  const inTemplate = run({'Frame.vue': frame(css), 'Page.vue': page('<Frame><template #header><div class="w">h</div></template></Frame>')}, widths);
  assert.deepEqual(errorMax(inTemplate), ['400']);
  assert.deepEqual(errorMax(onTag), ['400']);
  // A slot named by an expression on the tag is not read: Unknown.
  const dynamic = run({'Frame.vue': frame(css), 'Page.vue': page('<Frame #[name]><div class="w">h</div></Frame>')}, widths);
  assert.ok(codes(dynamic).includes('U_VUE_COMPONENT'), JSON.stringify(codes(dynamic)));
});

const leaf = (cls, css, inner = 'x') => `<template>
  <div class="${cls}"><p class="${inner}">x</p></div>
</template>
<style>
${css}
</style>`;
const user = (imports, body, css = '') => `<script setup>
${imports.map(n => `import ${n} from './${n}.vue';`).join('\n')}
</script>
<template>
  ${body}
</template>${css ? `\n<style>\n${css}\n</style>` : ''}`;

test('the global sheets of the graph are in loading order: a dependency\'s before its importer\'s', () => {
  // Page renders .p; Child (imported by Page) says 900px, Grandchild (imported by Child, loaded first) says 100px.
  const files = {'Page.vue': user(['Child'], '<main class="p"><Child /></main>'), 'Child.vue': user(['Grandchild'], '<div class="c"><Grandchild /></div>', '.p { width: 900px; }'),
    'Grandchild.vue': leaf('g', '.p { width: 100px; }')};
  assert.equal(run(files).status, 'violated', JSON.stringify(codes(run(files))));
  assert.equal(run(files, {compose: true}).status, 'violated');
  // (control) the other way round: 100px is the last, and the page fits.
  const swapped = {...files, 'Child.vue': files['Child.vue'].replace('900px', '100px'), 'Grandchild.vue': leaf('g', '.p { width: 900px; }').replace('900px', '100px')};
  assert.notEqual(run(swapped).status, 'violated', JSON.stringify(codes(run(swapped))));
});

test('a child\'s summary is made with the page\'s cascade: its own plain <style> once, where it is loaded', () => {
  // A then B are imported; A's .x is 100px in A's sheet, and B's sheet (loaded after) makes it 900px. B has no .x.
  const files = {'Page.vue': user(['A', 'B'], '<main class="p"><A /><B /></main>'), 'A.vue': leaf('a', '.x { width: 100px; }'), 'B.vue': leaf('b', '.x { width: 900px; }', 'y')};
  assert.equal(run(files, {compose: true}).status, 'violated');
  assert.notEqual(run(files).status, 'verified', JSON.stringify(codes(run(files))));
  // (control) B's sheet says 100px too: everything fits.
  const fits = {...files, 'B.vue': leaf('b', '.x { width: 100px; }', 'y')};
  assert.equal(run(fits).status, 'verified', JSON.stringify(codes(run(fits))));
});
