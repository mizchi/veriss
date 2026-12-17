// tools/blocker-weights.mjs: the Unknown boxes of a snapshot are removed one by one, each charged with its subtree.
import test from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {mkdtempSync, writeFileSync, readFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {rows} from '../tools/bench-rows.mjs';

test('each Unknown box is charged with its subtree, and the rest of the page is decided', () => {
  const dir = mkdtempSync(join(tmpdir(), 'blocker-weights-'));
  const page = join(dir, 'page.json'), out = join(dir, 'out.json');
  // .cols (with 2 children) uses multi-column layout; .gap uses an unsupported length; the rest is laid out.
  writeFileSync(page, JSON.stringify({
    html: '<html lang="en"><body><main class="m"><div class="ok"></div><div class="cols"><i></i><i></i></div><div class="gap"></div></main></body></html>',
    css: '*{margin:0}html,body,.m{display:grid;grid-template-columns:minmax(0,1fr)}.ok{height:10px}.cols{columns:2}.cols i{display:block;height:4px}.gap{height:10px;margin-left:10%}',
  }));
  execFileSync(process.execPath, [new URL('../tools/blocker-weights.mjs', import.meta.url).pathname, '--out', out, page], {stdio: 'pipe'});
  const result = JSON.parse(readFileSync(out, 'utf8'));
  assert.equal(result.pages[0].status, 'verified');
  // Two reasons: the multi-column box with its 2 children (3) and the margin box (1).
  assert.deepEqual(result.weights.map(w => w.boxes).sort(), [1, 3], JSON.stringify(result.weights));
  assert.equal(result.pages[0].removed, 4);
});

test('one analysis pass counts a shared budget exhaustion once', () => {
  const dir = mkdtempSync(join(tmpdir(), 'blocker-weights-'));
  const page = join(dir, 'page.json'), out = join(dir, 'out.json');
  const fixture = rows(160);
  // Many attribute selectors share a tag key, as in a stylesheet with broad candidate sets.
  const candidates = Array.from({length: 1300}, (_, i) => `div[data-field-${i}]{color:#111}`).join('');
  writeFileSync(page, JSON.stringify({
    html: `<html lang="en"><body>${fixture.html.replace(/>To do<|>Task \d+</g, '><')}</body></html>`,
    css: fixture.css + candidates,
  }));
  const stdout = execFileSync(process.execPath, [new URL('../tools/blocker-weights.mjs', import.meta.url).pathname,
    '--steps', '1', '--out', out, page], {encoding: 'utf8', stdio: 'pipe'});
  const result = JSON.parse(readFileSync(out, 'utf8'));
  assert.equal(result.pages[0].status, 'unknown');
  assert.equal(result.limits.length, 1);
  assert.match(stdout, /U_LAYOUT_LIMIT: 1 hits on 1 pages/);
});

test('pages analysed in parallel report what one at a time does, in the order of the files', () => {
  const dir = mkdtempSync(join(tmpdir(), 'blocker-weights-'));
  // The first page takes longer (160 rows) than the second, so a worker finishes the second first.
  const fixture = rows(160), slow = join(dir, 'slow.json'), fast = join(dir, 'fast.json');
  writeFileSync(slow, JSON.stringify({html: `<html lang="en"><body>${fixture.html}</body></html>`, css: fixture.css}));
  writeFileSync(fast, JSON.stringify({html: '<html lang="en"><body><main class="m"><div class="gap"></div></main></body></html>',
    css: '*{margin:0}html,body,.m{display:grid;grid-template-columns:minmax(0,1fr)}.gap{height:10px;margin-left:10%}'}));
  const run = jobs => {
    const out = join(dir, `out-${jobs}.json`);
    execFileSync(process.execPath, [new URL('../tools/blocker-weights.mjs', import.meta.url).pathname, '--jobs', String(jobs), '--out', out, slow, fast], {encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe']});
    return readFileSync(out, 'utf8');
  };
  const parallel = run(2), single = run(1);
  assert.deepEqual(JSON.parse(parallel).pages.map(p => p.file), [slow, fast]);
  assert.equal(parallel, single);
});
