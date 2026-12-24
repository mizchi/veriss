import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync, readFileSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {execFileSync} from 'node:child_process';
import {unpackSkeleton} from '../packages/veriss/src/skeleton-unpack.ts';
import {browserModule} from '../tools/browser-module.mjs';

test('the Pages build publishes the catalog, comparison specimens and a real packed route', t => {
  const out = mkdtempSync(join(tmpdir(), 'veriss-pages-'));
  t.after(() => rmSync(out, {recursive: true, force: true}));
  execFileSync(process.execPath, ['tools/rule-catalog/build-page.mjs', out]);
  const read = path => readFileSync(join(out, path), 'utf8');
  const index = read('index.html');
  assert.match(index, /href="examples\/#spa-skeleton"/);
  assert.match(index, /id="case-overflow"/);
  assert.match(index, /E_A11Y_CONTRAST/);
  assert.match(index, /id="13-検査しないものunknown"/);
  assert.match(read('examples/index.html'), /id="spa-skeleton"/);
  assert.ok(index.includes('href="examples/modal/"'));
  assert.ok(read('examples/index.html').includes('href="modal/"'));
  assert.ok(index.includes('href="examples/diff/"'));
  assert.ok(read('examples/index.html').includes('href="diff/"'));
  assert.ok(index.includes('href="examples/press/"'));
  assert.ok(read('examples/index.html').includes('href="press/"'));
  assert.match(read('examples/press/index.html'), /src="\.\/app\.mjs"/);
  assert.ok(read('examples/press/app.css').includes('.print'));
  assert.match(read('examples/press/studio.css'), /animation:screen 420ms/);
  const diff = JSON.parse(read('examples/diff/results.json'));
  assert.deepEqual(diff.variants.head.shots,[{width:400,height:140}]);
  assert.equal(diff.variants['breakpoint-408'].status,'equal');
  const modal = read('examples/modal/index.html');
  for (const [id, code] of [['position', 'W_CSS_DIALOG_NOT_CENTRED'], ['closed', 'W_LAYOUT_DIALOG_CLOSED_SHOWN']]) {
    assert.ok(index.includes(`href="examples/modal/#${id}"><code>${code}</code>`));
    assert.ok(modal.includes(`id="${id}"`));
    assert.ok(modal.includes(code));
  }
  assert.match(index, /href="examples\/signal\/"/);
  assert.match(read('examples/index.html'), /href="signal\/"/);
  assert.match(read('examples/signal/index.html'), /3 <small>keyframes/);
  assert.match(read('examples/signal/motion.css'), /prefers-reduced-motion: no-preference/);
  assert.match(read('examples/signal/motion.css'), /#receiver\.playing \.sky\[aria-hidden="true"\] \.fx-carrier/);
  const plan = unpackSkeleton(JSON.parse(read('examples/route.json')));
  assert.equal(plan.parts, 2);
  assert.match(plan.css, /16cqw/);
  assert.equal(read('examples/runtime.mjs'), browserModule('runtime'));
});
