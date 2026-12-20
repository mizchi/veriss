import test from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {mkdtempSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';

const bin = fileURLToPath(new URL('../bin/veriss-tsrx.mjs', import.meta.url));
const run = (...args) => spawnSync(process.execPath, [bin, ...args], {encoding: 'utf8'});

// No import names the target, so without --target the file is read as the Solid target's.
const dir = mkdtempSync(join(tmpdir(), 'veriss-tsrx-cli-'));
const file = join(dir, 'List.tsrx');
writeFileSync(file, `export default function List({ items }: { items: { id: string; title: string }[] }) @{
  <ul>
    @for (const item of items; key item.id) { <li>{item.title}</li> }
  </ul>
}
`);

test('--target picks the dialect a file is read in when its imports do not name one', () => {
  const solid = run('--format', 'json', file);
  assert.match(solid.stdout, /U_TSRX_FOR_KEYED_ITEM/, solid.stdout + solid.stderr);
  for (const args of [['--target', 'isle'], ['--target=react']]) {
    const values = run(...args, '--format', 'json', file);
    assert.equal(values.status, 0, values.stderr);
    const codes = JSON.parse(values.stdout).map(f => `${f.code}: ${f.message}`);
    // read, not failed: a failed analysis is reported as a finding with exit status 0 too
    assert.ok(!codes.some(c => /^(W_LINT_ANALYSIS_FAILED|E_ADAPTER_COMPILE|U_)/.test(c)), args.join(' ') + JSON.stringify(codes));
    // and read in the value dialect: the items are values, checked at the CLI's counts
    assert.ok(codes.includes('ASSUMPTION: items is checked at 0, 2 items'), args.join(' ') + JSON.stringify(codes));
  }
});

test('--target with a name it does not know is a usage error', () => {
  const r = run('--target', 'vue', file);
  assert.equal(r.status, 2);
  assert.match(r.stderr, /--target takes solid, react, isle; got vue/);
});
