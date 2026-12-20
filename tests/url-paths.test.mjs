// A file URL's pathname is percent-encoded: in a checkout under a directory with a space, `new URL(…, import.meta.url)
// .pathname` names a path that does not exist (models/taffy and models/lean spawned cargo and lake in it). Paths come from
// fileURLToPath. docs/ is left out: it quotes code as it was.
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));

test('no source takes a path from the pathname of an import.meta.url URL', () => {
  const r = spawnSync('git', ['grep', '-n', '-E', String.raw`import\.meta\.url\)\.pathname`, '--', '.', ':!docs', ':!tests/url-paths.test.mjs'], { cwd: root, encoding: 'utf8' });
  // git grep exits 1 when nothing matches, 0 when something does.
  assert.equal(r.status, 1, `use fileURLToPath(new URL(…, import.meta.url)) instead:\n${r.stdout}${r.stderr}`);
});
