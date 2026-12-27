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
