// ADR-0031 stage 5: the .svelte components a component imports are summarized, and each tag is checked by its child's
// summary. {@render children()} and <slot /> are the default slot, {@render header()} and <slot name="header" /> named
// ones; the markup a parent passes (its tag's content, {#snippet header()} blocks, slot="header" elements) is checked
// at the width of that slot. The reference is the same markup written inline: summaries never verify what it does not.
import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {analyzeSvelte} from '../src/index.mjs';

const pageCSS = '*{margin:0}';
const viewport = {min: 200, max: 1200};
const write = files => { const dir = mkdtempSync(join(tmpdir(), 'veriss-svelte-summary-')); for (const [name, text] of Object.entries(files)) writeFileSync(join(dir, name), text); return dir; };
const run = (files, opts = {}) => { const dir = write(files); return analyzeSvelte(files['Page.svelte'], {file: join(dir, 'Page.svelte'), pageCSS, viewport, assumeText: true, ...opts}); };
const codes = r => [...new Set([...r.unknowns.map(u => u.code), ...r.states.flatMap(s => s.report.diagnostics.map(d => d.code))])];
const errorMax = r => r.states.flatMap(s => s.report.diagnostics.filter(d => d.severity === 'error').map(d => d.range.maxExact)).sort();

const frame = (css, markup = '<header class="h">{@render header?.()}</header><div class="b">{@render children?.()}</div>') => `<script>
let { header, children, title } = $props();
</script>
<section class="frame">${markup}</section>
<style>
${css}
</style>`;
const page = (body, css = '.w { width: 300px; }') => `<script>
import Frame from './Frame.svelte';
</script>
<main class="p">${body}</main>
<style>
${css}
</style>`;
const css = '.frame { min-width: 250px } .h { padding: 0 8px } .b { padding: 0 50px }';

test('a child is checked by its summary, and each snippet\'s markup at the width of its slot', () => {
  const r = run({'Frame.svelte': frame(css), 'Page.svelte': page('<Frame title="x">{#snippet header()}<div class="w">h</div>{/snippet}</Frame>')});
  assert.ok(!codes(r).includes('U_SVELTE_COMPONENT'), JSON.stringify(codes(r)));
  assert.deepEqual(errorMax(r), ['250', '316']);
  assert.deepEqual(errorMax(run({'Frame.svelte': frame(css), 'Page.svelte': page('<Frame><div class="w">b</div></Frame>')})), ['250', '400']);
});

test('legacy slots: <slot> and slot="name"', () => {
  const r = run({'Frame.svelte': frame(css, '<header class="h"><slot name="header" /></header><div class="b"><slot /></div>'), 'Page.svelte': page('<Frame><div slot="header" class="w">h</div></Frame>')});
  assert.deepEqual(errorMax(r), ['250', '316'], JSON.stringify(codes(r)));
});

test('a snippet passed as an attribute, a --custom property on the tag, and a slot with fallback stay Unknown', () => {
  for (const [child, body] of [[frame(css), '{#snippet h()}<div class="w">h</div>{/snippet}<Frame header={h} />'], [frame(css), '<Frame --gap="900px" />'],
    [frame(css, '<div class="b"><slot><p class="w">fallback</p></slot></div>'), '<Frame />']]) {
    const r = run({'Frame.svelte': child, 'Page.svelte': page(body)});
    assert.notEqual(r.status, 'verified', `${body}: ${codes(r)}`);
  }
});

test('summaries never verify what the same markup inline finds violated or Unknown', () => {
  let compared = 0;
  for (const [childCSS, passed, inline] of [
    ['.frame { min-width: 300px }', '', ''],
    ['.b { padding: 0 150px }', '<p>x</p>', '<p>x</p>'],
    ['', '<div class="w">x</div>', '<div class="w">x</div>'],
    ['.frame { width: 50% }', '', ''],
    ['.frame :global(.w) { width: 900px }', '<div class="w">x</div>', '<div class="w">x</div>'],
    [':global(.p) { width: 900px }', '', ''],
  ]) {
    const files = {'Frame.svelte': frame(childCSS), 'Page.svelte': page(`<Frame>${passed}</Frame>`)};
    const same = {'Page.svelte': page(`<section class="frame"><header class="h"></header><div class="b">${inline}</div></section>`, `.w { width: 300px; } ${childCSS.replace(/:global\(([^()]*)\)/g, '$1')}`)};
    const r = run(files), e = run(same);
    compared++;
    if (e.status !== 'verified') assert.notEqual(r.status, 'verified', `${childCSS} / ${passed}: inline ${e.status} ${codes(e)} / summary ${codes(r)}`);
  }
  assert.equal(compared, 6);
});

test('the parent\'s scoped rules do not reach the child\'s elements; its :global ones may (U_SUMMARY_SCOPE)', () => {
  const scoped = run({'Frame.svelte': frame(''), 'Page.svelte': page('<Frame />', 'section { padding: 0 400px; }')});
  assert.ok(!codes(scoped).includes('U_SUMMARY_SCOPE'), JSON.stringify(codes(scoped)));
  const global = run({'Frame.svelte': frame(''), 'Page.svelte': page('<Frame />', '.p :global(section) { padding: 0 400px; }')});
  assert.ok(codes(global).includes('U_SUMMARY_SCOPE'), JSON.stringify(codes(global)));
  assert.notEqual(global.status, 'verified');
});

test('a snippet prop with a default, or a local snippet named as a renamed prop, stays Unknown (U_SVELTE_RENDER)', () => {
  const big = '<style>.big { width: 5000px }</style>';
  for (const child of [
    `<script>\nlet { children = fb } = $props();\n</script>\n{#snippet fb()}<div class="big">x</div>{/snippet}<section>{@render children()}</section>\n${big}`,
    `<script>\nlet { header: other } = $props();\n</script>\n{#snippet header()}<div class="big">x</div>{/snippet}<section>{@render header()}</section>\n${big}`,
  ]) {
    const r = run({'Frame.svelte': child, 'Page.svelte': page('<Frame />')});
    assert.notEqual(r.status, 'verified', child);
    assert.ok(codes(analyzeSvelte(child, {pageCSS, viewport, assumeText: true})).includes('U_SVELTE_RENDER'), child);
  }
  // A renamed prop is still a slot by the prop's name.
  const renamed = run({'Frame.svelte': `<script>\nlet { header: h } = $props();\n</script>\n<section class="frame"><div class="b">{@render h?.()}</div></section>\n<style>${css}</style>`, 'Page.svelte': page('<Frame>{#snippet header()}<div class="w">h</div>{/snippet}</Frame>')});
  assert.ok(!codes(renamed).includes('U_SVELTE_RENDER'), JSON.stringify(codes(renamed)));
  assert.deepEqual(errorMax(renamed), ['250', '400']);
});

test('a spread on a tag may pass any slot\'s snippet: Unknown (U_SVELTE_COMPONENT)', () => {
  const child = '<script>\nlet { children } = $props();\n</script>\n<section class="frame"><div class="b">{@render children?.()}</div></section>\n<style>.b { padding: 0 50px }</style>';
  const spread = run({'Frame.svelte': child, 'Page.svelte': page('<Frame {...rest} />').replace("import Frame from './Frame.svelte';", "import Frame from './Frame.svelte';\nconst rest = {};")});
  assert.ok(codes(spread).includes('U_SVELTE_COMPONENT'), JSON.stringify(codes(spread)));
  assert.notEqual(spread.status, 'verified');
  const nested = run({'Frame.svelte': child, 'Page.svelte': page('<Frame><p>x</p></Frame>')});
  assert.ok(!codes(nested).includes('U_SVELTE_COMPONENT'), JSON.stringify(codes(nested)));
});

test('a contract on a summarized tag is still an error (E_SCOPE_CONTRACT, E_CONTRACT_SYNTAX)', () => {
  for (const [attr, code] of [['data-veriss="noshift: frame"', 'E_SCOPE_CONTRACT'], ['data-noshift="frame"', 'E_CONTRACT_SYNTAX']]) {
    const r = run({'Frame.svelte': frame(css), 'Page.svelte': page(`<Frame ${attr} />`)});
    assert.ok(!codes(r).includes('U_SVELTE_COMPONENT'), JSON.stringify(codes(r)));
    assert.ok(r.findings.some(f => f.code === code), JSON.stringify(r.findings.map(f => f.code)));
    assert.equal(r.status, 'violated');
  }
  assert.equal(run({'Frame.svelte': frame(css), 'Page.svelte': page('<Frame data-veriss="items: 1..2" />')}).findings.some(f => /CONTRACT/.test(f.code)), false);
});
