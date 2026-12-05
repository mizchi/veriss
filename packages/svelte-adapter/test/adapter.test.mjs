import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {compile} from 'svelte/compiler';
import {expandSvelte, analyzeSvelte} from '../src/index.mjs';
import {renderSSR, normalize} from './ssr.mjs';

const fixture = name => readFileSync(new URL(`../fixtures/${name}`, import.meta.url), 'utf8');
const pageCSS = '*{box-sizing:border-box;margin:0}html,body{display:grid;grid-template-columns:minmax(0,1fr)}';
const viewport = {min: 320, max: 800, height: {min: 600, max: 900}};

test('if/else, class: and each are states; the same condition is one choice', () => {
  const {states, unknowns} = expandSvelte(fixture('Card.svelte'));
  assert.deepEqual(unknowns, []);
  assert.equal(states.length, 2 * 3); // open × {0, 1, 2} items
  for (const s of states) {
    // class:active={open} follows {#if open}: there is never an .empty.active nor a .panel without .active.
    assert.equal(s.html.includes('class="panel active"'), s.choices.open === true);
    assert.equal(s.html.includes('class="empty"'), s.choices.open === false);
    assert.equal((s.html.match(/class="item"/g) ?? []).length, s.choices['#each items']);
  }
});

test('every state is laid out; a violation names the state it is in', () => {
  const card = analyzeSvelte(fixture('Card.svelte'), {pageCSS, viewport});
  assert.equal(card.status, 'verified', JSON.stringify(card.states.map(s => s.report.diagnostics.map(d => d.message))));
  const wide = analyzeSvelte(fixture('Wide.svelte'), {pageCSS, viewport});
  assert.equal(wide.status, 'violated');
  const bad = wide.states.filter(s => s.report.status === 'violated');
  assert.deepEqual(bad.map(s => s.choices), [{compact: false}]);
});

test('unused selectors agree with the Svelte compiler (css_unused_selector)', () => {
  const source = fixture('Card.svelte');
  const ours = analyzeSvelte(source, {pageCSS, viewport, selectors: true}).selectors.warnings.map(w => w.selector).filter(s => !/^(?:html|body|\*)/.test(s)).sort();
  const svelte = compile(source, {}).warnings.filter(w => w.code === 'css_unused_selector').map(w => /"(.*)"/.exec(w.message)[1]).sort();
  assert.deepEqual(ours, svelte);
  assert.deepEqual(ours, ['.empty.active', '.page > .item']);
});

// Svelte scopes every compound, so a selector of the parent never styles what a child component, a snippet or {@html}
// renders: `.item .title` with the .title inside <Card> is unused (the compiler says so), and only a :global part reaches.
test('a scoped selector does not reach into a child component, a snippet or {@html}; a :global one does', () => {
  const source = `<script>import Card from './Card.svelte'; let { raw, children } = $props();</script>
<ul class="list"><li class="item"><Card /></li><li class="raw">{@html raw}</li><li class="slot">{@render children()}</li></ul>
<style>
  .list { display: grid; grid-template-columns: minmax(0, 1fr); }
  .item .title { color: red; }
  .raw > p { color: red; }
  .slot .text { color: red; }
  .item :global(.subtitle) { color: blue; }
</style>`;
  const ours = analyzeSvelte(source, {pageCSS, viewport, selectors: true}).selectors.warnings.map(w => w.selector).filter(s => !/^(?:html|body|\*)/.test(s)).sort();
  const svelte = compile(source, {}).warnings.filter(w => w.code === 'css_unused_selector').map(w => /"(.*)"/.exec(w.message)[1]).sort();
  assert.deepEqual(svelte, ['.item .title', '.raw > p', '.slot .text']);
  assert.deepEqual(ours, svelte);
});

test('what the template does not say statically is Unknown', () => {
  for (const [markup, code] of [
    ['<main class="page"><Child /></main>', 'U_SVELTE_COMPONENT'],
    ['<main class="page">{@html raw}</main>', 'U_SVELTE_HTML'],
    ['<main class={kind}></main>', 'U_SVELTE_DYNAMIC_CLASS'],
    ['<main class="page" style:width={w}></main>', 'U_SVELTE_DYNAMIC_STYLE'],
  ]) {
    const report = analyzeSvelte(`<script>import Child from './Child.svelte'; let { raw, kind, w } = $props();</script>${markup}<style>.page{display:grid;grid-template-columns:minmax(0,1fr)}</style>`, {pageCSS, viewport});
    assert.equal(report.status, 'unknown', markup);
    assert.ok(report.unknowns.some(u => u.code === code), `${markup}: ${JSON.stringify(report.unknowns)}`);
  }
  // A literal conditional class is a choice, not Unknown.
  const {states, unknowns} = expandSvelte(`<script>let { on } = $props();</script><main class={on ? 'a' : 'b'}></main>`);
  assert.deepEqual(unknowns, []);
  assert.deepEqual(states.map(s => s.html).sort(), ['<main class="a"></main>', '<main class="b"></main>']);
});

test('more states than the bound is Unknown, not a silent truncation', () => {
  const many = Array.from({length: 8}, (_, i) => `{#if c${i}}<i></i>{/if}`).join('');
  const report = analyzeSvelte(`<script>let p = $props();</script><main class="page">${many}</main><style>.page{display:grid;grid-template-columns:minmax(0,1fr)}</style>`, {pageCSS, viewport, maxStates: 16});
  assert.equal(report.status, 'unknown');
  assert.ok(report.unknowns.some(u => u.code === 'U_SVELTE_STATES'));
});

test('each expanded state is the markup Svelte server-renders for those props', async () => {
  const {renderSSR, normalize} = await import('./ssr.mjs');
  const source = fixture('Card.svelte');
  for (const state of expandSvelte(source).states) {
    const props = {open: state.choices.open, items: Array.from({length: state.choices['#each items']}, (_, i) => i)};
    const {html} = await renderSSR(source, props);
    assert.equal(normalize(html), normalize(state.html), JSON.stringify(props));
  }
});

test('props typed as literal unions: each value is a state, and the markup equals Svelte SSR for it', async () => {
  const source = `<script lang="ts">
  type Props = { status: 'Active' | 'Pending review'; note?: 'x' };
  let { status, note }: Props = $props();
</script>
<div class="badge"><span class="label">{status}</span>{#if status === 'Active'}<i class="dot"></i>{/if}</div>
<style>.badge { display: block; }</style>`;
  const {states, assumptions} = expandSvelte(source);
  assert.equal(states.length, 2, JSON.stringify(states));
  for (const state of states) assert.equal(normalize(state.html), normalize((await renderSSR(source, state.choices)).html), JSON.stringify(state.choices));
  assert.ok(assumptions.some(a => /literal unions \(status\)/.test(a)));
});

test('a literal-union prop that is only compared, never shown: the comparisons take one value at a time', async () => {
  const source = `<script lang="ts">
  type Filter = 'all' | 'unread' | 'read';
  let { filter }: { filter: Filter } = $props();
</script>
<div class="tabs"><button class="tab" class:active={filter === 'all'} type="button">All</button><button class="tab" class:active={filter === 'unread'} type="button">Unread</button><button class="tab" class:active={filter === 'read'} type="button">Read</button></div>
<style>.tabs { display: block; } .active { color: red; }</style>`;
  const {states} = expandSvelte(source);
  // 3 values, not the 8 combinations of three independent booleans (two tabs active at once is no state of the component).
  const values = states.map(s => ['all', 'unread', 'read'].filter(v => s.choices[`filter === '${v}'`]));
  assert.deepEqual(values.map(v => v.length), values.map(() => 1), JSON.stringify(states.map(s => s.choices)));
  assert.deepEqual(values.flat().sort(), ['all', 'read', 'unread']);
  for (const state of states) assert.equal(normalize(state.html), normalize((await renderSSR(source, {filter: values[states.indexOf(state)][0]})).html));
});

test('a prop with a literal default: the default (prop left out) is a measured state, beside any other value', async () => {
  const source = `<script>let { label = 'Save changes' } = $props();</script>\n<button class="b" type="button">{label}</button>\n<style>.b { display: block; }</style>`;
  const {states, assumptions} = expandSvelte(source);
  assert.deepEqual(states.map(s => s.html).sort(), ['<button class="b" type="button">Save changes</button>', '<button class="b" type="button">…</button>']);
  const omitted = states.find(s => s.choices['label given'] === false);
  assert.equal(normalize(omitted.html), normalize((await renderSSR(source, {})).html));
  assert.ok(assumptions.some(a => /literal default \(label\)/.test(a)));
});

test('a component the Svelte compiler rejects is a result with its compile error (code, 1-based line and column), not an exception', () => {
  const result = analyzeSvelte('<section>\n  <p><div></div></p>\n</section>\n');
  assert.deepEqual(result.states, []);
  assert.equal(result.status, 'violated');
  const [error] = result.compileErrors;
  assert.deepEqual([error.code, error.line, error.column], ['element_invalid_closing_tag_autoclosed', 2, 17]);
  assert.match(error.message, /cannot nest `<div>` inside `<p>`/);
  assert.doesNotMatch(error.message, /https:/);
  assert.equal(analyzeSvelte('<script>\n  let a = ;\n</script>').compileErrors[0].code, 'js_parse_error');
});

test('a static style attribute on an inline element inside text is checked like a class: edges or a display there are Unknown', () => {
  const run = inner => analyzeSvelte(`<p class="t">ab ${inner} ef</p>`, {pageCSS, viewport, assumeText: true, css: '.t{width:60px}'});
  const codes = r => r.states.flatMap(s => s.report.diagnostics.filter(d => d.severity === 'unknown').map(d => d.code));
  for (const inner of ['<span style="padding-left:10px">cd</span>', '<a href="/x" style="display:inline-block">cd</a>', '<b style="white-space:nowrap">cd</b>']) {
    const r = run(inner);
    assert.equal(r.status, 'unknown', inner);
    assert.ok(codes(r).includes('U_LAYOUT_INLINE'), `${inner}: ${codes(r)}`);
  }
  assert.equal(run('<span style="color:red">cd</span>').status, 'verified');
  // style: directives stay the adapter's Unknown.
  assert.ok(run('<span style:padding-left="10px">cd</span>').unknowns.some(u => u.code === 'U_SVELTE_DYNAMIC_STYLE'));
});

test('an img sized only by a value bound at run time is Unknown for E_LAYOUT_IMAGE_SIZE_UNDECLARED, neither verified nor an error', () => {
  const css = '*{margin:0;box-sizing:border-box}.v{display:block;overflow:hidden;width:300px;height:170px}img{display:block}';
  const options = {css, viewport: {min: 800, max: 800, height: {min: 600, max: 600}}, images: {'/a.png': {width: 200, height: 100}}};
  const of = img => analyzeSvelte(`<script>let {w, h} = $props();</script><div class="v">${img}</div>`, options);
  for (const img of ['<img src="/a.png" alt="" width={w} height={h}>', '<img src="/a.png" alt="" style="width:{w}px;height:{h}px">', '<img src="/a.png" alt="" style:width={w} style:height={h}>']) {
    const r = of(img);
    assert.equal(r.status, 'unknown', img);
    assert.ok(!r.findings.some(f => f.code === 'E_LAYOUT_IMAGE_SIZE_UNDECLARED'), img);
  }
  assert.equal(of('<img src="/a.png" alt="">').status, 'violated');
});
