// ADR-0031, a child's accessibility in a page: what the child's own check finds reaches the page through its summary,
// at every width where it does not change with the width. A finding that only the child's markup and paint decide (its
// contrast) is the child's; one that depends on where the child is placed (a list item outside a list, a label or an id
// elsewhere) is U_A11Y_CHILD (Unknown) in the parent. A box that stands for a child or the children passed has no known
// tag: a list or a role that requires its children to be of a kind is Unknown over it, not violated. The reference is the
// same markup expanded.
import test from 'node:test';
import assert from 'node:assert/strict';
import {analyzeStates, boundary} from '../src/index.mjs';
import {inferSummary} from 'veriss/component-summary';

const pageCSS = '*{margin:0}';
const options = {pageCSS, accessibility: true, assumeText: true, defaultColors: true};
const viewport = {min: 320, max: 1200};
const host = {min: 0, max: 1200};
const summarize = (name, html, css, more = {}) => inferSummary(analyzeStates({states: [{html, choices: {}}], css}, {...options, host, ...more}), {component: name, css: pageCSS + css});
const page = (html, css, summaries) => analyzeStates({states: [{html, choices: {}}], css}, {...options, viewport, summaries});
const expanded = (html, css) => analyzeStates({states: [{html, choices: {}}], css}, {...options, viewport});
const codes = r => r.states.flatMap(s => s.report.diagnostics.map(d => d.code));
const tag = name => boundary('component', name, undefined, [], [], 1);

test('a grandchild whose contrast does not hold in its parent keeps the page from being verified', () => {
  // Label: dark text with no background of its own. Mid puts it on a dark background.
  const label = summarize('Label', '<p class="t">Hello</p>', '.t{color:#333}');
  const midCSS = '.m{background:#111}';
  const mid = summarize('Mid', `<div class="m">${tag('Label')}</div>`, midCSS, {summaries: {Label: label}});
  assert.ok(mid.accessibility.unknown.some(p => p.reason.code === 'U_A11Y_CHILD'), JSON.stringify(mid.accessibility));
  assert.equal(expanded('<main><div class="m"><p class="t">Hello</p></div></main>', `${midCSS}.t{color:#333}`).status, 'violated');
  const r = page(`<main>${tag('Mid')}</main>`, '', {Mid: mid});
  assert.notEqual(r.status, 'verified');
  assert.ok(codes(r).includes('U_A11Y_CHILD'), JSON.stringify(codes(r)));
  // Control: Mid with no background of its own, where Label's text holds.
  const light = summarize('Mid', `<div class="m">${tag('Label')}</div>`, '', {summaries: {Label: label}});
  assert.equal(page(`<main>${tag('Mid')}</main>`, '', {Mid: light}).status, 'verified');
});

test('a child\'s own contrast violation is a violation of the page', () => {
  const low = summarize('Low', '<p class="t">Hello</p>', '.t{color:#ccc;background:#fff}');
  const r = page(`<main>${tag('Low')}</main>`, '', {Low: low});
  assert.equal(r.status, 'violated');
  assert.ok(codes(r).includes('E_A11Y_CONTRAST'), JSON.stringify(codes(r)));
});

test('a list item component in a list is not a violation; outside one it is not verified', () => {
  const item = summarize('Item', '<li class="t">Hello</li>', '.t{color:#333}');
  assert.equal(expanded('<ul><li class="t">Hello</li></ul>', '.t{color:#333}').status, 'verified');
  const inList = page(`<ul>${tag('Item')}</ul>`, '', {Item: item});
  assert.notEqual(inList.status, 'violated', JSON.stringify(codes(inList)));
  assert.ok(!codes(inList).includes('E_A11Y_LIST'), JSON.stringify(codes(inList)));
  assert.equal(expanded('<div><li class="t">Hello</li></div>', '.t{color:#333}').status, 'violated');
  assert.notEqual(page(`<div>${tag('Item')}</div>`, '', {Item: item}).status, 'verified');
});

test('a list that holds the children passed is Unknown over them; a child that is not li beside them is a violation', () => {
  const list = summarize('List', `<ul class="l">${boundary('slot', 'children', undefined, [], [], 1)}</ul>`, '');
  assert.ok(!list.accessibility.violated.some(p => p.reason.code === 'E_A11Y_LIST'), JSON.stringify(list.accessibility));
  const item = summarize('Item', '<li class="t">Hello</li>', '.t{color:#333}');
  const r = page(`<ul>${tag('Item')}</ul>`, '', {Item: item});
  assert.ok(!codes(r).includes('E_A11Y_LIST'), JSON.stringify(codes(r)));
  // Control: a p beside the child in the list.
  const p = page(`<ul>${tag('Item')}<p>x</p></ul>`, '', {Item: item});
  assert.ok(codes(p).includes('E_A11Y_LIST'), JSON.stringify(codes(p)));
});

test('a definition list and a role that requires its children hold a child component as Unknown, a stray element as a violation', () => {
  const item = summarize('Item', '<div class="t">Hello</div>', '.t{color:#333}');
  for (const [open, close, code] of [['<dl>', '</dl>', 'E_A11Y_DL'], ['<div role="list">', '</div>', 'E_A11Y_ROLE_CHILDREN']]) {
    const r = page(`${open}${tag('Item')}${close}`, '', {Item: item});
    assert.ok(!codes(r).includes(code) && codes(r).includes('U_A11Y_CHILD'), `${open}: ${JSON.stringify(codes(r))}`);
    const stray = page(`${open}${tag('Item')}<p>x</p>${close}`, '', {Item: item});
    assert.ok(codes(stray).includes(code), `${open}: ${JSON.stringify(codes(stray))}`);
  }
});
