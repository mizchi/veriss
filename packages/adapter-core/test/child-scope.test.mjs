// ADR-0031 stage 5, the reach of a stylesheet: a child's summary was made with the CSS of its own analysis. A rule of the
// parent's that may style the child's elements by their ancestors (a combinator, a structural pseudo-class), or a rule
// of the parent's own (not the page's) that may style them at all, was not applied there: the child is Unknown. The
// same for the children passed: a rule that reaches them through the child's markup, or one of the child's own, was
// not applied where they were analysed.
import test from 'node:test';
import assert from 'node:assert/strict';
import {analyzeStates, boundary, reachingRules} from '../src/index.mjs';
import {inferSummary} from 'veriss/component-summary';

const viewport = {min: 320, max: 1200};
const card = {html: '<article class="card"><p class="t">Hi</p></article>', css: '.card{padding:0 8px}'}, card0 = card;
const summarize = (component, pageCSS) => inferSummary(analyzeStates(component, {pageCSS, host: {min: 0, max: 1200}, assumeText: true}), {component: 'Card', css: pageCSS + component.css});
const codes = r => r.states.flatMap(s => s.report.diagnostics.map(d => d.code));

test('which rules may reach a set of elements, and which only through their ancestors', () => {
  const elements = [{tag: 'article', classes: ['card']}, {tag: 'p', classes: ['t']}];
  assert.deepEqual(reachingRules('.page p { color: red } .card { margin: 0 } .other { margin: 0 } p:first-child { x: y } div > .t { x: y }', elements, {contextualOnly: true}),
    ['.page p', 'p:first-child', 'div > .t']);
  assert.deepEqual(reachingRules('.page p { color: red } .card { margin: 0 } .other { margin: 0 } span { x: y }', elements), ['.page p', '.card']);
  // A rule the elements were analysed with is taken only by their ancestors or siblings.
  assert.deepEqual(reachingRules('.page p { color: red } .card { margin: 0 }', elements, {shared: reachingRules.keys('.card { margin: 0 }')}), ['.page p']);
});

test('a nested rule is read as the rule it flattens to; a functional pseudo-class requires nothing of the subject', () => {
  const elements = [{tag: 'article', classes: ['card']}, {tag: 'p', classes: ['t']}];
  assert.deepEqual(reachingRules('.page { p { color: red } span { color: red } & .card { x: y } &.card { x: y } }', elements), ['.page p', '.page .card']);
  assert.deepEqual(reachingRules('.page p:is(:not(.excluded), .other) { x: y } .page p:is(.other) { x: y } .page p.other { x: y }', elements), ['.page p:is(:not(.excluded), .other)', '.page p:is(.other)']);
  // An element of a child's own child was analysed with its rules: one of them reaches it only by its ancestors.
  const nested = [{tag: 'p', classes: ['t'], analysedWith: reachingRules.keys('.t { x: y }')}];
  assert.deepEqual(reachingRules('.t { x: y } .t { x: z } .page .t { x: y }', nested), ['.t', '.page .t']);
  assert.deepEqual(reachingRules('.t { x: y }', nested), []);
  // CSS that cannot be read may reach anything.
  assert.equal(reachingRules('.page { p { color: red }', elements).length > 0, true);
});

test('a page rule that reaches the child\'s elements by their ancestors is Unknown; one that does not is not', () => {
  for (const [pageCSS, reaches] of [['*{margin:0} main p{padding:0 400px}', true], ['*{margin:0} main{ p{padding:0 400px} }', true], ['*{margin:0} main span{padding:0 400px}', false], ['*{margin:0} main{ span{padding:0 400px} }', false], ['*{margin:0} p{padding:0 4px}', false]]) {
    const summary = summarize({states: [{html: card.html, choices: {}}], css: card.css}, pageCSS);
    const r = analyzeStates({states: [{html: `<main class="p">${boundary('component', 'Card', undefined, [], [], 1)}</main>`, choices: {}}], css: ''}, {pageCSS, viewport, assumeText: true, summaries: {Card: summary}});
    const e = analyzeStates({states: [{html: `<main class="p">${card.html}</main>`, choices: {}}], css: card.css}, {pageCSS, viewport, assumeText: true});
    if (e.status !== 'verified') assert.notEqual(r.status, 'verified', pageCSS);
    assert.equal(codes(r).includes('U_SUMMARY_SCOPE'), reaches, `${pageCSS}: ${codes(r)}`);
  }
});

test('the parent\'s own rule that may style the child\'s elements is Unknown, even without a combinator', () => {
  const summary = summarize({states: [{html: card.html, choices: {}}], css: card.css}, '*{margin:0}');
  const r = analyzeStates({states: [{html: `<main class="p">${boundary('component', 'Card', undefined, [], [], 1)}</main>`, choices: {}}], css: '.t{padding:0 400px}'},
    {pageCSS: '*{margin:0}', viewport, assumeText: true, summaries: {Card: summary}});
  assert.ok(codes(r).includes('U_SUMMARY_SCOPE'), JSON.stringify(codes(r)));
  assert.notEqual(r.status, 'verified');
});

test('the children passed: a child\'s own rule or a rule through the child\'s markup that may style them is Unknown', () => {
  const frame = {html: `<section class="f">${boundary('slot', 'children', undefined, [], [], 1)}</section>`};
  for (const [css, reaches] of [['.f p{padding:0 400px}', true], ['p{padding:0 400px}', true], ['.f{padding:0 8px}', false]]) {
    const summary = inferSummary(analyzeStates({states: [{html: frame.html, choices: {}}], css}, {pageCSS: '*{margin:0}', host: {min: 0, max: 1200}, assumeText: true}),
      {component: 'Frame', css: `*{margin:0}${css}`});
    const r = analyzeStates({states: [{html: `<main>${boundary('component', 'Frame', undefined, [], [], 1)}<!--isle-children:0--><p class="x">Hi</p><!--/isle-children:0--></main>`, choices: {}}], css: ''},
      {pageCSS: '*{margin:0}', viewport: {...viewport, height: {min: 480, max: 900}}, assumeText: true, summaries: {Frame: summary}});
    assert.equal(codes(r).includes('U_SUMMARY_SCOPE'), reaches, `${css}: ${codes(r)}`);
    if (reaches) assert.notEqual(r.status, 'verified', css);
  }
});

test('where a rule may style the child\'s elements otherwise, the overflow its summary found is Unknown, not violated', () => {
  // The child's p is at least 400px wide; a parent rule that reaches it takes that away.
  const wide = {html: '<article class="card"><p class="t">Hi</p></article>', css: '.t{min-width:400px}'};
  const summary = summarize({states: [{html: wide.html, choices: {}}], css: wide.css}, '*{margin:0}');
  const run = css => analyzeStates({states: [{html: `<main class="p">${boundary('component', 'Card', undefined, [], [], 1)}</main>`, choices: {}}], css},
    {pageCSS: '*{margin:0}', viewport, assumeText: true, summaries: {Card: summary}});
  const expanded = css => analyzeStates({states: [{html: `<main class="p">${wide.html}</main>`, choices: {}}], css: wide.css + css}, {pageCSS: '*{margin:0}', viewport, assumeText: true});
  const reached = 'main .t{min-width:0}';
  assert.equal(expanded(reached).status, 'verified');
  const r = run(reached), rows = r.states.flatMap(st => st.report.diagnostics);
  assert.equal(r.status, 'unknown');
  assert.deepEqual(rows.filter(d => d.severity === 'error').map(d => d.code), [], JSON.stringify(rows.map(d => [d.code, d.severity])));
  assert.ok(rows.some(d => d.code === 'U_LAYOUT_CHILD_HOST' && d.via?.[0]?.code), JSON.stringify(rows));
  // Control: no rule reaches the child, and its overflow is the parent's violation.
  assert.equal(expanded('').status, 'violated');
  assert.equal(run('').status, 'violated');
});

test('where a rule may style the children passed otherwise, the overflow their summary found is Unknown, not violated', () => {
  const frame = {html: `<section class="f">${boundary('slot', 'children', undefined, [], [], 1)}</section>`};
  const run = css => {
    const summary = summarize({states: [{html: frame.html, choices: {}}], css}, '*{margin:0}');
    return analyzeStates({states: [{html: `<main>${boundary('component', 'Card', undefined, [], [], 1)}<!--isle-children:0--><p class="w" data-veriss-src-line="3">x</p><!--/isle-children:0--></main>`, choices: {}}], css: '.w{min-width:400px}'},
      {pageCSS: '*{margin:0}', viewport, assumeText: true, summaries: {Card: summary}});
  };
  const rows = r => r.states.flatMap(st => st.report.diagnostics);
  const reached = run('.f p{min-width:0}');
  assert.deepEqual(rows(reached).filter(d => d.severity === 'error').map(d => d.code), [], JSON.stringify(rows(reached).map(d => [d.code, d.severity])));
  assert.equal(reached.status, 'unknown');
  // Control: the child's CSS does not reach them.
  assert.equal(run('.f{padding:0}').status, 'violated');
});

test('a summary lists the elements of the markup it passes to a child, and of the child, which a rule of a page may reach', () => {
  const frame = summarize({states: [{html: `<section class="f">${boundary('slot', 'children', undefined, [], [], 1)}</section>`, choices: {}}], css: '.f{padding:0}'}, '*{margin:0}');
  const card = summarize({states: [{html: card0.html, choices: {}}], css: card0.css}, '*{margin:0}');
  const wrapperHTML = `<div class="wrap">${boundary('component', 'Frame', undefined, [], [], 1)}<!--isle-children:0--><p class="target">x</p>${boundary('component', 'Card', undefined, [], [], 2)}<!--/isle-children:0--></div>`;
  const wrapper = inferSummary(analyzeStates({states: [{html: wrapperHTML, choices: {}}], css: ''}, {pageCSS: '*{margin:0}', host: {min: 0, max: 1200}, assumeText: true, summaries: {Frame: frame, Card: card}}), {component: 'Wrapper', css: '*{margin:0}'});
  const has = (tag, cls) => wrapper.markup.elements.some(e => e.tag === tag && e.classes.includes(cls));
  assert.ok(has('p', 'target') && has('p', 't'), JSON.stringify(wrapper.markup.elements));
  const r = analyzeStates({states: [{html: `<main class="page">${boundary('component', 'Wrapper', undefined, [], [], 1)}</main>`, choices: {}}], css: ''},
    {pageCSS: '*{margin:0} .page .target{padding:0 400px}', viewport, assumeText: true, summaries: {Wrapper: wrapper}});
  assert.ok(codes(r).includes('U_SUMMARY_SCOPE'), JSON.stringify(codes(r)));
});
