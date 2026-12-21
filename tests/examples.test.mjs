// The examples under examples/ are the guide's worked cases (docs/guide/). Each example's package.json scripts are run
// as npm would run them (sh, node_modules/.bin on PATH): `check:broken` must print exactly expected.txt and exit 1,
// `check` (the fixed components) must report no error and no warning and exit 0, and the README's table must name
// exactly the error and warning codes each broken component gets, so neither the docs nor the expected output drift.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {readFileSync, readdirSync} from 'node:fs';
import {join, delimiter} from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const examples = ['svelte', 'vue', 'linaria', 'solid', 'tsrx'];

const run = (dir, script) => {
  const {scripts} = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8'));
  assert.ok(scripts?.[script], `${dir}: no "${script}" script`);
  const r = spawnSync('sh', ['-c', scripts[script]], {cwd: dir, encoding: 'utf8', env: {...process.env, PATH: `${join(dir, 'node_modules/.bin')}${delimiter}${process.env.PATH}`}});
  return {status: r.status, stdout: r.stdout, stderr: r.stderr};
};

// Error and warning codes per file in the text output: "src/broken/X.svelte:12  error    CODE  …" (or file:line:column).
const codesByFile = text => {
  const out = new Map();
  for (const m of text.matchAll(/^src\/broken\/([^:\s]+)(?::\d+){0,2}\s+(?:error|warning)\s+(\S+)/gm)) {
    if (!out.has(m[1])) out.set(m[1], new Set());
    out.get(m[1]).add(m[2]);
  }
  return out;
};

// README rows: | `File.svelte` | … | `CODE`, `CODE` | — the codes named for each broken file (a CSS module's included).
const codesInReadme = text => {
  const out = new Map();
  for (const line of text.split('\n')) {
    const m = /^\|\s*`([^`]+\.(?:svelte|vue|tsx|tsrx|module\.css))`\s*\|/.exec(line);
    if (!m) continue;
    out.set(m[1], new Set([...line.matchAll(/`([EW]_[A-Z0-9_]+)`/g)].map(c => c[1])));
  }
  return out;
};

for (const name of examples) {
  const dir = join(root, 'examples', name);

  test(`examples/${name}: every broken component has its fixed version`, () => {
    const list = d => readdirSync(join(dir, 'src', d)).sort();
    assert.deepEqual(list('broken'), list('fixed'));
  });

  test(`examples/${name}: check:broken prints expected.txt and exits 1`, () => {
    const r = run(dir, 'check:broken');
    assert.equal(r.stdout, readFileSync(join(dir, 'expected.txt'), 'utf8'), r.stderr);
    assert.equal(r.status, 1);
  });

  test(`examples/${name}: check (the fixed components) reports no error or warning and exits 0`, () => {
    const r = run(dir, 'check');
    assert.match(r.stdout, /^0 error\(s\), 0 warning\(s\), \d+ not checked or assumed$/m, r.stdout);
    assert.doesNotMatch(r.stdout, /^\S+\s+(?:error|warning)\s/m);
    assert.equal(r.status, 0);
  });

  test(`examples/${name}: the README names exactly the codes each broken component gets`, () => {
    const expected = codesByFile(readFileSync(join(dir, 'expected.txt'), 'utf8'));
    const readme = codesInReadme(readFileSync(join(dir, 'README.md'), 'utf8'));
    for (const file of readdirSync(join(dir, 'src', 'broken'))) {
      assert.ok(readme.has(file), `README.md has no row for ${file}`);
      assert.deepEqual([...readme.get(file)].sort(), [...(expected.get(file) ?? [])].sort(), file);
    }
  });
}

// examples/svelte-app is one app, not broken/fixed pairs: its `check` runs veriss-svelte once per place a component is
// rendered in (the root on the page, the children in App's main, the card in a list cell) and must report no error and
// no warning in any of them.
test('examples/svelte-app: check reports no error or warning for any component and exits 0', () => {
  const r = run(join(root, 'examples', 'svelte-app'), 'check');
  const summaries = r.stdout.match(/^\d+ error\(s\), \d+ warning\(s\), \d+ not checked or assumed$/gm) ?? [];
  assert.equal(summaries.length, 3, r.stdout + r.stderr);
  for (const line of summaries) assert.match(line, /^0 error\(s\), 0 warning\(s\)/);
  assert.doesNotMatch(r.stdout, /^\S+\s+(?:error|warning)\s/m);
  assert.match(r.stderr, /BookCard\.svelte: \d+ states/);
  assert.equal(r.status, 0);
});

// examples/vue-app: an app, not broken/fixed pairs. Its components must stay free of errors and warnings, and the
// only things left not checked are the ones REPORT.md justifies (what the children's summaries do not decide, and the
// tag chips' length domain).
test('examples/vue-app: check reports no error or warning, and only the justified Unknowns', () => {
  const dir = join(root, 'examples', 'vue-app');
  const r = run(dir, 'check');
  assert.match(r.stdout, /^0 error\(s\), 0 warning\(s\), \d+ not checked or assumed$/m, r.stdout);
  assert.doesNotMatch(r.stdout, /^\S+\s+(?:error|warning)\s/m);
  const unknowns = [...r.stdout.matchAll(/^(\S+?)(?::\d+)?\s+info\s+(U_\w+)/gm)].map(m => `${m[1]} ${m[2]}`);
  assert.deepEqual([...new Set(unknowns)].sort(), ['src/App.vue U_A11Y_CHILD', 'src/App.vue U_LAYOUT_CHILD_SIZE', 'src/App.vue U_LAYOUT_NOSHIFT', 'src/components/BookCard.vue U_LAYOUT_FLEX', 'src/components/BookCard.vue U_LAYOUT_INTRINSIC', 'src/components/BookList.vue U_VUE_COMPONENT']);
  assert.equal(r.status, 0);
});
