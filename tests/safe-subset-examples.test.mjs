import test from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';

// examples/safe-subset: components written to docs/safe-subset.md, each with its host, in the page of page.css. The lint finds nothing in them
// and leaves nothing Unknown, except the gaps named here (each to be removed when the analysis covers it).
const root = fileURLToPath(new URL('..', import.meta.url));
const names = ['AppHeader', 'Breadcrumbs', 'Button', 'CardGrid', 'DataTable', 'Dialog', 'Field', 'MediaCard', 'Pagination', 'SidebarLayout', 'Tabs', 'TagList'];
const gaps = {};

test('the safe-subset examples lint clean; what is left Unknown is only the named gaps', () => {
  const out = execFileSync(process.execPath, ['tools/css-lint.mjs', '--format', 'json', '--page-css', 'examples/safe-subset/page.css', '--font', 'Roboto=packages/veriss/text-metrics/fixtures/roboto-variable.ttf', ...names.map(n => `examples/safe-subset/svelte/${n}.svelte`)], {cwd: root, encoding: 'utf8', maxBuffer: 1 << 26});
  const findings = JSON.parse(out);
  for (const name of names) {
    const own = findings.filter(f => f.file.endsWith(`/${name}.svelte`));
    const reported = own.filter(f => ['error', 'warning'].includes(f.severity));
    assert.deepEqual(reported.map(f => `${f.code}: ${f.message}`), [], name);
    const unknown = [...new Set(own.filter(f => /^U_/.test(f.code)).map(f => f.code))];
    assert.deepEqual(unknown, gaps[name]?.unknown ?? [], `${name}: ${own.filter(f => /^U_/.test(f.code)).map(f => f.message).join('\n')}`);
    assert.equal(own.some(f => f.code === 'ASSUMPTION' && /sized by assumption/.test(f.message)), Boolean(gaps[name]?.assumed), name);
  }
});
