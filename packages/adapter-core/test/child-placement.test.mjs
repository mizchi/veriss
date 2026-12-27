// ADR-0031: what a summary found on its own holds only where the child is placed alike. What the child reads from its
// ancestors (custom properties), and what its parent puts around it (another target, an id, a control under a box that
// paints outside the child), are not in the child's own analysis. The reference is the same markup expanded: a page
// checked with the summary is never verified where the expansion is not.
import test from 'node:test';
import assert from 'node:assert/strict';
import {analyzeStates, boundary} from '../src/index.mjs';
import {inferSummary} from 'veriss/component-summary';

const pageCSS = '*{margin:0}';
const options = {pageCSS, accessibility: true, assumeText: true, defaultColors: true};
const height = {min: 480, max: 900}, host = {min: 0, max: 1200}, viewport = {min: 320, max: 1200, height};
const slot = boundary('slot', 'children', undefined, [], [], 1);
const states = html => [{html, choices: {}}];
const summarize = (name, {html, css = '', summaries}, more = {}) => {
  const component = {states: states(html), css}, all = {...options, ...more, host, ...(summaries ? {summaries} : {})};
  const sizing = html.includes(slot) ? {viewport: {min: 0, max: 1200, height: {min: 0, max: 100000}}, slotHeights: true, scrollbars: [{name: 'overlay', inlineSize: 0, blockSize: 0}]} : {viewport: {min: 0, max: 1200, height}};
  return inferSummary(analyzeStates(component, all), {component: name, css: (more.pageCSS ?? pageCSS) + css, blocks: analyzeStates(component, {...all, ...sizing})});
};
const tag = (name, passed) => boundary('component', name, undefined, [], [], 1) + (passed ? `<!--isle-children:0-->${passed}<!--/isle-children:0-->` : '');
const codes = r => [...new Set(r.states.flatMap(s => s.report.diagnostics.map(d => d.code)))];
// child: {html, css}; page: tag => html. The page with the child's summary, and expanded.
const check = (child, page, css = '', {passed, ...more} = {}) => {
  const summary = summarize('C', child, more);
  const r = analyzeStates({states: states(page(tag('C', passed))), css}, {...options, ...more, viewport, summaries: {C: summary}});
  const e = analyzeStates({states: states(page(passed ? child.html.replace(slot, passed) : child.html)), css: (child.css ?? '') + css}, {...options, ...more, viewport});
  return {r, e, summary, codes: codes(r), expanded: codes(e)};
};
const missed = (t, name) => {
  assert.notEqual(t.e.status, 'verified', `${name}: the expansion is a finding (control)`);
  assert.notEqual(t.r.status, 'verified', `${name}: ${JSON.stringify(t.expanded)}`);
};
const holds = (t, name) => {
  assert.equal(t.e.status, 'verified', `${name}: ${JSON.stringify(t.expanded)}`);
  assert.equal(t.r.status, 'verified', `${name}: ${JSON.stringify(t.r.states[0].report.diagnostics.map(d => d.message))}`);
};
const main = child => `<main class="d">${child}</main>`;

test('a child that paints with a custom property its parent sets is not verified on the fallback', () => {
  const text = css => ({html: '<p class="t">x</p>', css});
  for (const [name, child, css] of [
    ['background', text('.t{color:#222;background:var(--b,#fff)}'), '.d{--b:#111}'],
    ['through a property of its own', text('.t{--c:var(--b,#fff);color:#222;background:var(--c)}'), '.d{--b:#111}'],
    ['opacity', text('.t{color:#222;background:#fff;opacity:var(--b,1)}'), '.d{--b:.1}'],
    ['a style attribute', {html: '<p class="t" style="background:var(--b,#fff)">x</p>', css: '.t{color:#222}'}, '.d{--b:#111}'],
    ['a nested box', {html: '<div class="t"><p class="q">x</p></div>', css: '.t{color:#222;background:#fff}.q{background:var(--b,#fff)}'}, '.d{--b:#111}'],
  ]) {
    const t = check(child, main, css);
    missed(t, name);
    assert.ok(t.codes.includes('U_A11Y_CHILD'), `${name}: ${t.codes}`);
  }
});

test('a child laid out with a custom property its parent sets is not verified on the fallback', () => {
  const t = check({html: '<div class="t"><div class="i"></div></div>', css: '.i{height:10px;width:var(--w,10px)}'}, main, '.d{--w:2000px}');
  missed(t, 'width');
  const u = t.r.states[0].report.diagnostics.find(d => d.code === 'U_LAYOUT_CHILD_SIZE');
  assert.match(u?.message ?? '', /--w: 2000px here, \(not set\) in the summary/);
});

test('a custom property changes nothing where the child does not read the parent\'s value', () => {
  const css = '.t{color:#222;background:var(--b,#fff)}';
  holds(check({html: '<p class="t">x</p>', css}, main, '.d{--other:#111}'), 'another property');
  holds(check({html: '<p class="t">x</p>', css: `${css}.t{--b:#fff}`}, main, '.d{--b:#111}'), 'its own value');
  // The page's tokens are the same where the summary was made and here.
  holds(check({html: '<p class="t">x</p>', css}, main, '', {pageCSS: `${pageCSS}:root{--b:#eee}`}), 'a token of the page');
  // Set again to the same value.
  holds(check({html: '<p class="t">x</p>', css}, main, '.d{--b: #eee}', {pageCSS: `${pageCSS}:root{--b:#eee}`}), 'the same value');
  // Without the accessibility checks, a paint does not change the layout.
  holds(check({html: '<p class="t">x</p>', css}, main, '.d{--b:#111}', {accessibility: false}), 'paint without accessibility');
});

test('a custom property a grandchild reads reaches the page through the summary between them', () => {
  const leaf = {html: '<div class="i"></div>', css: '.i{height:10px;padding-left:var(--w,0px)}'};
  const Leaf = summarize('Leaf', leaf);
  const page = mid => analyzeStates({states: states(main(tag('Mid'))), css: '.d{--w:2000px}'}, {...options, viewport, summaries: {Mid: mid}});
  assert.notEqual(page(summarize('Mid', {html: `<section class="m">${tag('Leaf')}</section>`, summaries: {Leaf}})).status, 'verified');
  // Mid sets the property itself, to the value Leaf was checked with nowhere: Unknown in Mid. Not set: the page's is not read.
  const reset = summarize('Mid', {html: `<section class="m">${tag('Leaf')}</section>`, css: '.m{--w:initial}', summaries: {Leaf}});
  assert.equal(page(reset).status, 'verified', JSON.stringify(codes(page(reset))));
});

test('the children passed read the custom properties of the slot they are put in', () => {
  const passed = '<div class="i"></div>', css = '.i{height:10px;padding-left:var(--w,0px)}';
  const frame = more => ({html: `<section class="f">${slot}</section>`, css: more});
  missed(check(frame('.f{--w:2000px}'), main, css, {passed}), 'set by the child');
  missed(check(frame(''), main, `${css}.d{--w:2000px}`, {passed}), 'set by the parent');
  missed(check(frame('.f{--w:var(--p,0px)}'), main, `${css}.d{--p:2000px}`, {passed}), 'set by the child from the parent\'s');
  holds(check(frame(''), main, css, {passed}), 'not set');
  holds(check(frame('.f{--w:8px}'), main, css, {passed}), 'set by the child, and it fits');
});

const small = '<button type="button" class="b" aria-label="x"></button>', smallCSS = '.b{display:block;width:20px;height:20px;padding:0;border:0}';
const large = '<button type="button" class="k">y</button>', largeCSS = '.k{display:block;width:60px;height:40px;padding:0;border:0}';

test('a target that passes only by its spacing is not verified next to another target', () => {
  const child = {html: `<div class="w">${small}</div>`, css: smallCSS}, bigChild = {html: `<div class="w">${large}</div>`, css: largeCSS};
  for (const [name, t] of [
    ['two children', check(child, c => main(c + c))],
    ['a target of the parent', check(child, c => main(c + large), largeCSS)],
    ['a small target of the parent', check(bigChild, c => main(c + small), smallCSS)],
    ['a target passed to it', check({html: `<div class="w">${small}${slot}</div>`, css: smallCSS}, main, largeCSS, {passed: large})],
  ]) { missed(t, name); assert.ok(t.codes.includes('U_A11Y_CHILD'), `${name}: ${t.codes}`); }
  holds(check(child, main), 'alone');
  holds(check(child, c => main(`${c}<div class="g"></div>${c}`), '.g{height:100px}'), '100px apart');
  holds(check(child, c => main(`${c}<p>text</p>`)), 'beside text');
  holds(check(bigChild, c => main(c + c)), 'large targets');
  holds(check(bigChild, c => main(c + large), largeCSS), 'a large target of the parent');
});

test('a grandchild\'s small target is known to the page', () => {
  const Leaf = summarize('Leaf', {html: `<div class="w">${small}</div>`, css: smallCSS});
  const Mid = summarize('Mid', {html: `<section>${tag('Leaf')}</section>`, summaries: {Leaf}});
  const page = html => analyzeStates({states: states(html), css: ''}, {...options, viewport, summaries: {Mid}});
  assert.equal(page(main(tag('Mid'))).status, 'verified');
  assert.notEqual(page(main(tag('Mid') + tag('Mid'))).status, 'verified');
});

test('an id two placed components render is a duplicate', () => {
  const child = {html: '<div id="a">x</div>'};
  for (const [name, t] of [
    ['two children', check(child, c => main(c + c))],
    ['the parent and a child', check(child, c => main(`${c}<p id="a">y</p>`))],
    ['the child and what is passed to it', check({html: `<section id="a">${slot}</section>`}, main, '', {passed: '<p id="a">y</p>'})],
  ]) { missed(t, name); assert.ok(t.codes.includes('E_A11Y_DUPLICATE_ID'), `${name}: ${t.codes}`); assert.equal(t.r.status, 'violated', name); }
  holds(check(child, c => main(`${c}<p id="b">y</p>`)), 'another id');
  // An id only some states of the child render: whether both do is not known.
  const some = inferSummary(analyzeStates({states: [{html: '<div id="a">x</div>', choices: {open: true}}, {html: '<div>x</div>', choices: {open: false}}], css: ''}, {...options, host}), {component: 'C', css: pageCSS});
  const r = analyzeStates({states: states(main(tag('C') + tag('C'))), css: ''}, {...options, viewport: {min: 320, max: 1200}, summaries: {C: some}});
  assert.equal(r.status, 'unknown', JSON.stringify(codes(r)));
  assert.ok(codes(r).includes('U_A11Y_CHILD'));
  // Through a component between them.
  const Leaf = summarize('Leaf', child), Mid = summarize('Mid', {html: `<section>${tag('Leaf')}</section>`, summaries: {Leaf}});
  assert.equal(analyzeStates({states: states(main(`${tag('Mid')}<p id="a">y</p>`)), css: ''}, {...options, viewport, summaries: {Mid}}).status, 'violated');
});

test('a child that paints or takes the pointer outside its own box is not verified over what is there', () => {
  const over = (more = '', box = '') => ({html: '<div class="c"><div class="v"></div></div>', css: `.c{position:relative;height:10px;${box}}.v{position:absolute;top:0;left:0;width:100%;height:60px;background:#fff;${more}}`});
  const button = c => main(c + large);
  for (const [name, t] of [
    ['a control', check(over(), button, largeCSS)],
    ['text', check(over(), c => main(`${c}<p>hello</p>`))],
    ['invisible', check(over('background:none'), button, largeCSS)],
    ['beside it', check(over('left:100%'), c => `<main class="r"><div class="h">${c}</div><div class="h">${large}</div></main>`, `${largeCSS}.r{display:flex}.h{flex:1;min-width:0}`)],
  ]) { missed(t, name); assert.ok(t.codes.includes('U_A11Y_CHILD'), `${name}: ${t.codes}`); }
  holds(check(over(), main), 'alone');
  holds(check(over(), c => main(`${c}<div class="g"></div>${large}`), `${largeCSS}.g{height:100px}`), 'far from it');
  holds(check(over('', 'height:60px'), button, largeCSS), 'inside its own box');
  // What its own box clips is not outside it.
  assert.deepEqual(summarize('C', over('', 'overflow:hidden')).placement.outset, {top: 0, right: 0, bottom: 0, left: 0});
  assert.deepEqual(summarize('C', over()).placement.outset, {top: 0, right: 0, bottom: 50, left: 0});
  holds(check(over('pointer-events:none;background:none'), button, largeCSS), 'no paint and no pointer');
  // Two children: one paints outside its box, over the other.
  const D = summarize('D', {html: `<div>${large}</div>`, css: largeCSS}), C = summarize('C', over());
  assert.notEqual(analyzeStates({states: states(main(tag('C') + tag('D'))), css: ''}, {...options, viewport, summaries: {C, D}}).status, 'verified');
  // Through a component between them.
  const Mid = summarize('Mid', {html: `<section>${tag('C')}</section>`, summaries: {C}});
  assert.notEqual(analyzeStates({states: states(main(tag('Mid') + large)), css: largeCSS}, {...options, viewport, summaries: {Mid}}).status, 'verified');
});

test('a box of the parent over any part of the child is not verified; one behind it is', () => {
  const child = {html: '<div class="r"><div class="g"></div><p>text</p></div>', css: '.g{height:80px}.r{background:#fff;color:#222}'};
  // (The child is 104px tall; the layer covers its last 30px, where its text is.)
  const page = c => `<main>${c}<div class="o"><div class="v"></div></div></main>`, css = '.o{position:relative;height:10px}.v{position:absolute;bottom:0;left:0;width:100%;height:40px;background:#fff}';
  const t = check(child, page, css);
  missed(t, 'over its end');
  assert.ok(t.codes.includes('U_A11Y_CHILD'), `${t.codes}`);
  holds(check(child, page, css.replace('height:40px', 'height:10px')), 'beside it');
  holds(check(child, page, `${css}.v{background:none;pointer-events:none}`), 'no paint and no pointer');
  holds(check(child, c => `<main class="m"><div class="bg"></div>${c}</main>`, '.m{position:relative;z-index:0}.bg{position:absolute;inset:0;z-index:-1}'), 'behind it');
});

test('a child whose control moves outside its box on focus is not verified under a box there', () => {
  const child = {html: '<div class="r"><button type="button" class="f">y</button></div>', css: '.r{position:relative;height:24px}.f{position:absolute;top:0;left:0;width:60px;height:24px;padding:0;border:0}.f:focus{top:60px}'};
  assert.equal(summarize('C', child).placement.outset.bottom, 60);
  missed(check(child, c => main(`${c}<div class="o"></div>`), '.o{position:relative;z-index:5;height:100px;background:#fff}'), 'focus');
});

test('without the viewport\'s height, a child\'s small target and its ids are still judged', () => {
  const inline = {min: 320, max: 1200};
  const page = (summary, html, css = '') => analyzeStates({states: states(html), css}, {...options, viewport: inline, summaries: {C: summary}});
  const target = summarize('C', {html: `<div class="w">${small}</div>`, css: smallCSS});
  assert.equal(page(target, main(tag('C') + tag('C'))).status, 'unknown');
  // What is passed is rendered twice.
  const twice = summarize('C', {html: `<section>${slot}${slot}</section>`});
  const r = page(twice, main(tag('C', '<p id="a">y</p>')));
  assert.notEqual(r.status, 'verified', JSON.stringify(codes(r)));
});

test('a rule whose attribute value has :root in it may still style the child', () => {
  missed(check({html: '<div class="t" data-x="]:root"></div>', css: '.t{height:10px}'}, main, '.t[data-x="]:root"]{width:2000px}'), 'a quoted :root');
});

test('a custom property whose fallback is a keyword is still read', () => {
  // --a is the page's 10px while --missing is not set, and --missing's value where the parent sets it.
  const child = {html: '<div class="r"><div class="i"></div></div>', css: '.i{--a:var(--missing,inherit);height:10px;width:var(--a,10px)}'};
  const more = {pageCSS: `${pageCSS}:root{--a:10px}`};
  missed(check(child, main, '.d{--missing:2000px}', more), 'the fallback\'s property');
  holds(check(child, main, '', more), 'not set');
});

test('an id passed to a slot only some states render is not a certain duplicate; to one every state renders twice, it is', () => {
  const all = {...options, host}, page = '<p id="a">y</p>';
  const some = inferSummary(analyzeStates({states: [{html: `<section>${slot}</section>`, choices: {open: true}}, {html: '<section></section>', choices: {open: false}}], css: ''}, all), {component: 'C', css: pageCSS});
  const run = summary => codes(analyzeStates({states: states(`<main>${tag('C', page)}<p id="a">z</p></main>`), css: ''}, {...options, viewport: {min: 320, max: 1200}, summaries: {C: summary}}));
  assert.ok(!run(some).includes('E_A11Y_DUPLICATE_ID') && run(some).includes('U_A11Y_CHILD'), `${run(some)}`);
  assert.ok(run(summarize('C', {html: `<section>${slot}</section>`})).includes('E_A11Y_DUPLICATE_ID'));
  const twice = analyzeStates({states: states(main(tag('C', page))), css: ''}, {...options, viewport: {min: 320, max: 1200}, summaries: {C: summarize('C', {html: `<section>${slot}${slot}</section>`})}});
  assert.ok(codes(twice).includes('E_A11Y_DUPLICATE_ID'), `${codes(twice)}`);
});

test('a summary made before the custom properties were recorded is not taken to read none', () => {
  const summary = structuredClone(summarize('C', {html: '<div class="t"></div>', css: '.t{height:10px;padding-left:var(--w,0px)}'}));
  delete summary.root.custom;
  const r = analyzeStates({states: states(main(tag('C'))), css: '.d{--w:2000px}'}, {...options, viewport, summaries: {C: summary}});
  assert.equal(r.status, 'unknown');
});
