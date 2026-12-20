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
    assert.doesNotMatch(values.stdout, /U_TSRX_FOR_KEYED_ITEM/, args.join(' ') + values.stdout + values.stderr);
    assert.notEqual(values.status, 2, values.stderr);
  }
});

test('--target with a name it does not know is a usage error', () => {
  const r = run('--target', 'vue', file);
  assert.equal(r.status, 2);
  assert.match(r.stderr, /--target takes solid, react, isle; got vue/);
});
