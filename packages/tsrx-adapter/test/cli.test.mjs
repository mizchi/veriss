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

test('--component names the one to check in a module that exports several', () => {
  const two = join(dir, 'Two.tsrx');
  writeFileSync(two, `import { track } from 'isle';
export function Wide() @{
  <div class="wide">
    <div class="w" />
    <style>.wide { display: grid; } .w { width: 600px; }</style>
  </div>
}
export function Narrow() @{
  <div class="narrow">
    <div class="n" />
    <style>.narrow { display: grid; } .n { width: 100px; }</style>
  </div>
}
`);
  const unnamed = run('--format', 'json', two);
  assert.match(unnamed.stdout, /U_TSRX_COMPONENT/, unnamed.stdout + unnamed.stderr);
  const wide = run('--component', 'Wide', '--format', 'json', two);
  assert.equal(wide.status, 1, wide.stdout + wide.stderr);
  assert.ok(JSON.parse(wide.stdout).some(f => f.severity === 'error'), wide.stdout);
  const narrow = run('--component=Narrow', '--format', 'json', two);
  assert.equal(narrow.status, 0, narrow.stdout + narrow.stderr);
  assert.ok(!JSON.parse(narrow.stdout).some(f => /^(U_TSRX_COMPONENT|E_)/.test(f.code)), narrow.stdout);
  const missing = run('--component', 'Nope', '--format', 'json', two);
  assert.ok(JSON.parse(missing.stdout).some(f => f.code === 'U_TSRX_COMPONENT' && /Nope/.test(f.message)), missing.stdout + missing.stderr);
});

test('--component without a name is a usage error', () => {
  const r = run(file, '--component');
  assert.equal(r.status, 2);
  assert.match(r.stderr, /--component takes the name of a component/);
});
