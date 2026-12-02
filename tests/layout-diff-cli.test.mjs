import test from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
const bin = fileURLToPath(new URL('../packages/veriss/bin/veriss.mjs', import.meta.url));
const fixtures = fileURLToPath(new URL('../examples/browser/diff/', import.meta.url));
test('the installed diff command reports base/head, candidate fits and integer capture widths', () => {
  const run = spawnSync(process.execPath,[bin,'diff','comparison.json','--json'],{cwd:fixtures,encoding:'utf8'});
  assert.equal(run.status,1,run.stderr);
  const {report,candidates} = JSON.parse(run.stdout);
  assert.deepEqual(report.shots,[{width:400,height:140}]);
  assert.deepEqual(candidates.map(c=>[c.name,c.report.status,c.report.after.status]),[
    ['gap-8','changed','verified'],['breakpoint-408','equal','verified'],
  ]);
});
