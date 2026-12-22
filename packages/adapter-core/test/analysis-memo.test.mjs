// ADR-0032 stage 5: the analyses that make one summary share a memo (createAnalysisMemo, analysisMemo): an analysis
// of the same markup with the same options is made once. The results are those without one.
import test from 'node:test';
import assert from 'node:assert/strict';
import {fileURLToPath} from 'node:url';
import {analyzeStates, createAnalysisMemo} from '../src/index.mjs';
import {loadTextMetrics} from '../../veriss/src/text-node.mjs';

const file = fileURLToPath(new URL('../../veriss/text-metrics/fixtures/roboto-variable.ttf', import.meta.url));
const fonts = {Roboto: {file}};
const textMetrics = await loadTextMetrics({fonts});
const pageCSS = '*{box-sizing:border-box;margin:0}span{display:block}';
const component = {states: [{html: '<div class="c"><span class="name">Hello there</span></div>', choices: {}}], css: '.c{width:60px}.name{font-family:Roboto;font-size:16px;line-height:24px}'};
const options = {pageCSS, viewport: {min: 320, max: 800, height: {min: 600, max: 900}}, assumeText: true, textMetrics, fonts};
const outcome = r => JSON.stringify(r, (k, v) => /^(ms|elapsed|durationMs)$/.test(k) ? undefined : v);

test('an analysis made again with the same memo is read from it, with the result of one without a memo', () => {
  const memo = createAnalysisMemo();
  const first = analyzeStates(component, {...options, analysisMemo: memo});
  const size = memo.results.size;
  assert.ok(size > 0);
  const again = analyzeStates(component, {...options, analysisMemo: memo});
  assert.equal(memo.results.size, size);
  const plain = analyzeStates(component, options);
  assert.equal(outcome(first), outcome(plain));
  assert.equal(outcome(again), outcome(plain));
});

test('a report read from the memo is a copy: a change to one given before does not reach it', () => {
  const memo = createAnalysisMemo();
  const first = analyzeStates(component, {...options, analysisMemo: memo});
  first.states[0].report.diagnostics.push({code: 'X'});
  first.states[0].report.sizes.length = 0;
  assert.equal(outcome(analyzeStates(component, {...options, analysisMemo: memo})), outcome(analyzeStates(component, options)));
});

test('an analysis with other options is another entry', () => {
  const memo = createAnalysisMemo();
  analyzeStates(component, {...options, analysisMemo: memo});
  const size = memo.results.size;
  analyzeStates(component, {...options, viewport: {min: 320, max: 900, height: {min: 600, max: 900}}, analysisMemo: memo});
  assert.ok(memo.results.size > size);
});

test('a prune keeps the entries used since the last one, and drops the rest', async () => {
  const {pruneAnalysisMemo} = await import('../src/index.mjs');
  const memo = createAnalysisMemo();
  analyzeStates(component, {...options, analysisMemo: memo});
  const size = memo.results.size;
  pruneAnalysisMemo(memo);
  assert.equal(memo.results.size, size);
  analyzeStates(component, {...options, viewport: {min: 320, max: 900, height: {min: 600, max: 900}}, analysisMemo: memo});
  pruneAnalysisMemo(memo);
  // Only the second check's entries are left; the first's are made again, as many as before.
  const second = memo.results.size;
  analyzeStates(component, {...options, analysisMemo: memo});
  assert.equal(memo.results.size, second + size);
});
