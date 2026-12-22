import test from 'node:test';
import assert from 'node:assert/strict';
import {analyzeTsrx, expandTsrx} from '../src/index.mjs';
import {lint} from 'veriss-adapter-core';

const viewport = {min: 320, max: 1280};
const pageCSS = '*{box-sizing:border-box;margin:0}';
// Several components in one module, each with its own <style>; Page and Other both have a rule .missing that matches
// nothing, Other on a later line than Page. Their class is dynamic, so the compiler keeps every rule of the block (a
// rule it can tell matches nothing it writes as a comment, /* (unused) … */, and veriss never sees it).
const source = `import { track } from 'isle';

export function Value({ value }: { value: number }) {
  return <output class="value">{value}</output>;
}

export function Counter({ initial }: { initial: number }) @{
  let count = track(initial);
  <div class="counter">
    <button type="button">{count.value}</button>
    <style>
      button { display: block; width: 100%; }
    </style>
  </div>
}

export function Page({ seed, wide }: { seed: number; wide: boolean }) @{
  <main>
    <div class={wide ? 'row wide' : 'row'}><Counter initial={seed} /><Value value={seed} /></div>
    <style>
      .row { display: grid; gap: 8px; }
      .missing { color: red; }
    </style>
  </main>
}

export function Other({ wide }: { wide: boolean }) @{
  <section>
    <div class={wide ? 'row wide' : 'row'}>x</div>
    <style>
      .row { display: grid; }
      .missing { color: blue; }
    </style>
  </section>
}
`;
const lineOf = needle => source.split('\n').findIndex(l => l.includes(needle)) + 1;
const unmatched = (component, target) => lint(analyzeTsrx(source, {file: 'Nested.tsrx', component, target, viewport, pageCSS, sourceLines: true, selectors: true}), {file: 'Nested.tsrx', source})
  .filter(f => f.code === 'W_CSS_SELECTOR_UNMATCHED').map(f => ({line: f.line, selector: f.message.split(' ')[0]}));

for (const target of ['isle', 'solid']) {
  test(`${target}: the <style> of a component not checked is not read with the one checked`, () => {
    assert.deepEqual(unmatched('Value', target), []);
    assert.deepEqual(unmatched('Counter', target), []);
  });

  test(`${target}: a rule of the checked component that matches nothing is reported at its own line`, () => {
    // the control: Other's own .missing is still reported, at Other's rule (not Page's, written first)
    assert.deepEqual(unmatched('Other', target).map(f => f.line), [lineOf('.missing { color: blue; }')], JSON.stringify(unmatched('Other', target)));
    assert.ok(unmatched('Other', target)[0].selector.startsWith('.missing'));
  });
}

test('isle: the <style> of a child expanded in place is read with its parent, and others are not', () => {
  // Page uses Counter (its button rule matches the expanded button) and not Other: only Page's own .missing is reported
  assert.deepEqual(unmatched('Page', 'isle').map(f => f.line), [lineOf('.missing { color: red; }')], JSON.stringify(unmatched('Page', 'isle')));
});

test('the component\'s own <style> is read whatever the directory of the file is', () => {
  for (const target of ['isle', 'solid']) {
    const {states, css} = expandTsrx(source, {file: '/some/dir/Nested.tsrx', component: 'Counter', target});
    assert.match(css, /button\.tsrx-[0-9a-z]+ \{ display: block/, target);
    assert.ok(states.length, target);
  }
});

// The compiler removes a rule that matches no element in the scope of its <style> (the elements inside the one holding
// it), and writes it as a comment, /* (unused) … */: veriss reports each such selector, which the browser never applies.
const pruned = `export function Tag() @{
  <div class="wrap">
    <div class="tag">new</div>
    <style>
      .tag { color: red; }
      .wrap { width: 2000px; }
      .wrap .tag { color: blue; }
      .tag, .tga { margin: 0; }
      @media (min-width: 600px) { .tgb { color: green; } }
    </style>
  </div>
}

export function Other() @{
  <section>
    <p class="other">y</p>
    <style>.missing { color: red; }</style>
  </section>
}
`;
const prunedLine = needle => pruned.split('\n').findIndex(l => l.includes(needle)) + 1;
for (const target of ['isle', 'solid']) {
  test(`${target}: a rule the compiler removes for matching nothing in the scope of its <style> is reported at its line`, () => {
    const found = lint(analyzeTsrx(pruned, {file: 'Tag.tsrx', component: 'Tag', target, viewport, pageCSS, sourceLines: true, selectors: true}), {file: 'Tag.tsrx', source: pruned})
      .filter(f => f.code === 'W_CSS_SELECTOR_UNMATCHED');
    assert.deepEqual(found.map(f => [f.line, f.message.split(' matches')[0]]), [
      [prunedLine('.wrap { width'), '.wrap'],
      [prunedLine('.wrap .tag'), '.wrap .tag'],
      [prunedLine('.tag, .tga'), '.tga'],
      [prunedLine('.tgb'), '.tgb'],
    ], JSON.stringify(found));
    // (the rule of a component not checked is not reported)
    assert.ok(!found.some(f => f.message.includes('.missing')));
  });
}

// A nested rule is removed under its whole selector (its parents' with it). One whose parent keeps declarations is
// written /* (unused) … */ inside the parent; when nothing of a rule is left, the compiler writes the whole rule as
// /* (empty) … */. Each removed rule that has declarations is reported at its line, with its whole selector; a rule
// that had no declarations of its own is not (an empty rule the author wrote matches what it matches).
const nested = `export function Tag() @{
  <div class="wrap">
    <div class="tag">new</div>
    <style>
      .tag {
        color: blue;
        .wrap { color: red; }
      }
      .tga {
        /* the comment ends */
        .tag { color: red; }
      }
      .wrap {
        & > .x, .y { margin: 0; }
        @media (min-width: 600px) { &:hover .z { color: red; } }
      }
      .tag {}
    </style>
  </div>
}
`;
const nestedLine = needle => nested.split('\n').findIndex(l => l.includes(needle)) + 1;
for (const target of ['isle', 'solid']) {
  test(`${target}: a nested rule the compiler removes is reported at its line with its whole selector`, () => {
    const found = lint(analyzeTsrx(nested, {file: 'Tag.tsrx', component: 'Tag', target, viewport, pageCSS, sourceLines: true, selectors: true}), {file: 'Tag.tsrx', source: nested})
      .filter(f => f.code === 'W_CSS_SELECTOR_UNMATCHED');
    assert.deepEqual(found.map(f => [f.line, f.message.split(' matches')[0]]).sort((a, b) => a[0] - b[0]), [
      [nestedLine('.wrap { color: red'), '.tag .wrap'],
      [nestedLine('.tag { color: red'), '.tga .tag'],
      [nestedLine('& > .x'), '.wrap > .x'],
      [nestedLine('& > .x'), '.wrap .y'],
      [nestedLine('&:hover .z'), '.wrap:hover .z'],
    ], JSON.stringify(found));
  });
}
