import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {verifyMotion} from '../tools/rule-catalog/signal-motion.mjs';

const read = name => readFileSync(new URL('../examples/browser/signal/' + name, import.meta.url), 'utf8');

test('each shipped keyframe passes the layout-shift verifier on a visible box with a following sibling', () => {
  const result = verifyMotion(read('station.css'), read('motion.css'));
  assert.deepEqual(result.map(x => x.name).sort(), ['acquire', 'carrier', 'sweep']);
  assert(result.every(x => x.status === 'verified'));
});

test('a layout animation and a transition outside the motion sheet fail the build', () => {
  const motion = read('motion.css');
  assert.throws(() => verifyMotion('', motion.replace('opacity: 0.2', 'margin-top: 60px')), /margin-top|ANIMATION_SHIFT/);
  assert.throws(() => verifyMotion('.menu {transition: all 1s}', motion), /transition/);
});
