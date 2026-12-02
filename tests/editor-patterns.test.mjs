import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { compilePatterns } from '../tools/rule-catalog/editor-patterns.mjs';
import { patterns, duration, meterAt } from '../examples/browser/signal/patterns/program.mjs';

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
