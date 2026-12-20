// ADR-0031, the child's height: a summary with the root's heights (inferSummary's blocks) gives the child's placeholder
// that height in the parent, so the parent's block axis is checked: where the boxes after it are, its own height, and
// whether a fixed height holds it. The reference is the same markup expanded in the parent.
import test from 'node:test';
import assert from 'node:assert/strict';
import {analyzeStates, boundary} from '../src/index.mjs';
import {inferSummary} from 'veriss/component-summary';

const pageCSS = '*{margin:0}';
// Two 150px items that wrap below 300px: 40px tall there, 20px from 300px on.
const cardHTML = '<div class="w"><i class="a"></i><i class="b"></i></div>';
const cardCSS = '.w{display:flex;flex-wrap:wrap}.a,.b{display:block;width:150px;height:20px}';
const height = {min: 480, max: 900};
const cardOf = (html = cardHTML, css = cardCSS) => {
  const component = {states: [{html, choices: {}}], css};
  return inferSummary(analyzeStates(component, {pageCSS, host: {min: 0, max: 1200}}), {component: 'Card', file: 'Card.tsrx', css: pageCSS + css,
    blocks: analyzeStates(component, {pageCSS, host: {min: 0, max: 1200}, viewport: {min: 0, max: 1200, height}})});
};
const card = cardOf();
const boxes = {'.after': {minInlineSize: 0, intrinsicBlockSize: 10}};
const viewport = {min: 200, max: 1200, height};
const parentHTML = child => `<main class="p">${child}</main><p class="after"></p>`;
const summarized = (css, summary = card) => analyzeStates({states: [{html: parentHTML(boundary('component', 'Card', undefined, [], [], 4)), choices: {}}], css},
  {pageCSS, viewport, boxes, summaries: {Card: summary}});
const expanded = css => analyzeStates({states: [{html: parentHTML(cardHTML), choices: {}}], css: cardCSS + css}, {pageCSS, viewport, boxes});
const codes = r => [...r.findings.map(f => f.code), ...r.states.flatMap(s => s.report.diagnostics.map(d => `${d.code}${d.axis ? `/${d.axis}` : ''}`))];
const afterAt = (r, v) => r.states[0].report.sizes.filter(s => s.box === '.after' && s.range.min <= v && v <= s.range.max).map(s => s.rect.blockStart.constant);

test('the boxes after a child are placed by its height: 40px below 300px, 20px above', () => {
  const r = summarized('');
  assert.equal(r.status, 'verified', JSON.stringify(codes(r)));
  assert.deepEqual([...new Set(afterAt(r, 250))], ['40']);
  assert.deepEqual([...new Set(afterAt(r, 600))], ['20']);
  assert.deepEqual(afterAt(r, 600), afterAt(expanded(''), 600));
});

test('a fixed height too small for the child is a block-axis violation where the expansion has one', () => {
  for (const css of ['.p{height:30px;overflow:hidden}', '.p{max-height:30px;overflow:hidden}', '.p{height:30px}']) {
    const r = summarized(css), e = expanded(css);
    assert.equal(e.status, 'violated', css);
    assert.equal(r.status, 'violated', `${css}: ${JSON.stringify(codes(r))}`);
    const block = r.states[0].report.diagnostics.find(d => d.severity === 'error' && d.axis === 'block');
    assert.ok(block, css);
    assert.deepEqual([block.range.minExact, block.range.maxExact], ['200', '300']);
  }
});

test('a parent that gives the child\'s tag another height (a stretched grid item) is Unknown on the block axis', () => {
  for (const rows of ['30px', '60px']) {
    const r = summarized(`.p{display:grid;grid-template-columns:minmax(0,1fr);grid-template-rows:${rows}}`);
    assert.equal(r.status, 'unknown', rows);
    assert.ok(codes(r).includes('U_LAYOUT_CHILD_SIZE/block'), JSON.stringify(codes(r)));
  }
});

test('summaries never verify what the expansion finds violated or Unknown', () => {
  let verified = 0;
  for (const css of ['', '.p{height:30px;overflow:hidden}', '.p{height:40px}', '.p{height:30px;overflow:auto}', '.p{display:grid;grid-template-columns:minmax(0,1fr);grid-template-rows:30px}',
    '.p{display:grid;grid-template-columns:minmax(0,1fr);grid-template-rows:40px}', '.p{display:flex;flex-direction:column;height:60px}', '.p{padding:5px 0}']) {
    const r = summarized(css), e = expanded(css);
    if (e.status !== 'verified') assert.notEqual(r.status, 'verified', `${css}: expanded ${e.status}`);
    if (r.status === 'verified') verified++;
  }
  assert.ok(verified >= 3, `${verified} verified`);
});

test('control: a summary without heights leaves the parent\'s block axis Unknown', () => {
  const widthsOnly = inferSummary(analyzeStates({states: [{html: cardHTML, choices: {}}], css: cardCSS}, {pageCSS, host: {min: 0, max: 1200}}), {component: 'Card', css: pageCSS + cardCSS});
  const r = summarized('', widthsOnly);
  assert.equal(r.status, 'unknown');
  assert.ok(codes(r).includes('U_LAYOUT_CHILD_SIZE/block'), JSON.stringify(codes(r)));
  // A child whose height follows the viewport's: Unknown too.
  const vh = cardOf('<div class="w"><i class="a"></i></div>', '.a{display:block;height:10vh}');
  assert.ok(codes(summarized('', vh)).includes('U_LAYOUT_CHILD_SIZE/block'));
});

// A frame: a 20px heading over a body with 8px of padding above and below, which renders the children.
const frameHTML = `<section class="f"><h2 class="t"></h2><div class="body">${boundary('slot', 'children', undefined, [], [], 3)}</div></section>`;
const frameCSS = '.t{height:20px}.body{padding:8px 0}';
const frameOf = (css = frameCSS) => {
  const component = {states: [{html: frameHTML, choices: {}}], css};
  return inferSummary(analyzeStates(component, {pageCSS, host: {min: 0, max: 1200}}), {component: 'Frame', file: 'Frame.tsrx', css: pageCSS + css,
    blocks: analyzeStates(component, {pageCSS, host: {min: 0, max: 1200}, viewport: {min: 0, max: 1200, height: {min: 0, max: 100000}}, slotHeights: true, scrollbars: [{name: 'overlay', inlineSize: 0, blockSize: 0}]})});
};
const frame = frameOf();
const withChildren = (content, contentCSS, css = '', summary = frame) => analyzeStates({
  states: [{html: `<main class="p">${boundary('component', 'Frame', undefined, [], [], 9)}${content === null ? '' : `<!--isle-children:0-->${content}<!--/isle-children:0-->`}</main><p class="after"></p>`, choices: {}}],
  css: contentCSS + css}, {pageCSS, viewport, boxes, summaries: {Frame: summary}});
const frameExpanded = (content, contentCSS, css = '') => analyzeStates({states: [{html: `<main class="p"><section class="f"><h2 class="t"></h2><div class="body">${content ?? ''}</div></section></main><p class="after"></p>`, choices: {}}],
  css: frameCSS + contentCSS + css}, {pageCSS, viewport, boxes});

test('a child that renders its children is as tall as its own boxes and the children passed', () => {
  // The height a slot adds is the children's: the summary has it as a coefficient of their height.
  assert.ok(frame.root.block.some(p => p.size?.children === '1'), JSON.stringify(frame.root.block));
  for (const [content, css, at250, at600] of [[null, '', '36', '36'], ['<div class="row"></div>', '.row{height:30px}', '66', '66'], [cardHTML, cardCSS, '76', '56']]) {
    const r = withChildren(content, css);
    assert.equal(r.status, 'verified', `${content}: ${JSON.stringify(codes(r))}`);
    assert.deepEqual([...new Set(afterAt(r, 250))], [at250], content);
    assert.deepEqual([...new Set(afterAt(r, 600))], [at600], content);
    assert.deepEqual(afterAt(r, 600), afterAt(frameExpanded(content, css), 600));
  }
  // Too tall for a 60px parent: violated, as expanded.
  const tight = withChildren('<div class="row"></div>', '.row{height:30px}', '.p{height:60px;overflow:hidden}');
  assert.equal(frameExpanded('<div class="row"></div>', '.row{height:30px}', '.p{height:60px;overflow:hidden}').status, 'violated');
  assert.equal(tight.status, 'violated', JSON.stringify(codes(tight)));
});

test('control: children whose height is not known leave the parent\'s block axis Unknown', () => {
  const r = withChildren('<p class="text">some words</p>', '');
  assert.notEqual(r.status, 'verified', JSON.stringify(codes(r)));
  assert.ok(codes(r).includes('U_LAYOUT_CHILD_SIZE/block'), JSON.stringify(codes(r)));
});

test('beside a child with no heights, which stops the layout, a child with heights is read on the inline axis without failing', () => {
  const widthsOnly = inferSummary(analyzeStates({states: [{html: '<div class="x"></div>', choices: {}}], css: ''}, {pageCSS, host: {min: 0, max: 1200}}), {component: 'Plain', css: pageCSS});
  const r = analyzeStates({states: [{html: `<main class="p">${boundary('component', 'Card', undefined, [], [], 4)}${boundary('component', 'Plain', undefined, [], [], 5)}</main>`, choices: {}}], css: ''},
    {pageCSS, viewport, summaries: {Card: card, Plain: widthsOnly}});
  assert.equal(r.status, 'unknown');
  assert.ok(!codes(r).includes('U_ADAPTER_ANALYSIS'), JSON.stringify(codes(r)));
  assert.ok(codes(r).includes('U_LAYOUT_CHILD_SIZE/block'), JSON.stringify(codes(r)));
});
