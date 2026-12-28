// The columns of an automatic table are sized by what their cells hold: text, pills, stacks of text, px boxes. Compared
// with three browsers in e2e/layout-table-content-columns.spec.mjs (checklist I72).
import {test} from 'vite-plus/test';
import assert from 'node:assert/strict';
import {fileURLToPath} from 'node:url';
import {analyzeHTML} from '../src/html.ts';
import {loadTextMetrics} from '../src/text-node.ts';

const metrics = await loadTextMetrics({fonts: {Roboto: {file: fileURLToPath(new URL('../text-metrics/fixtures/roboto-variable.ttf', import.meta.url))}}});
const css = '*{margin:0;box-sizing:border-box}body{font-family:Roboto;font-weight:400;font-size:14px;line-height:20px}.t{border-spacing:0;width:100%}td{padding:10px;vertical-align:top;font-size:14px;line-height:20px}.pill{display:inline-block;padding:4px 8px}.item{display:block}.column{display:flex;flex-direction:column}.box{height:20px}.inner{height:20px}';
const contents = {a: 'Blocked', b: 'Billing export stalls'};
const run = (cells, extra = '', {ua, ...viewport} = {}) => {
  const html = `<table class="t" aria-label="t"><tbody><tr>${cells.map(c => `<td>${c}</td>`).join('')}</tr></tbody></table>`;
  const boxes = Object.fromEntries(Object.entries(contents).filter(([c]) => html.includes(` ${c}"`)).map(([c, content]) => [`.${c}`, {text: {font: {family: 'Roboto', size: 14, lineHeight: 20, weight: 400}, content}, wrap: 'normal'}]));
  return analyzeHTML(`<html lang="en"><body>${html}</body></html>`, metrics.resolveOptions({name: 'P', css: css + extra, block: true, boxes, ua, viewport: {min: 600, max: 600, height: {min: 600, max: 600}, ...viewport}}));
};
const number = text => { const [n, d = '1'] = String(text ?? '0').split('/'); return n / d; };
const widths = (report, viewport = 600) => report.sizes.filter(s => s.rect && /^P\/0\/0\/0\/0\/\d+$/.test(s.path)).map(s => number(s.rect.inlineSize.constant) + viewport * number(s.rect.inlineSize.coefficient));
const box = (width, inner = width) => `<div class="box" style="width:${width}px"><div class="inner" style="width:${inner}px"></div></div>`;

test('columns share the width of the table in proportion to what their cells hold', () => {
  // 100 + 20 and 40 + 20 of 600.
  const boxes = run([box(100), box(40)]);
  assert.equal(boxes.status, 'verified', JSON.stringify(boxes.diagnostics.map(d => d.message)));
  assert.deepEqual(widths(boxes), [400, 200]);
  const stacked = run([`<div class="column">${box(100)}${box(30)}</div>`, `<div>${box(40)}</div>`]);
  assert.equal(stacked.status, 'verified', JSON.stringify(stacked.diagnostics.map(d => d.message)));
  assert.deepEqual(widths(stacked), [400, 200]);
  // A px column keeps its width, an auto-width table is as wide as its cells need.
  assert.deepEqual(widths(run([box(100), box(40)], 'td:last-child{width:150px}')), [450, 150]);
  assert.deepEqual(widths(run([box(100), box(40)], '.t{width:auto}')), [120, 60]);
});

test('a pill and a stack of texts size their columns by their text', () => {
  const report = run(['<div class="column"><span class="item b">Billing export stalls</span><span class="item a">Blocked</span></div>', '<span class="pill a">Blocked</span>']);
  assert.equal(report.status, 'verified', JSON.stringify(report.diagnostics.map(d => d.message)));
  const [first, second] = widths(report);
  assert.ok(Math.abs(first + second - 600) < 1e-6 && first > 1.5 * second, `${first} ${second}`);
});

test('between the least and the widest contents the columns are answered for only where the browsers agree', () => {
  const cells = Array(3).fill('<div class="item b">Billing export stalls</div>'), narrow = {min: 300, max: 300};
  // One text in every column: their shares are the same in every browser.
  const same = run(cells, '', narrow);
  assert.deepEqual(widths(same, 300), [100, 100, 100], JSON.stringify(same.diagnostics.map(d => d.message)));
  const unlike = [cells[0], cells[0], '<div class="item a">Blocked</div>', `<div class="row" style="display:flex;flex-wrap:wrap">${box(20)}${box(30)}</div>`];
  assert.match(run(unlike, '', narrow).diagnostics.map(d => d.message).join(), /WebKit shares the room/);
  assert.equal(run(unlike, '', {...narrow, ua: 'chromium'}).diagnostics.some(d => /WebKit shares/.test(d.message)), false);
});

test('content whose width is not known leaves the table Unknown, naming the cell', () => {
  const report = run(['<span class="pill">Blocked</span>', box(40)]);
  assert.equal(report.status, 'unknown');
  assert.match(report.diagnostics.map(d => d.message).join(), /column in an automatic table is not known/);
  // Down to widths below every minimum: no internal error.
  assert.equal(run([box(100), box(40)], 'td:last-child{width:150px}', {min: 50, max: 900}).diagnostics.some(d => /Cannot read/.test(d.message)), false);
});

test('a px width below what the columns need is Unknown, a percentage one is violated', () => {
  // Browsers widen both to 180px: the first moves what its parent places by the written width, the second overflows.
  const narrow = run([box(100), box(40)], '.t{width:150px;margin:0 auto}');
  assert.equal(narrow.status, 'unknown');
  assert.match(narrow.diagnostics.map(d => d.message).join(), /Its columns need 180px/);
  for (const width of ['width:0', 'width:300px;max-width:150px', 'width:300px;max-width:0']) assert.equal(run([box(100), box(40)], `.t{${width}}`).status, 'unknown', width);
  assert.equal(run([box(100), box(40)], '.t{width:150px;min-width:180px}').status, 'verified');
  assert.equal(run([box(100), box(40)], '', {min: 150, max: 150}).status, 'violated');
});

test('a max-width caps an automatic table with an auto width', () => {
  const wraps = `<div style="display:flex;flex-wrap:wrap">${'<div style="width:20px;height:20px"></div>'.repeat(15)}</div>`, table = report => report.sizes.find(s => s.box === '.t' && s.rect)?.rect.inlineSize.constant;
  assert.equal(table(run([wraps, wraps], '.t{width:auto}', {min: 900, max: 900})), '640');
  assert.equal(table(run([wraps, wraps], '.t{width:auto;max-width:300px}', {min: 900, max: 900})), '300');
  assert.equal(table(run([wraps, wraps], '.t{width:auto;max-width:100%}', {min: 900, max: 900})), '640');
  assert.equal(table(run([wraps, wraps], '.t{width:auto;max-width:700px}', {min: 900, max: 900})), '640');
  for (const css of ['max-width:50%', 'max-width:300px;box-sizing:content-box', 'min-width:300px;box-sizing:content-box']) assert.equal(run([wraps, wraps], `.t{width:auto;${css}}`, {min: 900, max: 900}).status, 'unknown', css);
});

test('odd collapsed lines leave a table stretched past twice its contents Unknown', () => {
  // WebKit splits a 1px line in whole pixels: the outer columns' share of the width is off by as many times as they are stretched.
  const line = '.t{border-collapse:collapse;border:1px solid}', cells = [box(100), box(100)];
  assert.match(run(cells, line).diagnostics.map(d => d.message).join(), /odd number of pixels wide/);
  assert.equal(run(cells, line, {min: 400, max: 400}).status, 'verified');
  for (const [css, options] of [[line, {ua: 'chromium'}], [line.replace('1px', '2px')], ['.t{border-collapse:collapse}td{border:1px solid}'], [`${line}td:last-child{width:150px}`]]) assert.equal(run(cells, css, options).status, 'verified', css);
});
