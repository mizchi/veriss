// ADR-0031 stage 4: veriss-tsrx resolves the .tsrx modules a component imports (resolve: file -> source), summarizes
// the graph of components from its leaves, and checks each child by its summary. The reference is the same components
// written in one module and expanded: what that finds violated or Unknown is never verified through the summaries.
import test from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {mkdtempSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {analyzeTsrx, summarizeModules} from '../src/index.mjs';

const pageCSS = '*{margin:0}';
const viewport = {min: 0, max: 1200};
const options = more => ({target: 'isle', pageCSS, viewport, sourceLines: true, ...more});
const codes = r => [...new Set([...r.findings.map(f => f.code), ...r.unknowns.map(u => u.code), ...r.states.flatMap(s => s.report.diagnostics.map(d => d.code))])];
const resolver = files => file => files[file];
// A row that needs 248px: 96px / minmax(0, 1fr) / 96px with 8px gaps and 12px padding, a 16px box in the middle.
const rowBody = `<>
    <div class="row"><div class="a" /><div class="mid"><i /></div><div class="b" /></div>
    <style>
      .row { display: grid; grid-template-columns: 96px minmax(0, 1fr) 96px; gap: 8px; padding: 0 12px; }
      .mid i { display: block; width: 16px; }
    </style>
  </>`;
const row = name => `export function ${name}() @{
  ${rowBody}
}`;
const page = (imports, tags, css = '.p { padding: 0 20px; }') => `${imports}
export default function Page() @{
  <>
    <div class="p">${tags}</div>
    <style>${css}</style>
  </>
}`;

test('named imports, aliases, default exports and re-exports are resolved to the component they name', () => {
  const files = {
    'src/row.tsrx': row('Row'),
    'src/card.tsrx': `export default function Card() @{\n  ${rowBody}\n}`,
    'src/index.tsrx': `export { Row as Line } from './row.tsrx';\nexport * from './badge.tsrx';\nexport { default as Card } from './card.tsrx';`,
    'src/badge.tsrx': row('Badge'),
    'src/page.tsrx': page(`import { Row as R } from './row.tsrx';\nimport Card from './card.tsrx';\nimport { Badge, Line, Card as C2 } from './index.tsrx';`, '<R /><Card /><Badge /><Line /><C2 />'),
  };
  const r = analyzeTsrx(files['src/page.tsrx'], options({file: 'src/page.tsrx', resolve: resolver(files), viewport: {min: 288, max: 1200}}));
  assert.ok(!codes(r).includes('U_TSRX_CHILD_COMPONENT'), codes(r).join());
  assert.equal(r.status, 'verified', codes(r).join());
  assert.deepEqual([...new Set(r.dependencies.map(d => `${d.file}#${d.component}`))].sort(), ['src/badge.tsrx#Badge', 'src/card.tsrx#default', 'src/row.tsrx#Row']);
  assert.ok(r.dependencies.every(d => /^[0-9a-f]{64}$/.test(d.fingerprint)));
  // 288px - 40px = 248px: one pixel less is too narrow for every one of them.
  const narrow = analyzeTsrx(files['src/page.tsrx'], options({file: 'src/page.tsrx', resolve: resolver(files), viewport: {min: 287, max: 1200}}));
  assert.equal(narrow.findings.filter(f => f.code === 'E_LAYOUT_CHILD_HOST').length, 5);
});

test('a package import and an import that does not resolve stay U_TSRX_CHILD_COMPONENT', () => {
  const files = {'src/page.tsrx': page(`import { Button } from 'ui-kit';\nimport { Gone } from './gone.tsrx';`, '<Button /><Gone />')};
  const r = analyzeTsrx(files['src/page.tsrx'], options({file: 'src/page.tsrx', resolve: resolver(files)}));
  assert.equal(r.unknowns.filter(u => u.code === 'U_TSRX_CHILD_COMPONENT').length, 2, JSON.stringify(r.unknowns));
});

test('a cycle is U_SUMMARY_CYCLE, and a child that cannot be summarized is U_LAYOUT_CHILD_HOST with its reason', () => {
  const files = {
    'a.tsrx': `import { B } from './b.tsrx';\nexport function A() @{\n  <section class="a"><B /></section>\n}`,
    'b.tsrx': `import { A } from './a.tsrx';\nexport function B() @{\n  <section class="b"><A /></section>\n}`,
    'broken.tsrx': `export function Broken() @{\n  <div class="x">\n}`,
    'page.tsrx': page(`import { A } from './a.tsrx';\nimport { Broken } from './broken.tsrx';`, '<A /><Broken />'),
  };
  const r = analyzeTsrx(files['page.tsrx'], options({file: 'page.tsrx', resolve: resolver(files)}));
  const reasons = r.states.flatMap(s => s.report.diagnostics).filter(d => d.code === 'U_LAYOUT_CHILD_HOST').map(d => `${d.child}:${d.via[0].code}`).sort();
  assert.deepEqual([...new Set(reasons.map(x => x.split(':')[0]))].sort(), ['A', 'Broken'], reasons.join());
  assert.ok(reasons.includes('A:U_SUMMARY_CYCLE'), reasons.join());
  assert.ok(!reasons.some(x => x === 'Broken:U_SUMMARY_CYCLE'), reasons.join());
  assert.equal(r.status, 'unknown');
});

test('a child in the same module is checked by its summary too, and expanded only where the parent asks for its size', () => {
  const source = `${row('Row')}\n${page('', '<Row />')}`;
  const files = {'page.tsrx': source};
  const r = analyzeTsrx(source, options({file: 'page.tsrx', resolve: resolver(files), viewport: {min: 288, max: 1200}}));
  assert.deepEqual(r.dependencies.map(d => `${d.file}#${d.component}`), ['page.tsrx#Row']);
  assert.equal(r.status, 'verified', codes(r).join());
  const auto = `${row('Row')}\n${page('', '<div class="side" /><Row />', '.p { display: grid; grid-template-columns: 100px auto; gap: 8px; }')}`;
  const a = analyzeTsrx(auto, options({file: 'page.tsrx', resolve: resolver({'page.tsrx': auto})}));
  assert.deepEqual(a.expanded, ['Row']);
});

test('a summary\'s fingerprint follows its children: changing a leaf changes every summary above it', () => {
  const files = {
    'row.tsrx': row('Row'),
    'frame.tsrx': `import { Row } from './row.tsrx';\nexport function Frame() @{\n  <section class="f"><Row /></section>\n}`,
    'page.tsrx': page(`import { Frame } from './frame.tsrx';`, '<Frame />'),
  };
  const before = summarizeModules('page.tsrx', options({resolve: resolver(files)}));
  const changed = {...files, 'row.tsrx': row('Row').replace('96px minmax', '97px minmax')};
  const after = summarizeModules('page.tsrx', options({resolve: resolver(changed)}));
  const fp = (s, key) => s.summaries.get(key).fingerprint;
  assert.notEqual(fp(after, 'row.tsrx#Row'), fp(before, 'row.tsrx#Row'));
  assert.notEqual(fp(after, 'frame.tsrx#Frame'), fp(before, 'frame.tsrx#Frame'));
  assert.deepEqual(before.summaries.get('frame.tsrx#Frame').dependencies.map(d => d.file), ['row.tsrx']);
  // The options the summaries are made with are in the fingerprint.
  const other = summarizeModules('page.tsrx', options({resolve: resolver(files), pageCSS: '*{margin:0;box-sizing:border-box}'}));
  assert.notEqual(fp(other, 'row.tsrx#Row'), fp(before, 'row.tsrx#Row'));
});

test('summaries never verify what the same components in one module, expanded, find violated or Unknown', () => {
  let verified = 0;
  for (const [css, range] of [
    ['.p { padding: 0 20px; }', {min: 200, max: 1200}],
    ['.p { padding: 0 20px; }', {min: 288, max: 1200}],
    ['.p { padding: 0 20px; }', {min: 287, max: 1200}],
    ['.p { display: grid; grid-template-columns: 100px minmax(0, 1fr); gap: 8px; }', {min: 356, max: 1200}],
    ['.p { display: grid; grid-template-columns: 100px minmax(0, 1fr); gap: 8px; }', {min: 340, max: 1200}],
    ['.p { display: grid; grid-template-columns: 100px auto; gap: 8px; }', viewport],
    ['.p { display: flex; gap: 8px; } .side { flex: none; width: 100px; }', {min: 356, max: 1200}],
    ['.p { font-size: 40px; padding: 0 20px; }', {min: 288, max: 1200}],
  ]) {
    const files = {'row.tsrx': row('Row'), 'page.tsrx': page(`import { Row } from './row.tsrx';`, '<div class="side" /><Row />', css)};
    const merged = `${row('Row')}\n${page('', '<div class="side" /><Row />', css)}`;
    const expanded = analyzeTsrx(merged, options({file: 'merged.tsrx', viewport: range}));
    const modules = analyzeTsrx(files['page.tsrx'], options({file: 'page.tsrx', resolve: resolver(files), viewport: range}));
    if (expanded.status !== 'verified') assert.notEqual(modules.status, 'verified', `${css} at ${range.min}: expanded ${expanded.status} (${codes(expanded)})`);
    if (modules.status === 'verified') verified++;
  }
  assert.ok(verified >= 2, `the summaries verify where the child fits (${verified})`);
});

test('the CLI resolves the imports of the files it is given', () => {
  const dir = mkdtempSync(join(tmpdir(), 'veriss-tsrx-modules-'));
  writeFileSync(join(dir, 'row.tsrx'), `import { track } from 'isle';\n${row('Row')}`);
  writeFileSync(join(dir, 'page.tsrx'), `import { track } from 'isle';\n${page(`import { Row } from './row.tsrx';`, '<Row />')}`);
  const r = spawnSync(process.execPath, [fileURLToPath(new URL('../bin/veriss-tsrx.mjs', import.meta.url)), '--format', 'json', join(dir, 'page.tsrx')], {encoding: 'utf8'});
  const found = JSON.parse(r.stdout).map(f => f.code);
  assert.ok(!found.includes('U_TSRX_CHILD_COMPONENT'), JSON.stringify(found));
});

test('a module exporting one component resolves its imports without naming the component', () => {
  const files = {
    '/m/Row.tsrx': row('Row'),
    '/m/Page.tsrx': `import { Row } from './Row.tsrx';
export function Page() @{
  <>
    <div class="p"><Row /></div>
    <style>.p { padding: 0 20px; }</style>
  </>
}`,
  };
  const r = analyzeTsrx(files['/m/Page.tsrx'], options({file: '/m/Page.tsrx', resolve: resolver(files)}));
  assert.ok(!codes(r).includes('U_TSRX_CHILD_COMPONENT'), codes(r).join());
  assert.deepEqual(r.dependencies.map(d => d.component), ['Row']);
});

test('a summary\'s widths do not follow the viewport height the checked component is given', () => {
  const files = {
    'frame.tsrx': `export function Frame({ children }) @{\n  <section class="f"><div class="body">{children}</div></section>\n}`,
    'page.tsrx': page(`import { Frame } from './frame.tsrx';`, '<Frame><div class="x" /></Frame>'),
  };
  const height = {min: 480, max: 900};
  const flat = summarizeModules('page.tsrx', options({resolve: resolver(files)})).summaries.get('frame.tsrx#Frame');
  const tall = summarizeModules('page.tsrx', options({resolve: resolver(files), viewport: {...viewport, height}})).summaries.get('frame.tsrx#Frame');
  assert.deepEqual(flat.host.unknown, []);
  assert.deepEqual(tall.host, flat.host);
  // (A summary made without a height has none; with one, the frame is as tall as the children passed.)
  assert.equal(flat.root.block, null);
  assert.ok(tall.root.block.some(p => p.size?.children === '1'), JSON.stringify(tall.root.block));
});

test('with a viewport height, a child that renders its children is as tall as the children the parent passes', () => {
  const files = {
    'frame.tsrx': `export function Frame({ children }) @{\n  <>\n    <section class="f"><h2 class="t" /><div class="body">{children}</div></section>\n    <style>.t { height: 20px; } .body { padding: 8px 0; }</style>\n  </>\n}`,
    'page.tsrx': '',
  };
  const height = {min: 480, max: 900};
  const run = css => {
    const page = `import { Frame } from './frame.tsrx';\nexport default function Page() @{\n  <>\n    <div class="p"><Frame><div class="row" /></Frame></div>\n    <style>.row { height: 30px; } ${css}</style>\n  </>\n}`;
    const all = {...files, 'page.tsrx': page};
    return analyzeTsrx(page, options({file: 'page.tsrx', resolve: resolver(all), viewport: {min: 320, max: 1200, height}}));
  };
  // 20 + 16 + 30 = 66px.
  const tight = run('.p { height: 60px; overflow: hidden; }');
  assert.equal(tight.status, 'violated', codes(tight).join());
  const roomy = run('.p { height: 66px; overflow: hidden; }');
  assert.equal(roomy.status, 'verified', codes(roomy).join());
});

test('with a viewport height, an imported child is summarized with its heights: the parent\'s block axis is checked', () => {
  const files = {
    'card.tsrx': `export function Card() @{\n  <>\n    <div class="w"><i class="a" /><i class="b" /></div>\n    <style>.w { display: flex; flex-wrap: wrap; } .a, .b { display: block; width: 150px; height: 20px; }</style>\n  </>\n}`,
    'page.tsrx': page(`import { Card } from './card.tsrx';`, '<Card />', '.p { height: 30px; overflow: hidden; }'),
  };
  const height = {min: 480, max: 900};
  const card = summarizeModules('page.tsrx', options({resolve: resolver(files), viewport: {...viewport, height}})).summaries.get('card.tsrx#Card');
  assert.deepEqual(card.root.block.map(p => [p.minExact, p.maxExact, p.size?.constant]), [['0', '300', '40'], ['300', '1200', '20']]);
  const r = analyzeTsrx(files['page.tsrx'], options({file: 'page.tsrx', resolve: resolver(files), viewport: {min: 200, max: 1200, height}}));
  assert.equal(r.status, 'violated', codes(r).join());
  const block = r.states[0].report.diagnostics.find(d => d.severity === 'error' && d.axis === 'block');
  assert.deepEqual([block?.range.minExact, block?.range.maxExact], ['200', '300']);
  // Wide enough to hold it in one row, the card fits the 30px.
  const wide = analyzeTsrx(files['page.tsrx'], options({file: 'page.tsrx', resolve: resolver(files), viewport: {min: 300, max: 1200, height}}));
  assert.equal(wide.status, 'verified', codes(wide).join());
});

test('an imported child in a grid\'s implicit column is checked by its min-content width', () => {
  const files = {
    'badge.tsrx': 'export function Badge({ level }) {\n  return <p class="badge">Level {level}</p>;\n}',
    'panel.tsrx': `import { Badge } from './badge.tsrx';\nexport default function Panel() @{\n  <>\n    <section class="panel"><div class="controls"><button type="button">Raise</button><Badge level={1} /></div></section>\n    <style>.controls { display: grid; gap: 8px; }</style>\n  </>\n}`,
  };
  const r = analyzeTsrx(files['panel.tsrx'], options({file: 'panel.tsrx', resolve: resolver(files), assumeText: true, viewport: {min: 320, max: 1200}}));
  assert.ok(!codes(r).includes('U_LAYOUT_CHILD_SIZE'), codes(r).join());
  const badge = summarizeModules('panel.tsrx', options({resolve: resolver(files), assumeText: true, viewport: {min: 320, max: 1200}})).summaries.get('badge.tsrx#Badge');
  assert.deepEqual(badge.root.intrinsic, {min: '0', max: null, children: false});
});

test('with a viewport height, a child that renders its children in one state and nothing in another is summarized, its height Unknown', () => {
  const files = {
    'frame.tsrx': `export function Frame({ open, children }: { open: boolean, children: any }) @{\n  @if (open) { <section class="f"><div class="body">{children}</div></section> }\n}`,
    'page.tsrx': page(`import { Frame } from './frame.tsrx';`, '<Frame open={true}><div class="x" /></Frame>'),
  };
  const s = summarizeModules('page.tsrx', options({resolve: resolver(files), viewport: {...viewport, height: {min: 480, max: 900}}})).summaries.get('frame.tsrx#Frame');
  assert.ok(Array.isArray(s.root.block) && s.root.block.every(p => !p.size), JSON.stringify(s.root.block));
});
