import {test} from 'vite-plus/test';
import assert from 'node:assert/strict';
import {paintFacts} from '../src/layout/accessibility.mjs';

// The facts of a frozen style are computed once and shared by every caller: no caller can change what the next one gets.
test('the shared paint facts of a frozen style reject writes, the records inside them included', () => {
  const style = Object.freeze({'border-top-color': 'red', 'animation-name': 'a', 'transition-property': 'opacity', 'transition-duration': '1s'});
  const facts = paintFacts(style);
  assert.equal(paintFacts(style), facts);
  for (const write of [() => { facts.visibility = 'hidden'; }, () => { facts.borderColors.top = 'blue'; }, () => { facts.scrollMargin.top = '1px'; },
    () => { facts.scrollPadding.top = '1px'; }, () => { facts.animations.push({}); }, () => { facts.animations[0].name = 'b'; },
    () => { facts.transitions.push({}); }, () => { facts.transitions[0].property = 'color'; }])
    assert.throws(write, TypeError);
});

test('the paint facts of a style that may still change are computed for each caller', () => {
  const style = {'border-top-color': 'red'};
  const first = paintFacts(style);
  assert.notEqual(paintFacts(style), first);
  first.borderColors.top = 'blue';
  assert.equal(paintFacts(style).borderColors.top, 'red');
});
