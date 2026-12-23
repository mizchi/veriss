import {test} from 'vite-plus/test';
import assert from 'node:assert/strict';
import {observeLayoutShifts} from 'veriss/runtime';

test('observed CLS uses the largest session, excludes recent input and drains pending entries', t => {
  let observer, pending = [];
  class Observer {
    static supportedEntryTypes = ['layout-shift'];
    constructor(callback) { this.emit = entries => callback({getEntries: () => entries}); observer = this; }
    observe(options) { assert.deepEqual(options, {type: 'layout-shift', buffered: true}); }
    takeRecords() { return pending.splice(0); }
    disconnect() { this.closed = true; }
  }
  const original = globalThis.PerformanceObserver;
  t.onTestFinished(() => { globalThis.PerformanceObserver = original; });
  globalThis.PerformanceObserver = Observer;
  const events = [], monitor = observeLayoutShifts({onShift: e => events.push(e)});
  const entry = (startTime, value, hadRecentInput = false) => ({startTime, value, hadRecentInput, sources: []});
  const missing = {x: 0, y: 0, width: 0, height: 0};
  observer.emit([{...entry(0, .125), sources: [{node: null, previousRect: missing, currentRect: missing}]}, entry(500, 1, true), entry(900, .125), entry(1900, .2)]);
  assert.deepEqual(events.map(e => e.cls), [.125, .25, .25]);
  assert.deepEqual(events[0].sources, [{selector: null, line: null, contract: null, target: null, previousRect: missing, currentRect: missing}]);
  assert.throws(() => monitor.assertBudget(.24), error => error.cause === events[0]);
  // A new window begins exactly 5s after 1900, despite gaps shorter than 1s.
  observer.emit([2800, 3700, 4600, 5500, 6400].map(time => entry(time, .125)));
  pending.push(entry(6900, 1));
  assert.throws(() => monitor.assertBudget(.99), /CLS/);
  assert.equal(monitor.cls, 1);
  pending.push(entry(7000, .125));
  monitor.disconnect();
  assert.equal(observer.closed, true);
  assert.equal(monitor.cls, 1.125);
  monitor.assertBudget(1.125);
  assert.throws(() => monitor.assertBudget(NaN), /budget/i);
});

test('unavailable attribution cannot pass a runtime assertion', () => {
  const monitor = observeLayoutShifts();
  assert.equal(monitor.supported, false);
  assert.equal(monitor.cls, null);
  assert.throws(() => monitor.assertBudget(0), /unavailable/);
  monitor.disconnect();
});
