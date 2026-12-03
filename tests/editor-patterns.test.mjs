import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { compilePatterns } from '../tools/rule-catalog/editor-patterns.mjs';
import { patterns, duration, meterAt, detents } from '../examples/browser/signal/patterns/program.mjs';

test('the exact timings shipped to the example scenes have explicit coverage', () => {
  const src = 'examples/browser/signal/patterns/';
  const sheet = (name) => readFileSync(src + name, 'utf8');
  const compiled = compilePatterns(sheet('style.css'), sheet('frames.css'));
  assert.equal(patterns.length, 10);
  assert.equal(new Set(patterns.map(p => p.id)).size, patterns.length);
  assert.deepEqual(
    patterns.filter((p) => !p.tracks.length).map((p) => p.id),
    ['instances', 'object', 'iris', 'waveform', 'route'],
  );
  for (const pattern of patterns)
    for (const t of pattern.tracks) {
      assert(compiled.includes(t.name + ' ' + t.ms + 'ms ' + t.ease + ' ' + t.delay + 'ms both'));
      assert(t.ms + t.delay <= duration);
    }
  assert.throws(
    () =>
      compilePatterns('', sheet('frames.css').replace('translateY(80%)', 'translateY(80%);margin-top:32px')),
    /SHIFT|margin-top|violated/,
  );
  assert.deepEqual(meterAt(0), { frequency: 88, gain: 0 });
  assert.deepEqual(meterAt(1), { frequency: 108, gain: 1 });
});

test('the receiver tunes while gain holds, then holds its frequency while gain rises', () => {
  const at = ms => meterAt(ms / duration);
  assert.equal(at(300).gain, 0);
  assert.ok(at(300).frequency > 88);
  assert.equal(at(900).frequency, 108);
  assert.ok(at(900).gain < at(1000).gain);
  assert.deepEqual([0,174,175,350,1400,175].map(ms => detents.sample(ms).value), [0,0,1,2,8,1]);
});
