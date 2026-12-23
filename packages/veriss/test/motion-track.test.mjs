import assert from 'node:assert/strict';
import {test} from 'vite-plus/test';
import {createMotionTrack} from 'veriss/motion';

test('sequence, hold, reverse seek and an instantaneous change share half-open boundaries', () => {
  const track = createMotionTrack(10, [
    {duration: 2, to: 20, tag: 'out'}, {duration: 3, tag: 'hold'},
    {duration: 0, to: 30}, {duration: 2, to: 10, tag: 'back'},
  ]);
  assert.equal(track.duration, 7);
  assert.deepEqual(track.segments.map(s => [s.start,s.end]), [[0,2],[2,5],[5,7]]);
  for (const [time, value, tag, done] of [
    [-1,10,'out',false], [1,15,'out',false], [5,30,'back',false], [6,20,'back',false],
    [9,10,null,true], [2,20,'hold',false], [4,20,'hold',false], [1,15,'out',false],
  ]) assert.deepEqual(track.sample(time), {value, tag, done});
});

test('parallel tracks can be sampled on one clock with overlapping, eased and discrete steps', () => {
  const a = createMotionTrack(0, [{duration: 4, to: 1, easing: 'smoothstep'}]);
  const b = createMotionTrack(0, [{duration: 2, to: 1, easing: 'step-end'}]);
  assert.equal(a.sample(1).value, 0.15625);
  assert.equal(b.sample(1).value, 0);
  assert.equal(b.sample(2).value, 1);
  assert.deepEqual(createMotionTrack(1, [{duration:0,to:2}]).sample(0), {value:2,tag:null,done:true});
  assert.deepEqual(createMotionTrack(3, []).sample(10), {value:3,tag:null,done:true});
});

test('invalid tracks and sample times fail explicitly', () => {
  for (const step of [{duration:-1}, {duration:NaN}, {duration:1,to:Infinity}, {duration:1,easing:'typo'}]) {
    assert.throws(() => createMotionTrack(0, [step]), RangeError);
  }
  assert.throws(() => createMotionTrack(Infinity, []), RangeError);
  assert.throws(() => createMotionTrack(0, []).sample(NaN), RangeError);
});
