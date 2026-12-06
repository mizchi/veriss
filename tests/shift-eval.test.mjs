// tools/shift-eval/compare.mjs: veriss's predicted layout shift of one change against Chromium's measurement. A box that
// moved without being predicted, or a score above the predicted bound, is unsound (a veriss bug); a predicted move that
// did not happen is imprecise; an analysis that decided nothing is unknown.
import test from 'node:test';
import assert from 'node:assert/strict';
import {compareShift} from '../tools/shift-eval/compare.mjs';

const predicted = (moved, scoreBound, status = 'violated') => ({status, moved, scoreBound});
const measured = (moved, score) => ({moved, score});

test('the same moved boxes and a score within the bound agree', () => {
  assert.deepEqual(compareShift(predicted(['P/0/1', 'P/0/2'], 0.0097), measured(['P/0/1', 'P/0/2'], 0.0095)),
    {verdict: 'ok', unpredicted: [], unmeasured: [], scoreOver: null});
  assert.equal(compareShift(predicted([], null, 'verified'), measured([], 0)).verdict, 'ok');
});

test('a box that moved without a prediction is unsound', () => {
  const r = compareShift(predicted(['P/0/1'], 0.01), measured(['P/0/1', 'P/0/2'], 0.005));
  assert.equal(r.verdict, 'unsound');
  assert.deepEqual(r.unpredicted, ['P/0/2']);
  // A verified page that shifted is unsound too.
  assert.equal(compareShift(predicted([], null, 'verified'), measured(['P/0/1'], 0.01)).verdict, 'unsound');
});

test('a score above the bound is unsound; equal within rounding is not', () => {
  const r = compareShift(predicted(['P/0/1'], 0.01), measured(['P/0/1'], 0.012));
  assert.equal(r.verdict, 'unsound');
  assert.ok(Math.abs(r.scoreOver - 0.002) < 1e-12);
  assert.equal(compareShift(predicted(['P/0/1'], 0.01), measured(['P/0/1'], 0.01 + 1e-12)).verdict, 'ok');
});

test('a predicted move that did not happen is imprecise', () => {
  const r = compareShift(predicted(['P/0/1', 'P/0/2'], 0.02), measured(['P/0/1'], 0.01));
  assert.equal(r.verdict, 'imprecise');
  assert.deepEqual(r.unmeasured, ['P/0/2']);
});

test('an undecided analysis is unknown, whatever was measured', () => {
  assert.equal(compareShift(predicted([], null, 'unknown'), measured(['P/0/1'], 0.01)).verdict, 'unknown');
  // Unless it predicted moves that are contradicted: still unsound.
  assert.equal(compareShift(predicted(['P/0/1'], 0.001, 'unknown'), measured(['P/0/1'], 0.01)).verdict, 'unsound');
});

test('a hover the pointer lost (the box moved from under it) is unstable, not compared with the one-change bound', () => {
  const r = compareShift(predicted(['P/0/1'], 0.001), {moved: [], score: 0.004, held: false});
  assert.equal(r.verdict, 'unstable');
});

test('a report violated by an unsized image but with Unknowns left is an unknown prediction', async () => {
  const {predictShift} = await import('../tools/shift-eval/predict.mjs');
  const c = {html: '<html lang="en"><body><main class="m"><img src="x.png" alt="x"><div class="t"></div><div class="b"></div></main></body></html>',
    css: '*{margin:0}html,body,.m{display:block}.m>div{height:40px}.t:hover{height:60px}', width: 390, height: 700};
  const p = predictShift(c, 'P/0/0/1');
  assert.ok(p.unknown.length, 'the case leaves an Unknown');
  assert.equal(p.status, 'unknown');
});

test('a moved set read from LayoutShift sources (at most five nodes) proves no imprecision, but still catches an unpredicted move', () => {
  assert.equal(compareShift(predicted(['P/0/1', 'P/0/2'], 0.02), {moved: ['P/0/1'], score: 0.01, partialMoved: true}).verdict, 'ok');
  assert.equal(compareShift(predicted(['P/0/1'], 0.02), {moved: ['P/0/3'], score: 0.01, partialMoved: true}).verdict, 'unsound');
});

test('the largest session window: entries under 1 s apart, a window at most 5 s long', async () => {
  const {largestSessionWindow} = await import('../tools/shift-eval/measure.mjs');
  assert.equal(largestSessionWindow([]), 0);
  // 0.1 every 500 ms for 7 s: a window holds the entries of 5 s (t = 0 … 4500, ten), then a new one starts.
  const steady = Array.from({length: 15}, (_, i) => ({t: i * 500, value: 0.1}));
  assert.ok(Math.abs(largestSessionWindow(steady) - 1.0) < 1e-12);
  // A gap of 1 s or more ends a window.
  assert.ok(Math.abs(largestSessionWindow([{t: 0, value: 0.3}, {t: 1000, value: 0.2}, {t: 1500, value: 0.2}]) - 0.4) < 1e-12);
});

test('an animation report violated by an unsized image but with Unknowns left is an unknown prediction', async () => {
  const {predictAnimation} = await import('../tools/shift-eval/predict.mjs');
  const c = {html: '<html lang="en"><body><main class="m"><img src="x.png" alt="x"><div class="t"></div><div class="b"></div></main></body></html>',
    css: '*{margin:0}html,body,.m{display:block}.m>div{height:40px}@keyframes k{to{height:60px}}.t{animation:k 1s infinite}', width: 390, height: 700};
  const p = predictAnimation(c, 'P/0/0/1');
  assert.ok(p.unknown.length, 'the case leaves an Unknown');
  assert.equal(p.status, 'unknown');
});
