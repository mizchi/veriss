import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {buildPress} from '../tools/rule-catalog/press.mjs';
import {checkControls} from '../examples/browser/press/check.mjs';

const controls = readFileSync(new URL('../examples/browser/press/PrintAction.svelte', import.meta.url), 'utf8');
test('the print action fits in both Svelte states across the control column width contract', () => {
  const report = checkControls(controls);
  assert.equal(report.status, 'verified');
  assert.deepEqual(report.states.map(s => s.choices.saved).sort(), [false, true]);
});
test('a wide replacement print action supplies a counterexample', () => {
  const broken = controls.replace('width: 100%', 'width: 700px');
  assert.notEqual(broken, controls);
  const report = checkControls(broken);
  assert.equal(report.status, 'violated');
  for (const state of report.states) {
    const error = state.report.diagnostics.find(d => d.code === 'E_LAYOUT_ITEM_SIZE');
    assert.ok(error.witness.available < error.witness.required);
    assert.deepEqual([error.range.min, error.range.max, error.range.maxInclusive], [240, 700, false]);
  }
});

test('a broken component reports its compiler code and source location during the Pages build', async t => {
  const source = mkdtempSync(join(tmpdir(), 'veriss-broken-press-'));
  t.after(() => rmSync(source, {recursive: true, force: true}));
  mkdirSync(join(source, 'press'));
  writeFileSync(join(source, 'press/PrintAction.svelte'), '<script>\n let broken = ;\n</script>');
  await assert.rejects(buildPress(join(source, 'out'), source), /PrintAction.*2:\d+.*js_parse_error/s);
});

test('the courier follows the measured street vertices in either direction', async () => {
  const {measurePath, locateCourier} = await import('../examples/browser/press/trip.mjs');
  const path = [[0,0], [6,8], [36,8]];
  const lengths = measurePath(path);
  assert.deepEqual(lengths, [0,10,40]);
  for (const [distance, vertex, x, y] of [[40,2,36,8], [25,1,21,8], [10,1,6,8], [5,0,3,4], [0,0,0,0]]) {
    assert.deepEqual(locateCourier(path, lengths, distance), {vertex, x, y});
  }
});

test('dispatch schedules preserve the shared road, hold at the bridge and price both delivery choices', async () => {
  const {plates} = await import('../examples/browser/press/art.mjs');
  const {planDelivery, sampleTrip, bridgeWait} = await import('../examples/browser/press/schedule.mjs');
  assert.deepEqual([10, 11, 19, 20].map(bridgeWait), [0, 9, 1, 0]);
  for (const plate of plates) {
    const via = plate.stops[1];
    const end = plate.stops.at(-1).minutes;
    for (const extra of [false, true]) {
      const bridge = planDelivery(plate, 'bridge', extra);
      const bypass = planDelivery(plate, 'bypass', extra);
      assert.deepEqual(bypass.path.slice(0, via.vertex + 1), bridge.path.slice(0, via.vertex + 1));
      assert.deepEqual(bypass.path.at(-1), bridge.path.at(-1));
      assert.notDeepEqual(bridge.path, bypass.path);
      assert.equal(bridge.eta, end + (extra ? 4 + bridge.wait : 0));
      assert.equal(bypass.eta, end + 3 + (extra ? 4 : 0));
      assert.equal(bypass.eta <= bypass.deadline, true);
      assert.equal(bridge.eta > bridge.deadline, extra);
      for (const plan of [bridge, bypass]) {
        assert.equal(sampleTrip(plan, via.minutes).distance, plan.distances[via.vertex]);
        assert.equal(sampleTrip(plan, plan.eta).distance, plan.distances.at(-1));
        let previous = 0;
        for (let t = 0; t <= plan.eta; t += 0.25) {
          const {distance} = sampleTrip(plan, t);
          assert.ok(distance >= previous && distance <= plan.distances.at(-1));
          previous = distance;
        }
        if (extra) assert.equal(sampleTrip(plan, via.minutes + 2).phase, 'load');
      }
      if (extra) {
        const hold = bridge.motion.segments.find(l => l.tag === 'wait');
        assert.ok(hold);
        assert.deepEqual(sampleTrip(bridge, hold.start), sampleTrip(bridge, hold.end - 0.01));
        assert.equal(sampleTrip(bridge, hold.end).phase, 'ride');
      }
    }
  }
});
